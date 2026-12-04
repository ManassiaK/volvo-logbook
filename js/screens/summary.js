// Summary screen: what is due next, cost per mile, last MPG. Built in stage 4.

import { el } from '../ui.js';

export const title = 'Summary';

export async function render(root) {
  root.append(
    el('div', { class: 'card' },
      el('h2', {}, 'At a glance'),
      el('p', { class: 'muted' }, 'The three summary lines and charts are built in stage 4.')
    )
  );
}
