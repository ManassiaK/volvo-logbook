# Working on Volvo Logbook

A personal phone-first web app (PWA) for one car: fuel, maintenance, cost per mile, reminders. What the app does and the rules it follows are in [VOLVO_LOGBOOK_HANDOFF.md](VOLVO_LOGBOOK_HANDOFF.md). This file is how to change it safely.

- Live: https://manassiak.github.io/volvo-logbook/ (GitHub Pages, served from `main`)
- Repo: `ManassiaK/volvo-logbook` (public, so nothing private goes in any file)

## The owner

Still learning HTML, CSS and JS. Explain what you built and why in plain terms. Keep code readable over clever: every file opens with a comment saying what it is for, and that habit should continue.

## Commands

```
npm start     dev server at http://localhost:8000 (tools/serve.js)
npm test      node --test, must pass before every commit (about 15 seconds)
npm run pictures   takes the approved pictures of every screen again (tests/pictures)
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
3. Add an entry to the top of `CHANGES` in `js/news.js`: what changed, in the owner's words, not the code's. A test fails if it is missing.
4. Add any new file to `FILES` in `sw.js`. A test fails if one is missing.
5. `npm test`, commit, `git push origin main`.

Installed copies answer only from their saved files. A saved set is one version, whole, and is never changed: an update is a set of its own, saved in full on the first open after a release (all of it or none), and runs from the next load. So a release that forgets to raise `CACHE` reaches nobody. When the new service worker takes over, `app.js` shows a "New version ready. Tap to reload." bar. Settings shows the version number so the owner can check. On localhost the service worker is network-first, so edits show on refresh.

Commits use the GitHub noreply address already set in this repo's git config. Do not change it.

## Where things are

```
index.html, styles.css     the page shell and all styling
fonts/                     the lettering (Google Sans Flex) and its licence, OFL.txt, which must stay with it
sw.js                      offline file cache
js/app.js                  startup, hash routing, slides between screens, automatic sync triggers
js/nav.js                  which way a move between screens goes: on, back or sideways (pure half tested)
js/badges.js               the counts on the Due and Settings tabs
js/addmenu.js              the + button on Due and Summary
js/keyboard.js             the Save bar that rides above the phone's keyboard (pure half tested)
js/drawings.js             the drawings and cards for screens with nothing to show yet
js/look.js                 light or dark, and the app's colour; runs before the page is drawn (tested)
js/icons.js                the pictures, and the coloured circles in front of rows
js/jobs.js                 which picture and colour each maintenance job gets (pure, tested)
js/db.js                   the only file that touches IndexedDB
js/calc.js                 all maths (pure, tested)
js/sync.js                 merge rules (pure, tested)
js/exportformat.js         backup/sync file format and CSV (pure, tested)
js/cardetails.js           what the Car details page can hold (pure, tested)
js/ics.js                  calendar files (pure, tested)
js/insights.js             the insights in plain words, for Summary and the charts (pure, tested)
js/insightrows.js          draws them as rows
js/history.js              searching and filtering the history (pure, tested)
js/ranges.js               how far back each chart goes, and the round numbers up its side (pure, tested)
js/news.js                 what changed in each version, for the What's new card (pure, tested)
js/undo.js                 the bar with the Undo button
js/charts.js               SVG charts, the small sketches of them on Summary, and the dial on Fill-up
js/backup.js               export, import, Send/Receive by hand
js/cloud.js                automatic sync through a secret (unlisted) gist
js/photos.js               shrink, store, link and show photos
js/sound.js                synthesized sounds for save, done, delete, error
js/title.js                the large title that shrinks as a screen scrolls (the sum is tested)
js/grow.js                 cards that grow into the screen they open, and back (the sums are tested)
js/sheet.js                panels that slide up from the bottom
js/swipe.js                rows that can be swiped sideways to act on them
js/gestures.js             what a moving finger means, for the two above (pure, tested)
js/refresh.js              asks for the screen on show to be drawn again
js/odometer.js             the odometer form, for Settings and for a panel
js/ripple.js               the circle that spreads from a press (where it goes is tested)
js/haptics.js              a tick you can feel on a press (iPhone trick, untested from here)
js/maintenance.js          schedule seeding, due list, saving services
js/schedule.js             the starter maintenance schedule
js/format.js, js/ui.js     number/date formatting, small DOM helpers
js/screens/                one file per screen
tests/                     node --test, one file per part of the app
tests/helpers/             pretend database, page and GitHub, and the phone-shaped browser
tests/pictures/            what every screen should look like
tools/                     dev server, icon and launch screen generator, daily reminder job (not part of the app)
.github/workflows/         tests that GitHub runs on every push and pull request
```

## Patterns to follow

**Layout.** The page never scrolls; only `#scroller` (around `#screen`) does, so the title and tabs stay put and a screen that fits does not move or bounce. The title bar is fixed over the top of `#scroller`, which has padding to match: `--bar-height`, and `--extra` more on a screen with a large title. To bring something to the top, leave room for `.app-header`. Keep the blank Fill-up screen short enough to fit an iPhone without scrolling. The owner uses an iPhone 16 Pro Max.

**Look.** Modelled on Google's own apps (Material 3), without Google's name or logo anywhere in the app; all of it lives in `styles.css`, which opens with a map of itself. The tab bar is a flat strip over the bottom of the page, so `#screen` carries bottom padding the height of the bar and screens scroll underneath it. Cards have no outline and no shadow: what sets things apart is how strongly they are tinted with the chosen colour, in four steps, `--bg` (page), `--surface` (card), `--field` (a box in a card) and `--container` (what matters most: the big cards, quiet buttons, the lit tab; words on it are `--on-container`). Only what floats has a shadow, `--lift`. Rows in a card are parted by 2px gaps in the page's colour. Buttons are pills in three strengths: filled (the one main action), `.outline` (a pale tint, despite the name) and `.plain` (words in the app's colour). A text box's visible box is its `.field-row`, so the unit sits inside it. `checkRow` checkboxes are drawn as switches. The dial card on Fill-up (`.hero`, drawn by `dial()` in `charts.js`) is all one shade, `--on-container`, needle included. Adding anything above the Fill-up form pushes Save down, towards where the keyboard covers it; take the height back somewhere else. Colours are custom properties at the top of the file: `--accent` fills buttons, `--link` is the same colour as text; add new colours there, for light and dark both. Never write a blue into a rule: use these, or mix one from them with `color-mix`, or it will not follow the chosen colour. Settings sections start with `tile(name, colour)` from `icons.js`, and a maintenance job anywhere with `jobTile(itemId, name)`; `jobs.js` picks that one's picture, by the fixed id for starter items and by words in the name for the rest. A new picture is a few SVG paths in `SHAPES`, a new colour a `--tile-*` property and a `.tile-*` class. `.tile` makes the pale circle and the dark picture on it out of that one colour. The MPG card on Summary (`.panel`) shares the dial card's colours. The lettering has one file for all thicknesses, 400 to 700; it is the Latin letters only, with the corners rounded off, from Google Fonts. Headings and buttons are 500, the big title 400.

**Charts** (`charts.js`) take their colours from the `--chart-*` properties on `.chart`, so a card with another background swaps the set, as `.panel` does. A line chart marks only the latest point and repeats no figure: the screen prints the latest value above it, and `averageKey()` makes the words for the dashed line. They animate under `arriving` or `opened-by-tap`, and must be done within 0.9 seconds, when app.js takes `arriving` off.

**Summary and its charts.** Summary shows little at once: one large figure, what is due, four small cards, one insight and the folded history. Think twice before adding to it. The charts are on `#chart/mpg`, `#chart/spending` and `#chart/price` (`js/screens/chart.js`); Summary has only `lineSketch` and `columnSketch` of them, with no figures, on cards that are links (`numberCard` with an `href`). An insight's key decides which chart it goes with (`ABOUT` in chart.js).

**Time buttons.** Each chart goes through `timed()` in `chart.js`, which puts `segmented()` (`ui.js`, also used for Light or Dark in Settings) under it and redraws only that chart on a tap. `rangesToOffer` in `ranges.js` leaves out any range that would show the same as All or too little to draw, so a new logbook has no buttons. Figures printed with a chart (the average) are for the range on show. Past 24 months the spending columns become years.

**Light, dark and colour** (`look.js`). It puts `data-theme` (always the one in effect, `light` or `dark`, even when the choice is Automatic) and `data-colour` on `<html>`, and `styles.css` goes by those. So a rule for dark mode is `:root[data-theme="dark"]`, never `@media (prefers-color-scheme: dark)`, which knows only what the phone is set to. It is an ordinary script in the page's head, not a module, so that it finishes before the first paint, and hands its functions over as `window.look`. For the same reason its two choices are in `localStorage` (`volvo-logbook:theme`, `volvo-logbook:colour`), the one exception to "go through `db.js`": per device, never synced, not in a backup. To add a colour: a line in `COLOURS` (which repeats its two page tints, for the bars a browser draws round the page) and a block of seven shades in `styles.css`; everything else is mixed from those. `tests/look.test.js` works the mixes out and measures that words stay readable on them, so it only understands `#rrggbb`, `var(--x)` and `color-mix(in srgb, A 10%, B)`; its `--bar-*` shades also need to stay apart from the orange beside them in the spending chart for colour-blind eyes, which no test checks. The app's icon and the launch screen cannot follow: the icon is drawn in Blue's dial-card colours (worked out by hand at the top of `tools/make-icons.js`), and the launch screen goes by the phone's own light or dark. An iPhone keeps the icon it had when the app was added to the home screen.

**Empty screens.** A screen or list with nothing in it shows `emptyState(drawing, heading, words, action)` from `drawings.js`: one drawing, one sentence, one button. `.button-link.filled` is a link that looks like the main button.

**Movement.** Section 6 of `styles.css`, apart from presses. A press sends out a ripple and nothing else: no shrinking, no bounce. `ripple.js` does it for the whole page, so a screen never asks for one; something new that can be pressed goes in `PRESSABLE` there and needs `position: relative`, since a sheet (`.ripples`) is added inside it for the length of the press. So do not count an element's children or use `:last-child` inside something that can be pressed. A touch waits 80 ms before its ripple starts, so that scrolling a list does not light it up. Anything that animates when it appears must not replay on a redraw, so each is tied to a class that is only there at the right moment: `arriving` (app.js puts it on the screen's box on every arrival, never on a redraw, and removes it under a second later; the Due bars fill under it), `screen-in` (added with it when the screen rises in, as from a tab), `opened-by-tap` (app.js adds it to a folded section the owner taps open), `shake` and `armed` (ui.js). `feelTaps` in app.js also calls `tick()` from `haptics.js` on real presses. Everything is switched off by the reduced-motion rule at the end of the file.

**Screens.** Each file in `js/screens/` exports `title`, `render(root, ctx)` and, if it has no tab of its own, `tab` (which tab it belongs to; the one lit is the tab it was opened from, and this only if there was none). One that is a list or an overview exports `bigTitle = true` for the large title (never Fill-up or a form; with a `param` it is ignored). One that wants the floating + exports `addButton = true`; the button and its choices are in `addmenu.js`, outside `#screen`. `ctx` is `{ param, setTitle, setBack }`. Register new screens in `SCREENS` in `js/app.js`. Addresses look like `#fillup/<id>`; `param` is everything after the first slash.

**Moving between screens.** A screen with no tab of its own, or with a `param`, is "deep": it grows out of whatever was tapped and gets a back arrow, and going back shrinks it into that row again and restores the scroll position. `swapScreens` in app.js does it with `clip-path`, and `grow.js` finds the card: the one around the last tap on the way in, and the one whose link leads to the screen being left on the way back (a button that calls `go` says where in `data-to`). A new kind of card goes in `CARDS` there. With no card in sight the screens just fade. `nav.js` keeps the trail of screens visited and decides which it is (`arrivalStyle`, tested). Two rules keep that trail and the browser's own history in step: a screen sends the owner somewhere with `go('#...')` from `nav.js`, never by setting `location.hash`, and a deep screen calls `ctx.setBack('#...')` (with `backToTab(...)` if it can be opened from more than one tab) to say where its arrow leads when there is nothing to go back to (the page was opened or reloaded there). The arrow steps back only to the screen its link names or one further out (`arrowStepsBack`, tested); a screen further in is never "back", or a reload on an item would leave the list's arrow leading into the item again. `go` steps back in history when the target is the screen just left; app.js does the same for any tapped link. During the move the old screen stays in `#screen` for under half a second as a second child, pinned in place (`.leaving`), so do not assume `#screen` has one child. A redraw asked for while a screen is still being drawn or moving in waits until it has settled (`settled` in app.js). Coming back to the app on another day also redraws the screen, since due dates move. The app always has an address: opened from the home screen with none, it is given `#fillup`, so a tap on the tab you are on goes nowhere.

**Panels** (`sheet.js`). `openSheet(title, fill)` is for a job of a few seconds that should not lose your place: the odometer and a new problem. It is a `<dialog>`, keeps itself above the phone's keyboard (so `keyboard.js` leaves it alone), and puts the cursor in its first box at once. An iPhone only brings its keyboard up straight after a tap, so a form in a panel must appear without waiting for the database and fill itself in afterwards, as `odometer.js` does. After saving, close it and call `refreshScreen()`.

**Swiping** (`swipe.js`). `swipeable({ icon, words, kind, leaves, act }, ...contents)` gives the two layers that go inside an `<li>`. Touch only, and only a shortcut: whatever it does must also be there to tap. It ignores touches that start at the screen's edge (the phone's own swipe-back). Deleting goes through the same function as the form's Delete button (`deleteFillup`, `deleteEntry`), so Undo comes with it.

**What's new.** `local:seenVersion` is the last version whose news this device has seen. While `newsSince` finds anything newer, Summary opens with a card and its tab has a dot; "Got it", or opening `#news`, sets it to `VERSION`. It is not shown on Fill-up, which has to stay short and quick.

**Counts on the tabs** (`badges.js`) are recounted after any write to the database (`onWrite` in `db.js`, which unlike `onChange` also fires for photos and `local:` settings) and on returning to the app. What counts is `overdueCount` plus `urgentCount` in `calc.js`.

**Numbers that count up.** Wrap the text in `figure(text)` from `ui.js`; app.js runs `countUp` on every `.count-up` when a screen arrives, never on a redraw. A screen that wants one to count after a redraw (the saved card on Fill-up) calls `countUp` itself. The in-between text comes from `partWay` in `format.js` (tested); the final text is always exactly what was passed in.

**The keyboard bar** (`keyboard.js`) needs nothing from a screen: any form with a `button[type="submit"]` gets a copy of that button above the keyboard while a text box in it has the cursor, and the first non-empty `.problem` line in the form is copied into the bar.

**Launch screens.** iOS only uses a startup image whose `media` matches the phone's screen exactly, so there is a light and a dark one per phone model, drawn by `tools/make-icons.js` (`LAUNCH_SCREENS`), linked in `index.html` and listed in `FILES`. Their background must match `--page-light` and `--page-dark` of Blue. Only the iPhone 16 Pro Max is covered.

**Redrawing.** When a screen must draw itself again after an action, call `redraw(root, render)` from `ui.js`. It builds the new version off to one side and swaps it in, so the page does not blink or jump to the top; if the screen was left meanwhile it changes nothing and returns false. Do not empty `root` and refill it. `el()` skips `false` and `null` children, so `condition && el(...)` is safe inside it; `root.append()` is the browser's own and would print the word "false".

**Words on screen** are American ("tire", "color"). The code and its comments are not, and must not be changed to match: ids such as `sched-tyre-rotation` and keys such as `tyreSize` are in the owner's data. Anything logged as done or paid for is a "service" on every screen; its type (repair, maintenance, other) is a detail of it.

**Readings and estimates.** A service saved with the odometer the app filled in carries `odometerEstimated: true`. It is good enough for "last done", but `isReading` in `calc.js` keeps it out of every estimate; go through `collectReadings` or `lastReading`, never the raw `odometer`. Every box that takes an odometer shows `odometerWarning` (`format.js`). Odometer updates are listed in the history and edited at `#reading/<id>` (`js/screens/reading.js`).

**Forgotten fill-ups.** `mpgSegments` blanks a tank 1.5 times the usual or more (`suspect`), once there are three others to go by. Fill-up asks about it straight after the save, and the entry's own form asks too. The answer is `missedPrevious` or `nothingMissed` on the fill-up, never both.

**Calendar dates.** Ask `calendarDateOf(item)`, not `item.calendarDate`: the date counts only for the round it was exported in (`calendarRound`).

**Undo** (`undo.js`). Every delete, and every save that leaves its screen, goes through `withUndo(message, work)`. While `work` runs, `recordChanges` in `db.js` notes how each record looked before `save` touched it, photos included; `undoChanges` puts them all back as a new change, unless one of them has changed again since. So a screen never writes its own reversal, but everything an action changes has to happen inside `work`. Deletes use `deleteButton` (one tap). `confirmButton` (two taps) is only for what Undo cannot take back: Replace everything, and turning automatic sync off. The bar lives outside `#screen`, so it survives the move to the next screen. A new fill-up has no Undo bar; its saved card has Edit.

**Insights** (`insights.js`). Each is a function that returns null unless it is both true and worth saying. Anything that compares totals must first be sure nothing is missing from them (`fuelMonth` shows how), and figures shown together must add up, so round before subtracting.

**Error messages** go in a `.problem` line right under the field they are about, so they are on screen when the cursor lands there. A form's submit handler clears them all first, or `once()` would hear a message left from an earlier try and play the error sound after a good save.

**Saving.** Every form's `onsubmit` goes through `once()` in `ui.js`. After a save the form is still on the page for a moment (the next screen is drawing, the panel sliding away), so `once` stays deaf for a second after a save, and a double tap cannot save twice. If the handler throws, it says so in the form's first `.problem` line (`sayFailed`, which anything else that can fail should use too). A form that takes a "last done" asks `historyGap` in `calc.js` whether there is enough to go on.

**Maths goes in pure modules.** Anything calculated belongs in `calc.js`, `insights.js`, `history.js`, `sync.js`, `exportformat.js` or `ics.js` with a test. Screens only read, call and draw.

**Database.** Go through `db.js`: `getAll`, `get`, `save`, `remove`, `getSetting`, `setSetting`. Nine stores: `vehicles`, `fillups`, `odometerReadings`, `scheduleItems`, `services`, `problems`, `carDetails`, `photos`, `settings`. Adding a store means adding it to `STORES` and raising `DB_VERSION`, which must never go down again, even to undo a release: a browser will not open a database with a lower number than it has. A new store syncs and backs up by itself, because both go by `STORES`; give it a name in `NAMES` in `sync.js`. If an older copy of the app is open in another tab the upgrade has to wait, and `onBlocked` lets app.js say so.

- Every read and write goes through `inTransaction`, which saves all of it or none, and opens the database again if the browser has closed it (an iPhone does that to an app left in the background).
- `save` fills in `id`, `createdAt`, `updatedAt`. The time is always later than that of the copy it replaces (`stampAfter` in `sync.js`), even if the other device's clock runs ahead. `remove` is a soft delete: it sets `deletedAt`, so the deletion can sync. `getAll` hides deleted records unless asked.
- Fixed ids where two devices must agree: the car is `vehicle-1`, starter schedule items are `sched-*`. Starter items are stamped `2000-01-01` so any real edit beats them in a merge.
- Settings whose key starts with `local:` belong to one device. They are never synced, are left out of backups, and survive a restore. Current ones: `local:lastBackupAt`, `local:cloudToken`, `local:cloudGistId`, `local:cloudLastSyncAt`, `local:sounds`, `local:seenVersion`, `local:lastExportAt` (the last file with everything in it, since a sync leaves out photos and papers), `local:namesCheckedV28`. To erase one, set it to `null` (a soft delete would keep the value).
- `putMany` writes merge results in one transaction. With `unlessChangedSince` (automatic sync passes the records the merge was worked out from) it skips any record saved again since, and says how many. `replaceEverything` is only for Import.

**Problems** (the to-fix list on Due; `js/screens/problem.js`) have no "fixed" field. A problem is fixed when a live service has its id in `problemId` (`repairFor` and `openProblems` in `calc.js`), so the two records cannot disagree after a merge. `#service/fix/<problemId>` is the repair form opened from "Fixed".

**Car details** (`js/screens/car.js`) are two records, `facts` and `papers`. The papers (VIN, plate, insurance) must never reach the gist: `syncStores` drops them unless `includePrivate` is passed, which only Send does. A record is saved only if its answers changed, so a blank one cannot beat the real one in a merge.

**Sync.** One set of merge rules in `sync.js` serves both Send/Receive and automatic sync: match by id, later `updatedAt` wins, ties keep the local copy, a deletion is a change, a merge never removes local data. After merging, `settleLastDone` brings a schedule item up to its newest service, but only if one side had not seen that item's services, so a deliberate "unknown" survives. It also takes back a "last done" that came from a service since deleted or corrected, which it knows by the copies that lost the merge. A sync file is a backup file with `kind: 'sync'`; Import refuses those, Receive accepts either.

**Automatic sync** (`cloud.js`): fetch the gist, merge, upload only if this device has news. It runs on open, on returning to the app, and two seconds after a save (`onChange` in `db.js`, which ignores `local:` settings and photos). Photos and the car's papers never go to the gist. A read sends the last `ETag` (kept in memory only), so an unchanged file comes back as "304, not changed" instead of the whole logbook. If the gist has been deleted, it looks for one the other device has made before making a new one. A schedule item is only saved when its "last done" really changes (`lastDoneUpdate` in `calc.js`): an empty save would get a newer time and beat a real edit from the other device.

**Email reminders** (`tools/reminders.js`, run daily by `.github/workflows/reminders.yml`): reads the gist, reuses `calc.js`, and keeps one open issue titled "Reminder: <item>" per overdue or coming-up item; GitHub's issue email is the reminder. One that goes from coming up to overdue gets a comment, which is emailed too; the issue's opening words ("**Coming up:**") are how the job knows it has not said so yet. It needs a repo secret `GIST_TOKEN` that only the owner can add, and does nothing without it. The repo is public, so issues are public: the to-fix list and the odometer are left out of them (tests check), and the job must never print logbook data, or the gist's id, to its log (`pathForLog` strips it from error messages). An optional secret `TIME_ZONE` (such as `America/Chicago`) becomes `TZ` for the job, so its dates are the days the app shows; without it they are UTC. GitHub switches off a public repo's scheduled jobs after 60 days with no activity, so the job's last step switches itself on again through the API every day (`actions: write`); whether that resets the 60 days has not been seen happen yet.

**Sounds** (`sound.js`) are synthesized with Web Audio, no files. Call `play('save' | 'done' | 'delete' | 'error')` after the action succeeds. The error sound is played centrally by `once()` in `ui.js` whenever a form leaves text in its `.problem` line. Nobody but the owner can hear them, so tune by their feedback.

**Photos** are blobs in the `photos` store, shrunk to 1280 px JPEG. `linkedTo` is `null` in the inbox, otherwise `{ store, id }`. An entry's `photoId` may name a photo that is only on the other device, so a form that cannot find the photo must keep the id. Deleting nulls the blob and sets `deletedAt`. In files a blob becomes a data URL under `data`. Show one through `pictureUrl` (`photos.js`), which makes one address per picture and reuses it, rather than `URL.createObjectURL` on every redraw.

## Checking a change

Tests cover the maths, storage, sync, the reminder job, offline opening, what each screen says and saves, and what it looks like. Still open a changed screen in the browser and look: tests know what is broken, not what is ugly.

**Seeing the app.** `tests/phone.test.js`, part of `npm test`, opens the real app in the computer's own Chrome or Edge, shaped like an iPhone 16 Pro Max (`helpers/phone.js`: size, notch, touch, a clock that always says June 15, 2026). `helpers/eyes.js` looks for what a person would notice: words cut off, covered or on top of each other, buttons under 40 pixels, words not in the middle of their button, pale text (measured from the picture itself, in every colour). It also taps, types and swipes, and compares every screen with its approved picture. Flaws that are known and not put right are in `KNOWN`; one that no longer happens fails the test until it is taken out.

It is Chrome in the shape of an iPhone, not an iPhone: Safari, the real keyboard and the home screen are still only seen on the owner's phone. Apple's simulator on GitHub's Macs was tried in December 2026 and dropped, because the owner did not want to wait for it (12 to 20 minutes a visit, and some days no Mac to be had). Do not bring it back unless asked.

When a screen is meant to look different, the picture test fails and puts before, after and the difference side by side in `tests/pictures/changed/`. Look at those, then `npm run pictures`, look through the new ones, and commit them with the change. Pictures are only compared on the kind of computer that took them (`taken-on.txt`), because Windows and Linux draw letters differently; GitHub runs all the other checks. A big update of Chrome can also change them all a little: check that nothing else did, and take them again.

There is no test library. `tests/helpers/` has a pretend IndexedDB (`database.js`), page (`page.js`, whose `open('fillup/<id>')` draws a screen to type in and tap) and GitHub (`github.js`). Each is only as complete as the app needs, and says so when asked for something it lacks: add to it then. A new screen goes in `ADDRESSES` in `tests/helpers/logbook.js` (`tests/screens.test.js` fails until it is there), and a new form in the test that saves every entry untouched. A test earns its place by failing when the code is broken, so break the code on purpose once and see it fail. Dates are worked out from today, never written in, where the code uses the real clock.

Changing only tests or this file needs no new version. To clear test data: `indexedDB.deleteDatabase('volvo-logbook')` in the console, then reload.

Automatic sync has only been tested against a stand-in for GitHub's API, never with a real token from here. Things only the owner can check: a real token, offline open on the phone, the camera, the share sheet, whether presses give a tick (`haptics.js`), whether ripples keep out of the way while scrolling (`ripple.js`), whether the Save bar sits flush on the real keyboard (`keyboard.js`; from here it is tried by overriding `visualViewport.height` and sending a `resize` event), whether the launch screen shows, whether the phone's clock and battery can be read above the title when the app is set to the opposite of the phone, and how growing and shrinking sit with the iPhone's own swipe-back gesture (app.js skips its own movement after a touch that starts at the screen's edge), how swiping a row feels, and whether a panel sits on the real keyboard. The Browser pane also runs `requestAnimationFrame` slowly, so a count-up shows only its first and last values there. The Browser pane freezes animations while it is hidden, so read their end state with `document.getAnimations().forEach((a) => a.finish())` rather than trusting a screenshot.

When editing files by script, never use `String.replace` with a replacement containing `$`. Use `split`/`join` and assert exactly one match.
