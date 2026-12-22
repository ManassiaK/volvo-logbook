// Tests for js/calc.js, in the same order as the functions in it.
//
// Run with:  npm test   (or: node --test)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  // fuel
  pricePerGallon, priceLooksWrong, mpgSegments, noMpgReason, mpgByFillup, averageMpg, averagePrice, lastMpg, dialPosition, mpgIfSaved,
  // odometer
  sortByDate, isReading, lastReading, readingBefore, odometerDoubt, collectReadings, dailyRate, estimateOdometer,
  DEFAULT_DAILY_MILES, FAR_JUMP_MILES,
  // maintenance
  addMonths, calendarDaysBetween, dueStatus, historyGap, sortDue, dueProgress, overdueCount, lastDoneUpdate,
  // problems
  openProblems, repairFor, urgentCount,
  // money
  costPerMile, monthlySpending, yearlySpending, missingCosts, MIN_MILES_FOR_ALL_IN,
  // reminders, backup, photos
  reminderDate, calendarDateOf, calendarOutOfDate, backupOverdue, unsyncedNeedBackup, fitWithin,
} from '../js/calc.js';

// ---------- made-up records ----------

const DAY = 24 * 60 * 60 * 1000;
const day = (n) => new Date(Date.UTC(2026, 0, n)); // day 1 = 1 Jan 2026
const reading = (n, odometer) => ({ date: day(n).toISOString(), odometer });

// A fill-up at $3 a gallon.
function fill(id, n, odometer, gallons, extra = {}) {
  return {
    id, date: day(n).toISOString(), odometer, gallons, totalCost: gallons * 3, isPartial: false, missedPrevious: false, ...extra,
  };
}

// Full tanks a week apart, 10 gallons each, with the miles given.
function tanksOf(miles, extra = {}) {
  let odometer = 1000;
  return [0, ...miles].map((m, i) => fill(`t${i}`, 1 + i * 7, odometer += m, 10, extra[i]));
}
const mpgs = (fills) => mpgSegments(fills).map((s) => s.mpg);

// ---------- price per gallon ----------

test('pricePerGallon divides total by gallons', () => {
  assert.equal(pricePerGallon(40, 12.5), 3.2);
});

test('pricePerGallon gives null rather than a nonsense number', () => {
  assert.equal(pricePerGallon(0, 10), 0); // free is a price
  assert.equal(pricePerGallon(40, 0), null);
  assert.equal(pricePerGallon(40, -1), null);
  assert.equal(pricePerGallon(NaN, 10), null);
  assert.equal(pricePerGallon(undefined, 10), null);
});

test('priceLooksWrong flags swapped numbers but not ordinary prices or blanks', () => {
  assert.equal(priceLooksWrong(pricePerGallon(11.5, 40)), true);  // gallons and dollars swapped
  assert.equal(priceLooksWrong(pricePerGallon(40, 1.15)), true);  // decimal point slipped
  assert.equal(priceLooksWrong(3.459), false);
  assert.deepEqual([0.99, 1, 10, 10.01].map(priceLooksWrong), [true, false, false, true]);
  assert.equal(priceLooksWrong(null), false);
});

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

// ---------- MPG, one tank at a time ----------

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
});

test('a missed flag on a partial fill blanks the segment it sits in', () => {
  const segs = mpgSegments([
    fill('a', 1, 1000, 12),
    fill('b', 4, 1150, 4, { isPartial: true, missedPrevious: true }),
    fill('c', 8, 1300, 6),
  ]);
  assert.equal(segs[0].mpg, null);
});

test('an odometer that went back or stood still blanks that tank and the next', () => {
  assert.deepEqual(mpgs(tanksOf([-300, 300, 300])), [null, null, 30]);
  assert.deepEqual(mpgs(tanksOf([0, 600, 300])), [null, null, 30]);
});

test('an impossible MPG from an extra digit is left blank', () => {
  assert.deepEqual(mpgs(tanksOf([1000])), [100]); // the most that is believed
  assert.deepEqual(mpgs(tanksOf([1010])), [null]);
});

test('a tank far above the usual is left blank: a fill-up was probably forgotten', () => {
  const fills = tanksOf([250, 250, 260, 500]);
  const segs = mpgSegments(fills);
  assert.deepEqual(segs.map((s) => s.mpg), [25, 25, 26, null]);
  assert.equal(segs[3].suspect, true);
  assert.equal(noMpgReason(fills[4], fills), 'suspect');
  assert.equal(lastMpg(segs), 26);
});

test('a forgotten fill-up is spotted wherever it is, once there are enough tanks', () => {
  assert.deepEqual(mpgs(tanksOf([500, 250, 250])), [50, 25, 25]); // too few to judge
  assert.deepEqual(mpgs(tanksOf([500, 250, 250, 250])), [null, 25, 25, 25]);
  // Two of them do not hide each other, as they would behind an average.
  assert.deepEqual(mpgs(tanksOf([500, 250, 250, 250, 520])), [null, 25, 25, 25, null]);
});

test('the usual is the middle tank, or half way between the middle two', () => {
  // Others of 20, 24, 28 and 40: the usual is 26, so 39 is where doubt begins.
  assert.equal(mpgs(tanksOf([200, 400, 240, 280, 389]))[4], 38.9);
  assert.equal(mpgs(tanksOf([200, 400, 240, 280, 391]))[4], null);
});

test('a good highway tank still counts, and so does one the owner vouches for', () => {
  assert.equal(mpgs(tanksOf([250, 250, 250, 370]))[3], 37);
  assert.equal(mpgs(tanksOf([250, 250, 250, 375]))[3], null); // half as much again as the usual
  assert.equal(mpgs(tanksOf([250, 250, 250, 500], { 4: { nothingMissed: true } }))[3], 50);
});

test('noMpgReason gives the real reason a fill-up has no MPG', () => {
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

// ---------- MPG, all the tanks together ----------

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
  assert.equal(averageMpg([]), null);
});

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
  assert.deepEqual([dialPosition(40, 24), dialPosition(10, 24)], [1, 0]); // pinned at the ends
});

test('the dial has no needle when a figure is missing', () => {
  assert.equal(dialPosition(null, 24), null);
  assert.equal(dialPosition(24, null), null);
  assert.equal(dialPosition(24, 0), null);
  assert.equal(dialPosition(NaN, 24), null);
});

// Four honest tanks of 25 MPG, 250 miles each, up to 2,000 miles.
const steady = [0, 1, 2, 3, 4].map((i) => fill(`t${i}`, 1 + i * 7, 1000 + i * 250, 10));
const typed = (odometer, gallons, extra = {}) => ({ odometer, gallons, date: day(40).toISOString(), ...extra });

test('mpgIfSaved gives the very figure that saving would', () => {
  for (const [draft, before] of [
    [typed(2250, 9), steady],
    [typed(2250, 12.5), steady],
    [typed(2250, 7), [...steady, fill('part', 33, 2100, 3, { isPartial: true })]], // a top-up in between counts
    [typed(1300, 10), [fill('only', 1, 1000, 10)]],                              // the first figure ever
    [{ ...typed(1600, 5), date: day(17).toISOString() }, steady],               // one that was forgotten, dated in the past
  ]) {
    const saved = [...before, { ...draft, id: 'new', totalCost: 30 }];
    const shown = mpgIfSaved(draft, before);
    assert.equal(shown.mpg, mpgByFillup(saved).get('new'));
    assert.equal(shown.average, averageMpg(mpgSegments(saved)));
    assert.equal(shown.segments.at(-1).mpg, shown.mpg); // the ones after it are left out
  }
});

test('mpgIfSaved says nothing when there is no honest figure, or it is only half typed', () => {
  assert.ok(mpgIfSaved(typed(2250, 10), steady));
  for (const [why, draft, before = steady] of [
    ['no gallons yet', typed(2250, NaN)],
    ['no gallons yet', typed(2250, 0)],
    ['no odometer yet', typed(NaN, 10)],
    ['odometer not changed yet', typed(2000, 10)],
    ['odometer half typed', typed(22, 10)],
    ['the 1 of 10.2 gallons', typed(2250, 1)],
    ['the 1 of 10.2 gallons, with one tank to go by', typed(1500, 5), steady.slice(0, 2)],
    ['not filled to full', typed(2250, 10, { isPartial: true })],
    ['a fill-up was missed', typed(2250, 10, { missedPrevious: true })],
    ['nothing before it', typed(2250, 10), []],
  ]) assert.equal(mpgIfSaved(draft, before), null, why);
});

// ---------- odometer readings ----------

test('sortByDate orders oldest first and does not change the original', () => {
  const input = [fill('b', 5, 200, 10), fill('a', 1, 100, 10)];
  assert.deepEqual(sortByDate(input).map((f) => f.id), ['a', 'b']);
  assert.equal(input[0].id, 'b');
  // Two on one day go by the odometer.
  assert.deepEqual(sortByDate([fill('d', 1, 200, 10), fill('c', 1, 100, 10)]).map((f) => f.id), ['c', 'd']);
});

test('lastReading returns the newest record, or null when there are none', () => {
  assert.equal(lastReading([]), null);
  assert.equal(lastReading([fill('b', 5, 200, 10), fill('a', 1, 100, 10)]).id, 'b');
});

test('readingBefore ignores readings dated after the entry', () => {
  const all = [reading(1, 100000), reading(10, 100400), reading(20, 100900)];
  assert.equal(readingBefore(all, day(12)).odometer, 100400); // a photo taken on the 12th
  assert.equal(readingBefore(all, day(20)).odometer, 100900); // the very same moment counts
  assert.equal(readingBefore(all, day(-30)), null);           // before anything was logged
});

test('odometerDoubt spots a reading that went down, stood still or jumped too far', () => {
  const previous = { odometer: 122740 };
  assert.equal(odometerDoubt(122700, previous), 'lower');
  assert.equal(odometerDoubt(122740, previous), 'same');
  assert.equal(odometerDoubt(1227400, previous), 'far');                       // an extra digit
  assert.equal(odometerDoubt(122740 + FAR_JUMP_MILES, previous), null);        // a long trip is fine
  assert.equal(odometerDoubt(123100, previous), null);
  assert.equal(odometerDoubt(123100, null), null);                             // nothing to compare with
  assert.equal(odometerDoubt(NaN, previous), null);                            // nothing typed yet
});

test('collectReadings merges lists, sorts them and drops records without an odometer', () => {
  const out = collectReadings([reading(10, 500)], [reading(1, 100), { date: day(5).toISOString(), odometer: null }]);
  assert.deepEqual(out.map((r) => r.odometer), [100, 500]);
});

test('an estimate the app filled in is not a reading', () => {
  const guess = { ...reading(20, 5000), odometerEstimated: true };
  assert.equal(isReading(guess), false);
  assert.equal(lastReading([reading(1, 1000), guess]).odometer, 1000);
  assert.equal(collectReadings([reading(1, 1000), guess]).length, 1);
});

// ---------- where the odometer is now ----------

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
  assert.equal(dailyRate([reading(1, 0), reading(11, 1000), reading(101, 1900)]), 10); // day 11 is the 90th
});

test('dailyRate reaches back one reading when recent ones span under a week', () => {
  // Only two recent readings 2 days apart, plus one from 200 days earlier.
  const readings = [reading(-199, 4000), reading(1, 10000), reading(3, 10400)];
  assert.equal(dailyRate(readings), (10400 - 4000) / 202);
});

test('dailyRate will not judge from less than a week of history', () => {
  assert.equal(dailyRate([reading(1, 1000), reading(7, 1600)]), DEFAULT_DAILY_MILES);
  assert.equal(dailyRate([reading(1, 1000), reading(8, 1700)]), 100);
});

test('dailyRate never goes negative', () => {
  assert.equal(dailyRate([reading(1, 2000), reading(11, 1000)]), 0);
});

test('estimateOdometer adds the daily rate for each day since the last reading', () => {
  const est = estimateOdometer([reading(1, 1000), reading(11, 1400)], day(16));
  assert.equal(est.dailyRate, 40);
  assert.equal(est.odometer, 1600); // 1400 + 5 days x 40
  assert.equal(est.last.odometer, 1400);
});

test('estimateOdometer with one reading uses 30 miles a day, and with none is null', () => {
  assert.equal(estimateOdometer([reading(1, 1000)], day(11)).odometer, 1300);
  assert.equal(estimateOdometer([], day(1)), null);
});

// ---------- when a job is due ----------

test('addMonths keeps the day of the month and clamps at month end', () => {
  const a = addMonths(new Date(2026, 0, 15, 12), 12);
  assert.deepEqual([a.getFullYear(), a.getMonth(), a.getDate()], [2027, 0, 15]);
  const b = addMonths(new Date(2026, 0, 31, 12), 1);
  assert.deepEqual([b.getFullYear(), b.getMonth(), b.getDate()], [2026, 1, 28]);
});

test('calendarDaysBetween counts days on the calendar, not hours', () => {
  assert.equal(calendarDaysBetween(new Date(2026, 5, 15, 23), new Date(2026, 5, 16, 1)), 1);
  assert.equal(calendarDaysBetween(new Date(2026, 5, 15, 1), new Date(2026, 5, 15, 23)), 0);
  assert.equal(calendarDaysBetween(new Date(2026, 5, 15, 12), new Date(2026, 5, 14, 12)), -1);
  assert.equal(calendarDaysBetween(new Date(2026, 2, 1, 12), new Date(2026, 3, 1, 12)), 31); // across a clock change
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

test('by miles it is coming up from 500 left, due at 0, and overdue after that', () => {
  const at = (milesLeft) => dueStatus(sched({ intervalMiles: 7500, lastDoneOdometer: 92500 + milesLeft }), car);
  assert.equal(at(400).milesLeft, 400);
  assert.deepEqual([501, 500, 0, -1].map((left) => at(left).status), ['fine', 'soon', 'soon', 'overdue']);
});

test('by date it is coming up from 30 days left', () => {
  const at = (days) => dueStatus(sched({ intervalMonths: 12, lastDoneDate: addMonths(new Date(+NOW + days * DAY), -12).toISOString() }), car);
  assert.equal(at(20).timeDaysLeft, 20);
  assert.deepEqual([31, 30].map((days) => at(days).status), ['fine', 'soon']);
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

test('historyGap says what is missing, and nothing once there is enough', () => {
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

// ---------- the Due list ----------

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

test('jobs due on the same day keep the schedule\'s own order', () => {
  const row = (name, sortOrder) => ({ item: { name, sortOrder }, due: { status: 'unknown', dueDate: null } });
  assert.deepEqual(sortDue([row('c', 3), row('a', 1), row('b', 2)]).map((r) => r.item.name), ['a', 'b', 'c']);
});

test('far over by miles sorts ahead of just over by date', () => {
  const belt = { item: { name: 'belt', sortOrder: 2 }, due: dueStatus(sched({ intervalMiles: 7500, lastDoneOdometer: 87500 }), car) };
  const wipers = { item: { name: 'wipers', sortOrder: 1 }, due: dueStatus(sched({ intervalMonths: 12, lastDoneDate: addMonths(new Date(+NOW - DAY), -12).toISOString() }), car) };
  assert.equal(belt.due.status, 'overdue');
  assert.equal(wipers.due.status, 'overdue');
  assert.deepEqual(sortDue([wipers, belt]).map((row) => row.item.name), ['belt', 'wipers']);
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

// ---------- keeping "last done" in step with the services ----------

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

// ---------- problems waiting to be fixed ----------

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

// ---------- money ----------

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

test('all-in stays blank until enough miles are tracked', () => {
  const after = (miles) => {
    const fills = [fill('a', 1, 10000, 12), fill('b', 8, 10000 + miles, miles / 30)];
    const services = [{ date: fills[1].date, cost: 400 }];
    return costPerMile(fills, services, fills);
  };
  assert.equal(after(300).fuelOnly, 0.1);
  assert.equal(after(300).allIn, null); // not $1.43 a mile
  assert.equal(after(MIN_MILES_FOR_ALL_IN - 1).allIn, null);
  assert.equal(after(MIN_MILES_FOR_ALL_IN).allIn, 0.5);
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
  assert.deepEqual(monthlySpending([], []), []);
  assert.deepEqual(monthlySpending([{ date: 'nonsense', totalCost: 5 }], []), []);
});

test('yearlySpending adds the months up by year, in order', () => {
  assert.deepEqual(yearlySpending([
    { month: '2025-11', fuel: 10, other: 1 }, { month: '2025-12', fuel: 20, other: 0 }, { month: '2026-01', fuel: 5, other: 100 },
  ]), [{ year: '2025', fuel: 30, other: 1 }, { year: '2026', fuel: 5, other: 100 }]);
  assert.deepEqual(yearlySpending([]), []);
});

test('missingCosts counts blanks, not things that were free', () => {
  assert.equal(missingCosts([{ cost: null }, { cost: 0 }, { cost: 12 }, {}]), 2);
});

// ---------- the calendar ----------

test('a reminder for something already overdue is dated today', () => {
  const now = new Date(2026, 5, 1);
  assert.equal(+reminderDate(new Date(2025, 0, 1), now), +now);
  assert.equal(+reminderDate(new Date(2026, 8, 1), now), +new Date(2026, 8, 1));
});

test('a calendar date is forgotten once the job has been done again', () => {
  const [before, onCalendar, after] = [day(1), day(100), day(90)].map((d) => new Date(d).toISOString());
  assert.equal(calendarDateOf({ lastDoneDate: before }), null);
  const item = { calendarDate: onCalendar, calendarRound: before, lastDoneDate: before };
  assert.equal(calendarDateOf(item), onCalendar);
  assert.equal(calendarDateOf({ ...item, lastDoneDate: after }), null);
  // Exported before version 28, so without the round: only a later "last done" proves it old.
  assert.equal(calendarDateOf({ calendarDate: onCalendar, lastDoneDate: before }), onCalendar);
  assert.equal(calendarDateOf({ calendarDate: onCalendar, lastDoneDate: new Date(day(120)).toISOString() }), null);
});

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

// ---------- backup and photos ----------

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

test('photos and papers, which sync leaves out, need a backup file of their own', () => {
  const ago = (n) => new Date(+NOW - n * DAY).toISOString();
  const photo = (n) => ({ updatedAt: ago(n) });
  assert.equal(unsyncedNeedBackup([], null, NOW), false);
  assert.equal(unsyncedNeedBackup([photo(10)], null, NOW), false);
  assert.equal(unsyncedNeedBackup([photo(90)], null, NOW), true);
  assert.equal(unsyncedNeedBackup([photo(90)], ago(70), NOW), false); // already in that file
  assert.equal(unsyncedNeedBackup([photo(90), photo(65)], ago(70), NOW), true);
});

test('fitWithin shrinks the longest side to the limit and keeps the shape', () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 1280, height: 960 });
  assert.deepEqual(fitWithin(3000, 4000), { width: 960, height: 1280 });
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 }); // never enlarged
});
