// One chart, with a screen to itself. Reached by tapping its small preview on
// Summary.
//   #chart/mpg        every tank's MPG
//   #chart/spending   what was spent each month, fuel and everything else
//   #chart/price      the price per gallon at each fill-up
//
// From the top: the latest figure, the chart, the buttons for how far back it
// goes (ranges.js), anything worth saying about it in words (insights.js),
// and the same numbers as a table.

import { el, figure, segmented } from '../ui.js';
import { getAll } from '../db.js';
import {
  sortByDate, pricePerGallon, averagePrice, mpgSegments, averageMpg, missingCosts, monthlySpending, yearlySpending,
} from '../calc.js';
import { lineChart, columnChart, averageKey, dataTable } from '../charts.js';
import { startOf, firstMonthOf, rangesToOffer, pickRange } from '../ranges.js';
import { emptyState } from '../drawings.js';
import { insights } from '../insights.js';
import { insightRows } from '../insightrows.js';
import { fmtDate, fmtMoney, fmtDollars, spendingCells, fmtMpg } from '../format.js';

export const title = 'Chart';
export const tab = 'summary';

// Which insights belong with which chart (their names in insights.js).
const ABOUT = { mpg: ['best', 'economy'], spending: ['month'], price: ['price'] };

// What the chart's card looks like. The price is drawn in the colour it has on
// Summary. Spending is not: its columns are two things, each with a colour.
const CARD = { mpg: 'panel', spending: 'card chart-card', price: 'card chart-card topic-price' };

export async function render(root, ctx) {
  ctx.setBack('#summary');
  const [fillups, services] = await Promise.all([getAll('fillups'), getAll('services')]);
  const which = CHARTS[ctx.param] ? ctx.param : 'mpg';
  const { title: name, items, isIn, draw } = CHARTS[which](fillups, services);
  ctx.setTitle(name);

  if (items.length < (which === 'spending' ? 1 : 2)) {
    root.append(el('div', { class: 'card' },
      emptyState('car', 'Not enough to draw yet', 'This chart starts once there are a few fill-ups to go on.',
        el('a', { href: '#fillup', class: 'button-link filled' }, 'Log a fill-up'))));
    return;
  }

  const { chart, table } = timed({ which, items, isIn, draw });
  const words = insights(fillups, new Date(), 4).filter(({ key }) => ABOUT[which].includes(key));
  root.append(
    el('div', { class: CARD[which] }, chart),
    ...(words.length > 0 ? [el('div', { class: 'card insights' }, insightRows(words))] : []),
    el('div', { class: 'card' }, table),
    ...(which === 'spending' ? costGap(services) : []));
}

// The totals can only add up what was written down, so say when some was not.
function costGap(services) {
  const missing = missingCosts(services);
  if (missing === 0) return [];
  return [el('p', { class: 'small muted lead' },
    `${missing} ${missing === 1 ? 'service has' : 'services have'} no cost written down, so ` +
    `${missing === 1 ? 'it is' : 'they are'} left out. If something was free, enter 0.`)];
}

// ---------- the time buttons ----------

// How far back each chart goes. Kept while the app is open.
const chosen = { mpg: 'all', spending: '1y', price: 'all' };

/**
 * A chart with its time buttons, and the table of its numbers.
 *   which  its name in `chosen`
 *   items  what it is drawn from, and isIn(item, range) whether one of them
 *          falls in a range
 *   draw   given the items to show, returns { chart, table }. `chart` is a
 *          list: what goes above the buttons.
 * Tapping a button draws both again and leaves the rest of the page alone.
 */
function timed({ which, items, isIn, draw }) {
  const offered = rangesToOffer(items, isIn);
  const above = el('div', { class: 'timed' });
  const table = el('div');
  const show = (range) => {
    const drawn = draw(items.filter((item) => isIn(item, range)));
    above.replaceChildren(...drawn.chart.filter(Boolean));
    table.replaceChildren(drawn.table);
  };
  const current = pickRange(offered, chosen[which]);
  show(current);
  return {
    table,
    chart: [above, offered.length > 0 && segmented('How far back', offered, current.key, (range) => {
      chosen[which] = range.key;
      above.classList.add('picked'); // the new line draws itself (styles.css)
      show(range);
    })],
  };
}

// For the two line charts: is this moment in the range?
const since = (time, range) => time >= +startOf(range, new Date());

// ---------- the three charts ----------

// The latest figure above a chart, big, with what it is.
const chartTop = (label, value, unit, detail) => [
  el('div', { class: 'hero-label' }, label),
  el('div', { class: 'panel-value' }, figure(value), unit && el('span', { class: 'hero-unit' }, unit)),
  detail && el('div', { class: 'hero-detail' }, detail),
];

// The words for one month's column. With more than a year on show the same
// month comes round twice, so the year goes with it ("Nov 26").
function nameMonth(m, withYear) {
  const [year, month] = m.month.split('-').map(Number);
  const d = new Date(year, month - 1, 1);
  return {
    ...m,
    label: d.toLocaleDateString('en-US', withYear ? { month: 'short', year: '2-digit' } : { month: 'short' }),
    longLabel: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    rowLabel: d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }), // in the table, short enough for one line
  };
}

// The newest comes first in every table, as in the history.
const CHARTS = {
  mpg(fillups) {
    const tanks = mpgSegments(fillups).filter((s) => s.valid);
    return {
      title: 'MPG',
      items: tanks,
      isIn: (s, range) => since(Date.parse(s.endDate), range),
      // The average goes with the chart: over the last three months, say, it
      // is the average of the tanks in those three months.
      draw(some) {
        const average = averageMpg(some);
        const points = some.map((s) => ({ t: Date.parse(s.endDate), v: s.mpg, label: fmtDate(s.endDate) }));
        return {
          chart: [
            ...chartTop('Last tank', fmtMpg(tanks[tanks.length - 1].mpg), 'MPG',
              [averageKey(`Average ${fmtMpg(average)}`), ` over ${some.length} tanks`]),
            lineChart({ points, average, format: fmtMpg, name: 'MPG by tank' }),
          ],
          table: dataTable(['Tank', 'MPG'], points.map((p) => [p.label, fmtMpg(p.v)]).reverse()),
        };
      },
    };
  },

  spending(fillups, services) {
    return {
      title: 'Spending',
      items: monthlySpending(fillups, services),
      isIn: (m, range) => m.month >= firstMonthOf(range, new Date()),
      draw(months) {
        // Past two years the columns would be too thin to read or touch, so
        // they are added up into one for each year.
        const unit = months.length > 24 ? 'year' : 'month';
        const columns = unit === 'year'
          ? yearlySpending(months).map((y) => ({ ...y, label: y.year, longLabel: y.year, rowLabel: y.year }))
          : months.map((m) => nameMonth(m, months.length > 12));
        const latest = columns[columns.length - 1];
        const cells = spendingCells(columns);
        return {
          chart: [
            ...chartTop(latest ? latest.longLabel : 'Spending', latest ? fmtDollars(latest.fuel + latest.other) : '—'),
            columnChart({ months: columns, format: fmtDollars, name: `Spending by ${unit}` }),
          ],
          table: dataTable([unit === 'year' ? 'Year' : 'Month', 'Fuel', 'Other', 'Total'],
            columns.map((m, i) => [m.rowLabel, ...cells[i]]).reverse()),
        };
      },
    };
  },

  price(fillups) {
    const priceOf = (f) => pricePerGallon(f.totalCost, f.gallons);
    const priced = sortByDate(fillups).filter((f) => priceOf(f) != null);
    return {
      title: 'Price per gallon',
      items: priced,
      isIn: (f, range) => since(Date.parse(f.date), range),
      draw(some) {
        const average = averagePrice(some);
        const points = some.map((f) => ({ t: Date.parse(f.date), v: priceOf(f), label: fmtDate(f.date) }));
        return {
          chart: [
            ...chartTop('Last paid', fmtMoney(priceOf(priced[priced.length - 1])), '/gal',
              averageKey(`Average ${fmtMoney(average)}`)),
            lineChart({ points, average, format: fmtMoney, name: 'Price per gallon' }),
          ],
          table: dataTable(['Date', 'Price'], points.map((p) => [p.label, fmtMoney(p.v)]).reverse()),
        };
      },
    };
  },
};
