/**
 * Download Station — Content Script
 *
 * Injected into all web pages at document_start.
 * Intercepts clicks on magnet: links and forwards them to the background
 * script instead of letting the browser handle them (which would normally
 * prompt to open an external application).
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

let autoCaptureMagnets = false;
let captureRead = 0;

// The saved preference survives a denied or revoked website grant. Only the
// background can check whether both HTTP and HTTPS are currently permitted.
// Never trust a persisted effective state on a newly loaded page.
async function syncMagnetCapture() {
  const read = ++captureRead;
  autoCaptureMagnets = false;
  try {
    // Most pages never need capture. Reading its saved off-state avoids waking
    // the background event page for every document and frame in that case.
    const preference = await browser.storage.local.get({ autoCaptureMagnets: false });
    if (read !== captureRead || preference.autoCaptureMagnets !== true) return;
    const state = await browser.runtime.sendMessage({ action: 'getMagnetCaptureState' });
    if (read === captureRead) autoCaptureMagnets = state?.enabled === true;
  } catch {
    // Leave the browser's normal magnet handler alone while unavailable.
  }
}

// React to storage changes so we pick up updates without a page reload.
// The area check matters: this listener runs in every frame of every tab, and
// session storage changes on every keystroke in the popup's draft fields.
browser.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if ('autoCaptureMagnets' in changes) {
    syncMagnetCapture();
  }
});

// Permission changes are invalidations, never authoritative enabled values:
// even a delayed message asks for the current preference and grants again.
browser.runtime.onMessage.addListener((message) => {
  if (message?.action === 'magnetCaptureChanged') syncMagnetCapture();
});

syncMagnetCapture();

let handoffNotice = null;

/** Keep a failed click visible without sending the link a second time. */
function showMagnetHandoff(url, result) {
  const inactive = result?.magnetCaptureDisabled === true;
  const uncertain = result?.success !== false || result?.deliveryUnknown === true;
  const messageKey = inactive ? 'magnetHandoffInactive'
    : uncertain ? 'magnetHandoffUnconfirmed' : 'magnetHandoffFailed';
  const text = key => browser.i18n.getMessage(key) || key;
  handoffNotice?.remove();
  const host = document.createElement('div');
  // The host contains no page-controlled markup. A closed shadow tree keeps
  // website styles and handlers out of the notice's controls.
  host.style.cssText = 'all:initial!important;position:fixed!important;right:16px!important;bottom:16px!important;z-index:2147483647!important;display:block!important;width:min(380px,calc(100vw - 32px))!important;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    *{box-sizing:border-box}
    section{font:14px/1.45 system-ui,sans-serif;color:#fbfbfe;background:#3f3e49;
      border:1px solid #9a99a7;border-radius:10px;padding:14px;box-shadow:0 4px 20px #0006;
      max-height:calc(100vh - 32px);overflow:auto}
    header{display:flex;align-items:flex-start;gap:12px}
    strong{flex:1;font-size:14px}
    p{margin:10px 0;overflow-wrap:anywhere;white-space:pre-wrap}
    label{display:block;font-size:12px;margin:10px 0 4px}
    textarea{width:100%;resize:vertical;min-height:64px;max-height:160px;padding:6px;
      background:#33323c;color:inherit;border:1px solid #9a99a7;border-radius:4px;font:12px/1.4 monospace}
    button{font:inherit;color:inherit;background:transparent;border:1px solid #9a99a7;
      border-radius:4px;cursor:pointer;min-width:28px;min-height:28px;padding:0 5px}
    a{display:inline-block;color:#63e8ff;margin-top:10px;text-decoration:underline}
    :is(button,a,textarea):focus-visible{outline:2px solid #63e8ff;outline-offset:3px}
  `;
  const panel = document.createElement('section');
  panel.setAttribute('role', 'alert');
  const header = document.createElement('header');
  const title = document.createElement('strong');
  title.textContent = text('extensionName');
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', text('closeNotice'));
  close.title = text('closeNotice');
  close.addEventListener('click', () => {
    host.remove();
    if (handoffNotice === host) handoffNotice = null;
  });
  header.append(title, close);
  const explanation = document.createElement('p');
  explanation.textContent = text(messageKey);
  panel.append(header, explanation);
  const reason = typeof result?.error === 'string' ? result.error : result?.error?.message;
  if (typeof reason === 'string' && reason) {
    const detail = document.createElement('p');
    detail.textContent = reason;
    panel.append(detail);
  }
  const label = document.createElement('label');
  label.htmlFor = 'magnet-handoff-link';
  label.textContent = text('magnetLinkLabel');
  const link = document.createElement('textarea');
  link.id = label.htmlFor;
  link.value = url;
  link.readOnly = true;
  link.rows = 3;
  link.setAttribute('dir', 'ltr');
  panel.append(label, link);
  if (inactive) {
    // The background expressly did not submit this link. Let a new, explicit
    // user click use Firefox's usual handler; unknown deliveries get no retry.
    const open = document.createElement('a');
    open.href = url;
    open.textContent = text('magnetOpenNormally');
    panel.append(open);
  }
  shadow.append(style, panel);
  handoffNotice = host;
  (document.body ?? document.documentElement).append(host);
}

async function handOffMagnet(url) {
  let result;
  try {
    result = await browser.runtime.sendMessage({
      // Kept in step with ACTIONS.MAGNET_CLICKED without loading actions.js
      // into every webpage for a single message name.
      action: 'magnetClicked', url,
    });
  } catch {
    // A disconnected message channel does not prove that the NAS got nothing.
    // Preserve the link and ask the user to check before trying it again.
  }
  if (result?.success === true) return;
  if (result?.magnetCaptureDisabled === true) syncMagnetCapture();
  showMagnetHandoff(url, result);
}

/**
 * The anchor's magnet URL as a string, or null.
 *
 * HTML anchors expose a string, SVG anchors an SVGAnimatedString. Use the
 * current animated value for SVG, falling back to its base value or attribute
 * when necessary. Check the same string we send: otherwise an SVG link can be
 * recognised through its attribute but sent as an object after its click has
 * already been cancelled. Scheme matching remains case-insensitive.
 */
function magnetUrl(anchor) {
  const href = anchor.href;
  const value = typeof href === 'string' ? href
    : typeof href?.animVal === 'string' ? href.animVal
    : typeof href?.baseVal === 'string' ? href.baseVal
    : anchor.getAttribute?.('href');
  if (typeof value !== 'string') return null;
  const url = value.trim();
  return /^magnet:/i.test(url) ? url : null;
}

/** The magnet URL a click landed on, anywhere along its path, or null. */
function findMagnetUrl(nodes) {
  for (const node of nodes) {
    if (!(node instanceof Element) || typeof node.closest !== 'function') continue;
    const anchor = node.closest('a[href]');
    const url = anchor ? magnetUrl(anchor) : null;
    if (url) return url;
  }
  return null;
}

// Use capture phase so we see the event before any page handler.
document.addEventListener(
  'click',
  (e) => {
    // Cheapest test first: with the option off this listener does nothing at
    // all, and it is attached to every page on the web.
    if (!autoCaptureMagnets) return;
    // A page can call link.click() or dispatch a click event of its own, and
    // both reach this listener just like a real one. Only a click the user
    // actually made may send anything to their NAS.
    if (!e.isTrusted) return;
    // A link inside an open shadow tree cannot be reached from e.target with
    // closest() — the composed path passes through the hosts, so it can. Not
    // every click target is an Element either, which findMagnetUrl guards.
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (handoffNotice && (e.target === handoffNotice || path.includes(handoffNotice))) return;
    const url = findMagnetUrl(path.length ? path : [e.target]);
    if (!url) return;

    e.preventDefault();
    e.stopPropagation();

    handOffMagnet(url);
  },
  true
);
