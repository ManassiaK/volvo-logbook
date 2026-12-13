// charts.js: the three small charts under "More" on the Summary screen, and
// the dial at the top of the Fill-up screen.
//
// They are drawn as SVG (the browser's built-in drawing format) by plain
// code, so there is no chart library to download or keep up to date.
//
//   lineChart(...)    one line over time (MPG, price per gallon)
//   columnChart(...)  stacked columns per month (spending)
//   dataTable(...)    the same numbers as a plain table
//   dial(...)         the arc and needle on the Fill-up screen
//
// Each chart shows exact values when you hover, tap, or use the arrow keys.

import { el } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';

// The drawing is laid out on a fixed 340 x 170 grid and scaled to fit.
const W = 340;
const H = 170;
const LEFT = 38;
const RIGHT = 46;  // room for the value label at the end of a line
const TOP = 12;
const BOTTOM = 24;
const PLOT_W = W - LEFT - RIGHT;
const PLOT_H = H - TOP - BOTTOM;

function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value != null && value !== false) node.setAttribute(name, value);
  }
  node.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return node;
}

/** Round axis values that cover min..max, e.g. 24, 26, 28, 30. */
export function niceTicks(min, max, target = 4) {
  if (min === max) { min -= 1; max += 1; }
  const rough = (max - min) / target;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough);
  const first = Math.floor(min / step) * step;
  const ticks = [];
  for (let v = first; v < max + step * 0.999; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

function gridAndAxis(ticks, yOf, formatTick) {
  return ticks.map((t) => [
    svg('line', { class: 'grid', x1: LEFT, x2: W - RIGHT, y1: yOf(t), y2: yOf(t) }),
    svg('text', { class: 'axis', x: LEFT - 6, y: yOf(t) + 3.5, 'text-anchor': 'end' }, formatTick(t)),
  ]);
}

// The little box that shows exact values. Values lead, labels follow.
function makeTooltip() {
  const tip = el('div', { class: 'chart-tip', hidden: true });
  return {
    node: tip,
    show(xFraction, lines) {
      tip.replaceChildren(...lines.map(({ value, label, key }) =>
        el('div', { class: 'tip-row' },
          key && el('span', { class: `tip-key ${key}` }),
          el('strong', {}, value), ' ', el('span', { class: 'muted' }, label))));
      tip.hidden = false;
      // Keep the box inside the chart at either edge.
      tip.style.left = `${Math.min(78, Math.max(22, xFraction * 100))}%`;
    },
    hide() { tip.hidden = true; },
  };
}

/**
 * A single line over time.
 *   points:  [{ t: time in ms, v: value, label: text for the tooltip }]
 *   format:  turns a value into text ("28.4", "$3.20")
 *   name:    what is plotted, for screen readers ("MPG by tank")
 */
export function lineChart({ points, format, name }) {
  if (points.length < 2) return el('p', { class: 'muted small' }, 'Not enough data yet.');

  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const values = points.map((p) => p.v);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const xOf = (t) => LEFT + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * PLOT_W;
  const yOf = (v) => TOP + (1 - (v - lo) / (hi - lo)) * PLOT_H;

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.t).toFixed(1)},${yOf(p.v).toFixed(1)}`).join('');
  const last = points[points.length - 1];
  const showDots = points.length <= 24;

  const dateLabel = (t) => new Date(t).toLocaleDateString('en-US',
    t1 - t0 > 300 * 86400000 ? { month: 'short', year: '2-digit' } : { month: 'short', day: 'numeric' });

  const crosshair = svg('line', { class: 'crosshair', y1: TOP, y2: TOP + PLOT_H, visibility: 'hidden' });
  const hotDot = svg('circle', { class: 'dot hot', r: 5, visibility: 'hidden' });
  const tip = makeTooltip();

  const chart = svg('svg', {
    viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0,
    'aria-label': `${name}. Latest ${format(last.v)}. Use the left and right arrow keys to read each value.`,
  },
    gridAndAxis(ticks, yOf, format),
    svg('text', { class: 'axis', x: LEFT, y: H - 6 }, dateLabel(t0)),
    svg('text', { class: 'axis', x: W - RIGHT, y: H - 6, 'text-anchor': 'end' }, dateLabel(t1)),
    crosshair,
    // pathLength makes the line count as 1 long, whatever its real length,
    // which is what lets styles.css draw it in from left to right.
    svg('path', { class: 'line', d: path, pathLength: 1 }),
    points.map((p, i) => (showDots || i === points.length - 1) &&
      svg('circle', { class: 'dot', cx: xOf(p.t), cy: yOf(p.v), r: 4 })),
    hotDot,
    // The latest value is labelled directly; the rest are in the tooltip.
    svg('text', { class: 'end-label', x: xOf(last.t) + 8, y: yOf(last.v) + 4 }, format(last.v))
  );

  let current = -1;
  function select(index) {
    current = index;
    const p = points[index];
    crosshair.setAttribute('x1', xOf(p.t));
    crosshair.setAttribute('x2', xOf(p.t));
    crosshair.setAttribute('visibility', 'visible');
    hotDot.setAttribute('cx', xOf(p.t));
    hotDot.setAttribute('cy', yOf(p.v));
    hotDot.setAttribute('visibility', 'visible');
    tip.show(xOf(p.t) / W, [{ value: format(p.v), label: p.label }]);
  }
  function clear() {
    current = -1;
    crosshair.setAttribute('visibility', 'hidden');
    hotDot.setAttribute('visibility', 'hidden');
    tip.hide();
  }
  // The pointer only has to be nearest a point, never exactly on the line.
  function nearest(event) {
    const box = chart.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * W;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(xOf(p.t) - x) < Math.abs(xOf(points[best].t) - x)) best = i; });
    select(best);
  }
  chart.addEventListener('pointermove', nearest);
  chart.addEventListener('pointerdown', nearest);
  chart.addEventListener('pointerleave', clear);
  chart.addEventListener('blur', clear);
  chart.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const start = current < 0 ? points.length - 1 : current + (event.key === 'ArrowRight' ? 1 : -1);
    select(Math.min(points.length - 1, Math.max(0, start)));
  });

  return el('div', { class: 'chart' }, chart, tip.node);
}

/**
 * Stacked columns, one per month: fuel at the bottom, everything else on top.
 *   months:  [{ label: 'Nov', longLabel: 'November 2026', fuel, other }]
 *   format:  turns a dollar amount into text
 */
export function columnChart({ months, format, name }) {
  if (months.length === 0) return el('p', { class: 'muted small' }, 'Not enough data yet.');

  const ticks = niceTicks(0, Math.max(1, ...months.map((m) => m.fuel + m.other)));
  const hi = ticks[ticks.length - 1];
  const band = PLOT_W / months.length;
  const barW = Math.min(24, Math.max(4, band - 6));
  const yOf = (v) => TOP + (1 - v / hi) * PLOT_H;
  const base = yOf(0);
  const GAP = 2; // a sliver of background between the two parts of a column
  const tip = makeTooltip();
  const labelEvery = months.length > 6 ? 2 : 1;

  // A segment with its top corners rounded only when it is the top of the column.
  function segment(cls, x, yTop, yBottom, rounded) {
    const h = yBottom - yTop;
    if (h <= 0) return null;
    const r = rounded ? Math.min(4, h, barW / 2) : 0;
    const d = `M${x},${yBottom}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + barW - r}` +
      `Q${x + barW},${yTop} ${x + barW},${yTop + r}V${yBottom}Z`;
    return svg('path', { class: cls, d });
  }

  const columns = months.map((m, i) => {
    const x = LEFT + band * i + (band - barW) / 2;
    const fuelTop = yOf(m.fuel);
    const otherBottom = m.fuel > 0 ? fuelTop - GAP : base;
    const otherTop = otherBottom - (base - yOf(m.other));
    const group = svg('g', {
      class: 'column', tabindex: 0, role: 'img',
      'aria-label': `${m.longLabel}: fuel ${format(m.fuel)}, other ${format(m.other)}`,
    },
      segment('bar fuel', x, fuelTop, base, !(m.other > 0)),
      m.other > 0 && segment('bar other', x, otherTop, otherBottom, true),
      // An invisible full-height strip, so the whole slot responds, not just the ink.
      svg('rect', { class: 'hit', x: LEFT + band * i, y: TOP, width: band, height: PLOT_H })
    );
    const show = () => tip.show((x + barW / 2) / W, [
      { value: format(m.fuel + m.other), label: m.longLabel },
      { value: format(m.fuel), label: 'fuel', key: 'fuel' },
      { value: format(m.other), label: 'other', key: 'other' },
    ]);
    group.addEventListener('pointerenter', show);
    group.addEventListener('pointerdown', show);
    group.addEventListener('focus', show);
    group.addEventListener('pointerleave', tip.hide);
    group.addEventListener('blur', tip.hide);
    return group;
  });

  const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': name },
    gridAndAxis(ticks, yOf, format),
    columns,
    months.map((m, i) => (months.length - 1 - i) % labelEvery === 0 &&
      svg('text', { class: 'axis', x: LEFT + band * (i + 0.5), y: H - 6, 'text-anchor': 'middle' }, m.label))
  );

  return el('div', { class: 'chart' },
    el('div', { class: 'legend small' },
      el('span', {}, el('span', { class: 'swatch fuel' }), 'Fuel'),
      el('span', {}, el('span', { class: 'swatch other' }), 'Services, repairs and other')),
    chart, tip.node);
}

/**
 * The small dial on the Fill-up screen, drawn like the one on the app's icon:
 * an arc with a needle.
 *   position:  where the needle points, 0 (far left) to 1 (far right), or
 *              null for no needle. calc.js dialPosition() works it out.
 *
 * It is laid out on a 64 x 50 grid. The arc is part of a circle centred at
 * (32, 32): it starts at the lower left, goes over the top and ends at the
 * lower right, 240 degrees in all. The colours, and the sweep the needle
 * makes when the dial appears, are in styles.css.
 */
export function dial(position) {
  const ARC = 'M9.48 45A26 26 0 1 1 54.52 45';
  const START = 150; // degrees, measured clockwise from "pointing right"
  const SWEEP = 240;
  const shown = position != null;
  return svg('svg', { class: 'dial', viewBox: '0 0 64 50', 'aria-hidden': 'true' },
    svg('path', { class: 'dial-track', d: ARC }),
    // The bright part of the arc, from the left-hand end up to the needle.
    // pathLength makes the whole arc count as 100, so --fill is a percentage.
    shown && svg('path', {
      class: 'dial-value', d: ARC, pathLength: 100, style: `--fill: ${(position * 100).toFixed(1)}`,
    }),
    // A notch at the very top: that is where your average sits.
    svg('line', { class: 'dial-mark', x1: 32, y1: 2.5, x2: 32, y2: 9.5 }),
    // The needle is drawn pointing right, then turned to its place.
    shown && svg('line', {
      class: 'dial-needle', x1: 32, y1: 32, x2: 51, y2: 32,
      style: `--to: ${(START + position * SWEEP).toFixed(1)}deg`,
    }),
    svg('circle', { class: 'dial-hub', cx: 32, cy: 32, r: 4.5 }));
}

/** The numbers behind a chart as a plain table, tucked behind a tap. */
export function dataTable(headers, rows) {
  return el('details', { class: 'table-view small' },
    el('summary', { class: 'muted' }, 'Show as a table'),
    el('table', {},
      el('thead', {}, el('tr', {}, headers.map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, rows.map((row) => el('tr', {}, row.map((cell) => el('td', {}, cell)))))));
}
