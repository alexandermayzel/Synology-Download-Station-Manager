/* Unpacking an archive that is already on the NAS, and what the list says about it. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { background, popup, response, success, deferred, until, plain } = require('./harness.cjs');

const INFO = { 'SYNO.API.Auth': { path: 'auth.cgi', maxVersion: 7 },
  'SYNO.DownloadStation.Task': { path: 'DownloadStation/task.cgi', maxVersion: 3 },
  'SYNO.FileStation.List': { path: 'entry.cgi', minVersion: 1, maxVersion: 2 },
  'SYNO.FileStation.Extract': { path: 'entry.cgi', minVersion: 2, maxVersion: 2 } };
const WRONG = 'extract_failed_wrong_password';
const packed = (id, title = 'Holiday.rar', error_detail = WRONG, destination = 'downloads/films') =>
  ({ id, title, status: 'error', size: 100, status_extra: { error_detail },
    additional: { detail: { destination, uri: `https://download.example/${title}`, create_time: '1766700000' } } });
const refusal = code => response({ success: false, error: { code } });
const running = progress => response({ success: true, data: { finished: false, progress } });
const finished = () => response({ success: true, data: { finished: true, progress: 1 } });
const isExtract = body => body?.get('api') === 'SYNO.FileStation.Extract';
const extracts = h => h.requests.filter(request => request.body.api === 'SYNO.FileStation.Extract');
const calls = (h, method) => h.requests.filter(request => request.body.method === method);

/** A NAS that has `tasks` and the files they name. `answer` may overrule any call. */
async function nas(tasks, answer = () => undefined, { files, ...storage } = {}) {
  const have = files ?? tasks.map(task => `/${task.additional.detail.destination}/${task.title}`);
  const h = await background(async (url, options) => {
    const body = options.body, method = body?.get('method');
    const special = await answer({ body, method, url });
    if (special) return special;
    if (method === 'login') return response({ success: true, data: { sid: body.get('session') } });
    if (method === 'getinfo') return response({ success: true, data: { files: JSON.parse(body.get('path'))
      .map(path => (have.includes(path) ? { path, isdir: false } : { path, code: 408 })) } });
    if (isExtract(body)) return method === 'start' ? response({ success: true, data: { taskid: 'FileStation_1' } }) : finished();
    if (method === 'list') return response({ success: true, data: { tasks } });
    if (method === 'delete') return response({ success: true, data: body.get('id').split(',').map(id => ({ id, error: 0 })) });
    if (method === 'query' || /method=query/.test(url)) return response({ success: true, data: INFO });
    return success();
  }, storage);
  return h;
}
const extract = (h, id = 'a', password = 'secret') =>
  h.send({ action: 'extractArchive', id, password, connection: h.connection });

test('the archive on the NAS is unpacked and its task listed as finished', async () => {
  const answers = [running(0.256), running(0.257), finished()], shown = [];
  const h = await nas([packed('a')], ({ body, method }) => (isExtract(body) && method === 'status' ? answers.shift() : undefined));
  h.browser.storage.onChanged.addListener(changes => {
    if (changes.extractions) shown.push(plain(changes.extractions.newValue));
  });
  const result = await extract(h, 'a', '0123');
  assert.equal(result.success, true);
  assert.equal(result.message, 'archiveExtracted:Holiday.rar');
  const [start, ...polls] = extracts(h);
  assert.equal(start.body.version, '2');
  assert.equal(start.body._sid, 'FileStation');
  // As JSON, or a password of digits would arrive as a number.
  assert.deepEqual(['file_path', 'dest_folder_path', 'overwrite', 'create_subfolder', 'keep_dir', 'password']
    .map(key => JSON.parse(start.body[key])), ['/downloads/films/Holiday.rar', '/downloads/films', true, true, true, '0123']);
  assert.deepEqual(polls.map(request => JSON.parse(request.body.taskid)), Array(3).fill('FileStation_1'));
  assert.equal(calls(h, 'delete').length + calls(h, 'create').length, 0, 'nothing is removed or downloaded again');
  const [listed] = (await h.send({ action: 'listTasks' })).data.tasks;
  assert.deepEqual([listed.id, listed.status, listed.status_extra], ['a', 'finished', null]);
  assert.deepEqual(plain(h.data.local.extractedTasks), { connection: h.connection, tasks: { a: '1766700000' } }, 'no file name is kept');
  await until(() => shown.length >= 3);
  assert.equal(h.writes.filter(write => write.values?.extractions).length, 3, 'an unchanged percentage is not written again');
  assert.deepEqual(shown, [{ a: { connection: h.connection, progress: 0 } },
    { a: { connection: h.connection, progress: 25 } }, {}]);
  assert.ok(!JSON.stringify([h.data, h.writes]).includes('0123'), 'the password is stored nowhere');
});

test('an archive in parts starts with the first and takes its other tasks along', async () => {
  const h = await nas([packed('a', 'Show.part2.rar'), packed('b', 'Show.part1.rar'), packed('c', 'Show.part2.rar', WRONG, 'video'),
    packed('d', 'Other.part2.rar'), { ...packed('e', 'Show.part3.rar'), status: 'downloading' }]);
  assert.equal((await extract(h)).success, true);
  assert.equal(JSON.parse(extracts(h)[0].body.file_path), '/downloads/films/Show.part1.rar');
  assert.deepEqual((await h.send({ action: 'listTasks' })).data.tasks.map(task => task.status),
    ['finished', 'finished', 'error', 'error', 'downloading']);
  // DSM may call the first part completed and only a later one failed.
  const half = await nas([{ ...packed('a', 'Show.part1.rar'), status: 'finished', status_extra: null }, packed('b', 'Show.part2.rar')]);
  assert.equal((await extract(half, 'b')).success, true);
  assert.equal(JSON.parse(extracts(half)[0].body.file_path), '/downloads/films/Show.part1.rar');
  assert.deepEqual((await half.send({ action: 'listTasks' })).data.tasks.map(task => task.status), ['finished', 'finished']);
});

test('the first part is found in every way of numbering', async () => {
  const h = await background(), first = name => plain(h.evaluate('firstVolumes')(name));
  assert.deepEqual(first('A.part03.rar'), ['A.part01.rar', 'A.part1.rar']);
  assert.deepEqual(first('A.PART2.RAR'), ['A.PART1.RAR']);
  assert.deepEqual(first('A.7z.004'), ['A.7z.001']);
  assert.deepEqual(first('A.r07'), ['A.rar']);
  assert.deepEqual(first('A.Z02'), ['A.ZIP']);
  for (const whole of ['A.rar', 'A.zip', 'A.part.rar', 'A.2024', 'A']) assert.deepEqual(first(whole), [whole]);
  // The tenth of a set numbered without a leading zero.
  const set = await nas([packed('a', 'A.part10.rar')], undefined, { files: ['/downloads/films/A.part1.rar'] });
  assert.equal((await extract(set)).success, true);
  assert.equal(JSON.parse(extracts(set)[0].body.file_path), '/downloads/films/A.part1.rar');
});

test('a wrong password is recognised wherever File Station puts it, and changes nothing', async () => {
  for (const answer of [refusal(1403),
    response({ success: false, error: { code: 1400, errors: [{ code: 1403, path: '/x' }] } }),
    response({ success: true, data: { finished: true, errors: [{ code: 1403 }] } })]) {
    const h = await nas([packed('a')], ({ body, method }) => (isExtract(body) && method === 'status' ? answer : undefined));
    const result = await extract(h);
    assert.equal(result.success, false);
    assert.equal(result.wrongPassword, true);
    assert.equal(result.deliveryUnknown, false);
    assert.equal(result.error.message, 'detail_extract_failed_wrong_password');
    assert.equal(calls(h, 'delete').length, 0);
    assert.deepEqual(plain(h.data.session.extractions), {});
  }
});

test('every other refusal says what to do about it', async () => {
  for (const [code, text] of [[1401, 'detail_extract_failed_invalid_archive'], [416, 'detail_extract_failed_disk_full'],
    [415, 'detail_extract_failed_quota_reached'], [407, 'extractDenied'], [105, 'extractDenied'],
    [1400, 'errWithCode:detail_extract_failed|1400']]) {
    for (const at of ['start', 'status']) {
      const h = await nas([packed('a')], ({ body, method }) => (isExtract(body) && method === at ? refusal(code) : undefined));
      const result = await extract(h);
      assert.equal(result.error.message, text, `${at} ${code}`);
      assert.equal(calls(h, 'delete').length, 0, `${at} ${code}`);
    }
  }
  const without = await nas([packed('a')], ({ body, method }) => (method === 'query'
    && body?.get('query') === 'SYNO.FileStation.Extract' ? response({ success: true, data: {} }) : undefined));
  assert.equal((await extract(without)).error.message, 'extractDenied');
});

test('an archive that is no longer there is named with its folder', async () => {
  for (const tasks of [[packed('a')], [packed('a', '../Holiday.rar')], [packed('a', 'Holiday.rar', WRONG, '')]]) {
    const h = await nas(tasks, undefined, { files: [] });
    const result = await extract(h);
    assert.equal(result.error.message,
      `archiveNotFound:${tasks[0].title}|${tasks[0].additional.detail.destination}`);
    assert.equal(extracts(h).length, 0);
  }
});

test('only an archive the NAS has and could not unpack is unpacked', async () => {
  for (const task of [packed('a', 'A.rar', 'extract_failed_invalid_archive'), packed('a', 'A.rar', 'broken_link'),
    { ...packed('a'), status: 'finished' }, packed('another')]) {
    const h = await nas([task]);
    assert.equal((await extract(h)).error.message, 'taskListStale');
    assert.equal(calls(h, 'getinfo').length + extracts(h).length, 0);
  }
  for (const message of [{ id: 'a' }, { id: 'a', password: 1 }, { id: 'a,b', password: 'x' }, { id: 'a', password: 'x', uri: 'y' }]) {
    const h = await nas([packed('a')]);
    assert.equal((await h.send({ action: 'extractArchive', connection: h.connection, ...message })).error.message, 'extensionError');
  }
  const h = await nas([packed('a')]);
  h.browser.runtime.onMessage.emit({ action: 'extractArchive', id: 'a', password: 'x', connection: h.connection },
    { url: 'https://page.example/' }, answer => assert.equal(answer.success, false));
  assert.equal(h.requests.length, 0, 'a web page cannot ask for it');
});

test('silence after the start leaves the outcome open and the task in place', async () => {
  const silent = await nas([packed('a')], ({ body, method }) => {
    if (isExtract(body) && method === 'status') throw new TypeError('no answer');
  });
  const lost = await nas([packed('a')], ({ body, method }) => {
    if (isExtract(body) && method === 'start') throw new TypeError('no answer');
  });
  const forgotten = await nas([packed('a')], ({ body, method }) => (isExtract(body) && method === 'status' ? refusal(599) : undefined));
  for (const h of [silent, lost, forgotten]) {
    const result = await extract(h);
    assert.equal(result.deliveryUnknown, true);
    assert.equal(result.error.message, 'extractUncertain');
    assert.equal(calls(h, 'delete').length, 0);
    assert.equal(calls(h, 'start').length, 1, 'never sent twice');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.notifications[0].title, 'extensionName', 'not announced as a failure');
  }
});

test('silence before the start is a failure, not an open outcome', async () => {
  for (const lost of ['getinfo', 'query']) {
    const h = await nas([packed('a')], ({ body, method }) => {
      if (method === lost && (lost === 'getinfo' || body.get('query') === 'SYNO.FileStation.Extract')) throw new TypeError('no answer');
    });
    const result = await extract(h);
    assert.equal(result.deliveryUnknown, false, lost);
    assert.equal(result.error.message, 'errNasUnreachable', lost);
    assert.equal(calls(h, 'start').length, 0, lost);
  }
});

test('changing the NAS meanwhile ends the watch without touching the new one', async () => {
  const gate = deferred();
  const h = await nas([packed('a')], ({ body, method }) => (isExtract(body) && method === 'status' ? gate.promise : undefined));
  const extracting = extract(h);
  await until(() => calls(h, 'status').length === 1);
  await h.send({ action: 'settingsUpdated', connection: { host: 'new-nas.example' } });
  gate.resolve(finished());
  assert.equal((await extracting).error.message, 'extractUncertain');
  assert.equal(calls(h, 'delete').length, 0);
  assert.deepEqual(plain(h.data.session.extractions), {});
});

test('meanwhile the background stays awake, keeps its session and leaves the task alone', async () => {
  const gate = deferred();
  const h = await nas([packed('a'), { ...packed('b', 'B'), status: 'finished' }],
    ({ body, method }) => (isExtract(body) && method === 'status' ? gate.promise : undefined), { local: { keepaliveEnabled: false } });
  const extracting = extract(h);
  await until(() => calls(h, 'status').length === 1);
  assert.equal(h.intervals.size, 1);
  assert.equal((await h.send({ action: 'deleteTask', id: 'a', connection: h.connection })).busy, true);
  await h.evaluate('runPoll()');
  assert.equal(calls(h, 'logout').length, 0);
  gate.resolve(finished());
  await extracting;
  assert.equal(h.intervals.size, 0);
  await h.evaluate('runPoll()');
  assert.equal(calls(h, 'logout').length, 2);
});

test('with no popup open the outcome comes as a notification', async () => {
  for (const [code, title, message] of [[null, 'extensionName', 'archiveExtracted:Holiday.rar'],
    [1403, 'notifyExtractFailed', 'Holiday.rar: detail_extract_failed_wrong_password']]) {
    for (const open of [false, true]) {
      const h = await nas([packed('a')], ({ body, method }) => (code && isExtract(body) && method === 'status' ? refusal(code) : undefined));
      if (open) h.extensionViews.set({}, 'popup');
      await extract(h);
      await new Promise(resolve => setImmediate(resolve));
      assert.deepEqual(h.notifications.map(item => [item.title, item.message]), open ? [] : [[title, message]]);
    }
  }
});

test('the watch says nothing about an archive that is being unpacked again', async () => {
  for (const code of [null, 1403]) {
    const gate = deferred();
    const others = [{ ...packed('c', 'C.zip'), status: 'finished' }, packed('d', 'D.rar')];
    const h = await nas([packed('a', 'A.part1.rar'), packed('b', 'A.part2.rar'), ...others],
      ({ body, method }) => (isExtract(body) && method === 'status' ? gate.promise : undefined));
    h.evaluate('rememberWatched')(['a', 'b', 'c', 'd'].map(id => ({ id, status: 'downloading' })));
    const extracting = extract(h);
    await until(() => calls(h, 'status').length === 1);
    assert.deepEqual(plain(h.data.session.watchedIds), ['c', 'd'], 'also after the background was stopped');
    await h.evaluate('runPoll()');
    await until(() => h.notifications.length === 1);
    // DSM still lists both parts as failed; only the other two are news.
    assert.equal(h.notifications[0].message, 'notifyDoneCount:1 · notifyNotExtractedCount:1');
    gate.resolve(code ? refusal(code) : finished());
    await extracting;
    await until(() => h.notifications.length === 2);
    assert.equal(h.notifications[1].title, code ? 'notifyExtractFailed' : 'extensionName');
  }
  // Nothing else was running: not a word until it is done.
  const gate = deferred();
  const h = await nas([packed('a')], ({ body, method }) => (isExtract(body) && method === 'status' ? gate.promise : undefined));
  h.evaluate('rememberWatched')([{ id: 'a', status: 'downloading' }]);
  const extracting = extract(h);
  await until(() => calls(h, 'status').length === 1);
  await h.evaluate('runPoll()');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.notifications, []);
  gate.resolve(finished());
  await extracting;
  await until(() => h.notifications.length === 1);
  assert.equal(h.notifications[0].message, 'archiveExtracted:Holiday.rar');
});

const unpacked = (tasks, connection) => ({ local: { extractedTasks: { connection, tasks } } });
const statuses = async h => (await h.send({ action: 'listTasks' })).data.tasks.map(task => task.status);

test('an unpacked task stays finished after a restart, and only that one', async () => {
  const { connection } = await background();
  const later = packed('b');
  later.additional.detail.create_time = '1766800000';
  const h = await nas([packed('a'), later], undefined, unpacked({ a: '1766700000', b: '1766700000' }, connection));
  assert.deepEqual(await statuses(h), ['finished', 'error'], 'a later task may have the same id');
  assert.equal((await extract(h)).error.message, 'taskListStale', 'nothing left to unpack');
  const other = await nas([packed('a')], undefined, unpacked({ a: '1766700000' }, 'another NAS'));
  assert.deepEqual(await statuses(other), ['error']);
});

test('it is forgotten once the task is deleted, started over in DSM, or the account changes', async () => {
  const { connection } = await background(), kept = unpacked({ a: '1766700000' }, connection);
  for (const now of [[], [{ ...packed('a'), status: 'downloading' }]]) {
    const h = await nas([packed('a')], ({ method }) => (method === 'list' ? response({ success: true, data: { tasks: now } }) : undefined), kept);
    await statuses(h);
    await until(() => h.data.local.extractedTasks === undefined);
    now.splice(0, 1, packed('a'));
    assert.deepEqual(await statuses(h), ['error'], 'failed once more is failed');
  }
  for (const message of [{ action: 'settingsUpdated', signOut: true }, { action: 'settingsUpdated', reset: true }, { action: 'settingsUpdated', connection: { username: 'another' } }]) {
    const h = await nas([packed('a')], undefined, kept);
    assert.deepEqual(await statuses(h), ['finished']);
    await h.send(message);
    assert.equal(h.data.local.extractedTasks, undefined, JSON.stringify(message));
  }
  const both = await nas([packed('b')], undefined, unpacked({ a: '1766700000', b: '1766700000' }, connection));
  assert.deepEqual(await statuses(both), ['finished']);
  assert.deepEqual(plain(both.data.local.extractedTasks.tasks), { b: '1766700000' }, 'only the deleted one');
  const h = await nas([packed('a')], undefined, kept);
  await h.send({ action: 'settingsUpdated', connection: { password: 'new' } });
  assert.deepEqual(await statuses(h), ['finished'], 'the same account on the same NAS');
});

test('"Clear finished" takes an unpacked task along', async () => {
  const { connection } = await background();
  const h = await nas([packed('a'), packed('b')], undefined, unpacked({ a: '1766700000' }, connection));
  await h.send({ action: 'clearCompleted', connection });
  assert.deepEqual(calls(h, 'delete').map(request => request.body.id), ['a']);
});

// ---- The popup's side ----

async function tasksPopup(h, tasks) {
  const p = popup(h);
  await p.evaluate('loadSettings()');
  const cards = [], dialog = p.nodes.get('archiveDialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  p.nodes.get('taskCardTpl').content.firstElementChild.cloneNode = () => {
    const nodes = new Map(), card = { setAttribute() {}, field: name => card.querySelector(`[data-field="${name}"]`),
      querySelector(selector) {
        if (!nodes.has(selector)) nodes.set(selector, { dataset: {}, style: {}, hidden: true, disabled: false, appendChild() {} });
        return nodes.get(selector);
      } };
    cards.push(card);
    return card;
  };
  p.context.tasks = tasks;
  p.evaluate('tasksConnection = connectionKey(settings); renderTasks(tasks)');
  const card = (back = 1) => cards.at(-back);
  const press = button => p.nodes.get('taskList').listeners.click({ target: { closest: () => button } });
  const type = text => { const field = p.nodes.get('archiveDialogPassword'); field.value = text; field.listeners.input(); };
  return { p, card, press, type, dialog,
    go: p.nodes.get('btnArchiveExtract') };
}

test('Retry unpacks again wherever the archive is there, and downloads again elsewhere', async () => {
  for (const [detail, extracting] of [[WRONG, true], ['extract_failed_disk_full', true], ['extract_failed_quota_reached', true],
    ['extract_failed', true], ['extract_failed_invalid_archive', false], ['broken_link', false]]) {
    const { card } = await tasksPopup(await nas([]), [packed('a', 'A.rar', detail)]);
    const retry = card().field('retryBtn');
    assert.equal(retry.hidden, false, detail);
    assert.equal(retry.disabled, false, detail);
    assert.equal(retry.dataset.action, extracting ? 'extractArchive' : undefined, detail);
    assert.equal(retry.title, extracting ? 'extractAgain' : undefined, detail);
    assert.equal(retry.dataset.uri, extracting ? undefined : 'https://download.example/A.rar', detail);
  }
});

test('the dialog closes on confirming, and asks again after a wrong password', async () => {
  let correct = false;
  const next = packed('b', 'Next.rar'), h = await nas([packed('a'), next], ({ body, method }) => (isExtract(body) && method === 'status' && !correct ? refusal(1403) : undefined));
  const { p, card, press, type, dialog, go } = await tasksPopup(h, [packed('a')]);
  const field = p.nodes.get('archiveDialogPassword'), status = p.nodes.get('taskStatus');
  await press(card().field('retryBtn'));
  assert.equal(dialog.open, true);
  assert.equal(p.nodes.get('archiveDialogName').textContent, 'Holiday.rar');
  assert.equal(go.disabled, true, 'nothing to try without a password');
  type('wrong');
  assert.equal(go.disabled, false);
  await go.listeners.click();
  assert.equal(status.textContent, 'Holiday.rar: detail_extract_failed_wrong_password');
  assert.equal(status.classList.contains('error'), true);
  correct = true;
  p.context.tasks = [packed('a')];
  p.evaluate('renderTasks(tasks)');
  await press(card().field('retryBtn'));
  assert.equal(field.value, '', 'a wrong one is not offered again');
  type('right');
  const extracting = field.listeners.keydown({ key: 'Enter', preventDefault() {} });
  assert.equal(dialog.open, false, 'closed before the NAS has said anything');
  assert.equal(field.value, '');
  assert.equal(status.hidden, true, 'the earlier failure is no longer true');
  assert.equal(card().field('badge').textContent, 'statusExtracting', 'and the card says so at once');
  assert.equal(card().field('removeBtn').disabled, true);
  await field.listeners.keydown({ key: 'Enter', preventDefault() {} });
  await extracting;
  assert.equal(status.textContent, 'archiveExtracted:Holiday.rar');
  assert.equal(status.classList.contains('error'), false, 'good news is not framed in red');
  assert.deepEqual(extracts(h).filter(request => request.body.method === 'start')
    .map(request => JSON.parse(request.body.password)), ['wrong', 'right']);
  // The next archive often has the same one.
  p.context.tasks = [next];
  p.evaluate('renderTasks(tasks)');
  await press(card().field('retryBtn'));
  assert.equal(field.value, 'right');
  correct = false;
  type('a guess');
  await go.listeners.click();
  p.evaluate('renderTasks(tasks)');
  await press(card().field('retryBtn'));
  assert.equal(field.value, 'right', 'a wrong one is not remembered');
  p.evaluate('forgetTasks()');
  assert.equal(dialog.open, false, 'another NAS, another list');
  assert.equal(p.evaluate('lastArchivePassword'), '');
});

test('a card is free again if the background never started', async () => {
  const h = await nas([packed('a')], ({ method }) => (method === 'list' ? refusal(105) : undefined));
  const { card, press, type, go, p } = await tasksPopup(h, [packed('a')]);
  await press(card().field('retryBtn'));
  type('right');
  await go.listeners.click();
  assert.equal(card().field('badge').textContent, 'statusExtractFailed');
  assert.equal(card().field('retryBtn').disabled, false);
  assert.match(p.nodes.get('taskStatus').textContent, /^Holiday\.rar: /);
});

test('a full volume needs no password', async () => {
  const h = await nas([packed('a', 'A.rar', 'extract_failed_disk_full')]);
  const { card, press, go } = await tasksPopup(h, [packed('a', 'A.rar', 'extract_failed_disk_full')]);
  await press(card().field('retryBtn'));
  assert.equal(go.disabled, false);
  await go.listeners.click();
  assert.equal('password' in extracts(h)[0].body, false);
});

test('meanwhile the card shows the progress and a failure is reported in the list', async () => {
  const gates = [deferred(), deferred()], replies = gates.map(gate => gate.promise);
  const h = await nas([packed('a')], ({ body, method }) => (isExtract(body) && method === 'status' ? replies.shift() : undefined));
  const { p, card, press, type, dialog, go } = await tasksPopup(h, [packed('a')]);
  await press(card().field('retryBtn'));
  type('wrong');
  const extracting = go.listeners.click();
  assert.equal(dialog.open, false);
  await until(() => calls(h, 'status').length === 1);
  gates[0].resolve(running(0.5));
  await until(() => card().field('pct').textContent === '50%');
  assert.equal(card().field('badge').textContent, 'statusExtracting');
  assert.equal(card().field('failure').hidden, true);
  assert.equal(card().field('pauseBtn').hidden, true);
  assert.equal(card().field('removeBtn').disabled, true);
  p.nodes.get('taskList').querySelectorAll = () => [card().field('removeBtn')];
  p.evaluate('syncPendingTaskControls()');
  assert.equal(card().field('removeBtn').disabled, true, 'locked however often the list is drawn');
  gates[1].resolve(refusal(1403));
  await extracting;
  assert.equal(p.nodes.get('taskStatus').textContent, 'Holiday.rar: detail_extract_failed_wrong_password');
  assert.equal(p.nodes.get('taskStatus').classList.contains('error'), true);
  await until(() => card().field('badge').textContent === 'statusExtractFailed');
  assert.equal(card().field('removeBtn').disabled, false);
});

test('once unpacked, the card never falls back to "failed"', async () => {
  const labels = [], h = await nas([packed('a')]);
  const { p, card, press, type, go } = await tasksPopup(h, [packed('a')]);
  const render = p.context.renderTasks;
  p.context.renderTasks = tasks => { render(tasks); labels.push(card().field('badge').textContent); };
  await press(card().field('retryBtn'));
  type('right');
  await go.listeners.click();
  await until(() => labels.at(-1) === 'statusFinished');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(labels[0], 'statusExtracting');
  assert.ok(!labels.includes('statusExtractFailed'), labels.join());
  assert.equal(card().field('retryBtn').hidden, true);
  assert.equal(card().field('pct').textContent, '100%');
});

test('an extraction on another NAS does not mark a task with the same id', async () => {
  const h = await nas([]), { p, card } = await tasksPopup(h, [packed('a')]);
  p.context.other = { a: { connection: 'another', progress: 10 } };
  p.evaluate('applyExtractions(other)');
  assert.equal(card().field('badge').textContent, 'statusExtractFailed');
  for (const [connection, label] of [['another', 'statusExtractFailed'], [h.connection, 'statusFinished']]) {
    await h.browser.storage.local.set({ extractedTasks: { connection, tasks: { a: '1766700000' } } });
    await new Promise(resolve => setImmediate(resolve));
    p.evaluate('renderTasks(tasks)');
    assert.equal(card().field('badge').textContent, label);
  }
});
