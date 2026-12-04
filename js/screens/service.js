// Service form. One form, three uses:
//   #service/done/<itemId>   "Done today" for a schedule item
//   #service/new             a one-off repair or other cost
//   #service/<serviceId>     edit or delete an existing record
//
// For "Done today" everything is prefilled, so it is normally one tap on Save.

import { el, numberInput, textInput, dateInput, selectInput, field, confirmButton } from '../ui.js';
import { get } from '../db.js';
import { estimateOdometer } from '../calc.js';
import { loadReadings, saveService, deleteService } from '../maintenance.js';
import { parseNumber, toDateField, fromDateField } from '../format.js';

export const title = 'Service';
export const tab = 'due';

const KINDS = [['repair', 'Repair'], ['maintenance', 'Maintenance'], ['other', 'Other']];
const DONE_BY = [['', 'Not recorded'], ['diy', 'DIY'], ['shop', 'Shop']];

export async function render(root, ctx) {
  const [first, second] = ctx.param.split('/');
  let item = null;     // the schedule item this record belongs to, if any
  let editing = null;  // the existing record, when editing

  if (first === 'done') {
    item = await get('scheduleItems', second);
    if (!item || item.deletedAt) return notFound(root, '#due');
  } else if (first !== 'new') {
    editing = await get('services', first);
    if (!editing || editing.deletedAt) return notFound(root, '#summary');
    if (editing.scheduleItemId) item = await get('scheduleItems', editing.scheduleItemId);
  }
  const backTo = editing ? '#summary' : '#due';
  ctx.setTitle(editing ? 'Edit service' : item ? 'Done today' : 'Log a cost');

  // New records start with today's date and the current odometer estimate.
  const estimate = editing ? null : estimateOdometer(await loadReadings(), new Date());

  const titleInput = textInput('title', editing?.title ?? '');
  const kind = selectInput('kind', KINDS, editing?.kind ?? 'repair');
  const date = dateInput('date', toDateField(editing ? editing.date : new Date()));
  const odometer = numberInput('odometer', 'numeric',
    editing ? editing.odometer ?? '' : estimate ? Math.round(estimate.odometer) : '');
  const cost = numberInput('cost', 'decimal', editing?.cost != null ? editing.cost.toFixed(2) : '');
  const doneBy = selectInput('doneBy', DONE_BY, editing?.doneBy ?? '');
  const notes = el('textarea', { id: 'notes', rows: '3' }, editing?.notes ?? '');
  const problem = el('div', { class: 'problem small', role: 'alert' });

  async function onSubmit(event) {
    event.preventDefault();
    const when = fromDateField(date.value);
    const name = item ? item.name : titleInput.value.trim();
    const odo = parseNumber(odometer.value);
    const paid = parseNumber(cost.value);

    const bad =
      !name ? [titleInput, 'Say what was done.'] :
      !when ? [date, 'Enter the date.'] :
      odometer.value.trim() && !(odo > 0) ? [odometer, 'That odometer reading does not look right.'] :
      cost.value.trim() && !(paid >= 0) ? [cost, 'That cost does not look right.'] : null;
    if (bad) {
      problem.textContent = bad[1];
      bad[0].focus();
      return;
    }

    await saveService({
      ...(editing || { photoId: null }),
      date: when,
      odometer: Number.isFinite(odo) ? odo : null,
      scheduleItemId: item ? item.id : null,
      title: name,
      kind: item ? 'maintenance' : kind.value,
      cost: Number.isFinite(paid) ? paid : null,
      doneBy: doneBy.value || null,
      notes: notes.value.trim(),
    }, editing);
    location.hash = backTo;
  }

  root.append(
    el('form', { class: 'card', onsubmit: onSubmit, novalidate: true },
      item
        ? el('h2', {}, item.name)
        : [field('What was done', titleInput), field('Type', kind)],
      field('Date', date),
      field('Odometer', odometer, 'mi'),
      !editing && estimate && el('p', { class: 'small muted' },
        'The odometer is an estimate. Correct it if you know the real figure.'),
      field('Cost (optional)', cost, '$'),
      field('Who did it (optional)', doneBy),
      field('Notes (optional)', notes),
      problem,
      el('button', { type: 'submit', class: 'wide' }, editing ? 'Save changes' : 'Save'),
      el('div', { class: 'button-row' },
        el('a', { href: backTo, class: 'button-link' }, 'Cancel'),
        editing && confirmButton('Delete', async () => {
          await deleteService(editing);
          location.hash = backTo;
        }))
    )
  );
}

function notFound(root, backTo) {
  root.append(
    el('div', { class: 'card' },
      el('p', {}, 'That record is no longer here.'),
      el('a', { href: backTo }, 'Back'))
  );
}
