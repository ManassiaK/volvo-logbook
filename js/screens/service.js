// Service form. One form, four uses:
//   #service/done/<itemId>      "Done today" for a schedule item
//   #service/fix/<problemId>    "Fixed" for a problem on the to-fix list
//   #service/new                a repair, a scheduled job or any other cost
//   #service/<serviceId>        edit or delete an existing record
//
// For "Done today" and "Fixed" everything is prefilled, so it is normally one
// tap on Save. A repair saved from "Fixed" keeps the problem's id (problemId),
// and that is what takes the problem off the list (see repairFor in calc.js).
//
// A new record of the type Maintenance asks which job on the schedule it was.
// Picking one ties the two together, just as "Done today" would.

import { el, numberInput, textInput, dateInput, selectInput, field, deleteButton, once } from '../ui.js';
import { get, getAll } from '../db.js';
import { estimateOdometer, readingBefore, repairFor } from '../calc.js';
import { loadReadings, saveService, deleteService } from '../maintenance.js';
import { fmtDate, odometerWarning, parseNumber, toDateField, fromDateField } from '../format.js';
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
  ctx.setTitle(editing ? 'Edit service' : item ? 'Done today' : fixing ? 'Fixed' : 'Log a service');
  ctx.setBack(backTo);

  // New records start with today's date and the current odometer estimate.
  const readings = (await loadReadings()).filter((r) => r.id !== editing?.id);
  const estimate = editing ? null : estimateOdometer(readings, new Date());

  const titleInput = textInput('title', (editing ?? fixing)?.title ?? '');
  const kind = selectInput('kind', KINDS, editing?.kind ?? 'repair');
  // The jobs on the schedule, to pick from when the type is Maintenance.
  const jobs = item || fixing ? []
    : (await getAll('scheduleItems')).filter((j) => j.enabled).sort((a, b) => a.sortOrder - b.sortOrder);
  const job = selectInput('job', [['', 'Something else'], ...jobs.map((j) => [j.id, j.name])], '');
  // The schedule item this will be saved under: the one it was opened for, or
  // the one picked in the form. Null for a one-off.
  const itemFor = () => {
    if (item) return item;
    const picked = kind.value === 'maintenance' ? jobs.find((j) => j.id === job.value) : null;
    return picked ?? null;
  };
  // An item with a mileage interval and no time interval can only be worked
  // out from an odometer reading. Without one it would stay "no record" even
  // after being logged, so for these the odometer is not optional.
  const needsOdometer = () => {
    const chosen = itemFor();
    return Boolean(chosen && !chosen.deletedAt && chosen.intervalMiles && !chosen.intervalMonths);
  };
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

  // Picking a job from the schedule names the record, so there is nothing to type.
  const titleBox = el('div', {}, field(fixing ? 'What was fixed' : 'What was done', titleInput), titleProblem);
  const jobBox = el('div', {}, field('Which job on your schedule', job));
  function showBoxes() {
    jobBox.hidden = jobs.length === 0 || kind.value !== 'maintenance';
    titleBox.hidden = itemFor() != null;
  }
  for (const box of [kind, job]) box.addEventListener('change', showBoxes);
  showBoxes();

  // The prefilled odometer is today's estimate. If the date is moved to an
  // earlier day it no longer applies, so it is cleared (unless typed over).
  // Saved untouched it is marked as an estimate, and never used as a reading
  // (see isReading in calc.js).
  let typed = false;
  const isEstimate = () => !typed && odometer.value !== '' && Boolean(editing ? editing.odometerEstimated : estimate);
  const GUESSED = 'The odometer is an estimate. Correct it if you know the real figure.';
  const estimateNote = (estimate || editing?.odometerEstimated) && el('p', { class: 'small muted' }, GUESSED);
  // A figure typed in is checked against the reading before that day.
  const hint = el('div', { class: 'hint small', role: 'status' });
  const check = () => {
    const when = fromDateField(date.value, editing?.date);
    hint.textContent = typed && when
      ? odometerWarning(parseNumber(odometer.value), readingBefore(readings, when), { which: 'the reading before it' }) : '';
  };
  odometer.addEventListener('input', () => {
    typed = true;
    if (estimateNote) estimateNote.hidden = true;
    check();
  });
  date.addEventListener('change', check);
  if (!editing && estimate) {
    const prefill = odometer.value;
    date.addEventListener('change', () => {
      if (typed) return;
      const earlier = date.value && date.value < toDateField(new Date());
      odometer.value = earlier ? '' : prefill;
      estimateNote.textContent = !earlier
        ? GUESSED
        : needsOdometer()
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
    const chosen = itemFor();
    const name = chosen ? chosen.name : titleInput.value.trim();
    const odo = parseNumber(odometer.value);
    const paid = parseNumber(cost.value);

    const bad =
      !name ? [titleInput, titleProblem, 'Say what was done.'] :
      !when ? [date, dateProblem, 'Enter the date.'] :
      odometer.value.trim() && !(odo > 0) ? [odometer, odometerProblem, 'That odometer reading does not look right.'] :
      needsOdometer() && !(odo > 0)
        ? [odometer, odometerProblem, `${name} goes by mileage. Enter the odometer from when it was done; a best guess will do.`] :
      cost.value.trim() && !(paid >= 0) ? [cost, costProblem, 'That cost does not look right.'] : null;
    if (bad) {
      const [box, line, message] = bad;
      line.textContent = message;
      box.focus();
      return;
    }

    const message = editing ? 'Changes saved' : chosen ? 'Marked as done' : fixing ? 'Marked as fixed' : 'Added to history';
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
        odometerEstimated: isEstimate(),
        scheduleItemId: chosen ? chosen.id : null,
        title: name,
        kind: chosen ? 'maintenance' : kind.value,
        cost: Number.isFinite(paid) ? paid : null,
        doneBy: doneBy.value || null,
        notes: notes.value.trim(),
      }, editing);
      if (fresh) await linkPhoto(fresh.id, { store: 'services', id: saved.id });
      if (stored && stored.id !== photoId) await deletePhoto(stored.id); // removed or replaced
    });
    play((chosen || fixing) && !editing ? 'done' : 'save'); // ticking something off gets the fuller sound
    go(backTo);
  }

  root.append(
    el('form', { class: 'card', onsubmit: once(onSubmit), novalidate: true },
      fixing && el('p', { class: 'small muted' },
        `Noticed ${fmtDate(fixing.date)}. Saving this takes it off your to-fix list.`),
      item
        ? el('h2', { class: 'titled' }, jobTile(item.id, item.name), item.name)
        : [field('Type', kind), jobBox, titleBox],
      field('Date', date),
      dateProblem,
      field('Odometer', odometer, 'mi'),
      hint,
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
  await withUndo('Service deleted', async () => {
    await deleteService(service);
    await deletePhoto(service.photoId);
  });
  play('delete');
}

function notFound(root, backTo, message = 'That record is no longer here.') {
  root.append(
    el('div', { class: 'card' },
      el('p', {}, message),
      el('a', { href: backTo, class: 'button-link' }, 'Back'))
  );
}
