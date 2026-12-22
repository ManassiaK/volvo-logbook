// calc.js: all the app's maths lives here, as "pure" functions.
//
// Pure means: a function only looks at what is passed in and only returns a
// value. It never reads the database, the clock or the page. That makes each
// one easy to test (see tests/calc.test.js) and easy to trust.
//
// House rule: when there is not enough information for an honest answer,
// return null. The screens show null as a dash, never as a made-up number.

/** Price per gallon from the total paid and the gallons bought. */
export function pricePerGallon(totalCost, gallons) {
  if (!Number.isFinite(totalCost) || !Number.isFinite(gallons)) return null;
  if (totalCost < 0 || gallons <= 0) return null;
  return totalCost / gallons;
}

/**
 * Is this price per gallon so far from normal that the numbers were probably
 * typed in the wrong boxes? Only used for a gentle hint; nothing is blocked.
 */
export function priceLooksWrong(price) {
  return price != null && (price < 1 || price > 10);
}

/** A copy of the records in date order, oldest first. Ties go by odometer. */
export function sortByDate(records) {
  return [...records].sort(
    (a, b) => Date.parse(a.date) - Date.parse(b.date) || a.odometer - b.odometer
  );
}

/**
 * Does this record hold an odometer figure that somebody read off the car?
 * "Done today" fills in the app's own estimate, and if it is saved untouched
 * the record is marked `odometerEstimated`. That is good enough to say when
 * the job was done, but it is not a reading: working out later estimates from
 * earlier ones would only be the app agreeing with itself.
 */
export function isReading(record) {
  return Number.isFinite(record.odometer) && !record.odometerEstimated;
}

/** The most recent record with a real odometer reading, or null. */
export function lastReading(records) {
  const sorted = sortByDate(records.filter(isReading));
  return sorted.length ? sorted[sorted.length - 1] : null;
}

/**
 * The most recent odometer reading dated at or before `date`, or null.
 * For an entry typed in late (from a photo, say) this is the reading to
 * compare it with, not whatever was logged after the photo was taken.
 */
export function readingBefore(records, date) {
  const time = +new Date(date);
  return lastReading(records.filter((r) => Date.parse(r.date) <= time));
}

/** A jump of more than this between two readings is probably a typo. */
export const FAR_JUMP_MILES = 3000;

/**
 * Does a typed odometer value look wrong next to the reading before it?
 * Only used for a gentle hint; nothing is blocked.
 *
 *   'lower'  it went down
 *   'same'   it did not move
 *   'far'    it jumped further than a car normally goes between entries
 *            (an extra digit, or two digits swapped)
 *
 * Returns null when it looks fine or there is nothing to compare it with.
 */
export function odometerDoubt(value, previous) {
  if (!previous || !Number.isFinite(value) || !Number.isFinite(previous.odometer)) return null;
  if (value < previous.odometer) return 'lower';
  if (value === previous.odometer) return 'same';
  if (value - previous.odometer > FAR_JUMP_MILES) return 'far';
  return null;
}

/**
 * MPG by the full-tank method.
 *
 * The idea: when you fill to the brim twice, the fuel you put in the second
 * time (plus any top-ups in between) is exactly what the car burned over the
 * miles between the two. So a "segment" runs from one full fill-up to the
 * next full fill-up.
 *
 * Returns one entry per segment:
 *   { startId, endId, endDate, miles, gallons, cost, missed, suspect, valid, mpg }
 *
 * A segment is not valid (mpg is null) when a fill-up inside it is marked
 * "missed a fill-up before this one", because then some fuel went in that we
 * never recorded and the sum would be wrong. It is simply left out; nothing
 * else is affected and the next segment starts clean.
 *
 * Mistyped odometers are left blank too. If the odometer did not go up between
 * two full fills, one of the two readings is wrong, so the segment after it is
 * not trusted either. And no figure above MAX_PLAUSIBLE_MPG is believed.
 *
 * A fill-up that was forgotten and never marked shows itself another way: the
 * miles of two tanks over the gallons of one, so an MPG about twice the usual.
 * A tank SUSPECT_TIMES your usual or more is "suspect" and left blank, until
 * the owner says whether one was missed. "Nothing was missed" is stored on the
 * fill-up as `nothingMissed`, and then the figure counts. The usual is the
 * middle one of the other tanks (an average would be dragged up by the very
 * figures in question), and there must be MIN_TANKS_TO_JUDGE of them.
 */
const MAX_PLAUSIBLE_MPG = 100;
const SUSPECT_TIMES = 1.5;
const MIN_TANKS_TO_JUDGE = 3;

// The middle value of a list: half are below it and half above.
function middleOf(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

// Second look at the finished segments: blanks the ones that are suspect.
function blankSuspects(segments, vouchedFor) {
  const tanks = segments.filter((s) => s.valid);
  if (tanks.length <= MIN_TANKS_TO_JUDGE) return segments;
  const suspects = tanks.filter((s) => !vouchedFor.has(s.endId) &&
    s.mpg >= SUSPECT_TIMES * middleOf(tanks.filter((other) => other !== s).map((other) => other.mpg)));
  for (const s of suspects) Object.assign(s, { suspect: true, valid: false, mpg: null });
  return segments;
}

export function mpgSegments(fillups) {
  const segments = [];
  let start = null;   // the full fill-up that opened the current segment
  let gallons = 0;    // fuel added since `start`
  let cost = 0;       // money spent since `start`
  let missed = false; // did we lose track of a fill-up since `start`?
  let doubtful = false; // might the odometer at `start` be mistyped?

  for (const f of sortByDate(fillups)) {
    if (start) {
      gallons += f.gallons;
      cost += f.totalCost;
      if (f.missedPrevious) missed = true;
    }
    if (f.isPartial) continue; // a partial fill never opens or closes a segment

    if (start) {
      const miles = f.odometer - start.odometer;
      // miles > 0 also catches a mistyped odometer that goes backwards.
      const valid = !missed && !doubtful && miles > 0 && gallons > 0 &&
        miles / gallons <= MAX_PLAUSIBLE_MPG;
      doubtful = miles <= 0;
      segments.push({
        startId: start.id,
        endId: f.id,
        endDate: f.date,
        miles,
        gallons,
        cost,
        missed,
        suspect: false,
        valid,
        mpg: valid ? miles / gallons : null,
      });
    }
    start = f;
    gallons = 0;
    cost = 0;
    missed = false;
  }
  return blankSuspects(segments, new Set(fillups.filter((f) => f.nothingMissed).map((f) => f.id)));
}

/**
 * Why a fill-up has no MPG figure, as a short code. The Fill-up screen turns
 * the code into a sentence. `fillups` is every fill-up, this one included.
 *
 *   'partial'   not filled to full, so the sum carries on to the next full tank
 *   'first'     there is no full fill-up before it to measure from
 *   'missed'    a fill-up in this tank was marked as missed
 *   'odometer'  the odometer did not go up since the last full tank
 *   'suspect'   far above your usual, so a fill-up was probably forgotten
 *   'doubtful'  the figures do not add up (the reading before is in doubt, or
 *               the answer came out impossibly high)
 *
 * Returns null if the fill-up does have an MPG.
 */
export function noMpgReason(fillup, fillups) {
  if (fillup.isPartial) return 'partial';
  const segment = mpgSegments(fillups).find((s) => s.endId === fillup.id);
  if (!segment) return 'first';
  if (segment.valid) return null;
  if (segment.missed) return 'missed';
  if (segment.suspect) return 'suspect';
  if (segment.miles <= 0) return 'odometer';
  return 'doubtful';
}

/**
 * The MPG a fill-up would get if it were saved as it stands now, for the dial
 * that follows along while you type. It is put through mpgSegments() with the
 * rest, so it can never disagree with the figure that Save then gives.
 *
 *   draft    { odometer, gallons, date, isPartial, missedPrevious }
 *   fillups  every saved fill-up
 *
 * Returns { mpg, average, segments }, the last being the tanks up to and
 * including this one. Null means "nothing to say yet": something is not filled
 * in, there is no honest MPG, or the figure is far above the usual. The last is
 * what a number half way through being typed looks like: the "1" of "10.2"
 * gallons gives ten times the MPG.
 */
export function mpgIfSaved(draft, fillups) {
  if (!(draft.odometer > 0) || !(draft.gallons > 0)) return null;
  const id = 'being typed';
  const all = mpgSegments([...fillups, { totalCost: 0, ...draft, id }]);
  const at = all.findIndex((s) => s.endId === id);
  if (at < 0 || !all[at].valid) return null;
  const others = all.filter((s, i) => s.valid && i !== at).map((s) => s.mpg);
  if (others.length > 0 && all[at].mpg >= SUSPECT_TIMES * middleOf(others)) return null;
  return { mpg: all[at].mpg, average: averageMpg(all), segments: all.slice(0, at + 1) };
}

/**
 * MPG to show beside each fill-up: a Map from fill-up id to the MPG of the
 * segment that fill-up completed. Fill-ups with no honest MPG are absent.
 */
export function mpgByFillup(fillups) {
  const map = new Map();
  for (const s of mpgSegments(fillups)) {
    if (s.valid) map.set(s.endId, s.mpg);
  }
  return map;
}

/**
 * Average MPG over the valid segments: total miles ÷ total gallons.
 * (Averaging the MPG figures themselves would give short trips too much say.)
 */
export function averageMpg(segments) {
  let miles = 0;
  let gallons = 0;
  for (const s of segments) {
    if (!s.valid) continue;
    miles += s.miles;
    gallons += s.gallons;
  }
  return gallons > 0 ? miles / gallons : null;
}

// =====================================================================
// Odometer estimate
// =====================================================================

const DAY = 24 * 60 * 60 * 1000; // one day in milliseconds

/** Used until there is enough history to work out a real daily mileage. */
export const DEFAULT_DAILY_MILES = 30;

/**
 * Gathers odometer values from any mix of records (fill-ups, services,
 * manual readings) into one list in date order. Records with no usable
 * odometer or date are dropped, and so are the app's own estimates.
 */
export function collectReadings(...lists) {
  return sortByDate(
    lists.flat().filter((r) => isReading(r) && !Number.isNaN(Date.parse(r.date)))
  );
}

/**
 * Typical miles driven per day, from recent readings.
 *
 * Looks at the readings from the 90 days before the latest one: miles covered
 * divided by days between them. If those span less than a week (too short to
 * mean anything; one road trip would look like a habit), it reaches back one
 * reading further. With too little history it falls back to 30 a day.
 */
export function dailyRate(readings) {
  const sorted = collectReadings(readings);
  if (sorted.length < 2) return DEFAULT_DAILY_MILES;

  const last = sorted[sorted.length - 1];
  const lastTime = Date.parse(last.date);
  let startIndex = sorted.findIndex((r) => lastTime - Date.parse(r.date) <= 90 * DAY);
  if (lastTime - Date.parse(sorted[startIndex].date) < 7 * DAY && startIndex > 0) startIndex -= 1;

  const start = sorted[startIndex];
  const days = (lastTime - Date.parse(start.date)) / DAY;
  if (days < 7) return DEFAULT_DAILY_MILES;
  return Math.max(0, (last.odometer - start.odometer) / days);
}

/**
 * Where the odometer probably is right now: the last reading plus the usual
 * daily mileage for each day since. Returns null with no readings at all.
 */
export function estimateOdometer(readings, now) {
  const sorted = collectReadings(readings);
  if (sorted.length === 0) return null;
  const last = sorted[sorted.length - 1];
  const rate = dailyRate(sorted);
  const daysSince = Math.max(0, (+now - Date.parse(last.date)) / DAY);
  return { odometer: last.odometer + rate * daysSince, dailyRate: rate, last };
}

// =====================================================================
// Maintenance due status
// =====================================================================

const SOON_MILES = 500;
const SOON_DAYS = 30;

/**
 * Whole days on the calendar from one date to another: 1 from any time
 * today to any time tomorrow, -1 to yesterday. (Rounding takes care of the
 * days when the clocks change, which are 23 or 25 hours long.)
 */
export function calendarDaysBetween(from, to) {
  const midnight = (date) => {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return +d;
  };
  return Math.round((midnight(to) - midnight(from)) / DAY);
}

/** The same day of the month, `months` later. 31 Jan + 1 month gives 28 Feb. */
export function addMonths(date, months) {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, daysInMonth));
  return d;
}

/**
 * Works out how urgent one schedule item is.
 *
 *   item:  a schedule item (intervalMiles, intervalMonths, lastDoneDate,
 *          lastDoneOdometer, historyUnknown)
 *   car:   { odometer, dailyRate, now } - the current odometer estimate
 *
 * Returns:
 *   status        'unknown' | 'overdue' | 'soon' | 'fine'
 *   milesLeft     miles until due (negative when over), or null
 *   dueOdometer   the odometer value it falls due at, or null
 *   timeDate      the calendar due date from the months interval, or null
 *   timeDaysLeft  days until timeDate (negative when past), or null
 *   dueDate       best guess at the actual day it falls due: the earlier of
 *                 timeDate and the day the mileage will run out, or null
 *
 * An item is 'unknown' when its history is unknown, or when what is known
 * is not enough to work out either a mileage or a date.
 */
export function dueStatus(item, { odometer, dailyRate: rate, now }) {
  const result = {
    status: 'unknown', milesLeft: null, dueOdometer: null,
    timeDate: null, timeDaysLeft: null, dueDate: null,
  };
  if (item.historyUnknown) return result;

  const nowTime = +now;
  let milesDate = null; // the day the mileage is expected to run out

  if (item.intervalMiles && Number.isFinite(item.lastDoneOdometer)) {
    result.dueOdometer = item.lastDoneOdometer + item.intervalMiles;
    if (Number.isFinite(odometer)) {
      result.milesLeft = result.dueOdometer - odometer;
      // At the usual miles a day, when do (or did) the miles run out? For an
      // item already over, that is in the past, so one that is far over sorts
      // ahead of one that is only just over. With no daily rate to go on, an
      // item that is over is simply due today.
      if (rate > 0) milesDate = nowTime + (result.milesLeft / rate) * DAY;
      else if (result.milesLeft <= 0) milesDate = nowTime;
    }
  }

  if (item.intervalMonths && item.lastDoneDate && !Number.isNaN(Date.parse(item.lastDoneDate))) {
    result.timeDate = addMonths(item.lastDoneDate, item.intervalMonths);
    // Counted in whole days on the calendar, not hours: an item is due all
    // through its due day, and only overdue from the day after.
    result.timeDaysLeft = calendarDaysBetween(nowTime, result.timeDate);
  }

  if (result.milesLeft == null && result.timeDate == null) return result; // still unknown

  const candidates = [milesDate, result.timeDate && +result.timeDate].filter((t) => t != null);
  if (candidates.length) result.dueDate = new Date(Math.min(...candidates));

  const { milesLeft, timeDaysLeft } = result;
  if ((milesLeft != null && milesLeft < 0) || (timeDaysLeft != null && timeDaysLeft < 0)) {
    result.status = 'overdue';
  } else if (
    (milesLeft != null && milesLeft <= SOON_MILES) ||
    (timeDaysLeft != null && timeDaysLeft <= SOON_DAYS)
  ) {
    result.status = 'soon';
  } else {
    result.status = 'fine';
  }
  return result;
}

/**
 * What is still missing before a "last done" is any use for an item, or null
 * if there is enough to work out when it is next due:
 *   'odometer'  it goes by mileage alone
 *   'date'      it goes by time alone
 *   'either'    it goes by both, and one of the two would do
 * Setup and the schedule form ask this before saving, because an item without
 * enough to go on stays "no record", whatever was ticked.
 */
export function historyGap({ intervalMiles, intervalMonths }, { date, odometer }) {
  const byMiles = intervalMiles > 0 && odometer > 0;
  const byTime = intervalMonths > 0 && Boolean(date);
  if (byMiles || byTime) return null;
  if (intervalMiles > 0 && intervalMonths > 0) return 'either';
  return intervalMiles > 0 ? 'odometer' : 'date';
}

/**
 * Sorts rows of { item, due } by urgency: overdue first, then unknown (which
 * means "assume due", so it comes before anything known to have time left),
 * then coming up, then fine. Within a group, the soonest
 * due date comes first; ties keep the schedule's own order.
 */
export function sortDue(rows) {
  const rank = { overdue: 0, unknown: 1, soon: 2, fine: 3 };
  const time = (row) => (row.due.dueDate ? +row.due.dueDate : Infinity);
  return [...rows].sort(
    (a, b) =>
      rank[a.due.status] - rank[b.due.status] ||
      (time(a) === time(b) ? 0 : time(a) - time(b)) ||
      (a.item.sortOrder ?? 0) - (b.item.sortOrder ?? 0)
  );
}

/**
 * How far through its interval an item is, for the bar on the Due screen:
 * 0 when it has just been done, 1 when it falls due. An item with both a
 * mileage and a time interval goes by whichever is further along, the same
 * "whichever comes first" that decides when it is due. It never goes past 1
 * (an overdue item's bar is simply full) or below 0.
 *
 *   item:  the schedule item
 *   due:   what dueStatus() returned for it
 *
 * Null when the status is unknown, so the row shows no bar rather than a
 * made-up one.
 */
export function dueProgress(item, due) {
  if (due.status === 'unknown') return null;
  const used = [];
  if (due.milesLeft != null && item.intervalMiles > 0) {
    used.push(1 - due.milesLeft / item.intervalMiles);
  }
  if (due.timeDate != null && due.timeDaysLeft != null) {
    const wholeInterval = (+due.timeDate - Date.parse(item.lastDoneDate)) / DAY; // in days
    if (wholeInterval > 0) used.push(1 - due.timeDaysLeft / wholeInterval);
  }
  if (used.length === 0) return null;
  return Math.min(1, Math.max(0, Math.max(...used)));
}

/**
 * How many rows of { item, due } are overdue, for the count on the Due tab.
 * Items with no record are not counted: they are "assume due", not known to
 * be late, and a new logbook would otherwise open with a badge of a dozen.
 */
export function overdueCount(rows) {
  return rows.filter((row) => row.due.status === 'overdue').length;
}

/**
 * Keeps a schedule item's "last done" in step with its service records,
 * after one of them was saved, edited or deleted.
 *
 *   item      the schedule item
 *   services  its live service records
 *   changed   the record as it was before an edit or deletion, or null
 *
 * Normally the newest service record wins. If the item's "last done" came
 * from `changed`, the item falls back to the newest record that remains, or
 * to "unknown" if none do. A "last done" entered during setup (with no
 * service record behind it) is left alone unless a newer service is logged.
 *
 * Returns the fields to save, or null when nothing would change. Saving an
 * item that has not really changed would still give it a newer time, and in
 * a sync the newer time wins: it would beat a real change to the same item
 * made on the other device.
 */
export function lastDoneUpdate(item, services, changed = null) {
  const latest = services.length ? sortByDate(services)[services.length - 1] : null;
  const cameFromChanged = Boolean(changed) && item.lastDoneDate === changed.date;
  let next = null;
  if (latest) {
    const isNewer = !item.lastDoneDate || Date.parse(latest.date) >= Date.parse(item.lastDoneDate);
    if (item.historyUnknown || cameFromChanged || isNewer) {
      next = { lastDoneDate: latest.date, lastDoneOdometer: latest.odometer ?? null, historyUnknown: false };
    }
  } else if (cameFromChanged) {
    next = { lastDoneDate: null, lastDoneOdometer: null, historyUnknown: true };
  }
  if (!next) return null;
  const same = next.lastDoneDate === (item.lastDoneDate ?? null) &&
    next.lastDoneOdometer === (item.lastDoneOdometer ?? null) &&
    next.historyUnknown === Boolean(item.historyUnknown);
  return same ? null : next;
}

// =====================================================================
// Problems: things noticed on the car that are not fixed yet
// =====================================================================

/** How urgent a problem can be, most urgent first. */
export const URGENCIES = ['urgent', 'soon', 'later'];

/**
 * The repair that fixed a problem, or null if it is still waiting.
 *
 * A problem has no "fixed" switch of its own. It is fixed when there is a
 * service record that points at it (problemId). Keeping the answer in one
 * place means the two can never disagree: delete the repair, and the problem
 * is back on the list.
 */
export function repairFor(problem, services) {
  return services.find((s) => !s.deletedAt && s.problemId === problem.id) ?? null;
}

/** The problems still waiting, most urgent first, and the oldest first within each. */
export function openProblems(problems, services) {
  return problems
    .filter((p) => !p.deletedAt && !repairFor(p, services))
    .sort((a, b) =>
      URGENCIES.indexOf(a.urgency) - URGENCIES.indexOf(b.urgency) ||
      Date.parse(a.date) - Date.parse(b.date));
}

/** How many of these problems are urgent, for the count on the Due tab. */
export function urgentCount(problems) {
  return problems.filter((p) => p.urgency === 'urgent').length;
}

// =====================================================================
// Summary figures
// =====================================================================

/**
 * The average price per gallon: all the money ÷ all the gallons, so a big
 * fill-up counts for more than a splash. Entries with a missing or nonsense
 * figure are left out. Null if nothing is left.
 */
export function averagePrice(fillups) {
  let cost = 0;
  let gallons = 0;
  for (const f of fillups) {
    if (pricePerGallon(f.totalCost, f.gallons) == null) continue;
    cost += f.totalCost;
    gallons += f.gallons;
  }
  return gallons > 0 ? cost / gallons : null;
}

/** MPG of the most recent tank that has an honest figure, or null. */
export function lastMpg(segments) {
  const valid = segments.filter((s) => s.valid);
  return valid.length ? valid[valid.length - 1].mpg : null;
}

/**
 * Where the needle of the Fill-up screen's dial should point, from 0 (far
 * left) to 1 (far right). Straight up (0.5) is your own average. The two ends
 * are `spread` below and above it (25% by default), and anything beyond that
 * stays pinned at the end. Null if either figure is missing, so the dial
 * shows no needle rather than a made-up one.
 */
export function dialPosition(mpg, average, spread = 0.25) {
  const known = (n) => typeof n === 'number' && Number.isFinite(n);
  if (!known(mpg) || !known(average) || !(average > 0)) return null;
  const position = 0.5 + (mpg / average - 1) / (2 * spread);
  return Math.min(1, Math.max(0, position));
}

/** All-in cost per mile is held back until this many miles have been tracked. */
export const MIN_MILES_FOR_ALL_IN = 1000;

/**
 * Cost per mile.
 *
 *   fuelOnly  fuel cost in the valid MPG segments ÷ miles in those segments.
 *             Using only valid segments means a missed fill-up cannot skew it.
 *   allIn     fuelOnly + (every service, repair and other cost ÷ all miles
 *             tracked, from the first odometer reading to the latest).
 *   totalMiles  the miles tracked, so the screen can say how far there is to go.
 *
 * Either figure is null until there is enough to go on. All-in waits for
 * 1,000 tracked miles: one repair bill spread over the first 200 miles would
 * give a frightening number that means nothing.
 */
export function costPerMile(fillups, services, readings) {
  let fuelCost = 0;
  let fuelMiles = 0;
  for (const s of mpgSegments(fillups)) {
    if (!s.valid) continue;
    fuelCost += s.cost;
    fuelMiles += s.miles;
  }
  const fuelOnly = fuelMiles > 0 ? fuelCost / fuelMiles : null;

  const sorted = collectReadings(readings);
  const totalMiles = sorted.length >= 2 ? sorted[sorted.length - 1].odometer - sorted[0].odometer : 0;

  let otherCost = 0;
  for (const s of services) {
    if (Number.isFinite(s.cost)) otherCost += s.cost;
  }

  const allIn =
    fuelOnly != null && totalMiles >= MIN_MILES_FOR_ALL_IN ? fuelOnly + otherCost / totalMiles : null;
  return { fuelOnly, allIn, totalMiles: Math.max(0, totalMiles) };
}

/**
 * Spending for each calendar month from the first record to the last, with
 * empty months included as zeros so a chart has no holes.
 * Returns [{ month: '2026-11', fuel, other }], oldest first.
 */
export function monthlySpending(fillups, services) {
  const totals = new Map();
  const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const add = (record, field, amount) => {
    const d = new Date(record.date);
    if (Number.isNaN(d.getTime()) || !Number.isFinite(amount)) return;
    const key = keyOf(d);
    if (!totals.has(key)) totals.set(key, { month: key, fuel: 0, other: 0 });
    totals.get(key)[field] += amount;
  };
  for (const f of fillups) add(f, 'fuel', f.totalCost);
  for (const s of services) add(s, 'other', s.cost);
  if (totals.size === 0) return [];

  const keys = [...totals.keys()].sort();
  const [year, month] = keys[0].split('-').map(Number);
  const out = [];
  for (let d = new Date(year, month - 1, 1); keyOf(d) <= keys[keys.length - 1]; d.setMonth(d.getMonth() + 1)) {
    out.push(totals.get(keyOf(d)) || { month: keyOf(d), fuel: 0, other: 0 });
  }
  return out;
}

/** The months from monthlySpending() added up into years: [{ year: '2026', fuel, other }]. */
export function yearlySpending(months) {
  const years = new Map();
  for (const { month, fuel, other } of months) {
    const year = month.slice(0, 4);
    const sum = years.get(year) ?? { year, fuel: 0, other: 0 };
    years.set(year, { year, fuel: sum.fuel + fuel, other: sum.other + other });
  }
  return [...years.values()];
}

// =====================================================================
// Reminders and backup
// =====================================================================

/** The day to put on the calendar: the due date, or today if that has passed. */
export function reminderDate(dueDate, now) {
  return new Date(Math.max(+new Date(dueDate), +new Date(now)));
}

/**
 * The date that is on the owner's calendar for an item, or null if there is
 * none for this time round. Once the job has been done again, the event that
 * was exported belongs to the time before, and there is nothing to say about
 * it. `calendarRound` is the item's "last done" on the day of the export; an
 * event exported before version 28 has none, and is only known to be old if
 * the job has been done since its date.
 */
export function calendarDateOf(item) {
  if (!item.calendarDate) return null;
  const { calendarRound, lastDoneDate = null } = item;
  if (calendarRound !== undefined && calendarRound !== lastDoneDate) return null;
  if (lastDoneDate && Date.parse(lastDoneDate) >= Date.parse(item.calendarDate)) return null;
  return item.calendarDate;
}

/**
 * Has a maintenance item's estimated due date drifted more than 14 days
 * from the date that was last put on the calendar?
 */
export function calendarOutOfDate(calendarDate, dueDate, toleranceDays = 14) {
  if (!calendarDate || !dueDate) return false;
  return Math.abs(+new Date(dueDate) - Date.parse(calendarDate)) > toleranceDays * DAY;
}

/**
 * Is it time for the quiet "no recent backup" line? True when the last
 * export or sync (or, if there has never been one, the first record) is
 * more than 60 days old. False when there is nothing to back up.
 */
export function backupOverdue(lastBackupAt, firstRecordAt, now, days = 60) {
  const since = lastBackupAt || firstRecordAt;
  if (!since) return false;
  return +now - Date.parse(since) > days * DAY;
}

/**
 * The same question for what automatic sync leaves out: photos and the car's
 * papers. Those are only safe in a backup file. True when one of them has been
 * waiting more than 60 days for its first one.
 *   records       the photos and papers on this device
 *   lastExportAt  when a file with everything in it was last made, or null
 */
export function unsyncedNeedBackup(records, lastExportAt, now, days = 60) {
  const exported = lastExportAt ? Date.parse(lastExportAt) : -Infinity;
  return records.some((r) => {
    const changed = Date.parse(r.updatedAt);
    return changed > exported && +now - changed > days * DAY;
  });
}

/** How many of these services have no cost written down (a cost of 0 is one). */
export function missingCosts(services) {
  return services.filter((s) => !Number.isFinite(s.cost)).length;
}

// ---------- photos ----------

/**
 * The size to shrink a photo to so its longest side is at most `max` pixels,
 * keeping its shape. Photos already small enough are left as they are.
 */
export function fitWithin(width, height, max = 1280) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
