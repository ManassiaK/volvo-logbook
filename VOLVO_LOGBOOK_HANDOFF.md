# Volvo Logbook: build plan and handoff

A personal app that tracks fuel, maintenance and cost per mile for one car, with reminders by mileage and date.

**The car:** 2013 Volvo S60 T5, 2.5 L five-cylinder turbo, automatic, front-wheel drive. No service records exist from before the current owner.

**The owner:** knows a little HTML, CSS and JS, is comfortable in a terminal, and uses local git with no GitHub account. Wants working results shipped, with short explanations of what was built and why as you go.

## The one rule

Logging must take about ten seconds, and forgetting to log must never break anything. If a feature makes entry slower or punishes a gap, leave it out. Every design choice below follows from this.

## Technical approach

- **Plain HTML, CSS and JavaScript (ES modules). No framework and no build step.** The owner should be able to open any file and follow it, and deploying should mean copying a folder.
- **Installable phone web app (PWA):** a manifest and a service worker so it opens from a home-screen icon and works with no signal at the pump.
- **Data is stored on each device** in IndexedDB. There is no server and no account. The phone and desktop copies are kept in step by a prompted sync (see "Sharing between phone and desktop").
- **Phone first.** Design for a narrow screen and one thumb. The same app must also work well in a desktop browser, where the owner will review history and charts on a wider layout.
- **Units:** miles, US gallons, US dollars.
- **Tests:** keep all maths in pure functions in one module and test them with Node's built-in test runner (`node --test`).

### Suggested file layout

```
index.html
styles.css
manifest.webmanifest
sw.js
js/
  app.js          screen switching and startup
  db.js           IndexedDB read/write
  calc.js         all maths (pure functions, tested)
  schedule.js     default maintenance schedule
  ics.js          calendar file generation
  screens/        one file per screen
tests/
  calc.test.js
```

### Decision to settle with the owner first: hosting

A phone can only install the app from an HTTPS address, so the files need to live on a free static host. The owner has no GitHub account, so offer a host that accepts a folder upload, and walk him through it. Nothing private is uploaded, because the data never leaves the phone. During development, serve the folder locally and test in a desktop browser at phone width.

## Screens

There are four screens and a bottom tab bar.

### 1. Fill-up (the app opens here)

- Three fields with a large number pad: **odometer**, **gallons**, **total paid**.
- Odometer starts prefilled with the last reading, so only the last digits change.
- Price per gallon is calculated and shown, never typed.
- Date defaults to now and is editable.
- Two checkboxes, tucked below: **"Didn't fill to full"** and **"Missed a fill-up before this one"**.
- A **camera button**: snap the pump or odometer into an inbox and finish the entry later.
- Save shows a one-line result ("31.2 MPG, $3.19/gal") and returns to an empty form.

### 2. Due

- A list of maintenance items sorted by urgency, each in one of four states: **overdue**, **coming up**, **fine**, **unknown**.
- Each row shows what is left in both miles and time ("in about 1,200 mi, around March 14").
- Tap a row for **"Done today"**: it logs a service record with today's date and the current estimated odometer, both editable. Cost, who did it (DIY or shop), notes and a receipt photo are optional.
- **"Add to calendar"** on each row (see Reminders).
- A button to log a one-off repair or other cost that is not on the schedule.

### 3. Summary

Three lines and nothing else on first view:

1. What is due next.
2. Cost per mile (all-in), with fuel-only beneath it in smaller type.
3. Last MPG.

Below a "More" tap: MPG over time, price per gallon over time, spending by month, and the full history list with edit and delete.

### 4. Settings

- Edit the maintenance schedule (intervals, enable or disable items, add custom items).
- Update odometer without a fill-up (this is "lazy mode").
- Photo inbox.
- **Sync with other device** (see "Sharing between phone and desktop").
- Export and import (see Backup).
- One-time calendar event for the monthly odometer nudge.

### First-run setup

A single short screen: current odometer, then the schedule list with every item set to **unknown**. The owner ticks any item he can confirm and enters when it was done. Everything else stays unknown. This should take under ten minutes and be skippable.

## Data model

Give every record an `id` (a random UUID, so two devices never clash), `vehicleId`, `createdAt`, `updatedAt` and `deletedAt` (null unless deleted). Deleting a record sets `deletedAt` and hides it; it is not removed, so the deletion can travel to the other device. Only one vehicle exists in the interface, but keep `vehicleId` on everything so a second car can be added later.

| Store | Fields |
|---|---|
| `vehicles` | name, year, model, notes |
| `fillups` | date, odometer, gallons, totalCost, isPartial, missedPrevious, photoId |
| `odometerReadings` | date, odometer (manual updates with no fill-up) |
| `scheduleItems` | name, intervalMiles (or null), intervalMonths (or null), enabled, lastDoneDate, lastDoneOdometer, historyUnknown, note |
| `services` | date, odometer, scheduleItemId (or null for one-offs), title, kind (maintenance / repair / other), cost, doneBy (diy / shop), notes, photoId |
| `photos` | blob, takenAt, linkedTo (or null while in the inbox) |
| `settings` | key, value |

Shrink photos before saving (longest side about 1280 px, JPEG) so storage stays small.

## Calculation rules

Put these in `calc.js` and test each one.

**Current odometer estimate**
- Collect every odometer value from fill-ups, services and manual readings.
- Daily rate = miles covered over the last 90 days of readings, divided by the days between them. With fewer than two readings, use 30 miles a day.
- Estimate = last reading + daily rate × days since that reading.

**MPG (full-tank method)**
- A segment runs from one full fill-up to the next full fill-up.
- Segment MPG = miles between the two full fill-ups ÷ all gallons added after the first one, up to and including the second (this folds partial fills in correctly).
- If any fill-up in the segment has `missedPrevious` set, the segment has no MPG and is left out of averages. Nothing else is affected.

**Cost per mile**
- Fuel-only = fuel cost in valid segments ÷ miles in valid segments.
- All-in = fuel-only + (all service, repair and other costs ÷ total miles tracked, first reading to latest).
- Show a dash until there is enough data. Never show a misleading number.

**Due status for a schedule item**
- If history is unknown: status is **unknown**, shown as "assume due" and sorted near the top.
- Otherwise work out the next due point by miles and by date, and use whichever comes first.
- **Overdue:** past either point. **Coming up:** within 500 miles or 30 days. **Fine:** everything else.
- Estimated due date by mileage = today + miles remaining ÷ daily rate.

## Reminders

A web app cannot reliably send its own notifications without a server, so reminders go on the owner's calendar using downloadable `.ics` files. This needs no account connection.

- **Per item:** "Add to calendar" creates an all-day event on the estimated due date.
- **Monthly nudge:** one repeating event, "Update Volvo odometer," created once from Settings.
- If an item's estimated date later moves by more than 14 days, show a small "calendar date is out of date" note on that row with a button to export a fresh event.

## Starter maintenance schedule

These are starting values, not gospel. Volvo's 2013 schedule runs on 10,000-mile services, with the timing belt, spark plugs and brake fluid at longer intervals. Every value must be editable, and the setup screen should tell the owner to check them against the owner's manual or a Volvo specialist.

| Item | Miles | Months | Note |
|---|---|---|---|
| Engine oil and filter | 7,500 | 12 | Volvo's interval is 10,000; shorter is a common owner choice on a turbo |
| Tyre rotation | 7,500 | none | |
| Brake inspection | 10,000 | 12 | |
| Cabin air filter | 20,000 | 24 | |
| Engine air filter | 40,000 | 48 | Sooner in dusty conditions |
| Brake fluid | 40,000 | 24 | |
| Spark plugs | 60,000 | none | |
| Transmission fluid drain and fill | 50,000 | none | Not in Volvo's schedule; a common precaution |
| Coolant | 100,000 | 120 | Verify |
| Timing belt, tensioner and idler | 120,000 | 120 | Highest priority while history is unknown |
| Accessory belt and tensioner | 120,000 | 120 | Often done with the timing belt |
| Battery test | none | 12 | Before winter |
| Wiper blades | none | 12 | |
| Underbody wash | none | 12 | After road-salt season |
| Winter tyre swap | none | 6 | Disabled by default |

## Sharing between phone and desktop

The owner wants the phone and desktop copies linked, or at least able to share data when prompted. Version one does the prompted kind, because it needs no server and no account.

**How it works for the owner**
- On either device: Settings → **Sync with other device** → **Send**. This creates one sync file and opens the device's share sheet (or downloads the file on desktop), so he can pass it across however he likes: a cloud drive, email to himself, a cable.
- On the other device: **Sync with other device** → **Receive**, then pick the file. The app merges it and reports what changed ("4 fill-ups added, 1 service updated").
- Syncing in both directions is safe, and so is receiving the same file twice.

**Merge rules (put in `calc.js` or a `sync.js` module, and test them)**
- Match records by `id`.
- A record that exists on only one side is added.
- A record on both sides keeps the version with the later `updatedAt`.
- A record with `deletedAt` set stays deleted unless the other side edited it later.
- Merge never wipes local data. Full replace is only available through Import under Backup.
- Schedule items and settings merge the same way, record by record.

**Photos** are left out of the sync file by default to keep it small, with a checkbox to include them.

**Use the Web Share API** for sending files where the browser supports it, and fall back to a normal download.

**Later option, not for version one:** automatic background sync through a small hosted database with a sign-in. The ids, timestamps and merge rules above are chosen so this can be added without changing the data.

## Backup

Data lives in browser storage on each device, so backup matters. A recent sync to the other device also counts as a backup.

- **Export everything** to a single JSON file, and **import** it back.
- **Export CSV** for fill-ups and for services, for use in a spreadsheet.
- If the last export or sync was more than 60 days ago, show one quiet line on the Summary screen.

## Build order

Stop after each stage, show the owner what works, and commit to git.

1. **Skeleton:** file layout, tab bar, IndexedDB wrapper, empty screens.
2. **Fill-ups:** the entry form, history list, edit and delete, MPG and price maths with tests.
3. **Maintenance:** starter schedule, first-run setup, Due screen, "Done today," one-off costs, due-status maths with tests.
4. **Summary:** the three lines, cost per mile, then the "More" charts.
5. **Reminders and backup:** `.ics` export, monthly nudge, JSON and CSV export, import.
6. **Phone install:** manifest, service worker, offline check, icons, hosting walkthrough, desktop layout check.
6b. **Sync:** send and receive, merge rules with tests, tried for real between the phone and the desktop.
7. **Photos:** camera inbox and receipt attachments.

## Out of scope for version one

Do not build these yet: tyre tread tracking, symptom journal, parts and specs sheet, per-trip cost, fault-code log, service-history PDF, a second vehicle in the interface, receipt text recognition, automatic cloud sync, accounts.

## Done means

- A fill-up can be logged in three number entries and one tap, offline.
- Skipping fill-ups for a month leaves every number either correct or blank, never wrong.
- With only a monthly odometer update, the Due screen still gives sensible dates.
- An item with unknown history is clearly flagged until confirmed.
- All data can be exported and restored on a fresh install.
- Entries made on the phone and on the desktop end up identical on both after a sync each way, with nothing lost or duplicated.
- `node --test` passes.
