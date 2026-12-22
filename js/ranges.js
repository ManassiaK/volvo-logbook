// ranges.js: how far back a chart on Summary goes (the "3 months, 6 months,
// 1 year, All" buttons under it).
// Pure: no page and no database, tested in tests/ranges.test.js.

export const ALL = { key: 'all', label: 'All', months: null };
export const RANGES = [
  { key: '3m', label: '3 months', months: 3 },
  { key: '6m', label: '6 months', months: 6 },
  { key: '1y', label: '1 year', months: 12 },
  ALL,
];

/**
 * The moment a range starts: the same day of the month, that many months ago.
 * Three months before May 31 would be February 31, so a day the month does
 * not have becomes its last one.
 */
export function startOf(range, now) {
  if (range.months == null) return new Date(0);
  const month = now.getMonth() - range.months;
  const lastDay = new Date(now.getFullYear(), month + 1, 0).getDate();
  return new Date(now.getFullYear(), month, Math.min(now.getDate(), lastDay));
}

/**
 * The same for a chart with one column per month: the first month to show,
 * as '2026-10'. This month counts as one of them, so "3 months" in December
 * is October, November and December.
 */
export function firstMonthOf(range, now) {
  if (range.months == null) return '';
  const d = new Date(now.getFullYear(), now.getMonth() - range.months + 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * The buttons worth showing. A range that would leave out nothing looks just
 * like All, and one with fewer than two points has no line to draw, so both
 * are dropped. With only All left there is nothing to choose, and no buttons.
 * `isIn(item, range)` says whether one point of the chart falls in a range.
 */
export function rangesToOffer(items, isIn) {
  const useful = RANGES.filter((range) => {
    if (range === ALL) return true;
    const count = items.filter((item) => isIn(item, range)).length;
    return count >= 2 && count < items.length;
  });
  return useful.length > 1 ? useful : [];
}

/** The range that was asked for, or All if that one is not on offer. */
export const pickRange = (offered, key) => offered.find((range) => range.key === key) ?? ALL;

/**
 * Round numbers up the side of a chart that cover min..max, about `target`
 * steps apart: 24, 26, 28, 30.
 *
 * Values that are the same, or differ only by the dust left over from
 * arithmetic (38.893044128646224 against 38.89304412864622), get a band of
 * one either side instead. A step that small could never be added to the
 * number at all, and the loop below would go round for ever.
 */
export function niceTicks(min, max, target = 4) {
  if (!(max - min >= 1e-4)) {
    const middle = (min + max) / 2;
    min = middle - 1;
    max = middle + 1;
  }
  const rough = (max - min) / target;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough);
  const first = Math.floor(min / step) * step;
  const ticks = [];
  for (let i = 0; first + i * step < max + step * 0.999 && i <= 2 * target + 2; i++) {
    ticks.push(Number((first + i * step).toFixed(6)));
  }
  return ticks;
}
