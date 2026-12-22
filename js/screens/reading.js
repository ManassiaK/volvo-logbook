// One odometer update: put it right or delete it. Reached from the history on
// Summary, where they are listed.
//   #reading/<id>
//
// New ones are typed in on a panel or in Settings (js/odometer.js). A mistyped
// one throws off every due date that goes by mileage, so there has to be a way
// back to it after its Undo bar has gone.

import { el, numberInput, dateInput, field, deleteButton, once } from '../ui.js';
import { get, save, remove } from '../db.js';
import { readingBefore } from '../calc.js';
import { loadReadings } from '../maintenance.js';
import { odometerWarning, parseNumber, toDateField, fromDateField } from '../format.js';
import { play } from '../sound.js';
import { withUndo } from '../undo.js';
import { go } from '../nav.js';

export const title = 'Odometer update';
export const tab = 'summary';

export async function render(root, ctx) {
  ctx.setBack('#summary');
  const reading = await get('odometerReadings', ctx.param);
  if (!reading || reading.deletedAt) {
    root.append(el('div', { class: 'card' },
      el('p', {}, 'That odometer update is no longer here.'),
      el('a', { href: '#summary', class: 'button-link' }, 'Back to history')));
    return;
  }
  const others = (await loadReadings()).filter((r) => r.id !== reading.id);

  const odometer = numberInput('odometer', 'numeric', reading.odometer, { big: true });
  const date = dateInput('date', toDateField(reading.date));
  const hint = el('div', { class: 'small hint', role: 'status' });
  const odometerProblem = el('div', { class: 'small problem', role: 'alert' });
  const dateProblem = el('div', { class: 'small problem', role: 'alert' });

  // The same gentle warning as everywhere else, against the reading before it.
  // Shown at once: a figure that looks wrong is likely why you came here.
  function check() {
    const when = fromDateField(date.value, reading.date) ?? reading.date;
    hint.textContent = odometerWarning(parseNumber(odometer.value), readingBefore(others, when),
      { which: 'the reading before it' });
  }
  for (const box of [odometer, date]) box.addEventListener('input', check);
  check();

  async function onSubmit() {
    odometerProblem.textContent = '';
    dateProblem.textContent = '';
    const value = parseNumber(odometer.value);
    const when = fromDateField(date.value, reading.date);
    if (!(value > 0)) {
      odometerProblem.textContent = 'Enter the odometer reading.';
      odometer.focus();
      return;
    }
    if (!when) {
      dateProblem.textContent = 'Enter the date.';
      date.focus();
      return;
    }
    await withUndo('Changes saved', () => save('odometerReadings', { ...reading, odometer: value, date: when }));
    play('save');
    go('#summary');
  }

  root.append(
    el('form', { class: 'card', onsubmit: once(onSubmit), novalidate: true },
      field('Odometer', odometer, 'mi'),
      hint,
      odometerProblem,
      field('Date', date),
      dateProblem,
      el('button', { type: 'submit', class: 'wide' }, 'Save changes'),
      el('div', { class: 'button-row' },
        el('a', { href: '#summary', class: 'button-link' }, 'Cancel'),
        deleteButton(async () => {
          await deleteReading(reading);
          go('#summary');
        }))));
}

/** Deletes an odometer update, with Undo. Summary uses it too, for a row swiped away. */
export async function deleteReading(reading) {
  await withUndo('Odometer update deleted', () => remove('odometerReadings', reading.id));
  play('delete');
}
