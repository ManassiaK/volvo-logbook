// exportformat.js: the shape of the files the app writes and reads.
//   - the backup file (everything, as JSON)
//   - spreadsheet files (CSV) for fill-ups and services
//
// Pure text in, text out; tested in tests/export.test.js. The code that
// actually reads the database and saves files is in backup.js.

import { mpgByFillup, pricePerGallon, sortByDate } from './calc.js';

export const BACKUP_APP = 'volvo-logbook';
export const BACKUP_VERSION = 1;

/**
 * Wraps the contents of every store into one object ready to be saved as JSON.
 * `stores` is { fillups: [...], services: [...], ... } and includes deleted
 * records, so a restore is an exact copy.
 */
export function buildBackup(stores, now, kind = 'backup') {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    kind, // 'backup' is a full copy; 'sync' is made for merging and leaves some things out
    exportedAt: new Date(now).toISOString(),
    stores,
  };
}

/**
 * Checks the text of a file someone picked and reads it as a backup.
 * Returns { ok: true, kind, stores, exportedAt, counts } or { ok: false, error }.
 * `counts` is how many live (not deleted) records each store holds.
 */
export function readBackup(text, storeNames) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file is not a Volvo Logbook backup (it is not valid JSON).' };
  }
  if (!data || data.app !== BACKUP_APP || typeof data.stores !== 'object' || data.stores === null) {
    return { ok: false, error: 'That file is not a Volvo Logbook backup.' };
  }
  if (!(data.version <= BACKUP_VERSION)) {
    return { ok: false, error: 'That backup was made by a newer version of the app. Update this device first.' };
  }

  const stores = {};
  const counts = {};
  for (const name of storeNames) {
    const rows = data.stores[name] ?? [];
    const keyField = name === 'settings' ? 'key' : 'id';
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object' || !r[keyField])) {
      return { ok: false, error: `That backup is damaged (the "${name}" section cannot be read).` };
    }
    stores[name] = rows;
    counts[name] = rows.filter((r) => !r.deletedAt).length;
  }
  return { ok: true, kind: data.kind === 'sync' ? 'sync' : 'backup', stores, exportedAt: data.exportedAt ?? null, counts };
}

// ---------- CSV ----------

/** One value made safe for a CSV cell. */
export function csvCell(value) {
  if (value == null) return '';
  let text = String(value);
  // A spreadsheet runs any text cell starting with = + - or @ as a formula.
  // A leading apostrophe makes it plain text. Real numbers are left alone.
  if (typeof value === 'string' && /^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csv(headers, rows) {
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** "2026-12-03 14:05" in local time, which spreadsheets read as a date. */
function localStamp(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const round = (n, places) => (n == null ? null : Number(n.toFixed(places)));

export function fillupsCsv(fillups) {
  const mpg = mpgByFillup(fillups);
  return csv(
    ['date', 'odometer', 'gallons', 'total_cost', 'price_per_gallon', 'mpg', 'partial_fill', 'missed_previous'],
    sortByDate(fillups).map((f) => [
      localStamp(f.date), f.odometer, f.gallons, f.totalCost,
      round(pricePerGallon(f.totalCost, f.gallons), 3),
      round(mpg.get(f.id) ?? null, 1),
      f.isPartial ? 'yes' : 'no',
      f.missedPrevious ? 'yes' : 'no',
    ])
  );
}

export function servicesCsv(services) {
  return csv(
    ['date', 'odometer', 'title', 'kind', 'cost', 'done_by', 'notes', 'odometer_estimated'],
    sortByDate(services).map((s) => [
      localStamp(s.date).slice(0, 10), s.odometer, s.title, s.kind, s.cost, s.doneBy, s.notes,
      s.odometerEstimated ? 'yes' : 'no',
    ])
  );
}
