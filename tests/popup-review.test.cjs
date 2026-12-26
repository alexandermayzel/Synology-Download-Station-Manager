const { test } = require('node:test');
const assert = require('node:assert/strict');
const { background, popup, response, success, defaults, deferred, until } = require('./harness.cjs');

async function mounted(h) {
  h ??= await background();
  const p = popup(h);
  p.document.getElementById('connectionSection');
  await p.evaluate('loadSettings()');
  return p;
}

function taskCards(p) {
  const cards = [];
  const fields = ['pauseBtn', 'resumeBtn', 'retryBtn', 'removeBtn'];
  const actions = ['pauseTask', 'resumeTask', 'retryTask', 'deleteTask'];
  p.nodes.get('taskCardTpl').content.firstElementChild.cloneNode = () => {
    const nodes = new Map();
    const card = { setAttribute() {}, querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, {
        dataset: {}, style: {}, hidden: true, disabled: false, textContent: '', appendChild() {},
      });
      return nodes.get(selector);
    } };
    card.buttons = fields.map((field, i) => {
      const button = card.querySelector(`[data-field="${field}"]`);
      button.dataset.action = actions[i];
      return button;
    });
    cards.push(card);
    return card;
  };
  p.nodes.get('taskList').querySelectorAll = () => cards.at(-1)?.buttons ?? [];
  return cards;
}

test('task actions stay locked through a redraw and reject a second click', async () => {
  const h = await background(async () => response({ success: true, data: { tasks: [] } }));
  const p = await mounted(h), cards = taskCards(p), held = deferred();
  let actions = 0;
  const send = h.browser.runtime.sendMessage;
  h.browser.runtime.sendMessage = message => {
    if (message.action === 'pauseTask') { actions++; return held.promise; }
    return send(message);
  };
  p.context.task = { id: 'one', title: 'Download', status: 'downloading', size: 100 };
  p.evaluate('tasksConnection = connectionKey(settings); renderTasks([task])');
  const click = p.nodes.get('taskList').listeners.click;
  const pausing = click({ target: { closest: () => cards.at(-1).buttons[0] } });
  assert.equal(cards.at(-1).buttons[0].disabled, true);
  p.evaluate('renderTasks([task])');
  assert.equal(cards.at(-1).buttons[0].disabled, true, 'new Pause button remains locked');
  assert.equal(cards.at(-1).buttons[3].disabled, true, 'Delete cannot race the pending pause');
  await click({ target: { closest: () => cards.at(-1).buttons[0] } });
  assert.equal(actions, 1);
  held.resolve({ success: true });
  await pausing;
  assert.equal(p.evaluate('pendingTaskActions.size'), 0);
});

test('a failed extraction is not called a failed download', async () => {
  const p = await mounted(), cards = taskCards(p);
  const label = (status, status_extra) => {
    p.context.task = { id: 'one', title: 'Archive', status, status_extra, size: 100 };
    p.evaluate('renderTasks([task])');
    return cards.at(-1).querySelector('[data-field="badge"]').textContent;
  };
  for (const detail of ['extract_failed', 'extract_failed_wrong_password', 'extract_failed_invalid_archive',
    'extract_failed_quota_reached', 'extract_failed_disk_full']) {
    assert.equal(label('error', { error_detail: detail }), 'statusExtractFailed', detail);
    assert.equal(label('error', { err_detail: detail }), 'statusExtractFailed', detail);
  }
  assert.equal(label('ERROR', { error_detail: 'extract_failed' }), 'statusExtractFailed');
  assert.equal(label('error', { error_detail: 'broken_link' }), 'statusFailed');
  assert.equal(label('error'), 'statusFailed');
  assert.equal(label('finished', { error_detail: 'extract_failed' }), 'statusFinished');
  assert.equal(label('something_new'), 'something_new');
});

test('task locks belong to the original NAS even when another NAS reuses its task ID', async () => {
  const h = await background(), p = await mounted(h), cards = taskCards(p), held = deferred();
  const send = h.browser.runtime.sendMessage;
  h.browser.runtime.sendMessage = message => message.action === 'pauseTask' ? held.promise : send(message);
  p.context.task = { id: 'one', title: 'Download', status: 'downloading', size: 100 };
  p.evaluate('tasksConnection = connectionKey(settings); renderTasks([task])');
  const pausing = p.nodes.get('taskList').listeners.click({ target: { closest: () => cards.at(-1).buttons[0] } });
  p.evaluate('tasksConnection = "another-nas"; renderTasks([task])');
  assert.equal(cards.at(-1).buttons[0].disabled, false);
  held.resolve({ success: true });
  await pausing;
});

test('invalid host entries do not replace the saved connection', async () => {
  for (const host of ['ftp://nas.example', 'https://user@nas.example', 'nas.example:99999', 'user@nas.example', 'bad host']) {
    const h = await background(), p = await mounted(h);
    p.nodes.get('host').value = host;
    await p.nodes.get('btnSaveConnection').listeners.click();
    assert.equal(h.data.local.host, defaults.host, host);
    assert.equal(p.nodes.get('connMessage').textContent, 'hostInvalid', host);
    assert.equal(p.nodes.get('host').classList.contains('invalid'), true, host);
  }
  const p = await mounted();
  for (const host of ['nas', 'nas.example', '10.0.0.2', 'fd00::1', '[fd00::1]', 'münchen.example']) {
    p.context.hostToCheck = host;
    assert.equal(p.evaluate('validNasHost(hostToCheck)'), true, host);
  }
});

test('a failed automatic option save restores its value and shows an error in its section', async () => {
  const h = await background(), p = await mounted(h), send = h.browser.runtime.sendMessage;
  p.nodes.get('connectionSection').open = false;
  p.nodes.get('connMessage').hidden = true;
  const field = p.nodes.get('notificationsEnabled');
  assert.equal(field.checked, true);
  h.browser.runtime.sendMessage = message => message.action === 'settingsUpdated'
    ? Promise.resolve({ ok: false, error: 'Storage unavailable' }) : send(message);
  field.checked = false;
  await field.listeners.change();
  assert.equal(field.checked, true);
  assert.equal(p.nodes.get('notificationsSaveError').hidden, false);
  assert.match(p.nodes.get('notificationsSaveError').textContent, /Storage unavailable/);
  assert.equal(p.nodes.get('connMessage').hidden, true);
  assert.equal(p.nodes.get('connectionSection').open, false);
});

test('an older failed automatic save does not roll back a newer edit', async () => {
  const h = await background(), p = await mounted(h), send = h.browser.runtime.sendMessage;
  const held = deferred(), started = deferred();
  let writes = 0;
  h.browser.runtime.sendMessage = message => {
    if (message.action === 'settingsUpdated' && ++writes === 1) { started.resolve(); return held.promise; }
    return send(message);
  };
  const field = p.nodes.get('notificationsEnabled');
  field.checked = false;
  const first = field.listeners.change();
  await started.promise;
  field.checked = true;
  const second = field.listeners.change();
  field.checked = false;
  const third = field.listeners.change();
  held.resolve({ ok: false, error: 'Storage unavailable' });
  await Promise.all([first, second, third]);
  assert.equal(field.checked, false);
  assert.equal(h.data.local.notificationsEnabled, false);
  assert.equal(p.nodes.get('notificationsSaveError').hidden, true);
});

test('a failed destination save remains visible outside the collapsed connection section', async () => {
  const h = await background(), p = await mounted(h), send = h.browser.runtime.sendMessage;
  p.nodes.get('connectionSection').open = false;
  p.nodes.get('connMessage').hidden = true;
  p.nodes.get('defaultDestination').value = 'downloads/later';
  h.browser.runtime.sendMessage = message => message.action === 'settingsUpdated'
    ? Promise.resolve({ ok: false, error: 'Storage unavailable' }) : send(message);
  await p.nodes.get('btnBrowseDefaultDestination').listeners.click();
  assert.equal(p.nodes.get('downloadsSaveError').hidden, false);
  assert.match(p.nodes.get('downloadsSaveError').textContent, /Storage unavailable/);
  assert.equal(p.nodes.get('connMessage').hidden, true);
  assert.equal(p.nodes.get('defaultDestination').value, 'downloads/later');
});

test('overlapping saved feedback restores the original connection button label', async () => {
  const p = await mounted(), button = p.nodes.get('btnSaveConnection');
  button.textContent = 'Save and test connection';
  p.evaluate('showSavedFeedback(btnSaveConn)');
  p.evaluate('showSavedFeedback(btnSaveConn)');
  assert.equal(p.timers.size, 1);
  for (const callback of p.timers.values()) callback();
  assert.equal(button.textContent, 'Save and test connection');
});

test('returning to Tasks refreshes an idle list once while respecting an OTP prompt', async () => {
  const h = await background(), p = await mounted(h), send = h.browser.runtime.sendMessage;
  let lists = 0;
  h.browser.runtime.sendMessage = message => {
    if (message.action === 'listTasks') { lists++; return Promise.resolve({ success: true, connection: h.connection, data: { tasks: [] } }); }
    return send(message);
  };
  p.evaluate('popupReady = true; activeTab = "tasks"');
  await p.evaluate('refreshTasks()');
  assert.equal(p.evaluate('refreshWanted'), false);
  p.evaluate('activateTab("add"); activateTab("tasks")');
  await until(() => lists === 2);
  await until(() => !p.evaluate('refreshInFlight'));
  assert.equal(p.evaluate('refreshWanted'), false, 'idle arrival does not re-enable continuous polling');
  p.evaluate('codePending = true; activateTab("add"); activateTab("tasks")');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lists, 2, 'switching tabs cannot bypass an outstanding OTP');
});

async function folderPopup(h) {
  const p = await mounted(h), list = p.nodes.get('folderList'), dialog = p.nodes.get('folderDialog');
  list.children = [];
  list.replaceChildren = (...children) => { list.children = children; };
  list.appendChild = child => list.children.push(child);
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  p.api.setAddBusy(false);
  return p;
}

test('folder navigation starts at the saved destination and an explicit per-add selection', async () => {
  const h = await background(success, { local: { defaultDestination: 'downloads/Films' } });
  const p = await folderPopup(h), sent = [], send = h.browser.runtime.sendMessage;
  h.browser.runtime.sendMessage = message => {
    if (message.action === 'listFolders') {
      sent.push(message);
      return Promise.resolve({ success: true, folders: [], path: message.path });
    }
    return send(message);
  };
  await p.nodes.get('btnBrowseDefaultDestination').listeners.click();
  assert.equal(sent.at(-1).path, '/downloads/Films');
  assert.equal(p.nodes.get('folderManualPath').value, 'downloads/Films');
  p.nodes.get('btnFolderCancel').listeners.click();
  p.evaluate('addDestinationChoice = {mode:"custom",path:"video/New"}');
  await p.nodes.get('btnBrowseAddDestination').listeners.click();
  assert.equal(sent.at(-1).path, '/video/New');
});

test('an inaccessible starting folder falls back to shares while retaining manual selection', async () => {
  const h = await background(success, { local: { defaultDestination: 'downloads/Old' } });
  const p = await folderPopup(h), paths = [], send = h.browser.runtime.sendMessage;
  h.browser.runtime.sendMessage = message => {
    if (message.action !== 'listFolders') return send(message);
    paths.push(message.path);
    return Promise.resolve(message.path ? { success: false, folderRefused: true, error: 'No such folder' }
      : { success: true, path: '', folders: [{ name: 'downloads', path: '/downloads' }] });
  };
  await p.nodes.get('btnBrowseDefaultDestination').listeners.click();
  assert.deepEqual(paths, ['/downloads/Old', '']);
  assert.equal(p.nodes.get('folderList').children.length, 1);
  assert.equal(p.nodes.get('folderManualPath').value, 'downloads/Old');
  assert.equal(p.nodes.get('folderStatus').textContent, 'folderStartUnavailable');
  assert.equal(p.nodes.get('btnFolderSelect').disabled, false);
});

test('a refused sign-in or a silent NAS ends folder browsing without a second attempt', async () => {
  const cases = {
    signIn: { session: { sid: null }, counted: 'login', expected: 1, shown: /errLoginFailed/ },
    silent: { session: { folderSid: 'folder-sid' }, counted: 'list_share', expected: 0, shown: /errNasUnreachable/ },
  };
  for (const [name, { session, counted, expected, shown }] of Object.entries(cases)) {
    const h = await background(async (_url, options) => {
      const body = options.body;
      if (body?.get('method') === 'login') return response({ success: false, error: { code: 400 } });
      if (body?.get('api') === 'SYNO.API.Info') return response({ success: true, data: {
        'SYNO.FileStation.List': { path: 'entry.cgi', minVersion: 1, maxVersion: 2 } } });
      throw new TypeError('no answer');
    }, { local: { defaultDestination: 'downloads/Films' }, session });
    const p = await folderPopup(h);
    await p.nodes.get('btnBrowseAddDestination').listeners.click();
    assert.equal(h.requests.filter(r => r.body.method === counted).length, expected, name);
    assert.match(p.nodes.get('folderStatus').textContent, shown, name);
    assert.equal(p.nodes.get('folderStatus').classList.contains('error'), true, name);
    assert.equal(p.nodes.get('folderManualPath').value, 'downloads/Films', 'the path can still be used by hand');
    assert.equal(p.nodes.get('btnFolderSelect').disabled, false, name);
  }
});

test('Settings refuses a default folder that no download could use and keeps the typed path', async () => {
  for (const typed of ['downloads\\films', 'downloads//films', '/', 'downloads/../other']) {
    const h = await background(success, { local: { defaultDestination: 'saved/default' } });
    const p = await folderPopup(h), field = p.nodes.get('defaultDestination');
    field.value = typed;
    field.listeners.input();
    await field.listeners.keydown({ key: 'Enter', preventDefault() {} });
    assert.equal(h.data.local.defaultDestination, 'saved/default', typed);
    assert.equal(p.nodes.get('downloadsSaveError').hidden, false, typed);
    assert.match(p.nodes.get('downloadsSaveError').textContent, /folderInvalidPath/, typed);
    assert.equal(field.value, typed);
    assert.equal(p.nodes.get('btnBrowseDefaultDestination').textContent, 'save', 'the edit is still unsaved');
    for (const valid of ['/downloads/films/', '']) {
      field.value = valid;
      await field.listeners.keydown({ key: 'Enter', preventDefault() {} });
      assert.equal(h.data.local.defaultDestination, valid);
      assert.equal(p.nodes.get('downloadsSaveError').hidden, true, valid);
    }
  }
});

test('an unusable default folder from an earlier version is pointed out until it is corrected', async () => {
  const h = await background(success, { local: { defaultDestination: 'downloads//films' } });
  const p = await folderPopup(h), other = await folderPopup(h), error = view => view.nodes.get('downloadsSaveError');
  for (const view of [p, other]) {
    assert.equal(error(view).hidden, false);
    assert.equal(error(view).textContent, 'defaultDestinationInvalid');
  }
  p.nodes.get('defaultDestination').value = 'downloads/films';
  await p.nodes.get('defaultDestination').listeners.keydown({ key: 'Enter', preventDefault() {} });
  await until(() => error(other).hidden);
  assert.equal(error(p).hidden, true);
  const clean = await folderPopup(await background(success, { local: { defaultDestination: 'downloads/films' } }));
  assert.notEqual(error(clean).textContent, 'defaultDestinationInvalid');
});

test('the folder for pending links survives a corrected password but not another NAS or account', async () => {
  const base = { protocol: 'https', host: defaults.host, port: '5001', username: defaults.username, password: defaults.password };
  for (const [change, kept] of [[{ password: 'corrected' }, true], [{ username: 'someone-else' }, false],
    [{ host: 'new-nas.example' }, false]]) {
    const h = await background(async (_url, options) => options.body?.get('method') === 'login'
      ? response({ success: true, data: { sid: 'fresh' } }) : success(), { local: { defaultDestination: 'saved/default' } });
    const p = await folderPopup(h), other = await folderPopup(h);
    for (const view of [p, other]) view.evaluate('addDestinationChoice = {mode:"custom",path:"video/New"}');
    await p.evaluate('saveAddDestination()');
    await p.api.commitSettings({ commitConn: true, connectionToSave: { ...base, ...change } });
    await until(() => other.evaluate('settings')[Object.keys(change)[0]] === Object.values(change)[0]);
    for (const view of [p, other]) {
      assert.equal(view.evaluate('addDestinationChoice.path'), kept ? 'video/New' : '', JSON.stringify(change));
    }
    assert.equal(h.data.session.addDestinationDraft?.path, kept ? 'video/New' : undefined, JSON.stringify(change));
  }
});

test('closing the folder browser cancels only its pending request', async () => {
  const h = await background(), p = await folderPopup(h), held = deferred(), messages = [];
  const send = h.browser.runtime.sendMessage;
  h.browser.runtime.sendMessage = message => {
    messages.push(message);
    if (message.action === 'listFolders') return message.path === '' ? held.promise
      : Promise.resolve({ success: true, folders: [], path: message.path });
    if (message.action === 'cancelFolderRequest') return Promise.resolve({ ok: true });
    return send(message);
  };
  const opening = p.nodes.get('btnBrowseAddDestination').listeners.click();
  await until(() => messages.some(message => message.action === 'listFolders'));
  const requestId = messages.find(message => message.action === 'listFolders').requestId;
  p.nodes.get('btnFolderCancel').listeners.click();
  assert.equal(messages.find(message => message.action === 'cancelFolderRequest').requestId, requestId);
  held.resolve({ success: true, folders: [{ name: 'late', path: '/late' }], path: '' });
  await opening;
  assert.equal(p.nodes.get('folderDialog').open, false);
  assert.equal(p.nodes.get('folderList').children.length, 0);
});

test('navigating away cancels a stale folder request without falling back over the newer location', async () => {
  const h = await background(success, { local: { defaultDestination: 'downloads/Old' } });
  const p = await folderPopup(h), held = deferred(), messages = [], send = h.browser.runtime.sendMessage;
  h.browser.runtime.sendMessage = message => {
    messages.push(message);
    if (message.action === 'listFolders') return message.path === '/downloads/Old' ? held.promise
      : Promise.resolve({ success: true, folders: [], path: message.path });
    if (message.action === 'cancelFolderRequest') return Promise.resolve({ ok: true });
    return send(message);
  };
  const opening = p.nodes.get('btnBrowseDefaultDestination').listeners.click();
  await until(() => messages.some(message => message.action === 'listFolders'));
  const initialId = messages.find(message => message.action === 'listFolders').requestId;
  await p.evaluate('loadFolders("/video")');
  assert.equal(messages.find(message => message.action === 'cancelFolderRequest').requestId, initialId);
  held.resolve({ success: false, error: 'Old folder failed' });
  await opening;
  assert.equal(p.nodes.get('folderPath').textContent, '/video');
  assert.equal(p.nodes.get('folderManualPath').value, 'video');
  assert.equal(messages.filter(message => message.action === 'listFolders').length, 2);
});

test('fallback navigation preserves a manual path entered while the shares are loading', async () => {
  const h = await background(success, { local: { defaultDestination: 'downloads/Old' } });
  const p = await folderPopup(h), held = deferred(), started = deferred(), send = h.browser.runtime.sendMessage;
  h.browser.runtime.sendMessage = message => {
    if (message.action !== 'listFolders') return send(message);
    if (message.path) return Promise.resolve({ success: false, folderRefused: true, error: 'Folder unavailable' });
    started.resolve();
    return held.promise;
  };
  const opening = p.nodes.get('btnBrowseDefaultDestination').listeners.click();
  await started.promise;
  p.nodes.get('folderManualPath').value = 'video/Typed';
  p.nodes.get('folderManualPath').listeners.input();
  held.resolve({ success: true, folders: [], path: '' });
  await opening;
  assert.equal(p.nodes.get('folderManualPath').value, 'video/Typed');
});
