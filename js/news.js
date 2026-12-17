// news.js: what changed in each version, in words for the person using it.
//
// After an update the newest entries are shown on a card at the top of
// Summary, until "Got it" is tapped. All of them are on the "What's new"
// screen, reached from the version number at the bottom of Settings.
//
// Every release adds an entry at the top of CHANGES. tests/news.test.js
// fails if the newest one does not match js/version.js.

// Which version's news this device has seen. It starts with "local:" because
// each device updates in its own time.
export const SEEN_KEY = 'local:seenVersion';

// The last version before there was a What's new card.
export const BEFORE_NEWS = 21;

export const CHANGES = [
  { version: 25, date: '2026-12-17', items: [
    ['A calmer Summary', 'Your last MPG in very large figures, with a sentence saying how it compares. The charts are small previews: tap one to open it full screen.'],
    ['Cards that open up', 'Tap an entry or a job and its card grows into the next screen. Go back and it shrinks into its place again.'],
    ['Swipe a row', 'Swipe a fill-up or a service sideways to delete it, or a problem to mark it fixed. Undo works as always.'],
    ['Quick panels', 'Updating the odometer and adding a problem now slide up from the bottom, so you keep your place. The odometer is in the + menu too.'],
    ['Large titles', 'Each list opens with a big title that shrinks out of the way as you scroll.'],
    ['Solid icons and a new app icon', 'The tab you are on fills in, and the app has a new icon to match the dial on Fill-up.'],
  ] },
  { version: 24, date: '2026-12-16', items: [
    ['A new look', 'The whole app now follows the style of Google\'s apps: pill-shaped buttons, big rounded cards with no shadows, and a rounder lettering.'],
    ['Your colour goes further', 'The page, the cards and the boxes all take on a tint of the colour you picked in Settings.'],
    ['Ripples', 'Press anything and a circle spreads from your finger.'],
  ] },
  { version: 23, date: '2026-12-16', items: [
    ['Choose your colour', 'Six to pick from, under Appearance in Settings. The buttons, charts and big cards all change to match.'],
    ['Light, dark or automatic', 'Keep the app one way all the time, or let it follow your phone as before.'],
  ] },
  { version: 22, date: '2026-12-16', items: [
    ['Time buttons on the charts', 'See the last 3 months, 6 months, a year, or everything. They appear once you have logged enough to choose from.'],
    ['A + button', 'On Due and Summary. It opens into Fill-up, Repair and Problem, so you can add anything from one place.'],
    ['Friendlier empty screens', 'A small drawing and a button to get you started, where there used to be a line of grey text.'],
    ['What\'s new', 'This list, after each update. To read it again, tap the version number at the bottom of Settings.'],
  ] },
  { version: 21, date: '2026-12-16', items: [
    ['Undo', 'Delete takes one tap, and you have eight seconds to take it back. Changes to an entry can be undone too.'],
    ['Insights', 'Summary says in words what your figures mean, when there is enough logged to be sure.'],
    ['Search your history', 'Type a word, or tap a button such as Repairs or This year.'],
  ] },
  { version: 20, date: '2026-12-15', items: [
    ['Car details', 'Tyre pressures, oil, VIN and insurance on one page, under Settings.'],
  ] },
  { version: 19, date: '2026-12-15', items: [
    ['A to-fix list', 'Note a problem on Due when you notice it, and tap Fixed when it is done.'],
  ] },
  { version: 18, date: '2026-12-14', items: [
    ['A new Summary', 'Bigger charts, with the important figures at the top.'],
    ['Pictures for every job', 'An oil drop, a brake disc and so on, wherever a job is listed.'],
  ] },
  { version: 17, date: '2026-12-13', items: [
    ['A back arrow', 'Screens slide in and out, and going back returns you to where you were.'],
    ['Counts on the tabs', 'What is overdue, and how many photos are waiting.'],
  ] },
];

/**
 * The versions newer than the one last seen, newest first. Nothing if this
 * device has no note of one, which means it has only just started.
 */
export const newsSince = (seen, changes = CHANGES) =>
  (Number.isFinite(seen) ? changes.filter((change) => change.version > seen) : []);
