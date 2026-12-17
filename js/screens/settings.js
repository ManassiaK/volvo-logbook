// Settings screen: update the odometer without a fill-up ("lazy mode"),
// links to the car details, the schedule editor, setup and the photo inbox,
// light or dark and the app's colour, the monthly calendar nudge, sync with
// the other device, and backup.
//
// Each section starts with a small coloured circle (tile(), from icons.js),
// the way a phone's own Settings does, so a section can be found by colour.

import { el, numberInput, field, checkRow, confirmButton, segmented, once, redraw } from '../ui.js';
import { DEFAULT_VEHICLE_ID, get, save, getSetting } from '../db.js';
import { estimateOdometer, odometerDoubt } from '../calc.js';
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
import { withUndo } from '../undo.js';
import { tile, picture } from '../icons.js';

export const title = 'Settings';

// A one-off message to show after the screen is redrawn ("Backup restored").
let notice = null;

// Rarely used cards are folded shut. This remembers which ones were opened,
// so a card does not snap shut when the screen is redrawn after an action.
const openFolds = new Set();
function fold(name, icon, ...children) {
  const box = el('details', { class: 'card fold', open: openFolds.has(name) },
    el('summary', {}, icon, name), children);
  box.addEventListener('toggle', () => { if (box.open) openFolds.add(name); else openFolds.delete(name); });
  return box;
}

// A card's heading with its coloured circle in front.
const heading = (icon, colour, text) => el('h2', { class: 'titled' }, tile(icon, colour), text);

// ----- appearance -----
// look.js does the changing, and the page follows at once, so nothing here
// has to be redrawn but the row of samples itself.
function colourPicker() {
  const { colours, colour, setColour } = window.look;
  const buttons = colours.map(([key, name]) => el('button', {
    type: 'button', class: 'swatch-button', 'data-colour': key,
    onclick: () => { setColour(key); light(); },
  }, el('span', { class: 'blob' }, picture('tick')), name));
  const light = () => colours.forEach(([key], i) => buttons[i].setAttribute('aria-pressed', String(key === colour())));
  light();
  return el('div', { class: 'swatches', role: 'group', 'aria-label': 'Colour' }, buttons);
}

function appearanceCard() {
  const { themes, theme, setTheme } = window.look;
  return el('div', { class: 'card' },
    heading('palette', 'teal', 'Appearance'),
    segmented('Light or dark', themes.map(([key, label]) => ({ key, label })), theme(), ({ key }) => setTheme(key)),
    colourPicker(),
    el('p', { class: 'small muted' }, 'On this device only. Automatic follows your phone.'));
}

export async function render(root, ctx) {
  const vehicle = await get('vehicles', DEFAULT_VEHICLE_ID);
  const estimate = estimateOdometer(await loadReadings(), new Date());
  const lastBackup = await getSetting(LAST_BACKUP_KEY);
  const waiting = (await inboxPhotos()).length;
  const cloud = await cloudStatus();

  // Draws the screen again after an action, with a one-line message at the top.
  async function reload(message) {
    notice = message;
    await redraw(root, (box) => render(box, ctx));
    // The message is at the top of the screen, so go there to see it.
    if (message) document.getElementById('scroller').scrollTop = 0;
  }

  // ----- odometer update -----
  const odometer = numberInput('odo-update', 'numeric', estimate ? estimate.last.odometer : '', { big: true });
  const odoProblem = el('div', { class: 'small problem', role: 'alert' });
  // The same gentle warning the Fill-up form gives for a reading that went
  // down or jumped a long way. (The same reading again is fine here: a car
  // that has not moved is worth knowing about.)
  const odoHint = el('div', { class: 'small hint', role: 'status' });
  odometer.addEventListener('input', () => {
    const value = parseNumber(odometer.value);
    const doubt = odometerDoubt(value, estimate && estimate.last);
    const last = estimate && `the last reading (${fmtMiles(estimate.last.odometer)})`;
    odoHint.textContent =
      doubt === 'lower' ? `That is lower than ${last}. Save anyway if it is right.` :
      doubt === 'far' ? `That is ${fmtMiles(value - estimate.last.odometer)} mi more than ${last}. Save anyway if it is right.` :
      '';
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
    // A reading has no screen of its own to delete it from, so Undo is the way back.
    await withUndo(`Saved ${fmtMiles(value)} mi`,
      () => save('odometerReadings', { date: new Date().toISOString(), odometer: value }));
    play('save');
    await reload();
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
        `${c.fillups} fill-ups, ${c.services} services, ${c.problems} problems, ${c.odometerReadings} odometer updates, ` +
        `${c.scheduleItems} schedule items, ${c.photos} photos.`),
      el('p', { class: 'small stale' },
        'Importing replaces everything on this device with this backup. It cannot be undone.'),
      // Replacing is not the whole story while automatic sync is on: the next
      // sync merges the synced copy back in, and its newer entries win.
      cloud.on && el('p', { class: 'small stale' },
        'Automatic sync is on, so anything newer in the synced copy (entries and deletions) ' +
        'will come back at the next sync.'),
      el('div', { class: 'button-row' },
        el('button', { type: 'button', class: 'plain', onclick: () => importArea.replaceChildren() }, 'Cancel'),
        confirmButton('Replace everything', async () => {
          await restoreBackup(backup);
          await reload('Backup restored.');
        })));
  });

  // ----- automatic sync -----
  const token = el('input', {
    type: 'password', id: 'cloud-token', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
  });
  const cloudProblem = el('div', { class: 'small problem', role: 'alert' }, cloud.problem ?? '');
  // "Working on it" messages go here, in grey. The red line is for problems only.
  const cloudBusy = el('div', { class: 'small muted', role: 'status' });

  async function startCloud(event) {
    event.preventDefault();
    if (!token.value.trim()) {
      cloudProblem.textContent = 'Paste the access token first.';
      token.focus();
      return;
    }
    cloudProblem.textContent = '';
    cloudBusy.textContent = 'Checking with GitHub…';
    const result = await turnOn(token.value);
    cloudBusy.textContent = '';
    if (result.refused || result.forbidden) {
      // GitHub would not take the token, so sync was left off. Say why, here.
      cloudProblem.textContent = result.error;
    } else if (result.ok) {
      await reload('Automatic sync is on.');
    } else if (result.offline) {
      await reload('Automatic sync is on. It will start when there is a connection.');
    } else {
      // The token was accepted but something else went wrong. Sync is on and
      // will try again; the card is redrawn to show that, with the problem.
      await reload('Automatic sync is on, but the first sync did not finish.');
    }
  }

  async function syncByButton() {
    cloudProblem.textContent = '';
    cloudBusy.textContent = 'Syncing…';
    const result = await syncNow();
    cloudBusy.textContent = '';
    if (result.ok) await reload('Synced.');
    else if (result.offline) cloudProblem.textContent = 'No connection right now. It will sync when there is one.';
    else cloudProblem.textContent = result.error ?? 'Sync did not run.';
  }

  const syncedLine = cloud.lastSyncAt
    ? `Last synced: ${fmtDate(cloud.lastSyncAt)}, ` +
      new Date(cloud.lastSyncAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + '.'
    : 'Not synced yet.';

  const cloudCard = cloud.on
    ? el('div', { class: 'card' },
        heading('sync', 'teal', 'Automatic sync'),
        el('p', { class: 'small muted' }, `On. ${syncedLine} Photos and the car's papers are not included.`),
        cloudProblem,
        // A token cannot be swapped while sync is on, so say how to do it.
        cloud.problem && el('p', { class: 'small muted' },
          'If the token has expired, tap "Turn off", then turn sync on again with a new one. Nothing on this device is lost.'),
        cloudBusy,
        el('div', { class: 'button-row' },
          confirmButton('Turn off', async () => { await turnOff(); await reload('Automatic sync is off on this device.'); }),
          el('button', { type: 'button', class: 'outline', onclick: syncByButton }, 'Sync now')))
    : el('form', { class: 'card', onsubmit: once(startCloud), novalidate: true },
        heading('sync', 'teal', 'Automatic sync'),
        el('p', { class: 'small muted' },
          'Keeps this device and your other one in step through a secret file (a "gist") on your GitHub account. ',
          'Secret means unlisted: nobody can find it, but anyone given its exact link could read it. ',
          'Create an access token at github.com/settings/tokens (classic token, with only "gist" ticked) ',
          'and paste it here on each device.'),
        field('Access token', token),
        cloudProblem,
        cloudBusy,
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
    await reload(`Received. ${result.summary}`);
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
    if (how === 'shared') await reload('Sync file sent. Open it with "Receive" on the other device.');
    if (how === 'downloaded') {
      await reload('Sync file saved to your downloads. Get it to the other device, then use "Receive" there.');
    }
  }

  const action = (label, detail, onclick) =>
    el('li', {}, el('button', { type: 'button', class: 'row-button', onclick }, label,
      el('div', { class: 'small muted' }, detail)));

  // A row that leads to another screen: its coloured circle, the words, and
  // a count if there is one. The small arrow is added by styles.css.
  const goTo = (href, icon, label, detail, count = 0) =>
    el('li', {}, el('a', { href, class: 'nav-row' },
      icon,
      el('div', {}, label, el('div', { class: 'small muted' }, detail)),
      count > 0 && el('span', { class: 'count-pill' }, String(count))));

  // Straight after a reading the estimate is that reading, so it is only said once.
  const estimateDiffers = estimate && fmtMiles(estimate.odometer) !== fmtMiles(estimate.last.odometer);

  if (notice) root.append(el('div', { class: 'card flash', role: 'status' }, el('strong', {}, notice)));
  notice = null;

  root.append(

    el('form', { class: 'card', onsubmit: once(saveReading), novalidate: true },
      heading('gauge', 'blue', 'Update odometer'),
      el('p', { class: 'small muted' },
        estimate
          ? `Last reading ${fmtMiles(estimate.last.odometer)} on ${fmtDate(estimate.last.date)}.` +
            (estimateDiffers ? ` Estimated now: about ${fmtMiles(estimate.odometer)}.` : '')
          : 'No reading yet.',
        ' Even one update a month keeps the due dates sensible.'),
      field('Odometer', odometer, 'mi'),
      odoHint,
      odoProblem,
      el('button', { type: 'submit', class: 'wide' }, 'Save reading')),

    // The other screens that have no tab of their own.
    el('div', { class: 'card' },
      el('ul', { class: 'history tiled' },
        goTo('#car', tile('paper', 'blue'), 'Car details',
          'Tyre pressures, oil, VIN, insurance'),
        goTo('#schedule', tile('calendar', 'orange'), 'Maintenance schedule',
          'Intervals, when each was last done, add your own'),
        goTo('#setup', tile('checklist', 'green'), 'Go through setup again',
          'Tick off what you know has been done, all on one screen'),
        goTo('#inbox', tile('camera', 'purple'), 'Photo inbox',
          waiting === 0 ? 'Nothing waiting'
            : `${waiting} ${waiting === 1 ? 'photo' : 'photos'} waiting to be entered`,
          waiting))),

    appearanceCard(),

    el('div', { class: 'card' },
      heading('bell', 'red', 'Reminders'),
      el('ul', { class: 'history' },
        action('Monthly odometer nudge',
          'Adds a repeating "Update Volvo odometer" event to your calendar, on the 1st of each month. Only needed once.',
          () => downloadFile('volvo-odometer-nudge.ics', monthlyNudge(new Date()), 'text/calendar'))),
      el('p', { class: 'small muted' },
        'Reminders for individual items are on the Due screen: tap the calendar at the end of a row.')),

    el('div', { class: 'card' },
      heading('speaker', 'pink', 'Sounds'),
      checkRow(sounds, 'Play a sound when something is saved or deleted'),
      el('p', { class: 'small muted' },
        'On this device only. A phone set to silent stays silent.')),

    cloudCard,

    fold('Sync by hand', tile('swap', 'grey'),
      el('p', { class: 'small muted' },
        'Send from one device, receive on the other. The two logbooks are merged, so nothing is lost on either side. ',
        'To bring both fully up to date, do it once in each direction.'),
      el('ul', { class: 'history' },
        action('Send', 'Makes a sync file to pass to the other device', send),
        action('Receive', 'Pick a sync file from the other device and merge it in', () => syncInput.click())),
      checkRow(withPhotos, 'Include photos when sending (bigger file)'),
      syncInput,
      syncProblem),

    fold('Backup and export', tile('tray', 'indigo'),
      el('p', { class: 'small muted' },
        cloud.on
          ? 'Automatic sync keeps a copy in your private GitHub file, without photos or the car\'s papers. A backup file has everything. '
          : 'Your data lives only in this browser on this device. ',
        lastBackup ? `Last backup or sync sent: ${fmtDate(lastBackup)}.` : 'No backup made yet.'),
      el('ul', { class: 'history' },
        action('Export everything', 'One backup file with all your data',
          async () => { await exportEverything(); await reload('Backup file saved. Keep it somewhere off this device.'); }),
        action('Export fill-ups as CSV', 'For a spreadsheet', exportFillupsCsv),
        action('Export services as CSV', 'For a spreadsheet', exportServicesCsv),
        action('Import a backup', 'Replaces everything on this device', () => fileInput.click())),
      fileInput,
      importArea),

    // So you can tell whether this device has picked up the latest update.
    // Tapping it opens the list of what changed.
    el('p', { class: 'small muted version' }, `${vehicle.year} ${vehicle.name} · `,
      el('a', { href: '#news' }, `Version ${VERSION}, ${fmtDate(RELEASED + 'T12:00:00')}`))
  );
}
