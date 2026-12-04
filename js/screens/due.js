// Due screen: maintenance items sorted by urgency. Built in stage 3.

import { el } from '../ui.js';

export const title = 'Due';

export async function render(root) {
  root.append(
    el('div', { class: 'card' },
      el('h2', {}, 'Maintenance due'),
      el('p', { class: 'muted' }, 'The maintenance list is built in stage 3.')
    )
  );
}
