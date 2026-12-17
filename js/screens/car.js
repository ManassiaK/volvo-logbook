// Car details: the things you get asked for at a tyre shop, a parts counter
// or on the phone to the insurance company.
//   #car        read them (tap one of the private ones to copy it)
//   #car/edit   fill them in or change them
//
// What can be filled in is listed in js/cardetails.js.

import { el, textInput, numberInput, field, once } from '../ui.js';
import { get, save } from '../db.js';
import {
  FACTS, PAPERS, FACTS_ID, PAPERS_ID, filledIn, detailsChanged, tidyVin, vinDoubt,
} from '../cardetails.js';
import { tile } from '../icons.js';
import { emptyState } from '../drawings.js';
import { play } from '../sound.js';
import { withUndo } from '../undo.js';
import { go } from '../nav.js';

export const title = 'Car details';
export const bigTitle = true; // large, and shrinks as you scroll (title.js)
export const tab = 'settings';

const PRIVATE_NOTE = 'Never sent by automatic sync. "Sync by hand" and backup files do include these.';

export async function render(root, ctx) {
  const read = async (id) => {
    const record = await get('carDetails', id);
    return record && !record.deletedAt ? record : null; // undoing the first save deletes it
  };
  const facts = await read(FACTS_ID);
  const papers = await read(PAPERS_ID);
  if (ctx.param === 'edit') drawForm(root, ctx, facts, papers);
  else drawPage(root, ctx, facts, papers);
}

const heading = (icon, colour, text) => el('h2', { class: 'titled' }, tile(icon, colour), text);

// ---------- reading ----------

function drawPage(root, ctx, facts, papers) {
  ctx.setBack('#settings');
  const factLines = filledIn(FACTS, facts);
  const paperLines = filledIn(PAPERS, papers);
  const nothing = (text) => el('p', { class: 'small muted' }, text);

  if (factLines.length + paperLines.length === 0) {
    root.append(el('div', { class: 'card' },
      emptyState('list', 'Everything in one place',
        'Tyre size and pressures, oil, VIN and insurance, ready for the tyre shop or the phone. ' +
        'The tyre figures are on the sticker by the driver\'s door.',
        el('a', { href: '#car/edit', class: 'button-link filled' }, 'Fill in'))));
    return;
  }

  root.append(
    el('div', { class: 'card' },
      heading('tyre', 'grey', 'Tyres, oil and parts'),
      factLines.length === 0
        ? nothing('Nothing filled in yet. Tyre size and pressures are on the sticker by the driver\'s door; the oil is in the owner\'s manual.')
        : el('ul', { class: 'history' }, factLines.map((line) =>
            el('li', { class: 'detail' }, el('span', { class: 'small muted' }, line.label), el('strong', {}, line.text))))),
    el('div', { class: 'card' },
      heading('paper', 'blue', 'Papers'),
      paperLines.length === 0
        ? nothing('VIN, license plate and insurance.')
        : el('ul', { class: 'history' }, paperLines.map(paperRow)),
      el('p', { class: 'small muted' }, PRIVATE_NOTE)),
    el('a', { href: '#car/edit', class: 'button-link outline wide' }, 'Edit')
  );
}

// The phone number calls. The rest are copied, ready to paste into a form.
function paperRow(line) {
  const label = el('span', { class: 'small muted' }, line.label);
  const value = el('strong', {}, line.text);
  if (line.key === 'insurerPhone') {
    return el('li', {}, el('a', { class: 'detail', href: `tel:${line.text.replace(/[^\d+]/g, '')}` }, label, value));
  }
  return el('li', {}, el('button', {
    type: 'button', class: 'row-button detail',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(line.text);
        label.textContent = `${line.label}: copied`;
      } catch {
        label.textContent = `${line.label}: could not copy`;
      }
      setTimeout(() => { label.textContent = line.label; }, 2000);
    },
  }, label, value));
}

// ---------- filling in ----------

function drawForm(root, ctx, facts, papers) {
  ctx.setTitle('Edit car details');
  ctx.setBack('#car');

  const inputs = {};
  const boxes = (fields, record) => fields.map((f) => {
    const value = record?.[f.key] ?? '';
    inputs[f.key] = f.inputmode ? numberInput(f.key, f.inputmode, value) : textInput(f.key, value);
    return field(f.label, inputs[f.key], f.unit);
  });
  const factBoxes = boxes(FACTS, facts);
  const [vinBox, ...paperBoxes] = boxes(PAPERS, papers);

  // A hint and not a refusal, like the odometer's: it saves either way.
  const vinHint = el('div', { class: 'small hint', role: 'status' }, vinDoubt(inputs.vin.value));
  inputs.vin.addEventListener('change', () => { vinHint.textContent = vinDoubt(inputs.vin.value); });

  async function saveIfChanged(id, fields, record) {
    const values = Object.fromEntries(fields.map((f) => [f.key, inputs[f.key].value.trim()]));
    if ('vin' in values) values.vin = tidyVin(values.vin);
    if (detailsChanged(fields, record, values)) await save('carDetails', { ...record, id, ...values });
  }

  async function onSubmit() {
    await withUndo('Car details saved', async () => {
      await saveIfChanged(FACTS_ID, FACTS, facts);
      await saveIfChanged(PAPERS_ID, PAPERS, papers);
    });
    play('save');
    go('#car');
  }

  root.append(
    el('form', { onsubmit: once(onSubmit), novalidate: true },
      el('div', { class: 'card' },
        heading('tyre', 'grey', 'Tyres, oil and parts'),
        el('p', { class: 'small muted' }, 'Fill in what you know and leave the rest blank.'),
        factBoxes),
      el('div', { class: 'card' },
        heading('paper', 'blue', 'Papers'),
        el('p', { class: 'small muted' }, PRIVATE_NOTE),
        vinBox, vinHint, paperBoxes),
      el('button', { type: 'submit', class: 'wide' }, 'Save'),
      el('div', { class: 'button-row' }, el('a', { href: '#car', class: 'button-link' }, 'Cancel'))));
}
