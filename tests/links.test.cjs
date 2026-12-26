/* Which links are read out of a text, and how they are written for the NAS. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { background, popup, response, success, plain } = require('./harness.cjs');

const A = 'https://download.example/a.zip', B = 'https://download.example/b.zip';
const MAGNET = 'magnet:?xt=urn:btih:0123456789abcdef&dn=Example';
const listing = tasks => response({ success: true, data: { tasks } });
const created = h => h.requests.filter(request => request.body.method === 'create').map(request => request.body.uri);
const MENU = { menuItemId: 'download-station-add', pageUrl: 'https://page.example/' };
const clickMenu = async (h, info) =>
  (await Promise.all(h.browser.contextMenus.onClicked.emit({ ...MENU, ...info }, { windowId: 1 })))[0];

test('links are read out of running text without what the text put around them', async () => {
  const { evaluate } = await background();
  const linksInText = text => plain(evaluate('linksInText')(text));
  for (const [text, expected] of [
    [`Get it at ${A}.`, [A]],
    [`(${A}), "${B}"!`, [A, B]],
    [`[Name](${A}) and <${B}>`, [A, B]],
    [`„${A}“ und «${B}»`, [A, B]],
    [`${A},${B};${MAGNET}`, [A, B, MAGNET]],
    ['https://wiki.example/Name_(2024)', ['https://wiki.example/Name_(2024)']],
    ['(https://wiki.example/Name_(2024))', ['https://wiki.example/Name_(2024)']],
    [`${A} ${A}\n${A}`, [A]],
    // The second address is part of the first one, not a link beside it.
    [`https://proxy.example/?url=${A}`, [`https://proxy.example/?url=${A}`]],
    ['nothttps://download.example/a.zip', []],
    ['Note: nothing here. Time: 10:30', []],
    ['mailto:someone@mail.example javascript:void(0)', []],
    ['', []], [undefined, []], [null, []],
  ]) assert.deepEqual(linksInText(text), expected, String(text));
});

test('the link list takes several links on a line apart and leaves everything else as it is', async () => {
  const { evaluate } = await background();
  const linksInList = text => plain(evaluate('linksInList')(text));
  for (const [text, expected] of [
    [`${A}\r\n${B}\n`, [A, B]],
    [`${A} ${B}`, [A, B]],
    [`1. ${A}\n2) ${B}`, [A, B]],
    [`"${A}",\n'${B}';`, [A, B]],
    [`${A}\n${A}`, [A]],
    // Copied by hand, the name of a magnet link may contain spaces.
    ['magnet:?xt=urn:btih:abc&dn=A long name', ['magnet:?xt=urn:btih:abc&dn=A long name']],
    ['https://download.example/really?!', ['https://download.example/really?!']],
    ['not a link', ['not a link']],
    ['\n  \n', []],
  ]) assert.deepEqual(linksInList(text), expected, text);
});

test('the popup sends every link of its list once', async () => {
  const h = await background(async (_, options) =>
    (options.body?.get('method') === 'list' ? listing([]) : success()));
  const p = popup(h);
  await p.evaluate('loadSettings()');
  p.nodes.get('bulkLinks').value = `${A}\n${A} ${B}\n(${B})`;
  await p.api.addBulkLinks();
  assert.deepEqual(created(h), [`${A},${B}`]);
  assert.equal(h.data.session.lastAdd?.added ?? 2, 2);
  assert.equal(p.nodes.get('bulkLinks').value, '');
});

test('a repeated link in one request becomes one download, whoever sent the request', async () => {
  const h = await background();
  const result = await h.api.addDownloadTasksBulk([A, B, A], '');
  assert.deepEqual(created(h), [`${A},${B}`]);
  assert.equal(result.added, 2);
});

test('commas in a magnet link are escaped, those in a web address are still refused', async () => {
  const magnet = 'magnet:?xt=urn:btih:abc&dn=One, two,three';
  const h = await background(async (_, options) =>
    (options.body?.get('method') === 'list' ? listing([]) : success()));
  const result = await h.api.addDownloadTasksBulk([magnet, B], '');
  assert.equal(result.success, true);
  assert.deepEqual(created(h), [`magnet:?xt=urn:btih:abc&dn=One%2C two%2Cthree,${B}`]);

  const refused = await h.api.addDownloadTasksBulk(['https://download.example/a,b.zip'], '');
  assert.equal(refused.success, false);
  assert.equal(refused.errorMessage, 'linkHasComma');
  assert.equal(created(h).length, 1);
});

test('a magnet link with a comma is found again however the NAS writes it', async () => {
  const magnet = 'magnet:?xt=urn:btih:abc&dn=One,two';
  for (const listed of [magnet, magnet.replace(',', '%2C')]) {
    const h = await background(async (_, options) => {
      const method = options.body?.get('method');
      if (method === 'create') throw new TypeError('no answer');
      return method === 'list'
        ? listing([{ id: 'a', status: 'downloading', additional: { detail: { uri: listed } } }]) : success();
    });
    const result = await h.api.addDownloadTasksBulk([magnet], '');
    assert.equal(result.success, true, listed);
    assert.equal(result.added, 1, listed);
  }
});

test('a magnet link with a comma can be repeated', async () => {
  const h = await background(async (_, options) => (options.body?.get('method') === 'delete'
    ? response({ success: true, data: [{ id: 'a', error: 0 }] }) : success()));
  const result = await h.api.apiRetryTask('a', 'magnet:?xt=urn:btih:abc&dn=One,two', '');
  assert.equal(result.success, true);
  assert.deepEqual(created(h), ['magnet:?xt=urn:btih:abc&dn=One%2Ctwo']);
});

test('a right-click on a mail or script link offers the links selected around it instead', async () => {
  for (const linkUrl of ['mailto:someone@mail.example', 'javascript:void(0)', 'tel:123']) {
    const h = await background();
    const result = await clickMenu(h, { linkUrl, selectionText: `Text ${MAGNET} text` });
    assert.equal(result.success, true, linkUrl);
    assert.deepEqual(created(h), [MAGNET], linkUrl);
  }
});

test('a right-click on a link the NAS cannot take says so and sends nothing', async () => {
  const h = await background();
  await clickMenu(h, { linkUrl: 'mailto:someone@mail.example' });
  await h.evaluate('addQueue');
  assert.deepEqual(h.requests, []);
  assert.deepEqual(h.notifications.map(({ title, message }) => ({ title, message })),
    [{ title: 'notifyFailed', message: 'linkUnsupported' }]);

  // Running text without any link was never offered, so there is nothing to explain.
  const plainText = await background();
  await clickMenu(plainText, { selectionText: 'no link here' });
  assert.deepEqual(plainText.notifications, []);
});

test('the menu entry is hidden where there is nothing to download', async () => {
  const h = await background();
  const updates = [];
  h.browser.contextMenus.update = (_, change) => { updates.push(change.visible); };
  const shown = async info => {
    h.browser.contextMenus.onShown.emit({ menuIds: ['download-station-add'], ...info }, { id: 1 });
    await Promise.resolve();
    return updates.at(-1);
  };
  assert.equal(await shown({ contexts: ['link'], linkUrl: A }), true);
  assert.equal(await shown({ contexts: ['link'], linkUrl: 'mailto:someone@mail.example' }), false);
  assert.equal(await shown({ contexts: ['link', 'selection'],
    linkUrl: 'mailto:someone@mail.example', selectionText: MAGNET }), true);
  assert.equal(await shown({ contexts: ['selection'], selectionText: `(${A})` }), true);
  assert.equal(await shown({ contexts: ['selection'], selectionText: 'no link' }), false);
});
