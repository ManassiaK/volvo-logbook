// Due screen: every enabled maintenance item, most urgent first.
// Tapping a row opens the "Done today" form for that item.

import { el } from '../ui.js';
import { loadDueList } from '../maintenance.js';
import { fmtDate, fmtDue, fmtMiles, STATUS_LABEL } from '../format.js';

export const title = 'Due';

export async function render(root) {
  const { estimate, rows } = await loadDueList();

  // Where the odometer is thought to be, since every mileage figure below depends on it.
  root.append(
    estimate
      ? el('p', { class: 'small muted lead' },
          `Odometer is about ${fmtMiles(estimate.odometer)} mi ` +
          `(last reading ${fmtMiles(estimate.last.odometer)} on ${fmtDate(estimate.last.date)}). `,
          el('a', { href: '#settings' }, 'Update'))
      : el('div', { class: 'card' },
          el('p', {}, 'No odometer reading yet, so mileage-based items cannot be worked out.'),
          el('a', { href: '#settings' }, 'Enter the odometer'))
  );

  root.append(
    el('ul', { class: 'due-list' }, rows.map(({ item, due }) =>
      el('li', {},
        el('a', { href: `#service/done/${item.id}`, class: `due-row status-${due.status}` },
          el('div', { class: 'due-top' },
            el('strong', {}, item.name),
            el('span', { class: 'pill' }, STATUS_LABEL[due.status])),
          el('div', { class: 'small' }, fmtDue(due)),
          // While an item is unknown, its note says why it matters.
          due.status === 'unknown' && item.note && el('div', { class: 'small muted' }, item.note))))),
    el('p', { class: 'small muted' }, 'Tap an item when it has been done.'),
    el('a', { href: '#service/new', class: 'button-link outline wide' }, 'Log a repair or other cost')
  );
}
