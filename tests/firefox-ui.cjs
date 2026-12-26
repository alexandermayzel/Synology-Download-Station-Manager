/* Real Firefox + a temporary extension/profile and a local simulated NAS.
 * Run: npm run test:firefox (set FIREFOX_BIN if Firefox is not in its usual location).
 * No user profile, credentials or real NAS are used. Screenshots: test-results/.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { randomUUID } = require('node:crypto');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'test-results');
const runtimeFiles = ['manifest.json', 'actions.js', 'background.js', 'content.js', 'LICENSE',
  'popup', '_locales', 'icons', 'fonts'];
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const requests = [];
let tasks = [], pauseReply = null, unpacked = false;
const server = http.createServer(async (request, response) => {
  const parsed = new URL(request.url, 'http://127.0.0.1');
  if (!parsed.pathname.startsWith('/webapi/')) {
    response.writeHead(404); response.end(); return;
  }
  let text = '';
  for await (const chunk of request) text += chunk;
  const params = request.method === 'POST' ? new URLSearchParams(text) : parsed.searchParams;
  const api = params.get('api'), method = params.get('method');
  requests.push(Object.fromEntries(params));
  let result = { success: true };
  if (api === 'SYNO.API.Info') {
    result.data = {
      'SYNO.API.Auth': { path: 'auth.cgi', minVersion: 1, maxVersion: 7 },
      'SYNO.DownloadStation.Task': { path: 'DownloadStation/task.cgi', minVersion: 1, maxVersion: 3 },
      'SYNO.FileStation.List': { path: 'entry.cgi', minVersion: 1, maxVersion: 2 },
      'SYNO.FileStation.Extract': { path: 'entry.cgi', minVersion: 1, maxVersion: 2 },
    };
  } else if (api === 'SYNO.API.Auth' && method === 'login') {
    result.data = { sid: `firefox-test-${params.get('session')}`, did: 'firefox-test-device' };
  } else if (api === 'SYNO.DownloadStation.Task' && method === 'list') {
    result.data = { tasks, total: tasks.length };
  } else if (api === 'SYNO.DownloadStation.Task' && method === 'pause') {
    await new Promise(resolve => { pauseReply = resolve; });
    tasks = tasks.map(task => ({ ...task, status: 'paused', additional: { ...task.additional,
      transfer: { ...task.additional.transfer, speed_download: 0 } } }));
  } else if (api === 'SYNO.DownloadStation.Task' && method === 'delete') {
    const ids = params.get('id').split(',');
    tasks = tasks.filter(task => !ids.includes(task.id));
    result.data = ids.map(id => ({ id, error: 0 }));
  } else if (api === 'SYNO.FileStation.List' && method === 'getinfo') {
    result.data = { files: JSON.parse(params.get('path')).map(path => ({ path, isdir: false })) };
  } else if (api === 'SYNO.FileStation.Extract' && method === 'start') {
    result.data = { taskid: JSON.parse(params.get('password')) };
  } else if (api === 'SYNO.FileStation.Extract' && method === 'status') {
    if (JSON.parse(params.get('taskid')) === 'wrong') result = { success: false, error: { code: 1403 } };
    else result.data = { finished: unpacked, progress: unpacked ? 1 : 0.4 };
  } else if (api === 'SYNO.FileStation.List') {
    const parent = params.get('folder_path') || '';
    const names = parent === '' ? ['downloads', 'video'] : parent === '/downloads' ? ['Films', 'Music'] : [];
    const entries = names.map(name => ({ name, path: parent + '/' + name, isdir: true }));
    result.data = { [method === 'list_share' ? 'shares' : 'files']: entries, total: entries.length };
  }
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(result));
});

async function main() {
  const puppeteer = await import('puppeteer-core');
  const candidates = [process.env.FIREFOX_BIN,
    process.platform === 'win32' ? 'C:/Program Files/Mozilla Firefox/firefox.exe' : null,
    process.platform === 'darwin' ? '/Applications/Firefox.app/Contents/MacOS/firefox' : null,
    '/usr/bin/firefox', '/usr/bin/firefox-esr'].filter(Boolean);
  const executablePath = candidates.find(file => fs.existsSync(file));
  if (!executablePath) throw new Error('Firefox not found. Set FIREFOX_BIN to its executable.');
  fs.mkdirSync(output, { recursive: true });
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'sdsm-firefox-'));
  for (const relative of runtimeFiles) fs.cpSync(path.join(root, relative), path.join(staging, relative), { recursive: true });
  const uuid = randomUUID();
  let firefox, page;
  const checks = [];
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    firefox = await puppeteer.launch({ browser: 'firefox', executablePath, headless: true,
      // Firefox 159+ requires this opt-in to automate extension pages. It is
      // scoped to this disposable browser, never the user's normal profile.
      env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
      defaultViewport: { width: 640, height: 600 },
      extraPrefsFirefox: {
        'extensions.webextensions.uuids': JSON.stringify({ [manifest.browser_specific_settings.gecko.id]: uuid }),
        'browser.shell.checkDefaultBrowser': false,
      },
    });
    await firefox.installExtension(staging);
    console.log('Firefox started and temporary extension installed:', await firefox.version());
    page = await firefox.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const url = `moz-extension://${uuid}/popup/popup.html`;
    // Extension documents do not emit all navigation events Puppeteer's HTTP
    // watcher expects. Await the native BiDi navigation/readiness instead.
    await page.mainFrame().browsingContext.navigate(url, 'none');
    await page.waitForFunction(() => document.getElementById('loadingOverlay')?.style.display === 'none');
    console.log('Initial popup is ready');
    await page.evaluate(async port => {
      await browser.storage.local.set({ protocol: 'http', host: '127.0.0.1', port,
        username: 'test-user', password: 'test-password', defaultDestination: 'downloads',
        autoCaptureMagnets: false, notificationsEnabled: false });
    }, server.address().port);
    await page.mainFrame().browsingContext.navigate(url + '?configured', 'none');
    await page.waitForFunction(() => document.getElementById('statusText')?.textContent.startsWith(browser.i18n.getMessage('connected')));
    const check = name => { checks.push(name); console.log('PASS', name); };
    const settle = async () => {
      await page.mouse.move(0, 0);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(document.getAnimations().filter(animation =>
          animation.effect.getComputedTiming().iterations !== Infinity).map(animation => animation.finished.catch(() => {})));
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
    };
    check('Temporary extension loads and connects through its real background script');

    await page.click('#tab-settings');
    await page.evaluate(() => {
      document.getElementById('connectionSection').open = false;
      document.getElementById('downloadsSection').open = true;
    });
    assert.equal(await page.$('#btnSaveDest'), null);
    await page.click('#btnBrowseDefaultDestination');
    await page.waitForFunction(() => document.getElementById('folderDialog').open
      && document.getElementById('folderList').getAttribute('aria-busy') === 'false');
    assert.equal(requests.filter(r => r.api === 'SYNO.FileStation.List').at(-1).folder_path, '/downloads');
    await page.click('#folderList button');
    await page.waitForFunction(() => document.getElementById('folderList').getAttribute('aria-busy') === 'false');
    await page.click('#btnFolderSelect');
    await page.waitForFunction(() => !document.getElementById('folderDialog').open);
    assert.equal(await page.evaluate(async () => (await browser.storage.local.get('defaultDestination')).defaultDestination), 'downloads/Films');
    check('Folder picker starts at the current destination and saves its selection directly');
    assert.ok(requests.filter(r => r.api === 'SYNO.FileStation.List').every(r => r._sid === 'firefox-test-FileStation'));
    assert.ok(requests.filter(r => r.api === 'SYNO.DownloadStation.Task').every(r => r._sid === 'firefox-test-DownloadStation'));
    check('Folder picker and downloads each use a sign-in of their own');

    const browseWidth = await page.$eval('#btnBrowseDefaultDestination', element => element.getBoundingClientRect().width);
    await page.$eval('#defaultDestination', element => {
      element.value = 'downloads/Manual'; element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(await page.$eval('#btnBrowseDefaultDestination', element => element.textContent),
      await page.evaluate(() => browser.i18n.getMessage('save')));
    assert.equal(await page.$eval('#btnBrowseDefaultDestination', element => element.getBoundingClientRect().width), browseWidth);
    await page.focus('#defaultDestination');
    await page.keyboard.press('Enter');
    await page.waitForFunction(async () => (await browser.storage.local.get('defaultDestination')).defaultDestination === 'downloads/Manual');
    await page.waitForFunction(() => document.getElementById('btnBrowseDefaultDestination').textContent === browser.i18n.getMessage('destinationBrowse'));
    check('Manual path edits switch to Save, Enter persists, button width stays stable');
    await settle();
    await page.screenshot({ path: path.join(output, 'firefox-settings.png') });

    await page.evaluate(() => {
      document.getElementById('connectionSection').open = true;
      document.getElementById('host').value = 'https://someone@nas.example';
    });
    await page.click('#btnSaveConnection');
    assert.equal(await page.evaluate(async () => (await browser.storage.local.get('host')).host), '127.0.0.1');
    assert.equal(await page.$eval('#connMessage', element => element.hidden), false);
    await page.$eval('#host', element => { element.value = '127.0.0.1'; element.dispatchEvent(new Event('input')); });
    check('Invalid NAS host is rejected without overwriting the working connection');

    const address = () => page.evaluate(() => ['protocol', 'host', 'port'].map(id => document.getElementById(id).value));
    const paste = text => page.evaluate(value => {
      const host = document.getElementById('host');
      host.value = value;
      host.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: value }));
    }, text);
    await paste('https://nas.example:5001/');
    assert.deepEqual(await address(), ['https', 'nas.example', '5001']);
    await page.select('#protocol', 'http');
    assert.deepEqual(await address(), ['http', 'nas.example', '5000']);
    assert.equal(await page.$eval('#protocolWarning', element => element.hidden), false);
    await paste(`http://127.0.0.1:${server.address().port}`);
    assert.deepEqual(await address(), ['http', '127.0.0.1', String(server.address().port)]);
    check('A pasted address fills protocol, host and port, and DSM\'s port follows the protocol');

    await page.evaluate(() => { document.getElementById('taskOptionsSection').open = true; });
    const arrows = await page.evaluate(() => {
      const row = document.querySelectorAll('#orderList .order-item')[1];
      const up = row.querySelector('[data-move="up"]'), focused = [];
      up.focus();
      up.click();
      focused.push(document.activeElement === row.querySelector('[data-move="down"]') && up.disabled);
      const down = document.activeElement;
      down.click();
      focused.push(document.activeElement === down);
      return focused;
    });
    assert.deepEqual(arrows, [true, true]);
    check('Arrow buttons of the status order keep the keyboard focus');

    await page.click('#tab-add');
    await page.click('#tab-tasks');
    await page.waitForFunction(() => !document.querySelector('#taskList [data-task-id]'));
    await page.click('#tab-add');
    tasks = [{ id: 'test-download', title: 'Added directly on the simulated NAS', status: 'downloading', type: 'http', size: 1000,
      additional: { detail: { uri: 'https://example.invalid/test.zip', destination: 'downloads/Manual' },
        transfer: { size_downloaded: 100, speed_download: 20, speed_upload: 0 } } }];
    await page.click('#tab-tasks');
    await page.waitForSelector('[data-action="pauseTask"][data-task-id="test-download"]');
    check('Reopening the idle Tasks tab fetches tasks added by another client');
    await page.click('[data-action="pauseTask"][data-task-id="test-download"]');
    await page.waitForFunction(() => document.querySelector('[data-action="pauseTask"][data-task-id="test-download"]').disabled);
    await page.click('#btnRefresh');
    await page.waitForFunction(() => !document.getElementById('btnRefresh').disabled);
    assert.equal(await page.$eval('[data-action="pauseTask"][data-task-id="test-download"]', element => element.disabled), true);
    assert.equal(requests.filter(r => r.method === 'pause').length, 1);
    pauseReply(); pauseReply = null;
    await page.waitForSelector('[data-action="resumeTask"][data-task-id="test-download"]');
    check('Pending task actions remain locked after a real DOM refresh');

    tasks = ['extract_failed_wrong_password', 'extract_failed_disk_full', 'broken_link'].map(error_detail => ({
      id: error_detail, title: 'A long archive name that has to give way to its label.part1.rar', status: 'error',
      type: 'http', size: 1000, status_extra: { error_detail },
      additional: { detail: { uri: 'https://example.invalid/a.rar', destination: 'downloads' },
        transfer: { size_downloaded: 990, speed_download: 0, speed_upload: 0 } } }));
    await page.click('#btnRefresh');
    await page.waitForFunction(() => document.querySelectorAll('#taskList .task').length === 3);
    const failures = await page.evaluate(() => [...document.querySelectorAll('#taskList .task')].map(card => {
      const retry = card.querySelector('[data-field="retryBtn"]');
      return { label: card.querySelector('[data-field="badge"]').textContent, disabled: retry.disabled,
        shown: !retry.hidden, title: retry.title, nameWidth: card.querySelector('.task-name').clientWidth,
        overflow: card.scrollWidth > card.clientWidth };
    }));
    const text = (...message) => page.evaluate((key, subs) => browser.i18n.getMessage(key, subs), message[0], message.slice(1));
    const [unpacking, failedLabel, again] = [await text('statusExtractFailed'), await text('statusFailed'), await text('extractAgain')];
    assert.deepEqual(failures.map(failure => failure.label), [unpacking, unpacking, failedLabel]);
    assert.deepEqual(failures.map(failure => failure.title === again), [true, true, false]);
    assert.ok(failures.every(failure => !failure.disabled));
    assert.ok(failures.every(failure => failure.shown && !failure.overflow && failure.nameWidth > 100));
    await settle();
    await page.screenshot({ path: path.join(output, 'firefox-extraction-failed.png') });
    check('A failed extraction has its own label, and Retry offers to extract again');

    const dialogState = () => page.evaluate(() => ({
      open: document.getElementById('archiveDialog').open,
      go: !document.getElementById('btnArchiveExtract').disabled,
      focused: document.activeElement.id,
      overflow: document.getElementById('archiveDialog').scrollWidth > document.getElementById('archiveDialog').clientWidth }));
    await page.click('#taskList .task [data-field="retryBtn"]');
    let dialog = await dialogState();
    assert.deepEqual([dialog.open, dialog.go, dialog.focused, dialog.overflow], [true, false, 'archiveDialogPassword', false]);
    await page.keyboard.type('wrong');
    await settle();
    await page.screenshot({ path: path.join(output, 'firefox-extract-again.png') });
    await page.keyboard.press('Enter');
    assert.equal((await dialogState()).open, false, 'closes by itself');
    const wrongPassword = await text('detail_extract_failed_wrong_password');
    await page.waitForFunction(expected => document.getElementById('taskStatus').textContent.endsWith(`: ${expected}`)
      && !document.querySelector('#taskList .task [data-field="retryBtn"]').disabled, {}, wrongPassword);
    await settle();
    await page.screenshot({ path: path.join(output, 'firefox-wrong-password.png') });
    await page.click('#taskList .task [data-field="retryBtn"]');
    dialog = await dialogState();
    assert.deepEqual([dialog.open, dialog.go, dialog.focused], [true, false, 'archiveDialogPassword']);
    await page.keyboard.type('right');
    await page.click('#btnArchiveExtract');
    assert.equal((await dialogState()).open, false);
    await page.waitForFunction(() => document.querySelector('#taskList .task [data-field="pct"]').textContent === '40%');
    assert.equal(await page.$eval('#taskList .task [data-field="badge"]', element => element.textContent), await text('statusExtracting'));
    await settle();
    await page.screenshot({ path: path.join(output, 'firefox-extracting.png') });
    unpacked = true;
    const done = await text('archiveExtracted', 'A long archive name that has to give way to its label.part1.rar');
    await page.waitForFunction(expected => document.getElementById('taskStatus').textContent.includes(expected)
      && document.querySelector('#taskList .bar-fill.done'), {}, done);
    // Both tasks of that archive are finished, whatever DSM says; the broken link is not.
    const labels = () => page.$$eval('#taskList .task [data-field="badge"]', badges => badges.map(badge => badge.textContent));
    const finished = await text('statusFinished');
    assert.deepEqual((await labels()).sort(), [finished, finished, failedLabel].sort());
    assert.equal(tasks.length, 3);
    await page.click('#btnRefresh');
    await page.waitForFunction(() => !document.getElementById('btnRefresh').disabled);
    assert.deepEqual((await labels()).sort(), [finished, finished, failedLabel].sort());
    await settle();
    await page.screenshot({ path: path.join(output, 'firefox-extracted.png') });
    await page.click('#btnClear');
    await page.waitForFunction(() => document.querySelectorAll('#taskList .task').length === 1);
    assert.deepEqual(tasks.map(task => task.id), ['broken_link'], 'and are cleared like any finished download');
    assert.deepEqual(requests.filter(r => r.api === 'SYNO.FileStation.Extract' && r.method === 'start')
      .map(r => [JSON.parse(r.file_path), JSON.parse(r.password), r.create_subfolder]),
    ['wrong', 'right'].map(password => ['/downloads/A long archive name that has to give way to its label.part1.rar', password, 'true']));
    assert.equal(requests.filter(r => r.method === 'create').length, 0);
    assert.ok(!(await page.evaluate(async () => JSON.stringify([await browser.storage.local.get(), await browser.storage.session.get()]))).includes('right"'));
    check('The archive on the NAS is unpacked with a new password, in the background, without another download');

    await page.click('#tab-settings');
    await page.evaluate(() => { document.getElementById('downloadsSection').open = true; });
    await page.click('#extractArchives');
    await page.click('#tab-add');
    await settle();
    const layout = await page.evaluate(() => {
      const style = id => {
        const element = document.getElementById(id), css = getComputedStyle(element);
        return [element.getBoundingClientRect().height, css.fontSize, css.padding, css.borderRadius];
      };
      return { browse: style('btnBrowseAddDestination'), clear: style('btnClearList'),
        linksHeight: document.getElementById('bulkLinks').getBoundingClientRect().height,
        overflow: document.documentElement.scrollWidth > innerWidth,
        passwordVisible: !document.getElementById('archivePasswordField').hidden };
    });
    assert.deepEqual(layout.browse, layout.clear);
    assert.ok(layout.linksHeight >= 96);
    assert.equal(layout.overflow, false);
    assert.equal(layout.passwordVisible, true);
    await page.screenshot({ path: path.join(output, 'firefox-add-password.png') });
    check('Compact Add layout preserves link space and matching button styles with password visible');
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(output, 'firefox-results.json'), JSON.stringify({
      browser: await firefox.version(), checks, errors, requests: requests.length,
      note: 'Real temporary Firefox extension with a local simulated NAS. Signed installation and real NAS remain separate checks.',
    }, null, 2));
    console.log(`Firefox UI checks passed: ${checks.length}; no real NAS used.`);
  } catch (error) {
    console.error('Firefox diagnostic:', await page?.evaluate(async () => ({
      url: location.href, status: document.getElementById('statusText')?.textContent,
      message: document.getElementById('connMessage')?.textContent,
      problem: document.getElementById('connectionProblem')?.textContent,
      permission: document.getElementById('nasPermissionMessage')?.textContent,
      grants: await browser.permissions.getAll(),
    })).catch(String));
    console.error('Simulated NAS methods:', requests.map(({ api, method }) => ({ api, method })));
    throw error;
  } finally {
    pauseReply?.();
    await firefox?.close();
    await new Promise(resolve => server.close(resolve));
    // Delete only the exact disposable directory this test created.
    const resolved = fs.realpathSync(staging), temporaryRoot = fs.realpathSync(os.tmpdir());
    if (path.dirname(resolved) !== temporaryRoot || !path.basename(resolved).startsWith('sdsm-firefox-')) {
      throw new Error('Unexpected temporary extension directory; refusing cleanup');
    }
    fs.rmSync(resolved, { recursive: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
