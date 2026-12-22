// Run with:  npm test   (or: node --test)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pricePerGallon,
  sortByDate,
  lastReading,
  mpgSegments,
  mpgByFillup,
  averageMpg,
} from '../js/calc.js';

// Shorthand for building a fill-up. Day 1 is 1 Jan 2026.
function fill(id, day, odometer, gallons, extra = {}) {
  return {
    id,
    date: new Date(Date.UTC(2026, 0, day)).toISOString(),
    odometer,
    gallons,
    totalCost: gallons * 3,
    isPartial: false,
    missedPrevious: false,
    ...extra,
  };
}

// ---------- pricePerGallon ----------

test('pricePerGallon divides total by gallons', () => {
  assert.equal(pricePerGallon(40, 12.5), 3.2);
});

test('pricePerGallon gives null rather than a nonsense number', () => {
  assert.equal(pricePerGallon(40, 0), null);
  assert.equal(pricePerGallon(40, -1), null);
  assert.equal(pricePerGallon(NaN, 10), null);
  assert.equal(pricePerGallon(undefined, 10), null);
});

// ---------- sorting and last reading ----------

test('sortByDate orders oldest first and does not change the original', () => {
  const input = [fill('b', 5, 200, 10), fill('a', 1, 100, 10)];
  assert.deepEqual(sortByDate(input).map((f) => f.id), ['a', 'b']);
  assert.equal(input[0].id, 'b');
});

test('lastReading returns the newest record, or null when there are none', () => {
  assert.equal(lastReading([]), null);
  assert.equal(lastReading([fill('b', 5, 200, 10), fill('a', 1, 100, 10)]).id, 'b');
});

// ---------- MPG ----------

test('one fill-up alone has no MPG', () => {
  assert.deepEqual(mpgSegments([fill('a', 1, 1000, 12)]), []);
});

test('two full fill-ups give miles divided by the second fill', () => {
  const segs = mpgSegments([fill('a', 1, 1000, 12), fill('b', 8, 1300, 10)]);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].miles, 300);
  assert.equal(segs[0].gallons, 10);
  assert.equal(segs[0].cost, 30);
  assert.equal(segs[0].mpg, 30);
});

test('entry order does not matter, only dates', () => {
  const segs = mpgSegments([fill('b', 8, 1300, 10), fill('a', 1, 1000, 12)]);
  assert.equal(segs[0].mpg, 30);
});

test('a partial fill is folded into the next full one', () => {
  const segs = mpgSegments([
    fill('a', 1, 1000, 12),
    fill('b', 4, 1150, 4, { isPartial: true }),
    fill('c', 8, 1300, 6),
  ]);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].miles, 300);
  assert.equal(segs[0].gallons, 10); // 4 + 6
  assert.equal(segs[0].mpg, 30);
  assert.equal(segs[0].endId, 'c');
});

test('partial fills before the first full fill-up are ignored', () => {
  const segs = mpgSegments([
    fill('p', 1, 900, 5, { isPartial: true }),
    fill('a', 2, 1000, 12),
    fill('b', 8, 1300, 10),
  ]);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].gallons, 10);
});

test('a missed fill-up blanks only its own segment', () => {
  const segs = mpgSegments([
    fill('a', 1, 1000, 12),
    fill('b', 8, 1300, 10),
    fill('c', 20, 1900, 10, { missedPrevious: true }), // 600 mi on "10 gal" would be a lie
    fill('d', 27, 2200, 10),
  ]);
  assert.deepEqual(segs.map((s) => s.mpg), [30, null, 30]);
  assert.deepEqual(segs.map((s) => s.valid), [true, false, true]);
});

test('a missed flag on a partial fill blanks the segment it sits in', () => {
  const segs = mpgSegments([
    fill('a', 1, 1000, 12),
    fill('b', 4, 1150, 4, { isPartial: true, missedPrevious: true }),
    fill('c', 8, 1300, 6),
  ]);
  assert.equal(segs[0].mpg, null);
});

test('an odometer that goes backwards gives no MPG, not a negative one', () => {
  const segs = mpgSegments([fill('a', 1, 1300, 12), fill('b', 8, 1000, 10)]);
  assert.equal(segs[0].mpg, null);
});

test('mpgByFillup maps the closing fill-up of each valid segment', () => {
  const map = mpgByFillup([
    fill('a', 1, 1000, 12),
    fill('b', 8, 1300, 10),
    fill('c', 20, 1900, 10, { missedPrevious: true }),
  ]);
  assert.equal(map.get('b'), 30);
  assert.equal(map.has('a'), false);
  assert.equal(map.has('c'), false);
});

test('averageMpg is total miles over total gallons, skipping invalid segments', () => {
  const segs = mpgSegments([
    fill('a', 1, 1000, 12),
    fill('b', 8, 1300, 10),  // 300 mi / 10 gal = 30
    fill('c', 15, 1400, 5),  // 100 mi / 5 gal  = 20
    fill('d', 30, 2400, 10, { missedPrevious: true }),
  ]);
  // (300 + 100) / (10 + 5), not the plain average of 30 and 20
  assert.equal(averageMpg(segs), 400 / 15);
});

test('averageMpg is null with nothing to average', () => {
  assert.equal(averageMpg([]), null);
});

// =====================================================================
// Odometer estimate
// =====================================================================

import {
  DEFAULT_DAILY_MILES,
  collectReadings,
  dailyRate,
  estimateOdometer,
  addMonths,
  dueStatus,
  sortDue,
  lastDoneUpdate,
  calendarDaysBetween,
  overdueCount,
  dueProgress,
} from '../js/calc.js';

const DAY = 24 * 60 * 60 * 1000;
const day = (n) => new Date(Date.UTC(2026, 0, n)); // day 1 = 1 Jan 2026
const reading = (n, odometer) => ({ date: day(n).toISOString(), odometer });

test('collectReadings merges lists, sorts them and drops records without an odometer', () => {
  const out = collectReadings([reading(10, 500)], [reading(1, 100), { date: day(5).toISOString(), odometer: null }]);
  assert.deepEqual(out.map((r) => r.odometer), [100, 500]);
});

test('dailyRate falls back to 30 a day with fewer than two readings', () => {
  assert.equal(dailyRate([]), DEFAULT_DAILY_MILES);
  assert.equal(dailyRate([reading(1, 1000)]), DEFAULT_DAILY_MILES);
});

test('dailyRate is miles over days between readings', () => {
  assert.equal(dailyRate([reading(1, 1000), reading(11, 1400)]), 40);
});

test('dailyRate only uses the 90 days before the latest reading', () => {
  // A long trip a year ago should not count. Recent: 600 miles in 30 days.
  const readings = [reading(-400, 1000), reading(-390, 9000), reading(1, 10000), reading(31, 10600)];
  assert.equal(dailyRate(readings), 20);
});

test('dailyRate reaches back one reading when recent ones span under a week', () => {
  // Only two recent readings 2 days apart, plus one from 200 days earlier.
  const readings = [reading(-199, 4000), reading(1, 10000), reading(3, 10400)];
  assert.equal(dailyRate(readings), (10400 - 4000) / 202);
});

test('dailyRate will not judge from less than a week of history', () => {
  assert.equal(dailyRate([reading(1, 1000), reading(3, 1600)]), DEFAULT_DAILY_MILES);
});

test('dailyRate never goes negative', () => {
  assert.equal(dailyRate([reading(1, 2000), reading(11, 1000)]), 0);
});

test('estimateOdometer is null with no readings', () => {
  assert.equal(estimateOdometer([], day(1)), null);
});

test('estimateOdometer adds the daily rate for each day since the last reading', () => {
  const est = estimateOdometer([reading(1, 1000), reading(11, 1400)], day(16));
  assert.equal(est.dailyRate, 40);
  assert.equal(est.odometer, 1600); // 1400 + 5 days x 40
  assert.equal(est.last.odometer, 1400);
});

test('estimateOdometer with one reading uses 30 miles a day', () => {
  assert.equal(estimateOdometer([reading(1, 1000)], day(11)).odometer, 1300);
});

test('a month of silence still gives a sensible estimate', () => {
  // Monthly odometer updates only: 900 miles in 30 days, then nothing for 30 more.
  const est = estimateOdometer([reading(1, 50000), reading(31, 50900)], day(61));
  assert.equal(est.odometer, 51800);
});

// =====================================================================
// Due status
// =====================================================================

test('addMonths keeps the day of the month and clamps at month end', () => {
  const a = addMonths(new Date(2026, 0, 15, 12), 12);
  assert.deepEqual([a.getFullYear(), a.getMonth(), a.getDate()], [2027, 0, 15]);
  const b = addMonths(new Date(2026, 0, 31, 12), 1);
  assert.deepEqual([b.getFullYear(), b.getMonth(), b.getDate()], [2026, 1, 28]);
});

const NOW = new Date(2026, 5, 15, 12); // 15 June 2026, local time
const daysAgo = (n) => new Date(+NOW - n * DAY).toISOString();
const car = { odometer: 100000, dailyRate: 40, now: NOW };

function sched(extra) {
  return {
    intervalMiles: null, intervalMonths: null,
    lastDoneDate: null, lastDoneOdometer: null,
    historyUnknown: false, ...extra,
  };
}

test('unknown history is unknown, whatever else is set', () => {
  const due = dueStatus(sched({ intervalMiles: 7500, lastDoneOdometer: 99000, historyUnknown: true }), car);
  assert.equal(due.status, 'unknown');
  assert.equal(due.milesLeft, null);
});

test('fine: plenty of miles and time left', () => {
  const due = dueStatus(
    sched({ intervalMiles: 7500, intervalMonths: 12, lastDoneOdometer: 98000, lastDoneDate: daysAgo(60) }), car);
  assert.equal(due.status, 'fine');
  assert.equal(due.milesLeft, 5500);
  assert.equal(due.dueOdometer, 105500);
});

test('estimated due date by mileage is today plus miles left over daily rate', () => {
  const due = dueStatus(sched({ intervalMiles: 7500, lastDoneOdometer: 98000 }), car);
  // 5,500 miles at 40 a day = 137.5 days
  assert.equal(+due.dueDate, +NOW + 137.5 * DAY);
});

test('coming up: within 500 miles', () => {
  const due = dueStatus(sched({ intervalMiles: 7500, lastDoneOdometer: 92900 }), car);
  assert.equal(due.milesLeft, 400);
  assert.equal(due.status, 'soon');
});

test('coming up: within 30 days by the calendar', () => {
  const lastDone = addMonths(new Date(+NOW + 20 * DAY), -12).toISOString(); // due in 20 days
  const due = dueStatus(sched({ intervalMonths: 12, lastDoneDate: lastDone }), car);
  assert.equal(due.status, 'soon');
  assert.equal(Math.round(due.timeDaysLeft), 20);
});

test('overdue by miles: the due date is the day the miles ran out', () => {
  const due = dueStatus(sched({ intervalMiles: 7500, lastDoneOdometer: 92000 }), car);
  assert.equal(due.milesLeft, -500);
  assert.equal(due.status, 'overdue');
  assert.equal(+due.dueDate, +NOW - 12.5 * DAY); // 500 miles at 40 a day
});

test('overdue by miles with no daily rate to go on is due today', () => {
  const due = dueStatus(sched({ intervalMiles: 7500, lastDoneOdometer: 92000 }), { ...car, dailyRate: 0 });
  assert.equal(+due.dueDate, +NOW);
});

test('far over by miles sorts ahead of just over by date', () => {
  const belt = { item: { name: 'belt', sortOrder: 2 }, due: dueStatus(sched({ intervalMiles: 7500, lastDoneOdometer: 87500 }), car) };
  const wipers = { item: { name: 'wipers', sortOrder: 1 }, due: dueStatus(sched({ intervalMonths: 12, lastDoneDate: addMonths(new Date(+NOW - DAY), -12).toISOString() }), car) };
  assert.equal(belt.due.status, 'overdue');
  assert.equal(wipers.due.status, 'overdue');
  assert.deepEqual(sortDue([wipers, belt]).map((row) => row.item.name), ['belt', 'wipers']);
});

test('an item is due all through its due day, and overdue from the next', () => {
  const lastDone = new Date(2025, 5, 15, 12).toISOString(); // a year before NOW, at midday
  const morning = dueStatus(sched({ intervalMonths: 12, lastDoneDate: lastDone }), { ...car, now: new Date(2026, 5, 15, 9) });
  const evening = dueStatus(sched({ intervalMonths: 12, lastDoneDate: lastDone }), { ...car, now: new Date(2026, 5, 15, 21) });
  const nextDay = dueStatus(sched({ intervalMonths: 12, lastDoneDate: lastDone }), { ...car, now: new Date(2026, 5, 16, 9) });
  assert.equal(morning.status, 'soon');
  assert.equal(evening.status, 'soon');
  assert.equal(evening.timeDaysLeft, 0);
  assert.equal(nextDay.status, 'overdue');
  assert.equal(nextDay.timeDaysLeft, -1);
});

test('overdue by date even with miles to spare', () => {
  const due = dueStatus(
    sched({ intervalMiles: 7500, intervalMonths: 12, lastDoneOdometer: 99000, lastDoneDate: daysAgo(400) }), car);
  assert.equal(due.status, 'overdue');
  assert.equal(due.milesLeft, 6500);
});

test('whichever comes first sets the due date', () => {
  // Miles run out in 25 days (1,000 mi at 40/day); the calendar says ~5 months.
  const lastDone = addMonths(new Date(+NOW + 150 * DAY), -12).toISOString();
  const due = dueStatus(
    sched({ intervalMiles: 7500, intervalMonths: 12, lastDoneOdometer: 93500, lastDoneDate: lastDone }), car);
  assert.equal(+due.dueDate, +NOW + 25 * DAY);
  assert.equal(due.status, 'fine'); // more than 500 miles and more than 30 calendar days
});

test('an item with only a months interval works without any odometer', () => {
  const due = dueStatus(sched({ intervalMonths: 12, lastDoneDate: daysAgo(30) }),
    { odometer: null, dailyRate: 30, now: NOW });
  assert.equal(due.status, 'fine');
  assert.equal(due.milesLeft, null);
});

test('not enough to go on is unknown, not a guess', () => {
  // Miles-only item where only the date is known.
  assert.equal(dueStatus(sched({ intervalMiles: 7500, lastDoneDate: daysAgo(30) }), car).status, 'unknown');
  // Miles-only item but the car has no odometer reading at all.
  assert.equal(
    dueStatus(sched({ intervalMiles: 7500, lastDoneOdometer: 99000 }), { odometer: null, dailyRate: 30, now: NOW }).status,
    'unknown');
});

test('a parked car (zero daily rate) gives miles left but no mileage date', () => {
  const due = dueStatus(sched({ intervalMiles: 7500, lastDoneOdometer: 98000 }), { ...car, dailyRate: 0 });
  assert.equal(due.milesLeft, 5500);
  assert.equal(due.dueDate, null);
  assert.equal(due.status, 'fine');
});

test('sortDue puts overdue first, then unknown ("assume due"), then coming up, then fine', () => {
  const row = (name, status, daysAway, sortOrder = 0) => ({
    item: { name, sortOrder },
    due: { status, dueDate: daysAway == null ? null : new Date(+NOW + daysAway * DAY) },
  });
  const sorted = sortDue([
    row('fine-later', 'fine', 300),
    row('soon', 'soon', 10),
    row('unknown-b', 'unknown', null, 2),
    row('fine-sooner', 'fine', 100),
    row('overdue', 'overdue', 0),
    row('unknown-a', 'unknown', null, 1),
  ]);
  assert.deepEqual(sorted.map((r) => r.item.name),
    ['overdue', 'unknown-a', 'unknown-b', 'soon', 'fine-sooner', 'fine-later']);
});

// dueProgress is given the item and what dueStatus made of it.
const progressOf = (item, theCar = car) => dueProgress(item, dueStatus(item, theCar));
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test('dueProgress: no bar for an item with no record', () => {
  assert.equal(progressOf(sched({ intervalMiles: 7500, lastDoneOdometer: 99000, historyUnknown: true })), null);
  // Known history, but not enough to go on (a miles item with only a date).
  assert.equal(progressOf(sched({ intervalMiles: 7500, lastDoneDate: daysAgo(30) })), null);
});

test('dueProgress by miles: the share of the interval driven', () => {
  // Done at 98,000, every 7,500, now at 100,000: 2,000 of 7,500 used.
  near(progressOf(sched({ intervalMiles: 7500, lastDoneOdometer: 98000 })), 2000 / 7500);
});

test('dueProgress by time: the share of the interval gone by', () => {
  const lastDone = daysAgo(100);
  const item = sched({ intervalMonths: 12, lastDoneDate: lastDone });
  const wholeInterval = (+addMonths(lastDone, 12) - Date.parse(lastDone)) / DAY;
  near(progressOf(item), 100 / wholeInterval);
});

test('dueProgress goes by whichever of miles and time is further along', () => {
  // 2,000 of 7,500 miles (27%), but 300 days of a year (82%).
  const byTime = progressOf(sched({
    intervalMiles: 7500, intervalMonths: 12, lastDoneOdometer: 98000, lastDoneDate: daysAgo(300),
  }));
  assert.ok(byTime > 0.8 && byTime < 0.85);
  // 7,000 of 7,500 miles (93%), and 30 days of a year (8%).
  near(progressOf(sched({
    intervalMiles: 7500, intervalMonths: 12, lastDoneOdometer: 93000, lastDoneDate: daysAgo(30),
  })), 7000 / 7500);
});

test('dueProgress stops at full when overdue, and at empty when just done', () => {
  assert.equal(progressOf(sched({ intervalMiles: 7500, lastDoneOdometer: 90000 })), 1); // 2,500 over
  assert.equal(progressOf(sched({ intervalMonths: 12, lastDoneDate: daysAgo(500) })), 1);
  assert.equal(progressOf(sched({ intervalMiles: 7500, lastDoneOdometer: 100000 })), 0);
  // "Last done" at a higher odometer than the car is thought to be at now.
  assert.equal(progressOf(sched({ intervalMiles: 7500, lastDoneOdometer: 100300 })), 0);
});

test('overdueCount counts only what is known to be late', () => {
  const row = (status) => ({ item: {}, due: { status } });
  assert.equal(overdueCount([]), 0);
  assert.equal(overdueCount([row('fine'), row('soon'), row('unknown')]), 0);
  assert.equal(overdueCount([row('overdue'), row('unknown'), row('overdue'), row('soon')]), 2);
});

// =====================================================================
// Summary figures
// =====================================================================

import { averagePrice, lastMpg, dialPosition, costPerMile, monthlySpending, MIN_MILES_FOR_ALL_IN } from '../js/calc.js';

test('lastMpg is the newest valid tank, skipping a blanked one', () => {
  const segs = mpgSegments([
    fill('a', 1, 1000, 12),
    fill('b', 8, 1300, 10),                             // 30
    fill('c', 15, 1500, 10),                            // 20
    fill('d', 30, 2400, 10, { missedPrevious: true }),  // none
  ]);
  assert.equal(lastMpg(segs), 20);
  assert.equal(lastMpg([]), null);
});

test('the dial points straight up at the average and leans with the tank', () => {
  assert.equal(dialPosition(24, 24), 0.5);
  assert.equal(dialPosition(30, 24), 1);     // 25% better: far right
  assert.equal(dialPosition(18, 24), 0);     // 25% worse: far left
  assert.equal(dialPosition(27, 24), 0.75);  // half way to the right-hand end
  assert.equal(dialPosition(21, 24), 0.25);
});

test('the dial stays pinned at an end for a tank far from the average', () => {
  assert.equal(dialPosition(40, 24), 1);
  assert.equal(dialPosition(10, 24), 0);
});

test('the dial has no needle when a figure is missing', () => {
  assert.equal(dialPosition(null, 24), null);
  assert.equal(dialPosition(24, null), null);
  assert.equal(dialPosition(24, 0), null);
  assert.equal(dialPosition(NaN, 24), null);
});

test('cost per mile is blank with a single fill-up', () => {
  const fills = [fill('a', 1, 1000, 12)];
  const cpm = costPerMile(fills, [], fills);
  assert.equal(cpm.fuelOnly, null);
  assert.equal(cpm.allIn, null);
});

test('fuel-only cost per mile uses only valid segments', () => {
  const fills = [
    fill('a', 1, 1000, 12),
    fill('b', 8, 1300, 10),                             // $30 over 300 mi
    fill('c', 20, 1900, 10, { missedPrevious: true }),  // left out
    fill('d', 27, 2200, 10),                            // $30 over 300 mi
  ];
  assert.equal(costPerMile(fills, [], fills).fuelOnly, 0.1);
});

test('all-in adds other costs spread over every mile tracked', () => {
  const fills = [fill('a', 1, 10000, 12), fill('b', 20, 12000, 50)]; // $150 over 2,000 mi
  const services = [{ date: fills[1].date, odometer: 12000, cost: 400 }, { date: fills[1].date, cost: null }];
  const cpm = costPerMile(fills, services, [...fills, ...services]);
  assert.equal(cpm.fuelOnly, 0.075);
  assert.equal(cpm.totalMiles, 2000);
  assert.equal(cpm.allIn, 0.075 + 400 / 2000);
});

test('all-in with no other costs equals fuel-only', () => {
  const fills = [fill('a', 1, 10000, 12), fill('b', 20, 12000, 50)];
  const cpm = costPerMile(fills, [], fills);
  assert.equal(cpm.allIn, cpm.fuelOnly);
});

test('all-in stays blank until enough miles are tracked', () => {
  const fills = [fill('a', 1, 10000, 12), fill('b', 8, 10300, 10)];
  const services = [{ date: fills[1].date, odometer: 10300, cost: 400 }];
  const cpm = costPerMile(fills, services, [...fills, ...services]);
  assert.ok(cpm.totalMiles < MIN_MILES_FOR_ALL_IN);
  assert.equal(cpm.fuelOnly, 0.1);
  assert.equal(cpm.allIn, null); // not $1.43 a mile
});

test('total miles tracked counts manual odometer readings too', () => {
  const fills = [fill('a', 10, 10000, 12), fill('b', 20, 10500, 20)];
  const manual = [reading(1, 9000)];
  assert.equal(costPerMile(fills, [], [...fills, ...manual]).totalMiles, 1500);
});

test('monthlySpending totals by month and fills empty months with zeros', () => {
  const at = (y, m, d) => new Date(y, m - 1, d, 12).toISOString(); // local time, like the app
  const fills = [
    { date: at(2026, 1, 5), totalCost: 40 },
    { date: at(2026, 1, 25), totalCost: 35 },
    { date: at(2026, 4, 2), totalCost: 50 },
  ];
  const services = [{ date: at(2026, 4, 10), cost: 120 }, { date: at(2026, 4, 11), cost: null }];
  assert.deepEqual(monthlySpending(fills, services), [
    { month: '2026-01', fuel: 75, other: 0 },
    { month: '2026-02', fuel: 0, other: 0 },
    { month: '2026-03', fuel: 0, other: 0 },
    { month: '2026-04', fuel: 50, other: 120 },
  ]);
});

test('yearlySpending adds the months up by year, in order', async () => {
  const { yearlySpending } = await import('../js/calc.js');
  assert.deepEqual(yearlySpending([
    { month: '2025-11', fuel: 10, other: 1 }, { month: '2025-12', fuel: 20, other: 0 }, { month: '2026-01', fuel: 5, other: 100 },
  ]), [{ year: '2025', fuel: 30, other: 1 }, { year: '2026', fuel: 5, other: 100 }]);
  assert.deepEqual(yearlySpending([]), []);
});

test('monthlySpending is empty with no records', () => {
  assert.deepEqual(monthlySpending([], []), []);
});

// =====================================================================
// Reminders and backup
// =====================================================================

import { calendarOutOfDate, backupOverdue } from '../js/calc.js';

test('calendarOutOfDate allows 14 days of drift either way', () => {
  const onCalendar = new Date(2027, 2, 14, 12).toISOString();
  assert.equal(calendarOutOfDate(onCalendar, new Date(2027, 2, 24, 12)), false);
  assert.equal(calendarOutOfDate(onCalendar, new Date(2027, 2, 30, 12)), true);
  assert.equal(calendarOutOfDate(onCalendar, new Date(2027, 1, 20, 12)), true);
});

test('calendarOutOfDate is false when nothing was exported or there is no date', () => {
  assert.equal(calendarOutOfDate(null, new Date()), false);
  assert.equal(calendarOutOfDate(new Date().toISOString(), null), false);
});

test('backupOverdue after 60 days without a backup', () => {
  const now = new Date(2026, 5, 15);
  const daysBefore = (n) => new Date(+now - n * DAY).toISOString();
  assert.equal(backupOverdue(daysBefore(10), daysBefore(300), now), false);
  assert.equal(backupOverdue(daysBefore(61), daysBefore(300), now), true);
  // Never backed up: counted from the first record.
  assert.equal(backupOverdue(null, daysBefore(20), now), false);
  assert.equal(backupOverdue(null, daysBefore(90), now), true);
  // Nothing recorded at all: nothing to nag about.
  assert.equal(backupOverdue(null, null, now), false);
});

// ---------- photos ----------

test('fitWithin shrinks the longest side to the limit and keeps the shape', async () => {
  const { fitWithin } = await import('../js/calc.js');
  assert.deepEqual(fitWithin(4000, 3000), { width: 1280, height: 960 });
  assert.deepEqual(fitWithin(3000, 4000), { width: 960, height: 1280 });
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 }); // never enlarged
});

test('an odometer that did not go up blanks that tank and the next', async () => {
  const { mpgSegments } = await import('../js/calc.js');
  const fill = (id, d, odometer) => ({ id, date: new Date(2026, 0, d).toISOString(), odometer, gallons: 10, totalCost: 35 });
  const mpg = mpgSegments([fill('a', 1, 100000), fill('b', 8, 100000), fill('c', 15, 100600), fill('d', 22, 100900)])
    .map((s) => s.mpg);
  assert.deepEqual(mpg, [null, null, 30]);
});

test('an impossible MPG from an extra digit is left blank', async () => {
  const { mpgSegments } = await import('../js/calc.js');
  const fill = (id, d, odometer) => ({ id, date: new Date(2026, 0, d).toISOString(), odometer, gallons: 10, totalCost: 35 });
  assert.equal(mpgSegments([fill('a', 1, 100000), fill('b', 8, 1003000)])[0].mpg, null);
});

test('a reminder for something already overdue is dated today', async () => {
  const { reminderDate } = await import('../js/calc.js');
  const now = new Date(2026, 5, 1);
  assert.equal(+reminderDate(new Date(2025, 0, 1), now), +now);
  assert.equal(+reminderDate(new Date(2026, 8, 1), now), +new Date(2026, 8, 1));
});

test('a date field means now for today, midday for other days, unchanged if not edited', async () => {
  const { fromDateField } = await import('../js/format.js');
  const now = new Date(2026, 5, 10, 8, 30);
  assert.equal(fromDateField('2026-06-10', null, now), now.toISOString());
  assert.equal(fromDateField('2026-06-09', null, now), new Date(2026, 5, 9, 12).toISOString());
  const stored = new Date(2026, 5, 9, 17, 45).toISOString();
  assert.equal(fromDateField('2026-06-09', stored, now), stored);
});

test('priceLooksWrong flags swapped numbers but not ordinary prices or blanks', async () => {
  const { priceLooksWrong, pricePerGallon } = await import('../js/calc.js');
  assert.equal(priceLooksWrong(pricePerGallon(11.5, 40)), true);  // gallons and dollars swapped
  assert.equal(priceLooksWrong(pricePerGallon(40, 1.15)), true);  // decimal point slipped
  assert.equal(priceLooksWrong(3.459), false);
  assert.equal(priceLooksWrong(null), false);
});

test('old starter values are corrected, hand-set values are left alone', async () => {
  const { scheduleCorrections, DEFAULT_SCHEDULE } = await import('../js/schedule.js');
  const old = (id, intervalMiles, intervalMonths, note = '') => ({ id, intervalMiles, intervalMonths, note, deletedAt: null });
  const fixed = scheduleCorrections([
    old('sched-spark-plugs', 60000, null),
    old('sched-brake-fluid', 30000, 24),                 // miles set by hand
    old('sched-cabin-filter', 20000, 24, 'my own note'), // note set by hand
    old('sched-oil', 7500, 12, 'anything'),              // never needed correcting
    old('custom-item', 60000, 24),
  ]);
  const byId = Object.fromEntries(fixed.map((item) => [item.id, item]));
  assert.deepEqual(Object.keys(byId).sort(), ['sched-brake-fluid', 'sched-cabin-filter', 'sched-spark-plugs']);
  assert.equal(byId['sched-spark-plugs'].intervalMiles, 70000);
  assert.match(byId['sched-spark-plugs'].note, /70,000/);
  assert.deepEqual([byId['sched-brake-fluid'].intervalMiles, byId['sched-brake-fluid'].intervalMonths], [30000, 36]);
  assert.deepEqual([byId['sched-cabin-filter'].intervalMonths, byId['sched-cabin-filter'].note], [12, 'my own note']);
  // The new starter list itself needs no correcting, and a second pass changes nothing.
  assert.deepEqual(scheduleCorrections(DEFAULT_SCHEDULE.map((item) => ({ ...item, deletedAt: null }))), []);
  assert.deepEqual(scheduleCorrections(fixed), []);
});

test('readingBefore ignores readings dated after the entry', async () => {
  const { readingBefore } = await import('../js/calc.js');
  const reading = (id, d, odometer) => ({ id, date: new Date(2026, 0, d).toISOString(), odometer });
  const all = [reading('a', 1, 100000), reading('b', 10, 100400), reading('c', 20, 100900)];
  assert.equal(readingBefore(all, new Date(2026, 0, 12)).id, 'b'); // a photo taken on the 12th
  assert.equal(readingBefore(all, new Date(2026, 0, 25)).id, 'c');
  assert.equal(readingBefore(all, new Date(2025, 11, 1)), null);    // before anything was logged
});

test('odometerDoubt spots a reading that went down, stood still or jumped too far', async () => {
  const { odometerDoubt, FAR_JUMP_MILES } = await import('../js/calc.js');
  const previous = { odometer: 122740 };
  assert.equal(odometerDoubt(122700, previous), 'lower');
  assert.equal(odometerDoubt(122740, previous), 'same');
  assert.equal(odometerDoubt(1227400, previous), 'far');                       // an extra digit
  assert.equal(odometerDoubt(122740 + FAR_JUMP_MILES, previous), null);        // a long trip is fine
  assert.equal(odometerDoubt(123100, previous), null);
  assert.equal(odometerDoubt(123100, null), null);                             // nothing to compare with
  assert.equal(odometerDoubt(NaN, previous), null);                            // nothing typed yet
});

test('noMpgReason gives the real reason a fill-up has no MPG', async () => {
  const { noMpgReason } = await import('../js/calc.js');
  const reason = (id, fills) => noMpgReason(fills.find((f) => f.id === id), fills);

  // The very first fill-up, and a first full one that only has partials before it.
  assert.equal(reason('a', [fill('a', 1, 1000, 12)]), 'first');
  const afterPartial = [fill('p', 1, 900, 5, { isPartial: true }), fill('a', 5, 1000, 12)];
  assert.equal(reason('a', afterPartial), 'first');
  assert.equal(reason('p', afterPartial), 'partial');

  // A missed flag counts wherever it sits in the tank, even on a partial fill.
  const missedOnPartial = [
    fill('a', 1, 1000, 12),
    fill('b', 4, 1150, 4, { isPartial: true, missedPrevious: true }),
    fill('c', 8, 1300, 6),
  ];
  assert.equal(reason('c', missedOnPartial), 'missed');

  assert.equal(reason('b', [fill('a', 1, 1300, 12), fill('b', 8, 1300, 10)]), 'odometer');
  assert.equal(reason('b', [fill('a', 1, 1000, 12), fill('b', 8, 10300, 10)]), 'doubtful'); // 930 MPG
  assert.equal(reason('b', [fill('a', 1, 1000, 12), fill('b', 8, 1300, 10)]), null);        // has an MPG
});

test('money shows commas, long intervals show years, and nothing reads "0 mi"', async () => {
  const { fmtMoney, fmtInterval, fmtDue } = await import('../js/format.js');
  assert.equal(fmtMoney(1250), '$1,250.00');
  assert.equal(fmtMoney(3.5), '$3.50');
  assert.equal(fmtMoney(null), '—');
  assert.equal(fmtInterval({ intervalMiles: 120000, intervalMonths: 120 }), 'every 120,000 mi or 10 years');
  assert.equal(fmtInterval({ intervalMiles: 7500, intervalMonths: 12 }), 'every 7,500 mi or 12 months');
  assert.equal(fmtInterval({ intervalMiles: null, intervalMonths: 6 }), 'every 6 months');

  const due = (status, milesLeft) => ({ status, milesLeft, timeDaysLeft: null, timeDate: null, dueDate: new Date(2026, 5, 1) });
  assert.equal(fmtDue(due('overdue', -2)), 'a few miles over'); // never "Overdue" and "due now" at once
  assert.equal(fmtDue(due('overdue', -1204)), '1,200 mi over');
  assert.equal(fmtDue(due('soon', 3)), 'due now');
  assert.equal(fmtDue(due('soon', 360)), 'in about 360 mi, around Jun 1, 2026');
});

// ---------- version 28: figures that looked right and were not ----------

// Full tanks a week apart, 10 gallons each, with the miles given.
function tanksOf(miles, extra = {}) {
  let odometer = 1000;
  return [0, ...miles].map((m, i) => fill(`t${i}`, 1 + i * 7, odometer += m, 10, extra[i]));
}

test('a tank far above the usual is left blank: a fill-up was probably forgotten', async () => {
  const { noMpgReason } = await import('../js/calc.js');
  const fills = tanksOf([250, 250, 260, 500]);
  const segs = mpgSegments(fills);
  assert.deepEqual(segs.map((s) => s.mpg), [25, 25, 26, null]);
  assert.equal(segs[3].suspect, true);
  assert.equal(noMpgReason(fills[4], fills), 'suspect');
  assert.equal(lastMpg(segs), 26);
});

test('a forgotten fill-up is spotted wherever it is, once there are enough tanks', () => {
  assert.deepEqual(mpgSegments(tanksOf([500, 250, 250])).map((s) => s.mpg), [50, 25, 25]); // too few to judge
  assert.deepEqual(mpgSegments(tanksOf([500, 250, 250, 250])).map((s) => s.mpg), [null, 25, 25, 25]);
  // Two of them do not hide each other, as they would behind an average.
  assert.deepEqual(mpgSegments(tanksOf([500, 250, 250, 250, 520])).map((s) => s.mpg), [null, 25, 25, 25, null]);
});

test('a good long highway tank still counts, and so does one the owner vouches for', () => {
  assert.equal(mpgSegments(tanksOf([250, 250, 250, 350]))[3].mpg, 35);
  assert.equal(mpgSegments(tanksOf([250, 250, 250, 500], { 4: { nothingMissed: true } }))[3].mpg, 50);
});

test('an estimate the app filled in is not a reading', async () => {
  const { isReading } = await import('../js/calc.js');
  const guess = { ...reading(20, 5000), odometerEstimated: true };
  assert.equal(isReading(guess), false);
  assert.equal(lastReading([reading(1, 1000), guess]).odometer, 1000);
  assert.equal(collectReadings([reading(1, 1000), guess]).length, 1);
});

test('odometerWarning says the same thing in every form', async () => {
  const { odometerWarning } = await import('../js/format.js');
  const last = { odometer: 91320 };
  assert.equal(odometerWarning(91400, last), '');
  assert.equal(odometerWarning(910000, last), 'That is 818,680 mi more than the last reading (91,320). Save anyway if it is right.');
  assert.equal(odometerWarning(9100, last, { which: 'the reading before it' }), 'That is lower than the reading before it (91,320). Save anyway if it is right.');
  assert.equal(odometerWarning(91320, last), '');
  assert.match(odometerWarning(91320, last, { sameToo: true }), /the same as/);
  assert.equal(odometerWarning(NaN, last), '');
  assert.equal(odometerWarning(910000, null), '');
});

test('a calendar date is forgotten once the job has been done again', async () => {
  const { calendarDateOf } = await import('../js/calc.js');
  const [before, onCalendar, after] = [day(1), day(100), day(90)].map((d) => new Date(d).toISOString());
  assert.equal(calendarDateOf({ lastDoneDate: before }), null);
  const item = { calendarDate: onCalendar, calendarRound: before, lastDoneDate: before };
  assert.equal(calendarDateOf(item), onCalendar);
  assert.equal(calendarDateOf({ ...item, lastDoneDate: after }), null);
  // Exported before version 28, so without the round: only a later "last done" proves it old.
  assert.equal(calendarDateOf({ calendarDate: onCalendar, lastDoneDate: before }), onCalendar);
  assert.equal(calendarDateOf({ calendarDate: onCalendar, lastDoneDate: new Date(day(120)).toISOString() }), null);
});

test('photos and papers, which sync leaves out, need a backup file of their own', async () => {
  const { unsyncedNeedBackup } = await import('../js/calc.js');
  const ago = (n) => new Date(+NOW - n * DAY).toISOString();
  const photo = (n) => ({ updatedAt: ago(n) });
  assert.equal(unsyncedNeedBackup([], null, NOW), false);
  assert.equal(unsyncedNeedBackup([photo(10)], null, NOW), false);
  assert.equal(unsyncedNeedBackup([photo(90)], null, NOW), true);
  assert.equal(unsyncedNeedBackup([photo(90)], ago(70), NOW), false); // already in that file
  assert.equal(unsyncedNeedBackup([photo(90), photo(65)], ago(70), NOW), true);
});

test('missingCosts counts blanks, not things that were free', async () => {
  const { missingCosts } = await import('../js/calc.js');
  assert.equal(missingCosts([{ cost: null }, { cost: 0 }, { cost: 12 }, {}]), 2);
});

test('starter items get American names, unless renamed by the owner', async () => {
  const { renamedStarters } = await import('../js/schedule.js');
  const at = '2026-01-01T00:00:00.000Z';
  const item = (id, name, deletedAt = null) => ({ id, name, deletedAt, updatedAt: at, intervalMiles: 5 });
  assert.deepEqual(renamedStarters([
    item('sched-tyre-rotation', 'Tyre rotation'), item('sched-winter-tyres', 'My snow tyres'), item('sched-oil', 'Oil'),
  ]), [{ ...item('sched-tyre-rotation', 'Tire rotation'), updatedAt: '2026-01-01T00:00:00.001Z' }]);
});

// ---------- averagePrice ----------

test('averagePrice is total money over total gallons, not a mean of prices', () => {
  // $3 a gallon for 10, $5 a gallon for 30: $180 for 40 gallons.
  const fillups = [{ totalCost: 30, gallons: 10 }, { totalCost: 150, gallons: 30 }];
  assert.equal(averagePrice(fillups), 4.5);
});

test('averagePrice leaves out entries with a missing or nonsense figure', () => {
  const fillups = [{ totalCost: 30, gallons: 10 }, { totalCost: 50, gallons: 0 }, { totalCost: NaN, gallons: 9 }];
  assert.equal(averagePrice(fillups), 3);
  assert.equal(averagePrice([]), null);
});

// ---------- problems waiting to be fixed ----------

import { URGENCIES, openProblems, repairFor, urgentCount } from '../js/calc.js';
import { URGENCY_LABEL } from '../js/format.js';

const problem = (id, urgency, day, extra = {}) =>
  ({ id, title: id, urgency, date: new Date(Date.UTC(2026, 0, day)).toISOString(), deletedAt: null, ...extra });
const ids = (list) => list.map((p) => p.id);

test('problems come most urgent first, then the one noticed longest ago', () => {
  const list = [problem('d', 'later', 1), problem('c', 'soon', 9), problem('b', 'soon', 2), problem('a', 'urgent', 20)];
  assert.deepEqual(ids(openProblems(list, [])), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(list), ['d', 'c', 'b', 'a']); // the list handed in is left alone
});

test('a problem leaves the list when a repair points at it, and comes back if that repair is deleted', () => {
  const list = [problem('leak', 'urgent', 1), problem('squeak', 'later', 1)];
  const repair = { id: 's1', problemId: 'leak', deletedAt: null };
  assert.deepEqual(ids(openProblems(list, [repair])), ['squeak']);
  assert.equal(repairFor(list[0], [repair]), repair);
  assert.equal(repairFor(list[1], [repair]), null);
  assert.deepEqual(ids(openProblems(list, [{ ...repair, deletedAt: '2026-02-01' }])), ['leak', 'squeak']);
});

test('ordinary services and deleted problems do not confuse the list', () => {
  const list = [problem('leak', 'soon', 1), problem('gone', 'urgent', 1, { deletedAt: '2026-01-05' })];
  const services = [{ id: 's1', deletedAt: null }, { id: 's2', problemId: null, deletedAt: null }];
  assert.deepEqual(ids(openProblems(list, services)), ['leak']);
});

test('only urgent problems are counted for the badge', () => {
  assert.equal(urgentCount([problem('a', 'urgent', 1), problem('b', 'soon', 1), problem('c', 'later', 1)]), 1);
  assert.equal(urgentCount([]), 0);
});

test('every urgency has a name to show', () => {
  assert.deepEqual(Object.keys(URGENCY_LABEL), URGENCIES);
});

// ---------------------------------------------------------------------
// lastDoneUpdate: keeping an item's "last done" in step with its services
// ---------------------------------------------------------------------

const oilJan = { id: 'jan', date: new Date(2026, 0, 10, 12).toISOString(), odometer: 90000 };
const oilMar = { id: 'mar', date: new Date(2026, 2, 10, 12).toISOString(), odometer: 93000 };
const oilItem = (extra) => ({ id: 'sched-oil', historyUnknown: false, lastDoneDate: oilMar.date, lastDoneOdometer: 93000, ...extra });

test('lastDoneUpdate changes nothing when the item already matches its newest service', () => {
  // Editing the cost of the older oil change must not touch the item: an
  // empty save would beat a real change to it from the other device.
  assert.equal(lastDoneUpdate(oilItem(), [oilJan, oilMar], oilJan), null);
  assert.equal(lastDoneUpdate(oilItem(), [oilJan, oilMar], null), null);
});

test('lastDoneUpdate moves up to a newer service', () => {
  const item = oilItem({ lastDoneDate: oilJan.date, lastDoneOdometer: 90000 });
  assert.deepEqual(lastDoneUpdate(item, [oilJan, oilMar]),
    { lastDoneDate: oilMar.date, lastDoneOdometer: 93000, historyUnknown: false });
});

test('lastDoneUpdate falls back when the service it came from is deleted', () => {
  assert.deepEqual(lastDoneUpdate(oilItem(), [oilJan], oilMar),
    { lastDoneDate: oilJan.date, lastDoneOdometer: 90000, historyUnknown: false });
  assert.deepEqual(lastDoneUpdate(oilItem(), [], oilMar),
    { lastDoneDate: null, lastDoneOdometer: null, historyUnknown: true });
});

test('lastDoneUpdate leaves a date entered in setup alone unless a newer service comes', () => {
  const fromSetup = oilItem({ lastDoneDate: new Date(2026, 4, 1, 12).toISOString(), lastDoneOdometer: 95000 });
  assert.equal(lastDoneUpdate(fromSetup, [oilJan, oilMar], oilJan), null);
});

test('lastDoneUpdate picks up a changed odometer on the newest service', () => {
  const edited = { ...oilMar, odometer: 93100 };
  assert.deepEqual(lastDoneUpdate(oilItem(), [oilJan, edited], oilMar),
    { lastDoneDate: oilMar.date, lastDoneOdometer: 93100, historyUnknown: false });
});

test('calendarDaysBetween counts days on the calendar, not hours', () => {
  assert.equal(calendarDaysBetween(new Date(2026, 5, 15, 23), new Date(2026, 5, 16, 1)), 1);
  assert.equal(calendarDaysBetween(new Date(2026, 5, 15, 1), new Date(2026, 5, 15, 23)), 0);
  assert.equal(calendarDaysBetween(new Date(2026, 5, 15, 12), new Date(2026, 5, 14, 12)), -1);
  assert.equal(calendarDaysBetween(new Date(2026, 2, 1, 12), new Date(2026, 3, 1, 12)), 31); // across a clock change
});

// ---------------------------------------------------------------------
// historyGap: is what was filled in enough to work out when it is next due?
// ---------------------------------------------------------------------

test('historyGap says what is missing, and nothing once there is enough', async () => {
  const { historyGap } = await import('../js/calc.js');
  const nothing = { date: null, odometer: NaN };
  const date = { date: '2026-05-01', odometer: NaN };
  const odometer = { date: '', odometer: 90000 };
  const miles = { intervalMiles: 7500, intervalMonths: null };
  const months = { intervalMiles: NaN, intervalMonths: 12 };
  const both = { intervalMiles: 7500, intervalMonths: 12 };
  assert.deepEqual([nothing, date, odometer].map((known) => historyGap(miles, known)), ['odometer', 'odometer', null]);
  assert.deepEqual([nothing, date, odometer].map((known) => historyGap(months, known)), ['date', null, 'date']);
  assert.deepEqual([nothing, date, odometer].map((known) => historyGap(both, known)), ['either', null, null]);
});
