// insightrows.js: draws insights (insights.js) as rows with a picture each,
// for the card on Summary and the chart screens.

import { el } from './ui.js';
import { tile } from './icons.js';

const PICTURES = {
  best: () => 'star',
  economy: (good) => (good ? 'trendUp' : 'trendDown'),
  month: () => 'pump',
  price: () => 'tag',
};

/** Green for good news and orange for bad. */
export function insightRows(list) {
  return el('ul', { class: 'history tiled' }, list.map(({ key, good, title, detail }) =>
    el('li', { class: 'with-tile' },
      tile(PICTURES[key](good), good ? 'green' : 'orange'),
      el('div', {}, el('strong', {}, title), el('div', { class: 'small muted' }, detail)))));
}
