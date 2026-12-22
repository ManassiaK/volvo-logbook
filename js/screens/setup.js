// First-run setup: one short screen, shown the first time the app opens, and
// again whenever it is opened from Settings.
// Enter the odometer, then tick any maintenance item whose last service you
// can actually confirm. Everything left unticked stays "unknown", and the
// whole screen can be skipped.

import { el, numberInput, dateInput, field, checkRow, once } from '../ui.js';
import { getAll, getSetting, save, setSetting } from '../db.js';
import { lastReading, historyGap } from '../calc.js';
import { loadReadings } from '../maintenance.js';
import { parseNumber, toDateField, fromDateField, fmtInterval, odometerWarning } from '../format.js';
import { play } from '../sound.js';
import { withUndo } from '../undo.js';
import { go } from '../nav.js';
import { jobTile } from '../icons.js';

export const title = 'Setup';
export const tab = 'settings';

export async function render(root) {
  const again = await getSetting('setupDone', false); // opened from Settings, not on the first run
  const items = (await getAll('scheduleItems')).sort((a, b) => a.sortOrder - b.sortOrder);
  const last = lastReading(await loadReadings());

  const odometer = numberInput('setup-odometer', 'numeric', last ? last.odometer : '', { big: true });
  // Each red "problem" line sits right under the box it is about, so it is
  // on screen when the cursor jumps there. (This screen is several phones tall.)
  const problem = el('div', { class: 'problem small', role: 'alert' });
  const hint = el('div', { class: 'hint small', role: 'status' });
  odometer.addEventListener('input', () => {
    problem.textContent = '';
    hint.textContent = odometerWarning(parseNumber(odometer.value), last);
  });

  // One block per schedule item: a tick box that reveals date and odometer fields.
  const blocks = items.map((item) => {
    const known = el('input', { type: 'checkbox', checked: !item.historyUnknown });
    const date = dateInput(`date-${item.id}`, toDateField(item.lastDoneDate));
    const odo = numberInput(`odo-${item.id}`, 'numeric', item.lastDoneOdometer ?? '');
    const itemProblem = el('div', { class: 'problem small', role: 'alert' });
    for (const box of [date, odo]) box.addEventListener('input', () => { itemProblem.textContent = ''; });
    const details = el('div', { class: 'setup-details', hidden: item.historyUnknown },
      field('Date it was last done', date),
      field('Odometer then', odo, 'mi'),
      itemProblem,
      el('p', { class: 'small muted' },
        !item.intervalMonths ? 'This item goes by mileage, so it needs the odometer.'
          : !item.intervalMiles ? 'This item goes by time, so it needs the date.'
          : 'Fill in what you know. One of the two is enough to start.'));
    // The date starts blank. This is about work done in the past, and a date
    // filled in for you would be a made-up record if it were left as it is.
    known.addEventListener('change', () => {
      details.hidden = !known.checked;
      itemProblem.textContent = '';
    });

    return {
      item, known, date, odo, problem: itemProblem,
      node: el('div', { class: 'setup-item' },
        checkRow(known, el('span', { class: 'with-tile' },
          jobTile(item.id, item.name),
          el('span', {},
            el('strong', {}, item.name),
            el('span', { class: 'small muted' }, ` ${fmtInterval(item)}${item.enabled ? '' : ' (off)'}`)))),
        details),
    };
  });

  async function finish(event) {
    event.preventDefault();
    const reading = parseNumber(odometer.value);
    if (odometer.value.trim() && !(reading > 0)) {
      problem.textContent = 'That odometer reading does not look right.';
      odometer.focus();
      return;
    }
    // A ticked item with too little to go on would be saved as "no record".
    for (const { item, known, date, odo, problem: line } of blocks) {
      const gap = known.checked && historyGap(item, { date: date.value, odometer: parseNumber(odo.value) });
      if (!gap) continue;
      // The grey line under the box already says why (it goes by mileage, say).
      const missing = { odometer: 'the odometer from when it was done', date: 'the date it was done', either: 'the date it was done or the odometer then' };
      line.textContent = `Enter ${missing[gap]}, or untick this item.`;
      (gap === 'odometer' ? odo : date).focus();
      return;
    }
    // All of it inside withUndo, so one tap on Undo puts every item back as
    // it was (going through setup again can untick items that had a history).
    await withUndo('Setup saved', async () => {
      // Only store a reading if it is new information.
      if (reading > 0 && (!last || reading !== last.odometer)) {
        await save('odometerReadings', { date: new Date().toISOString(), odometer: reading });
      }

      for (const { item, known, date, odo } of blocks) {
        const doneDate = fromDateField(date.value, item.lastDoneDate);
        const doneOdo = parseNumber(odo.value);
        const hasInfo = known.checked && (doneDate || doneOdo > 0);
        const next = hasInfo
          ? { historyUnknown: false, lastDoneDate: doneDate, lastDoneOdometer: doneOdo > 0 ? doneOdo : null }
          : { historyUnknown: true, lastDoneDate: null, lastDoneOdometer: null };
        const changed =
          next.historyUnknown !== item.historyUnknown ||
          next.lastDoneDate !== item.lastDoneDate ||
          next.lastDoneOdometer !== item.lastDoneOdometer;
        if (changed) await save('scheduleItems', { ...item, ...next });
      }
    });

    await setSetting('setupDone', true);
    play('done');
    go('#due');
  }

  async function skip() {
    await setSetting('setupDone', true);
    go(again ? '#settings' : '#fillup');
  }

  root.append(
    el('form', { onsubmit: once(finish), novalidate: true },
      el('div', { class: 'card' },
        el('h2', {}, 'Where is the odometer now?'),
        field('Odometer', odometer, 'mi'),
        hint,
        problem),
      el('div', { class: 'card' },
        el('h2', {}, 'What do you know has been done?'),
        el('p', { class: 'small muted' },
          'Tick only the items you can confirm, and say when. Anything unticked stays ' +
          '"unknown" and is treated as due until you log it.'),
        el('p', { class: 'small muted' },
          'The intervals are starting values. Check them against the owner\'s manual or a ' +
          'Volvo specialist; you can change them any time in Settings.'),
        blocks.map((b) => b.node)),
      el('button', { type: 'submit', class: 'wide' }, 'Save and finish'),
      el('div', { class: 'button-row' },
        el('button', { type: 'button', class: 'plain', onclick: skip }, again ? 'Cancel' : 'Skip for now')),
      !again && el('p', { class: 'small muted' },
        'You can come back to this screen any time from Settings. Already using the app on another ' +
        'device? Skip this, then turn on automatic sync in Settings and it will all arrive.')
    )
  );
}
