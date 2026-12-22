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
  { version: 37, date: '2026-12-22', items: [
    ['The page stays put while you type', 'Tapping Gallons or Total paid no longer pushes the screen up, so you can watch the dial move. A page only moves now if the box you tapped would be behind the keyboard.'],
  ] },
  { version: 36, date: '2026-12-22', items: [
    ['A dial that comes alive', 'The dial on Fill-up is much larger. Open the app and the needle sweeps right across, like the gauges in a car when you turn the key.'],
    ['Your MPG while you type', 'Type the odometer and the gallons, and the needle swings to this tank\'s MPG and says how it compares with your usual. It waits until the numbers make sense.'],
    ['Saved, in color', 'After a save, your color spreads across the card from the dial.'],
  ] },
  { version: 35, date: '2026-12-22', items: [
    ['Tidied up', 'A thin stray line at the ends of some lists is gone, and a pressed or swiped row fills its card right to the edge. The spending table keeps each month on one line.'],
    ['Fill-up says it in place', 'If something is missing, the message is right under the box it is about.'],
  ] },
  { version: 34, date: '2026-12-22', items: [
    ['One Save button', 'The second Save button that sat on top of the keyboard is gone. Put the keyboard away with its own checkmark and tap Save, or scroll up a little to reach Save while you type.'],
    ['After saving a fill-up', 'The keyboard stays away, so you can see the result.'],
    ['Messages where you can see them', 'If something is missing when you save, the reason shows above the keyboard. On a schedule item it is now right under the box it is about.'],
  ] },
  { version: 33, date: '2026-12-22', items: [
    ['No more web page previews', 'Holding your finger on a card, a row or a link no longer brings up a preview of a web page, or selects the words on it.'],
  ] },
  { version: 32, date: '2026-12-22', items: [
    ['Cleaner corners', 'A pressed row in a list no longer shows a faint line at its corners.'],
  ] },
  { version: 31, date: '2026-12-22', items: [
    ['Buttons react to your finger', 'A button turns squarer while you press it and springs back when you let go. A row in a list turns rounder. If your phone is set to reduce motion, they keep their shape.'],
  ] },
  { version: 30, date: '2026-12-22', items: [
    ['A fresher look', 'The page is white with pale cards, and nearly black in dark mode. Color is kept for what matters, so the big cards and buttons are brighter and an overdue job stands out more.'],
    ['Spending and fuel price have their own colors', 'Purple for spending and teal for the price per gallon. They switch to blue if the app itself is close to that color.'],
    ['Easier to scan', 'Headings on Due are larger and dark, so blue now means you can tap it. The + button is solid, and the time buttons under the charts stand apart from each other.'],
  ] },
  { version: 29, date: '2026-12-22', items: [
    ['Small things put straight', 'The words sit in the middle of the "Enter fill-up" button in the photo inbox. The link to waiting photos on Fill-up, and "Back" where an entry is no longer here, are easier to tap. A very long word in the name of a job no longer pushes its label off the card.'],
    ['Large sums fit', 'Once a month or year reaches $10,000, the spending table shows whole dollars, so it fits a small phone.'],
  ] },
  { version: 28, date: '2026-12-22', items: [
    ['Forgotten fill-ups get caught', 'A tank far above your usual MPG is left blank, and the app asks whether you forgot to log one. You can also say the figure is right.'],
    ['Odometer updates in the history', 'They are listed there now, so a mistyped one can be corrected or deleted.'],
    ['Estimates stay estimates', 'An odometer figure the app filled in for you no longer counts as a reading. The history shows it as "about".'],
    ['No record comes first', 'Jobs with no record are assumed due, so they now come right after the overdue ones, ahead of anything only coming up.'],
    ['One name: Service', 'Repairs, maintenance and other costs are all logged under Service. Pick Maintenance and you can choose the job, which updates your schedule.'],
    ['Costs left blank are mentioned', 'Spending and cost per mile say when a cost is missing from them.'],
    ['Reminder emails', 'They no longer mention your mileage, and there is a second one if a job goes from coming up to overdue.'],
    ['Smaller fixes', 'Setup leaves dates blank for you to fill in, and Cancel there returns to Settings. Every odometer box questions an unlikely figure. Finished jobs no longer warn about an old calendar date. The tab you came from stays lit. Photos and car papers get their own backup reminder. The spelling is American throughout.'],
  ] },
  { version: 27, date: '2026-12-22', items: [
    ['Receipts stay put', 'Changing a service on one device no longer loses its receipt photo when the photo is only on the other one.'],
    ['Sync tells the truth', 'Deleting or correcting a service on one device now also corrects when that job was last done, even if the other device changed the job meanwhile. An edit no longer gets lost because the two clocks disagree.'],
    ['Safer updates and imports', 'If the signal drops during an update, the app keeps the version it has until it has all of the new one. An import that fails leaves your logbook as it was, and says so.'],
    ['Fewer dead ends', 'If the phone closes the app\'s storage in the background, the app opens it again by itself. A sync that gets no answer gives up after a minute, and a token pasted with a stray character is questioned.'],
    ['Up to date in the morning', 'Leave the app open overnight and Due is worked out afresh when you come back.'],
    ['Setup asks', 'Ticking a job as done without a date or odometer to go by is now questioned, where it used to be quietly forgotten.'],
  ] },
  { version: 26, date: '2026-12-21', items: [
    ['Saved once', 'A quick double tap on Save no longer saves the same entry twice.'],
    ['Sync holds together', 'If the sync file is deleted on GitHub, your devices find the new one instead of each making their own. Edits made on both before they sync no longer bring back an old "last done" date.'],
    ['What comes first', 'A job far over its miles now comes ahead of one a day late, on Due and in "Due next". A job turns overdue the day after it is due, not at midday on the day.'],
    ['Back where you were', 'Edit on the Saved card brings you back to Fill-up. The back arrow no longer goes round in a circle after a reload, and tapping Fill-up while you are on it keeps what you typed.'],
    ['No more frozen charts', 'A chart where every figure is the same now draws, instead of freezing the app.'],
    ['Smaller fixes', 'The car\'s wheels show in dark mode. Messages on Log a cost sit under the box they are about. "12,5" is questioned instead of read as 125. Searching "$1,250" finds it. Setup has Undo. The app keeps clear of the camera when the phone is on its side.'],
    ['Quicker', 'Searching the history, opening Summary and syncing all do less work, and the reminder emails should no longer stop by themselves after two quiet months.'],
  ] },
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
    ['Your color goes further', 'The page, the cards and the boxes all take on a tint of the color you picked in Settings.'],
    ['Ripples', 'Press anything and a circle spreads from your finger.'],
  ] },
  { version: 23, date: '2026-12-16', items: [
    ['Choose your color', 'Six to pick from, under Appearance in Settings. The buttons, charts and big cards all change to match.'],
    ['Light, dark or automatic', 'Keep the app one way all the time, or let it follow your phone as before.'],
  ] },
  { version: 22, date: '2026-12-16', items: [
    ['Time buttons on the charts', 'See the last 3 months, 6 months, a year, or everything. They appear once you have logged enough to choose from.'],
    ['A + button', 'On Due and Summary. It opens into Fill-up, Repair and Problem, so you can add anything from one place.'],
    ['Friendlier empty screens', 'A small drawing and a button to get you started, where there used to be a line of gray text.'],
    ['What\'s new', 'This list, after each update. To read it again, tap the version number at the bottom of Settings.'],
  ] },
  { version: 21, date: '2026-12-16', items: [
    ['Undo', 'Delete takes one tap, and you have eight seconds to take it back. Changes to an entry can be undone too.'],
    ['Insights', 'Summary says in words what your figures mean, when there is enough logged to be sure.'],
    ['Search your history', 'Type a word, or tap a button such as Repairs or This year.'],
  ] },
  { version: 20, date: '2026-12-15', items: [
    ['Car details', 'Tire pressures, oil, VIN and insurance on one page, under Settings.'],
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
