/* Run with: node --test tests/regression.test.cjs
 *
 * Without a Node installation, VS Code's own runtime does the job:
 *   $env:ELECTRON_RUN_AS_NODE = "1"
 *   & "$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe" tests\regression.test.cjs
 *
 * Values crossing back from the vm context carry that context's prototypes, so
 * deepEqual on them needs `plain()` — assert/strict compares prototypes too.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const scripts = { actions: read('actions.js'), background: read('background.js'),
  popup: read('popup/popup.js') };
const defaults = { protocol: 'https', host: 'old-nas.example', port: 5001,
  username: 'test-user', password: 'test-password' };
const apis = { authPath: 'auth.cgi', authVersion: 7, taskPath: 'DownloadStation/task.cgi', taskVersion: 3 };
const response = data => ({ ok: true, status: 200, json: async () => data });
const success = () => response({ success: true });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const plain = value => JSON.parse(JSON.stringify(value));
/** Let pending work run until `ready()` holds. The harness has no real clock to wait on. */
const until = async (ready, turns = 1000) => {
  for (let turn = 0; !ready(); turn++) {
    if (turn === turns) throw new Error('condition never became true');
    await new Promise(resolve => setImmediate(resolve));
  }
};

function event() {
  const listeners = new Set();
  return { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn),
    emit: (...args) => [...listeners].map(fn => fn(...args)) };
}

/**
 * A match pattern as Firefox applies it — including what it cannot express.
 *
 * The host is compared against the hostname, so a pattern carrying a port
 * matches nothing at all (bug 1362809). That is not a shortcut here: it is the
 * trap itself, and a harness that waved filters through let a listener which
 * could never fire look perfectly healthy.
 */
function matchPattern(pattern, url) {
  const parts = /^(\*|https?):\/\/(\*|(?:\*\.)?[^/]+)(\/.*)$/.exec(pattern);
  if (!parts) return false;
  let target;
  try { target = new URL(url); } catch { return false; }
  const [, scheme, host, path] = parts;
  if (scheme !== '*' && `${scheme}:` !== target.protocol) return false;
  if (host !== '*' && host !== target.hostname) return false;
  const escaped = path.split('*').map(bit => bit.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${escaped}$`).test(target.pathname + target.search);
}

function makeBrowser({ local = {}, session = {},
  grantedOrigins = ['http://*/*', 'https://*/*'], grantRequests = true } = {}) {
  const changes = event();
  let userGesture = false;
  const withUserGesture = fn => {
    const previous = userGesture;
    userGesture = true;
    // Firefox's permission prompt must be called directly from the input
    // handler. An async continuation does not inherit this harness gesture.
    try { return fn(); } finally { userGesture = previous; }
  };
  const permissionAdded = event(), permissionRemoved = event();
  const permissionState = {
    grantedOrigins: new Set(grantedOrigins), requestGranted: grantRequests,
    requests: [], checks: [], gestureViolations: [],
    grant(origins) {
      const added = origins.filter(origin => !this.grantedOrigins.has(origin));
      for (const origin of added) this.grantedOrigins.add(origin);
      if (added.length) queueMicrotask(() => permissionAdded.emit({ origins: added }));
    },
    revoke(origins) {
      const removed = origins.filter(origin => this.grantedOrigins.delete(origin));
      if (removed.length) queueMicrotask(() => permissionRemoved.emit({ origins: removed }));
    },
  };
  const hasOrigins = origins => origins.every(origin => [...permissionState.grantedOrigins]
    .some(granted => granted === '<all_urls>' || matchPattern(granted, origin)));
  const permissions = {
    onAdded: permissionAdded, onRemoved: permissionRemoved,
    async contains(request) {
      permissionState.checks.push(plain(request));
      return hasOrigins(request.origins ?? []);
    },
    async request(request) {
      permissionState.requests.push(plain(request));
      if (!userGesture) {
        permissionState.gestureViolations.push(plain(request));
        throw new Error('permissions.request must be called from a user input handler');
      }
      // Firefox answers already-held rights silently; a configured denial
      // represents the choice for new rights, not revocation of existing ones.
      if (hasOrigins(request.origins ?? [])) return true;
      if (!permissionState.requestGranted) return false;
      permissionState.grant([...request.origins ?? []]);
      return true;
    },
    async remove(request) { permissionState.revoke([...request.origins ?? []]); return true; },
    async getAll() { return { origins: [...permissionState.grantedOrigins], permissions: [] }; },
  };
  const data = { local: { ...defaults, ...local }, session: { sid: 'old-sid', apiPaths: apis, ...session } };
  const writes = [];
  const area = name => ({
    async get(keys = null) {
      const stored = data[name];
      if (keys === null) return structuredClone(stored);
      if (typeof keys === 'string') return structuredClone({ [keys]: stored[keys] });
      if (Array.isArray(keys)) return structuredClone(Object.fromEntries(keys.filter(k => k in stored).map(k => [k, stored[k]])));
      return structuredClone({ ...keys, ...Object.fromEntries(Object.keys(keys).filter(k => k in stored).map(k => [k, stored[k]])) });
    },
    async set(values) {
      values = structuredClone(values);
      writes.push({ area: name, values });
      const delta = {};
      for (const [key, value] of Object.entries(values)) {
        if (JSON.stringify(data[name][key]) === JSON.stringify(value)) continue;
        delta[key] = { oldValue: data[name][key], newValue: value };
        data[name][key] = value;
      }
      if (Object.keys(delta).length) queueMicrotask(() => changes.emit(delta, name));
    },
    async remove(keys) {
      const delta = {};
      for (const key of [].concat(keys)) {
        if (!(key in data[name])) continue;
        delta[key] = { oldValue: data[name][key] };
        delete data[name][key];
      }
      if (Object.keys(delta).length) queueMicrotask(() => changes.emit(delta, name));
    },
    async clear() { await this.remove(Object.keys(data[name])); },
  });
  const alarmCalls = [], activeAlarms = new Set(), notifications = [], badges = [];
  const popupCalls = [], tabCalls = [];
  const extensionViews = new Map();
  const contentReceivers = new Map();
  // The filter each registration asks for is kept, and applied: what this
  // listener is allowed to see is the point of it, not an implementation
  // detail, and an event that the real filter would never deliver must not
  // reach the handler here either.
  const errorFilters = [], startFilters = [];
  const errorListeners = new Map(), startListeners = new Map();
  const deliver = (listeners, details) => [...listeners]
    .filter(([, filter]) => (filter?.urls ?? []).some(pattern => matchPattern(pattern, details.url)))
    .map(([fn]) => fn(details));
  const listening = (filters, listeners) => ({
    addListener: (fn, filter) => { filters.push(filter); listeners.set(fn, filter); },
    removeListener: fn => listeners.delete(fn),
    emit: details => deliver(listeners, details),
  });
  const webRequest = {
    onErrorOccurred: listening(errorFilters, errorListeners),
    // Nothing is read from this one but the requestId, which is what ties a
    // refusal to the request that met it. Filtered exactly like the other, so
    // a test cannot bind an id through a filter the real one would not deliver.
    onBeforeRequest: listening(startFilters, startListeners),
  };
  const runtime = { onMessage: event(), onConnect: event(), onInstalled: event(), onStartup: event() };
  runtime.sendMessage = message => new Promise(resolve => {
    // Firefox does not forward the page's user-input flag with a runtime
    // message. A background listener must not borrow the sender's gesture.
    const previous = userGesture;
    userGesture = false;
    try { runtime.onMessage.emit(message, { url: runtime.getURL('popup/popup.html') }, resolve); }
    finally { userGesture = previous; }
  });
  runtime.connect = port => {
    port.sender ??= { url: runtime.getURL('popup/popup.html') };
    port.onDisconnect = event(); runtime.onConnect.emit(port); return port;
  };
  runtime.getURL = path => `moz-extension://test-extension/${path}`;
  runtime.getPlatformInfo = async () => ({ os: 'win' });
  const browser = {
    storage: { local: area('local'), session: area('session'), onChanged: changes }, runtime,
    permissions,
    extension: { getViews: ({ type } = {}) => [...extensionViews]
      .filter(([, viewType]) => type === undefined || type === viewType).map(([view]) => view) },
    i18n: { getMessage: (key, subs = []) => key + (subs.length ? ':' + subs.join('|') : ''), getUILanguage: () => 'en' },
    alarms: { onAlarm: event(),
      create: (name, options) => { activeAlarms.add(name); alarmCalls.push({ name, options, created: true }); },
      clear: async name => { activeAlarms.delete(name); alarmCalls.push({ name, created: false }); return true; },
      get: async name => (activeAlarms.has(name) ? { name } : undefined) },
    notifications: { create: async info => { notifications.push(info); return 'notification'; } },
    // What the badge was told, in order: a stale answer overwriting a newer
    // one is invisible unless the writes themselves are on record.
    action: { setBadgeText: info => badges.push(info?.text), setBadgeBackgroundColor() {},
      setBadgeTextColor() {}, async openPopup(options) { popupCalls.push(plain(options ?? {})); } },
    tabs: {
      async create(options) { tabCalls.push(plain(options)); return { id: tabCalls.length, ...options }; },
      async query() { return [...contentReceivers.keys()].map(id => ({ id })); },
      async sendMessage(tabId, message) {
        const receiver = contentReceivers.get(tabId);
        if (!receiver) throw new Error('No content script in this tab');
        receiver.emit(message);
      },
    },
    contextMenus: { onShown: event(), onClicked: event(), removeAll: fn => fn(), create() {}, update() {}, refresh() {} },
    webRequest,
  };
  return { browser, data, writes, alarmCalls, notifications, badges, popupCalls, tabCalls, errorFilters, startFilters,
    webRequest, permissionState, withUserGesture, extensionViews, contentReceivers };
}

/**
 * Just enough document for a page to be mounted against: look an element up by
 * id, set a value, call the listener it registered.
 */
function domStub(withUserGesture = fn => fn()) {
  const nodes = new Map();
  const node = id => {
    const listeners = {}, classes = new Set();
    return { id, value: '', textContent: '', hidden: false, disabled: false, readOnly: false, checked: false,
      dataset: {}, style: {}, attributes: {}, open: false, listeners,
      classList: { add: x => classes.add(x), remove: x => classes.delete(x),
        contains: x => classes.has(x),
        toggle(x, on) { if (on) classes.add(x); else classes.delete(x); } },
      addEventListener(type, fn) {
        const listener = ['click', 'change', 'input', 'keydown'].includes(type)
          ? (...args) => withUserGesture(() => fn(...args)) : fn;
        // Several listeners for one event all run, as they do in the browser.
        // The answer is the last one's.
        const earlier = listeners[type];
        listeners[type] = earlier ? (...args) => { earlier(...args); return listener(...args); } : listener;
      },
      setAttribute(key, value) { this.attributes[key] = value; },
      // No tree is kept here — appendChild and replaceChildren are stubs — so
      // nothing is ever inside anything else. Reflexive and no more, rather
      // than a "yes" that would let a focus test pass without a focus.
      contains(el) { return el === this; },
      querySelectorAll: () => [], querySelector: () => node(''),
      replaceChildren() {}, appendChild() {}, append() {}, focus() {}, select() {},
      // Enough of a <template> for renderTasks to stamp out task cards.
      content: { firstElementChild: { cloneNode: () => node('') } },
    };
  };
  const document = { getElementById(id) { if (!nodes.has(id)) nodes.set(id, node(id)); return nodes.get(id); },
    querySelectorAll: () => [], createElement: () => node(''), createDocumentFragment: () => node(''), documentElement: {} };
  return { nodes, document };
}

async function background(fetchImpl = success, storage = {}) {
  const h = makeBrowser(storage);
  const requests = [];
  let now = 100000;
  // Never fires by itself: a test calls the recorded function where it matters.
  const intervals = new Map();
  let intervalId = 0;
  class Clock extends Date { static now() { return now; } }
  const context = vm.createContext({ browser: h.browser, URL, URLSearchParams, FormData, Blob, Date: Clock,
    AbortController,
    AbortSignal: { timeout: ms => ({ timeout: ms }),
      any: signals => AbortSignal.any(signals.filter(signal => typeof signal?.addEventListener === 'function')) },
    setTimeout(fn, ms) { now += ms; queueMicrotask(fn); return 1; },
    setInterval(fn, ms) { intervals.set(++intervalId, { fn, ms }); return intervalId; },
    clearInterval: id => { intervals.delete(id); },
    async fetch(url, options = {}) {
      const body = options.body;
      requests.push({ url, body: body ? Object.fromEntries(body.entries()) : {},
        method: options.method ?? 'GET', redirect: options.redirect });
      return fetchImpl(url, options);
    },
  });
  vm.runInContext(scripts.actions + '\n' + scripts.background, context);
  const evaluate = code => vm.runInContext(code, context);
  await evaluate('stateReady');
  const api = evaluate('({ apiFetch, apiAddTaskBatch, addBatchWithDetail, apiBulkTaskAction, apiRetryTask, apiLogout, recordForPopup, readConnectionVersion, addDownloadTasksBulk })');
  // What the popup would have received with its task list, and sends back with every action on it.
  const connection = evaluate('connectionKey')(h.data.local);
  return { ...h, context, evaluate, api, requests, connection, intervals, passTime: ms => { now += ms; }, send: message => h.browser.runtime.sendMessage(message) };
}

function popup(h = makeBrowser(), { view = 'popup', hash = '' } = {}) {
  const { nodes, document } = domStub(h.withUserGesture);
  const timers = new Map();
  const ports = new Set();
  let timerId = 0;
  const window = {
    document, location: new URL(`moz-extension://test-extension/popup/popup.html${hash}`), closed: false,
    close() {
      if (window.closed) return;
      window.closed = true;
      h.extensionViews.delete(window);
      timers.clear();
      for (const port of ports) port.onDisconnect.emit();
      ports.clear();
    },
  };
  h.extensionViews.set(window, view);
  // A closed page cannot react to later storage/permission events. Keep the
  // shared browser alive for background work and for other open views.
  const whileOpen = source => {
    const listeners = new Map();
    return {
      addListener(fn) {
        const listener = (...args) => { if (!window.closed) return fn(...args); };
        listeners.set(fn, listener);
        source.addListener(listener);
      },
      removeListener(fn) {
        const listener = listeners.get(fn);
        if (listener) source.removeListener(listener);
        listeners.delete(fn);
      },
    };
  };
  const browser = {
    ...h.browser,
    storage: { ...h.browser.storage, onChanged: whileOpen(h.browser.storage.onChanged) },
    permissions: { ...h.browser.permissions,
      // Resolve these dynamically so existing tests can defer a browser answer.
      contains: (...args) => h.browser.permissions.contains(...args),
      request: (...args) => h.browser.permissions.request(...args),
      onAdded: whileOpen(h.browser.permissions.onAdded),
      onRemoved: whileOpen(h.browser.permissions.onRemoved) },
    runtime: { ...h.browser.runtime,
      getManifest: (...args) => h.browser.runtime.getManifest(...args),
      sendMessage: (...args) => window.closed
        ? Promise.reject(new Error('The extension view has closed'))
        : h.browser.runtime.sendMessage(...args),
      connect: (...args) => {
        const port = h.browser.runtime.connect(...args);
        ports.add(port);
        return port;
      },
    },
  };
  const context = vm.createContext({ browser, document, window, location: window.location, Date, URL,
    setTimeout(fn) { timers.set(++timerId, () => { if (!window.closed) fn(); }); return timerId; },
    clearTimeout: id => timers.delete(id),
    setInterval: () => ++timerId, clearInterval() {},
  });
  // Mount the actual event handlers and functions without automatic popup init.
  const source = scripts.popup.slice(0, scripts.popup.indexOf('(async function init() {'));
  vm.runInContext(scripts.actions + '\n' + source, context);
  const evaluate = code => vm.runInContext(code, context);
  // Represent the controls rendered by popup.html and renderStatusOrder; the
  // minimal DOM otherwise produces empty, invalid settings on every save.
  for (const [id, value] of Object.entries({ refreshInterval: '10', sortBy: 'status',
    sortDir: 'desc', tasksPerPage: '10' })) nodes.get(id).value = value;
  nodes.get('orderList').querySelectorAll = () => evaluate('settings.statusOrder')
    .map(bucket => ({ dataset: { bucket }, querySelector: () => ({ textContent: '', disabled: false }) }));
  const api = evaluate('({ setAddBusy, syncAddControls, loadAddBusy, consumeLastAdd, applyAddOutcome, loadDraft, sortTasks, calcProgress, updateTotalSpeed, commitSettings, addBulkLinks, syncConnectionProblem })');
  return { ...h, context, evaluate, api, nodes, document, window, timers };
}

module.exports = { root, read, scripts, defaults, apis, response, success, deferred, plain, until, event, matchPattern, makeBrowser, domStub, background, popup };
