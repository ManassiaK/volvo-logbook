// drawings.js: the small drawings on screens that have nothing to show yet,
// and the card they sit on.
//
//   emptyState('car', 'Your numbers start here', 'Log a fill-up...',
//     el('a', { href: '#fillup', class: 'button-link filled' }, 'Log a fill-up'))
//
// A screen with nothing on it should say what will be there, and offer the
// one button that gets it started.
//
// Each drawing is laid out on a 160 by 100 grid. The shapes carry class names
// for their colours (wash, solid, ink...), which styles.css fills in for
// light and dark.

import { el, svg } from './ui.js';

const path = (cls, d) => svg('path', { class: cls, d });
const circle = (cls, cx, cy, r) => svg('circle', { class: cls, cx, cy, r });
const box = (cls, x, y, width, height, rx) => svg('rect', { class: cls, x, y, width, height, rx });

const DRAWINGS = {
  // A car pulling up at a fuel pump. The car is a group of its own ("drives")
  // because it rolls in when the screen opens.
  car: () => [
    circle('wash', 80, 48, 46),
    box('paper', 122, 38, 20, 46, 4),
    box('solid', 126, 43, 12, 10, 2),
    path('ink', 'M142 56h4a4 4 0 0 1 4 4v10a3.5 3.5 0 0 1-7 0'),
    path('ground', 'M10 85h140'),
    svg('g', { class: 'drives' },
      path('solid', 'M17 76v-9c0-5 3-8 8-9l14-2.5c8-9 14-13.5 26-13.5h9c10 0 17 5 25 13l9 2.5c5 1.5 7 4.5 7 9V76z'),
      path('glass', 'M45 55.5c6-6 11-9 19-9v9z'),
      path('glass', 'M68 46.5h6c7 0 12 3.5 17.5 9H68z'),
      circle('wheel', 38, 76, 9), circle('hub', 38, 76, 3.5),
      circle('wheel', 94, 76, 9), circle('hub', 94, 76, 3.5)),
  ],
  // A clipboard with a list on it, the first line ticked.
  list: () => [
    circle('wash', 80, 50, 46),
    box('paper', 52, 18, 56, 70, 7),
    box('solid', 67, 12, 26, 12, 4),
    path('ink', 'M61 41l4 4 7-8'),
    path('ink faint', 'M62 58h8'),
    path('ink faint', 'M62 73h8'),
    path('ink faint', 'M79 41h20'),
    path('ink faint', 'M79 58h20'),
    path('ink faint', 'M79 73h13'),
  ],
  // Two photos, one behind the other.
  photo: () => [
    circle('wash', 80, 50, 46),
    svg('g', { transform: 'rotate(-9 70 50)' }, box('paper', 42, 26, 58, 44, 6)),
    box('paper', 52, 32, 62, 48, 6),
    circle('solid', 99, 46, 5),
    path('solid', 'M58 74l15-19 11 13 7-7 13 13z'),
  ],
  // A magnifying glass over a list.
  search: () => [
    circle('wash', 80, 50, 46),
    box('paper', 46, 18, 56, 66, 7),
    path('ink faint', 'M57 33h34'),
    path('ink faint', 'M57 48h16'),
    path('ink faint', 'M57 63h12'),
    circle('lens', 92, 58, 17),
    path('ink thick', 'M104.5 70.5L117 83'),
  ],
};

/**
 * What to show where there is nothing to show: a drawing, a short heading, a
 * sentence, and one button (or link made to look like one). Screen readers
 * skip the drawing, as the words say it all.
 */
export function emptyState(drawing, heading, words, action) {
  return el('div', { class: 'empty' },
    svg('svg', { class: 'drawing', viewBox: '0 0 160 100', 'aria-hidden': 'true' }, DRAWINGS[drawing]()),
    el('h2', {}, heading),
    el('p', { class: 'small muted' }, words),
    action);
}
