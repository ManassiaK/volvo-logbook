// charts.js: the charts, the small sketches of them on the Summary screen,
// and the dial at the top of the Fill-up screen.
//
// They are drawn as SVG (the browser's built-in drawing format) by plain
// code, so there is no chart library to download or keep up to date.
//
//   lineChart(...)    one line over time (MPG, price per gallon)
//   columnChart(...)  stacked columns per month (spending)
//   dataTable(...)    the same numbers as a plain table
//   lineSketch(...), columnSketch(...)  only the shape of a chart, no figures
//   dial(...)         the arc and needle on the Fill-up screen
//
// Each chart shows exact values when you hover, tap, or use the arrow keys.

import { el, svg } from './ui.js';

// The drawing is laid out on a fixed 340 x 230 grid and scaled to fit.
const W = 340;
const H = 230;
const RIGHT = 8;   // just enough that the last dot is not cut in half
const TOP = 12;
const BOTTOM = 24;
const PLOT_H = H - TOP - BOTTOM;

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

// The numbers up the side, as text. If every one is a whole number, the ".0"
// or ".00" is left off.
function axisTexts(ticks, format) {
  const whole = ticks.every(Number.isInteger);
  return ticks.map((t) => (whole ? format(t).replace(/\.0+$/, '') : format(t)));
}

// How much room those numbers need: about 6 for each character of the
// longest, and a gap. The rest of the width goes to the chart.
const roomFor = (texts) => 8 + 6 * Math.max(...texts.map((text) => text.length));

function gridAndAxis(ticks, texts, left, yOf) {
  return ticks.map((t, i) => [
    svg('line', { class: 'grid', x1: left, x2: W - RIGHT, y1: yOf(t), y2: yOf(t) }),
    svg('text', { class: 'axis', x: left - 6, y: yOf(t) + 3.5, 'text-anchor': 'end' }, texts[i]),
  ]);
}

// Takes the exact-value box away again when the pointer leaves. A mouse
// leaving clears it at once. A finger "leaves" the moment it lifts, so after
// a tap the box stays for a few seconds, long enough to be read.
// All the columns of one chart share a box, so they share one timer too:
// touching a second column must not let the first one's timer clear it.
function clearWhenDone(nodes, clear) {
  let timer = 0;
  const stay = () => clearTimeout(timer);
  for (const node of nodes) {
    node.addEventListener('pointerdown', stay);
    node.addEventListener('pointerenter', stay);
    node.addEventListener('pointerleave', (event) => {
      stay();
      if (event.pointerType === 'mouse') clear();
      else timer = setTimeout(clear, 2500);
    });
    node.addEventListener('blur', () => { stay(); clear(); });
  }
}

let fades = 0; // how many lines have been drawn, to give each one's fade its own name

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
 * A single line over time, with the space under it softly filled in.
 *   points:   [{ t: time in ms, v: value, label: text for the tooltip }]
 *   average:  draws a dashed line across at this value (leave out for none).
 *             averageKey(), below, makes the words that say what it is.
 *   format:   turns a value into text ("28.4", "$3.20")
 *   name:     what is plotted, for screen readers ("MPG by tank")
 *
 * Only the latest point has a dot. The screen shows its value as a big
 * figure above the chart, so the chart does not need to repeat it.
 */
export function lineChart({ points, average = null, format, name }) {
  if (points.length < 2) return el('p', { class: 'muted small' }, 'Not enough data yet.');

  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const values = points.map((p) => p.v);
  if (average != null) values.push(average); // so the dashed line is always in view
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const texts = axisTexts(ticks, format);
  const left = roomFor(texts);
  const xOf = (t) => left + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (W - RIGHT - left);
  const yOf = (v) => TOP + (1 - (v - lo) / (hi - lo)) * PLOT_H;

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.t).toFixed(1)},${yOf(p.v).toFixed(1)}`).join('');
  const last = points[points.length - 1];
  // The fill is the same outline, closed off along the bottom.
  const area = `${path}L${xOf(t1).toFixed(1)},${TOP + PLOT_H}L${xOf(t0).toFixed(1)},${TOP + PLOT_H}Z`;
  fades += 1;
  const fade = `chart-fade-${fades}`;

  const dateLabel = (t) => new Date(t).toLocaleDateString('en-US',
    t1 - t0 > 300 * 86400000 ? { month: 'short', year: '2-digit' } : { month: 'short', day: 'numeric' });

  const crosshair = svg('line', { class: 'crosshair', y1: TOP, y2: TOP + PLOT_H, visibility: 'hidden' });
  const hotDot = svg('circle', { class: 'dot hot', r: 5, visibility: 'hidden' });
  const tip = makeTooltip();

  const chart = svg('svg', {
    viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0,
    'aria-label': `${name}. Latest ${format(last.v)}. Use the left and right arrow keys to read each value.`,
  },
    gridAndAxis(ticks, texts, left, yOf),
    svg('text', { class: 'axis', x: left, y: H - 6 }, dateLabel(t0)),
    svg('text', { class: 'axis', x: W - RIGHT, y: H - 6, 'text-anchor': 'end' }, dateLabel(t1)),
    // The fill fades from the line's colour at the top to nothing at the
    // bottom. styles.css gives the two ends ("stops") their colour.
    svg('defs', {}, svg('linearGradient', { id: fade, x1: 0, y1: 0, x2: 0, y2: 1 },
      svg('stop', { class: 'fade-top', offset: 0 }),
      svg('stop', { class: 'fade-bottom', offset: 1 }))),
    svg('path', { class: 'area', d: area, fill: `url(#${fade})` }),
    average != null && svg('line', {
      class: 'average', x1: left, x2: W - RIGHT, y1: yOf(average), y2: yOf(average),
    }),
    crosshair,
    // pathLength makes the line count as 1 long, whatever its real length,
    // which is what lets styles.css draw it in from left to right.
    svg('path', { class: 'line', d: path, pathLength: 1 }),
    svg('circle', { class: 'dot', cx: xOf(last.t), cy: yOf(last.v), r: 4.5 }),
    hotDot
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
  clearWhenDone([chart], clear);
  chart.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const start = current < 0 ? points.length - 1 : current + (event.key === 'ArrowRight' ? 1 : -1);
    select(Math.min(points.length - 1, Math.max(0, start)));
  });

  return el('div', { class: 'chart' }, chart, tip.node);
}

/** The words that go with a chart's dashed line: a short dash, then "Average 25.6". */
export function averageKey(text) {
  return el('span', { class: 'average-key' }, text);
}

/**
 * Stacked columns, one per month (or per year): fuel at the bottom,
 * everything else on top.
 *   months:  [{ label: 'Nov', longLabel: 'November 2026', fuel, other }]
 *   format:  turns a dollar amount into text
 */
export function columnChart({ months, format, name }) {
  if (months.length === 0) return el('p', { class: 'muted small' }, 'Not enough data yet.');

  const ticks = niceTicks(0, Math.max(1, ...months.map((m) => m.fuel + m.other)));
  const hi = ticks[ticks.length - 1];
  const texts = axisTexts(ticks, format);
  const left = roomFor(texts);
  const band = (W - RIGHT - left) / months.length;
  const barW = Math.min(24, Math.max(4, band * 0.55));
  const yOf = (v) => TOP + (1 - v / hi) * PLOT_H;
  const base = yOf(0);
  const GAP = 2; // a sliver of background between the two parts of a column
  const tip = makeTooltip();
  const labelEvery = Math.ceil(months.length / 6); // there is room for six labels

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
    const x = left + band * i + (band - barW) / 2;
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
      svg('rect', { class: 'hit', x: left + band * i, y: TOP, width: band, height: PLOT_H })
    );
    const show = () => tip.show((x + barW / 2) / W, [
      { value: format(m.fuel + m.other), label: m.longLabel },
      { value: format(m.fuel), label: 'fuel', key: 'fuel' },
      { value: format(m.other), label: 'other', key: 'other' },
    ]);
    group.addEventListener('pointerenter', show);
    group.addEventListener('pointerdown', show);
    group.addEventListener('focus', show);
    return group;
  });
  clearWhenDone(columns, tip.hide);

  const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': name },
    gridAndAxis(ticks, texts, left, yOf),
    columns,
    months.map((m, i) => (months.length - 1 - i) % labelEvery === 0 &&
      svg('text', { class: 'axis', x: left + band * (i + 0.5), y: H - 6, 'text-anchor': 'middle' }, m.label))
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

/** The numbers behind a chart as a plain table. */
export function dataTable(headers, rows) {
  return el('table', { class: 'table-view small' },
    el('thead', {}, el('tr', {}, headers.map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, rows.map((row) => el('tr', {}, row.map((cell) => el('td', {}, cell))))));
}

// ----- sketches -----
// Only the shape of a chart, for the cards on Summary that open the real
// one. No scale and no figures, so a screen reader is told to skip them: the
// card says the latest value in words.

const sketch = (width, height, ...shapes) => el('div', { class: 'chart sketch' },
  svg('svg', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' }, shapes));

/** A line through points ({ t, v }) with a dot on the latest. */
export function lineSketch(points, width, height) {
  const EDGE = 5; // room for the dot
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const low = Math.min(...points.map((p) => p.v));
  const high = Math.max(...points.map((p) => p.v));
  const at = ({ t, v }) => [
    EDGE + (t1 === t0 ? 1 : (t - t0) / (t1 - t0)) * (width - 2 * EDGE),
    EDGE + (high === low ? 0.5 : (high - v) / (high - low)) * (height - 2 * EDGE),
  ];
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${at(p).map((n) => n.toFixed(1)).join(',')}`).join('');
  const [cx, cy] = at(points[points.length - 1]);
  return sketch(width, height,
    svg('path', { class: 'line', d: path, pathLength: 1 }),
    svg('circle', { class: 'dot', cx, cy, r: 4 }));
}

/** A column for each value, standing on the bottom edge. */
export function columnSketch(values, width, height) {
  const band = width / Math.max(6, values.length); // a few columns should not become slabs
  const high = Math.max(...values, 1);
  return sketch(width, height, values.map((v, i) => {
    const tall = Math.max(2, (v / high) * height);
    return svg('rect', { class: 'bar fuel', x: i * band, y: height - tall, width: band * 0.6, height: tall, rx: 2.5 });
  }));
}
