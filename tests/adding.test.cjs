/* What becomes of an add: kept alive, not sent twice, and reported truthfully. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { background, popup, response, success, deferred, until, plain } = require('./harness.cjs');

const A = 'https://download.example/a.zip', B = 'https://download.example/b.zip', C = 'https://download.example/c.zip';
const MAGNET = 'magnet:?xt=urn:btih:0123456789abcdef&dn=Example';
const listing = tasks => response({ success: true, data: { tasks } });
const task = (id, uri, status = 'downloading') => ({ id, status, additional: { detail: { uri } } });
const count = (h, method) => h.requests.filter(request => request.body.method === method).length;
const magnet = (h, url = MAGNET) => h.send({ action: 'magnetClicked', url });
const menu = async (h, linkUrl) => (await Promise.all(h.browser.contextMenus.onClicked.emit(
  { menuItemId: 'download-station-add', linkUrl }, { windowId: 1 })))[0];

/** A NAS whose creates wait until the test lets them go. */
async function slowNas(storage) {
  const gates = [];
  const h = await background(async (_, options) => {
    const method = options.body?.get('method');
    if (method === 'create') { const gate = deferred(); gates.push(gate); return gate.promise; }
    if (method === 'login') return response({ success: true, data: { sid: 'fresh-sid' } });
    return method === 'list' ? listing([]) : success();
  }, { local: { autoCaptureMagnets: true }, ...storage });
  return { h, gates };
}

test('the background stays awake for exactly as long as an add runs', async () => {
  const { h, gates } = await slowNas();
  let calls = 0;
  h.browser.runtime.getPlatformInfo = async () => { calls++; return {}; };
  assert.equal(h.intervals.size, 0);
  const adding = h.send({ action: 'addTasksBulk', urls: [A], connection: h.connection });
  const queued = magnet(h);
  await until(() => gates.length === 1);
  assert.equal(h.intervals.size, 1, 'one timer, however many adds are waiting');
  const [timer] = h.intervals.values();
  assert.ok(timer.ms < 30000 / 2, 'Firefox stops an idle background after 30 seconds');
  timer.fn();
  assert.equal(calls, 1, 'only a call into the browser counts as activity');
  gates[0].resolve(success());
  await adding;
  assert.equal(h.intervals.size, 1, 'the second add is still to come');
  await until(() => gates.length === 2);
  gates[1].resolve(success());
  await queued;
  await until(() => h.intervals.size === 0);
});

test('a failed add lets the background go to sleep again', async () => {
  const h = await background(async (_, options) => {
    if (options.body?.get('method') === 'create') return response({ success: false, error: { code: 402 } });
    return success();
  });
  assert.equal((await h.send({ action: 'addTasksBulk', urls: [A], connection: h.connection })).success, false);
  await until(() => h.intervals.size === 0);
});

test('the links still open are noted while a popup add runs, and only then', async () => {
  const { h, gates } = await slowNas();
  const urls = Array.from({ length: 60 }, (_, i) => `https://download.example/${i}`);
  const adding = h.send({ action: 'addTasksBulk', urls, connection: h.connection });
  await until(() => gates.length === 1);
  assert.deepEqual(plain(h.data.session.unfinishedAdd.urls), urls);
  assert.equal(h.data.session.unfinishedAdd.added, 0);
  assert.equal(h.data.session.unfinishedAdd.connection, h.connection);
  const first = h.requests.find(request => request.body.method === 'create').body.uri.split(',').length;
  assert.ok(first < urls.length, 'more than one batch');
  gates[0].resolve(success());
  await until(() => gates.length === 2);
  assert.equal(h.data.session.unfinishedAdd.added, first);
  assert.deepEqual(plain(h.data.session.unfinishedAdd.urls), urls.slice(first), 'the confirmed ones are off the list');
  let done = false;
  adding.then(() => { done = true; });
  await until(() => { gates.forEach(gate => gate.resolve(success())); return done; });
  assert.equal((await adding).added, urls.length);
  assert.ok(!h.data.session.unfinishedAdd);
  assert.equal(h.data.session.lastAdd.added, urls.length);
});

test('an add that was cut off is reported by the next background, with what had been confirmed', async () => {
  const cut = await background();
  const h = await background(success, { local: { notifyOnFailed: true }, session: {
    bulkDraft: `${A}\n${B}\n${C}`, addInFlight: true,
    unfinishedAdd: { added: 1, urls: [B, C], connection: cut.connection, version: 0 } } });
  await h.evaluate('addQueue');
  assert.ok(!h.data.session.unfinishedAdd);
  assert.ok(!h.data.session.addInFlight);
  const { lastAdd } = h.data.session;
  assert.equal(lastAdd.success, false);
  assert.equal(lastAdd.added, 1);
  assert.equal(lastAdd.deliveryUnknown, true, 'cut off is not the same as refused');
  assert.deepEqual(plain(lastAdd.failedUrls), [B, C]);
  assert.equal(h.data.session.bulkDraft, `${B}\n${C}`);
  assert.equal(count(h, 'create'), 0, 'nothing is sent again on its own');
  assert.equal(h.notifications.length, 1);
  assert.equal(h.notifications[0].message, 'notifyBulkAdded:1 notifyBulkUncertainCount:2');

  const p = popup(h);
  await p.evaluate('loadSettings()');
  await p.api.loadDraft();
  await p.api.consumeLastAdd();
  assert.equal(p.nodes.get('bulkLinks').value, `${B}\n${C}`);
});

test('an add that never started leaves no note behind', async () => {
  const h = await background(success, { local: { host: '', username: '', password: '' } });
  const result = await h.send({ action: 'addTasksBulk', urls: [A] });
  assert.equal(result.setupRequired, true);
  assert.ok(!h.data.session.unfinishedAdd, 'or the next start would report an add that was never made');
});

test('a start without an interrupted add reports nothing', async () => {
  const h = await background();
  await h.evaluate('addQueue');
  assert.equal(h.data.session.lastAdd, undefined);
  assert.deepEqual(h.notifications, []);
});

test('the popup reconnects when the background was stopped before it could answer', async () => {
  const h = await background();
  const p = popup(h);
  const names = [];
  const connect = h.browser.runtime.connect;
  h.browser.runtime.connect = port => { names.push(port.name); return connect(port); };
  const send = h.browser.runtime.sendMessage;
  h.browser.runtime.sendMessage = message => (message.action === 'addTasksBulk'
    ? Promise.reject(new Error('Message manager disconnected')) : send(message));
  await p.evaluate('loadSettings()');
  p.nodes.get('bulkLinks').value = A;
  await p.api.addBulkLinks();
  assert.equal(p.nodes.get('bulkLinks').value, A, 'the link is still there');
  assert.equal(p.nodes.get('bulkStatus').textContent, 'backgroundUnreachable');
  assert.equal(names.length, 1, 'which wakes the background, so that it can say what became of the add');
});

test('a double click on a magnet link adds it once, and both clicks hear the outcome', async () => {
  const { h, gates } = await slowNas();
  const clicks = [magnet(h), magnet(h)];
  await until(() => gates.length === 1);
  clicks.push(magnet(h));
  gates[0].resolve(success());
  for (const result of await Promise.all(clicks)) assert.equal(result.success, true);
  // The second click can also come when a quick NAS has answered already.
  assert.equal((await magnet(h)).success, true);
  assert.equal(count(h, 'create'), 1);

  h.passTime(3001);
  const later = magnet(h);
  await until(() => gates.length === 2);
  gates[1].resolve(success());
  assert.equal((await later).success, true, 'later on it is a new request again');
});

test('a double right-click adds the link once, and a selection leaves out what is on its way', async () => {
  const { h, gates } = await slowNas();
  const clicks = [menu(h, A), menu(h, A)];
  await until(() => gates.length === 1);
  const selection = Promise.all(h.browser.contextMenus.onClicked.emit(
    { menuItemId: 'download-station-add', selectionText: `${A} ${B}` }, { windowId: 1 }));
  gates[0].resolve(success());
  await Promise.all(clicks);
  await until(() => gates.length === 2);
  gates[1].resolve(success());
  assert.equal((await selection)[0].success, true);
  assert.deepEqual(h.requests.filter(request => request.body.method === 'create').map(request => request.body.uri), [A, B]);
});

test('a link that failed may be asked for again at once', async () => {
  let creates = 0;
  const h = await background(async (_, options) => (options.body?.get('method') === 'create' && ++creates === 1
    ? response({ success: false, error: { code: 402 } }) : success()), { local: { autoCaptureMagnets: true } });
  assert.equal((await magnet(h)).success, false);
  assert.equal((await magnet(h)).success, true);
  assert.equal(creates, 2);
});

test('the same link is a new request once another NAS has been set up', async () => {
  const { h, gates } = await slowNas();
  const first = magnet(h);
  await until(() => gates.length === 1);
  gates[0].resolve(success());
  await first;
  await h.send({ action: 'settingsUpdated',
    connection: { protocol: 'https', host: 'new-nas.example', port: 5001, username: 'u', password: 'p' } });
  const second = magnet(h);
  await until(() => gates.length === 2);
  gates[1].resolve(success());
  await second;
  assert.ok(h.requests.filter(request => request.body.method === 'create').at(-1).url.startsWith('https://new-nas.example'));
});

test('a failed download is reported by whichever of the two switches is on', async () => {
  const failed = { id: 'a', status: 'error' }, done = { id: 'b', status: 'finished' };
  const packed = { id: 'c', status: 'error', status_extra: { error_detail: 'extract_failed_wrong_password' } };
  for (const [tasks, notifyOnFinished, notifyOnFailed, expected] of [
    [[failed], true, true, 'notifyFailed'],
    [[failed], false, true, 'notifyFailed'],
    [[failed], true, false, null],
    [[failed, done], true, false, 'notifyPartial'],
    [[failed, done], false, true, 'notifyPartial'],
    [[failed, done], false, false, null],
    [[packed], true, true, 'notifyExtractFailed'],
    [[packed], true, false, null],
    [[packed, done], true, false, 'notifyWatchResult'],
    [[packed, done], false, true, 'notifyWatchResult'],
    [[packed, failed], true, true, 'notifyFailed'],
    [[done], true, false, 'notifyAllDone'],
    [[done], false, true, null],
  ]) {
    const h = await background(success, { local: { notifyOnFinished, notifyOnFailed } });
    h.evaluate('rememberWatched')(tasks.map(({ id }) => ({ id, status: 'downloading' })));
    await h.evaluate('notifyWatchFinished')(tasks);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(h.notifications.map(item => item.title), expected ? [expected] : [],
      `${tasks.map(item => item.status)} finished=${notifyOnFinished} failed=${notifyOnFailed}`);
  }
});

test('an archive that was not extracted is counted apart from failed downloads', async () => {
  const packed = { status: 'error', status_extra: { error_detail: 'extract_failed_wrong_password' } };
  for (const [tasks, text] of [
    [[{ id: 'a', ...packed }], 'notifyNotExtractedCount:1'],
    [[{ id: 'a', ...packed }, { id: 'b', status: 'finished' }], 'notifyDoneCount:1 · notifyNotExtractedCount:1'],
    [[{ id: 'a', ...packed }, { id: 'b', status: 'error' }], 'notifyFailedCount:1 · notifyNotExtractedCount:1'],
  ]) {
    const h = await background();
    h.evaluate('rememberWatched')(tasks.map(({ id }) => ({ id, status: 'downloading' })));
    await h.evaluate('notifyWatchFinished')(tasks);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.notifications[0].message, text);
  }
});

/** A retry whose create goes unanswered while the list shows `tasks`. */
const lostRetry = async tasks => {
  const h = await background(async (_, options) => {
    const method = options.body?.get('method');
    if (method === 'delete') return response({ success: true, data: [{ id: 'old', error: 0 }] });
    if (method === 'create') throw new TypeError('Connection reset');
    if (method === 'list') return tasks ? listing(tasks) : response({ success: false, error: { code: 102 } });
    return success();
  });
  return { h, result: await h.api.apiRetryTask('old', A, '') };
};

test('a retry without an answer is looked up in the task list', async () => {
  const { h, result } = await lostRetry([task('new', A)]);
  assert.equal(result.success, true);
  assert.equal(result.deliveryUnknown, false);
  assert.ok(!h.data.session.bulkDraft, 'the link is not offered a second time');
  assert.equal(count(h, 'create'), 1);
});

test('a retry the NAS does not list is a failure, not an open question', async () => {
  const { h, result } = await lostRetry([task('other', B)]);
  assert.equal(result.success, false);
  assert.equal(result.deliveryUnknown, false);
  assert.match(result.error.message, /addNotListed/);
  assert.equal(h.data.session.bulkDraft, A);
});

test('the task being replaced is not mistaken for its own replacement', async () => {
  const { result } = await lostRetry([task('old', A, 'error')]);
  assert.equal(result.success, false);
  assert.match(result.error.message, /addNotListed/);
});

test('a retry stays uncertain when the list is refused', async () => {
  const { h, result } = await lostRetry(null);
  assert.equal(result.success, false);
  assert.equal(result.deliveryUnknown, true);
  assert.equal(h.data.session.bulkDraft, A);
});

test('an unconfirmed add is watched, so that its download still reports its end', async () => {
  for (const add of ["addDownloadTasksBulk(['https://download.example/a.zip'], '')",
    "addDownloadTask('https://download.example/a.zip')"]) {
    const h = await background(async (_, options) => {
      if (['create', 'list'].includes(options.body?.get('method'))) throw new TypeError('no answer');
      return success();
    });
    const result = await h.evaluate(add);
    assert.equal(result.deliveryUnknown, true, add);
    await until(() => h.alarmCalls.some(call => call.created && call.name === 'download-station-poll'));
  }
});
