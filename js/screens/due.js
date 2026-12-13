// Due screen: every enabled maintenance item, most urgent first. Items with
// no record are gathered into one group underneath, so they do not bury the
// ones that have a real date.
// Tapping a row opens the "Done today" form for that item. Rows with a due
// date also have an "Add to calendar" button, and a thin bar showing how far
// through its interval the item is.

import { el, redraw } from '../ui.js';
import { save } from '../db.js';
import { calendarOutOfDate, reminderDate, dueProgress } from '../calc.js';
import { loadDueList } from '../maintenance.js';
import { itemReminder } from '../ics.js';
import { downloadFile } from '../backup.js';
import { fmtDate, fmtDue, fmtInterval, fmtMiles, STATUS_LABEL } from '../format.js';

export const title = 'Due';

// Remembers whether the "no record" group was opened.
let unknownOpen = false;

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
    await redraw(root, render); // in place, so the list stays where you had scrolled to
  }

  // A row in the "no record" group. The group's heading already says these
  // have no record and should be assumed due, so the row does not repeat it:
  // just the name, and why the item matters (or how often it comes round).
  function unknownRow({ item }) {
    return el('li', { class: 'due-row status-unknown' },
      el('a', { href: `#service/done/${item.id}`, class: 'due-main' },
        el('strong', {}, item.name),
        el('div', { class: 'small muted' }, item.note || fmtInterval(item))));
  }

  // The bar: an empty track with a filled part as long as the share of the
  // interval that has been used. styles.css reads that share from --used.
  // The line of text above it says the same thing in words, so the bar is
  // hidden from screen readers.
  function progressBar(item, due) {
    const used = dueProgress(item, due);
    if (used == null) return null;
    return el('div', { class: 'due-bar', 'aria-hidden': 'true' },
      el('div', { class: 'due-bar-fill', style: `--used: ${(used * 100).toFixed(1)}%` }));
  }

  function row({ item, due }) {
    const stale = calendarOutOfDate(item.calendarDate, due.dueDate && reminderDate(due.dueDate, new Date()));
    return el('li', { class: `due-row status-${due.status}` },
      el('a', { href: `#service/done/${item.id}`, class: 'due-main' },
        el('div', { class: 'due-top' },
          el('strong', {}, item.name),
          el('span', { class: 'pill' }, STATUS_LABEL[due.status])),
        el('div', { class: 'small' }, fmtDue(due)),
        progressBar(item, due)),
      due.dueDate && el('div', { class: 'due-actions small' },
        stale
          ? el('span', { class: 'stale' }, `Calendar date (${fmtDate(item.calendarDate)}) is out of date.`)
          : item.calendarDate && el('span', { class: 'muted' }, `On calendar for ${fmtDate(item.calendarDate)}`),
        el('button', { type: 'button', class: 'plain small', onclick: () => addToCalendar(item, due) },
          stale ? 'Export a fresh event' : item.calendarDate ? 'Export again' : 'Add to calendar')));
  }

  const known = rows.filter((r) => r.due.status !== 'unknown');
  const unknown = rows.filter((r) => r.due.status === 'unknown');
  // With nothing else to show (a brand new logbook), the group starts open.
  const unknownGroup = el('details', { class: 'unknown-group', open: unknownOpen || known.length === 0 },
    el('summary', {},
      `${unknown.length} with no record`,
      el('span', { class: 'small muted' }, ' · assume due until you log them')),
    el('ul', { class: 'due-list' }, unknown.map(unknownRow)));
  // Only remember taps. When the group starts open by itself, that is not a choice.
  if (known.length > 0) unknownGroup.addEventListener('toggle', () => { unknownOpen = unknownGroup.open; });

  // Where the odometer is thought to be, since every mileage figure below depends on it.
  // Straight after a reading the estimate is that reading, so it is only said once.
  const justRead = estimate && fmtMiles(estimate.odometer) === fmtMiles(estimate.last.odometer);
  root.append(
    estimate
      ? el('p', { class: 'small muted lead' },
          justRead
            ? `Odometer: ${fmtMiles(estimate.last.odometer)} mi, read ${fmtDate(estimate.last.date)}. `
            : `Odometer is about ${fmtMiles(estimate.odometer)} mi ` +
              `(last reading ${fmtMiles(estimate.last.odometer)} on ${fmtDate(estimate.last.date)}). `,
          el('a', { href: '#settings' }, 'Update'))
      : el('div', { class: 'card' },
          el('p', {}, 'No odometer reading yet, so mileage-based items cannot be worked out.'),
          el('a', { href: '#settings' }, 'Enter the odometer')),
    known.length > 0 && el('ul', { class: 'due-list' }, known.map(row)),
    unknown.length > 0 && unknownGroup,
    el('p', { class: 'small muted' }, 'Tap an item when it has been done.'),
    el('a', { href: '#service/new', class: 'button-link outline wide' }, 'Log a repair or other cost')
  );
}
