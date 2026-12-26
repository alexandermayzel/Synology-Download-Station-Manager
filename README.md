# Synology - Download Station Manager

A Firefox extension that sends links, magnet links and torrent links to your
**Synology NAS** through the official Download Station Web API — and lets you
watch and manage the resulting tasks without opening DSM.

**[Install from addons.mozilla.org →](https://addons.mozilla.org/firefox/addon/synology-download-manager/)**

> **License:** Mozilla Public License 2.0. This project continues the
> development of the original *Download Station* Firefox add-on, which is
> published under the same license. See [LICENSE](LICENSE).

[Installation](#installation) ·
[Features](#features) ·
[Requirements](#requirements) ·
[NAS account](#setting-up-the-nas-account) ·
[Settings](#settings) ·
[Things to know](#things-to-know) ·
[Project layout](#project-layout)

---

## Installation

**From the store** — [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/synology-download-manager/)
→ *Add to Firefox*. Updates arrive on their own. The link carries no language
code on purpose; Mozilla redirects it to whatever your browser asks for.

**From an `.xpi`** — for a specific version. Take it from
[Releases](https://github.com/alexandermayzel/Synology-Download-Station-Manager/releases)
or from the store page under *See all versions*, then `about:addons` → gear icon
→ *Install Add-on From File…*. Dragging the file onto a Firefox window does the
same. Firefox installs only signed extensions, so a ZIP built straight from this
source will be refused.

**From source** — `about:debugging#/runtime/this-firefox` → *Load Temporary
Add-on…* → pick `manifest.json`. Survives until Firefox closes and needs no
signing. After an edit press *Reload* on that same page; automatic reloading is
what `web-ext run` is for.

**Access to the NAS:** Firefox must allow access to the configured NAS
address. If access is missing or has been revoked, use **Allow NAS access**
under **Settings → Connection**. Its message explains why access is needed.
Save new connection details first; the access button applies to the saved NAS.
The button closes the toolbar popup so Firefox's own permission dialog is
visible. After allowing access, reopen the extension to connect. An extension
tab stays open and tests the connection directly. Automatic background requests do not
open a permission dialog. Automatic magnet capture needs access to HTTP and
HTTPS websites. Its switch saves your choice and requests access directly. The
toolbar popup closes for a pending permission dialog. Approval activates capture
automatically; you do not need to switch it on again.
Pages already open when access was granted may need to be reloaded first.

<details>
<summary>Signing your own build (maintainers)</summary>

Mozilla will sign a build without publishing it in the store: sign in at
[addons.mozilla.org](https://addons.mozilla.org) → **Submit a New Add-on** →
**"On your own"**, upload a ZIP of this directory, download the signed `.xpi`.

`manifest.json` must sit at the **root** of the archive and the entry paths must
use forward slashes — Windows' `Compress-Archive` writes backslashes, which AMO
rejects.

Firefox Developer Edition, Nightly and ESR can skip signing entirely with
`xpinstall.signatures.required = false` in `about:config`. Release and Beta
cannot; the setting exists there but is ignored.

</details>

---

## Features

### Adding downloads

- **Paste a list of links**, one per line. Several links on one line are taken
  apart, brackets, quotes and punctuation around a link are left out, and a link
  listed twice is sent once. Lists longer than 50 are split
  automatically — Download Station rejects more than 50 URIs per call. Links the
  NAS confirmed are removed from the box; refused ones stay, marked and with the
  reason. A link whose outcome could not be established stays as well, so check
  the task list before sending that one again. After a timeout, a download sent
  to a chosen folder is confirmed only by a task in that folder. With the NAS's
  own default folder, the link alone decides.
- **Right-click any link** → *Download with Download Station*. Works on selected
  text as well, for sites that fake links with JavaScript, and picks out
  **every** link in a multi-line selection rather than just the first. On a mail
  address or a script link, the links in the selected text are offered instead.
  The menu remains available without website access. In that case, selected
  text can only be checked for links after clicking; ordinary text is ignored.
- **Torrent and NZB files** by their link — right-click it and the NAS fetches
  the file itself. Uploading one from the disk is not offered; see *No file
  upload* below for why.
- **Magnet links** can be intercepted automatically, so a click goes to the NAS
  instead of prompting for a torrent client, including links in embedded frames
  and SVG graphics on HTTP and HTTPS pages. Off by default; if website access
  is missing, the switch saves your choice and asks Firefox for permission.
  Approval activates capture automatically, even if the popup has closed.
  Local `file:` pages are outside its scope. A failed handoff shows a dismissible
  message on the page, with the reason if known and a copyable link. If delivery is unconfirmed, check
  Download Station before trying again. Only when capture is explicitly inactive
  does the message offer opening the link with another application; nothing is
  resent automatically. With capture off, loading a page does not wake the
  background to query capture status.
- **The list survives** a closed popup, so links can be collected across several
  visits. Cleared after a successful add, by *Clear list*, or when Firefox
  closes.
- **While adding**, the list is read-only and the add and clear-list buttons
  are disabled. Links can still be selected and copied. Editing is available
  again after the result is displayed, even if the popup was closed and
  reopened in the meantime; the downloads themselves can keep running.
- **Archive password** — optional field, sent as `unzip_password` with each task.
- **Clicked twice, added once.** A link picked on a page that is already on its
  way, or was added within the last three seconds, is not added again. One that
  failed can be sent again at once.
- **Web addresses containing a comma** are turned down with a reason rather than
  sent. The API separates links with commas, so one address would arrive as two.
  This holds for the list, a right-click and *Retry* — and the retry checks
  before it deletes the task it is replacing. In magnet links a comma is sent as
  `%2C`, which means the same there.

### Watching and managing

- **Filter buttons with live counts** — All, Active, Waiting, Failed, Paused,
  Finished — plus sorting and pagination at 10/25/50/100.
- **Per task:** pause, resume, retry, remove — 24×24 px targets, the minimum
  WCAG 2.2 sets for a pointer. **In bulk:** pause all, resume all, clear
  finished, delete all. Actions already in progress remain protected when the
  list refreshes, preventing overlapping commands on the same task. Bulk actions
  leave those tasks out and say how many. Retry checks the destination folder
  before it removes the failed task, and looks for the new one in the task list
  if the NAS does not answer.
- **Live progress**, transfer rates per task and total throughput. While an
  archive is unpacked the bar shows the extraction, not the already-full
  download. If only unpacking failed, the task says *Extraction failed* instead
  of *Failed*, and *Retry* unpacks the archive that is already there — see
  [Extracting again](#extracting-again-with-another-password).
- **Toolbar badge** with the number of running downloads.
- **Three tabs** — *Add*, *Tasks*, *Settings* — so the task list gets the popup's
  full height. The house icon on each tab picks which one the popup opens on.
  Returning to *Tasks* refreshes it once, including after the queue went idle.
- **A notification when the queue runs dry**, with what became of the downloads
  that were being watched: completed, failed, not extracted, paused.

Task results remain tied to the NAS that received the action. If the connection
changes while Resume is finishing, its follow-up monitoring cannot start on the
new NAS, even when only some tasks were resumed successfully.

### Under the hood

- **Readable errors.** Every documented API error code and all 26 failure reasons
  from the Web API guide's Appendix B are translated — "wrong archive password",
  "volume is full" instead of a bare number. If Download Station is missing or
  stopped, the message says so. Bulk actions name the downloads concerned.
- **API auto-discovery** via `SYNO.API.Info` (DSM 6 and 7+), capped at the
  versions this extension knows. If the NAS offers no compatible version, the
  extension reports that explicitly instead of attempting an unsupported one.
- **Adaptive polling.** A background check follows an added download to
  completion once a minute, then stops by itself.
- **Two-factor authentication** — enter the code once; the browser is registered
  as a trusted device, and background work reuses that token for as long as DSM
  accepts it.
- **Six languages** — English, German, Spanish, French, Brazilian Portuguese,
  Russian; follows the browser language.
- **Contrast measured, not eyeballed** — every colour checked against WCAG 2.1
  by calculation. See [Contrast](#contrast). The tabs carry real tab semantics
  and answer the arrow keys, and the popup reports the language it is actually
  showing.

---

## Requirements

| | |
|---|---|
| Firefox | **142 or newer** |
| NAS | DSM 6 or newer with the **Download Station** package installed |
| Account | A DSM account with Download Station access **and** read/write permission on the destination shared folder |

---

## Setting up the NAS account

Both of these are required — the first alone is not enough:

1. **Application access.** *Control Panel → User & Group → [user] →
   Applications* → allow **Download Station**.
2. **Folder permission.** *Control Panel → Shared Folder → [destination folder]
   → Permissions* → **Read/Write** for that user. Tasks are created with the
   permissions of the logged-in account, so without this you get error 403 even
   though the folder exists. For a sub-folder, make sure the permission applies
   to sub-folders too.

**Recommended:** a dedicated DSM account just for this extension — Download
Station access, write permission on exactly one folder, no admin rights.

<details>
<summary>Two-factor authentication (experimental)</summary>

When DSM asks for a code, the popup shows a field for it. That login also
registers this browser as a trusted device, and the returned token is reused from
then on, so background work does not prompt while DSM still accepts it. Revoke
the device in DSM and a code is asked for again. Changing the host, account or
password discards the token.

**Trade-off:** a stored device token is, by design, a standing bypass of the
second factor for this extension — anyone who can read the Firefox profile can
use it. Same exposure as the stored password, but worth knowing. DSM lists the
device under *Control Panel → Security → Account*, where the trust can be
revoked.

Signing out of the extension removes its stored credentials and device token.
To revoke the trusted device on the NAS as well, remove it in DSM.

</details>

---

## Settings

All settings live in the popup's **Settings** tab.

### Connection

| Field | Notes |
|---|---|
| Protocol | `https` (port 5001) or `http` (port 5000). Changing it changes the port too, as long as that is DSM's own |
| Host | IP, hostname or DDNS name of the NAS. A complete address such as `https://nas.local:5001/` can be pasted; it is divided into protocol, host and port. IPv6 accepts both `fd00::1` and `[fd00::1]`. **Not** `localhost` — that points at your own computer |
| Port | DSM web port. For a pasted `https://` or `http://` address without one, 443 or 80 |
| Username / Password | The DSM account from the section above |

Saved by its own button, not while typing. The Credentials block folds away on
save and stays however you leave it after that. An invalid host or port is
rejected before replacing the saved connection. Save failures are shown in the
affected settings section; failed option changes are restored or remain clearly
unsaved rather than silently appearing to have taken effect.

Firefox's website permission is separate from the DSM account permissions.
**Save and test connection** saves the entered details before testing access.
If permission is missing, this button, **Test** and two-factor submissions show
the access panel without opening Firefox's permission dialog.
When it is missing, a panel here names the NAS address, explains that access is
needed to sign in and manage downloads, and offers **Allow NAS access**. Clicking
it closes the toolbar popup for Firefox's own permission dialog. After allowing
access, reopen the extension to connect. In an extension tab, the interface stays
open and tests the connection after access is granted. Permission to access a
host is not limited to the DSM port.

### Downloads

| Option | Default | Notes |
|---|---|---|
| Default destination | *(empty)* | Browse saves a selected folder directly; manual edits use Save or Enter. See [Destination folder](#destination-folder) |
| Auto-capture magnet links | **off** | Your choice stays saved; capture is active only while Firefox allows access to HTTP and HTTPS websites |
| Enter archive password | **off** | Shows the archive-password field. Extraction itself is set in DSM — see [Automatic extraction](#automatic-extraction-happens-on-the-nas) |

### Notifications

| Option | Default | Notes |
|---|---|---|
| Notifications | **on** | Master switch, with three of its own below: downloads added / failed / finished |

### Tasks

| Option | Default | Notes |
|---|---|---|
| Task refresh interval | 10 s | 3 / 10 / 30 seconds, or manual. Periodic refresh runs only while tasks are active. Opening the Tasks tab refreshes once. For 30 seconds after an add, the list refreshes every 3 seconds whatever this says, *Manual only* included |
| Tasks per page | 10 | 10 / 25 / 50 / 100 |
| Sort tasks by | By status | Plus a drag-to-reorder status priority, by default Active → Failed → Waiting → Paused → Finished |

### Advanced options

| Option | Default | Notes |
|---|---|---|
| Keep session alive in background | **off** | See [HDD hibernation](#hdd-hibernation) |

**Start tab** is not among them: the house icon on each tab picks which one the
popup opens on, solid on the chosen one, *Add* by default. Within a browser
session the popup reopens on whichever tab you last used; the house takes over
again once Firefox has been closed.

---

## Things to know

### Destination folder

In *Settings*, leave the default destination empty to use the folder configured
on the NAS itself (*DSM → Download
Station → Settings → General*). Filled in, the value is a path that **starts with
the name of the shared folder and carries no leading slash** —
`downloads/series`, not `/downloads/series` and not `/volume1/downloads/series`.

The button beside the field normally reads *Browse…*. Selecting a folder in
its dialog saves the default immediately. If you edit the path in the field,
the same button changes to *Save*; click it or press Enter to apply the edit.
Returning to the stored value changes the button back to *Browse…*. Saving uses
the value entered at that moment; edits made while the save is finishing remain
an unsaved draft.

A path that cannot name a folder — one with backslashes, empty segments, `.` or
`..` — is refused when saving. If an earlier version stored such a path, the
setting says so, and downloads relying on it stop with the same hint until it is
corrected. Two errors point here as well — **406**, neither the NAS nor the
extension has a destination set, and **403**, the folder is missing or the
account cannot see it.

The *Add* tab shows the current destination as text in a compact row, with
*Browse…* beside it. The archive-password field stays below that row, leaving
the remaining height for the links. Open the dialog
to browse NAS shared folders and subfolders, enter a path, or return to the
saved default or the NAS default. The choice applies to the links being added
and does not change the default in Settings.

The dialog starts at the current folder. If File Station refuses that folder, the
shared folders are shown instead. Only shared folders the account can write to
are listed. A NAS that does not answer is reported without a second attempt. Closing the dialog or changing folders cancels the abandoned
listing so it does not continue fetching additional pages in the background.

Browsing requires File Station access for the configured DSM account, in
addition to permission to access the folders. The extension signs in to File
Station separately with the saved account, the first time you browse. If DSM
refuses that sign-in, it is not repeated: the existing Download Station session
is used instead, until Firefox restarts or the connection changes. Both are
signed out together.
No additional Firefox permissions are needed. If browsing is
unavailable, you can still enter a path or use a default folder. Downloading
into the selected folder requires write permission on the NAS.

### What notifications cannot be switched off

The three switches cover downloads: added, failed, finished. The closing notice
follows the *failed* switch when nothing but failures is left to report, or when
*finished* is off. **Sign-in failures**,
**destination folder problems** (errors 402, 403, 406, 407, plus 105 when the
account may not use Download Station) and **a wrong address** — one that
redirects, or where no DSM answers — get through regardless: they break *every*
download rather than one, and suppressed, a right-click would simply appear to do
nothing. A link the NAS could not fetch is not in that list; silencing those is
what the switches are for.

### HDD hibernation

*Keep session alive in background* pings the NAS every three minutes so the popup
can show "Connected" the instant it opens. The ping is skipped when the same
session reached the NAS within that time anyway, as the download watch and an
open popup do. That traffic can stop the NAS parking its disks, which is why it
ships **off**. With it off the extension signs in when needed and hands the
session back when it is done — though not always the moment the last download
finishes; see [Sessions on browser close](#sessions-on-browser-close) for the
cases that hold a session open.

After a failed popup connection test, new automatic sign-ins are blocked,
including those needed to add downloads. Use **Test** or **Save and test connection**
to retry; an existing session can still be used. **Retry** respects this block
before checking whether the NAS is awake or removing the old task.

### Automatic extraction happens on the NAS

The extension's *Enter archive password* option only reveals the
archive-password field and hands that password to the NAS. The extraction is
Download Station's own, and it has two levels — which is what makes it easy to
get wrong:

1. **The service**, enabled once for the whole NAS. Only an administrator can
   switch it on.
2. **Per account**, in *DSM → Download Station → Settings → Auto extract →
   Enable Auto extract for downloaded files*. Every user sets this for
   themselves, **it is off by default**, and this is the one that usually
   explains why nothing gets extracted.

Neither is reachable through the documented Web API for an ordinary account:
`SYNO.DownloadStation.Info`'s `getconfig` and `setserverconfig` need manager
privilege, and they cover the service, not the per-account switch. So the
extension names the setting instead of trying to change it — reconfiguring
someone's NAS is not what an add-on that sends links should be doing.

The archive password is a different matter. It travels with the task as
`unzip_password`, and **Download Station keeps it**: the password turns up in its
Password List afterwards and is tried on later archives. The extension does not
save the archive password in browser storage.

### Extracting again with another password

Downloading a file again only to unpack it takes time and leaves a second copy
named `(1)` on the NAS. So for a task that says *Extraction failed*, *Retry* opens
a dialog with a password field, and File Station unpacks the archive already in
the destination folder.

- The files go into a **subfolder named after the archive**. Files of the same
  name in that subfolder are replaced, nothing outside it is touched.
- Archives in several parts start from the first part, whichever part you picked.
- Afterwards the task is listed as *Finished*, together with those of the other
  parts, and *Clear finished* removes it like any other. **The archive itself
  stays.** DSM's own list goes on calling the task failed, because Download
  Station does not hear of what File Station unpacked.
- The dialog closes as soon as you confirm. The task shows the progress, and the
  result appears above the list, or as a notification if the popup is closed.
  After a wrong password, *Retry* asks for it again.
- Sometimes DSM only says that extracting failed, not that the password was wrong.
  The dialog opens then as well, and extracting again gives the exact reason.
- The same button helps after a full volume or an exceeded quota, once there is
  space again; the password may then stay empty.
- A damaged archive is the exception: there *Retry* downloads it again.

This needs File Station access and write permission on the destination folder. If
the NAS stops answering while it is unpacking, the extension says that the result
is open; check the destination folder before trying again.

### Where credentials are stored

Protocol, host, port, username, password and the saved default destination live in
`browser.storage.local` — this profile only, **not** synced, **not encrypted**.
Anyone who can read your Firefox profile can read them, which is why a dedicated
least-privilege DSM account is the recommendation.

For tasks that were [extracted again](#extracting-again-with-another-password),
their number and creation time are kept there too, without file names, until the
task is gone or another NAS or account is set up.

They have to persist: DSM sessions expire, and the extension signs in again on
its own when the poll alarm fires or you send a download from the context menu —
moments when nobody is there to type anything. Encrypting them would not help,
because the key would live in the same profile, and Firefox gives extensions no
access to its own password manager.

The following temporary data is cleared automatically:

| | Kept in | Gone when |
|---|---|---|
| Unsaved connection details | `storage.session` | Firefox closes |
| An unsaved destination folder | `storage.session` | Firefox closes |
| The unanswered links of an add in progress | `storage.session` | the add is over, or has been reported as interrupted |
| Destination chosen for pending links | `storage.session` | all links are added successfully, the list is cleared, the NAS or account changes, or Firefox closes |
| The pending link list | `storage.session` | Firefox closes |
| Connection diagnostic panel | `storage.session` | anything answers at that address again, or Firefox closes |
| Failed queued magnet-preference save | `storage.session` | the preference is saved successfully, settings are reset, or Firefox closes |
| The archive password | memory only, for this popup and any submission or extraction still running | the popup closes and whatever is in progress has finished |
| Which tasks are being extracted, and how far | `storage.session` | the extraction is over, or Firefox closes |

The drafts exist because Firefox closes the popup the moment you click anything
outside it — reaching for a password manager's toolbar button included.
Signing out or resetting clears the old connection draft in the background,
even if the popup closes during the operation. Newer connection edits from
another open view remain. Saving a destination also leaves a newer folder
draft from this or another view intact.

Nothing secret travels in a URL. The password and the session id go to the NAS in
the body of a POST request rather than in the query string — the task list
included, which is fetched every few seconds and would otherwise put a usable
session id into every one of those request lines. What the NAS's web server
writes down is its own configuration; keeping the values out of the URL is the
part this extension controls.

### A sleeping NAS

Four mechanisms, at different points and for different reasons.

**Ordinary requests.** With the disks parked the first request may be refused
outright or simply left hanging, and it can be half a minute before the NAS
answers at all. Rather than report that as a failure, a request times out after
8 seconds and is quietly tried again — four attempts in total, ten seconds
apart — showing nothing beyond "Connecting…" in the header. An answer that says *no* — wrong password, missing folder — is never
repeated and appears at once. The same goes for an address that redirects, which
usually means DSM wants HTTPS, and for one where something other than DSM
answers. Redirects are never followed, because the password or the session id
would go along.

A sign-in carrying a two-factor code is the exception: one attempt, 25 seconds,
and never repeated. A code is good for one use, and the NAS may have accepted it
with only the reply going missing — asking again would spend it a second time,
which DSM answers with "wrong code".

**Before an add, a wake check.** A create gets a single attempt, so adding starts
by knocking: a plain read with no session behind it, repeated in three-second
gaps for up to a minute until the NAS answers, then a couple of seconds for
Download Station to finish starting. A probe may be refused immediately or time
out after five seconds, so each knock costs little either way. One that never
answers is reported as unreachable after about a minute, with every link left in
the box. Changing the connection stops further wake checks for the old NAS and
releases the add queue when the current probe or wait finishes; the old download
is not sent automatically to the new NAS.

**Then the add itself.** One attempt, and by now the NAS should be awake. The
create gets 25 seconds plus 300 milliseconds per link in the batch. That is
sized for a Download Station that is busy rather than asleep; it is a budget,
not a guarantee that the answer arrives inside it. Firefox stops an extension's
background after 30 idle seconds, and waiting for the NAS counts as idle, so the
extension keeps it awake until the add is over. Should it be stopped all the
same, the next start reports how many links were confirmed and leaves the others
in the list to be checked. Nothing is resent.

**Afterwards, if the add went unanswered.** A browser network error cannot tell
us whether the request reached the NAS, and a missing or unreadable response does
not mean the download was refused. The task list is then asked what became of the
link: every task carries the URI it was created from, so one that is there counts
as added and leaves the link list. The NAS does not list a task the instant it
takes it, so the question is repeated every three seconds and dropped as soon as
every link is accounted for. The lookup uses a 15-second budget. Waiting for an
already-running sign-in or API discovery can extend the overall duration. A link
that never appears is reported for what those answers show: the NAS answered and
the link was not in its task list, so it can be sent again — or the NAS never
answered, so nothing could be established. Either way it waits in the list.
If the NAS refuses the task-list request, for example because the account lacks
permission, the lookup stops and shows that API error. Whether the add arrived
remains unknown. For a right-click or a captured magnet link, the notification
title says the download is unconfirmed and asks you to check Tasks; its body
gives the reason the lookup failed. A successful task-list check replaces any
earlier certificate error with the result of that check.

### No file upload

Local `.torrent` and `.nzb` file uploads are not supported. Send a direct link
instead so Download Station can fetch the file itself — through the right-click
menu, or by pasting the link into the Links list.

There used to be a button for it. Two things stand in its way, and the second
one decides it.

The file dialog takes the focus, so Firefox closes the popup — and the script
that was to read the chosen file closes with it. Pressing the button did
nothing at all: no upload, no message, nothing on the NAS. A window of its own
survives that.

What it then runs into is the NAS. On the DSM 7 installation this was tested
against, the documented upload — `SYNO.DownloadStation.Task` create with a file —
answered with error 101, "invalid parameter", in every shape that was tried.
DSM's own interface uses `SYNO.DownloadStation2.Task` instead, and that endpoint
checks the session before it parses the upload: the session id has to travel in
the URL, where the NAS can record it in its web server log. Keeping session ids
out of URLs is why every other request here is a POST, and one upload is not
worth undoing it.

The link route has neither problem, so that is the one the popup points at.
Reads and repeatable task actions still retry temporary network failures.

### Contrast

Colours are verified by calculation against WCAG 2.1, with translucent fills
composited over their real background first — 41 pairs, covering every text,
icon, control outline and status colour the popup draws. Small type (4.5:1) and
control outlines (3:1) both clear their thresholds.

Six values sit below 3:1 on purpose. WCAG asks for that ratio on what is needed
to *identify* a control, not on every line: the header separator is decoration,
and the card, section and credentials borders only group — a stronger one turns
the task list into a table, and the section is identified by its title and
chevron, both above 7:1. The two grooves are the other case. Making a recess
lighter stops it being a recess: what matters is the scrollbar thumb against its
groove (5.5:1) and the progress fill against its own (9.9:1), and where the
progress bar ends is printed as a percentage beside it anyway.

### Sessions on browser close

Sessions are released when the connection details change, and when polling
finishes with keepalive off — but not while the popup is open, and not while an
add, a resume or an extraction is still running. The session those hold on to is kept, and
closing the popup afterwards does not release it either: nothing goes looking
for it again. A Manifest V3 extension cannot reliably run code as the browser
shuts down, so a session still open at that moment — for any of these reasons —
stays open until DSM times it out.

### Website permissions and NAS access

The manifest declares `host_permissions` as `*://*/*` because the NAS address
can be any HTTP or HTTPS host. This declaration does not replace checking what
Firefox currently allows: website access can be withheld or revoked. Before a
NAS request, the extension checks the permission and reports missing access
separately from network and certificate failures. Automatic work stops at that
point without prompting or retrying. **Test**, **Save and test connection** and
two-factor submissions check access and show the panel when it is missing.
Save new connection details first, then use **Allow NAS access** under
**Settings → Connection** to request access to the saved NAS host.
**Allow NAS access** closes the toolbar popup
for Firefox's permission dialog; after allowing access, reopen the extension
to connect. An existing broad website grant also covers the NAS host.

The NAS permission message explains why access is needed: signing in, sending
downloads and managing tasks. A hint beside the magnet capture option explains
its separate need for access to HTTP and HTTPS websites. Notifications about
missing NAS access keep the explanation short and point to **Settings →
Connection**, where the full reason and NAS address are shown.

A right-click download reporting missing NAS access opens **Settings →
Connection** automatically, whether you chose a link or selected text. Firefox
opens the extension popup where possible; otherwise the same interface opens
in a browser tab. Click **Allow NAS access** to grant permission. Reopen the
popup to connect; in a tab, the connection is tested directly. If the download's
outcome was unconfirmed, check the task list
before sending it again: permission can be revoked after a request was sent.
When another attempt is needed, send it from the context menu. The extension
does not resend that download or add it to the existing Links list.

With the popup and an extension tab open at the same time, a connection test
stays bound to the connection it was started for. A NAS change in the other
interface cannot send an old two-factor code to the new NAS. Repeated Enter
presses while a two-factor submission is pending do not submit that code twice,
and a delayed refusal cannot override access that has since been granted.
A successful sign-in in either view also takes precedence over an older
connection-test failure in the other. A newer failed test likewise takes
precedence over a successful reply from an older test.
Starting a two-factor submission also stops an older ordinary test that is still
waiting to send, so it cannot add a sign-in without the code.

Automatic magnet capture needs access to HTTP and HTTPS websites because a
magnet link can appear on any of them. Enabling its switch saves your choice
and requests any missing access directly from Firefox. The toolbar popup closes
while the permission decision is pending; an existing extension tab stays open.
If another extension window is still saving a connection, the background keeps
the magnet preference queued and the toolbar popup can close for the prompt.
If that queued save fails, its error appears in the red magnet panel when the
popup is opened again; it does not produce a system notification. A permission
change does not dismiss a save error. **Retry** repeats the choice that failed,
including switching capture off.
Approval activates capture automatically, including after the popup has closed.
Pages already open when access was granted may need to be reloaded before
capture works there.
If access is already allowed, capture starts directly and the popup stays open.
Declining leaves the preference on but capture inactive. A red panel immediately
above the switch under **Settings → Downloads** explains this and offers
**Allow website access** to try again. Missing access for this optional feature
does not trigger a system notification. The content script's
`matches` contains `http://*/*` and `https://*/*`; local `file:` pages are not
included. It responds only to user clicks, and with magnet capture off — the
default — it does not intercept links.

Website access can be changed in Firefox's extension permissions. After
revoking NAS access, test the connection to see the permission panel and grant
access again there. After revoking access needed by magnet capture, grant it
again using **Allow website access** above the switch.
Revocation stops capture even if the popup is closed, but keeps your preference.
Granting access again resumes capture automatically while the option remains on.

`webRequest`, new in 1.1.4, is there to name one failure properly. `fetch`
rejects every network failure with the same opaque `TypeError`, so a certificate
the browser refuses is indistinguishable from a NAS that is asleep; both were
reported as *the NAS did not respond* and retried for thirty seconds, which could
not change the answer. `webRequest.onErrorOccurred` is the only Firefox API that
names the real reason. Two events are watched, and neither is used for anything
else: `onErrorOccurred` for the reason, and `onBeforeRequest` for the request id
alone — the id is what ties a reason to the request that met it, and it can only
be learnt while the request is starting. Both listeners observe and never block;
their patterns come from the addresses this extension requests itself; and an
event counts only when it belongs to no tab, matches an address in flight right
then, and — where Firefox names the page that triggered it — names this
extension. That name is not always given, so its absence is no reason to discard
the event; a tab always identifies itself, and the NAS interface open in a tab of
your own is ignored on that alone.

Firefox's explanation can arrive shortly after the request has failed. The
extension waits up to half a second for it and continues as soon as it arrives.
A request whose id is known is answered by that id or not at all; where no id
was learnt, the address and the timing decide, and where two of this extension's
requests to one address overlap, the general message stands rather than a guess.

Two things are read as a certificate problem: the security-layer error names
Firefox states symbolically (`SEC_ERROR_…`, `SSL_ERROR_…`, `MOZILLA_PKIX_ERROR_…`),
and — over HTTPS only — an error given as a translated sentence rather than a
symbolic name. The second uses the observed format of Firefox's error messages
without matching translated wording; Mozilla documents `details.error` as
internal and promises nothing about it between versions, so the classification
may be imperfect if Firefox reports a different format. Anything not recognised
keeps the general message.

### Where a refused connection is explained

A notification shows one line and cuts off the rest, which is exactly where the
browser's own explanation used to disappear. So the notification says only that
the secure connection failed and where to read the rest, and the whole of it —
the address, Firefox's wording and what to check — stands above the connection
fields in **Settings → Connection**, wraps rather than truncates, and can be
selected and copied.

It is kept there: closing and reopening the popup does not lose it, and the
attempts that follow a refused certificate usually come back as a NAS that did
not answer, which would otherwise take the one thing you can act on with them.
Once that happens the panel says so — *last attempt: the NAS did not respond* —
and names Firefox's wording as the last precise reason rather than as a fresh
verdict. It goes as soon as anything answers at that address again, whatever the
answer. Delayed processing of an earlier failure cannot bring that explanation
back after a successful response.

There is one of these, and it belongs to the address you have configured. A
failure arriving from a NAS you have since switched away from is not recorded:
it would take the place of the one about the NAS you are actually using, and
that one would then be shown nowhere at all. Pressing **Test** or **Save and
test connection** unfolds the section and puts it in front of you; a failure in
the background leaves it to be found.

### What leaves the browser

Your DSM user name, password and two-factor code, archive passwords, and the
links you hand over are sent to the NAS you configured — and nowhere else. There is no telemetry, no
analytics and no third-party endpoint, and nothing reaches the author. Mozilla
counts a transmission of that kind as data collection, so `manifest.json`
declares `authenticationInfo` for the credentials and `websiteContent` for the
links — that category covers the text and links on a page, which is what a
chosen link target is. The address of the page you are on, the referrer and your
history are never part of it. That list of categories is fixed and has no way to
say *only to your own NAS*, which is why it is said here.

---

## Project layout

```
manifest.json          Extension manifest (Manifest V3, Firefox)
LICENSE                Mozilla Public License 2.0
CHANGELOG.md           Release history
actions.js             Message names, defaults and link recognition shared by
                       popup and background
background.js          API calls, session handling, context menu, alarms
content.js             Magnet-link click interceptor
_locales/<lang>/       Translations (en, de, es, fr, pt_BR, ru)
popup/
  popup.html           Popup markup (Add / Tasks / Settings tabs)
  popup.js             Popup logic
  popup.css            Styles (CSS custom properties, Firefox panel look)
icons/                 Extension icons
fonts/                 Outfit (bundled, no external requests) and its OFL.txt
tests/                 Regression and Firefox UI tests (development only)
package.json           Development check commands and dependencies
package-lock.json      Locked development dependencies
web-ext.config.cjs     Firefox lint and package exclusions
```

The extension itself is under the Mozilla Public License 2.0 (`LICENSE`). The
bundled Outfit webfont is not: it is © 2021 The Outfit Project Authors under the
SIL Open Font License 1.1, whose full text ships beside it as `fonts/OFL.txt`.
The OFL asks for exactly that whenever the font travels with something else.

No build step: extension scripts ship as written. For AMO, package
`manifest.json`, `actions.js`, `background.js`, `content.js`, `LICENSE`,
`README.md`, `CHANGELOG.md`, and the
`popup`, `_locales`, `icons` and `fonts` directories, with `manifest.json` at the
archive root. Tests and submission notes are not part of the extension.

Development checks require **Node.js 22.12 or newer**, npm and an installed
Firefox. Install the locked development dependencies once, then run:

```sh
npm ci
npm test
npm run lint
npm run test:firefox
```

`npm test` runs the regression suites with simulated browser storage, popup
controls and NAS responses. `npm run lint` checks the extension with Mozilla's
`web-ext`, including compatibility with the Firefox minimum version declared
in the manifest. `npm run test:firefox` launches an isolated Firefox session,
loads the extension temporarily and exercises it against a local simulated NAS.
Set `FIREFOX_BIN` to the Firefox executable if it is not found automatically.
`npm run check` runs all three checks in order. The tests do not require real
NAS credentials; installing dependencies requires registry access.

The npm dependencies are development tools only. The add-on itself still ships
as source without a build step or runtime dependencies. The release ZIP contains
the 22 files described above; exclude `node_modules`, tests, package files,
tool configuration and submission notes.

Temporary add-on tests do not verify a real NAS or signed-package installation.
Test the packaged extension in Firefox with a NAS before publishing a release.

For 1.1.7, test both a fresh installation and an update from 1.1.6.
Check the state Firefox actually grants on installation; temporary add-on
loading alone is not a substitute for testing the signed package. With NAS
access withheld or revoked, automatic requests must show the permission error
without a prompt or repeated NAS requests. Check that **Allow NAS access**
closes the toolbar popup and exposes Firefox's own permission dialog. Grant
access, then reopen the popup and confirm the connection works. Check that
**Test**, **Save and test connection** and two-factor submissions show missing
access without a dialog, and that saving retains the entered connection first.
Test the extension-tab flow too.
Deny, grant and revoke website access for automatic magnet capture separately.
With access missing, its switch must request permission directly and close the
toolbar popup while a decision is pending. Approval must activate capture without
reopening the popup or using the switch again. Refusal and revocation must leave
the switch on but capture inactive, with a red panel above it and no system
notification. Its **Allow website access** button must restore capture after
approval. With access already granted, enabling capture must keep the toolbar
popup open. An existing extension tab must stay open throughout.
After permission is granted, a NAS with a mismatched certificate must still
show Firefox's certificate reason rather than the permission error.

Also try right-click downloads of both a link and selected text without NAS
access. Check that the connection panel opens in the popup, and that the same
interface opens in a tab when Firefox cannot open the popup. Granting access
and then reopening the popup, or granting it in a tab, must connect without
resending the download or changing an existing Links list. A download stopped
before sending should work when sent again from
the context menu. If access is revoked during a request and the outcome is
unconfirmed, the instruction to check the task list must remain visible.

Keep a popup and extension tab open together and change the NAS in one while
a test or two-factor submission is pending in the other. The old attempt must
not use the new NAS. Also press Enter twice while an OTP submission is pending,
and check that a delayed access-check result cannot block a newer grant.

**APIs used:** `SYNO.API.Info` (discovery) · `SYNO.API.Auth` (login incl.
`otp_code` and device token, logout; one session each for Download Station and
File Station) · `SYNO.DownloadStation.Task` (list, create,
pause, resume, delete) · `SYNO.FileStation.List` (shared folders and subfolders
when browsing destinations, and finding an archive to extract again) ·
`SYNO.FileStation.Extract` (only when extracting again). Total throughput is added up from the task list rather than asked
for separately, which is one fewer request per refresh.

Reference: [Synology Download Station Web API guide](https://global.download.synology.com/download/Document/Software/DeveloperGuide/Package/DownloadStation/All/enu/Synology_Download_Station_Web_API.pdf)
