// Fill-up screen: the app opens here.
//
// It works in two modes:
//   #fillup        a blank form for a new fill-up
//   #fillup/<id>   the same form loaded with an existing fill-up, to edit or delete
//   #fillup/from/<photoId>   a new fill-up typed in from a photo in the inbox
//
// The form is three numbers and one tap. Everything else has a default.

import { el, numberInput, field, checkRow, confirmButton, once } from '../ui.js';
import { get, getAll, save, remove } from '../db.js';
import { pricePerGallon, priceLooksWrong, readingBefore, odometerDoubt, mpgByFillup, noMpgReason } from '../calc.js';
import { fmtMiles, fmtMoney, fmtMpg, parseNumber, toDateTimeField } from '../format.js';
import { addPhoto, inboxPhotos, getPhoto, linkPhoto, deletePhoto, photoPicker, thumbnail } from '../photos.js';
import { play } from '../sound.js';

export const title = 'Fill-up';

// The one-line result from the last save, shown once above the next blank form.
let flash = null;
// A short note after snapping a photo ("Photo saved for later").
let snapNote = null;

export async function render(root, ctx) {
  // "from/<photoId>" means: a new entry, with that inbox photo shown to copy from.
  const fromId = ctx.param.startsWith('from/') ? ctx.param.slice(5) : null;
  const picked = await getPhoto(fromId);
  const fromPhoto = picked && !picked.linkedTo ? picked : null;
  const editId = fromId ? '' : ctx.param;

  const editing = editId ? await get('fillups', editId) : null;
  if (editId && (!editing || editing.deletedAt)) {
    root.append(
      el('div', { class: 'card' },
        el('p', {}, 'That fill-up is no longer here.'),
        el('a', { href: '#summary' }, 'Back to history'))
    );
    return;
  }
  if (editing) ctx.setTitle('Edit fill-up');
  if (fromPhoto) ctx.setTitle('Fill-up from photo');
  const attached = editing ? await getPhoto(editing.photoId) : null;
  const waiting = editing || fromPhoto ? [] : await inboxPhotos();
  // Just snapped a photo? Then leave the keyboard down afterwards.
  const snapNoteShown = Boolean(snapNote);

  // Every odometer value we know of, from any kind of record.
  const [fillups, readings, services] = await Promise.all([
    getAll('fillups'), getAll('odometerReadings'), getAll('services'),
  ]);
  const everyReading = [...fillups, ...readings, ...services];

  const when = el('input', {
    type: 'datetime-local', id: 'when',
    // From a photo, start with the moment the photo was taken.
    value: toDateTimeField(editing ? editing.date : fromPhoto ? new Date(fromPhoto.takenAt) : new Date()),
  });
  // The app can sit open for days. Unless the date was changed by hand, a new
  // entry is dated the moment Save is tapped, not when the form appeared.
  let whenTouched = false;

  // The date this entry will be saved with.
  function entryDate() {
    if (!whenTouched) {
      if (editing) return new Date(editing.date); // kept exactly, to the second
      if (!fromPhoto) return new Date();
    }
    return new Date(when.value);
  }
  // The reading this entry follows: normally the newest one. For an entry
  // dated in the past (typed in from a photo), the newest one before that date.
  function previousReading() {
    const date = entryDate();
    return readingBefore(everyReading, Number.isNaN(date.getTime()) ? new Date() : date);
  }
  const startFrom = previousReading();

  // ----- the fields -----
  const odometer = numberInput('odometer', 'numeric',
    editing ? String(editing.odometer) : startFrom ? String(startFrom.odometer) : '', { big: true });
  const gallons = numberInput('gallons', 'decimal', editing ? String(editing.gallons) : '', { big: true });
  const total = numberInput('total', 'decimal', editing ? editing.totalCost.toFixed(2) : '', { big: true });
  const partial = el('input', { type: 'checkbox', id: 'partial', checked: editing?.isPartial });
  const missed = el('input', { type: 'checkbox', id: 'missed', checked: editing?.missedPrevious });

  const priceLine = el('div', { class: 'price-line' });
  const hint = el('div', { class: 'hint small', role: 'status' });
  const priceHint = el('div', { class: 'hint small', role: 'status' });
  const problem = el('div', { class: 'problem small', role: 'alert' });

  // Recalculate the price and the "lower than last time" hint on every keystroke.
  function refresh() {
    const price = pricePerGallon(parseNumber(total.value), parseNumber(gallons.value));
    // Three decimals here, so it can be checked against the pump's price.
    priceLine.textContent = price == null ? 'Price per gallon: —' : `Price per gallon: $${price.toFixed(3)}`;

    priceHint.textContent = priceLooksWrong(price)
      ? 'That price looks unusual. Check gallons and total paid are in the right boxes.'
      : '';

    // A gentle warning if the odometer looks wrong next to the reading before
    // it. The box starts out holding that very reading, so "the same" is only
    // worth mentioning once gallons have been typed.
    const odo = parseNumber(odometer.value);
    const previous = editing ? null : previousReading();
    const doubt = odometerDoubt(odo, previous);
    const before = previous && `the ${whenTouched || fromPhoto ? 'reading before it' : 'last reading'} ` +
      `(${fmtMiles(previous.odometer)})`;
    hint.textContent =
      doubt === 'lower' ? `That is lower than ${before}. Save anyway if it is right.` :
      doubt === 'same' && gallons.value.trim() !== '' ? `That is the same as ${before}. Save anyway if it is right.` :
      doubt === 'far' ? `That is ${fmtMiles(odo - previous.odometer)} mi more than ${before}. Save anyway if it is right.` :
      '';
    problem.textContent = '';
  }
  for (const input of [odometer, gallons, total]) input.addEventListener('input', refresh);
  when.addEventListener('input', () => { whenTouched = true; refresh(); });
  refresh();

  // On keyboards with an Enter key, it moves to the next box. Only the last
  // box saves. (Without this, Enter would try to save a half-filled form.)
  const boxes = [odometer, gallons, total];
  boxes.forEach((input, i) => input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || i === boxes.length - 1) return;
    event.preventDefault();
    boxes[i + 1].focus();
  }));
  total.setAttribute('enterkeyhint', 'done');

  async function onSubmit(event) {
    event.preventDefault();
    const values = {
      odometer: parseNumber(odometer.value),
      gallons: parseNumber(gallons.value),
      totalCost: parseNumber(total.value),
    };
    const date = entryDate();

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
      ...(editing || { photoId: fromPhoto ? fromPhoto.id : null }),
      ...values,
      date: date.toISOString(),
      isPartial: partial.checked,
      missedPrevious: missed.checked,
    });

    if (fromPhoto) await linkPhoto(fromPhoto.id, { store: 'fillups', id: saved.id });
    play('save');

    if (editing) {
      location.hash = '#summary';
      return;
    }

    // New entry: show the one-line result and come back to an empty form.
    const everyFillup = await getAll('fillups');
    const mpg = mpgByFillup(everyFillup).get(saved.id);
    const price = `${fmtMoney(pricePerGallon(saved.totalCost, saved.gallons))}/gal`;
    flash = {
      id: saved.id,
      text: mpg != null ? `${fmtMpg(mpg)} MPG, ${price}` : `Saved. ${price}`,
      note: mpg != null ? '' : WHY_NO_MPG[noMpgReason(saved, everyFillup)] ?? '',
    };
    if (fromPhoto) {
      location.hash = '#fillup'; // back to the blank form, which shows the result line
      return;
    }
    root.replaceChildren();
    await render(root, ctx);
  }

  // ----- the camera button -----
  // One tap opens the camera; the photo goes to the inbox and the numbers
  // can be typed in later, from Settings or the link below.
  const snapProblem = el('div', { class: 'problem small', role: 'alert' });
  const camera = photoPicker(async (blob) => {
    await addPhoto(blob);
    play('save');
    snapNote = 'Photo saved for later.';
    root.replaceChildren();
    await render(root, ctx);
  }, (message) => { snapProblem.textContent = message; }, { camera: true });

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

  if (fromPhoto) {
    root.append(el('div', { class: 'card' },
      el('img', { class: 'photo-large', src: URL.createObjectURL(fromPhoto.blob), alt: 'The photo you took' }),
      el('p', { class: 'small muted' }, 'Type the numbers from the photo below.')));
  }

  root.append(
    el('form', { class: 'card', onsubmit: once(onSubmit), novalidate: true },
      field('Odometer', odometer, 'mi'),
      field('Gallons', gallons, 'gal'),
      field('Total paid', total, '$'),
      priceLine,
      priceHint,
      hint,
      el('div', { class: 'minor-field' },
        el('label', { for: 'when' }, 'When'), when),
      checkRow(partial, 'Didn\'t fill to full'),
      checkRow(missed, 'Missed a fill-up before this one'),
      attached && el('div', { class: 'photo-row' }, thumbnail(attached, 'Fill-up photo'),
        el('span', { class: 'small muted' }, 'Photo taken at this fill-up')),
      problem,
      el('button', { type: 'submit', class: 'wide' }, editing ? 'Save changes' : 'Save'),
      fromPhoto && el('div', { class: 'button-row' },
        el('a', { href: '#inbox', class: 'button-link' }, 'Cancel')),
      editing && el('div', { class: 'button-row' },
        el('a', { href: '#summary', class: 'button-link' }, 'Cancel'),
        confirmButton('Delete', async () => {
          await remove('fillups', editing.id);
          await deletePhoto(editing.photoId);
          play('delete');
          location.hash = '#summary';
        }))
    )
  );

  if (!editing && !fromPhoto) {
    root.append(
      el('div', { class: 'snap-area' },
        el('button', { type: 'button', class: 'outline wide', onclick: () => camera.click() },
          'No time? Snap a photo for later'),
        camera,
        snapProblem,
        snapNote && el('div', { class: 'small hint', role: 'status' }, snapNote),
        waiting.length > 0 && el('a', { href: '#inbox', class: 'small inbox-link' },
          `${waiting.length} ${waiting.length === 1 ? 'photo' : 'photos'} waiting in the inbox`)));
    snapNote = null;
  }

  // Start typing straight away: cursor at the end of the odometer, so only
  // the last few digits need changing.
  if (!editing && !snapNoteShown) {
    requestAnimationFrame(() => {
      odometer.focus();
      odometer.setSelectionRange(odometer.value.length, odometer.value.length);
    });
  }
}

// A short, honest reason for the missing MPG on a just-saved fill-up.
// calc.js noMpgReason() works out which one applies.
const WHY_NO_MPG = {
  partial: 'MPG will be worked out at your next full tank.',
  first: 'MPG starts with your next full tank.',
  missed: 'No MPG for this tank, because a fill-up was missed.',
  odometer: 'No MPG, because the odometer did not go up since the last full tank. Tap Edit if that was a typo.',
  doubtful: 'No MPG for this tank. An odometer reading may have been mistyped.',
};
