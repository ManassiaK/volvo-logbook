// Fill-up screen: the app opens here.
//
// It works in three modes:
//   #fillup        a blank form for a new fill-up
//   #fillup/<id>   the same form loaded with an existing fill-up, to edit or delete
//   #fillup/from/<photoId>   a new fill-up typed in from a photo in the inbox
//
// The form is three numbers and one tap. Everything else has a default.
//
// Above the blank form sits one card with a dial: the last tank's MPG, your
// average, and what you last paid. Once the odometer and gallons are typed it
// shows the MPG of this tank instead, and straight after a save it turns into
// the confirmation for that entry.

import { el, numberInput, field, checkRow, deleteButton, once, figure, countUp, rollTo, redraw } from '../ui.js';
import { get, getAll, save, remove } from '../db.js';
import {
  pricePerGallon, priceLooksWrong, readingBefore, mpgByFillup, noMpgReason,
  sortByDate, mpgSegments, averageMpg, lastMpg, dialPosition, mpgIfSaved,
} from '../calc.js';
import { percentVersusUsual } from '../insights.js';
import { dial, pointDial } from '../charts.js';
import { firstNumber, fmtMoney, fmtMpg, odometerWarning, parseNumber, toDateTimeField } from '../format.js';
import { addPhoto, inboxPhotos, getPhoto, linkPhoto, deletePhoto, photoPicker, thumbnail, pictureUrl } from '../photos.js';
import { play } from '../sound.js';
import { withUndo } from '../undo.js';
import { go, backToTab } from '../nav.js';

export const title = 'Fill-up';

// The result of the last save ({ id, mpg, price, note, from }), shown once in the
// card above the next blank form.
let flash = null;

export async function render(root, ctx) {
  // "from/<photoId>" means: a new entry, with that inbox photo shown to copy from.
  const fromId = ctx.param.startsWith('from/') ? ctx.param.slice(5) : null;
  const picked = await getPhoto(fromId);
  const fromPhoto = picked && !picked.linkedTo ? picked : null;
  const editId = fromId ? '' : ctx.param;

  const editing = editId ? await get('fillups', editId) : null;
  // An entry is edited from the history on Summary, or from Edit on the card
  // that appears here after a save. Done or cancelled, it goes back to
  // whichever it came from (Summary if neither, as after a reload).
  const backTo = backToTab('summary', 'fillup');
  // Where the back arrow leads if the app was opened straight onto this screen.
  if (editId) ctx.setBack(backTo);
  if (fromId) ctx.setBack('#inbox');
  if (editId && (!editing || editing.deletedAt)) {
    root.append(
      el('div', { class: 'card' },
        el('p', {}, 'That fill-up is no longer here.'),
        el('a', { href: '#summary', class: 'button-link' }, 'Back to history'))
    );
    return;
  }
  if (editing) ctx.setTitle('Edit fill-up');
  if (fromPhoto) ctx.setTitle('Fill-up from photo');
  const attached = editing ? await getPhoto(editing.photoId) : null;
  const waiting = editing || fromPhoto ? [] : await inboxPhotos();

  // Every odometer value we know of, from any kind of record.
  const [fillups, readings, services] = await Promise.all([
    getAll('fillups'), getAll('odometerReadings'), getAll('services'),
  ]);
  // (Not the entry being edited: it is not to be compared with itself.)
  const everyReading = [...fillups.filter((f) => f.id !== editId), ...readings, ...services];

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
  // Only offered on an entry whose MPG was so high that it was left blank (see
  // mpgSegments in calc.js), or where this has been answered already.
  const vouch = el('input', { type: 'checkbox', id: 'nothing-missed', checked: editing?.nothingMissed });
  const askVouch = Boolean(editing) && (editing.nothingMissed || noMpgReason(editing, fillups) === 'suspect');
  // The two contradict each other, so ticking one takes the tick off the other.
  missed.addEventListener('change', () => { if (missed.checked) vouch.checked = false; });
  vouch.addEventListener('change', () => { if (vouch.checked) missed.checked = false; });

  // The price is worked out from the two boxes above it, as you type.
  const priceValue = el('strong', {}, '—');
  const priceLine = el('div', { class: 'price-line' },
    el('span', { class: 'muted' }, 'Price per gallon'), priceValue);
  const hint = el('div', { class: 'hint small', role: 'status' });
  const priceHint = el('div', { class: 'hint small', role: 'status' });
  // Each message sits right under the box it is about, as on the other forms.
  const problemLine = () => el('div', { class: 'problem small', role: 'alert' });
  const odometerProblem = problemLine();
  const paidProblem = problemLine(); // gallons and total, which are side by side
  const whenProblem = problemLine();

  // The card with the dial, once it is on the page (only above the blank form).
  let card = null;
  let following = false; // is it showing the tank being typed?
  function followAlong() {
    if (!card) return;
    const date = entryDate();
    const tank = Number.isNaN(date.getTime()) ? null : mpgIfSaved({
      odometer: parseNumber(odometer.value), gallons: parseNumber(gallons.value),
      date: date.toISOString(), isPartial: partial.checked, missedPrevious: missed.checked,
    }, fillups);
    if (!tank && !following) return; // nothing to say, and nothing to take back
    // The card still says "Saved" if this is the second one in a row.
    if (card.classList.contains('saved')) {
      const next = lastTankCard(fillups);
      card.replaceWith(next);
      card = next;
    }
    following = Boolean(tank);
    showOn(card, tank ? thisTank(tank) : lastTank(fillups));
  }
  for (const box of [partial, missed]) box.addEventListener('change', followAlong);

  // Recalculate the price and the "lower than last time" hint on every keystroke.
  function refresh() {
    const price = pricePerGallon(parseNumber(total.value), parseNumber(gallons.value));
    // Three decimals here, so it can be checked against the pump's price.
    priceValue.textContent = price == null ? '—' : `$${price.toFixed(3)}`;

    priceHint.textContent = priceLooksWrong(price)
      ? 'That price looks unusual. Check gallons and total paid are in the right boxes.'
      : '';

    // A gentle warning if the odometer looks wrong next to the reading before
    // it. The box starts out holding that very reading, so "the same" is only
    // worth mentioning once gallons have been typed.
    // An entry being edited is only questioned once its odometer or date changes.
    const asSaved = editing && !whenTouched && odometer.value === odometer.defaultValue;
    hint.textContent = asSaved ? '' : odometerWarning(parseNumber(odometer.value), previousReading(), {
      which: editing || whenTouched || fromPhoto ? 'the reading before it' : 'the last reading',
      sameToo: gallons.value.trim() !== '',
    });
    for (const line of [odometerProblem, paidProblem, whenProblem]) line.textContent = '';
    followAlong();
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
      !(values.odometer > 0) ? [odometer, odometerProblem, 'Enter the odometer reading.'] :
      !(values.gallons > 0) ? [gallons, paidProblem, 'Enter the gallons.'] :
      !(values.totalCost >= 0) ? [total, paidProblem, 'Enter the total paid.'] :
      Number.isNaN(date.getTime()) ? [when, whenProblem, 'Enter the date.'] : null;
    if (bad) {
      const [box, line, message] = bad;
      line.textContent = message;
      box.focus();
      return;
    }

    const write = () => save('fillups', {
      ...(editing || { photoId: fromPhoto ? fromPhoto.id : null }),
      ...values,
      date: date.toISOString(),
      isPartial: partial.checked,
      missedPrevious: missed.checked,
      nothingMissed: vouch.checked,
    });
    // A new entry gets the card at the top, with its own way back in (Edit).
    const saved = editing ? await withUndo('Changes saved', write) : await write();

    if (fromPhoto) await linkPhoto(fromPhoto.id, { store: 'fillups', id: saved.id });
    play('save');

    if (editing) {
      go(backTo);
      return;
    }

    // New entry: show the result in the card at the top and come back to an empty form.
    const everyFillup = await getAll('fillups');
    const mpg = mpgByFillup(everyFillup).get(saved.id) ?? null;
    const why = mpg == null ? noMpgReason(saved, everyFillup) : null;
    flash = {
      id: saved.id,
      mpg,
      price: pricePerGallon(saved.totalCost, saved.gallons),
      note: WHY_NO_MPG[why] ?? '',
      from: card ? firstNumber(card.querySelector('.count-up').textContent) : 0, // what the card says now
      // Kept for the question under the card, if there is one to ask.
      asks: why === 'suspect' ? mpgSegments(everyFillup).find((s) => s.endId === saved.id) : null,
    };
    if (fromPhoto) {
      go('#fillup'); // back to the blank form, whose card shows the result
      return;
    }
    // Drawn again in place: the card at the top shows the result, under it an empty form.
    await redraw(root, (box) => render(box, ctx));
  }

  // ----- the camera button -----
  // One tap opens the camera; the photo goes to the inbox and the numbers
  // can be typed in later, from Settings or the link below. Only this part
  // is drawn again afterwards, so anything typed in the form above stays.
  const snapProblem = el('div', { class: 'problem small', role: 'alert' });
  let waitingCount = waiting.length;
  const camera = photoPicker(async (blob) => {
    snapProblem.textContent = '';
    await addPhoto(blob);
    play('save');
    waitingCount += 1;
    const fresh = snapArea('Photo saved for later.');
    snapBox.replaceWith(fresh);
    snapBox = fresh;
  }, (message) => { snapProblem.textContent = message; }, { camera: true });
  const snapArea = (note) => el('div', { class: 'snap-area' },
    el('button', { type: 'button', class: 'outline wide', onclick: () => camera.click() },
      'No time? Snap a photo for later'),
    camera,
    snapProblem,
    note && el('div', { class: 'small hint', role: 'status' }, note),
    waitingCount > 0 && el('a', { href: '#inbox', class: 'small inbox-link' },
      `${waitingCount} ${waitingCount === 1 ? 'photo' : 'photos'} waiting in the inbox`));
  let snapBox = snapArea(null);

  // ----- put the page together -----
  // The dial card belongs to the blank form only. It shows the result of a
  // save once, then goes back to showing the last tank.
  const justSaved = Boolean(flash);
  if (!editing && !fromPhoto) {
    card = flash ? savedCard(flash, fillups) : lastTankCard(fillups);
    root.append(card);
    if (flash && flash.asks) root.append(missedQuestion(flash, () => redraw(root, (box) => render(box, ctx))));
    flash = null;
  }

  if (fromPhoto) {
    root.append(el('div', { class: 'card' },
      el('img', { class: 'photo-large', src: pictureUrl(fromPhoto), alt: 'The photo you took' }),
      el('p', { class: 'small muted' }, 'Type the numbers from the photo below.')));
  }

  root.append(
    el('form', { class: 'card', onsubmit: once(onSubmit), novalidate: true },
      field('Odometer', odometer, 'mi'),
      odometerProblem,
      // Side by side, the way the pump shows them.
      el('div', { class: 'field-pair' },
        field('Gallons', gallons, 'gal'),
        field('Total paid', total, '$')),
      paidProblem,
      priceLine,
      priceHint,
      hint,
      el('div', { class: 'minor-field' },
        el('label', { for: 'when' }, 'When'), when),
      whenProblem,
      checkRow(partial, 'Didn\'t fill to full'),
      checkRow(missed, 'Missed a fill-up before this one'),
      askVouch && el('p', { class: 'small muted' },
        'This tank came out far above your usual MPG, which is what a forgotten fill-up looks like.'),
      askVouch && checkRow(vouch, 'Nothing was missed, so count its MPG'),
      attached && el('div', { class: 'photo-row' }, thumbnail(attached, 'Fill-up photo'),
        el('span', { class: 'small muted' }, 'Photo taken at this fill-up')),
      el('button', { type: 'submit', class: 'wide' }, editing ? 'Save changes' : 'Save'),
      fromPhoto && el('div', { class: 'button-row' },
        el('a', { href: '#inbox', class: 'button-link' }, 'Cancel')),
      editing && el('div', { class: 'button-row' },
        el('a', { href: backTo, class: 'button-link' }, 'Cancel'),
        deleteButton(async () => {
          await deleteFillup(editing);
          go(backTo);
        }))
    )
  );

  if (!editing && !fromPhoto) root.append(snapBox);

  // Start typing straight away: cursor at the end of the odometer, so only
  // the last few digits need changing. Not right after a save, though: that
  // would keep the keyboard up, over the result.
  if (!editing && !justSaved) {
    requestAnimationFrame(() => {
      odometer.focus();
      odometer.setSelectionRange(odometer.value.length, odometer.value.length);
    });
  }
}

/** Deletes a fill-up and its photo, with Undo. Summary uses it too, for a row swiped away. */
export async function deleteFillup(fillup) {
  await withUndo('Fill-up deleted', async () => {
    await remove('fillups', fillup.id);
    await deletePhoto(fillup.photoId);
  });
  play('delete');
}

// ----- the dial card -----

// The pieces every version of the card shares: the dial on the left, then a
// small label, a big figure with its unit, and a line or two of detail.
// `shows` is what they say (see showOn); `extra` goes at the end.
function dialCard(tag, attrs, shows, extra) {
  const card = el(tag, attrs,
    dial(null),
    el('div', { class: 'hero-text' },
      el('div', { class: 'hero-label' }),
      el('div', { class: 'hero-value' }, figure(shows.value), el('span', { class: 'hero-unit' }, shows.unit ?? 'MPG')),
      el('div', { class: 'hero-detail' })),
    extra);
  showOn(card, shows);
  return card;
}

// Writes on the card. On one that is already on the screen the needle swings
// and the number rolls from what they showed before.
function showOn(card, { position, label, value, details }) {
  pointDial(card.querySelector('.dial'), position);
  card.querySelector('.hero-label').textContent = label;
  rollTo(card.querySelector('.count-up'), value);
  card.querySelector('.hero-detail').replaceChildren(...details.filter(Boolean).map((line) => el('span', {}, line)));
}

// What the card says normally: the last tank with an honest MPG, where it
// sits against your average, and the price you last paid. With nothing to go
// on, the figure is a dash and the dial has no needle.
function lastTank(fillups) {
  const segments = mpgSegments(fillups);
  const tanks = segments.filter((s) => s.valid).length;
  const last = lastMpg(segments);
  const average = averageMpg(segments);
  const newest = sortByDate(fillups).pop();
  const paid = newest && pricePerGallon(newest.totalCost, newest.gallons);
  return {
    position: dialPosition(last, average),
    label: 'Last tank',
    value: fmtMpg(last),
    details: last == null
      ? ['MPG appears after two full fill-ups in a row.']
      : [tanks >= 2 && `Average ${fmtMpg(average)}`, paid != null && `Last paid ${fmtMoney(paid)}/gal`],
  };
}

// What it says while a fill-up is being typed, once the numbers make sense:
// the MPG this tank would get. `tank` comes from mpgIfSaved() in calc.js. The
// average in words is the one before this tank, which is what the percentage
// goes by. The needle already stands where it will after Save.
function thisTank({ mpg, average, segments }) {
  const first = segments.filter((s) => s.valid).length === 1;
  return {
    position: dialPosition(mpg, average),
    label: 'This tank',
    value: fmtMpg(mpg),
    details: first ? ['Your first MPG figure'] : [percentVersusUsual(segments), `Average ${fmtMpg(averageMpg(segments.slice(0, -1)))}`],
  };
}

// Tapping the card opens Summary. The first time it is drawn the app has just
// been opened, and the needle sweeps right across, as in a car when the key is
// turned ("waking" in styles.css). After that it only swings up to its place.
let awake = false;
function lastTankCard(fillups) {
  const card = dialCard('a', { class: awake ? 'hero' : 'hero waking', href: '#summary' }, lastTank(fillups));
  awake = true;
  return card;
}

/** Plays the sweep again. app.js calls it when you come back to the app after a while. */
export function wakeDial() {
  const card = document.querySelector('a.hero');
  if (!card) return;
  card.classList.remove('waking');
  void card.offsetWidth; // makes the browser notice, or it would not start again
  card.classList.add('waking');
  countUp(card.querySelector('.count-up'));
}

// What the card shows once, straight after a save: that entry's MPG (or its
// price, if it has no MPG yet, with the reason) and a way back in to edit it.
// The number rolls on from the one that was showing, if that was an MPG too.
function savedCard(saved, fillups) {
  const average = averageMpg(mpgSegments(fillups));
  const price = `${fmtMoney(saved.price)}/gal`;
  const hasMpg = saved.mpg != null;
  const card = dialCard('div', { class: hasMpg ? 'hero saved' : 'hero saved wordy', role: 'status' }, {
    position: dialPosition(saved.mpg, average),
    label: 'Saved',
    value: hasMpg ? fmtMpg(saved.mpg) : fmtMoney(saved.price),
    unit: hasMpg ? 'MPG' : '/gal',
    details: hasMpg ? [price, `Average ${fmtMpg(average)}`] : [saved.note],
  }, el('a', { href: `#fillup/${saved.id}`, class: 'hero-edit' }, 'Edit'));
  countUp(card.querySelector('.count-up'), { from: hasMpg ? saved.from : 0 });
  return card;
}

// Asked straight after a save whose MPG came out far above the usual. Until it
// is answered the figure stays blank. Leaving it unanswered is fine too: the
// same question is on the entry itself, from the history or Edit.
function missedQuestion({ id, asks }, drawAgain) {
  const answer = (fields) => async (event) => {
    for (const button of event.target.closest('.button-row').children) button.disabled = true;
    const entry = await get('fillups', id);
    await withUndo('Changes saved', () => save('fillups', { ...entry, ...fields }));
    play('save');
    await drawAgain();
  };
  return el('div', { class: 'card', role: 'status' },
    el('strong', {}, 'Did you forget to log a fill-up?'),
    el('p', { class: 'small muted' },
      `This tank works out at ${fmtMpg(asks.miles / asks.gallons)} MPG, far above your usual. ` +
      'It is left blank until you say.'),
    el('div', { class: 'button-row' },
      el('button', { type: 'button', class: 'plain', onclick: answer({ nothingMissed: true, missedPrevious: false }) }, 'No, it is right'),
      el('button', { type: 'button', class: 'outline', onclick: answer({ missedPrevious: true, nothingMissed: false }) }, 'Yes, I missed one')));
}

// A short, honest reason for the missing MPG on a just-saved fill-up.
// calc.js noMpgReason() works out which one applies.
const WHY_NO_MPG = {
  partial: 'MPG will be worked out at your next full tank.',
  first: 'MPG starts with your next full tank.',
  missed: 'No MPG for this tank, because a fill-up was missed.',
  suspect: 'No MPG yet: see below.',
  odometer: 'No MPG, because the odometer did not go up since the last full tank. Tap Edit if that was a typo.',
  doubtful: 'No MPG for this tank. An odometer reading may have been mistyped.',
};
