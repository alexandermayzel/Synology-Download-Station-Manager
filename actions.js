/**
 * Download Station — constants shared by the popup and the background.
 *
 * Two kinds live here, both for the same reason: they were written out twice
 * and had no way of staying in step.
 *
 * The message names used to be bare strings in two files. A typo in one of them
 * fails silently in the worst way: the background simply has no case for it, so
 * `respondWith` never runs, no response is ever sent, and the popup waits for an
 * answer that is not coming. Referring to a property instead turns that into an
 * immediate ReferenceError at the call site.
 *
 * The settings defaults were a verbatim copy of twelve keys. A default changed
 * in one file and not the other means the popup and the background disagree
 * about what the extension does before anything has been saved — the kind of
 * difference nothing reports and nobody finds by reading either file alone.
 *
 * Loaded as a plain script before the others, so it works the same in the
 * background and in the popup without a module system.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

const ACTIONS = Object.freeze({
  // From the content script, which is the one place that cannot use this list:
  // it runs on every page, and loading this file beside it would put a second
  // file on all of them for these strings. content.js repeats the values verbatim
  // and says so — change it here and it has to change there too.
  MAGNET_CLICKED:     'magnetClicked',
  GET_MAGNET_CAPTURE_STATE: 'getMagnetCaptureState',
  MAGNET_CAPTURE_CHANGED:   'magnetCaptureChanged',

  // Adding. Files have no entry: a .torrent is added by its link, through the
  // context menu — see the hint in the popup's Files section.
  ADD_TASKS_BULK:     'addTasksBulk',

  // Reading
  LIST_TASKS:         'listTasks',
  LIST_FOLDERS:       'listFolders',
  CANCEL_FOLDER_REQUEST: 'cancelFolderRequest',
  GET_STATUS:         'getStatus',
  CONSUME_SETUP_FLAG: 'consumeSetupFlag',

  // Acting on one task. These four travel in the task card's data-action
  // attribute, so their values appear in popup.html as well.
  PAUSE_TASK:         'pauseTask',
  RESUME_TASK:        'resumeTask',
  RETRY_TASK:         'retryTask',
  EXTRACT_ARCHIVE:    'extractArchive',
  DELETE_TASK:        'deleteTask',

  // Acting on many
  PAUSE_ALL:          'pauseAll',
  RESUME_ALL:         'resumeAll',
  DELETE_ALL:         'deleteAll',
  CLEAR_COMPLETED:    'clearCompleted',

  // Settings
  TEST_CONNECTION:    'testConnection',
  SETTINGS_UPDATED:   'settingsUpdated',
  CONNECTION_DRAFT:   'connectionDraft',
  DESTINATION_DRAFT:  'destinationDraft',
  ADD_DESTINATION_DRAFT: 'addDestinationDraft',
  QUEUE_MAGNET_PREFERENCE: 'queueMagnetPreference',
});

/**
 * Settings both sides need to agree on.
 *
 * The popup owns several more — how the task list is sorted, paged and
 * refreshed, which tab opens first — and adds them to these. Those never reach
 * the background, so they stay where they are used.
 */
const SETTINGS_DEFAULTS = Object.freeze({
  protocol: 'https',
  host: '',
  port: 5001,
  username: '',
  password: '',
  autoCaptureMagnets: false,
  defaultDestination: '',
  keepaliveEnabled: false,
  notificationsEnabled: true,
  notifyOnAdded: true,
  notifyOnFailed: true,
  notifyOnFinished: true,
});

/** The three fields without which no API call can succeed. */
function hasCredentials(settings) {
  return !!(settings.host && settings.username && settings.password);
}

/**
 * Build the NAS address without changing the saved host or configured port.
 * IPv6 literals need brackets in a URL; accept either spelling in Settings.
 */
function buildConnectionUrl(protocol, host, port) {
  const urlHost = typeof host === 'string' && host.includes(':') && !host.startsWith('[')
    ? `[${host}]` : host;
  return `${protocol}://${urlHost}:${port}`;
}

const MAGNET_ORIGINS = Object.freeze(['http://*/*', 'https://*/*']);

/** Firefox host permissions cover every port on a host, but never a file URL. */
function hostPermissionForUrl(input) {
  const url = new URL(input);
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname
      || url.hostname.includes('*') || url.username || url.password) {
    throw new Error('Invalid NAS address');
  }
  return { origins: [`${url.protocol}//${url.hostname}/*`] };
}

/**
 * Fill every [data-i18n] element of `root` from _locales.
 *
 * `translate` is passed in rather than taken from the page: the popup declares
 * its own `msg`, and a second one here would be a redeclaration in the
 * background's global scope, where this file also loads.
 *
 * Templates are localized too — document.querySelectorAll does not descend into
 * <template> content, so their DocumentFragments are passed explicitly.
 */
function localizeTree(root, translate) {
  for (const el of root.querySelectorAll('[data-i18n]')) {
    el.textContent = translate(el.dataset.i18n);
  }
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) {
    el.placeholder = translate(el.dataset.i18nPlaceholder);
  }
  for (const el of root.querySelectorAll('[data-i18n-title]')) {
    el.title = translate(el.dataset.i18nTitle);
  }
  for (const el of root.querySelectorAll('[data-i18n-aria-label]')) {
    el.setAttribute('aria-label', translate(el.dataset.i18nAriaLabel));
  }
}

const CONNECTION_KEYS = Object.freeze(['protocol', 'host', 'port', 'username', 'password']);

function connectionSettings(settings) {
  return Object.fromEntries(CONNECTION_KEYS.map(key => [key, settings[key]]));
}

/**
 * Which NAS and account something belongs to: a task list, or an add the popup
 * is sending.
 *
 * Task ids are only unique within one Download Station, so an id means nothing
 * without this. The password is left out: changing it does not change whose
 * tasks these are. Here rather than in the background because the popup has to
 * build the same key for an add, before it knows what the background will say.
 */
function connectionKey(settings) {
  return JSON.stringify([settings.protocol, settings.host, String(settings.port), settings.username]);
}

/**
 * A download folder as the NAS expects it, without outer slashes, or null when
 * it cannot name one. Empty stays empty: that is the NAS's own default.
 *
 * Shared because the popup saves the path and the background sends it. With the
 * check on the sending side only, Settings confirmed a folder that every later
 * add then refused.
 */
function normalizeDestinationPath(value) {
  if (typeof value !== 'string') return null;
  if (value === '') return '';
  const path = value.replace(/^\/+|\/+$/g, '');
  const usable = path.trim() && !/[\\\u0000-\u001f\u007f]/.test(path)
    && path.split('/').every(part => part && part !== '.' && part !== '..');
  return usable ? path : null;
}

/** DSM may return numeric fields as JSON strings. */
function nonNegativeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

/**
 * Task statuses that mean the NAS is still working on something, so it is worth
 * asking again. Deliberately not everything the popup files under "active":
 * seeding shows there too but can go on forever, and waiting for it would never
 * end. The popup's refresh and the background's watch both decide by this, and
 * two copies of the list could drift apart without anyone noticing.
 */
const WORKING_STATUSES = Object.freeze([
  'downloading', 'waiting', 'extracting', 'finishing', 'hash_checking', 'filehosting_waiting',
]);

/**
 * Which statuses a pause or a resume may be offered for.
 *
 * Shared for the same reason as the list above: the popup decides whether a
 * card gets the button, the background decides which tasks "Pause all" covers,
 * and the two had drifted apart — a task waiting on a file host was picked up
 * by the bulk action but had no button of its own.
 *
 * `seeding` belongs here even though it is not in WORKING_STATUSES above. The
 * two lists answer different questions: that one asks whether a download is
 * still going somewhere, and seeding never ends on its own, so waiting for it
 * would never finish. This one asks whether the NAS can be told to stop — and
 * it can. Left out, a seeding torrent had no pause button at all and "Pause
 * all" walked straight past it, answering "done, 0 affected" while the upload
 * carried on.
 */
const PAUSABLE  = Object.freeze(['downloading', 'waiting', 'filehosting_waiting', 'seeding']);
const RESUMABLE = Object.freeze(['paused', 'stopped']);

function canPauseTask(status) {
  return PAUSABLE.includes(String(status ?? '').toLowerCase());
}

function canResumeTask(status) {
  return RESUMABLE.includes(String(status ?? '').toLowerCase());
}

function isWorkingTask(task) {
  return WORKING_STATUSES.includes(task?.status?.toLowerCase());
}

/** The snake_case token the API gives for a failure (Appendix B of the guide). */
function failureDetail(task) {
  return task?.status_extra?.error_detail || task?.status_extra?.err_detail || null;
}

/** The file arrived and only unpacking it did not work. DSM calls that "error" too. */
function onlyExtractionFailed(task) {
  return task?.status?.toLowerCase() === 'error'
    && String(failureDetail(task)).startsWith('extract_failed');
}

/**
 * Whether unpacking the archive already on the NAS can still work. Not for a
 * damaged one: that has to be downloaded again.
 */
function canExtractAgain(task) {
  return onlyExtractionFailed(task) && failureDetail(task) !== 'extract_failed_invalid_archive';
}

/** Tells a task from a later one with the same id, without keeping its name. */
const createdAt = task => String(task?.additional?.detail?.create_time ?? '');

/** Whether `record` says that this task's archive has been unpacked since. */
function wasExtracted(task, record) {
  return onlyExtractionFailed(task) && Object.hasOwn(record.tasks, task.id)
    && record.tasks[task.id] === createdAt(task);
}

/**
 * The task list with those tasks as what they are: finished. File Station did
 * the unpacking, Download Station never hears of it, and DSM goes on listing
 * them as failed.
 */
function showExtracted(tasks, record, connection) {
  if (!record || record.connection !== connection) return tasks;
  return tasks.map(task => (wasExtracted(task, record)
    ? { ...task, status: 'finished', status_extra: null } : task));
}

/**
 * The link types Download Station takes. An explicit list rather than a generic
 * `scheme:` pattern, which would treat any "Word: rest of sentence" as a link.
 */
const LINK_SCHEME = '(?:https?|ftps?|sftp|magnet|ed2k|thunder|flashget|qqdl):';
const LINK_START = new RegExp(`^${LINK_SCHEME}(?://)?[^\\s/]`, 'i');
/** Quotation marks around a link are never part of it, and an apostrophe hardly ever. */
const LINK_QUOTES = '"\'`“”„«»‚‘’';
/** Where one link ends and the next begins, with at most a bracket or quote in between. */
const LINK_BOUNDARY = new RegExp(
  `(?:[\\s,;]+|\\]\\()(?=[<([{${LINK_QUOTES}]*${LINK_SCHEME})`, 'i');
/** A link inside running text — but not one nested in the address of another. */
const LINK_IN_TEXT = new RegExp(`(?<![a-z0-9+.%/=-])${LINK_SCHEME}[^\\s<>"\`“”„«»]+`, 'gi');

/**
 * Take off what the text around a link added to it: quotes, the given
 * punctuation and a bracket that was opened before the link. A bracket the link
 * opened itself stays, as in ".../Name_(2024)".
 */
function trimLink(text, punctuation) {
  let link = text.trim().replace(new RegExp(`^[<([{${LINK_QUOTES}]+`), '');
  const count = char => link.split(char).length - 1;
  for (;;) {
    const last = link.slice(-1);
    const opener = { ')': '(', ']': '[', '}': '{', '>': '<' }[last];
    const added = opener ? count(last) > count(opener)
      : last !== '' && (LINK_QUOTES.includes(last) || punctuation.includes(last));
    if (!added) return link;
    link = link.slice(0, -1).trimEnd();
  }
}

/** Every link in a stretch of ordinary text, such as a selection on a page. */
function linksInText(text) {
  const links = (String(text ?? '').match(LINK_IN_TEXT) ?? [])
    .flatMap(match => match.split(LINK_BOUNDARY))
    .map(link => trimLink(link, '.,;:!?…'))
    .filter(link => LINK_START.test(link));
  return [...new Set(links)];
}

/**
 * The links in a list that has one per line, each only once.
 *
 * More forgiving than one line, one link: several on a line are taken apart,
 * and numbering or a title in front is left out. A line is only ever divided
 * where the next link begins, because a magnet link copied by hand may contain
 * spaces. A line without any known link type is passed on as it is — it is for
 * the NAS to refuse, not for a link to vanish from the list without a word.
 */
function linksInList(text) {
  const links = String(text ?? '').split(/\r?\n/).flatMap(line => {
    const found = line.split(LINK_BOUNDARY)
      .map(part => trimLink(part, '.,;'))
      .filter(part => LINK_START.test(part));
    return found.length ? found : [line.trim()];
  });
  return [...new Set(links.filter(Boolean))];
}
