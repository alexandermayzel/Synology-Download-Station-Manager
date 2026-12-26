/* Sign-ins, wrong addresses, and entering the connection in the popup. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { background, popup, response, success, deferred, until } = require('./harness.cjs');

const INFO = { 'SYNO.API.Auth': { path: 'auth.cgi', maxVersion: 7 },
  'SYNO.DownloadStation.Task': { path: 'DownloadStation/task.cgi', maxVersion: 3 },
  'SYNO.FileStation.List': { path: 'entry.cgi', maxVersion: 2 } };
const shares = () => response({ success: true, data: { shares: [{ name: 'video', path: '/video' }], total: 1 } });
const refusal = code => response({ success: false, error: { code } });
const calls = (h, method) => h.requests.filter(request => request.body.method === method);
const browse = h => h.send({ action: 'listFolders', path: '', connection: h.connection });
const redirect = () => ({ type: 'opaqueredirect', ok: false, status: 0 });

/** A NAS with File Station. Every sign-in gets a session id of its own. */
const nas = (answer = () => undefined, storage) => {
  let logins = 0;
  return background(async (url, options) => {
    const body = options.body, method = body?.get('method');
    const special = await answer({ url, options, method, body, logins });
    if (special) return special;
    if (method === 'login') return response({ success: true, data: { sid: `${body.get('session')}-${++logins}` } });
    if (method === 'list_share') return shares();
    if (method === 'list') return response({ success: true, data: { tasks: [] } });
    if (method === 'query' || /method=query/.test(url)) return response({ success: true, data: INFO });
    return success();
  }, storage);
};

test('folders are read with a File Station sign-in that is used again', async () => {
  const h = await nas();
  assert.equal((await browse(h)).success, true);
  assert.equal((await browse(h)).success, true);
  assert.deepEqual(calls(h, 'login').map(request => request.body.session), ['FileStation']);
  assert.deepEqual(calls(h, 'list_share').map(request => request.body._sid), ['FileStation-1', 'FileStation-1']);
  assert.equal(h.data.session.folderSid, 'FileStation-1', 'and survives the background being stopped');
  assert.equal(h.data.session.sid, 'old-sid');
});

test('two folder listings at once share one sign-in', async () => {
  const gate = deferred();
  const h = await nas(({ method }) => (method === 'login' ? gate.promise : undefined));
  const both = [browse(h), browse(h)];
  await until(() => calls(h, 'login').length === 1);
  gate.resolve(response({ success: true, data: { sid: 'shared' } }));
  for (const result of await Promise.all(both)) assert.equal(result.success, true);
  assert.equal(calls(h, 'login').length, 1);
});

test('an expired folder session is renewed once, and only that one', async () => {
  for (const code of [106, 107, 119, 150]) {
    const h = await nas(({ method, body }) =>
      (method === 'list_share' && body.get('_sid') === 'stale' ? refusal(code) : undefined),
    { session: { folderSid: 'stale' } });
    assert.equal((await browse(h)).success, true, String(code));
    assert.equal(calls(h, 'login').length, 1, String(code));
    assert.equal(h.data.session.sid, 'old-sid', 'Download Station keeps its session');
  }
  const h = await nas(({ method }) => (method === 'list_share' ? refusal(119) : undefined));
  assert.equal((await browse(h)).success, false);
  assert.equal(calls(h, 'login').length, 2, 'no endless signing in');
});

test('a refused folder permission does not sign in again', async () => {
  const h = await nas(({ method }) => (method === 'list_share' ? refusal(105) : undefined));
  assert.equal((await browse(h)).success, false);
  assert.equal(calls(h, 'login').length, 1);
  assert.equal(h.data.session.sid, 'old-sid');
});

test('a password DSM has turned down is not sent again by the folder picker', async () => {
  const h = await nas(({ method }) => (method === 'login' ? refusal(400) : undefined), { session: { sid: null } });
  await h.send({ action: 'testConnection' });
  const before = calls(h, 'login').length;
  assert.ok(before > 0);
  assert.equal((await browse(h)).success, false);
  assert.equal(calls(h, 'login').length, before);
});

test('signing out ends both sessions, each under its own name', async () => {
  const h = await nas();
  await browse(h);
  await h.send({ action: 'settingsUpdated', signOut: true });
  await until(() => calls(h, 'logout').length === 2);
  assert.deepEqual(calls(h, 'logout').map(request => [request.body.session, request.body._sid]).sort(),
    [['DownloadStation', 'old-sid'], ['FileStation', 'FileStation-1']]);
  assert.ok(!h.data.session.folderSid);
});

test('the automatic sign-out waits until both sessions have been given back', async () => {
  const gate = deferred();
  const h = await nas(({ method, body }) =>
    (method === 'logout' && body.get('session') === 'FileStation' ? gate.promise : undefined),
  { session: { folderSid: 'folder-sid' } });
  let finished = false;
  const leaving = h.api.apiLogout().then(() => { finished = true; });
  await until(() => calls(h, 'logout').length === 2);
  for (let turn = 0; turn < 20; turn++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false, 'Firefox may stop the background as soon as this is over');
  assert.ok(!h.data.session.folderSid && !h.data.session.sid, 'but no request can use them any more');
  gate.resolve(success());
  await leaving;
  assert.deepEqual(calls(h, 'logout').map(request => request.body._sid).sort(), ['folder-sid', 'old-sid']);
});

test('a folder sign-in answered after the NAS was changed is given back, not kept', async () => {
  const gate = deferred();
  const h = await nas(({ method, body }) =>
    (method === 'login' && body.get('session') === 'FileStation' ? gate.promise : undefined));
  const listing = browse(h);
  await until(() => calls(h, 'login').length === 1);
  await h.send({ action: 'settingsUpdated',
    connection: { protocol: 'https', host: 'new-nas.example', port: 5001, username: 'u', password: 'p' } });
  gate.resolve(response({ success: true, data: { sid: 'too-late' } }));
  await listing;
  assert.ok(!h.data.session.folderSid);
  await until(() => calls(h, 'logout').some(request => request.body._sid === 'too-late'));
  const returned = calls(h, 'logout').find(request => request.body._sid === 'too-late');
  assert.ok(returned.url.startsWith('https://old-nas.example'), 'to the NAS it came from');
});

test('saving a new NAS does not wait for the old one to sign out', async () => {
  const gate = deferred();
  const h = await nas(({ method }) => (method === 'logout' ? gate.promise : undefined),
    { session: { folderSid: 'old-folder-sid' } });
  const saved = await h.send({ action: 'settingsUpdated',
    connection: { protocol: 'https', host: 'new-nas.example', port: 5001, username: 'u', password: 'p' } });
  assert.notEqual(saved.ok, false);
  assert.equal(h.data.local.host, 'new-nas.example');
  await until(() => calls(h, 'logout').length === 2);
  assert.ok(calls(h, 'logout').every(request => request.url.startsWith('https://old-nas.example')));
  gate.resolve(success());
});

test('the sign-in codes DSM has added are put into words', async () => {
  for (const code of [406, 407, 408, 409, 410]) {
    const h = await nas(({ method }) => (method === 'login' ? refusal(code) : undefined), { session: { sid: null } });
    const result = await h.send({ action: 'testConnection' });
    assert.equal(result.success, false, String(code));
    assert.match(result.error.message, new RegExp(`errAuth${code}\\b`), String(code));
  }
});

test('a session opened from another address is replaced by a new one', async () => {
  const h = await nas(({ method, body }) =>
    (method === 'list' && body.get('_sid') === 'old-sid' ? refusal(150) : undefined));
  const result = await h.send({ action: 'listTasks' });
  assert.equal(result.success, true);
  assert.equal(calls(h, 'login').length, 1);
  assert.equal(h.data.session.sid, 'DownloadStation-1');
});

test('a redirect is named at once instead of being waited out', async () => {
  for (const [protocol, key] of [['http', 'errRedirectHttps'], ['https', 'errRedirect']]) {
    const storage = { local: { protocol, port: 5000 }, session: { sid: null, apiPaths: null } };
    const h = await background(async () => redirect(), storage);
    const result = await h.send({ action: 'testConnection' });
    assert.equal(result.success, false);
    assert.equal(result.error.message, `${key}:${protocol}://old-nas.example:5000`);
    assert.equal(h.requests.length, 1, 'no repeat can cure it, and no other path either');
    assert.ok(h.requests.every(request => request.redirect === 'manual'));

    const add = await background(async () => redirect(), { ...storage, local: { ...storage.local, notifyOnFailed: false } });
    const added = await add.api.addDownloadTasksBulk(['https://download.example/a'], '');
    assert.equal(added.success, false);
    assert.match(added.errorMessage, new RegExp(`^${key}:`));
    assert.ok(!added.deliveryUnknown, 'nothing was sent');
    assert.equal(calls(add, 'create').length, 0);
    assert.equal(add.notifications.length, 1, 'a wrong address stops everything, so it is always reported');
  }
});

test('an address without DSM behind it is named, whatever answers there', async () => {
  const web = { ok: true, status: 200, json: async () => { throw new SyntaxError('JSON.parse: unexpected character'); } };
  for (const [name, answer, detail] of [
    ['a web page', web, ''], ['another service', response({ hello: 'world' }), ''],
    ['a list', response([]), ''], ['nothing at that path', { ok: false, status: 404 }, ' (HTTP 404)'],
  ]) {
    const h = await background(async () => answer, { session: { sid: null, apiPaths: null } });
    const result = await h.send({ action: 'testConnection' });
    assert.equal(result.success, false, name);
    assert.equal(result.error.message, `errNotDsm:https://old-nas.example:5001${detail}`, name);
    assert.ok(!result.otpRequired, name);
  }
});

test('a NAS still starting up is waited for, not called a wrong address', async () => {
  let probes = 0;
  const h = await nas(({ method }) => (!method && ++probes < 3 ? { ok: false, status: 503 } : undefined));
  const result = await h.api.addDownloadTasksBulk(['https://download.example/a'], '');
  assert.equal(result.success, true);
  assert.equal(probes, 3);
});

test('an open popup is recognised after its line to the background was cut', async () => {
  const h = await background();
  assert.equal(h.evaluate('popupOpen()'), false);
  const p = popup(h);
  assert.equal(h.evaluate('popupOpen()'), true);
  // What is left after Firefox has stopped and restarted the background.
  h.evaluate('popupPorts.clear()');
  assert.equal(h.evaluate('popupOpen()'), true);
  p.window.close();
  assert.equal(h.evaluate('popupOpen()'), false);
  h.extensionViews.set(h.evaluate('globalThis'), 'background');
  assert.equal(h.evaluate('popupOpen()'), false, 'the background page itself does not count');
});

/* ---- The popup's connection fields ---- */

const settingsView = async h => {
  const p = popup(h ?? await background());
  await p.evaluate('loadSettings()');
  const field = id => p.nodes.get(id);
  return { p, field, address: () => ['protocol', 'host', 'port'].map(id => field(id).value) };
};

test('DSM\'s own port follows the protocol, any other stays', async () => {
  const { field, address } = await settingsView();
  for (const [protocol, before, after] of [['http', '5001', '5000'], ['https', '5000', '5001'],
    ['http', '8443', '8443'], ['https', '', ''], ['https', '5001', '5001']]) {
    field('protocol').value = protocol;
    field('port').value = before;
    field('protocol').listeners.change();
    assert.equal(address()[2], after, `${protocol} ${before}`);
  }
});

test('a pasted address is spread over protocol, host and port', async () => {
  for (const [text, expected] of [
    ['https://nas.local:5001/', ['https', 'nas.local', '5001']],
    ['http://192.168.1.2:5000/webman/index.cgi', ['http', '192.168.1.2', '5000']],
    ['  https://nas.example  ', ['https', 'nas.example', '443']],
    ['http://nas.example/', ['http', 'nas.example', '80']],
    ['nas.local:8443', ['https', 'nas.local', '8443']],
    ['nas.local/webman', ['https', 'nas.local', '7777']],
    ['[fe80::1]:5001', ['https', '[fe80::1]', '5001']],
    // Nothing to divide, or no address at all: left for the check on saving.
    ['nas.local', ['https', 'nas.local', '7777']], ['NAS', ['https', 'NAS', '7777']],
    ['fe80::1', ['https', 'fe80::1', '7777']], ['https://', ['https', 'https://', '7777']],
    ['https://user:secret@nas.local', ['https', 'https://user:secret@nas.local', '7777']],
    ['nas.local:99999', ['https', 'nas.local:99999', '7777']],
  ]) {
    const { field, address } = await settingsView();
    field('protocol').value = 'https';
    field('port').value = '7777';
    field('host').value = text;
    field('host').listeners.input({ inputType: 'insertFromPaste' });
    assert.deepEqual(address(), expected, text);
  }
});

test('an address is not taken apart while it is being typed', async () => {
  const { field, address } = await settingsView();
  field('protocol').value = 'https';
  field('host').value = 'nas.local:5';
  field('host').listeners.input({ inputType: 'insertText' });
  assert.deepEqual(address(), ['https', 'nas.local:5', '5001']);
  field('host').value = 'nas.local:5443';
  field('host').listeners.change();
  assert.deepEqual(address(), ['https', 'nas.local', '5443']);
});

test('saving takes a complete address apart as well', async () => {
  const h = await nas();
  const { field } = await settingsView(h);
  field('host').value = 'http://192.168.1.2:5000';
  await field('btnSaveConnection').listeners.click();
  assert.deepEqual([h.data.local.protocol, h.data.local.host, h.data.local.port], ['http', '192.168.1.2', 5000]);
});

test('the pressed arrow keeps the focus, or hands it to the other one at either end', async () => {
  for (const atTheEnd of [false, true]) {
    const { p, field } = await settingsView();
    const focused = [];
    const other = { focus: () => focused.push('other') };
    const pressed = { disabled: false, dataset: { move: 'up' }, focus: () => focused.push('pressed'),
      closest: selector => (selector === '.ord-btn' ? pressed : item) };
    const item = { previousElementSibling: { before() { pressed.disabled = atTheEnd; } },
      querySelector: () => other };
    field('orderList').listeners.click({ target: pressed });
    assert.deepEqual(focused, [atTheEnd ? 'other' : 'pressed']);
    await p.evaluate('settingsSaves');
  }
});

test('speeds are written the way the popup\'s language writes numbers', async () => {
  for (const [language, expected] of [['de', '1,5 MB/s'], ['en', '1.5 MB/s'], ['fr', '1,5 MB/s'], ['ru', '1,5 MB/s']]) {
    const h = await background();
    const translated = h.browser.i18n.getMessage;
    h.browser.i18n.getMessage = (key, subs) => (key === 'htmlLang' ? language : translated(key, subs));
    const p = popup(h);
    assert.equal(p.evaluate('formatSpeed')(1.5 * 1024 * 1024), expected, language);
    assert.equal(p.evaluate('formatSpeed')(1000 * 1024 * 1024).includes('1000'), true, 'no thousands separator');
  }
});

test('a File Station sign-in DSM refuses is not repeated; the downloads\' session takes over', async () => {
  for (const code of [402, 403]) {
    const h = await nas(({ method, body }) =>
      (method === 'login' && body.get('session') === 'FileStation' ? refusal(code) : undefined));
    for (let click = 0; click < 3; click++) assert.equal((await browse(h)).success, true, String(code));
    assert.equal(calls(h, 'login').length, 1, String(code));
    assert.deepEqual([...new Set(calls(h, 'list_share').map(request => request.body._sid))], ['old-sid']);
    assert.equal(h.data.session.folderLoginRefused, true, 'remembered when the background is stopped');
    const again = await nas(undefined, { session: { folderLoginRefused: true } });
    assert.equal((await browse(again)).success, true);
    assert.equal(calls(again, 'login').length, 0);
    await h.send({ action: 'settingsUpdated', connection: { host: 'new-nas.example' } });
    assert.equal(h.data.session.folderLoginRefused, undefined, 'the next NAS is asked afresh');
  }
});

test('what File Station says to a borrowed session does not end it', async () => {
  const h = await nas(({ method }) => (method === 'list_share' ? refusal(119) : undefined),
    { session: { folderLoginRefused: true } });
  assert.equal((await browse(h)).success, false);
  assert.equal(h.data.session.sid, 'old-sid');
  assert.equal(calls(h, 'login').length, 0);
});

test('a trusted device gives File Station a sign-in of its own again', async () => {
  const h = await nas(({ method, body }) => (method === 'login' && body.get('otp_code')
    ? response({ success: true, data: { sid: 'with-code', did: 'token' } }) : undefined), { session: { folderLoginRefused: true } });
  assert.equal((await h.send({ action: 'testConnection', otpCode: '123456' })).success, true);
  await browse(h);
  assert.equal(calls(h, 'login').at(-1).body.session, 'FileStation');
  assert.equal(h.data.session.folderLoginRefused, undefined);
});

test('only shares this account can write to are offered', async () => {
  const h = await nas();
  await browse(h);
  assert.equal(calls(h, 'list_share')[0].body.onlywritable, 'true');
});

test('a missing Download Station is named, however DSM words it', async () => {
  const page = { ok: true, status: 200, json: async () => { throw new SyntaxError('unexpected character'); } };
  for (const [answer, text] of [[refusal(102), 'errWithCode:errNoDownloadStation|102'],
    [{ ok: false, status: 404 }, 'errNoDownloadStation'], [page, 'errNoDownloadStation']]) {
    const h = await nas(({ method }) => (method === 'list' ? answer : undefined));
    assert.equal((await h.send({ action: 'listTasks' })).error.message, text);
  }
  const h = await nas(({ method }) => (method === 'list' ? { ok: false, status: 403 } : undefined));
  assert.equal((await h.send({ action: 'listTasks' })).error.message, 'HTTP 403');
});

test('a busy NAS and an invalid session are explained', async () => {
  for (const [code, key] of [[109, 'err109'], [110, 'err109'], [111, 'err109'], [117, 'err109'], [118, 'err109'], [119, 'err119']]) {
    const h = await nas(({ method }) => (method === 'list' ? refusal(code) : undefined));
    assert.equal((await h.send({ action: 'listTasks' })).error.message, `errWithCode:${key}|${code}`);
  }
});

test('a refused bulk action names the downloads instead of DSM\'s ids', async () => {
  const titles = ['One', 'Two', 'Three', 'Four', 'Five'];
  const h = await nas(({ method }) => (method === 'list'
    ? response({ success: true, data: { tasks: titles.map((title, i) => ({ id: `dbid_${i}`, title, status: 'downloading' })) } })
    : method === 'pause' ? response({ success: true, data: titles.map((_, i) => ({ id: `dbid_${i}`, error: i === 4 ? 404 : 405 })) }) : undefined));
  const { error } = await h.send({ action: 'pauseAll', connection: h.connection });
  assert.equal(error.message, 'One, Two, Three +1: errWithCode:errTask405|405\nFive: errWithCode:errTask404|404');
});

test('progress reaches 100 % only with the last byte', async () => {
  const p = popup(await background());
  const shown = size_downloaded => {
    p.context.task = { status: 'downloading', size: 10000, additional: { transfer: { size_downloaded } } };
    return p.evaluate('calcProgress(task)');
  };
  assert.deepEqual([9951, 9999, 10000].map(shown), [99, 99, 100]);
});
