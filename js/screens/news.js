// What's new: what changed in each version, newest first. Reached from the
// version number at the bottom of Settings, and from the card that Summary
// shows after an update. The words themselves are in js/news.js.

import { el } from '../ui.js';
import { setSetting } from '../db.js';
import { CHANGES, SEEN_KEY } from '../news.js';
import { VERSION } from '../version.js';
import { fmtDate } from '../format.js';

export const title = 'What\'s new';
export const bigTitle = true; // large, and shrinks as you scroll (title.js)
export const tab = 'settings';

export async function render(root) {
  await setSetting(SEEN_KEY, VERSION); // reading it here counts, so the card goes
  root.append(...CHANGES.map(({ version, date, items }) =>
    el('div', { class: 'card news' },
      el('div', { class: 'chart-head' },
        el('h2', {}, `Version ${version}`),
        el('span', { class: 'small muted' }, fmtDate(`${date}T12:00:00`))),
      el('ul', {}, items.map(([name, text]) =>
        el('li', {}, el('strong', {}, name), el('div', { class: 'small muted' }, text)))))));
}
