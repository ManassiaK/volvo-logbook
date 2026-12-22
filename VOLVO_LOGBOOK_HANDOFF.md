# Volvo Logbook: what the app is

A personal app that tracks fuel, maintenance and cost per mile for one car, with reminders by mileage and date. Everything in this file is built. How to work on the code is in [CLAUDE.md](CLAUDE.md).

**The car:** 2013 Volvo S60 T5, 2.5 L five-cylinder turbo, automatic, front-wheel drive. No service records exist from before the current owner.

## The one rule

Logging must take about ten seconds, and forgetting to log must never break anything. If a feature makes entry slower or punishes a gap, leave it out.

## Approach

- Plain HTML, CSS and JavaScript modules. No framework and no build step, so any file can be opened and followed.
- Installable phone web app: opens from a home-screen icon and works with no signal.
- Data is stored on each device. There is no server and no account in the app itself.
- Phone first, one thumb. Also works on a desktop browser for reviewing history and charts.
- The look follows Google's own apps: pill-shaped buttons, large rounded cards on a white page (nearly black in dark mode), colour kept for what matters, and a ripple that spreads from your finger when you press something, while a button turns squarer and a list row rounder. The lettering, Google Sans Flex, is stored in the app, so it needs no signal.
- On an iPhone 16 Pro Max it opens on a launch screen (the icon on the page's background) instead of a blank one.
- Units: miles, US gallons, US dollars.

## Screens

Four tabs. The Due tab carries a red count of overdue items plus urgent problems, and the Settings tab a count, in the app's colour, of photos waiting in the inbox; neither shows at zero. A screen reached from inside another (an entry, a chart, the schedule, the inbox) grows out of the row or card that was tapped, shows a back arrow beside its title, and shrinks into its place again on the way back, returning to where the list had been scrolled to. Nothing is added on top of the keyboard, whose own checkmark puts it away. Tapping a box moves the page only if the keyboard would cover it. While the keyboard is up, a form can be scrolled until its Save button is clear of it.

Lists and overviews open with a large title that shrinks into a slim bar as they scroll. Fill-up and the other forms keep the slim one, so that Save stays within reach.

Due and Summary have a + button in the corner. It opens into Odometer, Problem, Service and Fill-up; saving or cancelling returns to the tab it was opened from. The first two are quick, so they open in a panel that slides up over the screen. It closes with Cancel, by dragging it down, or by tapping outside it (unless something has been typed).

Rows in the history can be swiped sideways to delete them, and a problem on Due to mark it fixed. Both can also be done by tapping.

A screen or list with nothing in it yet shows a small drawing, a sentence and one button to get started. Before anything is logged, that is nearly all of Summary.

After an update, Summary opens with a "What's new" card and its tab has a dot, until "Got it" is tapped. The whole list is behind the version number at the bottom of Settings.

Delete takes one tap. After a delete, or a change to an entry, a dark bar above the tabs offers Undo for eight seconds. Undo brings back everything that went with it: the photo, and the "last done" of a maintenance item.

**Fill-up** (the app opens here)
- A card with a large dial sits above the blank form: the last tank's MPG, the average, and the price last paid. When the app is opened, or come back to after more than a minute, the needle sweeps right across before it settles. The needle points straight up at the average and leans left or right as the last tank was worse or better (full swing is 25% either way). No honest MPG means a dash and no needle. Tapping the card opens Summary.
- Once the odometer and gallons are typed, the card shows the MPG of this tank instead, by the same sum as a saved one, with how it compares ("11% better than usual", once there are three tanks to go by). It goes back to the last tank while there is nothing honest to show: a number half typed (150% of the usual or more), not filled to full, a missed fill-up.
- Odometer (prefilled with the last reading), then gallons and total paid side by side. Price per gallon is calculated, never typed.
- Date defaults to now. Two tucked-away switches: "Didn't fill to full" and "Missed a fill-up before this one".
- A gentle hint, never a block, if the odometer went down, did not move, or jumped more than 3,000 miles from the reading before it.
- "Snap a photo for later" puts a picture in the inbox to enter properly another time.
- Save returns to an empty form, and the dial card shows that entry's result once ("Saved, 31.2 MPG, $3.19/gal") with an Edit button. If there is no MPG, the card shows the price and says why.
- If the MPG comes out far above the usual, it is left blank and a card asks "Did you forget to log a fill-up?". Yes marks one as missed; "No, it is right" lets the figure count.

**Due**
- "To fix" at the top: problems noticed and not fixed yet. Adding one asks what is wrong, how urgent it is (urgent, soon, can wait), when it was noticed, and optional notes. Most urgent first, then the oldest. Tap one to edit or delete it. With none, the list is a single line.
- "Fixed" on a problem opens the repair form with its name and notes filled in. Saving that puts the repair in the history and takes the problem off the list. Deleting the repair later puts the problem back.
- Maintenance items sorted by urgency. Overdue and coming up get a card each; the fine ones are slim rows sharing one card. Items with no record are assumed due, so they come between overdue and coming up, in one folded group, each showing only its name and why it matters.
- Every job has its own picture on a coloured circle (an oil drop, a brake disc), here and in the schedule, setup, Summary and the service history. Jobs you add are matched on the words in their name; anything unrecognised gets a spanner.
- Each row shows what is left in miles and time, and a bar of how much of the interval is used up (whichever of miles and time is further along). Tap for "Done today", which logs a service with editable date and odometer; cost, who did it, notes and a receipt photo are optional. An item that goes by mileage alone needs the odometer (a best guess will do), or it could never leave the "no record" group.
- A calendar button per row (a tick once it is on your calendar, amber if that date has gone out of date; it starts afresh once the job is done). Other repairs and costs are logged from the + button, under Service. With the type Maintenance it asks which job on the schedule it was, and updates that job.

**Summary**
- The main card is the last tank's MPG in very large figures, with a sentence comparing it with the tanks before ("A little better than usual", once there are three to go by) and a sketch of every tank. Below it: what is due next, then four small cards: spending this month, price per gallon, and cost per mile (all-in, and fuel alone). The big numbers count up from zero when the screen opens, as does the MPG on the Fill-up dial, and the charts draw themselves.
- Tapping the MPG, spending or price card opens its chart on a screen of its own, with the same figures as a table underneath. Touching a chart shows the exact figure and date at that point. Spending and all-in cost per mile say so when a service has no cost written down.
- Buttons under each chart choose how far back it goes: 3 months, 6 months, 1 year or all. Only the ones that make a difference are there, so a new logbook has none. The average shown is for the stretch chosen. Spending over more than two years is shown by year. Once any total in the spending table reaches $10,000, the whole table is in whole dollars, so that it fits a small phone.
- One insight in plain words, the most useful one (the rest are with the chart they are about), such as "MPG is down 8%" or "$39 less on fuel", with the figures behind them. They compare the last three tanks with those before, last month's fuel with the month before (never this month, which is not over), the best tank so far, and the lowest or highest price lately. Each stays quiet unless there is enough logged to be sure and the difference is worth mentioning, so often there is no card at all.
- Folded away below: the full history (fill-ups, services, odometer updates) with edit and delete.
- The history has a search box and filter buttons (Fuel, Repairs, Maintenance, Other, Odometer, This year). Search looks at names, notes, dates, odometers and costs, and treats "tire" and "tyre" as the same word. The line above the results says how many there are and what they cost in all, and says so if some have no cost.
- One quiet line if nothing has been backed up or synced for 60 days, and another if automatic sync is on but failing. With sync on, photos and the car's papers get their own line if they have waited 60 days for a backup file.

**Settings**
- Each section starts with a small coloured circle and picture, so it can be found by colour.
- Update odometer without a fill-up.
- Car details: tyre size and pressures, oil, wiper sizes, battery; and the papers (VIN, plate, insurance). Tap a paper to copy it, or the insurance phone to call. Only what has been filled in is shown.
- Maintenance schedule: intervals, enable or disable, custom items.
- Setup again, to tick off several items on one screen.
- Photo inbox.
- Reminders: monthly odometer nudge for the calendar.
- Automatic sync, Sync by hand, Backup (see below).
- Appearance (per device): Automatic, Light or Dark, where Automatic follows the phone; and a colour for the app, from Blue, Teal, Green, Purple, Berry and Graphite. It colours the big cards, the buttons and anything that can be tapped, and gives the pale cards a hint of it; the page is white or nearly black whichever is chosen. Spending is always purple and the price per gallon teal, or blue if the app is close to that colour. Red, amber and green still mean overdue, due soon and fine, whatever the colour. The icon and launch screen stay as they are.
- Sounds on or off (per device).
- The version number.

**First-run setup:** current odometer, then the schedule with every item unknown. Tick what can be confirmed. Skippable, and it can be opened again from Settings.

## Data model

Every record has `id` (random UUID), `vehicleId`, `createdAt`, `updatedAt`, `deletedAt`. Deleting sets `deletedAt` and hides the record, so the deletion can travel to the other device. Only one vehicle exists in the interface, but `vehicleId` is on everything.

| Store | Fields |
|---|---|
| `vehicles` | name, year, model, notes |
| `fillups` | date, odometer, gallons, totalCost, isPartial, missedPrevious, nothingMissed (the owner says a very high MPG is right), photoId |
| `odometerReadings` | date, odometer |
| `scheduleItems` | name, intervalMiles, intervalMonths, enabled, lastDoneDate, lastDoneOdometer, historyUnknown, note, sortOrder, calendarDate, calendarRound |
| `services` | date, odometer, odometerEstimated, scheduleItemId (null for one-offs), problemId (only if it fixed a problem), title, kind, cost, doneBy, notes, photoId |
| `problems` | title, urgency (urgent, soon, later), date (when noticed), notes |
| `carDetails` | two records with fixed ids: `facts` (tyres, oil, parts) and `papers` (VIN, plate, insurance) |
| `photos` | blob, takenAt, linkedTo (null while in the inbox) |
| `settings` | key, value |

## Calculation rules

All in `js/calc.js`, each tested.

**Current odometer estimate**
- Readings come from fill-ups, services and manual updates. An estimate the app filled in for a service is not one.
- Daily rate = miles over the last 90 days of readings ÷ days between them. With fewer than two readings, or less than a week of them, 30 miles a day.
- Estimate = last reading + daily rate × days since.

**MPG (full-tank method)**
- A segment runs from one full fill-up to the next.
- MPG = miles between them ÷ all gallons added after the first, up to and including the second. Partial fills fold in.
- A segment containing a "missed previous" fill-up has no MPG and is left out of averages.
- Likely typos are left blank: if the odometer did not go up, that segment and the next have no MPG; nor does anything above 100 MPG.
- A tank 1.5 times the usual or more is left blank until the owner says nothing was missed. The usual is the middle one of the other tanks, and there must be three.

**Cost per mile**
- Fuel-only = fuel cost in valid segments ÷ miles in valid segments.
- All-in = fuel-only + (all service and repair costs ÷ total miles tracked).
- A dash until there is enough data. Never a misleading number.

**Due status**
- Unknown history: "assume due", ranked after overdue and before coming up.
- Otherwise the next due point by miles and by date, whichever comes first.
- Overdue: past either. Coming up: within 500 miles or 30 days. Fine: the rest.
- Due date by mileage = today + miles remaining ÷ daily rate.

## Maintenance schedule

The starter list is in `js/schedule.js`. The values are starting points, not gospel: every one is editable, and setup tells the owner to check them against the manual or a Volvo specialist.

## Reminders

A web app cannot send its own notifications without a server. There are two kinds of reminder.

**Email (optional).** With automatic sync on and a token added to the repo as the `GIST_TOKEN` secret, GitHub checks the logbook once a day and opens an issue for each item that is overdue or coming up. GitHub emails the owner about it, emails again if a coming-up item becomes overdue, and the issue closes itself once the item is logged as done. Problems on the to-fix list are never sent this way, because the repo's issues are public, and the odometer is left out for the same reason.

**Calendar files (`.ics`).**

- Per item: an all-day event on the estimated due date.
- Monthly: one repeating "Update Volvo odometer" event.
- If an item's date later moves by more than 14 days, its row says the calendar date is out of date and offers a fresh event.

## Sync between phone and desktop

Both kinds use the same merge rules (`js/sync.js`, tested):

- Records are matched by `id`. One that exists on only one side is added.
- On both sides, the later `updatedAt` wins.
- A deleted record stays deleted unless the other side edited it later.
- A merge never removes local data. Syncing either way, or twice, is safe.

**Automatic.** The owner creates a GitHub access token with only the `gist` permission and pastes it into Settings on each device. The app keeps one secret gist up to date and syncs on open, on return, and just after each save. The token stays on the device. Photos and the car's papers are not included. If the token expires, sync stops with a plain message (in Settings, and one line on Summary) until sync is turned off and on again with a new one.

"Secret" is GitHub's word for unlisted. Nobody can find or search for the gist, but anyone who had its exact link could read it, so the link (the gist's id) is never shown or logged anywhere.

**By hand.** Send makes one file and opens the share sheet (or downloads it); Receive merges it and reports what changed ("4 fill-ups added, 1 service updated"). Photos travel this way, with a switch.

## Backup

- Export everything, photos included, to one JSON file; import replaces everything on the device. With automatic sync on, the next sync then merges the synced copy back in, and the import screen says so.
- CSV export for fill-ups and for services.
- A successful sync counts as a backup of the logbook, but not of photos or the car's papers.

## Not built

Tyre tread tracking, several jobs on one service entry, cost forecast, per-trip cost, fault-code log, service-history PDF, a second vehicle in the interface, receipt text recognition, accounts.
