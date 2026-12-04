// Settings screen: update the odometer without a fill-up ("lazy mode"),
// the schedule editor and setup, the monthly calendar nudge, and backup.
// Sync arrives in stage 6b.

import { el, numberInput, field, confirmButton } from '../ui.js';
import { DEFAULT_VEHICLE_ID, get, save, getSetting } from '../db.js';
import { estimateOdometer } from '../calc.js';
import { loadReadings } from '../maintenance.js';
import { monthlyNudge } from '../ics.js';
import {
  LAST_BACKUP_KEY, downloadFile, exportEverything, exportFillupsCsv, exportServicesCsv,
  checkBackupFile, restoreBackup,
} from '../backup.js';
import { fmtDate, fmtMiles, parseNumber } from '../format.js';

export const title = 'Settings';

// A one-off message to show after the screen is redrawn ("Backup restored").
let notice = null;

export async function render(root, ctx) {
  const vehicle = await get('vehicles', DEFAULT_VEHICLE_ID);
  const estimate = estimateOdometer(await loadReadings(), new Date());
  const lastBackup = await getSetting(LAST_BACKUP_KEY);

  async function redraw(message) {
    notice = message;
    root.replaceChildren();
    await render(root, ctx);
  }

  // ----- odometer update -----
  const odometer = numberInput('odo-update', 'numeric', estimate ? estimate.last.odometer : '', { big: true });
  const odoProblem = el('div', { class: 'small problem', role: 'alert' });

  async function saveReading(event) {
    event.preventDefault();
    const value = parseNumber(odometer.value);
    if (!(value > 0)) {
      odoProblem.textContent = 'Enter the odometer reading.';
      odometer.focus();
      return;
    }
    await save('odometerReadings', { date: new Date().toISOString(), odometer: value });
    await redraw(`Saved ${fmtMiles(value)} mi.`);
  }

  // ----- import -----
  // Picking a file only checks it and shows what is inside. Nothing on the
  // device changes until the two-tap "Replace everything" button.
  const importArea = el('div', { class: 'import-area' });
  const fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    const backup = await checkBackupFile(file);
    if (!backup.ok) {
      importArea.replaceChildren(el('p', { class: 'problem small', role: 'alert' }, backup.error));
      return;
    }
    const c = backup.counts;
    importArea.replaceChildren(
      el('p', { class: 'small' },
        `Backup from ${backup.exportedAt ? fmtDate(backup.exportedAt) : 'an unknown date'}: ` +
        `${c.fillups} fill-ups, ${c.services} services, ${c.odometerReadings} odometer updates, ` +
        `${c.scheduleItems} schedule items.`),
      el('p', { class: 'small stale' },
        'Importing replaces everything on this device with this backup. It cannot be undone.'),
      el('div', { class: 'button-row' },
        el('button', { type: 'button', class: 'plain', onclick: () => importArea.replaceChildren() }, 'Cancel'),
        confirmButton('Replace everything', async () => {
          await restoreBackup(backup);
          await redraw('Backup restored.');
        })));
  });

  const action = (label, detail, onclick) =>
    el('li', {}, el('button', { type: 'button', class: 'row-button', onclick }, label,
      el('div', { class: 'small muted' }, detail)));

  if (notice) root.append(el('div', { class: 'card flash', role: 'status' }, el('strong', {}, notice)));
  notice = null;

  root.append(

    el('form', { class: 'card', onsubmit: saveReading, novalidate: true },
      el('h2', {}, 'Update odometer'),
      el('p', { class: 'small muted' },
        estimate
          ? `Last reading ${fmtMiles(estimate.last.odometer)} on ${fmtDate(estimate.last.date)}. ` +
            `Estimated now: about ${fmtMiles(estimate.odometer)}.`
          : 'No reading yet.',
        ' Even one update a month keeps the due dates sensible.'),
      field('Odometer', odometer, 'mi'),
      odoProblem,
      el('button', { type: 'submit', class: 'wide' }, 'Save reading')),

    el('div', { class: 'card' },
      el('h2', {}, 'Maintenance'),
      el('ul', { class: 'history' },
        el('li', {}, el('a', { href: '#schedule' }, 'Maintenance schedule',
          el('div', { class: 'small muted' }, 'Intervals, turn items on or off, add your own'))),
        el('li', {}, el('a', { href: '#setup' }, 'Run setup again',
          el('div', { class: 'small muted' }, 'Tick off what you know has been done'))))),

    el('div', { class: 'card' },
      el('h2', {}, 'Reminders'),
      el('ul', { class: 'history' },
        action('Monthly odometer nudge',
          'Adds a repeating "Update Volvo odometer" event to your calendar, on the 1st of each month. Only needed once.',
          () => downloadFile('volvo-odometer-nudge.ics', monthlyNudge(new Date()), 'text/calendar'))),
      el('p', { class: 'small muted' },
        'Reminders for individual items are on the Due screen: "Add to calendar" on each row.')),

    el('div', { class: 'card' },
      el('h2', {}, 'Backup'),
      el('p', { class: 'small muted' },
        'Your data lives only in this browser on this device. ',
        lastBackup ? `Last backup: ${fmtDate(lastBackup)}.` : 'No backup made yet.'),
      el('ul', { class: 'history' },
        action('Export everything', 'One backup file with all your data',
          async () => { await exportEverything(); await redraw('Backup file saved. Keep it somewhere off this device.'); }),
        action('Export fill-ups as CSV', 'For a spreadsheet', exportFillupsCsv),
        action('Export services as CSV', 'For a spreadsheet', exportServicesCsv),
        action('Import a backup', 'Replaces everything on this device', () => fileInput.click())),
      fileInput,
      importArea),

    el('div', { class: 'card' },
      el('h2', {}, 'Vehicle'),
      el('div', {}, `${vehicle.year} ${vehicle.name}`))
  );
}
