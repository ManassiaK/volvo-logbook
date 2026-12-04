// backup.js: saving files out of the app and reading a backup back in.
// The file shapes themselves are defined (and tested) in exportformat.js
// and ics.js; this file connects them to the database and the browser.

import { STORES, getAll, setSetting, replaceEverything, ensureVehicle } from './db.js';
import { seedSchedule } from './maintenance.js';
import { buildBackup, readBackup, fillupsCsv, servicesCsv } from './exportformat.js';

// Settings whose key starts with "local:" describe this device only (such as
// when it was last backed up) and are never copied to another device.
export const LAST_BACKUP_KEY = 'local:lastBackupAt';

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

/** Saves every record on this device, deleted ones included, to one file. */
export async function exportEverything() {
  const stores = {};
  for (const name of STORES) stores[name] = await getAll(name, { includeDeleted: true });
  const text = JSON.stringify(buildBackup(stores, new Date()), null, 2);
  downloadFile(`volvo-logbook-backup-${today()}.json`, text, 'application/json');
  await setSetting(LAST_BACKUP_KEY, new Date().toISOString());
}

export async function exportFillupsCsv() {
  downloadFile(`volvo-fillups-${today()}.csv`, fillupsCsv(await getAll('fillups')), 'text/csv');
}

export async function exportServicesCsv() {
  downloadFile(`volvo-services-${today()}.csv`, servicesCsv(await getAll('services')), 'text/csv');
}

/** Reads a picked file and checks it, without changing anything yet. */
export async function checkBackupFile(file) {
  return readBackup(await file.text(), STORES);
}

/**
 * Replaces everything on this device with the contents of a checked backup.
 * This is the only place in the app that wipes data.
 */
export async function restoreBackup(backup) {
  await replaceEverything(backup.stores);
  // An old or partial backup might lack the car or the schedule; put them back.
  await ensureVehicle();
  await seedSchedule();
  await setSetting(LAST_BACKUP_KEY, new Date().toISOString());
}
