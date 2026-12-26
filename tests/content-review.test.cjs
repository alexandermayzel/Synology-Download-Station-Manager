const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve;
  const promise = new Promise(yes => { resolve = yes; });
  return { promise, resolve };
};
const event = () => {
  const listeners = [];
  return { addListener: fn => listeners.push(fn), emit: (...args) => listeners.forEach(fn => fn(...args)) };
};

/** A real content-script run with a small tree, rather than a rewritten handler. */
async function page({ enabled = true, captureAllowed = true, handoff = async () => ({ success: true }) } = {}) {
  const messages = [], storageReads = [], focused = [];
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase(); this.children = []; this.attributes = {};
      this.listeners = {}; this.style = {}; this.textContent = ''; this.value = '';
    }
    set innerHTML(_) { throw new Error('Untrusted markup must not be used'); }
    setAttribute(key, value) { this.attributes[key] = value; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    append(...children) {
      for (const child of children) { this.children.push(child); child.parentElement = this; }
    }
    remove() {
      if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this);
      this.parentElement = null;
    }
    attachShadow(options) { this.shadow = new Element('shadow-root'); this.shadowOptions = options; return this.shadow; }
    closest() {
      for (let node = this; node; node = node.parentElement) if (node.tagName === 'A') return node;
      return null;
    }
    focus() { focused.push(this); }
  }
  const document = { body: new Element('body'), documentElement: new Element('html'), listeners: {},
    createElement: tag => new Element(tag),
    addEventListener(type, fn) { this.listeners[type] = fn; },
  };
  const changes = event(), incoming = event();
  const state = { enabled, captureAllowed, handoff };
  const browser = {
    storage: { local: { async get(keys) { storageReads.push(keys); return { autoCaptureMagnets: state.enabled }; } }, onChanged: changes },
    runtime: { onMessage: incoming, async sendMessage(message) {
      messages.push(message);
      return message.action === 'getMagnetCaptureState' ? { enabled: state.captureAllowed } : state.handoff(message);
    } },
    i18n: { getMessage: key => key },
  };
  const context = vm.createContext({ browser, document, Element });
  vm.runInContext(source, context);
  await flush();
  const link = (url = 'magnet:?xt=urn:btih:example') => {
    const anchor = new Element('a'); anchor.href = url; return anchor;
  };
  const click = (target = link(), nodes = [target]) => {
    const event = { isTrusted: true, target, prevented: false, stopped: false,
      composedPath: () => nodes, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    document.listeners.click(event);
    return event;
  };
  const findAll = (node, tag) => [node, ...node.children.flatMap(child => findAll(child, tag))]
    .filter(child => child.tagName === tag.toUpperCase());
  const notice = () => document.body.children.at(-1);
  return { state, context, browser, document, messages, storageReads, focused, changes, incoming, click, link, findAll, notice };
}

test('disabled magnet capture does not wake the background for a page or permission notice', async () => {
  const p = await page({ enabled: false });
  assert.equal(p.messages.length, 0);
  assert.equal(p.click().prevented, false);
  p.incoming.emit({ action: 'magnetCaptureChanged' });
  await flush();
  assert.equal(p.messages.length, 0);
  assert.equal(p.storageReads.length, 2);
});

test('enabling capture checks live grants and disabling it immediately leaves clicks alone', async () => {
  const p = await page({ enabled: false, captureAllowed: false });
  p.state.enabled = true;
  p.changes.emit({ autoCaptureMagnets: { newValue: true } }, 'local');
  await flush();
  assert.equal(p.messages.length, 1);
  assert.equal(p.click().prevented, false, 'saved preference cannot bypass live grants');
  p.state.captureAllowed = true;
  p.incoming.emit({ action: 'magnetCaptureChanged' });
  await flush();
  assert.equal(p.click().prevented, true);
  await flush();
  p.state.enabled = false;
  const count = p.messages.length;
  p.changes.emit({ autoCaptureMagnets: { newValue: false } }, 'local');
  assert.equal(p.click().prevented, false, 'invalidation is synchronous');
  await flush();
  assert.equal(p.messages.length, count);
});

test('a late permission response cannot reactivate capture after the preference was disabled', async () => {
  const p = await page();
  const pending = deferred();
  p.browser.runtime.sendMessage = message => message.action === 'getMagnetCaptureState' ? pending.promise : Promise.resolve({ success: true });
  p.incoming.emit({ action: 'magnetCaptureChanged' });
  await flush();
  p.state.enabled = false;
  p.changes.emit({ autoCaptureMagnets: { newValue: false } }, 'local');
  await flush();
  pending.resolve({ enabled: true });
  await flush();
  assert.equal(p.click().prevented, false);
});

test('an inactive-capture reply retains the clicked link and offers an explicit native handoff', async () => {
  const url = 'magnet:?xt=urn:btih:abc&dn=<img src=x onerror=alert(1)>';
  const p = await page({ handoff: async () => ({ success: false, magnetCaptureDisabled: true }) });
  assert.equal(p.click(p.link(url)).prevented, true);
  await flush();
  const host = p.notice(), panel = p.findAll(host.shadow, 'section')[0];
  assert.equal(panel.attributes.role, 'alert');
  assert.equal(host.shadowOptions.mode, 'closed');
  assert.ok(p.findAll(panel, 'p').some(node => node.textContent === 'magnetHandoffInactive'));
  const textarea = p.findAll(panel, 'textarea')[0];
  assert.equal(textarea.value, url);
  assert.equal(textarea.readOnly, true);
  assert.equal(p.findAll(panel, 'label')[0].htmlFor, textarea.id);
  const nativeLink = p.findAll(panel, 'a')[0];
  assert.equal(nativeLink.href, url);
  assert.equal(p.click(host, [nativeLink, panel, host.shadow, host]).prevented, false);
  assert.equal(p.messages.filter(message => message.action === 'magnetClicked').length, 1);
  assert.deepEqual(p.focused, [], 'asynchronous feedback does not steal focus');
  const close = p.findAll(panel, 'button')[0];
  assert.equal(close.attributes['aria-label'], 'closeNotice');
  close.listeners.click();
  assert.equal(p.document.body.children.length, 0);
});

test('a rejected or missing reply preserves uncertainty without a native retry link', async () => {
  for (const handoff of [async () => { throw new Error('Channel disconnected'); }, async () => undefined,
    async () => ({ success: false, deliveryUnknown: true, error: { message: 'NAS reply lost' } })]) {
    const p = await page({ handoff });
    assert.equal(p.click().prevented, true);
    await flush();
    const host = p.notice();
    assert.ok(p.findAll(host.shadow, 'p').some(node => node.textContent === 'magnetHandoffUnconfirmed'));
    assert.equal(p.findAll(host.shadow, 'a').length, 0);
    assert.equal(p.findAll(host.shadow, 'textarea').length, 1);
    assert.equal(p.messages.filter(message => message.action === 'magnetClicked').length, 1);
  }
});

test('a confirmed refusal shows its plain-text reason and replaces an older notice', async () => {
  const reason = '<script>website-controlled-looking text</script>';
  const p = await page({ handoff: async () => ({ success: false, deliveryUnknown: false, error: { message: reason } }) });
  p.click();
  await flush();
  const older = p.notice();
  p.click(p.link('magnet:?xt=urn:btih:second'));
  await flush();
  assert.equal(p.document.body.children.length, 1);
  assert.notEqual(p.notice(), older);
  const paragraphs = p.findAll(p.notice().shadow, 'p').map(node => node.textContent);
  assert.deepEqual(paragraphs, ['magnetHandoffFailed', reason]);
  assert.equal(p.findAll(p.notice().shadow, 'textarea')[0].value, 'magnet:?xt=urn:btih:second');
});

test('a successful capture adds no notice and sends the URL only once', async () => {
  const p = await page();
  p.click();
  await flush();
  assert.equal(p.document.body.children.length, 0);
  assert.equal(p.messages.filter(message => message.action === 'magnetClicked').length, 1);
});
