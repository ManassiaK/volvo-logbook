// sync.js: the rules for merging another device's logbook into this one.
//
// Pure functions: lists of records in, lists of records out. Nothing here
// touches the database or the screen, so every rule is tested in
// tests/sync.test.js. The code that reads files and saves the result is in
// backup.js.
//
// The rules, in plain terms:
//   - Records are matched by id.
//   - A record only the other device has is added.
//   - A record both devices have: whichever was changed most recently wins.
//   - Deleting counts as a change. So a deleted record stays deleted, unless
//     the other device edited it after the deletion.
//   - Nothing on this device is ever removed by a merge.

import { PAPERS_ID } from './cardetails.js';

// Settings whose key starts with this describe one device only (such as when
// it was last backed up) and never travel.
export const LOCAL_PREFIX = 'local:';

const keyFieldOf = (storeName) => (storeName === 'settings' ? 'key' : 'id');
const time = (iso) => (iso ? Date.parse(iso) : 0);

// A photo record can arrive without its picture (a backup made on a device
// that never had it). If the other side has the same photo with the picture,
// take theirs even though it is no newer.
const isMissingPicture = (ours, theirs) =>
  !ours.deletedAt && !theirs.deletedAt && 'blob' in ours && !ours.blob && Boolean(theirs.blob);

/**
 * The time to stamp on a record being saved. Normally that is now. But two
 * devices' clocks never quite agree, and the later stamp wins a merge: if the
 * copy being replaced came from a device whose clock runs ahead, "now" could
 * be earlier than its stamp, and the next sync would quietly undo the edit.
 * So a save is always stamped later than what it replaces.
 *   replaced  the updatedAt of the copy being replaced, if there is one
 */
export function stampAfter(replaced, now) {
  return new Date(Math.max(+now, time(replaced) + 1 || 0)).toISOString();
}

/**
 * Merges one store. Returns the records that need writing on this device and
 * a tally of what they mean to the user.
 */
export function mergeRecords(local, incoming, keyField = 'id') {
  const mine = new Map(local.map((record) => [record[keyField], record]));
  const toWrite = [];
  const tally = { added: 0, updated: 0, deleted: 0 };

  for (const theirs of incoming) {
    const ours = mine.get(theirs[keyField]);
    if (!ours) {
      toWrite.push(theirs);
      // A record that was created and deleted elsewhere is still stored, so
      // the deletion is remembered, but it is not news worth reporting.
      if (!theirs.deletedAt) tally.added += 1;
    } else if (time(theirs.updatedAt) > time(ours.updatedAt) || isMissingPicture(ours, theirs)) {
      // Theirs may be newer and still lack the picture. Then ours is kept in it.
      toWrite.push(isMissingPicture(theirs, ours) ? { ...theirs, blob: ours.blob } : theirs);
      if (theirs.deletedAt && !ours.deletedAt) tally.deleted += 1;
      else if (!theirs.deletedAt && ours.deletedAt) tally.added += 1; // brought back
      else if (!theirs.deletedAt) tally.updated += 1;
    }
    // Otherwise ours is the same age or newer: keep it.
  }
  return { toWrite, tally };
}

/**
 * After a merge, a schedule item's "last done" can be out of step: one device
 * logged, changed or deleted a service, the other edited the item afterwards
 * (putting it on the calendar is enough) and won. This brings each item back
 * into line with its service records.
 *
 *   services  as they are after the merge, deleted ones included
 *   outdated  the copies of services that lost the merge. An item whose "last
 *             done" is exactly what one of these says got it from there, and
 *             it is no longer true. With no other service to go by, the item
 *             goes back to "unknown", as it does when a service is deleted.
 *
 * The corrected item is stamped just after the latest of the change times
 * rather than "now", so both devices arrive at exactly the same record, and it
 * beats a copy that has not been corrected yet.
 */
export function settleLastDone(items, services, outdated = []) {
  const byId = new Map(services.map((service) => [service.id, service]));
  const newest = new Map();
  for (const service of services) {
    if (service.deletedAt || !service.scheduleItemId) continue;
    const best = newest.get(service.scheduleItemId);
    if (!best || time(service.date) > time(best.date)) newest.set(service.scheduleItemId, service);
  }
  const fixed = [];
  for (const item of items) {
    if (item.deletedAt) continue;
    const service = newest.get(item.id);
    const cameFrom = outdated.filter((old) => old.scheduleItemId === item.id && !item.historyUnknown &&
      old.date === item.lastDoneDate && (old.odometer ?? null) === (item.lastDoneOdometer ?? null));
    const isNewer = service &&
      (item.historyUnknown || !item.lastDoneDate || time(service.date) > time(item.lastDoneDate));
    if (!isNewer && cameFrom.length === 0) continue;

    const next = service
      ? { lastDoneDate: service.date, lastDoneOdometer: service.odometer ?? null, historyUnknown: false }
      : { lastDoneDate: null, lastDoneOdometer: null, historyUnknown: true };
    if (next.lastDoneDate === item.lastDoneDate && next.lastDoneOdometer === (item.lastDoneOdometer ?? null)) continue;
    const changes = [item, service, ...cameFrom.map((old) => byId.get(old.id))];
    const latest = Math.max(...changes.map((record) => time(record?.updatedAt)));
    fixed.push({ ...item, ...next, updatedAt: new Date(latest + 1).toISOString() });
  }
  return fixed;
}

/** The copies of records that lost a merge: ours or theirs, whichever is not what `merged` has. */
function losers(ours, theirs, merged) {
  return [...ours, ...theirs].filter((record) => merged.get(record.id)?.updatedAt !== record.updatedAt);
}

/** Ids of schedule items that have a service the two sides do not share. */
function itemsWithUnseenServices(ours, theirs) {
  const stamps = (list) => new Map(list.map((s) => [s.id, time(s.updatedAt)]));
  const a = stamps(ours);
  const b = stamps(theirs);
  const ids = new Set();
  for (const service of [...ours, ...theirs]) {
    if (a.get(service.id) !== b.get(service.id)) ids.add(service.scheduleItemId);
  }
  return ids;
}

/**
 * Merges every store. `local` and `incoming` are { storeName: [records] }.
 * Returns { writes: { storeName: [records] }, tallies: { storeName: tally } }.
 */
export function mergeAll(local, incoming, storeNames) {
  const writes = {};
  const tallies = {};
  for (const name of storeNames) {
    let theirs = incoming[name] ?? [];
    if (name === 'settings') theirs = theirs.filter((row) => !String(row.key).startsWith(LOCAL_PREFIX));
    const result = mergeRecords(local[name] ?? [], theirs, keyFieldOf(name));
    writes[name] = result.toWrite;
    tallies[name] = result.tally;
  }

  if (storeNames.includes('scheduleItems') && storeNames.includes('services')) {
    const after = (name) => {
      const merged = new Map((local[name] ?? []).map((r) => [r.id, r]));
      for (const r of writes[name]) merged.set(r.id, r);
      return merged;
    };
    const items = after('scheduleItems');
    // Only items with a service that one side has not seen. If both sides
    // already have the same services, then an item marked "unknown" or given
    // an older date was set that way on purpose, and must be left alone.
    const unseen = itemsWithUnseenServices(local.services ?? [], incoming.services ?? []);
    const candidates = [...items.values()].filter((item) => unseen.has(item.id));
    const services = after('services');
    const outdated = losers(local.services ?? [], incoming.services ?? [], services);
    for (const item of settleLastDone(candidates, [...services.values()], outdated)) {
      items.set(item.id, item);
      writes.scheduleItems = [...writes.scheduleItems.filter((r) => r.id !== item.id), item];
    }
  }
  return { writes, tallies };
}

/**
 * What goes into a sync file: everything except device-only settings. Photos
 * and the car's papers (VIN, plate, insurance) are left out unless asked for.
 * Automatic sync never asks, because its file is only unlisted, not locked.
 */
export function syncStores(stores, { includePhotos = false, includePrivate = false } = {}) {
  const out = {};
  for (const [name, rows] of Object.entries(stores)) {
    if (name === 'photos' && !includePhotos) out[name] = [];
    else if (name === 'carDetails' && !includePrivate) out[name] = rows.filter((row) => row.id !== PAPERS_ID);
    else if (name === 'settings') out[name] = rows.filter((row) => !String(row.key).startsWith(LOCAL_PREFIX));
    else out[name] = rows;
  }
  return out;
}

// The stores worth mentioning in the report, with their singular and plural.
const NAMES = [
  ['fillups', 'fill-up', 'fill-ups'],
  ['services', 'service', 'services'],
  ['problems', 'problem', 'problems'],
  ['odometerReadings', 'odometer update', 'odometer updates'],
  ['scheduleItems', 'schedule item', 'schedule items'],
  ['carDetails', 'car details section', 'car details sections'],
  ['photos', 'photo', 'photos'],
];

/** "4 fill-ups added, 1 service updated." */
export function syncSummary(tallies) {
  const parts = [];
  for (const [store, one, many] of NAMES) {
    const tally = tallies[store];
    if (!tally) continue;
    for (const what of ['added', 'updated', 'deleted']) {
      const n = tally[what];
      if (n) parts.push(`${n} ${n === 1 ? one : many} ${what}`);
    }
  }
  return parts.length ? `${parts.join(', ')}.` : 'Nothing new. This device was already up to date.';
}

/** True if a merge result contains anything at all to write. */
export function hasNews(writes) {
  return Object.values(writes).some((records) => records.length > 0);
}
