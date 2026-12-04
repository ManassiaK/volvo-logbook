// Fill-up screen: the app opens here. The entry form arrives in stage 2.

import { el } from '../ui.js';

export const title = 'Fill-up';

export async function render(root) {
  root.append(
    el('div', { class: 'card' },
      el('h2', {}, 'Log a fill-up'),
      el('p', { class: 'muted' }, 'The three-number entry form is built in stage 2.')
    )
  );
}
