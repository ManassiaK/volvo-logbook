// Maintenance schedule editor, reached from Settings.
//   #schedule         the list of items
//   #schedule/new     add a custom item
//   #schedule/<id>    edit one item: interval, on or off, note, when last done

import { el, numberInput, textInput, dateInput, field, checkRow, deleteButton, once } from '../ui.js';
import { get, getAll, save, remove } from '../db.js';
import { historyGap } from '../calc.js';
import { parseNumber, toDateField, fromDateField, fmtInterval } from '../format.js';
import { play } from '../sound.js';
import { withUndo } from '../undo.js';
import { go } from '../nav.js';
import { jobTile } from '../icons.js';
import { emptyState } from '../drawings.js';

export const title = 'Maintenance schedule';
export const bigTitle = true; // large, and shrinks as you scroll (title.js)
export const tab = 'settings';

export async function render(root, ctx) {
  if (!ctx.param) return renderList(root);

  const item = ctx.param === 'new' ? null : await get('scheduleItems', ctx.param);
  if (ctx.param !== 'new' && (!item || item.deletedAt)) {
    root.append(el('div', { class: 'card' },
      el('p', {}, 'That item is no longer here.'), el('a', { href: '#schedule', class: 'button-link' }, 'Back')));
    return;
  }
  ctx.setTitle(item ? 'Edit item' : 'Add item');
  ctx.setBack('#schedule');
  renderForm(root, item);
}

async function renderList(root) {
  const items = (await getAll('scheduleItems')).sort((a, b) => a.sortOrder - b.sortOrder);
  if (items.length === 0) {
    root.append(el('div', { class: 'card' },
      emptyState('list', 'No jobs on the schedule', 'Add the ones you want to keep track of, such as oil changes.',
        el('a', { href: '#schedule/new', class: 'button-link filled' }, 'Add an item'))));
    return;
  }
  root.append(
    el('p', { class: 'small muted lead' },
      'Starting values, not gospel. Check them against the owner\'s manual or a Volvo specialist.'),
    el('div', { class: 'card' },
      el('ul', { class: 'history tiled' }, items.map((item) =>
        el('li', { class: item.enabled ? null : 'switched-off' },
          el('a', { href: `#schedule/${item.id}`, class: 'nav-row' },
            jobTile(item.id, item.name),
            el('div', {}, item.name, el('div', { class: 'small muted' }, fmtInterval(item))),
            !item.enabled && el('span', { class: 'tag small' }, 'off')))))),
    el('a', { href: '#schedule/new', class: 'button-link outline wide' }, 'Add an item'),
    el('div', { class: 'button-row' }, el('a', { href: '#settings', class: 'button-link' }, 'Back to Settings'))
  );
}

function renderForm(root, item) {
  const name = textInput('name', item?.name ?? '');
  const miles = numberInput('miles', 'numeric', item?.intervalMiles ?? '');
  const months = numberInput('months', 'numeric', item?.intervalMonths ?? '');
  const enabled = el('input', { type: 'checkbox', checked: item ? item.enabled : true });
  // Two lines tall, so a longer note can be read without scrolling sideways.
  const note = el('textarea', { id: 'note', rows: '2' }, item?.note ?? '');
  const known = el('input', { type: 'checkbox', checked: item ? !item.historyUnknown : false });
  const doneDate = dateInput('doneDate', toDateField(item?.lastDoneDate));
  const doneOdo = numberInput('doneOdo', 'numeric', item?.lastDoneOdometer ?? '');
  // Each red "problem" line sits right under the box it is about, where the
  // keyboard does not hide it.
  const problemLine = () => el('div', { class: 'problem small', role: 'alert' });
  const nameProblem = problemLine();
  const milesProblem = problemLine();
  const monthsProblem = problemLine();
  const dateProblem = problemLine();
  const odoProblem = problemLine();
  const details = el('div', { hidden: !known.checked },
    field('Date it was last done', doneDate),
    dateProblem,
    field('Odometer then', doneOdo, 'mi'),
    odoProblem);
  // As in setup, the date starts blank: one filled in for you would be a guess.
  known.addEventListener('change', () => { details.hidden = !known.checked; });

  async function onSubmit(event) {
    event.preventDefault();
    // from an earlier try
    for (const line of [nameProblem, milesProblem, monthsProblem, dateProblem, odoProblem]) line.textContent = '';
    const everyMiles = parseNumber(miles.value);
    const everyMonths = parseNumber(months.value);
    const bad =
      !name.value.trim() ? [name, nameProblem, 'Give the item a name.'] :
      miles.value.trim() && !(everyMiles > 0) ? [miles, milesProblem, 'That mileage does not look right.'] :
      months.value.trim() && !(everyMonths > 0) ? [months, monthsProblem, 'That number of months does not look right.'] :
      !(everyMiles > 0) && !(everyMonths > 0) ? [miles, milesProblem, 'Set miles, months, or both.'] : null;
    if (bad) {
      const [box, line, message] = bad;
      line.textContent = message;
      box.focus();
      return;
    }

    const when = fromDateField(doneDate.value, item?.lastDoneDate);
    const odo = parseNumber(doneOdo.value);
    const gap = known.checked &&
      historyGap({ intervalMiles: everyMiles, intervalMonths: everyMonths }, { date: when, odometer: odo });
    if (gap) {
      (gap === 'odometer' ? odoProblem : dateProblem).textContent =
        gap === 'odometer' ? 'This item goes by mileage. Enter the odometer from when it was done, or untick the box.' :
        gap === 'date' ? 'This item goes by time. Enter the date it was done, or untick the box.' :
        'Enter the date it was done or the odometer then, or untick the box.';
      (gap === 'odometer' ? doneOdo : doneDate).focus();
      return;
    }
    const hasHistory = known.checked && (when || odo > 0);
    await withUndo(item ? 'Changes saved' : 'Item added', () => save('scheduleItems', {
      // A new item goes to the end of the list.
      ...(item || { sortOrder: Date.now() }),
      name: name.value.trim(),
      intervalMiles: everyMiles > 0 ? everyMiles : null,
      intervalMonths: everyMonths > 0 ? everyMonths : null,
      enabled: enabled.checked,
      note: note.value.replace(/\s+/g, ' ').trim(), // one line, however it was typed
      historyUnknown: !hasHistory,
      lastDoneDate: hasHistory ? when : null,
      lastDoneOdometer: hasHistory && odo > 0 ? odo : null,
    }));
    play('save');
    go('#schedule');
  }

  root.append(
    el('form', { class: 'card', onsubmit: once(onSubmit), novalidate: true },
      field('Name', name),
      nameProblem,
      field('Every', miles, 'mi'),
      milesProblem,
      field('Or every', months, 'months'),
      monthsProblem,
      el('p', { class: 'small muted' }, 'Leave one blank if it does not apply. Whichever comes first counts.'),
      field('Note (optional)', note),
      checkRow(enabled, 'Show on the Due screen'),
      checkRow(known, 'I know when this was last done'),
      details,
      el('button', { type: 'submit', class: 'wide' }, 'Save'),
      el('div', { class: 'button-row' },
        el('a', { href: '#schedule', class: 'button-link' }, 'Cancel'),
        item && deleteButton(async () => {
          await withUndo('Item deleted', () => remove('scheduleItems', item.id));
          play('delete');
          go('#schedule');
        }))
    )
  );
}
