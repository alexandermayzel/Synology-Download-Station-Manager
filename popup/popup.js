/**
 * Download Station — Popup Script
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// ---------------------------------------------------------------------------
// i18n
// ---------------------------------------------------------------------------

/** Localized string by key, with optional $1/$2 substitutions. */
const msg = (key, ...subs) => browser.i18n.getMessage(key, subs) || key;

/**
 * The language these texts actually came from, not the one the browser runs in.
 * With no translation for, say, Italian, the page shows English while lang="it"
 * had the screen reader pronounce it as Italian. Each messages.json names its
 * own tag; the fallback is for a build that forgot to.
 */
function textLanguage() {
  const tag = msg('htmlLang');
  return tag === 'htmlLang' ? browser.i18n.getUILanguage() : tag;
}

function applyStaticLocalization() {
  // The markup ships as lang="en", but the text that goes into it is whatever
  // the browser asked for. Left unchanged, a screen reader reads German and
  // Russian with English pronunciation rules.
  document.documentElement.lang = textLanguage();

  // Templates too — see localizeTree in actions.js. Doing it once here means
  // every card cloned later is already translated.
  localizeTree(document, msg);
  for (const tpl of document.querySelectorAll('template')) {
    localizeTree(tpl.content, msg);
  }

  // At the foot of Settings. Read from the manifest rather than written into
  // the markup, where it would have to be remembered on every release.
  document.getElementById('appVersion').textContent =
    msg('appVersion', browser.runtime.getManifest().version);
}

// ---------------------------------------------------------------------------
// Element refs
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

const protocolEl   = $('protocol');
const hostEl       = $('host');
const portEl       = $('port');
const usernameEl   = $('username');
const passwordEl   = $('password');
const destEl       = $('defaultDestination');
const autoMagnetEl = $('autoCaptureMagnets');
const keepaliveEl  = $('keepaliveEnabled');
const notifyEl        = $('notificationsEnabled');
const notifyAddedEl   = $('notifyOnAdded');
const notifyFailedEl  = $('notifyOnFailed');
const notifyDoneEl    = $('notifyOnFinished');
const notifySubOpts   = $('notifySubOptions');
const extractEl    = $('extractArchives');
const unzipPassEl  = $('unzipPassword');
const archivePwField = $('archivePasswordField');
const btnSaveConn    = $('btnSaveConnection');
const connMessageEl  = $('connMessage');
const protocolWarnEl = $('protocolWarning');
const certWarnEl     = $('certWarning');
const connProblemEl       = $('connectionProblem');
const connProblemTitleEl  = $('connProblemTitle');
const connProblemAddrEl   = $('connProblemAddress');
const connProblemLastEl   = $('connProblemLast');
const connProblemReasonEl = $('connProblemReason');
const connProblemAdviceEl = $('connProblemAdvice');
const nasPermissionEl = $('nasPermissionPanel');
const nasPermissionMessageEl = $('nasPermissionMessage');
const btnNasPermission = $('btnNasPermission');
const magnetPermissionEl = $('magnetPermission');
const magnetPermissionTitleEl = $('magnetPermissionTitle');
const magnetPermissionMessageEl = $('magnetPermissionMessage');
const btnMagnetPermission = $('btnMagnetPermission');
const credentialsEl  = $('credentialsSection');
const btnLogout      = $('btnLogout');
const btnResetAll    = $('btnResetAll');
const resetAllBar    = $('resetAllConfirm');
const btnResetYes    = $('btnResetAllYes');
const btnResetNo     = $('btnResetAllNo');
const btnTest        = $('btnTest');
const btnClear       = $('btnClear');
const btnRefresh     = $('btnRefresh');
const bulkLinksEl    = $('bulkLinks');
const btnAddBulk     = $('btnAddBulk');
const btnClearList   = $('btnClearList');
const bulkStatusEl   = $('bulkStatus');
const btnPauseAll    = $('btnPauseAll');
const btnResumeAll   = $('btnResumeAll');
const btnDeleteAll   = $('btnDeleteAll');
const deleteAllBar   = $('deleteAllConfirm');
const btnDeleteYes   = $('btnDeleteAllYes');
const btnDeleteNo    = $('btnDeleteAllNo');
const totalSpeedEl   = $('totalSpeed');
const otpField       = $('otpField');
const otpMessageEl   = $('otpMessage');
const otpCodeEl      = $('otpCode');
const btnOtpSubmit   = $('btnOtpSubmit');
const statusDot      = $('statusDot');
const statusText     = $('statusText');
const taskListEl     = $('taskList');
const filtersEl      = $('filters');
const pagerEl        = $('pager');
const refreshIntEl   = $('refreshInterval');
const sortByEl       = $('sortBy');
const sortDirEl      = $('sortDir');
const statusOrderEl  = $('statusOrderField');
const orderListEl    = $('orderList');
const btnOrderReset  = $('btnOrderReset');
const perPageEl      = $('tasksPerPage');
const taskStatusEl   = $('taskStatus');
const linksMessageEl = $('linksMessage');
const addDestinationEl = $('addDestination');
const folderManualPathEl = $('folderManualPath');
const btnBrowseAddDestination = $('btnBrowseAddDestination');
const btnBrowseDefaultDestination = $('btnBrowseDefaultDestination');
const folderDialog = $('folderDialog');
const folderListEl = $('folderList');
const folderStatusEl = $('folderStatus');
const btnFolderSelect = $('btnFolderSelect');
const btnFolderUp = $('btnFolderUp');

// ---------------------------------------------------------------------------
// Task status buckets
// ---------------------------------------------------------------------------

/**
 * Download Station reports many status strings; group them into the four
 * buckets the filter row and the status sort work with.
 */
const STATUS_BUCKETS = {
  active:   ['downloading', 'extracting', 'finishing', 'hash_checking', 'seeding'],
  waiting:  ['waiting', 'filehosting_waiting'],
  failed:   ['error'],
  paused:   ['paused', 'stopped'],
  finished: ['finished'],
};

const BUCKET_OF = new Map();
for (const [bucket, statuses] of Object.entries(STATUS_BUCKETS)) {
  for (const s of statuses) BUCKET_OF.set(s, bucket);
}

/** Bucket for a task; anything unrecognised counts as waiting. */
const bucketOf = (task) => BUCKET_OF.get(task.status?.toLowerCase()) ?? 'waiting';

// Failed sits right behind active on purpose: it is the bucket that needs a
// decision, so it should not be buried behind everything that is merely idle.
const DEFAULT_STATUS_ORDER = ['active', 'failed', 'waiting', 'paused', 'finished'];
const BUCKET_LABEL_KEY = {
  active:   'statusDownloading',
  waiting:  'statusWaiting',
  failed:   'statusFailed',
  paused:   'statusPaused',
  finished: 'statusFinished',
};

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

// The connection and notification defaults are shared with the background and
// live in actions.js; everything below them is the popup's own.
const DEFAULTS = {
  ...SETTINGS_DEFAULTS,
  extractArchives: false,
  refreshInterval: 10,
  sortBy: 'status',
  sortDir: 'desc',
  statusOrder: DEFAULT_STATUS_ORDER,
  // Only a couple of cards are visible at once, so a long page means scrolling
  // past what you came for. Ten keeps the pager useful instead of decorative.
  tasksPerPage: 10,
  // Which tab the popup opens on. Adding is the default: it is the one thing
  // you cannot do from anywhere else in the browser except the context menu.
  startTab: 'add',
};

/** Live copy of the settings that affect rendering, so redraws stay cheap. */
let settings = { ...DEFAULTS };

/**
 * Settings saves run one after another, each starting from what the one before
 * it left in `settings`.
 *
 * They used to overlap. Saving the destination and flipping a switch straight
 * after started two saves from the same starting point; the second still held
 * the old destination, and because it landed last, wrote it back.
 */
let settingsSaves = Promise.resolve();
let magnetBlockingSaves = 0;

function queueSettingsSave(fn, { blockMagnet = false } = {}) {
  // A settings write can wait for the previous NAS to sign out. Do not open
  // a magnet permission prompt while its required preference write would wait
  // behind that operation and keep the toolbar popup in front of the prompt.
  if (blockMagnet) {
    magnetBlockingSaves++;
    syncMagnetControls();
  }
  const run = settingsSaves.then(fn);
  const settled = blockMagnet ? run.finally(() => {
    magnetBlockingSaves--;
    syncMagnetControls();
  }) : run;
  settingsSaves = settled.catch(() => {});
  return settled;
}

async function persistSettingsUpdate(changes) {
  const result = await browser.runtime.sendMessage({ action: ACTIONS.SETTINGS_UPDATED, ...changes });
  if (!result?.ok) throw new Error(errText(result?.error, 'extensionError'));
}

/**
 * Write `settings` into the form and bring every dependent control in line.
 *
 * The one place that knows how a setting reaches the screen. This used to be
 * two near-identical blocks, one for loading and one for the reset, so every
 * new option had to be added twice — and a `syncDestSaveState()` missing from
 * the second copy left the destination's save button highlighted after a
 * reset. One list now, one set of follow-ups, nothing to keep in step.
 */
function applySettingsToForm() {
  protocolEl.value       = settings.protocol;
  hostEl.value           = settings.host;
  portEl.value           = String(settings.port);
  usernameEl.value       = settings.username;
  passwordEl.value       = settings.password;
  destEl.value           = settings.defaultDestination;
  autoMagnetEl.checked   = settings.autoCaptureMagnets;
  keepaliveEl.checked    = settings.keepaliveEnabled;
  notifyEl.checked       = settings.notificationsEnabled;
  notifyAddedEl.checked  = settings.notifyOnAdded;
  notifyFailedEl.checked = settings.notifyOnFailed;
  notifyDoneEl.checked   = settings.notifyOnFinished;
  extractEl.checked      = settings.extractArchives;
  refreshIntEl.value     = String(settings.refreshInterval);
  sortByEl.value         = settings.sortBy;
  sortDirEl.value        = settings.sortDir;
  perPageEl.value        = String(settings.tasksPerPage);

  renderStatusOrder();
  syncSortControls();
  syncArchiveField();
  syncNotifySubOptions();
  syncHomeButtons();
  syncDestSaveState();
  syncStoredDestinationProblem();
  syncProtocolWarning();
}

async function loadSettings() {
  const s = await browser.storage.local.get(DEFAULTS);
  const { connectionVersion } = await browser.storage.session.get({ connectionVersion: 0 });
  latestConnectionVersion = Math.max(latestConnectionVersion ?? 0, connectionVersion);
  settings = { ...DEFAULTS, ...s };

  // A stored order from an older version may be missing buckets we since added.
  const order = Array.isArray(settings.statusOrder) ? settings.statusOrder : [];
  settings.statusOrder = [
    ...order.filter(b => DEFAULT_STATUS_ORDER.includes(b)),
    ...DEFAULT_STATUS_ORDER.filter(b => !order.includes(b)),
  ];
  if (!TABS.includes(settings.startTab)) settings.startTab = DEFAULTS.startTab;

  applySettingsToForm();
}

// ---------------------------------------------------------------------------
// Sign out
// ---------------------------------------------------------------------------

/**
 * Drop the account but keep the NAS. Username, password and the trusted-device
 * token go; protocol, host, port and every other option stay, so signing back
 * in only means typing the credentials again.
 *
 * The background owns the transition, including handing the session back to
 * its original endpoint and removing the credentials and local device token.
 */
async function logoutAccount() {
  const previousDraft = connectionDraftOwnership();
  const storedDraft = readConnDraftRevision();
  invalidateConnectionView();
  btnLogout.disabled = true;
  try {
    forgetTasks();
    // Typed for the account being left. Nothing stores it, but the field
    // outlives the sign-out, and the next add would hand it to whoever signs
    // in after — another account, or another NAS entirely.
    unzipPassEl.value = '';
    await queueSettingsSave(async () => {
      const { revision: draftRevision } = await storedDraft;
      await persistSettingsUpdate({ signOut: true, draftRevision });
      settings = { ...settings, username: '', password: '' };
      const preserveDraft = newerConnectionDraft(previousDraft);
      stopAutoRefresh();
      forgetTasks(); // a refresh may have started while signing out
      if (!preserveDraft) {
        usernameEl.value = '';
        passwordEl.value = '';
      }
      showOtpPrompt(false);
      promptForSetup();
    }, { blockMagnet: true });
  } catch (err) {
    connMessageEl.textContent = err.message;
    connMessageEl.hidden = false;
  } finally {
    btnLogout.disabled = false;
  }
}

btnLogout.addEventListener('click', logoutAccount);

// ---------------------------------------------------------------------------
// Reset everything
// ---------------------------------------------------------------------------

/**
 * Wipe every stored value and return the form to its defaults.
 *
 * The background clears settings and the session together. The popup then
 * resets its drafts and controls.
 */
async function resetAllSettings() {
  const previousDraft = connectionDraftOwnership();
  const storedDraft = readConnDraftRevision();
  const previousDestination = destEl.value;
  const storedDestination = readDestDraftRevision();
  invalidateConnectionView();
  ++magnetPermissionChange;
  magnetPermissionPending = false;
  syncMagnetControls();
  btnResetYes.disabled = true;
  try {
    forgetTasks();
    await queueSettingsSave(async () => {
      const { revision: draftRevision } = await storedDraft;
      const { revision: destDraftRevision } = await storedDestination;
      const options = Object.fromEntries(Object.entries(DEFAULTS)
        .filter(([key]) => !CONNECTION_KEYS.includes(key)));
      await persistSettingsUpdate({ reset: true, options, draftRevision, destDraftRevision });
      clearMagnetSaveFailure();
      const keptFields = newerConnectionDraft(previousDraft) ? CONN_FIELDS() : null;
      const keptDestination = destEl.value !== previousDestination ? destEl.value : null;
      settings = { ...DEFAULTS, statusOrder: [...DEFAULT_STATUS_ORDER] };
      // Put the UI back the way a fresh install looks. The defaults for host,
      // username and password are empty strings, so this covers them too.
      // Inside the queue: a save waiting behind this one reads the form, and
      // must find the defaults there rather than the settings just wiped.
      applySettingsToForm();
      if (keptFields) applyConnectionFields(keptFields);
      if (keptDestination !== null) { destEl.value = keptDestination; syncDestSaveState(); }
      // Retire the old UI before awaiting the final permission reads.
      // A new connection can ask for a code during either wait; that newer
      // prompt and anything typed for it must survive this reset finishing.
      stopAutoRefresh();
      otpCodeEl.value   = '';
      bulkLinksEl.value = '';
      unzipPassEl.value = '';
      showOtpPrompt(false);
      setActiveFilter('all', false);
      forgetTasks();
      setBulkStatus('');
      clearLinksFailed();
      clearActionResult();
      promptForSetup();
    }, { blockMagnet: true });

    await syncNasAccess();
    await syncStoredMagnetPreference();
  } catch (err) {
    connMessageEl.textContent = err.message;
    connMessageEl.hidden = false;
  } finally {
    btnResetYes.disabled = false;
  }
}

btnResetAll.addEventListener('click', () => {
  resetAllBar.hidden = false;
  btnResetNo.focus();
});
btnResetNo.addEventListener('click', () => { resetAllBar.hidden = true; });
btnResetYes.addEventListener('click', async () => {
  resetAllBar.hidden = true;
  await resetAllSettings();
});

// ---------------------------------------------------------------------------
// Unsaved connection details
// ---------------------------------------------------------------------------

/**
 * Firefox closes the popup as soon as anything outside it is clicked — the
 * password manager's own button included. Without this, half-entered
 * connection details would be gone on reopen. They are kept as a draft until
 * they are actually saved.
 */
const CONN_FIELD_KEYS = Object.freeze(['protocol', 'host', 'port', 'username', 'password']);

const CONN_FIELDS = () => ({
  protocol: protocolEl.value,
  host:     hostEl.value,
  port:     portEl.value,
  username: usernameEl.value,
  password: passwordEl.value,
});

/** Whether two draft snapshots hold the same thing. */
function sameConnFields(a, b) {
  return CONN_FIELD_KEYS.every(key => (a?.[key] ?? '') === (b?.[key] ?? ''));
}

// A deliberate save can submit the same values again while a reset is away.
// Compare both the visible draft and save order before clearing either one.
let connectionSaveRevision = 0;

function connectionDraftOwnership() {
  return { fields: CONN_FIELDS(), revision: connectionSaveRevision };
}

function newerConnectionDraft(previous) {
  return previous.revision !== connectionSaveRevision || !sameConnFields(previous.fields, CONN_FIELDS());
}

function applyConnectionFields(fields) {
  for (const [key, el] of Object.entries({ protocol: protocolEl, host: hostEl,
    port: portEl, username: usernameEl, password: passwordEl })) el.value = fields[key];
  syncProtocolWarning();
}

/**
 * Deliberately storage.session, not storage.local: this holds a password that
 * was typed but never saved, and it has no business outliving the browser.
 * Session storage keeps it for as long as the window is open — which is all
 * the popup closing and reopening needs — and is thrown away on shutdown.
 *
 * Written on the spot rather than a fraction of a second later. Firefox tears
 * the popup down the moment anything outside it is clicked — the password
 * manager's own button included — and a write still waiting out its delay goes
 * with it. The last thing typed was exactly the thing most likely to be lost,
 * which is the one case this draft exists for.
 */
async function connectionDraftRequest(request) {
  const result = await browser.runtime.sendMessage({ action: ACTIONS.CONNECTION_DRAFT, ...request });
  if (!result?.ok) throw new Error(errText(result?.error, 'extensionError'));
  return result;
}

/** Capture the shared draft before starting work that may outlive it. */
function readConnDraftRevision() {
  const reading = connectionDraftRequest({ operation: 'read' });
  // An edited local draft can make cleanup unnecessary. Keep an unused failed
  // snapshot handled; when cleanup is needed, its caller still sees the error.
  reading.catch(() => {});
  return reading;
}

function saveConnDraft() {
  // Dispatch now so the background owns the write even if this popup closes.
  return connectionDraftRequest({ operation: 'write', draft: CONN_FIELDS() });
}

/**
 * The destination keeps a draft of its own. Clicking away from the field is
 * often the very click that closes the popup, so it needs one — but it has its
 * own explicit save action. Sharing the connection's draft, saving the connection threw
 * away a folder that was typed and not yet saved.
 */
function saveDestDraft() {
  return destinationDraftRequest({ operation: 'write', draft: destEl.value });
}

async function destinationDraftRequest(request) {
  const result = await browser.runtime.sendMessage({ action: ACTIONS.DESTINATION_DRAFT, ...request });
  if (!result?.ok) throw new Error(errText(result?.error, 'extensionError'));
  return result;
}

function readDestDraftRevision() {
  const reading = destinationDraftRequest({ operation: 'read' });
  reading.catch(() => {});
  return reading;
}

/**
 * Overlay unsaved edits on top of the stored settings.
 *
 * Only fields that actually contain something — with one exception. The draft
 * is there to preserve what was typed, not what was deleted: an emptied field
 * was never saved, so nothing was removed — restoring the blank would show an
 * empty password next to a "Connected" status, which is the stored one still
 * doing its job.
 *
 * The destination is that exception. Empty is a choice there — "wherever the
 * NAS puts things" — so clearing the field and coming back used to hand the
 * old folder straight back, with the save button no longer marked. Only the
 * absence of a draft leaves the field alone, which is what null says.
 */
async function loadConnDraft() {
  const { connDraft, destDraft } = await browser.storage.session.get({ connDraft: null, destDraft: null });
  if (destDraft !== null) destEl.value = destDraft;
  // A restored destination may differ from what is stored, which is exactly
  // when the action beside the field switches from Browse to Save.
  syncDestSaveState();

  if (!connDraft) return;
  if (connDraft.protocol) protocolEl.value = connDraft.protocol;
  if (connDraft.host)     hostEl.value     = connDraft.host;
  if (connDraft.port)     portEl.value     = connDraft.port;
  if (connDraft.username) usernameEl.value = connDraft.username;
  if (connDraft.password) passwordEl.value = connDraft.password;

  // Both warnings read protocol and address together, so they are asked once
  // the whole draft has landed — never between two of its fields, where the
  // answer would describe a connection that exists nowhere. applySettingsToForm
  // has already been past, but it went by the *saved* values: HTTP chosen and
  // not yet saved came back in the dropdown with nothing beside it, which is
  // the one case where the warning matters most.
  syncProtocolWarning();

  // Half-finished input usually means the credentials section was open.
  if (connDraft.username || connDraft.password) {
    credentialsEl.open = true;
  }
}

/**
 * Drop the draft — but only while it is still the one that was saved.
 *
 * "Save and test connection" waits on the NAS, and the fields stay editable
 * the whole time. Dropping it unconditionally threw away whatever was typed in
 * the meantime, and the next open came back without it. `saved` is the snapshot
 * the save took before it began.
 *
 * The local fields protect this view's newer input. The shared revision also
 * protects input in another view, including an identical value typed again.
 * The background serializes the comparison and removal with every draft write.
 */
function clearConnDraft(saved = null, snapshot = readConnDraftRevision()) {
  if (saved && !sameConnFields(CONN_FIELDS(), saved)) return Promise.resolve();
  return snapshot.then(({ revision }) => connectionDraftRequest({ operation: 'clear', revision }));
}

function clearDestDraft(saved = null, snapshot = readDestDraftRevision()) {
  if (saved !== null && destEl.value !== saved) return Promise.resolve();
  return snapshot.then(({ revision }) => destinationDraftRequest({ operation: 'clear', revision }));
}

/**
 * Take an address apart that was pasted as a whole, as copied from the browser
 * or a router's list: "https://nas.local:5001/", "192.168.1.2:5001".
 *
 * Null where there is nothing to divide, or no usable address in it — the text
 * then stays as it is and saving says what is wrong with it.
 */
function splitNasAddress(value) {
  const text = String(value).trim();
  const complete = /^https?:\/\//i.test(text);
  // Host and port, or host and path. A bare IPv6 address is neither.
  if (!complete && !/^(?:\[[^\]]+\]|[^:/]+)(?::\d+(?:\/|$)|\/)/.test(text)) return null;
  let url;
  try { url = new URL(complete ? text : `${protocolEl.value}://${text}`); } catch { return null; }
  if (!url.hostname || url.username || url.password) return null;
  const protocol = url.protocol.slice(0, -1);
  // URL drops the scheme's own port, written out or not. A complete address
  // without one means exactly that; a bare host name says nothing about it.
  const standard = complete || /:\d+(?:\/|$)/.test(text);
  const port = url.port || (!standard ? portEl.value : protocol === 'https' ? '443' : '80');
  return { protocol, host: url.hostname, port };
}

function spreadPastedAddress() {
  const parts = splitNasAddress(hostEl.value);
  if (!parts || (parts.host === hostEl.value.trim() && parts.port === portEl.value)) return;
  protocolEl.value = parts.protocol;
  hostEl.value = parts.host;
  portEl.value = parts.port;
  for (const el of [hostEl, portEl]) el.classList.remove('invalid');
  syncProtocolWarning();
}

// Not while it is being typed: "nas.local:5" would be divided one digit into
// the port, and the rest of it would land in the host field.
hostEl.addEventListener('change', () => { spreadPastedAddress(); saveConnDraft(); });

for (const el of [hostEl, portEl, usernameEl, passwordEl]) {
  el.addEventListener('input', (event) => {
    if (el === hostEl && ['insertFromPaste', 'insertFromDrop'].includes(event?.inputType)) spreadPastedAddress();
    saveConnDraft();
    // The certificate hint follows the address as it is typed — see
    // syncProtocolWarning. Switching to a name has to take it away again.
    if (el === hostEl) syncProtocolWarning();
    // Retyping the port answers the complaint about it.
    if (el === portEl && readPort() !== null) {
      portEl.classList.remove('invalid');
      connMessageEl.hidden = true;
    }
  });
}
/**
 * Say what HTTP costs, at the moment it is chosen.
 *
 * A warning rather than a refusal: a NAS with no certificate of its own is a
 * real case, and this has always been allowed. But the password and the session
 * id then travel in the clear, and that belongs next to the choice rather than
 * in the README where nobody is looking while they set it up.
 *
 * Folded into the draft handler instead of being a second listener on the same
 * element — see the input loop above, which does the same for the port.
 */
function syncProtocolWarning() {
  protocolWarnEl.hidden = protocolEl.value !== 'http';
  // The other half of the same question. A certificate may well cover an IP
  // address (RFC 9525), but the usual NAS certificate covers a name only —
  // and then the browser refuses the connection before the NAS is ever asked,
  // in a way that looks exactly like a NAS that is not there. So the hint says
  // what has to match and leaves the verdict open, here while the address is
  // being typed, rather than as "not reachable" four sign-in attempts later.
  certWarnEl.hidden = !(protocolEl.value === 'https' && isIpLiteral(hostEl.value));
}

/**
 * The configured address, in the spelling both sides file a failure under.
 *
 * Built from the saved settings rather than from the fields: the failure
 * happened against the connection that is configured, and a half-typed host
 * would make the reason for it vanish mid-keystroke. `origin` drops a scheme's
 * default port exactly as it does in the background, so "https://nas:443" and
 * "https://nas" are one address on both sides instead of two that never meet.
 */
function currentOrigin() {
  try {
    return new URL(buildConnectionUrl(settings.protocol, settings.host, settings.port)).origin;
  } catch {
    return null;
  }
}

let nasAccessMissing = false;
let nasPermissionRead = 0;
let hostPermissionsChanged = 0;
let permissionAttempt = 0;

function connectionTestBinding() {
  return { connection: connectionKey(settings),
    connectionVersion: latestConnectionVersion ?? 0,
    connectionSnapshot: connectionSettings(settings) };
}

function sameTestConnection(binding) {
  return CONNECTION_KEYS.every(key => binding.connectionSnapshot[key] === settings[key]);
}

/** A permission event can overtake the reply from an earlier contains call. */
async function currentNasAccess(origin) {
  for (;;) {
    const changed = hostPermissionsChanged;
    const granted = await browser.permissions.contains(hostPermissionForUrl(origin));
    if (changed === hostPermissionsChanged) return granted;
  }
}

/** Called before the first await in a click handler, while Firefox permits a prompt. */
function requestNasAccess(target = settings) {
  ++permissionAttempt;
  try {
    return browser.permissions.request(hostPermissionForUrl(
      buildConnectionUrl(target.protocol, target.host.trim(), target.port),
    )).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

/** Test/save/code actions reveal the access button instead of opening a hidden prompt. */
function checkNasAccess(target = settings) {
  ++permissionAttempt;
  try {
    const origin = new URL(buildConnectionUrl(target.protocol, target.host.trim(), target.port)).origin;
    return currentNasAccess(origin).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

function showNasAccessMissing(reveal = false) {
  const origin = currentOrigin();
  if (origin === null) return false;
  nasAccessMissing = true;
  nasPermissionEl.hidden = false;
  nasPermissionMessageEl.textContent = msg('errNasPermission', origin);
  connProblemEl.hidden = true;
  setStatus('error', msg('nasPermissionTitle'), nasPermissionMessageEl.textContent);
  stopAutoRefresh();
  if (reveal) {
    activateTab('settings', { remember: false });
    document.getElementById('connectionSection').open = true;
  }
  return false;
}

/** Recheck live grants; a saved session does not imply permission to use it. */
async function syncNasAccess({ reveal = false } = {}) {
  const read = ++nasPermissionRead;
  const origin = currentOrigin();
  if (origin === null) {
    nasAccessMissing = false;
    nasPermissionEl.hidden = true;
    return true;
  }
  const granted = await currentNasAccess(origin);
  if (origin !== currentOrigin()) return false;
  if (read !== nasPermissionRead) return granted && !nasAccessMissing;
  nasAccessMissing = !granted;
  nasPermissionEl.hidden = granted;
  if (granted && statusText.textContent === msg('nasPermissionTitle')) {
    setStatus('idle', msg('notConnected'));
  }
  return granted || showNasAccessMissing(reveal);
}

let magnetPermissionChange = 0;
let magnetPermissionPending = false;
let magnetPermissionRead = 0;
let magnetPreferenceRead = 0;
let magnetRetryPreference = null;
let magnetSaveFailure = null;

/** Permission changes cannot settle a failed preference write. */
function clearMagnetSaveFailure() {
  magnetSaveFailure = null;
  magnetRetryPreference = null;
}

function showMagnetProblem(message, failedPreference = null) {
  magnetRetryPreference = failedPreference;
  const savingFailed = failedPreference !== null;
  magnetPermissionTitleEl.textContent = msg(savingFailed ? 'magnetSaveFailedTitle' : 'magnetPermissionTitle');
  btnMagnetPermission.textContent = msg(savingFailed ? 'retry' : 'allowMagnetPermission');
  magnetPermissionMessageEl.textContent = message;
  magnetPermissionEl.hidden = false;
}

function syncMagnetControls() {
  const disabled = magnetPermissionPending || magnetBlockingSaves > 0;
  autoMagnetEl.disabled = disabled;
  btnMagnetPermission.disabled = disabled;
}

/** Save the user's choice independently of Firefox's website permission. */
async function runMagnetChange(enabled) {
  if (magnetPermissionPending) return;
  if (magnetBlockingSaves > 0) {
    autoMagnetEl.checked = settings.autoCaptureMagnets;
    return;
  }
  const change = ++magnetPermissionChange;
  autoMagnetEl.checked = enabled;
  magnetPermissionPending = true;
  syncMagnetControls();
  if (!enabled) magnetPermissionEl.hidden = true;
  const toolbar = browser.extension.getViews({ type: 'popup' }).includes(window);
  let decision = Promise.resolve(null);
  if (enabled) {
    const permission = { origins: [...MAGNET_ORIGINS] };
    // Start in the click handler. Even a refused request must not discard the
    // preference; the background separately gates actual capture on access.
    try {
      const requested = browser.permissions.request(permission)
        .then(granted => ({ granted, decided: true }), () => ({ granted: false, decided: true }));
      decision = toolbar ? Promise.race([
        requested,
        browser.permissions.contains(permission)
          .then(granted => ({ granted, decided: false }), () => ({ granted: false, decided: true })),
      ]) : requested;
    } catch {
      decision = Promise.resolve({ granted: false, decided: true });
    }
  }
  let saveFailed = false;
  let queuedForClose = false;
  try {
    // Only a still-open Firefox prompt needs an early acknowledgement. The
    // background then owns the queued preference write even after this popup
    // closes; another view's slow NAS logout must not cover the native prompt.
    const result = toolbar ? await decision : null;
    const closeForPermission = toolbar && result && !result.decided && !result.granted;
    await queueSettingsSave(async () => {
      if (change !== magnetPermissionChange) return;
      if (closeForPermission) {
        const queued = await browser.runtime.sendMessage({ action: ACTIONS.QUEUE_MAGNET_PREFERENCE, enabled });
        if (!queued?.accepted) throw new Error(errText(queued?.error, 'extensionError'));
        queuedForClose = true;
      } else {
        await persistSettingsUpdate({ options: { autoCaptureMagnets: enabled } });
        clearMagnetSaveFailure();
        settings = { ...settings, autoCaptureMagnets: enabled };
      }
    });
    if (change !== magnetPermissionChange) return;
    if (queuedForClose) { window.close(); return; }
    if (!toolbar) await decision;
    if (change !== magnetPermissionChange) return;
  } catch (err) {
    if (change !== magnetPermissionChange) return;
    saveFailed = true;
    autoMagnetEl.checked = settings.autoCaptureMagnets;
    magnetSaveFailure = { message: err.message || msg('extensionError'), enabled };
    showMagnetProblem(magnetSaveFailure.message, enabled);
  } finally {
    if (change === magnetPermissionChange) {
      magnetPermissionPending = false;
      syncMagnetControls();
      if (!saveFailed && !queuedForClose) await syncStoredMagnetPreference();
    }
  }
}

function changeMagnetCapture() { return runMagnetChange(autoMagnetEl.checked); }
function allowMagnetAccess() { return runMagnetChange(magnetRetryPreference ?? true); }

/** Explain missing access without changing the user's saved preference. */
async function syncMagnetAccess() {
  const read = ++magnetPermissionRead;
  if (magnetPermissionPending) return;
  const change = magnetPermissionChange;
  const { magnetPreferenceError } = await browser.storage.session.get({ magnetPreferenceError: null });
  if (read !== magnetPermissionRead || change !== magnetPermissionChange || magnetPermissionPending) return;
  if (magnetSaveFailure) {
    showMagnetProblem(magnetSaveFailure.message, magnetSaveFailure.enabled);
    return;
  }
  if (magnetPreferenceError) {
    showMagnetProblem(errText(magnetPreferenceError, 'extensionError'), magnetPreferenceError.enabled === true);
    return;
  }
  if (!settings.autoCaptureMagnets) { magnetPermissionEl.hidden = true; return; }
  let granted;
  for (;;) {
    const changed = hostPermissionsChanged;
    granted = await browser.permissions.contains({ origins: [...MAGNET_ORIGINS] }).catch(() => false);
    if (read !== magnetPermissionRead || change !== magnetPermissionChange || magnetPermissionPending) return;
    if (changed === hostPermissionsChanged) break;
  }
  showMagnetProblem(msg('errMagnetPermission'));
  magnetPermissionEl.hidden = !settings.autoCaptureMagnets || granted;
}

async function syncStoredMagnetPreference() {
  if (magnetPermissionPending) return;
  const read = ++magnetPreferenceRead, change = magnetPermissionChange;
  const stored = await browser.storage.local.get({ autoCaptureMagnets: false });
  if (read !== magnetPreferenceRead || change !== magnetPermissionChange || magnetPermissionPending) return;
  settings = { ...settings, autoCaptureMagnets: stored.autoCaptureMagnets === true };
  autoMagnetEl.checked = settings.autoCaptureMagnets;
  await syncMagnetAccess();
}

async function syncHostPermissions() {
  if (!popupReady) return;
  await syncNasAccess();
  await syncMagnetAccess();
}

function hostPermissionsUpdated() {
  ++hostPermissionsChanged;
  syncHostPermissions().catch(() => {});
}
browser.permissions.onAdded.addListener(hostPermissionsUpdated);
browser.permissions.onRemoved.addListener(hostPermissionsUpdated);

/**
 * The last connection failure at this address, written out where the address
 * is set up.
 *
 * The notification that announced it has room for one line and cuts off the
 * rest — which for a refused certificate meant losing the browser's own
 * explanation, the one part that says what to change. Here there is room for
 * all of it, it can be selected and copied, and it survives the popup being
 * closed and opened again, because the background wrote it down rather than
 * merely announcing it.
 *
 * Shown for any address, not only for an IP under HTTPS: the warning above the
 * fields guesses in advance from the shape of the address, while this reports
 * something that actually happened, and a certificate can be wrong for a host
 * name just as easily.
 */
// Reads triggered by storage changes and connection tests can overlap. Only the
// newest read may update the panel, including when that read clears it.
let connectionProblemRead = 0;

async function syncConnectionProblem(isCurrent = () => true) {
  if (!isCurrent()) return false;
  if (nasAccessMissing) { connProblemEl.hidden = true; return false; }
  const read = ++connectionProblemRead;
  const { connectionProblem } = await browser.storage.session.get({ connectionProblem: null });
  if (read !== connectionProblemRead || !isCurrent()) return false;
  if (nasAccessMissing) { connProblemEl.hidden = true; return false; }
  const origin = currentOrigin();
  const problem = origin !== null && connectionProblem?.origin === origin ? connectionProblem : null;
  connProblemEl.hidden = problem === null;
  if (problem === null) return false;
  connProblemTitleEl.textContent = problem.certificate
    ? msg('connProblemSecure') : msg('connectionFailed');
  connProblemAddrEl.textContent = msg('connProblemAddress', problem.origin);
  // Two readings, and the difference between them matters. Where the last
  // attempt was itself refused over the certificate, the browser's reason is
  // the reason. Where it was an ordinary failure, that reason is older news —
  // kept because it is still the one thing to act on, but named as the last
  // precise word rather than presented as a cause confirmed again just now.
  connProblemLastEl.textContent = problem.certificate ? '' : msg('connProblemLastAttempt');
  connProblemReasonEl.textContent = problem.certificate
    ? msg('connProblemReason', problem.reason)
    : msg('connProblemEarlier', problem.reason);
  connProblemAdviceEl.textContent = msg('connProblemAdvice');
  return true;
}

/**
 * Put that panel in front of someone who has just asked the NAS a question.
 *
 * Only for a test somebody pressed. A failure in the background says its short
 * piece in a notification and leaves the panel to be found: unfolding a section
 * under the user's hands because a keepalive went wrong would be the extension
 * rearranging the furniture.
 */
async function revealConnectionProblem(seq, currentConnection = () => true) {
  // A later test can succeed while the stored reason is being read. Check
  // before changing the panel as well as before changing the active tab.
  const isCurrent = () => seq === newestConnectAnswered && currentConnection();
  await syncConnectionProblem(isCurrent);
  // A storage update may have rendered the panel while this read waited. The
  // current test still reveals that panel even if its own read was superseded.
  if (!isCurrent() || connProblemEl.hidden) return;
  activateTab('settings', { remember: false });
  document.getElementById('connectionSection').open = true;
}

/**
 * Whether the address is a bare IP rather than a name.
 *
 * Deliberately generous: anything that looks like four numbers, and anything
 * carrying a colon, which no host name does but every IPv6 address has. Being
 * wrong here only shows or hides a hint, so the loose end is the safe one.
 */
function isIpLiteral(host) {
  const h = String(host ?? '').trim().replace(/^\[|\]$/g, '');
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':');
}

/** DSM's own ports. One left standing beside the other protocol never works. */
const DSM_PORTS = Object.freeze({ http: '5000', https: '5001' });

protocolEl.addEventListener('change', () => {
  const other = protocolEl.value === 'http' ? 'https' : 'http';
  if (portEl.value.trim() === DSM_PORTS[other]) portEl.value = DSM_PORTS[protocolEl.value];
  saveConnDraft();
  syncProtocolWarning();
});

let destinationFeedbackTimer = null;

/** One action beside the path: save manual edits, otherwise browse folders. */
function syncDestSaveState() {
  clearTimeout(destinationFeedbackTimer);
  destinationFeedbackTimer = null;
  const pending = destEl.value.trim() !== settings.defaultDestination;
  btnBrowseDefaultDestination.classList.toggle('pending', pending);
  btnBrowseDefaultDestination.setAttribute('data-i18n', pending ? 'save' : 'destinationBrowse');
  btnBrowseDefaultDestination.textContent = msg(pending ? 'save' : 'destinationBrowse');
}

destEl.addEventListener('input', () => { syncDestSaveState(); saveDestDraft(); });

/**
 * Point at a stored folder no download can use. Saving refuses one now, but
 * versions up to 1.1.6 stored whatever was typed, and those are still there.
 */
function syncStoredDestinationProblem() {
  const el = $('downloadsSaveError');
  const text = msg('defaultDestinationInvalid');
  if (normalizeDestinationPath(settings.defaultDestination) === null) {
    el.textContent = text;
    el.hidden = false;
  } else if (el.textContent === text) {
    el.hidden = true;
    el.textContent = '';
  }
}

/**
 * Grey out the three per-kind switches while the master one is off. They keep
 * their own state — turning the master back on restores exactly the selection
 * that was there before, rather than resetting it to all-on.
 */
function syncNotifySubOptions() {
  const on = notifyEl.checked;
  notifySubOpts.classList.toggle('disabled', !on);
  for (const el of [notifyAddedEl, notifyFailedEl, notifyDoneEl]) {
    el.disabled = !on;
  }
}

/** The archive password only makes sense while auto-extract is switched on. */
function syncArchiveField() {
  const on = extractEl.checked;
  archivePwField.hidden = !on;
  if (!on) unzipPassEl.value = '';
}

// There used to be a syncExtractHint() here, asking the NAS through
// SYNO.DownloadStation.Info whether this account was a Download Station
// manager, and swapping the hint for "ask an administrator" when it was not.
// It rested on a wrong idea of how DSM works. Automatic extraction has two
// levels: a service an administrator enables once for the whole NAS, and a
// switch every account sets for itself — off by default, and the one that
// actually catches people out. Since anyone can set their own, the hint now
// says where it is instead of who has to be asked, and the API call it took
// to decide that is gone.

async function loadFilterState() {
  const s = await browser.storage.local.get({ activeFilter: 'all' });
  setActiveFilter(s.activeFilter, false);
}

function saveFilterState() {
  browser.storage.local.set({ activeFilter });
}

/**
 * Persist the form.
 *
 * `forceTest` comes from the button that promises to test the connection, so
 * it does so even when nothing about it changed. `feedbackOn` names the button
 * to confirm on — omitted for the option controls, which save themselves the
 * moment they change and have no button to flash.
 *
 * `commitDest` and `commitConn` mark the two blocks that are *not* applied as
 * you type them. Without them a half-typed folder or a password mid-edit would
 * be picked up by the next unrelated save — a toggle click — and quietly
 * become the stored value. Clearing the password field would then wipe the
 * stored password and mark the field as missing, without anyone pressing save.
 */
async function saveSettings(options = {}) {
  const { feedbackOn = null, sourceControl = null } = options;
  const errorEl = settingsErrorElement(options);
  const feedbackRevision = (settingsErrorRevisions.get(errorEl) ?? 0) + 1;
  settingsErrorRevisions.set(errorEl, feedbackRevision);
  const sourceRevision = sourceControl ? (settingControlRevisions.get(sourceControl) ?? 0) + 1 : 0;
  if (sourceControl) settingControlRevisions.set(sourceControl, sourceRevision);
  errorEl.hidden = true;
  // Held for the whole save, not just the 1.5 seconds the confirmation shows.
  // "Save and test connection" runs a login afterwards that can take a minute
  // against a sleeping NAS, and the button used to come back to life halfway
  // through it — a second click there starts a second login.
  if (feedbackOn) feedbackOn.disabled = true;
  try {
    await commitSettings(options);
  } catch (err) {
    if (settingsErrorRevisions.get(errorEl) === feedbackRevision) {
      errorEl.textContent = msg('settingsSaveFailed', err.message || msg('extensionError'));
      errorEl.hidden = false;
    }
    if (sourceControl) await restoreFailedOption(sourceControl, sourceRevision);
  } finally {
    if (feedbackOn) feedbackOn.disabled = false;
  }
}

const settingsErrorRevisions = new WeakMap();
const settingControlRevisions = new WeakMap();
const OPTION_CONTROLS = new Map([
  [keepaliveEl, ['keepaliveEnabled', 'checked']],
  [notifyEl, ['notificationsEnabled', 'checked']],
  [notifyAddedEl, ['notifyOnAdded', 'checked']],
  [notifyFailedEl, ['notifyOnFailed', 'checked']],
  [notifyDoneEl, ['notifyOnFinished', 'checked']],
  [extractEl, ['extractArchives', 'checked']],
  [refreshIntEl, ['refreshInterval', 'value']],
  [sortByEl, ['sortBy', 'value']],
  [sortDirEl, ['sortDir', 'value']],
  [perPageEl, ['tasksPerPage', 'value']],
]);

function settingsErrorElement({ commitConn, commitDest, sourceControl } = {}) {
  if (commitConn) return connMessageEl;
  if (commitDest || sourceControl === extractEl) return $('downloadsSaveError');
  if ([notifyEl, notifyAddedEl, notifyFailedEl, notifyDoneEl].includes(sourceControl)) {
    return $('notificationsSaveError');
  }
  if (sourceControl === keepaliveEl) return $('optionsSaveError');
  return $('taskOptionsSaveError');
}

/** Restore a refused automatic option without overwriting a later user edit. */
async function restoreFailedOption(control, revision) {
  let stored;
  try { stored = await browser.storage.local.get(DEFAULTS); } catch { stored = settings; }
  if (settingControlRevisions.get(control) !== revision) return;
  if (control === orderListEl) renderStatusOrder(stored.statusOrder);
  else {
    const option = OPTION_CONTROLS.get(control);
    if (!option) return;
    const [key, property] = option;
    control[property] = property === 'checked' ? stored[key] : String(stored[key]);
  }
  syncNotifySubOptions();
  syncArchiveField();
  syncSortControls();
}

/**
 * The settings that change how the task list looks. Only these redraw it on a
 * save; a notification switch or the keepalive leaves the cards alone.
 */
const LAYOUT_KEYS = Object.freeze(['sortBy', 'sortDir', 'statusOrder', 'tasksPerPage']);

async function commitSettings({
  forceTest = false, feedbackOn = null, commitDest = false, commitConn = false,
  permissionRequest = null, permissionAttemptId = null, connectionToSave = null,
  otpAttempt = null, destinationSelection = null,
} = {}) {
  if (commitConn) connectionSaveRevision++;
  // Save the folder chosen by this click or Enter press, even when a previous
  // connection save keeps the queue waiting. Later typing remains a draft.
  const savedDest = commitDest ? (destinationSelection?.path ?? destEl.value) : null;
  // Refused here, with the field still showing what was typed. Stored as it
  // was, the path looked saved and every later add was turned down over it.
  if (commitDest && normalizeDestinationPath(savedDest.trim()) === null) {
    throw new Error(msg('folderInvalidPath'));
  }
  const storedDraft = commitConn ? readConnDraftRevision() : null;
  const storedDestination = commitDest ? (destinationSelection?.draft ?? readDestDraftRevision()) : null;
  const {
    credentialsChanged, perPageBefore, layoutChanged, savedConn,
  } = await queueSettingsSave(async () => {
    if (destinationSelection) {
      await storedDestination;
      const owner = destinationSelection.owner;
      if (folderBrowser !== owner || owner.connection !== connectionKey(settings)) {
        throw new Error(msg('connectionFailed'));
      }
    }
    const base = settings;
    // The drafts as they stand at this instant, before anything is awaited.
    // Checked again when they are dropped, so typing that happened while this
    // save was still waiting on the NAS is not thrown away with them.
    const savedConn = commitConn ? (connectionToSave ?? CONN_FIELDS()) : null;
    if (savedConn && !validNasHost(savedConn.host)) throw new Error(msg('hostInvalid'));

    // A device token belongs to one NAS and one account — if either changes,
    // the background has to throw it away. Only ever true on a deliberate save.
    const credentialsChanged = commitConn && (
      base.host     !== savedConn.host.trim() ||
      base.username !== savedConn.username.trim() ||
      base.password !== savedConn.password ||
      base.protocol !== savedConn.protocol ||
      base.port     !== (readPort(savedConn.port) ?? base.port)
    );

    const nextSettings = {
      ...base,
      protocol:           commitConn ? savedConn.protocol                         : base.protocol,
      host:               commitConn ? savedConn.host.trim()                      : base.host,
      // A port that is not a port leaves the stored one alone — see readPort.
      port:               commitConn ? (readPort(savedConn.port) ?? base.port)    : base.port,
      username:           commitConn ? savedConn.username.trim()                  : base.username,
      password:           commitConn ? savedConn.password                         : base.password,
      autoCaptureMagnets: autoMagnetEl.checked,
      defaultDestination: commitDest ? savedDest.trim() : base.defaultDestination,
      keepaliveEnabled:   keepaliveEl.checked,
      notificationsEnabled: notifyEl.checked,
      notifyOnAdded:        notifyAddedEl.checked,
      notifyOnFailed:       notifyFailedEl.checked,
      notifyOnFinished:     notifyDoneEl.checked,
      extractArchives:    extractEl.checked,
      refreshInterval:    parseInt(refreshIntEl.value, 10),
      sortBy:             sortByEl.value,
      sortDir:            sortDirEl.value,
      startTab:           base.startTab,
      statusOrder:        readStatusOrder(),
      tasksPerPage:       parseInt(perPageEl.value, 10) || DEFAULTS.tasksPerPage,
    };
    // Only what this save changed. The whole snapshot also carried every value
    // it had merely passed along, and those are the ones another save may have
    // changed in the meantime.
    const changedOptions = Object.fromEntries(Object.entries(nextSettings).filter(([key, value]) =>
      !CONNECTION_KEYS.includes(key) && JSON.stringify(value) !== JSON.stringify(base[key])));

    // The old list goes before the save — logging out the old NAS can take a
    // while — and again after it, in case a refresh slipped in meanwhile. The
    // archive password goes with it: it was typed for the account being
    // replaced, and the next download would have carried it to the new one.
    // The folder belongs to the NAS and the account, so it outlives a corrected
    // password: the links waiting beside it are still meant for that folder.
    if (connectionKey(base) !== connectionKey(nextSettings)) resetAddDestination();
    if (credentialsChanged) {
      closeFolderBrowser();
      // Changed credentials supersede the pending code check, including password-only edits.
      otpPendingFor = null;
      newestConnectAnswered = ++connectSeq;
      forgetTasks();
      unzipPassEl.value = '';
      // The code prompt belonged to the connection being replaced, and the test
      // further down sends whatever the field still holds. So a code typed for
      // one NAS went to the next one the moment "Save and test" changed the
      // host or the account. A connection that wants a code asks for its own.
      showOtpPrompt(false);
    }
    await persistSettingsUpdate({
      connection: commitConn ? connectionSettings(nextSettings) : undefined,
      options: changedOptions,
      destinationConnection: destinationSelection?.owner.connection,
    });
    if (commitConn) {
      const { connectionVersion } = await browser.storage.session.get({ connectionVersion: 0 });
      latestConnectionVersion = Math.max(latestConnectionVersion ?? 0, connectionVersion);
    }
    if (credentialsChanged) forgetTasks();
    // Merged into `settings` as it is now rather than replacing it with the
    // snapshot: the start tab is stored on its own and may have changed.
    settings = {
      ...settings, ...changedOptions, ...(commitConn ? connectionSettings(nextSettings) : {}),
    };
    syncAddDestination();
    return {
      credentialsChanged,
      perPageBefore: base.tasksPerPage,
      layoutChanged: LAYOUT_KEYS.some(key => key in changedOptions),
      savedConn,
    };
  }, { blockMagnet: true });
  // Only when the connection details were actually written. This used to run on
  // every save, and every option toggle is a save — so flipping any switch threw
  // away a password that had been typed but not yet saved, and the field came
  // back empty on the next open. The draft exists precisely to survive that.
  // Each draft goes with its own save only.
  if (commitConn) await clearConnDraft(savedConn, storedDraft);
  if (commitDest) await clearDestDraft(savedDest, storedDestination);

  // Saving the connection is also what folds the credentials away: they are
  // done with, and the block is long. It is an ordinary fold, so the state is
  // remembered like any other — open it again and it stays open until the next
  // save.
  if (commitConn) credentialsEl.open = false;

  // Only a different page size makes the current page number meaningless. This
  // used to reset on every save, and every option toggle is a save — so turning
  // a notification off sent you back to page 1 of the task list.
  if (settings.tasksPerPage !== perPageBefore) currentPage = 1;

  syncArchiveField();
  syncNotifySubOptions();
  syncDestSaveState(); // later edits still differ from the value just saved
  if (layoutChanged) renderTasks();
  syncRefreshTimer(); // the refresh interval may have just changed
  // A kept failure belongs to the address it happened at. Saving a different
  // one leaves it behind — and the panel has to be told, because nothing was
  // written or removed for the storage listener to pick up.
  syncConnectionProblem();
  showSavedFeedback(feedbackOn);

  // Try the new details straight away rather than letting the first download
  // be the thing that discovers they are wrong.
  if (credentialsChanged || forceTest) {
    // Saving is allowed even if access is refused. The saved details remain usable,
    // and automatic requests will explain the missing grant on the next open.
    if (permissionRequest !== null) {
      const granted = await permissionRequest;
      const target = { ...savedConn, host: savedConn.host.trim(),
        username: savedConn.username.trim(), port: readPort(savedConn.port) };
      if (!CONNECTION_KEYS.every(key => String(settings[key]) === String(target[key]))) return;
      if (permissionAttemptId !== null && permissionAttemptId !== permissionAttempt) return;
      if (!granted) { await syncNasAccess({ reveal: true }); return; }
    }
    if (otpAttempt && otpPendingFor !== otpAttempt.owner) return;
    if (isConfigured()) {
      for (const el of REQUIRED_FIELDS) el.classList.remove('invalid');
      // If a verification code is on screen and filled in, this button does
      // the same as the one next to it — no reason to make people find that.
      connMessageEl.hidden = true;
      const otp = otpAttempt?.code ?? (otpField.hidden ? '' : otpCodeEl.value.trim());
      await attemptConnect(otp || undefined, { deliberate: true,
        binding: otpAttempt?.binding ?? (otp ? otpPromptBinding ?? connectionTestBinding() : connectionTestBinding()),
        owner: otpAttempt?.owner ?? null });
    } else {
      promptForSetup();
    }
  }
}

/**
 * Brief confirmation on whichever button was actually pressed. Only the label
 * changes — saveSettings owns `disabled`, and keeps it set until everything it
 * started has finished.
 */
function showSavedFeedback(button) {
  if (!button) return;
  if (button === btnBrowseDefaultDestination) {
    // A newer edit takes precedence over this confirmation, including after
    // the timer expires. Never restore an earlier Browse label over Save.
    syncDestSaveState();
    if (destEl.value.trim() !== settings.defaultDestination) return;
    button.textContent = msg('saved');
    destinationFeedbackTimer = setTimeout(syncDestSaveState, 1500);
    return;
  }
  const previous = savedFeedback.get(button);
  clearTimeout(previous?.timer);
  const original = previous?.original ?? button.textContent;
  button.textContent = msg('saved');
  const timer = setTimeout(() => {
    button.textContent = original;
    savedFeedback.delete(button);
  }, 1500);
  savedFeedback.set(button, { original, timer });
}

const savedFeedback = new WeakMap();

// ---------------------------------------------------------------------------
// Collapsible sections
// ---------------------------------------------------------------------------

/**
 * Every disclosure whose open state is worth remembering.
 *
 * Credentials is nested inside the Connection section rather than being a
 * section itself, and was left out of this — so it fell back to the markup's
 * default and came up collapsed every single time, however often you opened
 * it. Reaching for a password manager closes the popup, which made that the
 * one place where forgetting hurt most.
 */
const REMEMBERED_SECTIONS = '.section.collapsible, .credentials, #addLinksSection';
let linksSectionOpen = true;

function setAddLinksOpen(open) {
  linksSectionOpen = !!open;
  $('addLinksSection').classList.toggle('expanded', linksSectionOpen);
  $('addLinksBody').hidden = !linksSectionOpen;
  $('btnToggleAddLinksSection').setAttribute('aria-expanded', String(linksSectionOpen));
}

$('btnToggleAddLinksSection').addEventListener('click', () => {
  setAddLinksOpen(!linksSectionOpen);
  return saveSectionStates();
});

/**
 * Every section starts open; only what the user actually folds away is
 * remembered, so a fresh install shows everything and a tidied-up layout
 * survives closing the popup.
 */
async function loadSectionStates() {
  const { sectionStates } = await browser.storage.local.get({ sectionStates: {} });
  for (const section of document.querySelectorAll(REMEMBERED_SECTIONS)) {
    const stored = sectionStates[section.id];
    if (stored !== undefined) {
      if (section.id === 'addLinksSection') setAddLinksOpen(stored);
      else section.open = stored;
    }
  }
}

function saveSectionStates() {
  const sectionStates = {};
  for (const section of document.querySelectorAll(REMEMBERED_SECTIONS)) {
    sectionStates[section.id] = section.id === 'addLinksSection' ? linksSectionOpen : section.open;
  }
  return browser.storage.local.set({ sectionStates });
}

for (const section of document.querySelectorAll(REMEMBERED_SECTIONS)) {
  section.addEventListener('toggle', saveSectionStates);
}

// ---------------------------------------------------------------------------
// First-run setup guard
// ---------------------------------------------------------------------------

/**
 * Connection fields that must be filled in before anything can be added, each
 * with the locale key of its own label — so a complaint about a missing field
 * can name it exactly as it is written above the input.
 */
const REQUIRED_FIELDS_BY_LABEL = new Map([
  [hostEl,     'host'],
  [usernameEl, 'username'],
  [passwordEl, 'password'],
]);
const REQUIRED_FIELDS = [...REQUIRED_FIELDS_BY_LABEL.keys()];

/**
 * Is there a usable connection *stored*? This is what downloads actually run
 * on, so it deliberately ignores the form — a password cleared on screen but
 * never saved has not stopped anything from working.
 */
function isConfigured() {
  return hasCredentials(settings);
}

/**
 * The port as a whole number, or null when the field does not hold one.
 *
 * parseInt is far too forgiving for the field that decides where every request
 * goes: it reads "1e3" as 1, and hands back 70000 or -1 unchanged. Any of those
 * replacing a stored, working port takes the NAS out of reach until someone
 * notices the number. The input's own min/max only bind the arrows, not what
 * can be typed or pasted into it.
 */
function readPort(value = portEl.value) {
  const typed = String(value).trim();
  if (!/^\d+$/.test(typed)) return null;
  const port = Number(typed);
  return port >= 1 && port <= 65535 ? port : null;
}

/** Accept a bare hostname or IPv4/IPv6 address, never an embedded URL or port. */
function validNasHost(value) {
  const host = String(value).trim();
  if (!host || /[\s\/?#@\\]/.test(host)) return false;
  try {
    const url = new URL(buildConnectionUrl('https', host, 5001));
    return !!url.hostname && url.port === '5001' && url.pathname === '/'
      && !url.username && !url.password;
  } catch { return false; }
}

/** Are the fields filled in right now? The question the save button asks. */
function connFieldsFilled() {
  return REQUIRED_FIELDS.every(el => el.value.trim() !== '');
}

/**
 * Send the user to the Settings tab, open the Credentials section and mark
 * every required field that is still empty — so what has to be filled in is
 * obvious the moment the popup opens.
 */
function promptForSetup() {
  activateTab('settings', { remember: false });
  credentialsEl.open = true;
  document.getElementById('connectionSection').open = true;

  let firstMissing = null;
  const missingNames = [];
  for (const [el, labelKey] of REQUIRED_FIELDS_BY_LABEL) {
    const missing = el.value.trim() === '';
    el.classList.toggle('invalid', missing);
    if (missing) {
      missingNames.push(msg(labelKey));
      if (!firstMissing) firstMissing = el;
    }
  }

  if (missingNames.length) {
    // Intl.ListFormat joins them the way the language does it — "host and
    // password", "Host und Passwort" — rather than with a comma everywhere.
    const list = new Intl.ListFormat(textLanguage(), {
      style: 'long', type: 'conjunction',
    }).format(missingNames);
    connMessageEl.textContent = missingNames.length === 1
      ? msg('fillRequiredField', list)
      : msg('fillRequiredFields', list);
    connMessageEl.hidden = false;
  } else {
    connMessageEl.hidden = true;
  }

  // Only claim the connection is unset when it really is. Emptying a field on
  // screen does not undo a stored connection that is still working, and saying
  // otherwise in the header would contradict the "Connected" it shows.
  if (!isConfigured()) setStatus('error', msg('setupRequiredShort'));
  firstMissing?.focus();
}

// Clear a field's marking as soon as the user types something into it, and the
// message once nothing is missing any more.
for (const el of REQUIRED_FIELDS) {
  el.addEventListener('input', () => {
    if (el.value.trim() !== '') el.classList.remove('invalid');
    if (connFieldsFilled()) connMessageEl.hidden = true;
  });
}

// ---------------------------------------------------------------------------
// Status order — drag to reorder, arrows as the keyboard-reachable equivalent
// ---------------------------------------------------------------------------

/** "By status" needs the order list; every other sort needs a direction. */
function syncSortControls() {
  const byStatus = sortByEl.value === 'status';
  statusOrderEl.hidden = !byStatus;
  sortDirEl.hidden     = byStatus;
}

/** Current order as bucket names, top first. */
function readStatusOrder() {
  return [...orderListEl.querySelectorAll('.order-item')].map(el => el.dataset.bucket);
}

function renderStatusOrder(order = settings.statusOrder) {
  const frag = document.createDocumentFragment();

  for (const bucket of order) {
    const item = document.createElement('div');
    item.className = 'order-item';
    item.draggable = true;
    item.dataset.bucket = bucket;

    const grip = document.createElement('span');
    grip.className = 'grip';
    grip.setAttribute('aria-hidden', 'true');
    grip.textContent = '⠿';

    const ord = document.createElement('span');
    ord.className = 'ord';

    const name = document.createElement('span');
    name.className = 'onm';
    name.textContent = msg(BUCKET_LABEL_KEY[bucket]);

    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'ord-btn';
    up.dataset.move = 'up';
    up.title = msg('moveUp');
    up.textContent = '↑';

    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'ord-btn';
    down.dataset.move = 'down';
    down.title = msg('moveDown');
    down.textContent = '↓';

    item.append(grip, ord, name, up, down);
    frag.appendChild(item);
  }

  orderListEl.replaceChildren(frag);
  renumberStatusOrder();
}

/** Refresh the position numbers and disable the arrows at the ends. */
function renumberStatusOrder() {
  const items = [...orderListEl.querySelectorAll('.order-item')];
  items.forEach((item, i) => {
    item.querySelector('.ord').textContent = String(i + 1);
    item.querySelector('[data-move="up"]').disabled   = i === 0;
    item.querySelector('[data-move="down"]').disabled = i === items.length - 1;
  });
}

orderListEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.ord-btn');
  if (!btn || btn.disabled) return;
  const item = btn.closest('.order-item');
  if (btn.dataset.move === 'up') item.previousElementSibling?.before(item);
  else                           item.nextElementSibling?.after(item);
  renumberStatusOrder();
  // Moving an element takes the focus off it, which left anyone using the
  // keyboard to find the row again after every single step. At either end the
  // arrow just pressed is disabled, so the other one takes over.
  (btn.disabled ? item.querySelector('.ord-btn:not(:disabled)') : btn)?.focus();
  saveSettings({ sourceControl: orderListEl });
});

btnOrderReset.addEventListener('click', () => {
  // Drawn, not written into `settings` first: a save sends only what differs
  // from `settings`, so an order already put there would never be stored.
  renderStatusOrder(DEFAULT_STATUS_ORDER);
  saveSettings({ sourceControl: orderListEl });
});

// ---- Drag and drop ----
let draggedItem = null;

function clearDropMarks() {
  orderListEl.querySelectorAll('.drop-before,.drop-after')
    .forEach(el => el.classList.remove('drop-before', 'drop-after'));
}

orderListEl.addEventListener('dragstart', (e) => {
  draggedItem = e.target.closest('.order-item');
  if (!draggedItem) return;
  draggedItem.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  // Firefox only starts a drag once some data is set.
  e.dataTransfer.setData('text/plain', draggedItem.dataset.bucket);
});

orderListEl.addEventListener('dragover', (e) => {
  if (!draggedItem) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';

  const over = e.target.closest('.order-item');
  clearDropMarks();
  if (!over || over === draggedItem) return;

  // Drop above or below, depending on which half of the row we're over.
  const box = over.getBoundingClientRect();
  over.classList.add(e.clientY > box.top + box.height / 2 ? 'drop-after' : 'drop-before');
});

orderListEl.addEventListener('drop', (e) => {
  if (!draggedItem) return;
  e.preventDefault();
  const over = e.target.closest('.order-item');
  clearDropMarks();
  if (over && over !== draggedItem) {
    const box = over.getBoundingClientRect();
    if (e.clientY > box.top + box.height / 2) over.after(draggedItem);
    else                                      over.before(draggedItem);
    renumberStatusOrder();
    saveSettings({ sourceControl: orderListEl });
  }
});

orderListEl.addEventListener('dragend', () => {
  draggedItem?.classList.remove('dragging');
  clearDropMarks();
  draggedItem = null;
});

// ---------------------------------------------------------------------------
// Connection status
// ---------------------------------------------------------------------------

const DOT_STATE = {
  connected: 'dot-connected',
  error:     'dot-error',
  checking:  'dot-checking',
};

/**
 * What the header says right now. Kept here rather than read back off the
 * element: this is the question "is it already saying connected?", and the
 * answer belongs where the answer is decided, not in a class name.
 */
let statusState = null;

/**
 * The header's status line, and the whole story behind it.
 *
 * The header shares its row with the extension's name, so there is room for a
 * label and not for a sentence: a reason in the NAS's own wording, or a network
 * error, was simply cut off mid-word. `full` is what the tooltip carries, and
 * every caller that has a long reason also puts it in the list area below,
 * which has the width for it.
 */
function setStatus(state, message, full = message) {
  statusState = state;
  statusDot.className = `dot ${DOT_STATE[state] ?? 'dot-idle'}`;
  statusText.textContent = message;
  statusText.title = full;
}

/**
 * Pull readable text out of an error response. The background reports errors
 * either as a plain string or as an object with .message / .code, depending
 * on whether the API answered or the call threw.
 */
function errText(error, fallbackKey) {
  if (typeof error === 'string' && error) return error;
  if (error?.message) return error.message;
  if (error?.code !== undefined) return `${msg('errorPrefix')} ${error.code}`;
  return msg(fallbackKey);
}

/**
 * Show or hide the two-step verification prompt. DSM only asks once per
 * device: the login that carries a code also asks for a device token, which
 * the background stores and reuses.
 */
let otpPromptBinding = null;

function showOtpPrompt(show, wrong = false) {
  otpField.hidden = !show;
  otpMessageEl.hidden = !show || !wrong;
  otpMessageEl.textContent = show && wrong ? msg('otpWrong') : '';
  codePending = show;
  if (!show) { otpCodeEl.value = ''; otpPromptBinding = null; return; }
  otpPromptBinding = connectionTestBinding();

  activateTab('settings', { remember: false });
  document.getElementById('connectionSection').open = true;
  setStatus('error', wrong ? msg('otpWrong') : msg('otpRequired'));
  otpCodeEl.focus();
  otpCodeEl.select();
}

/**
 * The pending code check and its connection, or null while none is.
 *
 * Every sign-in that carries a code passes through one gate, because there are
 * two ways in. The code field's own button disables itself, but Enter does not
 * go through the button, and "Save and test" calls straight in here — pressing
 * either while a check was running spent the same code twice, and DSM answered
 * the later one with "wrong code". The popup then put the prompt back up and
 * stopped refreshing, over a session that was connected by then.
 *
 * The gate names its connection rather than being a plain flag. A code is spent
 * on one NAS, so a check running against another one is no reason to turn this
 * one away. As a flag it was: saving a different NAS while a code was still in
 * flight was refused here and never tested at all, leaving the header on
 * "Connecting…" for an attempt that was never made.
 */
let otpPendingFor = null;

function otpBusyFor(target = settings) {
  if (!otpPendingFor) return false;
  return otpPendingFor.snapshot
    ? CONNECTION_KEYS.every(key => otpPendingFor.snapshot[key] === target[key])
    : otpPendingFor.connection === connectionKey(target);
}

/**
 * Sign-in attempts in the order they were started, and the newest one to have
 * answered. The gate above only holds in one direction: a check with a code
 * turns others away, but a plain *Test* takes no gate at all — it has no code
 * to spend — so it can still be in flight when a code succeeds. Its answer
 * then arrives last, says "code required" about a session that no longer
 * needs one, and puts the prompt back up over a working connection.
 *
 * So the order answers arrive in is not trusted. Whoever started last has the
 * say, and anything older is dropped where it lands. The task list settles the
 * same argument the same way — see listSeq in the background.
 */
let connectSeq = 0;
let newestConnectAnswered = 0;
let testButtonsOwner = null;

/**
 * Cancel work and codes owned by the connection this view has just left. The
 * folder chosen for the pending links stays while NAS and account do.
 */
function invalidateConnectionView({ sameAccount = false } = {}) {
  if (!sameAccount) resetAddDestination();
  closeFolderBrowser();
  ++permissionAttempt;
  newestConnectAnswered = ++connectSeq;
  otpPendingFor = null;
  testButtonsOwner = null;
  btnOtpSubmit.disabled = false;
  btnTest.disabled = false;
  btnNasPermission.disabled = false;
  showOtpPrompt(false);
  stopAutoRefresh();
  forgetTasks();
  unzipPassEl.value = '';
  connectBlocked = false;
  keptConnect = null;
  keptConnectShown = false;
  nasAccessMissing = false;
  ++nasPermissionRead;
  nasPermissionEl.hidden = true;
  setStatus('idle', msg('notConnected'));
}

/** A toolbar popup and an extension tab share saved connection settings. */
async function syncStoredConnection() {
  const changed = await queueSettingsSave(async () => {
    const stored = await browser.storage.local.get(SETTINGS_DEFAULTS);
    if (CONNECTION_KEYS.every(key => stored[key] === settings[key])) return false;
    const previous = settings;
    settings = { ...settings, ...connectionSettings(stored) };
    const fields = { protocol: protocolEl, host: hostEl, port: portEl,
      username: usernameEl, password: passwordEl };
    for (const key of CONNECTION_KEYS) {
      // An unsaved edit is a draft, not an outdated copy of another view's save.
      if (fields[key].value === String(previous[key])) fields[key].value = String(settings[key]);
    }
    invalidateConnectionView({ sameAccount: connectionKey(previous) === connectionKey(settings) });
    syncProtocolWarning();
    return true;
  });
  if (!changed || !popupReady) return;
  if (!isConfigured()) promptForSetup();
  else await syncNasAccess();
  await syncConnectionProblem();
}

/**
 * Whether a sign-in started later has already had its say.
 *
 * The first look also records this attempt as the newest to have answered, so
 * from then on an equal number is its own and only a higher one belongs to
 * somebody else — which is what `recorded` asks for. It has to be asked again
 * after every await that follows, because each of those is a window in which a
 * newer test can go through: without the second look an older failure put its
 * bar back up over a connection that had just been made. The background
 * settles the same argument the same way — see laterTestAnswered.
 */
function outdatedConnect(seq, { recorded = false } = {}) {
  if (recorded ? seq < newestConnectAnswered : seq <= newestConnectAnswered) return true;
  newestConnectAnswered = seq;
  return false;
}

/**
 * Run a connection attempt, optionally carrying a freshly typed code.
 * Returns true once connected.
 */
async function attemptConnect(otpCode, { deliberate = false, binding = connectionTestBinding(),
  owner = null } = {}) {
  // Nothing signs in to a NAS while a code for that same NAS is being checked:
  // that spends the same code twice, and DSM refuses whichever arrives second.
  const connection = binding.connection;
  if (!sameTestConnection(binding)) return false;
  if (otpBusyFor(binding.connectionSnapshot) && otpPendingFor !== owner) return false;
  // A distinct owner also protects a newer check after switching back to this NAS.
  const claimed = owner ?? (otpCode ? { connection, snapshot: binding.connectionSnapshot } : null);
  if (claimed !== null) otpPendingFor = claimed;
  const seq = ++connectSeq;
  try {
    return await runConnect(otpCode, seq, deliberate, binding, claimed);
  } finally {
    // Only while it is still ours. A check for another NAS started meanwhile
    // holds the gate now, and opening that one would let a second code go out
    // against it — exactly what the gate is here to prevent.
    if (claimed !== null && otpPendingFor === claimed) otpPendingFor = null;
  }
}

/**
 * Show a sign-in that did not get through.
 *
 * One rendering for both ways it can reach us — the answer to an attempt this
 * popup is waiting on, and the one the background left behind for a popup that
 * had already closed. Two of them would drift apart.
 */
function showConnectFailure(result) {
  if (result.permissionMissing) return showNasAccessMissing();
  // However it reached us, the NAS is not to be talked to until this is dealt
  // with — otherwise the close watch rearms itself straight over the top.
  connectBlocked = true;
  if (result.otpRequired || result.otpWrong) {
    showOtpPrompt(true, result.otpWrong);
  } else {
    // A label in the header, which has room for one; the whole reason below it
    // and on the tooltip.
    const why = errText(result.error, 'connectionFailed');
    setStatus('error', msg('connectionFailed'), why);
    showMessage(why, true);
  }
  stopAutoRefresh();
  return false;
}

/** Storage events can arrive after a reply, so verify the shared sign-in count directly. */
async function readLatestConnectionVersion() {
  const { connectionVersion } = await browser.storage.session.get({ connectionVersion: 0 });
  latestConnectionVersion = Math.max(latestConnectionVersion ?? 0, connectionVersion);
  return latestConnectionVersion;
}

let latestConnectionTestRevision = 0;

/** Test refusals have an order too, even though they accept no new session. */
async function readLatestConnectionTestRevision() {
  const { connectionTestRevision } = await browser.storage.session.get({ connectionTestRevision: 0 });
  latestConnectionTestRevision = Math.max(latestConnectionTestRevision, connectionTestRevision);
  return latestConnectionTestRevision;
}

/** Another view may have answered this test already. Read that state, never resend its code. */
async function reconcileConnectionTest(seq, binding) {
  const ownsStatus = () => seq === connectSeq && seq === newestConnectAnswered
    && sameTestConnection(binding);
  while (ownsStatus()) {
    const version = await readLatestConnectionVersion();
    const revision = await readLatestConnectionTestRevision();
    if (!ownsStatus()) return false;
    const status = await browser.runtime.sendMessage({ action: ACTIONS.GET_STATUS });
    if (!ownsStatus()) return false;
    const { lastConnect } = await browser.storage.session.get({ lastConnect: null });
    if (!ownsStatus()) return false;
    if (version !== latestConnectionVersion) continue;
    if (!await syncNasAccess() || !ownsStatus()) return false;
    if (version !== await readLatestConnectionVersion()) continue;
    if (revision !== await readLatestConnectionTestRevision()) continue;
    if (!ownsStatus()) return false;
    if (lastConnect && !lastConnect.permissionMissing) return showConnectFailure(lastConnect);
    if (status.connected) {
      releaseConnectBar();
      showOtpPrompt(false);
      setStatus('connected', msg('connected'));
      refreshTasks();
      startAutoRefresh();
      return true;
    }
    setStatus('idle', msg('notConnected'));
    return false;
  }
  return false;
}

async function runConnect(otpCode, seq, deliberate = false, binding = connectionTestBinding(), owner = null) {
  // Waiting for permission or storage must not let an older test leave after
  // a newer one starts. A code check owns its gate even before its permission
  // read finishes and attemptConnect gives it a sequence number.
  const mayDispatch = () => seq === connectSeq && sameTestConnection(binding)
    && (!otpBusyFor(binding.connectionSnapshot) || otpPendingFor === owner);
  // Asked for deliberately, so the bar comes down: this is the one thing that
  // is meant to try the NAS again after a kept failure.
  connectBlocked = false;
  keptConnect = null;
  setStatus('checking', msg('connecting'));
  let revisionBeforeRequest = null;
  let dispatched = false;
  try {
    const allowed = await syncNasAccess({ reveal: deliberate });
    if (!mayDispatch()) return false;
    if (!allowed) {
      outdatedConnect(seq);
      return false;
    }
    revisionBeforeRequest = await readLatestConnectionTestRevision();
    if (!mayDispatch()) return false;
    dispatched = true;
    const result = await browser.runtime.sendMessage({ action: ACTIONS.TEST_CONNECTION, otpCode, ...binding });
    // Overtaken while it was away; whatever it has to say is out of date.
    if (outdatedConnect(seq)) return false;

    // Overtaken in the background rather than here: the connection changed, or
    // a newer test has already answered. Our own counter cannot see either.
    if (result.connectionChanged || result.outdated) return await reconcileConnectionTest(seq, binding);
    const resultRevision = result.testRevision ?? revisionBeforeRequest;
    if (await readLatestConnectionTestRevision() > resultRevision) {
      return await reconcileConnectionTest(seq, binding);
    }
    if (outdatedConnect(seq, { recorded: true })) return false;
    if (result.permissionMissing) {
      await syncNasAccess({ reveal: deliberate });
      return false;
    }
    if (nasAccessMissing) return showNasAccessMissing(deliberate);

    if (result.success) {
      // A refusal that arrived while this test was away is older news than a
      // test that has just gone through — and it used to stand. The bar was
      // lowered before the request, not after the answer, so an add's outcome
      // landing in between put it back up behind the word "Connected": Refresh
      // sent nothing, and the list never loaded. Down before the list is asked
      // for, since that is one of the things the bar holds back.
      releaseConnectBar();
      showOtpPrompt(false);
      const v = result.info?.authVersion ?? '?';
      setStatus('connected', msg('connectedWithVersion', String(v)));
      refreshTasks();
      startAutoRefresh();
      return true;
    }
    // A response may already have left the background when another view signs
    // in. Its earlier "outdated" flag cannot know about that later success.
    if (await readLatestConnectionVersion() > binding.connectionVersion) {
      return await reconcileConnectionTest(seq, binding);
    }
    if (outdatedConnect(seq, { recorded: true })) return false;
    // Asked for by hand, so the whole reason belongs on screen rather than the
    // one line the header has room for. Reading it is an await of its own, and
    // a newer test can go through inside it — so this attempt's verdict is only
    // pronounced afterwards, and only if it is still the current one.
    if (deliberate) await revealConnectionProblem(seq,
      () => latestConnectionVersion === binding.connectionVersion
        && latestConnectionTestRevision <= resultRevision);
    if (await readLatestConnectionVersion() > binding.connectionVersion) {
      return await reconcileConnectionTest(seq, binding);
    }
    if (await readLatestConnectionTestRevision() > resultRevision) {
      return await reconcileConnectionTest(seq, binding);
    }
    if (outdatedConnect(seq, { recorded: true })) return false;
    return showConnectFailure(result);
  } catch (err) {
    if (!dispatched && !mayDispatch()) return false;
    // A failure from an overtaken attempt is as out of date as its success
    // would have been, and would stop the refresh a newer one just started.
    if (outdatedConnect(seq)) return false;
    if (revisionBeforeRequest !== null
      && await readLatestConnectionTestRevision() > revisionBeforeRequest) {
      return await reconcileConnectionTest(seq, binding);
    }
    if (await readLatestConnectionVersion() > binding.connectionVersion) {
      return await reconcileConnectionTest(seq, binding);
    }
    if (outdatedConnect(seq, { recorded: true })) return false;
    if (deliberate) await revealConnectionProblem(seq,
      () => latestConnectionVersion === binding.connectionVersion
        && (revisionBeforeRequest === null || latestConnectionTestRevision <= revisionBeforeRequest));
    if (await readLatestConnectionVersion() > binding.connectionVersion) {
      return await reconcileConnectionTest(seq, binding);
    }
    if (revisionBeforeRequest !== null
      && await readLatestConnectionTestRevision() > revisionBeforeRequest) {
      return await reconcileConnectionTest(seq, binding);
    }
    if (outdatedConnect(seq, { recorded: true })) return false;
    const why = err.message || msg('extensionError');
    setStatus('error', msg('connectionFailed'), why);
    showMessage(why, true);
    stopAutoRefresh();
    return false;
  }
}

async function testConnection({ requestPermission = false } = {}) {
  if (!isConfigured()) { promptForSetup(); return; }
  if (otpBusyFor()) return;
  const binding = connectionTestBinding();
  const permissionRequest = requestPermission ? requestNasAccess() : checkNasAccess();
  const attempt = permissionAttempt;
  const buttonsOwner = {};
  testButtonsOwner = buttonsOwner;
  btnTest.disabled = true;
  btnNasPermission.disabled = true;
  try {
    const granted = await permissionRequest;
    if (attempt !== permissionAttempt || !sameTestConnection(binding)) return;
    if (!granted) {
      await syncNasAccess({ reveal: true });
      return;
    }
    await attemptConnect(undefined, { deliberate: true, binding });
  } finally {
    if (testButtonsOwner === buttonsOwner) {
      testButtonsOwner = null;
      btnTest.disabled = false;
      btnNasPermission.disabled = false;
    }
  }
}

/** Leave Firefox's permission prompt visible after the explicit access click. */
async function allowNasAccess() {
  // The context-menu fallback is a normal extension tab. Keep its existing
  // test flow: it does not cover the browser's permission prompt.
  if (!browser.extension.getViews({ type: 'popup' }).includes(window)) {
    return testConnection({ requestPermission: true });
  }
  if (!isConfigured()) { promptForSetup(); return; }
  if (otpBusyFor() || btnNasPermission.disabled) return;
  btnNasPermission.disabled = true;
  // Firefox requires the request in this click handler, before any await.
  // Do not await its answer: the popup is precisely what hides that answer's
  // buttons. Firefox owns the grant; the next popup reads it afresh and tests
  // the connection. No continuation in this disappearing view is needed.
  const permissionRequest = requestNasAccess();
  // A second call across the permission API lets Firefox dispatch the
  // request before this view is destroyed, without waiting for a decision.
  const dispatched = browser.permissions.contains(hostPermissionForUrl(currentOrigin()))
    .then(() => null);
  const decision = await Promise.race([permissionRequest, dispatched]).catch(() => false);
  if (decision === false) {
    // If Firefox has already refused, keep the explanation and button
    // available. An access grant from another view still takes precedence.
    btnNasPermission.disabled = false;
    await syncNasAccess({ reveal: true }).catch(() => showNasAccessMissing(true));
    return;
  }
  window.close();
}

async function submitOtp() {
  const code = otpCodeEl.value.trim();
  if (!code) { otpCodeEl.focus(); return; }
  if (otpBusyFor()) return;
  const binding = otpPromptBinding ?? connectionTestBinding();
  if (!sameTestConnection(binding)) { showOtpPrompt(false); return; }
  const owner = { connection: binding.connection, snapshot: binding.connectionSnapshot };
  otpPendingFor = owner;
  const permissionRequest = checkNasAccess();
  const attempt = permissionAttempt;
  btnOtpSubmit.disabled = true;
  try {
    const granted = await permissionRequest;
    if (attempt !== permissionAttempt || !sameTestConnection(binding) || otpPendingFor !== owner) return;
    if (!granted) {
      await syncNasAccess({ reveal: true });
      return;
    }
    await attemptConnect(code, { deliberate: true, binding, owner });
  } finally {
    if (otpPendingFor === owner) otpPendingFor = null;
    if (!otpPendingFor) btnOtpSubmit.disabled = false;
  }
}

btnOtpSubmit.addEventListener('click', submitOtp);
otpCodeEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); submitOtp(); }
});

// ---------------------------------------------------------------------------
// Task list
// ---------------------------------------------------------------------------

/**
 * Human-readable badge text. The API reports raw values like "error"; show
 * the localized wording for the ones we have, and fall back to the raw status
 * for the rarer ones (seeding, extracting, …) rather than flattening them.
 */
const STATUS_LABEL_KEY = {
  downloading:         'statusDownloading',
  waiting:             'statusWaiting',
  error:               'statusFailed',
  paused:              'statusPaused',
  stopped:             'statusPaused',
  finished:            'statusFinished',
  extracting:          'statusExtracting',
  seeding:             'statusSeeding',
  finishing:           'statusFinishing',
  hash_checking:       'statusChecking',
  filehosting_waiting: 'statusHostWaiting',
};

/**
 * Readable reason for a failed task. Each token has its own detail_* message.
 * Unknown ones fall through to the raw value rather than being swallowed.
 */
function failureReason(task) {
  const detail = failureDetail(task);
  if (!detail) return null;
  return browser.i18n.getMessage(`detail_${detail}`) || detail;
}

/** Called "Failed", a missed extraction read as if the file had never arrived. */
function badgeLabel(task) {
  if (onlyExtractionFailed(task)) return msg('statusExtractFailed');
  const key = STATUS_LABEL_KEY[task.status?.toLowerCase()];
  return key ? msg(key) : (task.status ?? '—');
}

function badgeClass(status) {
  const map = {
    downloading: 'badge-downloading',
    seeding:     'badge-finished',
    finished:    'badge-finished',
    paused:      'badge-paused',
    stopped:     'badge-paused',
    error:       'badge-error',
    waiting:     'badge-waiting',
  };
  return map[status?.toLowerCase()] ?? 'badge-waiting';
}

function formatSpeed(bps) {
  bps = nonNegativeNumber(bps);
  const inUnits = value => value.toLocaleString(textLanguage(),
    { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false });
  if (bps >= 1024 * 1024) return `${inUnits(bps / (1024 * 1024))} MB/s`;
  if (bps >= 1024)        return `${inUnits(bps / 1024)} KB/s`;
  if (bps > 0)            return `${bps} B/s`;
  return null;
}

function calcProgress(task) {
  const s = task.status?.toLowerCase();
  // Finished/seeding tasks are always 100 %
  if (s === 'finished' || s === 'seeding') return 100;

  // While extracting, the download is done and the archive is being unpacked,
  // so show that progress instead of a bar that is already full.
  if (s === 'extracting') {
    const unzip = task.status_extra?.unzip_progress;
    if (typeof unzip === 'number') return Math.min(100, Math.max(0, unzip));
  }

  const total      = nonNegativeNumber(task.size);
  const downloaded = nonNegativeNumber(task.additional?.transfer?.size_downloaded);
  if (total === 0) return 0;
  // Down, not to the nearest: a large file stood at "100%" long before it was.
  return Math.min(100, Math.floor((downloaded / total) * 100));
}

/** The tasks as the NAS reported them, and as the cards show them. */
let listedTasks = [];
let cachedTasks = [];
/**
 * Which connection the tasks on screen came from, as the background named it.
 * Sent back with every action on them, so an id cannot land on another NAS.
 */
let tasksConnection = null;
/** Bumped whenever the list is dropped; a refresh begun before that is ignored. */
let tasksGeneration = 0;
let refreshTimer = null;
/**
 * The interval the running timer was built with. Kept so the timer is only torn
 * down and rebuilt when that figure actually changes — the close watch below
 * swaps it twice per add, and rebuilding on every sync would reset the countdown
 * each time a tab was switched.
 */
let refreshTimerMs = 0;

const taskCardTpl = document.getElementById('taskCardTpl');

/** Replace taskList contents with a single text message. */
function showMessage(text, isError = false) {
  const p = document.createElement('p');
  p.className = `hint center ${isError ? 'error' : ''}`.trim();
  p.textContent = text;
  taskListEl.replaceChildren(p);
}

/**
 * Whether the list should be refreshing at all.
 *
 * Kept apart from the timer itself because the two answer different questions.
 * This one says there is something worth watching; the timer only runs while
 * the Tasks tab is also on screen, since asking the NAS about a list nobody is
 * looking at is pure noise. Without remembering the intent, switching tabs and
 * back would leave the list frozen until something else happened to restart it.
 */
let refreshWanted = false;

/**
 * Set while DSM waits for a two-factor code. Nothing refreshes on its own until
 * one is typed: each refresh signs in without it and is only asked again. That
 * includes the close watch after an add, which outranks refreshWanted — turning
 * that off left the three-second timer to start again on returning to Tasks.
 */
let codePending = false;

/**
 * The half minute after an add, watched closely.
 *
 * A freshly queued download is the one moment where the list changes fast and
 * is worth looking at: a small file can start, run and finish well inside the
 * ten seconds the normal interval waits, so the only thing ever seen of it
 * would be "Finished". For half a minute after an add the list therefore
 * refreshes every three seconds, and then falls back to whatever the setting
 * says — which is the right figure for the long downloads that are left.
 *
 * It runs even with "Manual only" chosen. That setting is about the extension
 * polling on its own; this follows a button the user pressed a moment ago, is
 * capped at ten requests, and stops by itself.
 */
const BURST_WINDOW_MS   = 30000;
const BURST_INTERVAL_MS = 3000;

/** When the close watch runs out. In the past means there is none. */
let burstUntil = 0;
let burstEndTimer = null;

const isBursting = () => Date.now() < burstUntil;

/**
 * Watch closely for the rest of the window that opened at `since`.
 *
 * Dated from when the add finished rather than from now, so a popup reopened
 * twenty seconds later gets the ten that are left instead of a fresh thirty —
 * and one reopened an hour later gets none at all.
 */
function startBurstRefresh(since = Date.now()) {
  const until = since + BURST_WINDOW_MS;
  if (until <= Date.now()) return;
  burstUntil = Math.max(burstUntil, until);

  // Nothing else would notice the window closing: the timer has to be rebuilt
  // at the slower interval, and only a wake-up at that moment can do it.
  clearTimeout(burstEndTimer);
  burstEndTimer = setTimeout(() => {
    burstEndTimer = null;
    syncRefreshTimer();
  }, burstUntil - Date.now());

  syncRefreshTimer();
}

/** Run the timer exactly when it is of any use, and at the right speed. */
function syncRefreshTimer() {
  // Off the Tasks tab there is nothing on screen to refresh, whatever else
  // is true — including during the close watch. The same while a code is due.
  const wantedMs =
    activeTab !== 'tasks' || codePending              ? 0 :
    // A kept sign-in failure bars the NAS until it is dealt with: every tick
    // here would be another login against a password already refused.
    connectBlocked || nasAccessMissing                ? 0 :
    isBursting()                                      ? BURST_INTERVAL_MS :
    refreshWanted && settings.refreshInterval > 0     ? settings.refreshInterval * 1000 :
    0;                                                // 0 means "Manual only"

  if (refreshTimer !== null && refreshTimerMs === wantedMs) return;

  if (refreshTimer !== null) {
    clearInterval(refreshTimer);
    refreshTimer = null;
    refreshTimerMs = 0;
  }
  if (wantedMs > 0) {
    refreshTimer = setInterval(refreshTasks, wantedMs);
    refreshTimerMs = wantedMs;
  }
}

function startAutoRefresh() {
  refreshWanted = true;
  refreshFailures = 0; // a deliberate restart deserves a fresh set of attempts
  syncRefreshTimer();
}

function stopAutoRefresh() {
  refreshWanted = false;
  syncRefreshTimer();
}

// No unload handler for the timer: closing the popup destroys the document and
// every interval with it. The listener that used to sit here could not run late
// enough to matter, and `unload` is deprecated besides.

// ---------------------------------------------------------------------------
// Filter / sort / paginate
// ---------------------------------------------------------------------------

let activeFilter = 'all';
let currentPage  = 1;

function setActiveFilter(filter, persist = true) {
  activeFilter = filter;
  for (const btn of filtersEl.querySelectorAll('.fbtn')) {
    const on = btn.dataset.filter === filter;
    btn.classList.toggle('on', on);
    // Colour was the only thing saying which one is active, which says nothing
    // at all to a screen reader.
    btn.setAttribute('aria-pressed', String(on));
  }
  currentPage = 1;
  if (persist) saveFilterState();
}

function updateFilterCounts(tasks) {
  const counts = { all: tasks.length, active: 0, waiting: 0, failed: 0, paused: 0, finished: 0 };
  for (const task of tasks) counts[bucketOf(task)]++;
  for (const [bucket, n] of Object.entries(counts)) {
    const el = filtersEl.querySelector(`[data-count="${bucket}"]`);
    if (el) el.textContent = String(n);
  }
}

function sortTasks(tasks) {
  const dir = settings.sortDir === 'asc' ? 1 : -1;

  if (settings.sortBy === 'status') {
    // Rank by the user's status order; ties keep the NAS's own ordering.
    const rank = new Map(settings.statusOrder.map((b, i) => [b, i]));
    return [...tasks].sort(
      (a, b) => (rank.get(bucketOf(a)) ?? 99) - (rank.get(bucketOf(b)) ?? 99)
    );
  }

  const keyOf = {
    added:    t => nonNegativeNumber(t.additional?.detail?.create_time),
    name:     t => (t.title ?? '').toLowerCase(),
    progress: t => calcProgress(t),
    size:     t => nonNegativeNumber(t.size),
  }[settings.sortBy];

  if (!keyOf) return tasks;

  return [...tasks].sort((a, b) => {
    const ka = keyOf(a), kb = keyOf(b);
    if (typeof ka === 'string') return ka.localeCompare(kb) * dir;
    return (ka - kb) * dir;
  });
}

/** Draw the page buttons, collapsing long runs of pages with an ellipsis. */
/**
 * What a control means, rather than which node it happens to be: the task and
 * the action, or the page it turns to. Anything else has no identity to keep.
 *
 * The arrows are asked first, because they carry a page number as well — the
 * one they would turn to. Read by that number alone, "next" on page 1 and the
 * button labelled "2" were the same control, so a refresh moved the keyboard
 * from the arrow onto the number. Pressing Enter again then re-selected page 2
 * instead of going on to page 3: the paging had quietly stopped moving.
 */
function focusKey(el) {
  const { field, taskId, page, nav } = el?.dataset ?? {};
  if (field && taskId) return `${field}:${taskId}`;
  if (nav) return `nav:${nav}`;
  if (page) return `page:${page}`;
  return null;
}

/**
 * Rebuild `root` without dropping the keyboard.
 *
 * Both lists are replaced wholesale on every refresh, the automatic one
 * included, and a browser moves focus to the document when the element holding
 * it is removed. Someone tabbing to "Pause" on a task therefore lost the
 * keyboard every few seconds, with nothing on screen to say where it had gone —
 * and the same on every page button.
 *
 * Only what was already focused inside this root is restored, and only onto the
 * control that means the same thing. Where that control is gone — the task
 * finished, the page gave way — the focus goes with it, and that loss is honest.
 */
function keepingFocus(root, render) {
  const key = root.contains(document.activeElement) ? focusKey(document.activeElement) : null;
  render();
  if (!key) return;
  for (const candidate of root.querySelectorAll('button')) {
    if (candidate.disabled || candidate.hidden) continue;
    // preventScroll, because this is not the user asking to go anywhere: focus()
    // scrolls its element into view by default, so someone who had focused a
    // button and then scrolled down the list was dragged back up to it at the
    // next refresh — every few seconds.
    if (focusKey(candidate) === key) { candidate.focus({ preventScroll: true }); return; }
  }
}

function renderPager(totalPages, total, from, to) {
  if (totalPages <= 1) {
    pagerEl.hidden = true;
    pagerEl.replaceChildren();
    return;
  }
  pagerEl.hidden = false;

  const frag = document.createDocumentFragment();

  // `nav` says which arrow this is, and stays the same wherever it points. The
  // page number changes under it as the pages turn, and is what the click
  // handler reads — it is not an identity the keyboard can be given back to.
  const arrow = (nav, label, title, page, disabled) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pbtn';
    b.textContent = label;
    b.title = title;
    b.disabled = disabled;
    b.dataset.nav = nav;
    if (!disabled) b.dataset.page = String(page);
    return b;
  };

  frag.appendChild(arrow('prev', '‹', msg('prevPage'), currentPage - 1, currentPage === 1));

  // First page, last page, and a window around the current one.
  const pages = new Set([1, totalPages, currentPage, currentPage - 1, currentPage + 1]);
  const shown = [...pages].filter(p => p >= 1 && p <= totalPages).sort((a, b) => a - b);

  let previous = 0;
  for (const p of shown) {
    if (p - previous > 1) {
      const gap = document.createElement('span');
      gap.className = 'pager-gap';
      gap.textContent = '…';
      frag.appendChild(gap);
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `pbtn${p === currentPage ? ' on' : ''}`;
    b.textContent = String(p);
    b.dataset.page = String(p);
    if (p === currentPage) b.setAttribute('aria-current', 'page');
    frag.appendChild(b);
    previous = p;
  }

  frag.appendChild(arrow('next', '›', msg('nextPage'), currentPage + 1, currentPage === totalPages));

  const info = document.createElement('span');
  info.className = 'pager-info';
  info.textContent = msg('pagerInfo', String(from), String(to), String(total));
  frag.appendChild(info);

  keepingFocus(pagerEl, () => pagerEl.replaceChildren(frag));
}

pagerEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.pbtn');
  if (!btn || btn.disabled || !btn.dataset.page) return;
  currentPage = parseInt(btn.dataset.page, 10);
  renderTasks();
  taskListEl.scrollTop = 0;
});

filtersEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.fbtn');
  if (!btn) return;
  setActiveFilter(btn.dataset.filter);
  renderTasks();
  taskListEl.scrollTop = 0;
});

/**
 * The list as the cards show it, filtered and sorted, kept until the tasks, the
 * filter or the sort order change. Turning a page used to count, filter and sort
 * the whole unchanged list again for the ten cards it then showed.
 */
let preparedTasks = { source: null, key: '', sorted: [] };
const pendingTaskActions = new Set();
const taskActionKey = (connection, id) => JSON.stringify([connection, id]);

/**
 * Archives the background is having unpacked — see extractArchive there. DSM's
 * task list knows nothing about it and goes on calling these tasks failed.
 */
let extractions = {};
/** Those done with. The background's lists say so themselves; this is for the one on screen. */
let extractedTasks = null;
const beingExtracted = (id) => extractions[id]?.connection === tasksConnection;

function withExtractions(tasks) {
  return showExtracted(tasks, extractedTasks, tasksConnection).map(task => (beingExtracted(task.id)
    ? { ...task, status: 'extracting', status_extra: { unzip_progress: extractions[task.id].progress } }
    : task));
}

function applyExtractions(value) {
  const ended = Object.keys(extractions).some(id => beingExtracted(id) && !(id in (value ?? {})));
  extractions = value ?? {};
  if (listedTasks.length === 0) return;
  renderTasks(listedTasks);
  // Unpacked, the task is finished; otherwise it is back to what it was.
  if (ended) refreshTasks({ queue: true });
}

const taskLocked = (id) => beingExtracted(id)
  || pendingTaskActions.has(taskActionKey(tasksConnection, id));

function syncPendingTaskControls() {
  for (const button of taskListEl.querySelectorAll('[data-action][data-task-id]')) {
    button.disabled = taskLocked(button.dataset.taskId);
  }
}

function prepareTasks() {
  const key = JSON.stringify([activeFilter, settings.sortBy, settings.sortDir, settings.statusOrder]);
  if (preparedTasks.source !== cachedTasks || preparedTasks.key !== key) {
    const filtered = activeFilter === 'all'
      ? cachedTasks
      : cachedTasks.filter(t => bucketOf(t) === activeFilter);
    preparedTasks = { source: cachedTasks, key, sorted: sortTasks(filtered) };
  }
  return preparedTasks.sorted;
}

function renderTasks(tasks) {
  if (tasks) {
    listedTasks = tasks;
    cachedTasks = withExtractions(tasks);
    // The counts depend on the tasks alone, not on filter, sort or page.
    updateFilterCounts(cachedTasks);
  }

  const sorted = prepareTasks();

  if (sorted.length === 0) {
    showMessage(msg('noTasks'));
    renderPager(0, 0, 0, 0);
    return;
  }

  const perPage    = settings.tasksPerPage;
  const totalPages = Math.max(1, Math.ceil(sorted.length / perPage));
  // A filter change or finished downloads can shrink the list under our feet.
  currentPage = Math.min(currentPage, totalPages);

  const start   = (currentPage - 1) * perPage;
  const visible = sorted.slice(start, start + perPage);

  renderPager(totalPages, sorted.length, start + 1, start + visible.length);

  const fragment = document.createDocumentFragment();

  for (const task of visible) {
    const card = taskCardTpl.content.firstElementChild.cloneNode(true);
    const pending = taskLocked(task.id);
    card.setAttribute('aria-busy', String(pending));

    const name = task.title || task.id || '—';
    const nameEl = card.querySelector('[data-field="name"]');
    nameEl.textContent = name;
    // Failed tasks put the reason in the tooltip, where there is room for it.
    const reason = failureReason(task);
    nameEl.title = reason ? `${name}\n${reason}` : name;

    const badge = badgeClass(task.status);
    const badgeEl = card.querySelector('[data-field="badge"]');
    badgeEl.className = `badge ${badge}`;
    badgeEl.textContent = badgeLabel(task);

    const pct    = calcProgress(task);
    const isDone = badge === 'badge-finished';
    const barEl  = card.querySelector('[data-field="bar"]');
    barEl.className = isDone ? 'bar-fill done' : 'bar-fill';
    barEl.style.width = `${pct}%`;

    card.querySelector('[data-field="pct"]').textContent = `${pct}%`;

    const s = task.status?.toLowerCase();
    const bucket    = bucketOf(task);
    // The same lists the background's "Pause all" and "Resume all" work from —
    // see actions.js. Kept separately here, a task waiting on a file host was
    // swept up by the bulk action but never offered a button of its own.
    const canPause  = canPauseTask(s) && !beingExtracted(task.id);
    const canResume = canResumeTask(s);

    if (canPause) {
      const btn = card.querySelector('[data-field="pauseBtn"]');
      btn.hidden = false;
      btn.dataset.taskId = task.id;
      btn.disabled = pending;
    }
    if (canResume) {
      const btn = card.querySelector('[data-field="resumeBtn"]');
      btn.hidden = false;
      btn.dataset.taskId = task.id;
      btn.disabled = pending;
    }
    if (bucket === 'failed') {
      const btn = card.querySelector('[data-field="retryBtn"]');
      // Retrying re-queues the original URI, so it has to travel with the button.
      const uri = task.additional?.detail?.uri;
      const extractAgain = canExtractAgain(task);
      if (uri || extractAgain) {
        btn.hidden = false;
        btn.dataset.taskId = task.id;
        btn.disabled = pending;
      }
      if (extractAgain) {
        // The archive is on the NAS already. Downloaded again it would only lie
        // there twice.
        btn.dataset.action = ACTIONS.EXTRACT_ARCHIVE;
        btn.title = msg('extractAgain');
      } else if (uri) {
        btn.dataset.uri = uri;
        // And its folder, so the new task lands where the old one was.
        btn.dataset.destination = task.additional?.detail?.destination ?? '';
      }
    }
    // Every task can be removed on its own, whatever it is doing. "Clear"
    // only sweeps up finished ones, and the bulk delete takes everything —
    // this is the way to get rid of exactly one.
    const removeBtn = card.querySelector('[data-field="removeBtn"]');
    removeBtn.hidden = false;
    removeBtn.dataset.taskId = task.id;
    removeBtn.disabled = pending;

    // Transfer rates sit next to the name; a failure reason gets its own line.
    const dl = formatSpeed(task.additional?.transfer?.speed_download ?? 0);
    const ul = formatSpeed(task.additional?.transfer?.speed_upload   ?? 0);
    if (dl || ul) {
      const speedEl = card.querySelector('[data-field="speed"]');
      speedEl.hidden = false;
      if (dl) {
        const span = document.createElement('span');
        span.textContent = `↓ ${dl}`;
        speedEl.appendChild(span);
      }
      if (ul) {
        const span = document.createElement('span');
        span.textContent = `↑ ${ul}`;
        speedEl.appendChild(span);
      }
    }

    if (reason) {
      const failEl = card.querySelector('[data-field="failure"]');
      failEl.hidden = false;
      failEl.textContent = reason;
    }

    fragment.appendChild(card);
  }

  keepingFocus(taskListEl, () => taskListEl.replaceChildren(fragment));
}

/**
 * True while a refresh is on its way. A request to a sleeping NAS is retried
 * in the background and can take the better part of a minute, which is longer
 * than the refresh interval — without this the timer would pile request on
 * request while nothing is answering.
 */
let refreshInFlight = false;
/**
 * One more list to fetch as soon as the one running comes back.
 *
 * A list already on its way was asked before the action that has just taken
 * effect, so its answer cannot show the result — and dropping the refresh that
 * followed the action left a resumed task sitting there as "paused" until
 * something else asked. Worse, that stale answer saw nothing running and
 * switched the timer off, so nothing else did.
 */
let refreshAgain = false;

/**
 * Consecutive failures before the popup stops asking, mirroring the background
 * poll's own limit. Without one, a NAS that has gone away is contacted every
 * few seconds for as long as the popup stays open, each attempt dragging its
 * full retry chain behind it. The Refresh button starts it again.
 */
const REFRESH_MAX_FAILURES = 5;
let refreshFailures = 0;

/**
 * Take the task list off screen because the connection it came from is being
 * replaced. Its ids mean nothing on another NAS — or name a different task
 * there — so nothing on it may stay clickable, and a refresh already on its way
 * for the old connection must not bring it back.
 */
function forgetTasks() {
  tasksGeneration++;
  tasksConnection = null;
  // So does the archive someone is typing a password for.
  closeArchiveDialog();
  lastArchivePassword = '';
  // An already visible failure still belongs to the list being left behind.
  // Keep its reason, including uncertainty, but identify its original NAS.
  renderTaskActionProblem();
  // A "Delete all" still waiting for its Yes was asked about the old list.
  deleteAllBar.hidden = true;
  deleteAllConnection = null;
  // The refresh that was running is disowned; let the next one through. Any
  // list held back behind it was about the old NAS and goes with it.
  refreshInFlight = false;
  refreshAgain = false;
  btnRefresh.disabled = false;
  currentPage = 1;
  totalSpeedEl.hidden = true;
  renderTasks([]);
}

/** An older list must not demand a code for a session another view has replaced. */
async function adoptNewerTaskSession(version, binding, isCurrent) {
  const current = await browser.storage.session.get({ connectionVersion: 0,
    sid: null, sessionConnection: null, lastConnect: null });
  latestConnectionVersion = Math.max(latestConnectionVersion ?? 0, current.connectionVersion);
  if (!isCurrent()) return true;
  if (current.connectionVersion <= version) return false;
  if (current.sessionConnection && CONNECTION_KEYS.some(key =>
    current.sessionConnection[key] !== binding.connectionSnapshot[key])) return false;
  if (current.lastConnect && !current.lastConnect.permissionMissing) {
    showConnectFailure(current.lastConnect);
    return true;
  }
  // A list can sign in successfully itself, then lose that session and get a
  // real OTP refusal. Its higher version alone must not hide that refusal.
  if (!current.sid) return false;
  releaseConnectBar();
  showOtpPrompt(false);
  setStatus('connected', msg('connected'));
  refreshAgain = true;
  startAutoRefresh();
  return true;
}

async function refreshTasks({ queue = false } = {}) {
  // Barred by a kept sign-in failure. The timer is already off for it, but a
  // stored add result asks for one list straight away, and that one request
  // signs in just as readily as a timer tick would.
  if (connectBlocked || nasAccessMissing) return;
  // `queue` marks a refresh that has something new to show — one that follows
  // an action. Those cannot simply be dropped; see refreshAgain.
  if (refreshInFlight) {
    if (queue) refreshAgain = true;
    return;
  }
  refreshInFlight = true;
  btnRefresh.disabled = true;
  const generation = tasksGeneration;
  // A sign-in that begins while this list is away knows better than it does.
  // Without this, a list answering after a test had asked for a two-factor code
  // put the header back to green over a code field that was still waiting, and
  // an older failure could bury a sign-in that had succeeded in the meantime.
  //
  // One already running counts too, and the counter alone cannot see it: both
  // carry the same number, so a sign-in started just before this list shared
  // its claim on the header. It answers later either way. A sign-in is in
  // flight exactly while the newest one started has yet to have its say.
  const signIns = connectSeq;
  const signInRunning = connectSeq > newestConnectAnswered;
  const binding = connectionTestBinding();
  try {
    // Read before dispatch: a delayed version event must not make a current
    // refusal look older than the session this request actually used.
    const version = await readLatestConnectionVersion();
    if (generation !== tasksGeneration || nasAccessMissing || connectBlocked) return;
    const result = await browser.runtime.sendMessage({ action: ACTIONS.LIST_TASKS });
    // Asked before the connection changed, so the answer is about the old one.
    if (generation !== tasksGeneration || nasAccessMissing) return;
    const ownsStatus = connectSeq === signIns && !signInRunning;
    if (ownsStatus && (result.connectBlocked || result.otpRequired || result.otpWrong)) {
      const isCurrent = () => generation === tasksGeneration && !nasAccessMissing
        && connectSeq === signIns && sameTestConnection(binding);
      if (await adoptNewerTaskSession(version, binding, isCurrent)) return;
    }
    if (result.success) {
      refreshFailures = 0;
      // The header outlived what it described: after a failed refresh it went
      // on saying "not reachable" while downloads were visibly running again.
      // Left alone once it already reads connected, so a sign-in that reported
      // the auth version keeps it.
      if (ownsStatus && statusState !== 'connected') setStatus('connected', msg('connected'));
      tasksConnection = result.connection ?? null;
      const tasks = result.data?.tasks ?? [];
      renderTasks(tasks);
      updateTotalSpeed(tasks);

      // Something is still moving, so keep asking; nothing is, so stop — the
      // Refresh button and a new link both bring the timer back.
      //
      // This used to only ever stop. An add arms the timer and then asks for
      // the list, and a NAS that had not registered the new task yet answered
      // "nothing running" — switching off the very watch the add had just
      // started. Saying both halves out loud fixes that by itself.
      if (tasks.some(isWorkingTask)) startAutoRefresh();
      else stopAutoRefresh();
    } else if (result.permissionMissing) {
      if (ownsStatus) await syncNasAccess();
    } else if (result.connectBlocked) {
      if (ownsStatus) showConnectFailure(result);
    } else if (result.otpRequired || result.otpWrong) {
      // A sign-in the background started on its own wants a code. Asked for the
      // way a connection test asks, and nothing more is asked of the NAS until
      // it is typed. This used to count as an ordinary failure: the code field
      // stayed hidden and the header could go on saying "Connected". A prompt
      // already on screen stays put, rather than pulling anyone back to
      // Settings every time they look at the list.
      if (!ownsStatus) return;
      stopAutoRefresh();
      if (otpField.hidden) showOtpPrompt(true, result.otpWrong);
      else {
        setStatus('error', msg(result.otpWrong ? 'otpWrong' : 'otpRequired'));
        otpMessageEl.hidden = !result.otpWrong;
        otpMessageEl.textContent = result.otpWrong ? msg('otpWrong') : '';
      }
    } else {
      refreshFailed(errText(result.error, 'connectionFailed'), ownsStatus);
    }
  } catch {
    if (generation === tasksGeneration) {
      refreshFailed(msg('backgroundUnreachable'), connectSeq === signIns && !signInRunning);
    }
  } finally {
    // A disowned refresh leaves these alone: forgetTasks already released them,
    // and a newer refresh may be holding them by now.
    if (generation === tasksGeneration) {
      refreshInFlight = false;
      btnRefresh.disabled = false;
      if (refreshAgain) {
        refreshAgain = false;
        await refreshTasks();
      }
    }
  }
}

function refreshFailed(why, ownsStatus = true) {
  showMessage(why, true);
  // And in the header, which otherwise kept saying "Connected" while every
  // refresh behind it was failing — unless a newer sign-in has begun since this
  // list was asked for, in which case its answer is the one worth showing. A
  // label there, because the row is shared with the extension's name.
  if (ownsStatus) setStatus('error', msg('connectionFailed'), why);
  // Whatever the header last said is now a stale figure from a NAS we could
  // not reach. Better nothing than "↓ 87 MB/s" beside an error.
  totalSpeedEl.hidden = true;
  if (++refreshFailures >= REFRESH_MAX_FAILURES) {
    refreshFailures = 0;
    stopAutoRefresh();
  }
}

// ---------------------------------------------------------------------------
// Bulk add
// ---------------------------------------------------------------------------

// Folder choices belong to a pending list and its NAS, independently of the
// saved default. Each browse has an owner so a late reply cannot replace a
// newer folder, or expose the previous NAS's folders after switching accounts.
let addDestinationRevision = 0;
let addDestinationWrite = Promise.resolve({ revision: 0 });
let storedAddDestinationRevision = 0;
let pendingAddDestinationWrites = 0;
let addDestinationChoice = { mode: 'default', path: '' };
let folderBrowser = null;
let folderRequest = 0;
let folderManualRevision = 0;
const folderRequestPrefix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * This view's line to the background, or null once Firefox has cut it.
 *
 * It ends whenever the idle background is suspended, long before the popup
 * closes. Not picked up again on the spot, which would keep waking the
 * background for nothing, but by whatever needs it next: closing the popup
 * cancels a folder listing through it, and opening it wakes the background.
 */
let backgroundPort = null;

function connectToBackground() {
  if (backgroundPort) return;
  const port = browser.runtime.connect({ name: `popup:${folderRequestPrefix}` });
  backgroundPort = port;
  port.onDisconnect.addListener(() => { if (backgroundPort === port) backgroundPort = null; });
}

function cancelFolderRequest() {
  if (!folderBrowser?.requestId) return;
  const { requestId, connection } = folderBrowser;
  folderBrowser.requestId = null;
  browser.runtime.sendMessage({ action: ACTIONS.CANCEL_FOLDER_REQUEST, requestId, connection }).catch(() => {});
}

function syncAddDestination() {
  const path = addDestinationChoice.mode === 'custom' ? addDestinationChoice.path
    : addDestinationChoice.mode === 'nas' ? '' : settings.defaultDestination;
  addDestinationEl.textContent = path || msg('destinationNasDefault');
  addDestinationEl.title = addDestinationEl.textContent;
  $('addDestinationHint').textContent = addDestinationChoice.mode === 'default'
    ? msg('destinationSavedDefaultCaption')
    : msg('destinationForThisAdd');
  $('addDestinationHint').title = $('addDestinationHint').textContent;
}

function resetAddDestination() {
  ++addDestinationRevision;
  addDestinationChoice = { mode: 'default', path: '' };
  syncAddDestination();
}

async function addDestinationDraftRequest(request) {
  const result = await browser.runtime.sendMessage({ action: ACTIONS.ADD_DESTINATION_DRAFT, ...request });
  if (!result?.ok) throw new Error(errText(result?.error, 'extensionError'));
  return result;
}

function saveAddDestination(draft = {
  ...addDestinationChoice, connection: connectionKey(settings),
}) {
  ++addDestinationRevision;
  ++pendingAddDestinationWrites;
  const write = addDestinationDraftRequest({ operation: 'write', draft }).then(result => {
    storedAddDestinationRevision = Math.max(storedAddDestinationRevision, result.revision);
    return result;
  }).finally(() => { --pendingAddDestinationWrites; });
  addDestinationWrite = write;
  write.catch(error => setBulkStatus(error.message, true));
  return write;
}

function clearAddDestinationDraft() {
  return addDestinationWrite.then(({ revision }) =>
    addDestinationDraftRequest({ operation: 'clear', revision }));
}

function closeFolderBrowser() {
  cancelFolderRequest();
  ++folderRequest;
  folderBrowser = null;
  if (folderDialog.open) folderDialog.close();
}

async function openFolderBrowser(target) {
  if (target === 'add' && btnBrowseAddDestination.disabled) return;
  // A connection save already in progress decides which NAS is shown.
  await settingsSaves;
  if (!isConfigured()) {
    promptForSetup();
    showMessage(msg('setupRequired'), true);
    return;
  }
  if (target === 'add' && btnBrowseAddDestination.disabled) return;
  closeFolderBrowser();
  const owner = folderBrowser = { target, connection: connectionKey(settings), path: '' };
  $('btnFolderDefault').hidden = target !== 'add';
  const savedPath = target === 'default' ? destEl.value
    : addDestinationChoice.mode === 'custom' ? addDestinationChoice.path
    : addDestinationChoice.mode === 'nas' ? '' : settings.defaultDestination;
  const relative = savedPath.replace(/^\/+|\/+$/g, '');
  const initialPath = normalizeDestinationPath(relative) ? `/${relative}` : '';
  folderManualPathEl.value = relative;
  folderDialog.showModal();
  const loaded = await loadFolders(initialPath);
  // Only when File Station refused this folder. A refused password or a NAS
  // that is not answering would meet the second listing just the same, and
  // each click then cost two of the sign-ins DSM counts before it blocks.
  if (loaded === 'refused' && folderBrowser === owner && owner.path === initialPath) {
    const manualPath = folderManualPathEl.value;
    const manualRevision = folderManualRevision;
    const rootLoaded = await loadFolders('');
    if (rootLoaded === undefined || folderBrowser !== owner || owner.path !== '') return;
    // Keep the original path available for manual selection if File Station
    // access is unavailable, even when navigation falls back to the shares.
    if (folderManualRevision === manualRevision) folderManualPathEl.value = manualPath;
    syncFolderSelection();
    if (rootLoaded === true) folderStatusEl.textContent = msg('folderStartUnavailable');
  }
}

/**
 * List one folder. Answers true once it is on screen, 'refused' when File
 * Station turned down this folder, false for any other failure and undefined
 * when something newer has taken over.
 */
async function loadFolders(path) {
  const owner = folderBrowser;
  if (!owner) return;
  cancelFolderRequest();
  const request = ++folderRequest;
  const requestId = `${folderRequestPrefix}-${request}`;
  owner.requestId = requestId;
  const current = () => folderBrowser === owner && request === folderRequest
    && owner.connection === connectionKey(settings);
  owner.path = path;
  folderManualPathEl.value = path.replace(/^\/+/, '');
  folderListEl.replaceChildren();
  folderListEl.setAttribute('aria-busy', 'true');
  $('folderPath').textContent = path || msg('destinationShares');
  folderStatusEl.textContent = msg('destinationLoading');
  folderStatusEl.classList.remove('error');
  btnFolderSelect.disabled = true;
  btnFolderUp.disabled = !path;
  try {
    connectToBackground();
    const result = await browser.runtime.sendMessage({
      action: ACTIONS.LIST_FOLDERS, path, connection: owner.connection, requestId,
    });
    if (!current()) return;
    if (!result?.success) {
      throw Object.assign(new Error(errText(result?.error, 'folderBrowseUnavailable')),
        { folderRefused: result?.folderRefused === true });
    }
    for (const folder of result.folders) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'folder-entry';
      button.textContent = folder.name;
      button.setAttribute('dir', 'auto');
      button.addEventListener('click', () => {
        if (folderBrowser === owner) return loadFolders(folder.path);
      });
      folderListEl.appendChild(button);
    }
    folderStatusEl.textContent = result.folders.length ? ''
      : msg(path ? 'destinationEmpty' : 'folderNoneWritable');
    return true;
  } catch (error) {
    if (!current()) return;
    folderStatusEl.textContent = error.message || msg('folderBrowseUnavailable');
    folderStatusEl.classList.add('error');
    return error.folderRefused ? 'refused' : false;
  } finally {
    if (current()) {
      owner.requestId = null;
      folderListEl.setAttribute('aria-busy', 'false');
      syncFolderSelection();
    }
  }
}

function syncFolderSelection() {
  btnFolderSelect.disabled = !!folderBrowser?.saving || !folderManualPathEl.value.trim();
  $('btnFolderNasDefault').disabled = !!folderBrowser?.saving;
}

folderManualPathEl.addEventListener('input', () => {
  folderManualRevision++;
  syncFolderSelection();
});
folderManualPathEl.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !btnFolderSelect.disabled) {
    event.preventDefault();
    return applyFolderChoice('custom');
  }
});

btnBrowseAddDestination.addEventListener('click', () => openFolderBrowser('add'));
btnBrowseDefaultDestination.addEventListener('click', () => {
  if (destEl.value.trim() !== settings.defaultDestination) {
    return saveSettings({ feedbackOn: btnBrowseDefaultDestination, commitDest: true });
  }
  return openFolderBrowser('default');
});
$('btnFolderShares').addEventListener('click', () => loadFolders(''));
btnFolderUp.addEventListener('click', () => {
  if (folderBrowser) loadFolders(folderBrowser.path.slice(0, folderBrowser.path.lastIndexOf('/')));
});
$('btnFolderCancel').addEventListener('click', closeFolderBrowser);
folderDialog.addEventListener('cancel', event => {
  event.preventDefault();
  closeFolderBrowser();
});
async function applyFolderChoice(mode) {
  const owner = folderBrowser;
  if (!owner || owner.saving || owner.connection !== connectionKey(settings)) return;
  const path = mode === 'custom' ? normalizeDestinationPath(folderManualPathEl.value) : '';
  if (mode === 'custom' && !path) {
    folderStatusEl.textContent = msg('folderInvalidPath');
    folderStatusEl.classList.add('error');
    folderManualPathEl.focus();
    return;
  }
  try {
    if (owner.target === 'add') {
      if (btnBrowseAddDestination.disabled) return;
      addDestinationChoice = { mode, path };
      syncAddDestination();
      await saveAddDestination();
    } else {
      // Selecting a folder is already an explicit choice. Save it directly,
      // keeping its exact draft revision so newer edits in another view survive.
      owner.saving = true;
      syncFolderSelection();
      destEl.value = path;
      syncDestSaveState();
      const draft = saveDestDraft();
      draft.catch(() => {});
      await commitSettings({ commitDest: true,
        destinationSelection: { path, draft, owner } });
    }
    if (folderBrowser === owner) closeFolderBrowser();
  } catch (error) {
    if (folderBrowser !== owner) return;
    folderStatusEl.textContent = error.message || msg('extensionError');
    folderStatusEl.classList.add('error');
  } finally {
    owner.saving = false;
    if (folderBrowser === owner) syncFolderSelection();
  }
}
btnFolderSelect.addEventListener('click', () => applyFolderChoice('custom'));
$('btnFolderDefault').addEventListener('click', () => applyFolderChoice('default'));
$('btnFolderNasDefault').addEventListener('click', () => applyFolderChoice('nas'));

// The popup is torn down every time it closes, so the pending list is kept in
// storage. That way links can be collected across several visits and only get
// cleared once they've actually been sent — or when the user empties the list.
//
// storage.session, like the connection draft: collecting links across a
// browsing session is the point, but a list left over from last week is not
// something to hand back to someone weeks later.
// Written on the spot, for the same reason as the connection draft: the click
// that closes this popup is often the one that ends the typing, and a write
// still waiting out a delay never happens.
function saveDraft() {
  return browser.storage.session.set({ bulkDraft: bulkLinksEl.value });
}

async function loadDraft() {
  const revision = addDestinationRevision;
  const { bulkDraft, addDestinationDraft, addDestinationDraftRevision } = await browser.storage.session.get({
    bulkDraft: '', addDestinationDraft: null, addDestinationDraftRevision: 0,
  });
  bulkLinksEl.value = bulkDraft;
  if (revision !== addDestinationRevision) return;
  resetAddDestination();
  storedAddDestinationRevision = addDestinationDraftRevision;
  addDestinationWrite = Promise.resolve({ revision: addDestinationDraftRevision });
  if (addDestinationDraft?.connection === connectionKey(settings)
      && ['default', 'nas', 'custom'].includes(addDestinationDraft.mode)
      && typeof addDestinationDraft.path === 'string') {
    addDestinationChoice = { mode: addDestinationDraft.mode, path: addDestinationDraft.path };
    syncAddDestination();
  }
}

/**
 * Empty the box and the stored copy of it.
 *
 * Returns the removal so callers that are about to lose the popup can wait for
 * it. Emptying the field is instant, but the stored draft is what a reopened
 * popup reads — leave that write in flight and the links come back.
 */
function clearDraft() {
  bulkLinksEl.value = '';
  resetAddDestination();
  return Promise.all([browser.storage.session.remove('bulkDraft'), clearAddDestinationDraft()]);
}

/**
 * Mark the box as holding links that did not get through, and say why.
 *
 * The links left in it are the ones that did not arrive — everything the NAS
 * took has been removed, so pressing the button again retries exactly what did
 * not work and cannot add the rest a second time.
 *
 * Two kinds sit there together. Some the NAS turned down, and those have a
 * reason worth reading; the rest went unanswered and may be downloading right
 * now. `uncertain` says how many of the count are the second kind.
 *
 * `namedReason` marks a reason that stands on its own — a sign-in refused while
 * the outcome was being checked. It rides on no refusal, so without this it was
 * simply dropped and the box said only "outcome unclear".
 *
 * Options rather than a third and fourth number: the count and the flag are
 * easy to swap by mistake, and a boolean in the count's place reads as zero and
 * says nothing at all.
 */
function showLinksFailed(count, reason, { uncertain = 0, namedReason = false } = {}) {
  bulkLinksEl.classList.add('invalid');
  // Two groups, not one. A link the NAS turned down and a download that may be
  // running are both back in the box, but only the first has an explanation —
  // counted together, a refused link was announced as uncertain and its reason
  // went unsaid, which is the one thing that could have been acted on.
  const refused = Math.max(count - uncertain, 0);
  const parts = [];
  if (refused > 0) {
    parts.push(reason ? msg('linksFailedReason', String(refused), reason)
                      : msg('linksFailed', String(refused)));
  }
  if (uncertain > 0) parts.push(msg('linksUncertain', String(uncertain)));
  // The same rule the notification follows: a reason that travelled with no
  // refusal is said here rather than lost. See reportAddOutcome.
  if (refused === 0 && namedReason && reason) parts.push(reason);
  linksMessageEl.hidden = false;
  linksMessageEl.textContent = parts.join(' ');
}

function clearLinksFailed() {
  bulkLinksEl.classList.remove('invalid');
  linksMessageEl.hidden = true;
}

bulkLinksEl.addEventListener('input', () => {
  saveDraft();
  // Editing the list answers the complaint about it.
  clearLinksFailed();
});

btnClearList.addEventListener('click', () => {
  if (bulkLinksEl.readOnly) return;
  clearDraft();
  clearLinksFailed();
  setBulkStatus('');
  bulkLinksEl.focus();
});

/**
 * An add runs in the background and outlives the popup, so whether one is under
 * way is kept there rather than here. Read on open, watched while open.
 */
let backgroundAddBusy = true;
let localAddsPending = 0;
let consumingAdd = null;
let popupReady = false;
// The newest version learned from reads or events. A delayed snapshot must
// never replace newer news about a sign-in or a connection change.
let latestConnectionVersion = null;

function syncAddControls() {
  const busy = backgroundAddBusy || localAddsPending > 0 || consumingAdd !== null;
  btnAddBulk.disabled = busy;
  btnClearList.disabled = busy;
  bulkLinksEl.readOnly = busy;
  btnBrowseAddDestination.disabled = busy;
  if (busy && folderBrowser?.target === 'add') closeFolderBrowser();
  bulkLinksEl.setAttribute('aria-busy', String(busy));
  $('addBusyHint').hidden = !busy;
  btnAddBulk.textContent = busy ? msg('addingInProgress') : msg('addAll');
}

function setAddBusy(busy) {
  backgroundAddBusy = busy;
  syncAddControls();
}

async function loadAddBusy() {
  // Consume the result before making the controls editable. The background
  // has already saved the updated draft together with that result.
  await consumeLastAdd();
  const { addInFlight, lastAdd } = await browser.storage.session.get({ addInFlight: false, lastAdd: null });
  if (lastAdd) await consumeLastAdd();
  setAddBusy(addInFlight === true);
}

/**
 * Show how an add went — wherever the answer comes from.
 *
 * This used to live in the continuation after the popup's own sendMessage,
 * which only runs if the popup is still there when the answer arrives. It
 * usually is not: Firefox closes the popup on the first click outside it, and
 * an add against a sleeping NAS takes far longer than that. The result was
 * lost, the links stayed in the box as though nothing had happened, and
 * pressing the button again added every one of them a second time.
 *
 * The background now leaves the outcome in session storage and this is the one
 * place that reads it, so a popup that stayed open and a popup that was
 * reopened do exactly the same thing with it.
 */
async function applyAddOutcome(result, currentVersion = null) {
  if (!result) return;

  const failed = result.failedUrls ?? [];
  const added  = result.added ?? 0;

  if (result.success) {
    setBulkStatus(msg('linksAdded', String(added)));
    clearLinksFailed();
    bulkLinksEl.value = '';
    if ((!result.connection || result.connection === connectionKey(settings))
        && pendingAddDestinationWrites === 0
        && (result.addDestinationDraftRevision === undefined
          || result.addDestinationDraftRevision === storedAddDestinationRevision)) resetAddDestination();
  } else if (failed.length) {
    // Keep only what did not get through. Pressing the button again then
    // retries exactly those instead of adding the accepted ones twice.
    // The count the background kept apart, not a plain "something was unknown".
    showLinksFailed(failed.length, result.errorMessage, {
      uncertain: result.uncertain ?? 0, namedReason: result.namedReason === true,
    });
    setBulkStatus(added > 0 ? msg('linksAdded', String(added)) : '');
    bulkLinksEl.value = failed.join('\n');
    // A sign-in refused while the outcome was being checked says something about
    // the connection, not just about these links — and the same thing a refused
    // test says, so it goes through the same door. Saying it in the header alone
    // left the NAS open to talk to: switching to Tasks started the timer again
    // and spent five more attempts on a password that had just been turned down.
    // There is no kept record behind this one, so the way back is the Test
    // button, as it is for any other refusal shown here.
    //
    // Only for the NAS this outcome is actually about. A result checked out
    // while the user switched to another NAS and signed in there arrives after
    // the fact, and blocking on it shut the new connection out of a session
    // that was working perfectly well.
    //
    // The key alone cannot say that, because it leaves the password out — and
    // has to: changing a password does not change whose tasks these are. So a
    // refusal over the old password, landing after the corrected one had signed
    // in, read as news about this very connection and barred it. The version
    // the background counts alongside moves with the password without carrying
    // it; where it does not match, this outcome is about credentials that are
    // no longer in use, and only the links themselves are still its business.
    // A rejected list has a useful reason without necessarily invalidating the
    // login. Older stored outcomes predate the separate connection-block flag.
    // Events may also arrive after a newer read: only a higher observed version
    // retires this snapshot, not an event still describing an older one.
    if ((result.blockConnection ?? result.namedReason) === true && result.connection === connectionKey(settings)
      && result.connectionVersion === currentVersion
      && (latestConnectionVersion === null || currentVersion >= latestConnectionVersion)) {
      if (result.permissionMissing) await syncNasAccess();
      else showConnectFailure({ error: { message: result.errorMessage } });
    }
  } else {
    setBulkStatus(errText(result.error, 'addLinksFailed'), true);
  }

  if (added === 0) return;

  startAutoRefresh();
  startBurstRefresh(result.at);

  // Where the new downloads are, and the only tab on which the close watch
  // above actually runs — activateTab fetches the list on arrival. Two things
  // hold it back. A partial failure has left a marked box and a reason on this
  // tab, and moving away would hide the one thing that still needs a decision.
  // And a result read minutes later is worth reporting but not worth pulling
  // someone off the tab they just chose to open; the watch has expired by then
  // anyway, so there would be nothing to see move.
  if (result.success && isBursting()) activateTab('tasks');
}

/**
 * Take the last add's result and clear it, so it is acted on exactly once.
 */
function consumeLastAdd() {
  if (consumingAdd) return consumingAdd;
  consumingAdd = (async () => {
    let answered = newestConnectAnswered;
    // Read together with the record, and compared against the one stamped on
    // it: the connection the user is on now, counted in a way that a changed
    // password moves — see applyAddOutcome. That function also checks changes
    // announced while this read waited, so two matching old values cannot put
    // a retired refusal back over a successful sign-in. The links still apply.
    const { lastAdd, connectionVersion } = await browser.storage.session.get(
      { lastAdd: null, connectionVersion: 0 });
    let currentVersion = connectionVersion;
    // A local test can answer before its storage event reaches us. Read the
    // version again in that case, rather than guessing that every result is
    // old: a new failure may already belong to the newly accepted session.
    while (lastAdd && answered !== newestConnectAnswered) {
      answered = newestConnectAnswered;
      ({ connectionVersion: currentVersion } = await browser.storage.session.get({ connectionVersion: 0 }));
    }
    latestConnectionVersion = Math.max(latestConnectionVersion ?? 0, currentVersion);
    if (!lastAdd) return;
    await applyAddOutcome(lastAdd, currentVersion);
    await browser.storage.session.remove('lastAdd');
  })().finally(() => {
    consumingAdd = null;
    syncAddControls();
  });
  syncAddControls();
  return consumingAdd;
}

/** Whether this popup has already put the kept failure on screen. */
let keptConnectShown = false;
/** The kept failure, read once at startup before anything else can sign in. */
let keptConnect = null;
/**
 * Whether a kept sign-in failure bars us from talking to the NAS.
 *
 * Reading the record is not enough on its own: a stored add result starts the
 * task refresh and the close watch from applyAddOutcome, which happens before
 * the failure is ever shown. Those signed in regardless — one login on opening
 * and another every three seconds — which is exactly the spending spree keeping
 * the failure was meant to stop. So the refresh machinery asks this too, the
 * way it already asks whether a code is due.
 */
let connectBlocked = false;

/**
 * Read the kept failure before anything else in the popup can reach the NAS.
 *
 * Split from showing it on purpose: the add result is displayed first, and it
 * must not be able to start a sign-in behind this one's back.
 */
async function loadKeptConnectFailure(isCurrent = () => true) {
  const { lastConnect } = await browser.storage.session.get({ lastConnect: null });
  if (!isCurrent()) return false;
  keptConnect = lastConnect;
  if (lastConnect && !lastConnect.permissionMissing) connectBlocked = true;
  return !!lastConnect;
}

/**
 * Show the sign-in failure the background kept, if there is one.
 *
 * Unlike an add's result, this is not news to be consumed once: it is a state.
 * The password is still wrong, or DSM still wants a code, until something
 * actually changes that. Clearing it on first display meant the second open
 * signed in again and spent another of DSM's attempts — the very thing keeping
 * it was meant to prevent.
 *
 * So it stays until the background retires it: a sign-in that succeeds, or a
 * connection that is changed, signed out of, or reset. "Already shown" is a
 * different question, and a popup only ever asks it of itself.
 */
async function showKeptConnectFailure(isCurrent = () => true) {
  if (!isCurrent()) return false;
  if (keptConnectShown) return false;
  if (!keptConnect) await loadKeptConnectFailure(isCurrent);
  if (!isCurrent() || !keptConnect) return false;
  if (keptConnect.permissionMissing) {
    await syncNasAccess();
    return nasAccessMissing;
  }
  keptConnectShown = true;
  showConnectFailure(keptConnect);
  return true;
}

/**
 * Let the local bar down: something has answered the failure that raised it.
 *
 * The bar is this popup's copy of a background state, and a copy goes stale.
 * The background retires the kept failure on any accepted sign-in — including
 * one it made on its own for a keepalive or a download — and on a connection
 * that is changed or signed out of. An open popup heard none of that: it stayed
 * barred against a NAS that was working again, "Refresh" sent nothing, and with
 * a session already in hand the header could even read "Connected" over a task
 * list that never loaded.
 *
 * Only the local bar is dropped. The record itself belongs to the background;
 * the popup has never written it and does not start here.
 */
function releaseConnectBar() {
  if (!connectBlocked && !keptConnect) return false;
  connectBlocked = false;
  keptConnect = null;
  syncRefreshTimer();
  return true;
}

/**
 * The background has cleared the kept failure. Drop the bar, and pick the
 * connection back up if there is anything to pick up.
 *
 * The removal alone does not prove the NAS is reachable: signing out and
 * changing the connection clear it too, and there is no session behind either.
 * So the bar goes either way — its reason is gone — but only a session in hand
 * starts the list up again.
 */
async function resumeAfterKeptFailure() {
  const seq = connectSeq;
  const binding = connectionTestBinding();
  const stillCurrent = () => seq === connectSeq && sameTestConnection(binding) && !connectBlocked;
  if (!releaseConnectBar()) return;
  const { sid } = await browser.storage.session.get({ sid: null });
  if (!sid || !stillCurrent()) return;
  if (!await syncNasAccess() || !stillCurrent()) return;
  // acceptLogin removes the old failure before it increments the version, so
  // that increment alone cannot make this recovery stale. Check the current
  // session and any newer refusal as well as the view's own attempt order.
  const current = await browser.storage.session.get({ sid: null, sessionConnection: null, lastConnect: null });
  if (!stillCurrent() || !current.sid || current.lastConnect) return;
  if (current.sessionConnection && !CONNECTION_KEYS.every(key =>
    current.sessionConnection[key] === binding.connectionSnapshot[key])) return;
  showOtpPrompt(false);
  setStatus('connected', msg('connected'));
  refreshTasks();
  startAutoRefresh();
}

browser.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && 'defaultDestination' in changes) {
    const edited = destEl.value.trim() !== settings.defaultDestination;
    settings.defaultDestination = changes.defaultDestination.newValue ?? '';
    if (!edited) destEl.value = settings.defaultDestination;
    syncAddDestination();
    syncDestSaveState();
    syncStoredDestinationProblem();
  }
  if (area === 'local' && 'autoCaptureMagnets' in changes) {
    clearMagnetSaveFailure();
    syncStoredMagnetPreference().catch(() => {});
  }
  if (area === 'local' && CONNECTION_KEYS.some(key => key in changes)) {
    // Invalidate a selection immediately: synchronizing the form can wait
    // behind the very folder save that must not reach the replacement NAS.
    closeFolderBrowser();
    syncStoredConnection().catch(() => {});
  }
  if (area === 'local' && 'extractedTasks' in changes) extractedTasks = changes.extractedTasks.newValue ?? null;
  if (area !== 'session') return;
  if ('extractions' in changes) applyExtractions(changes.extractions.newValue);
  if ('magnetPreferenceError' in changes) syncMagnetAccess().catch(() => {});
  if ('connectionVersion' in changes) {
    latestConnectionVersion = Math.max(latestConnectionVersion ?? 0, changes.connectionVersion.newValue ?? 0);
    if (otpPromptBinding && latestConnectionVersion > otpPromptBinding.connectionVersion) showOtpPrompt(false);
  }
  if ('connectionTestRevision' in changes) {
    latestConnectionTestRevision = Math.max(latestConnectionTestRevision,
      changes.connectionTestRevision.newValue ?? 0);
  }
  if ('addInFlight' in changes) {
    if (changes.addInFlight.newValue === true) setAddBusy(true);
    else if (popupReady) loadAddBusy();
  }
  // The background can put a link back into the list: a retry that removed the
  // original task and then could not add it again. That happens during an add,
  // while the field is read-only, so nothing typed here can be overwritten —
  // outside that window a change is only the echo of our own draft save.
  if ('bulkDraft' in changes && bulkLinksEl.readOnly) {
    const value = changes.bulkDraft.newValue ?? '';
    if (value !== bulkLinksEl.value) {
      bulkLinksEl.value = value;
    }
  }
  // Written by the background the moment an add finishes. The removal in
  // consumeLastAdd arrives here as the same key with no new value; ignore it.
  if (popupReady && 'lastAdd' in changes && changes.lastAdd.newValue) consumeLastAdd();
  // The kept sign-in failure has been retired: a sign-in got through, or the
  // connection it was about is gone. Either way the bar this popup put up on
  // opening is out of date, and nothing else would ever tell it so. Here the
  // removal is the news — the key arrives with no new value.
  if (popupReady && 'lastConnect' in changes && !changes.lastConnect.newValue) {
    resumeAfterKeptFailure();
  }
  // Written when a connection fails and removed the moment something answers
  // at that address again. Both arrive here, and both are news for the panel:
  // one fills it, the other takes it away without anybody having to press
  // anything.
  if (popupReady && 'connectionProblem' in changes) syncConnectionProblem();
});

/**
 * Hand an add to the background and deal with the answers that mean nothing was
 * attempted. The outcome itself comes back through applyAddOutcome — the one
 * path that also works when this popup did not live long enough to see it.
 *
 * `prepare` builds the message and may take a while. The connection is fixed
 * before it runs, and the background refuses the add if another has been
 * configured since — taken when the message went out instead, an add prepared
 * while a new connection was saved went to the new NAS.
 */
function setBulkStatus(text, isError = false) {
  bulkStatusEl.textContent = text;
  bulkStatusEl.classList.toggle('error', isError && !!text);
}

async function sendAdd(status, prepare) {
  localAddsPending++;
  syncAddControls();
  setBulkStatus(status);
  try {
    // A save that was already under way decides where this goes.
    await settingsSaves;
    const connection = connectionKey(settings);
    const message = { ...await prepare(), connection };
    const result = await browser.runtime.sendMessage(message).catch(() => null);
    if (!result) {
      // The background was stopped before it could answer. Waking it is what
      // makes it say how far the add had got — see reportInterruptedAdd.
      setBulkStatus(msg('backgroundUnreachable'), true);
      backgroundPort = null;
      connectToBackground();
    } else if (result.setupRequired) {
      setBulkStatus(msg('setupRequired'), true);
      promptForSetup();
    } else if (result.busy) {
      // Another popup, or this one before it was closed, already started this.
      setBulkStatus(msg('addBusy'));
    } else {
      // The storage listener has almost certainly done this already. Asking
      // again costs one read and means a popup that is still here does not
      // depend on that notification having arrived; consumeLastAdd clears the
      // result as it takes it, so whichever gets there first is the only one
      // that acts.
      await consumeLastAdd();
    }
  } catch (err) {
    setBulkStatus(err.message || msg('addLinksFailed'), true);
  } finally {
    // The background owns the flag, so read it back rather than assume this
    // call was the one holding it — a refused add leaves someone else's still
    // running, and clearing it here would free the button against them.
    localAddsPending--;
    await loadAddBusy();
  }
}

async function addBulkLinks() {
  if (btnAddBulk.disabled) return;
  // Nothing can be added before the NAS is configured — send the user there
  // instead of firing off a request that is bound to fail.
  if (!isConfigured()) {
    setBulkStatus(msg('setupRequired'), true);
    promptForSetup();
    return;
  }

  const urls = linksInList(bulkLinksEl.value);

  if (urls.length === 0) {
    setBulkStatus(msg('noLinksEntered'), true);
    return;
  }

  const sourceConnection = connectionKey(settings);
  const destination = addDestinationChoice.mode === 'nas' ? ''
    : addDestinationChoice.mode === 'custom' ? addDestinationChoice.path : undefined;
  if (addDestinationChoice.mode === 'custom' && !destination.trim()) {
    setBulkStatus(msg('folderInvalidPath'), true);
    btnBrowseAddDestination.focus();
    return;
  }
  const savedDestination = saveAddDestination({
    ...addDestinationChoice,
    connection: sourceConnection,
  });
  clearLinksFailed();
  await sendAdd(msg('addingLinks', String(urls.length)), async () => {
    if (sourceConnection !== connectionKey(settings)) throw new Error(msg('addConnectionChanged'));
    const { revision: addDestinationDraftRevision } = await savedDestination;
    await browser.storage.session.set({ bulkDraft: bulkLinksEl.value });
    return {
      action: ACTIONS.ADD_TASKS_BULK,
      urls,
      destination,
      addDestinationDraftRevision,
      unzipPassword: extractEl.checked ? unzipPassEl.value : '',
    };
  });
}

btnAddBulk.addEventListener('click', addBulkLinks);

// ---------------------------------------------------------------------------
// Torrent / NZB file upload
// ---------------------------------------------------------------------------

// Nothing here for files any more. Two walls stood in the way: a file dialog
// closes this popup before the chosen file can be read, and the upload DSM 7
// accepts wants the session id in the URL, which is exactly what this extension
// keeps out of the NAS's web server log. A torrent's link goes through the
// context menu without either problem, so that is what the hint points at.

// ---------------------------------------------------------------------------
// Bulk task actions
// ---------------------------------------------------------------------------

/**
 * Say why an action did not work, or clear the line when one did.
 *
 * Every one of these used to be sent and forgotten. The NAS could refuse a
 * pause, a delete or a retry and the only visible result was a list that
 * redrew unchanged — indistinguishable from a button that does nothing.
 */
let taskActionProblem = null;

function clearActionResult(notice = '') {
  taskActionProblem = null;
  taskStatusEl.classList.toggle('error', false);
  taskStatusEl.hidden = !notice;
  taskStatusEl.textContent = notice;
}

function reportActionResult(result, source = taskActionSource(tasksConnection)) {
  const failed = !result || result.success === false;
  if (!failed) { clearActionResult(); return true; }
  rememberTaskActionProblem(result, source);
  return false;
}

/**
 * Whether the action may have taken effect after all. An unconfirmed task is
 * not a refused one, and the same goes for a create whose delivery is unknown —
 * keeping the watch running is what shows the user which of the two it was.
 */
function mayHaveTakenEffect(result) {
  return (result?.unconfirmed?.length ?? 0) > 0 || result?.deliveryUnknown === true;
}

function taskActionSource(connection) {
  let address = currentOrigin() ?? settings.host;
  try {
    const [protocol, host, port] = JSON.parse(connection);
    address = new URL(buildConnectionUrl(protocol, host, port)).origin;
  } catch { /* Older lists may not carry a connection key. */ }
  return { connection, generation: tasksGeneration, address };
}

function currentTaskAction(source) {
  return source.generation === tasksGeneration && source.connection === tasksConnection;
}

function rememberTaskActionProblem(result, source) {
  taskActionProblem = {
    source,
    reason: errText(result?.error,
      mayHaveTakenEffect(result) ? 'actionResultUnknown' : 'taskActionFailed'),
  };
  renderTaskActionProblem();
}

/** Re-evaluate a displayed result whenever the task list loses its connection. */
function renderTaskActionProblem() {
  if (!taskActionProblem) return;
  const { source, reason } = taskActionProblem;
  taskStatusEl.classList.toggle('error', true);
  taskStatusEl.hidden = false;
  taskStatusEl.textContent = currentTaskAction(source) ? reason
    : msg('taskActionPreviousConnection', source.address, reason);
}

/** Keep an uncertain old action visible without attributing it to the new NAS. */
function reportTaskAction(result, source) {
  if (currentTaskAction(source)) return reportActionResult(result, source);
  if (!result || result.success === false || mayHaveTakenEffect(result)) {
    rememberTaskActionProblem(result, source);
  }
  return false;
}

async function runBulkAction(action, button, connection = tasksConnection) {
  const source = taskActionSource(connection);
  button.disabled = true;
  try {
    // The list's origin travels along: "Delete all" confirmed while looking at
    // the old NAS must not clear out a newly configured one.
    const result = await browser.runtime.sendMessage({ action, connection });
    const ok = reportTaskAction(result, source);
    if (!currentTaskAction(source)) return;
    await refreshTasks({ queue: true });
    if (currentTaskAction(source) && (ok || mayHaveTakenEffect(result) || result?.affected > 0)
      && action === ACTIONS.RESUME_ALL) startAutoRefresh();
  } catch (err) {
    reportTaskAction({ success: false, error: err.message }, source);
  } finally {
    button.disabled = false;
  }
}

btnPauseAll.addEventListener('click', () => runBulkAction(ACTIONS.PAUSE_ALL, btnPauseAll));
btnResumeAll.addEventListener('click', () => runBulkAction(ACTIONS.RESUME_ALL, btnResumeAll));

/**
 * The list "Delete all" is being confirmed against. Taken when the question is
 * asked, not when Yes is pressed: in between, the connection can change and a
 * new list arrive, and Yes would then empty a NAS nobody was asked about.
 */
let deleteAllConnection = null;

// Deleting everything is irreversible, so it takes a second, deliberate click.
btnDeleteAll.addEventListener('click', () => {
  deleteAllConnection = tasksConnection;
  deleteAllBar.hidden = false;
  btnDeleteNo.focus();
});
btnDeleteNo.addEventListener('click', () => { deleteAllBar.hidden = true; });
btnDeleteYes.addEventListener('click', async () => {
  deleteAllBar.hidden = true;
  await runBulkAction(ACTIONS.DELETE_ALL, btnDeleteYes, deleteAllConnection);
});

// ---------------------------------------------------------------------------
// Transfer statistics
// ---------------------------------------------------------------------------

/**
 * Total throughput in the header, added up from the tasks we already have.
 *
 * This used to be its own API call to SYNO.DownloadStation.Statistic on every
 * refresh — a second request per tick, 1200 an hour at the three-second
 * setting, for two numbers the task list already carries.
 *
 * The two are not quite the same figure: the API reports what Download Station
 * is doing overall, this reports what its tasks are doing. Any difference is
 * traffic that has no task behind it, which is not what the header is for.
 */
function updateTotalSpeed(tasks) {
  let down = 0;
  let up   = 0;
  for (const task of tasks) {
    down += nonNegativeNumber(task.additional?.transfer?.speed_download);
    up   += nonNegativeNumber(task.additional?.transfer?.speed_upload);
  }

  const downText = formatSpeed(down);
  const upText   = formatSpeed(up);
  if (!downText && !upText) { totalSpeedEl.hidden = true; return; }

  totalSpeedEl.hidden = false;
  totalSpeedEl.textContent = msg('totalSpeed', downText ?? '0', upText ?? '0');
}

// ---------------------------------------------------------------------------
// Unpacking an archive again, with another password
// ---------------------------------------------------------------------------

const archiveDialog = $('archiveDialog');
const archivePasswordEl = $('archiveDialogPassword');
const btnArchiveCancel = $('btnArchiveCancel');
const btnArchiveExtract = $('btnArchiveExtract');

/** The archive the dialog is about, or null while it is closed. */
let archiveJob = null;
/** For the next archive, which often has the same one. Kept in this view only. */
let lastArchivePassword = '';

function syncArchiveDialog() {
  btnArchiveExtract.disabled = !archiveJob
    || (archiveJob.passwordNeeded && archivePasswordEl.value === '');
}

function openArchiveDialog(taskId) {
  const task = cachedTasks.find(item => item.id === taskId);
  if (!task || taskLocked(taskId)) return;
  archiveJob = { id: taskId, title: task.title || taskId, source: taskActionSource(tasksConnection),
    passwordNeeded: failureDetail(task) === 'extract_failed_wrong_password' };
  $('archiveDialogName').textContent = archiveJob.title;
  archivePasswordEl.value = lastArchivePassword;
  syncArchiveDialog();
  archiveDialog.showModal();
  archivePasswordEl.focus();
  archivePasswordEl.select();
}

function closeArchiveDialog() {
  archiveJob = null;
  archivePasswordEl.value = '';
  if (archiveDialog.open) archiveDialog.close();
}

/**
 * The dialog has done its part once the password is confirmed: unpacking may
 * take minutes, and the card shows how far it is. The outcome goes to the list.
 */
async function extractFromDialog() {
  const job = archiveJob, password = archivePasswordEl.value;
  if (btnArchiveExtract.disabled || !job) return;
  closeArchiveDialog();
  clearActionResult();
  // On the card at once. The background's own note, with every part of the
  // archive, replaces this one as soon as it has looked at the list.
  applyExtractions({ ...extractions, [job.id]: { connection: job.source.connection, progress: 0 } });
  const result = await browser.runtime.sendMessage({ action: ACTIONS.EXTRACT_ARCHIVE,
    id: job.id, password, connection: job.source.connection })
    .catch(() => null) ?? { success: false, deliveryUnknown: true, error: { message: msg('extractUncertain') } };
  const current = currentTaskAction(job.source);
  if (current && !result.wrongPassword) lastArchivePassword = password;
  if (result.success) {
    if (current) clearActionResult(result.message);
    return;
  }
  // Turned down before the background noted anything, nothing else takes it back.
  const { [job.id]: _, ...others } = extractions;
  applyExtractions(others);
  reportTaskAction({ ...result,
    error: { message: `${job.title}: ${errText(result.error, 'taskActionFailed')}` } }, job.source);
}

archivePasswordEl.addEventListener('input', syncArchiveDialog);
archivePasswordEl.addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  return extractFromDialog();
});
btnArchiveExtract.addEventListener('click', extractFromDialog);
btnArchiveCancel.addEventListener('click', closeArchiveDialog);
archiveDialog.addEventListener('cancel', event => {
  event.preventDefault();
  closeArchiveDialog();
});

// ---------------------------------------------------------------------------
// Task action delegation (pause / resume)
// ---------------------------------------------------------------------------

taskListEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  const { action, taskId, uri, destination } = btn.dataset;
  if (action === ACTIONS.EXTRACT_ARCHIVE) { openArchiveDialog(taskId); return; }
  const source = taskActionSource(tasksConnection);
  const key = taskActionKey(source.connection, taskId);
  if (pendingTaskActions.has(key)) return;
  pendingTaskActions.add(key);
  btn.disabled = true;
  syncPendingTaskControls();
  try {
    const result = await browser.runtime.sendMessage({
      action, id: taskId, uri, destination,
      // Task ids are only unique on one NAS; the background refuses the action
      // unless this still names the configured connection.
      connection: source.connection,
      // A retried archive needs the same password the original add used.
      unzipPassword: extractEl.checked ? unzipPassEl.value : '',
    });
    const ok = reportTaskAction(result, source);
    if (!currentTaskAction(source)) return;
    await refreshTasks({ queue: true });
    // Resuming or retrying makes a task active again — re-arm the timer.
    if (currentTaskAction(source) && (ok || mayHaveTakenEffect(result))
      && (action === ACTIONS.RESUME_TASK || action === ACTIONS.RETRY_TASK)) startAutoRefresh();
  } catch (err) {
    reportTaskAction({ success: false, error: err.message }, source);
  } finally {
    pendingTaskActions.delete(key);
    syncPendingTaskControls();
    // The clicked element may already have been replaced by a refresh.
    btn.disabled = false;
  }
});

// ---------------------------------------------------------------------------
// Wire up
// ---------------------------------------------------------------------------

// The only place the connection details are written. Incomplete details are
// refused outright rather than half-saved: storing an empty password would
// drop the working one and leave nothing to sign in with.
btnSaveConn.addEventListener('click', () => {
  if (!connFieldsFilled()) {
    promptForSetup();
    return;
  }
  spreadPastedAddress();
  // Said out loud rather than quietly ignored: the number on screen would
  // otherwise stay there, looking saved, while the NAS is reached on another.
  if (readPort() === null) {
    portEl.classList.add('invalid');
    connMessageEl.textContent = msg('portInvalid');
    connMessageEl.hidden = false;
    portEl.focus();
    return;
  }
  if (!validNasHost(hostEl.value)) {
    hostEl.classList.add('invalid');
    connMessageEl.textContent = msg('hostInvalid');
    connMessageEl.hidden = false;
    hostEl.focus();
    return;
  }
  const connectionToSave = CONN_FIELDS();
  const target = { ...connectionToSave, host: connectionToSave.host.trim(),
    username: connectionToSave.username.trim(), port: readPort(connectionToSave.port) };
  if (otpBusyFor(target)) return;
  const code = !otpField.hidden && CONNECTION_KEYS.every(key => target[key] === settings[key])
    ? otpCodeEl.value.trim() : '';
  const binding = otpPromptBinding ?? connectionTestBinding();
  const owner = code ? { connection: binding.connection, snapshot: binding.connectionSnapshot } : null;
  if (owner) otpPendingFor = owner;
  const otpAttempt = owner ? { code, binding, owner } : null;
  const permissionRequest = checkNasAccess(connectionToSave);
  return saveSettings({ forceTest: true, feedbackOn: btnSaveConn, commitConn: true,
    permissionRequest, permissionAttemptId: permissionAttempt, connectionToSave, otpAttempt })
    .finally(() => { if (owner && otpPendingFor === owner) otpPendingFor = null; });
});
// The destination is the one option that is not applied while you type it:
// manual edits take effect on Save or Enter; selecting a folder saves directly.
destEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  return saveSettings({ feedbackOn: btnBrowseDefaultDestination, commitDest: true });
});
btnTest.addEventListener('click', testConnection);
btnNasPermission.addEventListener('click', allowNasAccess);
btnMagnetPermission.addEventListener('click', allowMagnetAccess);
autoMagnetEl.addEventListener('change', changeMagnetCapture);
// A manual refresh also re-arms the timer that refreshTasks stops once
// everything has finished.
btnRefresh.addEventListener('click', async () => {
  await refreshTasks();
  startAutoRefresh();
});
// The same shape as "Pause all" and the rest, so the error handling and the
// refresh that follows an action are maintained in one place.
btnClear.addEventListener('click', () => runBulkAction(ACTIONS.CLEAR_COMPLETED, btnClear));
// Every option applies the moment it changes — no save button for this block.
// The destination is deliberately not in this list: it is a path the NAS has to
// accept, and applying it halfway through typing would send downloads to a
// folder nobody meant. It waits for Enter or its own button; until then it is
// only a draft.
for (const el of [keepaliveEl, notifyEl,
                  notifyAddedEl, notifyFailedEl, notifyDoneEl, extractEl,
                  refreshIntEl, sortDirEl, perPageEl]) {
  el.addEventListener('change', () => saveSettings({ sourceControl: el }));
}
// Swap the direction dropdown for the order list as soon as the sort changes,
// so the control matches the selection before anything is saved.
sortByEl.addEventListener('change', () => {
  syncSortControls();
  return saveSettings({ sourceControl: sortByEl });
});

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

const TABS = ['add', 'tasks', 'settings'];

/** Which tab is on screen. The refresh timer depends on it. */
let activeTab = 'add';

/**
 * Switch tabs.
 *
 * `remember` is false where the extension moved you itself — an unconfigured
 * connection, a two-step prompt. Those are interruptions, not a choice, and
 * recording them would mean the popup reopens on Settings long after the
 * problem was dealt with.
 */
function activateTab(name, { remember = true } = {}) {
  const arriving = name !== activeTab;
  activeTab = name;

  for (const b of document.querySelectorAll('.tab')) {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
    // Roving tabindex: one stop for the whole strip, arrows move within it.
    b.tabIndex = on ? 0 : -1;
  }
  for (const p of document.querySelectorAll('.panel')) {
    p.classList.toggle('active', p.dataset.panel === name);
  }

  // The timer is paused off this tab, so the list can be a few seconds stale
  // when you come back. Fetch once immediately rather than showing the old
  // figures until the next tick.
  syncRefreshTimer();
  if (arriving && name === 'tasks' && (popupReady || refreshWanted)
      && isConfigured() && !codePending) refreshTasks();

  // Remembered for as long as the browser is running, so reopening the popup
  // puts you back where you were. storage.session, not local: once Firefox
  // closes the trail is stale and the chosen start tab takes over again.
  if (remember) browser.storage.session.set({ lastTab: name });
}

/** Mark which house is lit — the tab the popup opens on. */
function syncHomeButtons() {
  for (const b of document.querySelectorAll('.home')) {
    b.setAttribute('aria-pressed', String(b.dataset.home === settings.startTab));
  }
}

const tabsEl = document.getElementById('tabs');

tabsEl.addEventListener('click', (e) => {
  const home = e.target.closest('.home');
  if (home) {
    // Picking a start page should not also switch to it — you are usually
    // setting it for next time, not asking to go there now.
    settings.startTab = home.dataset.home;
    browser.storage.local.set({ startTab: settings.startTab });
    syncHomeButtons();
    return;
  }
  const tab = e.target.closest('.tab');
  if (tab) activateTab(tab.dataset.tab);
});

/**
 * Arrow keys move between tabs, Home and End jump to the ends — what the tab
 * role promises anyone navigating by keyboard. Without it the roving tabindex
 * would leave the other two tabs unreachable.
 */
tabsEl.addEventListener('keydown', (e) => {
  const current = e.target.closest('.tab');
  if (!current) return;

  const tabs = [...tabsEl.querySelectorAll('.tab')];
  const i = tabs.indexOf(current);
  let next = null;

  if (e.key === 'ArrowRight')     next = tabs[(i + 1) % tabs.length];
  else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
  else if (e.key === 'Home')      next = tabs[0];
  else if (e.key === 'End')       next = tabs[tabs.length - 1];
  else return;

  e.preventDefault();
  activateTab(next.dataset.tab);
  next.focus();
});

// ---------------------------------------------------------------------------
// Init — auto-connect and refresh when popup opens
// ---------------------------------------------------------------------------

/**
 * Send a message to the background script, retrying a few times to handle
 * the MV3 event-page wakeup delay. Without retries, the very first click
 * after the background is suspended throws immediately and the popup shows
 * an error, forcing a second click.
 */
async function sendWithRetry(action, retries = 3, delayMs = 100) {
  for (let i = 0; i < retries; i++) {
    try {
      return await browser.runtime.sendMessage({ action });
    } catch {
      if (i < retries - 1) await new Promise(r => setTimeout(r, delayMs));
    }
  }
  throw new Error(msg('backgroundUnavailable'));
}

// Lets the background know a popup is open, so it doesn't hand the session
// back while we're still refreshing. The port drops itself when we close.
connectToBackground();

(async function init() {
  const overlay = document.getElementById('loadingOverlay');
  try {
    syncAddControls();
    applyStaticLocalization();

    // Load all persisted state before touching the UI
    await Promise.all([
      loadSettings(), loadFilterState(), loadSectionStates(),
    ]);
    await loadDraft();
    applyExtractions((await browser.storage.session.get({ extractions: {} })).extractions);
    // After loadSettings, so unsaved edits win over the last saved values.
    await loadConnDraft();
    // After loadSettings too, because which address a kept failure belongs to
    // is decided against the saved connection.
    await syncConnectionProblem();
    await syncMagnetAccess();

    // The interface is about to become interactive. A deliberate sign-in or
    // connection change from this point owns its status, even while startup
    // is still waiting for a storage or background reply.
    const seq = connectSeq;
    const binding = connectionTestBinding();
    const isCurrent = () => seq === connectSeq && sameTestConnection(binding);

    // The interface is complete and translated at this point, so show it.
    // Everything below this line talks to the NAS, and a sleeping one can take
    // the better part of a minute to answer — spent behind an overlay that
    // would look like a popup that has hung. The header's status line carries
    // the waiting instead: it says "Connecting…" until the tasks arrive.
    overlay.style.display = 'none';
    setStatus('checking', msg('connecting'));
    // Where you left off this session, otherwise the tab the little house
    // marks. Overridden below when the connection is not set up yet.
    const { lastTab } = await browser.storage.session.get({ lastTab: null });
    if (isCurrent()) activateTab(TABS.includes(lastTab) ? lastTab : settings.startTab);

    // An add that finished while the popup was closed left its result behind.
    // After the tab is chosen, so a fresh one may override it; after loadDraft,
    // so the box it prunes is the restored one.
    // Before the add result: applying that one starts the refresh and the close
    // watch, and both sign in. Read here, shown further down.
    await loadKeptConnectFailure(isCurrent);

    popupReady = true;
    await loadAddBusy();
    if (!isCurrent()) return;

    // A download attempted before setup flags the popup to land on Settings.
    let cameFromFailedDownload = false;
    try {
      const flag = await sendWithRetry(ACTIONS.CONSUME_SETUP_FLAG);
      cameFromFailedDownload = !!flag?.setupRequired;
    } catch {
      // Background not ready — the isConfigured() check below still covers us.
    }
    if (!isCurrent()) return;

    // Nothing works without host + credentials, so Settings wins over the
    // chosen start tab until they exist.
    if (!isConfigured()) {
      promptForSetup();
      showMessage(msg('setupRequired'), true);
      return;
    }
    if (cameFromFailedDownload) {
      // Configured but the attempt still failed setup — show Settings anyway.
      activateTab('settings');
    }
    if (!await syncNasAccess({ reveal: true }) || !isCurrent()) return;

    // Ask the background whether it already has a live session — an instant
    // memory check, and at the same time what wakes a suspended event page.
    while (isCurrent()) {
      const version = latestConnectionVersion;
      const currentStatus = () => isCurrent() && version === latestConnectionVersion;
      let status;
      try {
        status = await sendWithRetry(ACTIONS.GET_STATUS, 5, 150);
      } catch {
        if (!isCurrent()) return;
        if (!currentStatus()) continue;
        setStatus('error', msg('backgroundUnavailable'));
        showMessage(msg('backgroundUnavailable'), true);
        return;
      }
      if (!isCurrent()) return;
      // A successful sign-in in another view changes the session without
      // starting a local attempt. Read its status instead of testing again.
      if (!currentStatus()) continue;
      if (status.permissionMissing) {
        if (!await syncNasAccess({ reveal: true }) || !isCurrent()) return;
        if (!currentStatus()) continue;
      }
      if (status.connected) {
        // A live session answers a failure kept from before it, so the bar that
        // reading it just raised has to come down here too. Left standing, it
        // barred the very list this branch asks for: the header read "Connected"
        // over a task list that never loaded, and Refresh sent nothing.
        releaseConnectBar();
        setStatus('connected', msg('connected'));
        refreshTasks();
        startAutoRefresh();
        return;
      }

      // No session yet — but a sign-in may have failed while this popup was
      // closed, and its reason is worth more than another attempt. Shown instead
      // of signing in again: with a wrong password every reopen would spend one
      // more of DSM's attempts, and DSM locks the account out on enough of them.
      // The Test button is right there once the reason has been read.
      if (await showKeptConnectFailure(currentStatus)) return;
      if (!isCurrent()) return;
      if (!currentStatus()) continue;

      // attemptConnect logs in and puts its own reason in the list area on
      // failure — including a two-step prompt if DSM asks for one.
      await attemptConnect();
      return;
    }
  } finally {
    overlay.style.display = 'none';
  }
})();
