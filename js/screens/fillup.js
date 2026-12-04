// Fill-up screen: the app opens here.
//
// It works in two modes:
//   #fillup        a blank form for a new fill-up
//   #fillup/<id>   the same form loaded with an existing fill-up, to edit or delete
//
// The form is three numbers and one tap. Everything else has a default.

import { el } from '../ui.js';
import { get, getAll, save, remove } from '../db.js';
import { pricePerGallon, lastReading, mpgByFillup } from '../calc.js';
import { fmtMiles, fmtMoney, fmtMpg, parseNumber, toDateTimeField } from '../format.js';

export const title = 'Fill-up';

// The one-line result from the last save, shown once above the next blank form.
let flash = null;

export async function render(root, ctx) {
  const editing = ctx.param ? await get('fillups', ctx.param) : null;
  if (ctx.param && (!editing || editing.deletedAt)) {
    root.append(
      el('div', { class: 'card' },
        el('p', {}, 'That fill-up is no longer here.'),
        el('a', { href: '#summary' }, 'Back to history'))
    );
    return;
  }
  if (editing) ctx.setTitle('Edit fill-up');

  // The newest odometer value we know of, from any kind of record.
  const [fillups, readings, services] = await Promise.all([
    getAll('fillups'), getAll('odometerReadings'), getAll('services'),
  ]);
  const last = lastReading([...fillups, ...readings, ...services]);

  // ----- the fields -----
  const odometer = numberInput('odometer', 'numeric',
    editing ? String(editing.odometer) : last ? String(last.odometer) : '');
  const gallons = numberInput('gallons', 'decimal', editing ? String(editing.gallons) : '');
  const total = numberInput('total', 'decimal', editing ? editing.totalCost.toFixed(2) : '');
  const when = el('input', {
    type: 'datetime-local', id: 'when',
    value: toDateTimeField(editing ? editing.date : new Date()),
  });
  const partial = el('input', { type: 'checkbox', id: 'partial', checked: editing?.isPartial });
  const missed = el('input', { type: 'checkbox', id: 'missed', checked: editing?.missedPrevious });

  const priceLine = el('div', { class: 'price-line' });
  const hint = el('div', { class: 'hint small', role: 'status' });
  const problem = el('div', { class: 'problem small', role: 'alert' });

  // Recalculate the price and the "lower than last time" hint on every keystroke.
  function refresh() {
    const price = pricePerGallon(parseNumber(total.value), parseNumber(gallons.value));
    // Three decimals here, so it can be checked against the pump's price.
    priceLine.textContent = price == null ? 'Price per gallon: —' : `Price per gallon: $${price.toFixed(3)}`;

    const odo = parseNumber(odometer.value);
    hint.textContent =
      !editing && last && Number.isFinite(odo) && odo < last.odometer
        ? `That is lower than the last reading (${fmtMiles(last.odometer)}). Save anyway if it is right.`
        : '';
    problem.textContent = '';
  }
  for (const input of [odometer, gallons, total]) input.addEventListener('input', refresh);
  refresh();

  async function onSubmit(event) {
    event.preventDefault();
    const values = {
      odometer: parseNumber(odometer.value),
      gallons: parseNumber(gallons.value),
      totalCost: parseNumber(total.value),
    };
    const date = new Date(when.value);

    // Say what is wrong and put the cursor there, rather than saving bad data.
    const bad =
      !(values.odometer > 0) ? [odometer, 'Enter the odometer reading.'] :
      !(values.gallons > 0) ? [gallons, 'Enter the gallons.'] :
      !(values.totalCost >= 0) ? [total, 'Enter the total paid.'] :
      Number.isNaN(date.getTime()) ? [when, 'Enter the date.'] : null;
    if (bad) {
      problem.textContent = bad[1];
      bad[0].focus();
      return;
    }

    const saved = await save('fillups', {
      ...(editing || { photoId: null }),
      ...values,
      date: date.toISOString(),
      isPartial: partial.checked,
      missedPrevious: missed.checked,
    });

    if (editing) {
      location.hash = '#summary';
      return;
    }

    // New entry: show the one-line result and come back to an empty form.
    const mpg = mpgByFillup(await getAll('fillups')).get(saved.id);
    const price = `${fmtMoney(pricePerGallon(saved.totalCost, saved.gallons))}/gal`;
    flash = {
      id: saved.id,
      text: mpg != null ? `${fmtMpg(mpg)} MPG, ${price}` : `Saved. ${price}`,
      note: mpg != null ? '' : whyNoMpg(saved, fillups.length),
    };
    root.replaceChildren();
    await render(root, ctx);
  }

  // ----- put the page together -----
  if (flash && !editing) {
    root.append(
      el('div', { class: 'card flash', role: 'status' },
        el('div', { class: 'flash-main' },
          el('strong', {}, flash.text),
          el('a', { href: `#fillup/${flash.id}`, class: 'small' }, 'Edit')),
        flash.note && el('div', { class: 'small muted' }, flash.note))
    );
    flash = null;
  }

  root.append(
    el('form', { class: 'card', onsubmit: onSubmit, novalidate: true },
      field('Odometer', 'odometer', odometer, 'mi'),
      field('Gallons', 'gallons', gallons, 'gal'),
      field('Total paid', 'total', total, '$'),
      priceLine,
      hint,
      el('div', { class: 'minor-field' },
        el('label', { for: 'when' }, 'When'), when),
      el('label', { class: 'check' }, partial, 'Didn\'t fill to full'),
      el('label', { class: 'check' }, missed, 'Missed a fill-up before this one'),
      problem,
      el('button', { type: 'submit', class: 'wide' }, editing ? 'Save changes' : 'Save'),
      editing && el('div', { class: 'button-row' },
        el('a', { href: '#summary', class: 'button-link' }, 'Cancel'),
        deleteButton(editing.id))
    )
  );

  // Start typing straight away: cursor at the end of the odometer, so only
  // the last few digits need changing.
  if (!editing) {
    requestAnimationFrame(() => {
      odometer.focus();
      odometer.setSelectionRange(odometer.value.length, odometer.value.length);
    });
  }
}

/** A short, honest reason for the missing MPG on a just-saved fill-up. */
function whyNoMpg(saved, countBefore) {
  if (saved.isPartial) return 'MPG will be worked out at your next full tank.';
  if (saved.missedPrevious) return 'No MPG for this tank, because a fill-up was missed.';
  if (countBefore === 0) return 'MPG starts with your next full tank.';
  return 'No MPG for this tank yet.';
}

// A text box that brings up the phone's number keypad. (type="text" with an
// inputmode behaves better than type="number", which fights commas and has
// tiny up/down arrows.)
function numberInput(id, inputmode, value) {
  return el('input', {
    type: 'text', id, inputmode, value,
    autocomplete: 'off', enterkeyhint: 'next', class: 'big-input',
  });
}

function field(labelText, id, input, unit) {
  return el('div', { class: 'field' },
    el('label', { for: id }, labelText),
    el('div', { class: 'field-row' }, input, el('span', { class: 'unit muted' }, unit)));
}

// Deleting takes two taps on the same button, so a slip of the thumb is harmless.
function deleteButton(id) {
  let armed = false;
  const button = el('button', {
    type: 'button', class: 'danger',
    onclick: async () => {
      if (!armed) {
        armed = true;
        button.textContent = 'Tap again to delete';
        return;
      }
      await remove('fillups', id);
      location.hash = '#summary';
    },
  }, 'Delete');
  return button;
}
