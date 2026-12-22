# Working on Volvo Logbook

A personal phone-first web app (PWA) for one car: fuel, maintenance, cost per mile, reminders.

- What the app does, its data and its rules for sums: [VOLVO_LOGBOOK_HANDOFF.md](VOLVO_LOGBOOK_HANDOFF.md). Keep it true when behavior changes.
- How one part works: the comment at the top of its file. This file holds only what those comments cannot: the rules, and the traps that span several files.
- Live: https://manassiak.github.io/volvo-logbook/ (GitHub Pages, served from `main`)
- Repo: `ManassiaK/volvo-logbook` (public, so nothing private goes in any file)

## The owner

Still learning HTML, CSS and JS. Explain what you built and why in plain terms. Keep code readable over clever: every file opens with a comment saying what it is for, and that habit should continue. Uses an iPhone 16 Pro Max. Does not want slow checks: say so early if something will take minutes, and ask.

## Hard constraints

- Plain HTML, CSS and JS modules. No framework, no build step, no dependencies.
- Logging a fill-up takes about ten seconds. A missed entry must never produce a wrong number, only a blank one.
- All data stays on the device. The only network call the app makes is automatic sync to the owner's own secret gist, and only if they turned it on. A secret gist is unlisted, not locked: anyone with its id could read it, so never show or log the id.
- The GitHub access token is typed into the app by the owner. Never ask for it, log it, or write it into a gist, sync file or backup.
- The car's papers (VIN, plate, insurance) must never reach the gist.
- Google's look (Material 3), but never Google's name or logo in the app.

## Commands

```
npm start          dev server at http://localhost:8000 (in Claude Code: the volvo-logbook entry in .claude/launch.json)
npm test           every test, about 20 seconds; must pass before every commit
npm run pictures   takes the approved pictures of every screen again (tests/pictures)
```

## Releasing

Pushing to `main` is the release. The owner has asked for changes to be committed and pushed straight to `main`, with no pull requests. For every change to the app itself:

1. Raise `VERSION` (and `RELEASED`) in `js/version.js`, and `CACHE` in `sw.js` to the same number.
2. Add an entry to the top of `CHANGES` in `js/news.js`: what changed, in the owner's words, not the code's.
3. Add any new file to `FILES` in `sw.js`.
4. `npm test`, commit, `git push origin main`, then check that GitHub's test run passed.

Tests fail if a step is forgotten, except raising the number at all: installed copies answer only from their saved files, so a release with the old number reaches nobody. Changing only tests, tools or these notes needs no new version.

Commits use the GitHub noreply address already set in this repo's git config. Do not change it.

## Where things are

```
index.html, styles.css    the page shell and all styling (styles.css opens with a map of itself)
sw.js                     offline file cache; each version is saved whole and never changed
js/app.js                 startup, addresses, moving between screens, when to sync
js/screens/               one file per screen
tests/                    one file per part; helpers/ has the pretend database, page, GitHub and phone
tools/                    dev server, icons and launch screens, daily reminder job (not part of the app)
```

The rest of `js/`, by job:

- **Sums and rules, no page or database, all tested:** `calc`, `insights`, `history`, `ranges`, `sync`, `exportformat`, `ics`, `cardetails`, `jobs`, `schedule`, `news`, `gestures`, `format`. Anything calculated goes in one of these, with a test. Screens only read, call and draw.
- **Data:** `db` (the only file that touches IndexedDB), `maintenance`, `photos`, `undo`, `backup` (files, Send and Receive), `cloud` (automatic sync).
- **Building screens:** `ui` (`el`, forms, buttons), `charts`, `icons`, `drawings`, `insightrows`, `odometer`, `refresh`.
- **Around the screens:** `nav`, `grow`, `title`, `badges`, `addmenu`, `sheet`, `swipe`, `keyboard`, `ripple`, `haptics`, `sound`, `look`.

## Screens

- A screen exports `title` and `render(root, ctx)`; `ctx` is `{ param, setTitle, setBack }`, `param` being everything after the first slash of `#fillup/<id>`. Optional: `tab`, `bigTitle` (lists and overviews, never forms), `addButton`. Register it in `SCREENS` in `app.js` and in `ADDRESSES` in `tests/helpers/logbook.js`.
- Go somewhere with `go('#...')` from `nav.js`, never by setting `location.hash`. A screen inside another calls `ctx.setBack(...)`, for when the app was opened or reloaded there. Otherwise the trail and the browser's history fall out of step.
- To draw a screen again after an action: `redraw(root, render)`, or `refreshScreen()` from a panel or a swipe. Never empty `root` and refill it.
- `el()` skips `false` and `null`, so `condition && el(...)` is safe inside it. `root.append()` is the browser's own and would print "false".
- During a move the old screen stays in `#screen` as a second child for under half a second, and a ripple adds a child to what is pressed. So never count children or use `:last-child` there.
- A card that opens a screen goes in `CARDS` (`grow.js`), and a button that calls `go` says where in `data-to`; something new that can be pressed goes in `PRESSABLE` (`ripple.js`) and needs `position: relative`. While it is pressed it has the class `pressed`. To make a corner change smoothly, start from a real number of pixels, never `999px`.
- Show a photo through `pictureUrl`, not `URL.createObjectURL`, which would make a new address on every redraw.
- A new insight in `insights.js` also goes in `ABOUT` in `chart.js`, which says which chart it belongs with.
- An empty screen or list shows `emptyState(...)`: one drawing, one sentence, one button.
- A form in a panel (`openSheet`) must appear without waiting for the database and fill itself in afterwards: an iPhone brings up its keyboard only straight after a tap.
- A swipe is only a shortcut. Whatever it does can also be tapped.

**Forms.** `onsubmit` goes through `once()`, which stops double saves, reports failures and plays the error sound. Error messages go in a `.problem` line right under their field, and the handler clears them all first. Every odometer box shows `odometerWarning`; a form that takes a "last done" asks `historyGap`.

**Undo.** Every delete, and every save that leaves its screen, goes through `withUndo(message, work)`; everything the action changes must happen inside `work`. Deletes use `deleteButton` (one tap). `confirmButton` (two taps) is only for what Undo cannot take back.

**Keep it short.** The blank Fill-up screen must fit an iPhone without scrolling, so that Save is in sight as soon as the keyboard is put away: anything added there needs the height taken back elsewhere. Summary shows little at once: think twice before adding to it.

**Words on screen** are American ("tire", "color"). The code and its comments are not, and must not be changed to match: ids such as `sched-tyre-rotation` and keys such as `tyreSize` are in the owner's data. Anything logged as done or paid for is a "service"; repair, maintenance and other are its types.

## Look

- The page never scrolls, only `#scroller` does. The title bar and tab bar lie over it, so leave room for `.app-header` when bringing something to the top.
- What sets things apart is depth, in four steps: `--bg`, `--surface`, `--field`, `--container` (words on it: `--on-container`). The first three are almost gray, so that the fourth, a clear pastel, stands out. No outlines, and a shadow (`--lift`) only on what floats.
- The page is white, or `#131314` in dark, whatever the chosen color. That is repeated in `look.js`, `index.html`, the manifest and `make-icons.js`; a test compares them.
- Dark mode is what Google's own apps do: neutral grays, buttons in a soft pastel with dark words, and cards that hold only a hint of their color while the drawing on them is bright.
- `--link` is only for what can be tapped, so headings are dark. A topic keeps its own color wherever it appears (`.topic-spending`, `.topic-price`), and takes blue when the app itself is close to it. Topics never use red, amber or green, which mean urgency.
- Never write a color into a rule: use the properties at the top of `styles.css` or `color-mix` from them, or it will not follow the chosen color. `--accent` fills, `--link` is for text. Charts use `--chart-*`.
- Dark mode is `:root[data-theme="dark"]`, never `@media (prefers-color-scheme: dark)`, which ignores the owner's choice.
- `tests/look.test.js` measures that words are readable, and understands only `#rrggbb`, `var(--x)` and `color-mix(in srgb, A 10%, B)`. No test checks that `--bar-*` stays apart from the chart's orange for color-blind eyes.
- `.history a` styles every link in a list. One that is a button there needs `.button-link`, which it leaves out.
- Names someone types can be one very long word: give their box `min-width: 0` and `overflow-wrap: anywhere`.
- Anything that animates on appearing hangs on a class that is there only at the right moment (`arriving`, `screen-in`, `opened-by-tap`), so that it does not replay on a redraw, and is done within 0.9 seconds. The reduced-motion rule at the end of the file switches it all off.
- The lettering file holds Latin letters only, in thicknesses 400 to 700, and its licence (`fonts/OFL.txt`) must stay beside it.
- The icon and launch screens are drawn by `tools/make-icons.js` and cannot follow the chosen color. A launch screen must match a phone's size exactly; only the iPhone 16 Pro Max has one.

## Data

- Go through `db.js`. `save` fills in `id` and the times; `remove` is a soft delete, so that it can sync; `getAll` hides what is deleted.
- A new store goes in `STORES` and in `NAMES` in `sync.js`, and raises `DB_VERSION`, which must never go down again, even to undo a release. It then syncs and backs up by itself.
- Fixed ids where two devices must agree: `vehicle-1`, `sched-*`, `facts`, `papers`. Starter items are stamped `2000-01-01`, so any real edit wins.
- Do not save a record that has not changed: its newer time would beat a real edit from the other device. `lastDoneUpdate` and the car details form check first.
- Settings starting with `local:` belong to one device: never synced or backed up, and kept through a restore. Erase one by setting it to `null`; a soft delete would keep the value. Theme and color are in `localStorage` instead, because they are needed before the first paint.
- A service saved with the odometer the app filled in has `odometerEstimated`. Never estimate from a raw `odometer`: use `collectReadings` or `lastReading`. Likewise ask `calendarDateOf(item)`, not `item.calendarDate`.
- `missedPrevious` and `nothingMissed` on a fill-up are answers to the same question, never both.
- A problem has no "fixed" field: it is fixed when a live service has its id in `problemId`.
- An entry's `photoId` may name a photo that is only on the other device. A form that cannot find the photo must keep the id.
- Figures shown together must add up: round first, then subtract. Before comparing totals, be sure nothing is missing from them (`fuelMonth` in `insights.js`).

**Sync.** Send/Receive and automatic sync share the merge rules in `sync.js`: later `updatedAt` wins, ties keep the local copy, a merge never removes local data. `settleLastDone` then corrects when jobs were last done, without undoing a deliberate "unknown". Photos and papers never go to the gist: `syncStores` drops the papers unless given `includePrivate`, which only Send does.

**Reminder emails** (`tools/reminders.js`, daily on GitHub) are issues in this public repo. They leave out the odometer and the to-fix list, and the job must never print logbook data or the gist's id to its log. The words "**Coming up:**" that open an issue are how the job knows what it has already said. Needs the secret `GIST_TOKEN`, which only the owner can add; `TIME_ZONE` is optional. The job switches itself on again daily, because GitHub stops scheduled jobs after 60 quiet days; whether that works has not been seen yet.

## Testing

There is no test library. The pretend database, page and GitHub in `tests/helpers/` are only as complete as the app needs, and say so when asked for something they lack: add to them then. A test earns its place by failing when the code is broken, so break the code on purpose once and see it fail. Work dates out from today where the code uses the real clock, and work one out once if two must match.

**`tests/phone.test.js` sees the app.** It opens it in the computer's own Chrome or Edge, shaped like an iPhone 16 Pro Max, with a clock that always says June 15, 2026. `helpers/eyes.js` finds words that are cut off, covered or off center, small buttons and pale text; the test also taps, types, swipes, and compares every screen with its approved picture. A flaw that has to stay for now goes in `KNOWN`, which should be empty.

When a screen is meant to look different:

1. `npm test` puts before, after and the difference side by side in `tests/pictures/changed/`. Look at them: tests know what is broken, not what is ugly.
2. `npm run pictures`, then commit only the pictures that were meant to change (Settings always does, it shows the version).

Pictures are compared only on the kind of computer that took them (`taken-on.txt`), so GitHub skips that one test. A big Chrome update can change them all slightly.

**Only the owner's phone can show:** Safari itself, the real keyboard (what it covers, panels), the launch screen, opening offline from the home screen, the camera, the share sheet, haptic ticks, sounds, what holding a finger on something brings up, how swipes and the swipe-back gesture feel, whether the clock and battery can be read when the app is set to the opposite of the phone, and sync with a real token. Apple's simulator on GitHub's Macs was tried and dropped as too slow (12 to 20 minutes, sometimes no Mac at all). Do not bring it back unless asked.

**In the Browser pane** animations freeze while it is hidden: run `document.getAnimations().forEach((a) => a.finish())` before trusting a screenshot. To clear test data: `indexedDB.deleteDatabase('volvo-logbook')`, then reload.

When editing files by script, never use `String.replace` with a replacement containing `$`. Use `split`/`join` and assert exactly one match.
