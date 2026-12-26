# AMO submission — version 1.1.7 (prepared, not published)

Working document for the upload at
[addons.mozilla.org](https://addons.mozilla.org/developers/addon/synology-download-manager/versions/submit/).
Not part of the extension package.

Release date: **2026-12-26**. Upload `synology-download-station-manager-1.1.7.zip`.
The source is tagged `v1.1.7`; the upload itself is done by hand.

**Before uploading:** leave the **support email empty**; AMO exposes it through
the public, unauthenticated API.

## Release notes — 1.1.7

English and German only. AMO falls back to the default locale for the other
languages; the extension interface remains available in all six languages.

### English

```
Security

- Internal messages are accepted only with a verified sender and valid content. The script on web pages can only query magnet capture and hand over magnet links.

Added

- Choose the destination folder for each add: browse the NAS's shared folders or enter a path. Settings offers the same for the default folder. Browsing needs File Station access, but no additional Firefox permissions.
- If only unpacking an archive failed, the task says Extraction failed. Retry then asks for the archive password, and the NAS unpacks the archive it already has instead of downloading it again. This needs File Station access.
- Paste a complete NAS address into Host, and protocol and port are filled in.

Fixed

- Long link lists are added completely, even if the NAS takes more than 30 seconds to answer.
- Links clicked or listed twice are added only once.
- Links in brackets or quotes, links followed by punctuation and several links on one line are recognised. Magnet links may contain commas.
- Error messages say what to check, for example if an address redirects, Download Station is not running or a password has expired.
- Sessions that end after a network change are renewed, and switching to another NAS takes effect at once.
- Notifications about failed downloads follow their own switch.
- Bulk actions such as Pause all leave out tasks that are still busy and say how many.
- Invalid NAS addresses and folder paths are refused before saving.
- If a magnet link cannot be handed over, the page shows a message with a copyable link.
- Tasks refreshes every time it is opened, and an open popup stays signed in.
- Progress shows 100 % only once everything has been downloaded.

Changed

- With magnet capture off, web pages cause no background activity.
- Transfer speeds use the number format of the interface language.
```

### Deutsch

```
Sicherheit

- Interne Nachrichten gelten nur mit geprüftem Absender und Inhalt. Das Skript auf Webseiten kann nur die Magnet-Übernahme abfragen und Magnet-Links übergeben.

Hinzugefügt

- Zielordner bei jedem Hinzufügen wählen: freigegebene NAS-Ordner durchsuchen oder einen Pfad eingeben. In den Einstellungen geht das auch für den Standardordner. Durchsuchen braucht Zugriff auf File Station, aber keine zusätzlichen Firefox-Berechtigungen.
- Scheitert nur das Entpacken eines Archivs, steht an der Aufgabe „Entpacken fehlgeschlagen“. Beim Wiederholen fragt die Erweiterung nach dem Archiv-Passwort, und die NAS entpackt das vorhandene Archiv, statt es neu herunterzuladen. Das braucht Zugriff auf File Station.
- Vollständige NAS-Adresse bei Host einfügen: Protokoll und Port werden ausgefüllt.

Behoben

- Lange Linklisten werden vollständig hinzugefügt, auch wenn die NAS über 30 Sekunden braucht.
- Doppelt angeklickte oder doppelt eingetragene Links werden nur einmal hinzugefügt.
- Links in Klammern oder Anführungszeichen, vor Satzzeichen und mehrere pro Zeile werden erkannt. Magnet-Links dürfen Kommas enthalten.
- Fehlermeldungen sagen, was zu prüfen ist, etwa wenn eine Adresse umleitet, Download Station nicht läuft oder ein Passwort abgelaufen ist.
- Nach einem Netzwechsel meldet sich die Erweiterung selbst neu an, und ein NAS-Wechsel gilt sofort.
- Meldungen über fehlgeschlagene Downloads folgen ihrem eigenen Schalter.
- Sammelaktionen wie „Alle pausieren“ lassen noch beschäftigte Aufgaben aus und nennen ihre Anzahl.
- Ungültige NAS-Adressen und Ordnerpfade werden nicht gespeichert.
- Lässt sich ein Magnet-Link nicht übergeben, zeigt die Webseite eine Meldung mit kopierbarem Link.
- Aufgaben wird bei jedem Öffnen aktualisiert, und ein offenes Popup bleibt angemeldet.
- Der Fortschritt zeigt 100 % erst, wenn alles heruntergeladen ist.

Geändert

- Ohne Magnet-Übernahme verursachen Webseiten keine Hintergrundaktivität.
- Geschwindigkeiten folgen dem Zahlenformat der Sprache.
```

## Notes to reviewer — 1.1.7

English, one field, plain text.

```
Controls the configured Synology Download Station via its Web API.

RELEASE
1.1.7 adds per-download destinations, folder browsing and unpacking an archive again with another password. Fixes cover long and repeated adds, link recognition, error messages, overlapping task actions, save failures and failed magnet handoffs.

BACKGROUND
While an add or an extraction runs, runtime.getPlatformInfo() is called every 10 seconds so the event page is not stopped before the NAS answers; its result is unused. storage.session notes the open links of a running add, so an interrupted one can be reported.

SOURCE
No build step: the ZIP contains 20 runtime source/asset files plus README.md and CHANGELOG.md. MPL-2.0; extension ID unchanged. No remote scripts or runtime dependencies. Outfit is bundled with fonts/OFL.txt. npm tools, tests, lockfile and tool configuration are excluded from the ZIP.
github.com/alexandermayzel/Synology-Download-Station-Manager

FILE STATION
Browsing uses SYNO.FileStation.List on the configured NAS: writable shares and their subfolders. As Synology requires, it signs in separately with session=FileStation and the saved account; if DSM refuses that once, the Download Station session is used. Both are signed out together. Names are rendered as text. Manual paths work without File Station. No Firefox permissions were added.
Extract again: only on the user's click, SYNO.FileStation.Extract unpacks the task's archive into a subfolder beside it. The task is then listed as finished; its ID and creation time are kept in storage.local for that. The password goes only to the NAS and is kept in the popup's memory, never in storage.

DESTINATION
DownloadStation.Task.create receives the chosen destination; NAS default omits it. Per-add choices do not change saved settings. Their storage.session drafts are tied to NAS and account. Paths are validated before saving and sending.

MESSAGE BOUNDARIES
Runtime messages validate sender and payload. Content scripts may query capture and submit magnet links, not change settings or manage tasks. Failed handoffs show text in an isolated, dismissible page notice (closed shadow root) with a copyable link. Uncertain delivery is not repeated automatically.

DATA
Credentials, selected links, destination and archive password go only to the configured NAS. Credentials and the saved default remain in storage.local. Passwords/session IDs use POST bodies; redirects are never followed. No telemetry or developer endpoint. Required data categories remain authenticationInfo and websiteContent.

TESTING
Regression suites: 486/486 passing. web-ext lint: no errors, warnings or notices. Firefox 162: 12/12 UI checks passing with a temporary add-on and a local simulated NAS.
```

## Checklist — 1.1.7

The 1.1.6 preparation notes below are retained for history; use only the 1.1.7
fields above for this submission.

- [x] `manifest.json` version is `1.1.7`
- [x] `CHANGELOG.md` 1.1.7 release date set (2026-12-26)
- [x] English, German and reviewer fields checked against the 3,000-character
      limit, including CRLF line endings and a copied final newline
- [x] Updated regression suites after all review fixes: 486/486 passing
- [x] `npm run lint`: no errors, warnings or notices
- [x] `npm run test:firefox`: 12/12 UI checks passing in Firefox 162 with a temporary
      add-on and a local simulated NAS; no JavaScript errors observed
- [x] Idle background in Firefox 162 with a simulated NAS: an add answered after
      36 seconds completes with the popup closed; an add cut off on purpose is
      reported with 50 links confirmed and 10 to check, popup open or closed;
      an open popup is recognised after the background was stopped. Extracting
      an archive for 42 seconds with the popup closed ends with one message, the
      result, although the background check ran in between
- [x] Browser smoke test in headless Edge with simulated NAS responses: Add
      defaults, custom path, shared folders, subfolders, selection and Cancel;
      screenshots checked and no JavaScript errors observed
- [x] Compact Add layout checked with password shown/hidden, a custom and long
      Unicode destination, collapsed sections, smaller windows and error messages;
      six languages, matching Browse/Clear buttons, 19 screenshots, no script errors
- [x] Dynamic Settings button checked in headless Edge: six languages, direct
      folder saving, manual Save, Enter and Cancel; 13 screenshots, no script errors
- [x] Rebuilt `synology-download-station-manager-1.1.7.zip` after the review fixes;
      all 22 files match source SHA-256 hashes, manifest version 1.1.7
      is at archive root and development files are excluded. Prior ZIP preserved.
- [ ] **First on a real NAS:** open the folder browser. It signs in separately
      with `session=FileStation`, as Synology's guide asks; the simulated NAS
      cannot show how this DSM version responds. With two-factor sign-in, the
      trusted device must be accepted without another code
- [ ] Right after browsing folders, add a download and refresh the task list:
      both sessions work side by side
- [ ] Double-click a magnet link and send the same link twice by right-click:
      one task each. Add one magnet link with a comma in its name
- [ ] Enter `http://` and port 5000 on a NAS that redirects HTTP to HTTPS: the
      message names HTTPS at once. Enter the router's address: no DSM answers
- [ ] Paste the DSM address from the browser into Host, save and connect
- [ ] Switch *Downloads finished* off and *Downloads failed* on, then let a
      download fail: it is reported
- [ ] Let an archive fail on a wrong password: the task says *Extraction failed*.
      *Retry* closes the dialog at once and the task shows the progress. Another
      wrong password is reported above the list; with the right
      one the files are in a subfolder named after the archive, the task is
      listed as finished, also after restarting Firefox,
      the archive is still there and no copy named `(1)` was downloaded
- [ ] The same with an archive in several parts, started from a later part: the
      tasks of all parts are listed as finished
- [ ] Keep Firefox in the background while extracting for more than a minute: only
      the result is announced, not the earlier failure
- [ ] The same with an account without File Station access: the message names it
- [ ] Stop Download Station in the Package Center and press *Test*: the message
      names Download Station
- [ ] Test in Firefox with a real NAS: saved default, explicit NAS default and
      a custom destination; confirm the saved default is unchanged by per-add choices
- [ ] Browse shares and nested folders, including Unicode names and a folder
      containing more than one page of subfolders; verify Back/Up and Cancel
- [ ] In Settings, verify Browse saves a selected default directly and manual
      path edits change the same button to Save; check Enter and clearing the path
- [ ] Deny File Station access or folder permission: show the error and retain
      manual path entry and the default-destination options
- [ ] Add more than 50 links and retry refused links; confirm the chosen target
      remains consistent and successful links are not sent twice
- [ ] Close and reopen the popup with pending links; verify the destination
      draft survives a corrected password, then clears on success, Clear list and
      a different NAS or account
- [ ] Change the NAS/account while folder loading is pending; old folder
      results and selections must not be used for the new connection
- [ ] Pause one task and immediately use Pause all: the others pause and the
      skipped task is counted in the message
- [ ] Store listing updated from `AMO-BESCHREIBUNG.md` (six languages)
- [ ] Verify keyboard navigation, focus return and six-language layout in Firefox
- [ ] Test a signed fresh installation and update from 1.1.6, preserving existing
      settings and the NAS/magnet permission behavior
- [x] Owner's Firefox/NAS tests successful before providing the release
- [ ] Release notes and reviewer field pasted only when submission is requested
- [ ] AMO data declarations match the manifest; support email remains empty

---

# AMO submission — version 1.1.6 (unreleased)

Working document for the upload at
[addons.mozilla.org](https://addons.mozilla.org/developers/addon/synology-download-manager/versions/submit/).
Not part of the extension package.

Upload `synology-download-station-manager-1.1.6.zip` after the checks below pass.
Version 1.1.4 was uploaded; 1.1.5 rolls back to the 1.1.3 implementation.
This release restores the 1.1.4 improvements and adds explicit handling of
Firefox website permissions.

**Before uploading:** leave the **support email empty**; AMO exposes it through
the public, unauthenticated API.

## Release notes

English and German only. AMO falls back to the default locale for the other
languages; the extension interface remains available in all six languages.

### English

```
Firefox website permissions

• Missing or revoked NAS access has its own message and Allow NAS access button under Settings → Connection. The message explains why access is needed. The button closes the toolbar popup for Firefox's permission dialog; reopen the extension after granting access. An extension tab stays open and tests the connection directly.
• Test, Save and test connection and two-factor submissions check access without prompting. Saving keeps the entered connection first. Automatic requests also stop without prompting or retrying missing access; permission failures are distinct from network and certificate failures.
• Right-click downloads remain available without access to the source page. Selected text is checked for links when clicked; ordinary text is ignored. Missing NAS access opens Connection in the popup, or an extension tab if necessary. Nothing is resent automatically; check Tasks before retrying an unconfirmed download.
• The magnet switch saves your choice and requests HTTP/HTTPS access directly. The popup closes for a pending prompt; approval activates capture. Refusal or revocation keeps the preference on but capture inactive. A red panel above the switch offers another permission request, without a system notification. Pages already open may need reloading after approval. Local file pages are excluded.

Fixed

• Inline errors share a red frame, including rejected two-factor codes. Option switches no longer shift popup contents out of view.
• Tests, two-factor codes, task retries and wake checks stay with their connection. Later refusals cannot erase an earlier unconfirmed task result; Retry keeps the link if deletion remains uncertain. Task errors name their source after a NAS change, including already displayed errors.
• Repeated Enter cannot duplicate a two-factor submission. Older connection replies cannot replace a newer test result in another view. Sign-outs and resets clear old drafts even after closing the popup, while preserving newer edits. Delayed refusals cannot override new grants; permission changes do not hide magnet-save errors.
• The sort-direction selector has an accessible name. Spanish and Brazilian Portuguese NAS-permission messages are clearer.

Restored after the 1.1.5 rollback

• The certificate diagnostics and fixes from 1.1.4 return. When Firefox provides an attributable certificate error, its complete explanation appears under Settings → Connection and survives reopening the popup. Both test buttons unfold the section.
• Pausing seeding torrents, magnet links in embedded frames and SVG graphics, IPv6 NAS addresses, retained links when Retry cannot finish, background monitoring and keyboard-focus fixes are included again.
• Data declarations cover credentials and selected links sent only to the configured NAS. No telemetry or third-party recipient.
```

### Deutsch

```
Website-Berechtigungen in Firefox

• Fehlender oder entzogener NAS-Zugriff wird unter Einstellungen, Verbindung erklärt. NAS-Zugriff erlauben schließt das Popup für die Firefox-Abfrage; öffne die Erweiterung danach erneut. Ein Erweiterungstab bleibt offen und testet direkt.
• Test, Speichern und testen sowie Zwei-Faktor-Anmeldungen prüfen den Zugriff ohne Abfrage. Speichern behält die Eingaben. Automatische Anfragen stoppen ebenso ohne Abfrage oder Wiederholung; Berechtigungsfehler sind von Netzwerk- und Zertifikatsfehlern unterschieden.
• Rechtsklick-Downloads bleiben ohne Zugriff auf die Quellseite verfügbar. Markierter Text wird beim Klick auf Links geprüft, gewöhnlicher ignoriert. Fehlt der NAS-Zugriff, öffnet sich Verbindung im Popup, ersatzweise im Tab. Nichts wird automatisch erneut gesendet; prüfe unbestätigte Downloads in der Aufgabenliste.
• Der Magnet-Schalter speichert deine Wahl und fragt HTTP/HTTPS-Zugriff an. Das Popup schließt für die Abfrage; Zustimmung aktiviert die Übernahme. Bei Ablehnung oder Entzug bleibt die Option an, die Übernahme aber inaktiv. Ein roter Bereich über dem Schalter bietet sie erneut an, ohne Systembenachrichtigung. Offene Seiten eventuell neu laden. Lokale Dateiseiten sind ausgeschlossen.

Behoben

• Fehlermeldungen sind rot umrahmt, auch falsche Zwei-Faktor-Codes. Optionsschalter verschieben den Fensterinhalt nicht mehr.
• Tests, Zwei-Faktor-Codes, Aufgaben- und Weckversuche bleiben bei ihrer Verbindung. Eine unbestätigte Aktion bleibt das auch nach späteren Fehlern. Bei unbestätigter Löschung bleibt der Link erhalten. Aufgabenfehler nennen nach einem NAS-Wechsel ihre Herkunft.
• Enter sendet Codes nicht doppelt. Alte Verbindungsantworten verdrängen kein neueres Testergebnis einer anderen Ansicht. Abmelden und Reset löschen alte Entwürfe auch nach Popup-Schluss, behalten neuere Eingaben. Alte Ablehnungen überschreiben keine Freigabe; Berechtigungsänderungen verbergen keine Magnet-Speicherfehler.
• Die Sortierrichtung hat eine Beschriftung für Screenreader. Spanische und portugiesische NAS-Zugriffsmeldungen sind präziser.

Wieder enthalten nach dem Rollback 1.1.5

• Zertifikatsdiagnose und Korrekturen aus 1.1.4 sind zurück. Bei einem zuordenbaren Zertifikatsfehler steht die vollständige Firefox-Erklärung unter Einstellungen, Verbindung, auch nach erneutem Öffnen. Beide Testschaltflächen öffnen den Bereich.
• Ebenso: Pausieren seedender Torrents, Magnet-Links in Frames und SVG-Grafiken, IPv6-Adressen, behaltene Links bei unvollständigem Wiederholen sowie Korrekturen an Überwachung und Tastaturfokus.
• Zugangsdaten und ausgewählte Links gehen ausschließlich an die eingerichtete NAS. Keine Telemetrie, keine Dritten.
```

## Notes to reviewer

English, one field, plain text.

```
Controls the configured Synology Download Station via its Web API.

RELEASE
1.1.6 restores 1.1.4 after the 1.1.5 rollback to 1.1.3, adding host-permission handling.

SOURCE
No build: ZIP is source. MPL-2.0, own ID. No eval(), new Function(), innerHTML, remote scripts or third-party libraries. Outfit bundled with fonts/OFL.txt.
github.com/alexandermayzel/Synology-Download-Station-Manager, intended tag v1.1.6
CSP: MV3 default minus upgrade-insecure-requests, which would block plain-HTTP NAS access.

PERMISSIONS
host_permissions is *://*/* for a configurable NAS. Requests check permissions.contains before dispatch. Test/Save/OTP only check; Save retains details first. Allow NAS access requests the saved scheme/host (all ports), closing the toolbar popup; reopen to connect. Extension tabs stay open and test.

Context-menu visibility uses context types when page access is missing; link/selection contents are validated on click. Missing NAS access opens Connection (popup or fallback tab). Nothing is resent; check Tasks for uncertain outcomes.

Tests, OTP, task retries and wake checks keep their connection. Guards prevent duplicate OTP sends and stale replies replacing newer logins or drafts. Failed task retries retain prior uncertainty and task errors retain their source.

Magnet capture defaults off. Its preference survives refusal/revocation; capture requires HTTP/HTTPS access. The switch prompts directly and closes a popup while pending. Missing access gets an inline retry panel, no system notification. Already-open pages may need reloading after approval. content_scripts covers HTTP/HTTPS in all frames; only trusted magnet clicks while active are intercepted. A failed queued preference save stays in storage.session until saved, reset or browser close.

webRequest: two non-blocking listeners observe its own NAS requests. onBeforeRequest supplies requestId; onErrorOccurred supplies the reason. Events require tabId -1, an extension originUrl if present, and an address in flight. No page traffic is recorded.

storage.session holds lastTransportError (last event), transportWatch (patterns), connectionProblem (address's failure, cleared once it answers). Records end with the browser session; no query strings, credentials or page content. Certificate classification accepts SEC_ERROR_, SSL_ERROR_, MOZILLA_PKIX_ERROR_ or, over HTTPS, prose instead of a symbolic name. It uses shape, never language; Firefox's original explanation is quoted.

DATA
Required: authenticationInfo and websiteContent. DSM username, password, two-factor code, selected links, destination and archive password go only to the configured NAS. No telemetry, developer endpoint, page address, referrer or history. Credentials: storage.local. Requests use redirect error; passwords and session IDs in POST bodies.

TESTING
Automated: 332/332 tests; verification: 335 OK / 0 errors. Signed Firefox/NAS checks are pending.
```

## Checklist — 1.1.6 (unreleased)

Release notes and notes to reviewer above are prepared for 1.1.6.
The published 1.1.4 history remains in CHANGELOG.md.

- [x] `manifest.json` version is `1.1.6`
- [x] `CHANGELOG.md` 1.1.6 release date set (2026-09-23)
- [x] Release notes and notes to reviewer fields each remain below 3,000 characters
- [x] Regression tests: 332/332 pass; verification: 335 OK / 0 errors
- [x] Package rebuilt and verified after the last extension edit
- [ ] Test the signed package in Firefox: fresh installation and update from 1.1.5
- [ ] With NAS access withheld or revoked, automatic work reports missing access
      without a permission prompt or repeated network requests
- [ ] Test, Save and test connection and OTP show missing access without a
      prompt; Save retains the entered details before showing the access button
- [ ] Deny and grant using Allow NAS access; then confirm the NAS connection works
- [ ] Allow NAS access closes the toolbar popup so Firefox's own permission
      dialog is visible; reopen it after granting access to connect. An extension
      tab stays open and tests the connection directly
- [ ] Try right-click downloads of a link and selected text without NAS access:
      the connection panel opens, with a tab if the popup cannot open. Granting
      access, then reopening the popup, connects but does not resend the download or change
      the Links list; unconfirmed outcomes still require checking the task list
- [ ] Without access to the source page, the context-menu entry remains visible
      for links and selections; selecting ordinary text sends nothing
- [ ] With popup and extension tab open, switch the NAS while a test or OTP
      submission is pending; the old attempt must not use the new connection
- [ ] Repeated Enter during a pending OTP submission sends the code only once;
      a newer OTP submission stops an older ordinary test still waiting to send;
      an old permission refusal does not block a newer grant
- [ ] Enable magnet capture with website access missing: Firefox's request opens
      directly and the toolbar popup closes while approval is pending
- [ ] Approval activates capture automatically even with the popup closed;
      refusal or revocation keeps the preference on but capture inactive
- [ ] Missing magnet access shows a red panel above the switch, with a working
      retry-permission button and no system notification
- [ ] Existing access enables capture directly; an existing extension tab stays
      open, and no new tab is opened by the magnet switch
- [ ] While another extension window saves a connection and the old NAS is slow
      to sign out, a magnet request still closes the toolbar popup; its choice
      is saved afterwards. A storage failure appears in the red magnet panel
- [ ] Reload a page opened before the website grant if it has no magnet capture
- [ ] Change the NAS during a task-action retry: no further request to the old
      NAS, and any unconfirmed result identifies the earlier connection.
      A partial Resume result must not start monitoring the new NAS
- [ ] Save a destination and keep typing while it finishes: the value at the
      click is saved, and later edits remain a draft, including in another view
- [ ] Start a fresh two-factor login while an earlier reset finishes: the new
      code prompt and entered values remain visible
- [ ] Inline errors have red frames, including a rejected two-factor code;
      progress and success messages do not get error frames
- [ ] Revoke access after it worked, then grant it again through the relevant
      control; verify NAS access and magnet capture separately
- [ ] Test a refused NAS certificate after permission is granted; confirm the
      full Firefox reason appears in the connection panel
- [ ] Committed, tagged `v1.1.6` and pushed
- [ ] Release notes pasted for English and German
- [ ] Notes to reviewer pasted
- [ ] Data collection in the AMO form matches the manifest: authentication
      information and website content, required, no optional categories
- [ ] Support email still empty
