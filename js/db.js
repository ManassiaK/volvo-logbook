// db.js: the only file that talks to the browser's built-in database (IndexedDB).
//
// IndexedDB's own API is clumsy (lots of callbacks), so this file wraps it in
// a handful of simple functions. Every other file calls these and never
// touches IndexedDB directly:
//
//   getAll('fillups')            -> list of records (deleted ones hidden)
//   get('fillups', id)           -> one record, or undefined
//   save('fillups', {...})       -> adds or updates; fills in id and timestamps
//   remove('fillups', id)        -> marks as deleted (see below)
//   getSetting(key, fallback)    -> a stored setting
//   setSetting(key, value)
//
// Deleting does not erase a record. It sets `deletedAt` and hides it. That way
// the deletion can be passed to the other device during a sync; if the record
// simply vanished, the other device would just add it back.

import { stampAfter } from './sync.js';

const DB_NAME = 'volvo-logbook';
// Goes up by one when a store is added below, which is what makes the browser
// run "onupgradeneeded" and create it. It must never go back down: a browser
// refuses to open a database with a lower number than the one it has.
//   2  added "problems"
//   3  added "carDetails"
const DB_VERSION = 3;

// One "store" is like one table in a spreadsheet workbook.
export const STORES = [
  'vehicles',
  'fillups',
  'odometerReadings',
  'scheduleItems',
  'services',
  'problems',
  'carDetails',
  'photos',
  'settings',
];

// The one car gets a fixed id rather than a random one. If the phone and the
// desktop each invented their own, a sync would end up with two cars.
export const DEFAULT_VEHICLE_ID = 'vehicle-1';

let dbPromise = null;

// Automatic sync wants to know when something has been saved, so it can
// upload it. It registers a function here, and save() calls it.
let changeListener = null;
export function onChange(listener) {
  changeListener = listener;
}

// The tab badges (js/badges.js) recount whenever anything at all is written:
// a save on this device, or entries arriving from the other one. They register
// a function here, and every function below that writes calls it afterwards.
let writeListener = null;
export function onWrite(listener) {
  writeListener = listener;
}
function wrote() {
  if (writeListener) writeListener();
}

// The database cannot gain a store while another tab still has it open. The
// browser waits for that tab to close, and app.js registers a function here
// to say so, or the app would just look stuck.
let blockedListener = null;
export function onBlocked(listener) {
  blockedListener = listener;
}

/** Opens the database, creating any stores it does not have yet. */
export function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      // Runs only when the database is new or DB_VERSION has gone up.
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) {
            // Settings are looked up by their name ("key"); everything else by id.
            db.createObjectStore(name, { keyPath: name === 'settings' ? 'key' : 'id' });
          }
        }
      };
      request.onblocked = () => { if (blockedListener) blockedListener(); };
      request.onsuccess = () => {
        // The browser may close the database by itself, as an iPhone does to
        // an app left in the background for long. Forget it, so that the next
        // thing asked for opens it again.
        request.result.onclose = forgetDb;
        resolve(request.result);
      };
      request.onerror = () => { forgetDb(); reject(request.error); };
    });
  }
  return dbPromise;
}

function forgetDb() {
  dbPromise = null;
}

/**
 * Runs `work` in one transaction: everything it does is saved, or none of it.
 *   stores  the name of a store, or a list of them
 *   work    is given the transaction, and returns a function that gives the
 *           result once everything is truly on disk
 */
async function inTransaction(stores, mode, work) {
  let tx;
  try {
    tx = (await openDb()).transaction(stores, mode);
  } catch {
    // The database was closed behind our back (see openDb). Open it afresh.
    forgetDb();
    tx = (await openDb()).transaction(stores, mode);
  }
  return new Promise((resolve, reject) => {
    let result;
    tx.oncomplete = () => resolve(result());
    // A step that fails takes the whole transaction with it, and ends here too.
    tx.onabort = () => reject(tx.error ?? new Error('The storage did not answer.'));
    try {
      result = work(tx);
    } catch (err) {
      // What was asked for so far would still be saved, so call it off.
      reject(err);
      tx.abort();
    }
  });
}

/**
 * Runs one database operation and returns its result as a Promise.
 * `work` receives the store and returns an IndexedDB request.
 */
function run(storeName, mode, work) {
  return inTransaction(storeName, mode, (tx) => {
    const request = work(tx.objectStore(storeName));
    return () => request.result;
  });
}

/** A random id that will never clash between devices. */
export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // Fallback for pages not served over HTTPS (e.g. testing over home wifi).
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** All records in a store. Deleted ones are hidden unless you ask for them. */
export async function getAll(storeName, { includeDeleted = false } = {}) {
  const all = await run(storeName, 'readonly', (store) => store.getAll());
  return includeDeleted ? all : all.filter((r) => !r.deletedAt);
}

/** One record by id (or by key, for settings). */
export function get(storeName, id) {
  return run(storeName, 'readonly', (store) => store.get(id));
}

// ---------- noting changes, so that they can be undone (see undo.js) ----------

// While recordChanges() is running something, this holds what each record it
// touches looked like beforehand. The rest of the time it is null.
let journal = null;

/**
 * Runs `work` and returns { result, changes }. `changes` has one entry for
 * each record that was saved or deleted along the way, ready for undoChanges().
 * Settings are not noted: none of the things that can be undone touch them.
 */
export async function recordChanges(work) {
  const notes = new Map();
  journal = notes;
  try {
    const result = await work();
    return { result, changes: [...notes.values()] };
  } finally {
    journal = null;
  }
}

async function noteChange(notes, storeName, record) {
  const name = `${storeName}/${record.id}`;
  const noted = notes.get(name);
  if (noted) { // changed twice in one go: what matters is how it was at the start
    noted.writtenAt = record.updatedAt;
    return;
  }
  const before = (await get(storeName, record.id)) ?? null;
  // Deleting a photo throws its picture away, so take a real copy of it. What
  // the database hands out may only be a pointer to the stored one.
  if (before && before.blob) {
    try {
      before.blob = new Blob([await before.blob.arrayBuffer()], { type: before.blob.type });
    } catch { /* unreadable; keep what there is */ }
  }
  notes.set(name, { storeName, id: record.id, before, writtenAt: record.updatedAt });
}

/**
 * Puts every record in `changes` back as it was. Each counts as a new change,
 * so an undo also reaches the other device, even if the deletion got there first.
 *
 * If any of them has been changed again in the meantime (here or by a sync),
 * nothing is touched, rather than undoing that too. Returns true if undone.
 */
export async function undoChanges(changes) {
  const current = [];
  for (const change of changes) {
    const now = await get(change.storeName, change.id);
    if (!now || now.updatedAt !== change.writtenAt) return false;
    current.push(now);
  }
  for (const [i, { storeName, before }] of changes.entries()) {
    if (before) {
      await save(storeName, before);
    } else {
      // It did not exist before, so it is deleted, along with any picture.
      const picture = 'blob' in current[i] ? { blob: null } : {};
      await save(storeName, { ...current[i], ...picture, deletedAt: new Date().toISOString() });
    }
  }
  return true;
}

/**
 * Adds a new record or updates an existing one, and returns the saved copy.
 * Fills in the housekeeping fields so callers never have to think about them.
 */
export async function save(storeName, record) {
  const now = new Date();
  const id = storeName === 'settings' ? record.key : record.id;
  const replaced = id ? await get(storeName, id) : null;
  const saved = {
    vehicleId: DEFAULT_VEHICLE_ID,
    createdAt: now.toISOString(),
    deletedAt: null,
    ...record,
    updatedAt: stampAfter(replaced?.updatedAt, now),
  };
  if (storeName !== 'settings' && !saved.id) saved.id = newId();
  if (journal && storeName !== 'settings') await noteChange(journal, storeName, saved);
  await run(storeName, 'readwrite', (store) => store.put(saved));
  // Device-only settings ("local:...") are never synced, so they are not news.
  const deviceOnly = storeName === 'settings' && String(saved.key).startsWith('local:');
  if (changeListener && !deviceOnly && storeName !== 'photos') changeListener();
  wrote();
  return saved;
}

/**
 * Writes a record exactly as given, without touching its timestamps.
 * Only sync and import use this, because they must keep the original times.
 */
export async function putRaw(storeName, record) {
  const result = await run(storeName, 'readwrite', (store) => store.put(record));
  wrote();
  return result;
}

/** Marks a record as deleted. */
export async function remove(storeName, id) {
  const existing = await get(storeName, id);
  if (!existing || existing.deletedAt) return;
  await save(storeName, { ...existing, deletedAt: new Date().toISOString() });
}

export async function getSetting(key, fallback = null) {
  const row = await get('settings', key);
  return row && !row.deletedAt ? row.value : fallback;
}

export function setSetting(key, value) {
  return save('settings', { key, value });
}

/** Makes sure the car itself exists in the database. Safe to call every start. */
export async function ensureVehicle() {
  const existing = await get('vehicles', DEFAULT_VEHICLE_ID);
  if (existing) return existing;
  return save('vehicles', {
    id: DEFAULT_VEHICLE_ID,
    name: 'Volvo S60 T5',
    year: 2013,
    model: 'S60 T5',
    notes: '',
  });
}

/**
 * Writes many records across several stores, exactly as given, in one
 * transaction: either all of them are saved or none are. Nothing is removed.
 * Used by sync. `data` is { storeName: [records] }.
 *
 * `unlessChangedSince` (same shape as `data`) is how the records looked when
 * the merge was worked out. A record that has been saved again since then
 * (a save on this device a moment ago) is not overwritten but skipped.
 * Returns { skipped }, the number left alone that way.
 */
export async function putMany(data, { unlessChangedSince = null } = {}) {
  const result = await inTransaction(STORES, 'readwrite', (tx) => {
    let skipped = 0;
    for (const name of STORES) {
      const store = tx.objectStore(name);
      const keyOf = (record) => record[store.keyPath];
      const was = new Map((unlessChangedSince?.[name] || []).map((record) => [keyOf(record), record]));
      for (const record of data[name] || []) {
        if (!unlessChangedSince) {
          store.put(record);
          continue;
        }
        // Read it again inside this same transaction, so nothing can slip
        // in between the look and the write.
        const request = store.get(keyOf(record));
        request.onsuccess = () => {
          const then = was.get(keyOf(record))?.updatedAt ?? null;
          const now = request.result?.updatedAt ?? null;
          if (now === then) store.put(record);
          else skipped += 1;
        };
      }
    }
    return () => ({ skipped });
  });
  wrote();
  return result;
}

/**
 * Empties every store and fills it from `data` ({ storeName: [records] }).
 * It all happens in one transaction: if anything fails part-way, the
 * database is left exactly as it was. Used only by Import.
 */
export async function replaceEverything(data) {
  await inTransaction(STORES, 'readwrite', (tx) => {
    for (const name of STORES) {
      const store = tx.objectStore(name);
      store.clear();
      for (const record of data[name] || []) store.put(record);
    }
    return () => {};
  });
  wrote();
}
