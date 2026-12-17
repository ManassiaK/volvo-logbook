// odometer.js: the small form that takes an odometer reading without a
// fill-up. It is a card in Settings, and a panel that slides up from Due and
// from the + button.

import { el, numberInput, field, once } from './ui.js';
import { save } from './db.js';
import { estimateOdometer, odometerDoubt } from './calc.js';
import { loadReadings } from './maintenance.js';
import { fmtDate, fmtMiles, parseNumber } from './format.js';
import { play } from './sound.js';
import { withUndo } from './undo.js';
import { openSheet } from './sheet.js';
import { refreshScreen } from './refresh.js';

const WHY = 'Even one update a month keeps the due dates sensible.';

/**
 * The form.
 *   heading   what goes above it, if anything
 *   onSaved   called after a reading is saved
 *   onCancel  gives it a Cancel button that calls this
 *   and anything else goes on the <form> itself, such as a class
 *
 * It appears at once and looks up the last reading a moment later. A phone
 * only brings up its keyboard straight after a tap, so there is no time to
 * wait for the database first.
 */
export function odometerForm({ heading, onSaved, onCancel, ...attrs }) {
  let estimate = null;
  const odometer = numberInput('odo-update', 'numeric', '', { big: true });
  const about = el('p', { class: 'small muted' }, WHY);
  const problem = el('div', { class: 'small problem', role: 'alert' });
  // The same gentle warning the Fill-up form gives for a reading that went
  // down or jumped a long way. (The same reading again is fine here: a car
  // that has not moved is worth knowing about.)
  const hint = el('div', { class: 'small hint', role: 'status' });

  function check() {
    const value = parseNumber(odometer.value);
    const doubt = odometerDoubt(value, estimate && estimate.last);
    const last = estimate && `the last reading (${fmtMiles(estimate.last.odometer)})`;
    hint.textContent =
      doubt === 'lower' ? `That is lower than ${last}. Save anyway if it is right.` :
      doubt === 'far' ? `That is ${fmtMiles(value - estimate.last.odometer)} mi more than ${last}. Save anyway if it is right.` :
      '';
    problem.textContent = '';
  }
  odometer.addEventListener('input', check);

  async function saveReading() {
    const value = parseNumber(odometer.value);
    if (!(value > 0)) {
      problem.textContent = 'Enter the odometer reading.';
      odometer.focus();
      return;
    }
    // A reading has no screen of its own to delete it from, so Undo is the way back.
    await withUndo(`Saved ${fmtMiles(value)} mi`,
      () => save('odometerReadings', { date: new Date().toISOString(), odometer: value }));
    play('save');
    await onSaved();
  }

  async function lookUp() {
    estimate = estimateOdometer(await loadReadings(), new Date());
    if (!estimate) return;
    // Straight after a reading the estimate is that reading, so it is only said once.
    const differs = fmtMiles(estimate.odometer) !== fmtMiles(estimate.last.odometer);
    about.textContent = [
      `Last reading ${fmtMiles(estimate.last.odometer)} on ${fmtDate(estimate.last.date)}.`,
      differs && `Estimated now: about ${fmtMiles(estimate.odometer)}.`,
      WHY,
    ].filter(Boolean).join(' ');
    if (odometer.value !== '') return check(); // already being typed in
    // Start from the last reading, so only the last few digits need changing.
    // Filling in "defaultValue" means it does not count as typed by you.
    odometer.defaultValue = String(estimate.last.odometer);
    if (document.activeElement === odometer) {
      odometer.setSelectionRange(odometer.value.length, odometer.value.length);
    }
  }
  lookUp().catch((err) => console.error(err)); // without it the form still works, from a blank box

  return el('form', { ...attrs, onsubmit: once(saveReading), novalidate: true },
    heading,
    about,
    field('Odometer', odometer, 'mi'),
    hint,
    problem,
    el('button', { type: 'submit', class: 'wide' }, 'Save reading'),
    onCancel && el('div', { class: 'button-row' },
      el('button', { type: 'button', class: 'plain', onclick: onCancel }, 'Cancel')));
}

/** The same form in a panel over the screen you are on. */
export function openOdometerSheet() {
  openSheet('Update odometer', (close) => odometerForm({
    onCancel: close,
    onSaved: () => { close(); return refreshScreen(); },
  }));
}
