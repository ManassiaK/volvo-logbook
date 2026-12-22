// Service form. One form, four uses:
//   #service/done/<itemId>      "Done today" for a schedule item
//   #service/fix/<problemId>    "Fixed" for a problem on the to-fix list
//   #service/new                a one-off repair or other cost
//   #service/<serviceId>        edit or delete an existing record
//
// For "Done today" and "Fixed" everything is prefilled, so it is normally one
// tap on Save. A repair saved from "Fixed" keeps the problem's id (problemId),
// and that is what takes the problem off the list (see repairFor in calc.js).

import { el, numberInput, textInput, dateInput, selectInput, field, deleteButton, once } from '../ui.js';
import { get, getAll } from '../db.js';
import { estimateOdometer, repairFor } from '../calc.js';
import { loadReadings, saveService, deleteService } from '../maintenance.js';
import { fmtDate, parseNumber, toDateField, fromDateField } from '../format.js';
import { addPhoto, getPhoto, linkPhoto, deletePhoto, photoPicker, thumbnail } from '../photos.js';
import { play } from '../sound.js';
import { withUndo } from '../undo.js';
import { go, backToTab } from '../nav.js';
import { jobTile } from '../icons.js';

export const title = 'Service';
export const tab = 'due';

const KINDS = [['repair', 'Repair'], ['maintenance', 'Maintenance'], ['other', 'Other']];
const DONE_BY = [['', 'Not recorded'], ['diy', 'DIY'], ['shop', 'Shop']];

export async function render(root, ctx) {
  const [first, second] = ctx.param.split('/');
  let item = null;     // the schedule item this record belongs to, if any
  let fixing = null;   // the problem this repair puts right, if it came from "Fixed"
  let editing = null;  // the existing record, when editing

  if (first === 'done') {
    item = await get('scheduleItems', second);
    if (!item || item.deletedAt) return notFound(root, '#due');
  } else if (first === 'fix') {
    fixing = await get('problems', second);
    if (!fixing || fixing.deletedAt) return notFound(root, '#due');
    // Without this, going back to the form and saving again would log the
    // same repair twice.
    if (repairFor(fixing, await getAll('services'))) return notFound(root, '#due', 'That problem has already been fixed.');
  } else if (first !== 'new') {
    editing = await get('services', first);
    if (!editing || editing.deletedAt) return notFound(root, '#summary');
    if (editing.scheduleItemId) item = await get('scheduleItems', editing.scheduleItemId);
  }
  // A one-off repair can be opened from the + button on either tab.
  const backTo = editing ? '#summary' : first === 'new' ? backToTab('due', 'summary') : '#due';
  ctx.setTitle(editing ? 'Edit service' : item ? 'Done today' : fixing ? 'Fixed' : 'Log a cost');
  ctx.setBack(backTo);

  // An item with a mileage interval and no time interval can only be worked
  // out from an odometer reading. Without one it would stay "no record" even
  // after being logged, so for these the odometer is not optional.
  const needsOdometer = Boolean(item && !item.deletedAt && item.intervalMiles && !item.intervalMonths);

  // New records start with today's date and the current odometer estimate.
  const estimate = editing ? null : estimateOdometer(await loadReadings(), new Date());

  const titleInput = textInput('title', (editing ?? fixing)?.title ?? '');
  const kind = selectInput('kind', KINDS, editing?.kind ?? 'repair');
  const date = dateInput('date', toDateField(editing ? editing.date : new Date()));
  const odometer = numberInput('odometer', 'numeric',
    editing ? editing.odometer ?? '' : estimate ? Math.round(estimate.odometer) : '');
  const cost = numberInput('cost', 'decimal', editing?.cost != null ? editing.cost.toFixed(2) : '');
  const doneBy = selectInput('doneBy', DONE_BY, editing?.doneBy ?? '');
  const notes = el('textarea', { id: 'notes', rows: '3' }, (editing ?? fixing)?.notes ?? '');
  // Each message sits right under the box it is about, so it is on screen
  // when the cursor lands there. The last one, under the receipt, is for
  // trouble with the photo.
  const problemLine = () => el('div', { class: 'problem small', role: 'alert' });
  const titleProblem = problemLine();
  const dateProblem = problemLine();
  const odometerProblem = problemLine();
  const costProblem = problemLine();
  const problem = problemLine();
  const allProblems = [titleProblem, dateProblem, odometerProblem, costProblem, problem];

  // The prefilled odometer is today's estimate. If the date is moved to an
  // earlier day it no longer applies, so it is cleared (unless typed over).
  const estimateNote = !editing && estimate && el('p', { class: 'small muted' },
    'The odometer is an estimate. Correct it if you know the real figure.');
  if (estimateNote) {
    const prefill = odometer.value;
    let typed = false;
    odometer.addEventListener('input', () => { typed = true; });
    date.addEventListener('change', () => {
      if (typed) return;
      const earlier = date.value && date.value < toDateField(new Date());
      odometer.value = earlier ? '' : prefill;
      estimateNote.textContent = !earlier
        ? 'The odometer is an estimate. Correct it if you know the real figure.'
        : needsOdometer
          ? 'Enter the odometer from that day. This item goes by mileage, so your best guess is better than a blank.'
          : 'Enter the odometer from that day if you know it.';
    });
  }

  // ----- receipt photo -----
  // Nothing is saved or deleted until the form itself is saved, so Cancel
  // really does cancel. `receipt` is what the form currently shows:
  //   { photo }  the one already stored    { blob }  a new one just picked    null  none
  const stored = editing ? await getPhoto(editing.photoId) : null;
  let receipt = stored ? { photo: stored } : null;
  const receiptArea = el('div', { class: 'field' });
  const picker = photoPicker(
    (blob) => { receipt = { blob }; drawReceipt(); },
    (message) => { problem.textContent = message; });

  function drawReceipt() {
    receiptArea.replaceChildren(
      el('div', { class: 'label' }, 'Receipt photo (optional)'),
      receipt
        ? el('div', { class: 'photo-row' },
            thumbnail(receipt.photo ?? { blob: receipt.blob }, 'Receipt'),
            el('button', { type: 'button', class: 'plain', onclick: () => { receipt = null; drawReceipt(); } }, 'Remove'))
        : el('button', { type: 'button', class: 'outline', onclick: () => picker.click() }, 'Add receipt photo'),
      picker);
  }
  drawReceipt();

  async function onSubmit(event) {
    event.preventDefault();
    for (const line of allProblems) line.textContent = ''; // from an earlier try
    const when = fromDateField(date.value, editing?.date);
    const name = item ? item.name : titleInput.value.trim();
    const odo = parseNumber(odometer.value);
    const paid = parseNumber(cost.value);

    const bad =
      !name ? [titleInput, titleProblem, 'Say what was done.'] :
      !when ? [date, dateProblem, 'Enter the date.'] :
      odometer.value.trim() && !(odo > 0) ? [odometer, odometerProblem, 'That odometer reading does not look right.'] :
      needsOdometer && !(odo > 0)
        ? [odometer, odometerProblem, `${name} goes by mileage. Enter the odometer from when it was done; a best guess will do.`] :
      cost.value.trim() && !(paid >= 0) ? [cost, costProblem, 'That cost does not look right.'] : null;
    if (bad) {
      const [box, line, message] = bad;
      line.textContent = message;
      box.focus();
      return;
    }

    const message = editing ? 'Changes saved' : item ? 'Marked as done' : fixing ? 'Marked as fixed' : 'Added to history';
    await withUndo(message, async () => {
      // Work out the photo first: keep the stored one, save a new one, or none.
      // Automatic sync leaves photos out, so this entry's receipt may be on the
      // other device only. It is not on show here, so it cannot have been
      // removed here either, and the entry stays linked to it.
      const elsewhere = stored ? null : editing?.photoId ?? null;
      let photoId = receipt?.photo ? receipt.photo.id : elsewhere;
      const fresh = receipt?.blob ? await addPhoto(receipt.blob) : null;
      if (fresh) photoId = fresh.id;

      const saved = await saveService({
        ...editing,
        ...(fixing && { problemId: fixing.id }),
        photoId,
        date: when,
        odometer: Number.isFinite(odo) ? odo : null,
        scheduleItemId: item ? item.id : null,
        title: name,
        kind: item ? 'maintenance' : kind.value,
        cost: Number.isFinite(paid) ? paid : null,
        doneBy: doneBy.value || null,
        notes: notes.value.trim(),
      }, editing);
      if (fresh) await linkPhoto(fresh.id, { store: 'services', id: saved.id });
      if (stored && stored.id !== photoId) await deletePhoto(stored.id); // removed or replaced
    });
    play((item || fixing) && !editing ? 'done' : 'save'); // ticking something off gets the fuller sound
    go(backTo);
  }

  root.append(
    el('form', { class: 'card', onsubmit: once(onSubmit), novalidate: true },
      fixing && el('p', { class: 'small muted' },
        `Noticed ${fmtDate(fixing.date)}. Saving this takes it off your to-fix list.`),
      item
        ? el('h2', { class: 'titled' }, jobTile(item.id, item.name), item.name)
        : [field(fixing ? 'What was fixed' : 'What was done', titleInput), titleProblem, field('Type', kind)],
      field('Date', date),
      dateProblem,
      field('Odometer', odometer, 'mi'),
      odometerProblem,
      estimateNote,
      field('Cost (optional)', cost, '$'),
      costProblem,
      field('Who did it (optional)', doneBy),
      field('Notes (optional)', notes),
      receiptArea,
      problem,
      el('button', { type: 'submit', class: 'wide' }, editing ? 'Save changes' : 'Save'),
      el('div', { class: 'button-row' },
        el('a', { href: backTo, class: 'button-link' }, 'Cancel'),
        editing && deleteButton(async () => {
          await deleteEntry(editing);
          go(backTo);
        }))
    )
  );
}

/** Deletes a service or repair and its photo, with Undo. Summary uses it too, for a row swiped away. */
export async function deleteEntry(service) {
  await withUndo('Entry deleted', async () => {
    await deleteService(service);
    await deletePhoto(service.photoId);
  });
  play('delete');
}

function notFound(root, backTo, message = 'That record is no longer here.') {
  root.append(
    el('div', { class: 'card' },
      el('p', {}, message),
      el('a', { href: backTo }, 'Back'))
  );
}
