// Due screen: every enabled maintenance item, most urgent first.
// Tapping a row opens the "Done today" form for that item. Rows with a due
// date also have an "Add to calendar" button.

import { el } from '../ui.js';
import { save } from '../db.js';
import { calendarOutOfDate, reminderDate } from '../calc.js';
import { loadDueList } from '../maintenance.js';
import { itemReminder } from '../ics.js';
import { downloadFile } from '../backup.js';
import { fmtDate, fmtDue, fmtMiles, STATUS_LABEL } from '../format.js';

export const title = 'Due';

export async function render(root) {
  const { estimate, rows } = await loadDueList();

  // Makes a calendar file for one item and remembers which date went out,
  // so the row can say later if the estimate has moved away from it.
  async function addToCalendar(item, due) {
    const date = reminderDate(due.dueDate, new Date());
    const file = itemReminder({ item, dueDate: date, dueOdometer: due.dueOdometer, now: new Date() });
    const slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    downloadFile(`volvo-${slug}.ics`, file, 'text/calendar');
    await save('scheduleItems', { ...item, calendarDate: date.toISOString() });
    root.replaceChildren();
    await render(root);
  }

  function row({ item, due }) {
    const stale = calendarOutOfDate(item.calendarDate, due.dueDate && reminderDate(due.dueDate, new Date()));
    return el('li', { class: `due-row status-${due.status}` },
      el('a', { href: `#service/done/${item.id}`, class: 'due-main' },
        el('div', { class: 'due-top' },
          el('strong', {}, item.name),
          el('span', { class: 'pill' }, STATUS_LABEL[due.status])),
        el('div', { class: 'small' }, fmtDue(due)),
        // While an item is unknown, its note says why it matters.
        due.status === 'unknown' && item.note && el('div', { class: 'small muted' }, item.note)),
      due.dueDate && el('div', { class: 'due-actions small' },
        stale
          ? el('span', { class: 'stale' }, `Calendar date (${fmtDate(item.calendarDate)}) is out of date.`)
          : item.calendarDate && el('span', { class: 'muted' }, `On calendar for ${fmtDate(item.calendarDate)}`),
        el('button', { type: 'button', class: 'plain small', onclick: () => addToCalendar(item, due) },
          stale ? 'Export a fresh event' : item.calendarDate ? 'Export again' : 'Add to calendar')));
  }

  // Where the odometer is thought to be, since every mileage figure below depends on it.
  root.append(
    estimate
      ? el('p', { class: 'small muted lead' },
          `Odometer is about ${fmtMiles(estimate.odometer)} mi ` +
          `(last reading ${fmtMiles(estimate.last.odometer)} on ${fmtDate(estimate.last.date)}). `,
          el('a', { href: '#settings' }, 'Update'))
      : el('div', { class: 'card' },
          el('p', {}, 'No odometer reading yet, so mileage-based items cannot be worked out.'),
          el('a', { href: '#settings' }, 'Enter the odometer')),
    el('ul', { class: 'due-list' }, rows.map(row)),
    el('p', { class: 'small muted' }, 'Tap an item when it has been done.'),
    el('a', { href: '#service/new', class: 'button-link outline wide' }, 'Log a repair or other cost')
  );
}
