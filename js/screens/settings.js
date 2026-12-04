// Settings screen: update the odometer without a fill-up ("lazy mode"),
// the schedule editor and setup, the monthly calendar nudge, sync with the
// other device, and backup.

import { el, numberInput, field, checkRow, confirmButton, once } from '../ui.js';
import { DEFAULT_VEHICLE_ID, get, save, getSetting } from '../db.js';
import { estimateOdometer } from '../calc.js';
import { loadReadings } from '../maintenance.js';
import { monthlyNudge } from '../ics.js';
import {
  LAST_BACKUP_KEY, downloadFile, exportEverything, exportFillupsCsv, exportServicesCsv,
  checkBackupFile, restoreBackup, sendSync, receiveSync,
} from '../backup.js';
import { fmtDate, fmtMiles, parseNumber } from '../format.js';
import { inboxPhotos } from '../photos.js';
import { VERSION, RELEASED } from '../version.js';
import { cloudStatus, turnOn, turnOff, syncNow } from '../cloud.js';
import { play, soundsOn, setSoundsOn } from '../sound.js';

export const title = 'Settings';

// A one-off message to show after the screen is redrawn ("Backup restored").
let notice = null;

// Rarely used cards are folded shut. This remembers which ones were opened,
// so a card does not snap shut when the screen is redrawn after an action.
const openFolds = new Set();
function fold(name, ...children) {
  const box = el('details', { class: 'card fold', open: openFolds.has(name) },
    el('summary', {}, name), children);
  box.addEventListener('toggle', () => { if (box.open) openFolds.add(name); else openFolds.delete(name); });
  return box;
}

export async function render(root, ctx) {
  const vehicle = await get('vehicles', DEFAULT_VEHICLE_ID);
  const estimate = estimateOdometer(await loadReadings(), new Date());
  const lastBackup = await getSetting(LAST_BACKUP_KEY);
  const waiting = (await inboxPhotos()).length;
  const cloud = await cloudStatus();

  async function redraw(message) {
    notice = message;
    root.replaceChildren();
    await render(root, ctx);
  }

  // ----- odometer update -----
  const odometer = numberInput('odo-update', 'numeric', estimate ? estimate.last.odometer : '', { big: true });
  const odoProblem = el('div', { class: 'small problem', role: 'alert' });
  // The same gentle warning the Fill-up form gives for a reading that went down.
  const odoHint = el('div', { class: 'small hint', role: 'status' });
  odometer.addEventListener('input', () => {
    const value = parseNumber(odometer.value);
    odoHint.textContent = estimate && Number.isFinite(value) && value < estimate.last.odometer
      ? `That is lower than the last reading (${fmtMiles(estimate.last.odometer)}). Save anyway if it is right.`
      : '';
    odoProblem.textContent = '';
  });

  async function saveReading(event) {
    event.preventDefault();
    const value = parseNumber(odometer.value);
    if (!(value > 0)) {
      odoProblem.textContent = 'Enter the odometer reading.';
      odometer.focus();
      return;
    }
    await save('odometerReadings', { date: new Date().toISOString(), odometer: value });
    play('save');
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
    if (backup.kind === 'sync') {
      // A sync file leaves things out on purpose, so replacing everything with
      // one would lose data. It belongs under Receive, which merges.
      importArea.replaceChildren(el('p', { class: 'problem small', role: 'alert' },
        'That is a sync file, not a full backup. Open "Sync by hand" above and use "Receive" instead.'));
      return;
    }
    const c = backup.counts;
    importArea.replaceChildren(
      el('p', { class: 'small' },
        `Backup from ${backup.exportedAt ? fmtDate(backup.exportedAt) : 'an unknown date'}: ` +
        `${c.fillups} fill-ups, ${c.services} services, ${c.odometerReadings} odometer updates, ` +
        `${c.scheduleItems} schedule items, ${c.photos} photos.`),
      el('p', { class: 'small stale' },
        'Importing replaces everything on this device with this backup. It cannot be undone.'),
      el('div', { class: 'button-row' },
        el('button', { type: 'button', class: 'plain', onclick: () => importArea.replaceChildren() }, 'Cancel'),
        confirmButton('Replace everything', async () => {
          await restoreBackup(backup);
          await redraw('Backup restored.');
        })));
  });

  // ----- automatic sync -----
  const token = el('input', {
    type: 'password', id: 'cloud-token', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
  });
  const cloudProblem = el('div', { class: 'small problem', role: 'alert' }, cloud.problem ?? '');

  async function report(result, done) {
    if (result.ok) await redraw(done);
    else if (result.offline) cloudProblem.textContent = 'No connection right now. It will sync when there is one.';
    else cloudProblem.textContent = result.error;
  }

  async function startCloud(event) {
    event.preventDefault();
    if (!token.value.trim()) {
      cloudProblem.textContent = 'Paste the access token first.';
      token.focus();
      return;
    }
    cloudProblem.textContent = 'Checking with GitHub…';
    const result = await turnOn(token.value);
    if (result.offline) await redraw('Automatic sync is on. It will start when there is a connection.');
    else await report(result, 'Automatic sync is on.');
  }

  const syncedLine = cloud.lastSyncAt
    ? `Last synced: ${fmtDate(cloud.lastSyncAt)}, ` +
      new Date(cloud.lastSyncAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + '.'
    : 'Not synced yet.';

  const cloudCard = cloud.on
    ? el('div', { class: 'card' },
        el('h2', {}, 'Automatic sync'),
        el('p', { class: 'small muted' }, `On. ${syncedLine} Photos are not included.`),
        cloudProblem,
        el('div', { class: 'button-row' },
          confirmButton('Turn off', async () => { await turnOff(); await redraw('Automatic sync is off on this device.'); }),
          el('button', { type: 'button', class: 'outline', onclick: async () => {
            cloudProblem.textContent = 'Syncing…';
            await report(await syncNow(), 'Synced.');
          } }, 'Sync now')))
    : el('form', { class: 'card', onsubmit: once(startCloud), novalidate: true },
        el('h2', {}, 'Automatic sync'),
        el('p', { class: 'small muted' },
          'Keeps this device and your other one in step through a private file on your GitHub account. ',
          'Create an access token at github.com/settings/tokens (classic token, with only "gist" ticked) ',
          'and paste it here on each device.'),
        field('Access token', token),
        cloudProblem,
        el('button', { type: 'submit', class: 'wide' }, 'Turn on'));

  // ----- sync -----
  // Receiving merges straight away. It never removes anything from this
  // device, so there is nothing to confirm.
  const syncProblem = el('div', { class: 'small problem', role: 'alert' });
  const syncInput = el('input', {
    type: 'file', accept: '.json,.txt,application/json,text/plain', hidden: true,
  });
  syncInput.addEventListener('change', async () => {
    const file = syncInput.files[0];
    syncInput.value = '';
    if (!file) return;
    const result = await receiveSync(file);
    if (!result.ok) {
      syncProblem.textContent = result.error;
      return;
    }
    await redraw(`Received. ${result.summary}`);
  });

  // ----- sounds -----
  const sounds = el('input', { type: 'checkbox', id: 'sounds', checked: soundsOn() });
  sounds.addEventListener('change', async () => {
    await setSoundsOn(sounds.checked);
    play('save'); // a taste of what was just switched on (silent if switched off)
  });

  const withPhotos = el('input', { type: 'checkbox', id: 'sync-photos' });

  async function send() {
    const how = await sendSync({ includePhotos: withPhotos.checked });
    if (how === 'shared') await redraw('Sync file sent. Open it with "Receive" on the other device.');
    if (how === 'downloaded') {
      await redraw('Sync file saved to your downloads. Get it to the other device, then use "Receive" there.');
    }
  }

  const action = (label, detail, onclick) =>
    el('li', {}, el('button', { type: 'button', class: 'row-button', onclick }, label,
      el('div', { class: 'small muted' }, detail)));

  if (notice) root.append(el('div', { class: 'card flash', role: 'status' }, el('strong', {}, notice)));
  notice = null;

  root.append(

    el('form', { class: 'card', onsubmit: once(saveReading), novalidate: true },
      el('h2', {}, 'Update odometer'),
      el('p', { class: 'small muted' },
        estimate
          ? `Last reading ${fmtMiles(estimate.last.odometer)} on ${fmtDate(estimate.last.date)}. ` +
            `Estimated now: about ${fmtMiles(estimate.odometer)}.`
          : 'No reading yet.',
        ' Even one update a month keeps the due dates sensible.'),
      field('Odometer', odometer, 'mi'),
      odoHint,
      odoProblem,
      el('button', { type: 'submit', class: 'wide' }, 'Save reading')),

    el('div', { class: 'card' },
      el('h2', {}, 'Photos'),
      el('ul', { class: 'history' },
        el('li', {}, el('a', { href: '#inbox' }, 'Photo inbox',
          el('div', { class: 'small muted' },
            waiting === 0 ? 'Nothing waiting'
              : `${waiting} ${waiting === 1 ? 'photo' : 'photos'} waiting to be entered`))))),

    el('div', { class: 'card' },
      el('h2', {}, 'Maintenance'),
      el('ul', { class: 'history' },
        el('li', {}, el('a', { href: '#schedule' }, 'Maintenance schedule',
          el('div', { class: 'small muted' }, 'Intervals, when each was last done, add your own'))))),

    el('div', { class: 'card' },
      el('h2', {}, 'Reminders'),
      el('ul', { class: 'history' },
        action('Monthly odometer nudge',
          'Adds a repeating "Update Volvo odometer" event to your calendar, on the 1st of each month. Only needed once.',
          () => downloadFile('volvo-odometer-nudge.ics', monthlyNudge(new Date()), 'text/calendar'))),
      el('p', { class: 'small muted' },
        'Reminders for individual items are on the Due screen: "Add to calendar" on each row.')),

    el('div', { class: 'card' },
      el('h2', {}, 'Sounds'),
      checkRow(sounds, 'Play a sound when something is saved or deleted'),
      el('p', { class: 'small muted' },
        'On this device only. A phone set to silent stays silent.')),

    cloudCard,

    fold('Sync by hand',
      el('p', { class: 'small muted' },
        'Send from one device, receive on the other. The two logbooks are merged, so nothing is lost on either side. ',
        'To bring both fully up to date, do it once in each direction.'),
      el('ul', { class: 'history' },
        action('Send', 'Makes a sync file to pass to the other device', send),
        action('Receive', 'Pick a sync file from the other device and merge it in', () => syncInput.click())),
      checkRow(withPhotos, 'Include photos when sending (bigger file)'),
      syncInput,
      syncProblem),

    fold('Backup and export',
      el('p', { class: 'small muted' },
        cloud.on
          ? 'Automatic sync keeps a copy in your private GitHub file, without photos. A backup file has everything. '
          : 'Your data lives only in this browser on this device. ',
        lastBackup ? `Last backup or sync sent: ${fmtDate(lastBackup)}.` : 'No backup made yet.'),
      el('ul', { class: 'history' },
        action('Export everything', 'One backup file with all your data',
          async () => { await exportEverything(); await redraw('Backup file saved. Keep it somewhere off this device.'); }),
        action('Export fill-ups as CSV', 'For a spreadsheet', exportFillupsCsv),
        action('Export services as CSV', 'For a spreadsheet', exportServicesCsv),
        action('Import a backup', 'Replaces everything on this device', () => fileInput.click())),
      fileInput,
      importArea),

    // So you can tell whether this device has picked up the latest update.
    el('p', { class: 'small muted version' }, `${vehicle.year} ${vehicle.name} · Version ${VERSION} · ${fmtDate(RELEASED + 'T12:00:00')}`)
  );
}
