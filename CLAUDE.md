# Working on Volvo Logbook

A personal phone-first web app (PWA) for one car: fuel, maintenance, cost per mile, reminders. What the app does and the rules it follows are in [VOLVO_LOGBOOK_HANDOFF.md](VOLVO_LOGBOOK_HANDOFF.md). This file is how to change it safely.

- Live: https://manassiak.github.io/volvo-logbook/ (GitHub Pages, served from `main`)
- Repo: `ManassiaK/volvo-logbook` (public, so nothing private goes in any file)

## The owner

Still learning HTML, CSS and JS. Explain what you built and why in plain terms. Keep code readable over clever: every file opens with a comment saying what it is for, and that habit should continue.

## Commands

```
npm start     dev server at http://localhost:8000 (tools/serve.js)
npm test      node --test, must pass before every commit
```

In Claude Code, start the server with the `volvo-logbook` entry in `.claude/launch.json`, not by hand.

## Hard constraints

- Plain HTML, CSS and JS modules. No framework, no build step, no dependencies.
- Logging a fill-up takes about ten seconds. A missed entry must never produce a wrong number, only a blank one.
- All data stays on the device. The only network call the app makes is automatic sync to the owner's own secret gist, and only if they turned it on. A secret gist is unlisted, not locked: anyone with its id could read it, so never show or log the id.
- The GitHub access token is typed into the app by the owner. Never ask for it, log it, or write it into a gist, sync file or backup.

## Releasing

Pushing to `main` is the release: GitHub Pages serves the live app from it. The owner has asked for changes to be committed and pushed straight to `main`, with no pull requests. GitHub then runs the tests (`.github/workflows/test.yml`); check the run passed after pushing. Bugs and ideas can be tracked as GitHub issues on the repo.

For every change that ships:

1. Raise `VERSION` (and `RELEASED`) in `js/version.js`.
2. Raise `CACHE` in `sw.js` to the same number. A test fails if they differ.
3. Add any new file to `FILES` in `sw.js`. A test fails if one is missing.
4. `npm test`, commit, `git push origin main`.

Installed copies answer from saved files first and refresh in the background, so an update is saved on the first open after a release and runs from the next load. When the new service worker takes over, `app.js` shows a "New version ready. Tap to reload." bar. Settings shows the version number so the owner can check. On localhost the service worker is network-first, so edits show on refresh.

Commits use the GitHub noreply address already set in this repo's git config. Do not change it.

## Where things are

```
index.html, styles.css     the page shell and all styling
sw.js                      offline file cache
js/app.js                  startup, hash routing, automatic sync triggers
js/db.js                   the only file that touches IndexedDB
js/calc.js                 all maths (pure, tested)
js/sync.js                 merge rules (pure, tested)
js/exportformat.js         backup/sync file format and CSV (pure, tested)
js/ics.js                  calendar files (pure, tested)
js/charts.js               SVG charts for Summary, and the dial on Fill-up
js/backup.js               export, import, Send/Receive by hand
js/cloud.js                automatic sync through a private gist
js/photos.js               shrink, store, link and show photos
js/sound.js                synthesized sounds for save, done, delete, error
js/haptics.js              a tick you can feel on a press (iPhone trick, untested from here)
js/maintenance.js          schedule seeding, due list, saving services
js/schedule.js             the starter maintenance schedule
js/format.js, js/ui.js     number/date formatting, small DOM helpers
js/screens/                one file per screen
tests/                     node --test
tools/                     dev server, icon generator, daily reminder job (not part of the app)
.github/workflows/         tests that GitHub runs on every push and pull request
```

## Patterns to follow

**Layout.** The page never scrolls; only `#scroller` (around `#screen`) does, so the title and tabs stay put and a screen that fits does not move or bounce. Keep the blank Fill-up screen short enough to fit an iPhone without scrolling. The owner uses an iPhone 16 Pro Max.

**Look.** Modelled on a phone's own apps; all of it lives in `styles.css`, which opens with a map of itself. The tab bar floats over the page, so `#screen` carries bottom padding the height of the bar and screens scroll underneath it. Cards have no outline (a shadow in light mode, a faint edge in dark). Buttons come in three strengths: filled (the one main action), `.outline` (a faint blue wash, despite the name) and `.plain` (blue text). A text box's visible box is its `.field-row`, so the unit sits inside it. `checkRow` checkboxes are drawn as switches. The dial card on Fill-up (`.hero`, drawn by `dial()` in `charts.js`) wears the icon's colours in light and dark alike. Adding anything above the Fill-up form pushes Save down, towards where the keyboard covers it; take the height back somewhere else. Colours are custom properties at the top of the file: `--accent` fills buttons, `--link` is the same blue as text; add new colours there, for light and dark both.

**Movement.** Section 6 of `styles.css`, apart from how buttons move when pressed, which is with the buttons. A press goes down fast (the `:active` rule) and comes back on a spring (the transition on the resting rule, using `--spring`). Anything that animates when it appears must not replay on a redraw, so each is tied to a class that is only there at the right moment: `screen-in` (app.js adds it on arrival and removes it under a second later), `opened-by-tap` (app.js adds it to a folded section the owner taps open), `shake` and `armed` (ui.js). `feelTaps` in app.js also calls `tick()` from `haptics.js` on real presses. Everything is switched off by the reduced-motion rule at the end of the file.

**Screens.** Each file in `js/screens/` exports `title`, `render(root, ctx)` and, if it has no tab of its own, `tab` (which tab stays lit). `ctx` is `{ param, setTitle }`. Register new screens in `SCREENS` in `js/app.js`. Addresses look like `#fillup/<id>`; `param` is everything after the first slash.

**Redrawing.** When a screen must draw itself again after an action, call `redraw(root, render)` from `ui.js`. It builds the new version off to one side and swaps it in, so the page does not blink or jump to the top. Do not empty `root` and refill it.

**Error messages** go in a `.problem` line right under the field they are about, so they are on screen when the cursor lands there.

**Maths goes in pure modules.** Anything calculated belongs in `calc.js`, `sync.js`, `exportformat.js` or `ics.js` with a test. Screens only read, call and draw.

**Database.** Go through `db.js`: `getAll`, `get`, `save`, `remove`, `getSetting`, `setSetting`. Seven stores: `vehicles`, `fillups`, `odometerReadings`, `scheduleItems`, `services`, `photos`, `settings`. Adding a store means raising `DB_VERSION`.

- `save` fills in `id`, `createdAt`, `updatedAt`. `remove` is a soft delete: it sets `deletedAt`, so the deletion can sync. `getAll` hides deleted records unless asked.
- Fixed ids where two devices must agree: the car is `vehicle-1`, starter schedule items are `sched-*`. Starter items are stamped `2000-01-01` so any real edit beats them in a merge.
- Settings whose key starts with `local:` belong to one device. They are never synced, are left out of backups, and survive a restore. Current ones: `local:lastBackupAt`, `local:cloudToken`, `local:cloudGistId`, `local:cloudLastSyncAt`, `local:sounds`. To erase one, set it to `null` (a soft delete would keep the value).
- `putMany` writes merge results in one transaction. `replaceEverything` is only for Import.

**Sync.** One set of merge rules in `sync.js` serves both Send/Receive and automatic sync: match by id, later `updatedAt` wins, ties keep the local copy, a deletion is a change, a merge never removes local data. After merging, `settleLastDone` brings a schedule item up to its newest service, but only if one side had not seen that item's services, so a deliberate "unknown" survives. A sync file is a backup file with `kind: 'sync'`; Import refuses those, Receive accepts either.

**Automatic sync** (`cloud.js`): fetch the gist, merge, upload only if this device has news. It runs on open, on returning to the app, and two seconds after a save (`onChange` in `db.js`, which ignores `local:` settings and photos). Photos never go to the gist.

**Email reminders** (`tools/reminders.js`, run daily by `.github/workflows/reminders.yml`): reads the gist, reuses `calc.js`, and keeps one open issue titled "Reminder: <item>" per overdue or coming-up item; GitHub's issue email is the reminder. It needs a repo secret `GIST_TOKEN` that only the owner can add, and does nothing without it. The repo is public, so issues are public and the job must never print logbook data, or the gist's id, to its log (`pathForLog` strips it from error messages).

**Sounds** (`sound.js`) are synthesized with Web Audio, no files. Call `play('save' | 'done' | 'delete' | 'error')` after the action succeeds. The error sound is played centrally by `once()` in `ui.js` whenever a form leaves text in its `.problem` line. Nobody but the owner can hear them, so tune by their feedback.

**Photos** are blobs in the `photos` store, shrunk to 1280 px JPEG. `linkedTo` is `null` in the inbox, otherwise `{ store, id }`. Deleting nulls the blob and sets `deletedAt`. In files a blob becomes a data URL under `data`.

## Checking a change

Tests cover the maths, not the screens. After changing a screen, open it in the browser at phone width and try it. To clear test data: `indexedDB.deleteDatabase('volvo-logbook')` in the console, then reload.

Automatic sync has only been tested against a stand-in for GitHub's API, never with a real token from here. Things only the owner can check: a real token, offline open on the phone, the camera, the share sheet, and whether presses give a tick (`haptics.js`). The Browser pane freezes animations while it is hidden, so read their end state with `document.getAnimations().forEach((a) => a.finish())` rather than trusting a screenshot.

When editing files by script, never use `String.replace` with a replacement containing `$`. Use `split`/`join` and assert exactly one match.
