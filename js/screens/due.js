// Due screen: what the car needs. First the problems you have noticed and not
// fixed yet ("To fix"), then every enabled maintenance item, most urgent first.
//   Overdue     a card each
//   No record   assumed due, so they come next, but gathered into one folded
//               group so that a dozen of them do not bury the rest
//   Coming up   a card each
//   Fine        slim rows sharing one card
// Tapping a row opens the "Done today" form for that item. Rows with a due
// date also have a calendar button, and a thin bar showing how far through
// its interval the item is. Tapping a problem opens it for editing, and its
// "Fixed" button opens the repair form, already filled in. So does swiping it
// sideways (swipe.js).

import { el, redraw } from '../ui.js';
import { emptyState } from '../drawings.js';
import { save } from '../db.js';
import { calendarDateOf, calendarOutOfDate, reminderDate, dueProgress } from '../calc.js';
import { loadDueList, loadProblems } from '../maintenance.js';
import { itemReminder } from '../ics.js';
import { downloadFile } from '../backup.js';
import { jobTile, picture } from '../icons.js';
import { go } from '../nav.js';
import { swipeable } from '../swipe.js';
import { openOdometerSheet } from '../odometer.js';
import { openProblemSheet } from './problem.js';
import { fmtDate, fmtDue, fmtInterval, fmtMiles, STATUS_LABEL, URGENCY_LABEL } from '../format.js';

export const title = 'Due';
export const bigTitle = true; // large, and shrinks as you scroll (title.js)
export const addButton = true; // the floating + (addmenu.js), for repairs and problems

// Remembers whether the "no record" group was opened.
let unknownOpen = false;

export async function render(root) {
  const [{ estimate, rows }, problems] = await Promise.all([loadDueList(), loadProblems()]);

  // Makes a calendar file for one item and remembers which date went out,
  // so the row can say later if the estimate has moved away from it.
  async function addToCalendar(item, due) {
    const date = reminderDate(due.dueDate, new Date());
    const file = itemReminder({ item, dueDate: date, dueOdometer: due.dueOdometer, now: new Date() });
    const slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    downloadFile(`volvo-${slug}.ics`, file, 'text/calendar');
    await save('scheduleItems', {
      ...item, calendarDate: date.toISOString(), calendarRound: item.lastDoneDate ?? null, // see calendarDateOf
    });
    await redraw(root, render); // in place, so the list stays where you had scrolled to
  }

  // A row in the "no record" group. The group's heading already says these
  // have no record and should be assumed due, so the row does not repeat it:
  // just the name, and why the item matters (or how often it comes round).
  function unknownRow({ item }) {
    return el('li', {},
      el('a', { href: `#service/done/${item.id}`, class: 'with-tile' },
        jobTile(item.id, item.name),
        el('div', {}, item.name,
          el('div', { class: 'small muted' }, item.note || fmtInterval(item)))));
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

  // The calendar button has no words on it, so its name for a screen reader
  // says what it will do. Its picture gains a tick once a date has gone out,
  // and turns amber if the estimate has since moved away from that date.
  function calendarButton(item, due, onCalendar, stale) {
    const done = onCalendar && !stale;
    const says = `${onCalendar ? 'Export a fresh calendar event for' : 'Add to calendar:'} ${item.name}`;
    return el('button', {
      type: 'button', class: `icon-button ${done ? 'done' : stale ? 'stale' : ''}`,
      'aria-label': says, title: says, onclick: () => addToCalendar(item, due),
    }, picture(done ? 'calendarDone' : 'calendarAdd'));
  }

  // One item with a date. The same pieces serve for both sizes: styles.css
  // makes a card of its own from a "due-row", and a slim row from a "due-slim".
  function row({ item, due }, slim) {
    const onCalendar = calendarDateOf(item);
    const stale = calendarOutOfDate(onCalendar, due.dueDate && reminderDate(due.dueDate, new Date()));
    return el('li', { class: `${slim ? 'due-slim' : 'due-row'} status-${due.status}` },
      el('a', { href: `#service/done/${item.id}`, class: 'due-main' },
        jobTile(item.id, item.name),
        el('div', { class: 'due-text' },
          el('div', { class: 'due-top' },
            el('strong', {}, item.name),
            !slim && el('span', { class: 'pill' }, STATUS_LABEL[due.status])),
          el('div', { class: 'due-left small' }, fmtDue(due)),
          progressBar(item, due),
          stale
            ? el('div', { class: 'small stale' },
                `Calendar says ${fmtDate(onCalendar)}, which is out of date. Tap the calendar for a fresh one.`)
            : onCalendar && el('div', { class: 'small muted' }, `On calendar for ${fmtDate(onCalendar)}`))),
      due.dueDate && calendarButton(item, due, onCalendar, stale));
  }

  // A problem: what is wrong, how urgent, since when, and a button for the day
  // it is fixed.
  function problemRow(p) {
    const fixed = el('button', {
      type: 'button', class: 'outline', 'aria-label': `Fixed: ${p.title}`,
      'data-to': `#service/fix/${p.id}`, onclick: () => go(`#service/fix/${p.id}`),
    }, 'Fixed');
    return el('li', {}, swipeable({
      icon: 'tick', words: 'Fixed', kind: 'good', act: () => fixed.click(), front: `fix-row urgency-${p.urgency}`,
    },
      el('a', { href: `#problem/${p.id}`, class: 'due-main' },
        jobTile(null, p.title),
        el('div', { class: 'due-text' },
          el('strong', {}, p.title),
          el('div', { class: 'small muted' },
            el('span', { class: 'fix-urgency' }, URGENCY_LABEL[p.urgency]), ` · noticed ${fmtDate(p.date)}`),
          p.notes && el('div', { class: 'small muted fix-notes' }, p.notes))),
      fixed));
  }

  // With nothing to fix, the list is one quiet line, so the maintenance below
  // stays near the top. With something, it gets a heading and a card.
  const toFix = problems.length === 0
    ? [el('p', { class: 'small muted lead' }, 'No problems noted. ', el('button', { type: 'button', class: 'text-link', onclick: openProblemSheet }, 'Add one'))]
    : [
        el('div', { class: 'list-head' },
          el('h2', { class: 'list-title' }, 'To fix'),
          el('button', { type: 'button', class: 'text-link small', onclick: openProblemSheet }, 'Add a problem')),
        el('div', { class: 'card' }, el('ul', { class: 'history tiled' }, problems.map(problemRow))),
        el('h2', { class: 'list-title' }, 'Maintenance'),
      ];

  const known = rows.filter((r) => r.due.status !== 'unknown');
  const fine = known.filter((r) => r.due.status === 'fine');
  const overdue = known.filter((r) => r.due.status === 'overdue');
  const soon = known.filter((r) => r.due.status === 'soon');
  const unknown = rows.filter((r) => r.due.status === 'unknown');
  // With nothing else to show (a brand new logbook), the group starts open.
  const unknownGroup = el('details', { class: 'unknown-group', open: unknownOpen || known.length === 0 },
    el('summary', {},
      `${unknown.length} with no record`,
      el('div', { class: 'small muted' }, 'Assume due until you log them')),
    el('div', { class: 'card' }, el('ul', { class: 'history tiled' }, unknown.map(unknownRow))));
  // Only remember taps. When the group starts open by itself, that is not a choice.
  if (known.length > 0) unknownGroup.addEventListener('toggle', () => { unknownOpen = unknownGroup.open; });

  // Where the odometer is thought to be, since every mileage figure below depends on it.
  // Straight after a reading the estimate is that reading, so it is only said once.
  const justRead = estimate && fmtMiles(estimate.odometer) === fmtMiles(estimate.last.odometer);
  // Some pieces only appear when there is something to put in them. The
  // filter drops the rest, or the page would print the word "false" for each.
  root.append(...[
    ...toFix,
    estimate
      ? el('p', { class: 'small muted lead' },
          justRead
            ? `Odometer: ${fmtMiles(estimate.last.odometer)} mi, read ${fmtDate(estimate.last.date)}. `
            : `Odometer is about ${fmtMiles(estimate.odometer)} mi ` +
              `(last reading ${fmtMiles(estimate.last.odometer)} on ${fmtDate(estimate.last.date)}). `,
          el('button', { type: 'button', class: 'text-link', onclick: openOdometerSheet }, 'Update'))
      : el('div', { class: 'card' },
          emptyState('car', 'Where is the odometer?', 'Jobs that go by mileage can only be worked out from a reading.',
            el('button', { type: 'button', onclick: openOdometerSheet }, 'Enter the odometer'))),
    rows.length === 0 && el('div', { class: 'card' },
      emptyState('list', 'Nothing on the schedule', 'Switch on the jobs you want to keep track of, or add your own.',
        el('a', { href: '#schedule', class: 'button-link outline' }, 'Open the schedule'))),
    overdue.length > 0 && el('ul', { class: 'due-list' }, overdue.map((r) => row(r, false))),
    unknown.length > 0 && unknownGroup,
    soon.length > 0 && el('ul', { class: 'due-list' }, soon.map((r) => row(r, false))),
    fine.length > 0 && el('h2', { class: 'list-title' }, 'Fine for now'),
    fine.length > 0 && el('div', { class: 'card' },
      el('ul', { class: 'history tiled' }, fine.map((r) => row(r, true)))),
    rows.length > 0 && el('p', { class: 'small muted lead' },
      'Tap an item when it has been done. The calendar at the end of a row adds a reminder for it.'),
  ].filter(Boolean));
}
