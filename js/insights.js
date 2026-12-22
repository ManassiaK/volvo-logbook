// insights.js: what the figures mean, in plain words, for Summary and the
// chart screens.
// Pure: records in, sentences out, tested in tests/insights.test.js.
//
// The rule for every one of them: say it only when it is both true and worth
// saying. Each function below returns null when there is too little to go on
// or the difference is too small to matter, and then the card says nothing.

import {
  averageMpg, mpgSegments, monthlySpending, pricePerGallon, priceLooksWrong, sortByDate,
} from './calc.js';
import { fmtDate, fmtMoney, fmtMpg } from './format.js';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Up to `most` things worth knowing, the most useful first:
 *   [{ key, good, title, detail }]
 * `good` is true for good news and false for bad.
 */
export function insights(fillups, now, most = 2) {
  const sorted = sortByDate(fillups);
  const newest = sorted[sorted.length - 1];
  // After two months with nothing logged, "your last tank" is old news.
  if (!newest || +now - Date.parse(newest.date) > 60 * DAY) return [];
  return [bestTank(sorted), economy(sorted), fuelMonth(sorted, now), price(sorted)]
    .filter(Boolean).slice(0, most);
}

// The last tank against the average of the ones before it: 0.1 is a tenth
// better. Null until there are three before it to go by.
function changeFromUsual(segments) {
  const tanks = segments.filter((s) => s.valid);
  const last = tanks.pop();
  return tanks.length < 3 ? null : last.mpg / averageMpg(tanks) - 1;
}
const SAME = 0.02; // a smaller difference than this is no difference
const SAME_WORDS = 'About the same as usual';

/**
 * The same comparison in per cent, for the dial on Fill-up while you type:
 * "11% better than usual".
 */
export function percentVersusUsual(segments) {
  const change = changeFromUsual(segments);
  if (change == null) return null;
  if (Math.abs(change) < SAME) return SAME_WORDS;
  return `${Math.round(Math.abs(change) * 100)}% ${change > 0 ? 'better' : 'worse'} than usual`;
}

/**
 * How the last tank compares with the ones before it, as a short sentence for
 * under the big MPG figure. Null until there are three before it to go by.
 */
export function versusUsual(segments) {
  const change = changeFromUsual(segments);
  if (change == null) return null;
  const size = Math.abs(change);
  if (size < SAME) return SAME_WORDS;
  const word = change > 0 ? 'better' : 'worse';
  if (size < 0.06) return `A little ${word} than usual`;
  return size < 0.15 ? `${change > 0 ? 'Better' : 'Worse'} than usual` : `Much ${word} than usual`;
}

/** The last tank beat every one before it. Needs five before it to beat. */
export function bestTank(fillups) {
  const tanks = mpgSegments(fillups).filter((s) => s.valid);
  const last = tanks.pop();
  if (tanks.length < 5) return null;
  const record = Math.max(...tanks.map((s) => s.mpg));
  if (last.mpg < record + 0.1) return null; // the two would read the same
  return {
    key: 'best', good: true,
    title: 'Best tank yet',
    detail: `${fmtMpg(last.mpg)} MPG. The best before it was ${fmtMpg(record)}.`,
  };
}

/** The last three tanks against all those before. Needs five before, and a 5% difference. */
export function economy(fillups) {
  const tanks = mpgSegments(fillups).filter((s) => s.valid);
  if (tanks.length < 8) return null;
  // Rounded as they are printed, so the percentage agrees with the two
  // figures shown beside it.
  const recent = Number(fmtMpg(averageMpg(tanks.slice(-3))));
  const before = Number(fmtMpg(averageMpg(tanks.slice(0, -3))));
  const change = recent / before - 1;
  if (Math.abs(change) < 0.05) return null;
  const up = change > 0;
  return {
    key: 'economy', good: up,
    title: `MPG is ${up ? 'up' : 'down'} ${Math.round(Math.abs(change) * 100)}%`,
    detail: `Your last three tanks averaged ${fmtMpg(recent)}. The ones before averaged ${fmtMpg(before)}.` +
      (up ? '' : ' Cold weather and low tire pressure are common causes.'),
  };
}

/**
 * Fuel bought last month against the month before. This month is left out
 * because it is not over yet. Both months have to be fully logged, so it
 * stays quiet if logging began part-way through, or if a fill-up was marked
 * as missed in either month or straight after them.
 */
export function fuelMonth(fillups, now) {
  const start = (monthsAgo) => new Date(now.getFullYear(), now.getMonth() - monthsAgo, 1);
  const sorted = sortByDate(fillups);
  const on = (f) => Date.parse(f.date);
  if (sorted.length === 0 || on(sorted[0]) >= +start(2)) return null;

  const during = sorted.filter((f) => on(f) >= +start(2) && on(f) < +start(0));
  const after = sorted.find((f) => on(f) >= +start(0));
  // Nothing logged since the month ended: its last fill-ups may still be to come.
  // Marked as missed, or looking so much like it that its MPG was left blank.
  const suspects = new Set(mpgSegments(sorted).filter((s) => s.suspect).map((s) => s.endId));
  const missedOne = (f) => f.missedPrevious || suspects.has(f.id);
  if (!after || missedOne(after) || during.some(missedOne)) return null;

  const months = monthlySpending(during, []);
  if (months.length !== 2) return null; // nothing bought in one of them
  // Rounded before subtracting, so the three figures on the card always add up.
  const [earlier, later] = months.map((m) => Math.round(m.fuel));
  const change = later - earlier;
  if (!(Math.abs(change) >= 10 && Math.abs(change) >= earlier * 0.15)) return null;
  const name = (monthsAgo) => start(monthsAgo).toLocaleDateString('en-US', { month: 'long' });
  const dollars = (n) => `$${n.toLocaleString('en-US')}`;
  return {
    key: 'month', good: change < 0,
    title: `${dollars(Math.abs(change))} ${change < 0 ? 'less' : 'more'} on fuel`,
    detail: `${dollars(later)} in ${name(1)}, ${dollars(earlier)} in ${name(2)}.`,
  };
}

/** The last price paid was the lowest or highest of the last ten (or at least six). */
export function price(fillups) {
  const priced = sortByDate(fillups)
    .map((f) => ({ date: f.date, price: pricePerGallon(f.totalCost, f.gallons) }))
    .filter((f) => f.price != null && !priceLooksWrong(f.price))
    .slice(-10);
  const last = priced.pop();
  if (priced.length < 5) return null;
  const others = priced.map((f) => f.price);
  // A cent's difference at least, or the two prices would look the same.
  const lowest = last.price <= Math.min(...others) - 0.01;
  const highest = last.price >= Math.max(...others) + 0.01;
  if (!lowest && !highest) return null;
  return {
    key: 'price', good: lowest,
    title: `${lowest ? 'Cheapest' : 'Priciest'} gas in ${priced.length + 1} fill-ups`,
    detail: `You paid ${fmtMoney(last.price)} a gallon on ${fmtDate(last.date)}.`,
  };
}
