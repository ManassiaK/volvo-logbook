// backup.js: saving files out of the app and reading a backup back in.
// The file shapes themselves are defined (and tested) in exportformat.js
// and ics.js; this file connects them to the database and the browser.

import { STORES, getAll, setSetting, replaceEverything, putMany, ensureVehicle } from './db.js';
import { seedSchedule } from './maintenance.js';
import { buildBackup, readBackup, fillupsCsv, servicesCsv } from './exportformat.js';
import { mergeAll, syncStores, syncSummary, LOCAL_PREFIX } from './sync.js';

// Settings whose key starts with "local:" describe this device only (such as
// when it was last backed up) and are never copied to another device.
export const LAST_BACKUP_KEY = 'local:lastBackupAt';
// The same, but only for a file with everything in it. Automatic sync counts
// as a backup of the logbook, yet it leaves out photos and the car's papers,
// so for those only this date says whether there is a copy (see Summary).
export const LAST_EXPORT_KEY = 'local:lastExportAt';

async function noteCopyMade({ whole }) {
  const now = new Date().toISOString();
  await setSetting(LAST_BACKUP_KEY, now);
  if (whole) await setSetting(LAST_EXPORT_KEY, now);
}

/** Hands a file to the browser to save, as if it had been downloaded. */
export function downloadFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Today's date for use in a file name: 2026-12-03 */
function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// A backup file is text, and a picture is not. So on the way out each photo
// is rewritten as a long string of letters (a "data URL"), and on the way
// back in it is turned into a picture again.
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function photosToText(photos) {
  return Promise.all(photos.map(async ({ blob, ...rest }) =>
    ({ ...rest, data: blob ? await blobToDataUrl(blob) : null })));
}

async function photosFromText(photos) {
  return Promise.all(photos.map(async ({ data, ...rest }) => {
    const isPicture = typeof data === 'string' && data.startsWith('data:image/');
    return { ...rest, blob: isPicture ? await (await fetch(data)).blob() : null };
  }));
}

/** Every record on this device, deleted ones included. */
async function readEverything() {
  const stores = {};
  for (const name of STORES) stores[name] = await getAll(name, { includeDeleted: true });
  return stores;
}

/** Saves every record on this device, deleted ones included, to one file. */
export async function exportEverything() {
  const stores = await readEverything();
  stores.photos = await photosToText(stores.photos);
  // Device-only settings stay out of the file. One of them is the access
  // token for automatic sync, which must never end up in a backup.
  stores.settings = stores.settings.filter((row) => !String(row.key).startsWith(LOCAL_PREFIX));
  const text = JSON.stringify(buildBackup(stores, new Date()), null, 2);
  downloadFile(`volvo-logbook-backup-${today()}.json`, text, 'application/json');
  await noteCopyMade({ whole: true });
}

export async function exportFillupsCsv() {
  downloadFile(`volvo-fillups-${today()}.csv`, fillupsCsv(await getAll('fillups')), 'text/csv');
}

export async function exportServicesCsv() {
  downloadFile(`volvo-services-${today()}.csv`, servicesCsv(await getAll('services')), 'text/csv');
}

/** Reads a picked file and checks it, without changing anything yet. */
export async function checkBackupFile(file) {
  let text;
  try {
    text = await file.text();
  } catch {
    return { ok: false, error: 'That file could not be opened. If it is in iCloud or on a drive, download it first.' };
  }
  const backup = readBackup(text, STORES);
  if (!backup.ok) return backup;
  try {
    backup.stores.photos = await photosFromText(backup.stores.photos);
  } catch {
    return { ok: false, error: 'That backup is damaged (a photo in it cannot be read).' };
  }
  return backup;
}

/**
 * Replaces everything on this device with the contents of a checked backup.
 * This is the only place in the app that wipes data.
 */
export async function restoreBackup(backup) {
  // This device's own settings (such as automatic sync) survive the restore.
  const isLocal = (row) => String(row.key).startsWith(LOCAL_PREFIX);
  const mine = (await getAll('settings', { includeDeleted: true })).filter(isLocal);
  await replaceEverything({
    ...backup.stores,
    settings: [...backup.stores.settings.filter((row) => !isLocal(row)), ...mine],
  });
  // An old or partial backup might lack the car or the schedule; put them back.
  await ensureVehicle();
  await seedSchedule();
  await noteCopyMade({ whole: true }); // the file it came from
}

// ---------- sync with the other device ----------

/**
 * Makes a sync file and hands it over: to the phone's share sheet where the
 * browser allows that, otherwise as an ordinary download.
 * Photos make the file much bigger, so they only go along when asked for.
 * Returns 'shared', 'downloaded' or 'cancelled'.
 */
export async function sendSync({ includePhotos = false } = {}) {
  const stores = syncStores(await readEverything(), { includePhotos, includePrivate: true });
  stores.photos = await photosToText(stores.photos);
  const text = JSON.stringify(buildBackup(stores, new Date(), 'sync'));
  const name = `volvo-logbook-sync-${today()}`;

  // Browsers only let certain kinds of file into the share sheet. Some refuse
  // .json but accept plain text, so offer it both ways before giving up.
  // Receive reads either, because it looks at the contents, not the name.
  const candidates = [
    new File([text], `${name}.json`, { type: 'application/json' }),
    new File([text], `${name}.txt`, { type: 'text/plain' }),
  ];
  const shareable = navigator.canShare && candidates.find((file) => navigator.canShare({ files: [file] }));

  let how = 'downloaded';
  if (shareable) {
    try {
      await navigator.share({ files: [shareable], title: 'Volvo Logbook sync' });
      how = 'shared';
    } catch (err) {
      if (err.name === 'AbortError') return 'cancelled'; // the share sheet was closed
      downloadFile(`${name}.json`, text, 'application/json');
    }
  } else {
    downloadFile(`${name}.json`, text, 'application/json');
  }
  // A copy now exists off this device, which is what a backup is.
  await noteCopyMade({ whole: includePhotos });
  return how;
}

/**
 * Merges a sync file (or a full backup) into this device. Nothing here is
 * ever removed; see sync.js for the rules. Returns { ok, summary } or
 * { ok: false, error }.
 */
export async function receiveSync(file) {
  const incoming = await checkBackupFile(file);
  if (!incoming.ok) return incoming;
  const { writes, tallies } = mergeAll(await readEverything(), incoming.stores, STORES);
  await putMany(writes);
  return { ok: true, summary: syncSummary(tallies) };
}
