// Tests for js/db.js: what is saved is really saved, whole or not at all, and
// can be put back. The database here is a pretend one (helpers/database.js).

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { database } from './helpers/database.js';
import {
  STORES, get, getAll, save, remove, putRaw, putMany, replaceEverything, getSetting, setSetting,
  ensureVehicle, recordChanges, undoChanges, onChange, onWrite, onBlocked, newId,
} from '../js/db.js';

beforeEach(() => {
  database.wipe();
  onChange(null);
  onWrite(null);
});

const LATER = '2099-01-01T00:00:00.000Z'; // stamped by a device whose clock runs far ahead

// ---------- saving and reading ----------

test('save fills in the id and the times, and hands back what it stored', async () => {
  const saved = await save('fillups', { odometer: 1000 });
  assert.match(saved.id, /^[0-9a-f-]{36}$/);
  assert.equal(saved.deletedAt, null);
  assert.equal(saved.vehicleId, 'vehicle-1');
  assert.equal(saved.createdAt, saved.updatedAt);
  assert.deepEqual(await get('fillups', saved.id), saved);
});

test('an edit keeps the id and the day it was made, and always gets a later time', async () => {
  const first = await save('fillups', { id: 'a', odometer: 1 });
  const second = await save('fillups', { ...first, odometer: 2 });
  assert.equal(second.createdAt, first.createdAt);
  assert.ok(second.updatedAt > first.updatedAt); // even within the same thousandth of a second
  assert.equal((await getAll('fillups')).length, 1);

  await putRaw('fillups', { ...second, updatedAt: LATER });
  assert.ok((await save('fillups', second)).updatedAt > LATER);
});

test('a deleted record is hidden, but kept so that the deletion can sync', async () => {
  const { id } = await save('fillups', { odometer: 1 });
  await remove('fillups', id);
  assert.deepEqual(await getAll('fillups'), []);
  const [kept] = await getAll('fillups', { includeDeleted: true });
  assert.ok(kept.deletedAt);
  await remove('fillups', id); // a second time changes nothing
  await remove('fillups', 'never-was');
  assert.deepEqual(database.records('fillups'), [kept]);
});

test('settings come back by name, with a fallback for one never set', async () => {
  assert.equal(await getSetting('colour'), null);
  assert.equal(await getSetting('colour', 'blue'), 'blue');
  await setSetting('colour', false);
  assert.equal(await getSetting('colour', 'blue'), false); // "off" is an answer, not a blank
});

test('the car is made once, and an edited one is left alone', async () => {
  const car = await ensureVehicle();
  assert.equal(car.id, 'vehicle-1');
  await save('vehicles', { ...car, name: 'Mine' });
  assert.equal((await ensureVehicle()).name, 'Mine');
});

test('every new id is different and shaped alike, with or without the browser\'s own maker of them', (t) => {
  const shape = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.match(newId(), shape);
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true }); // as over plain http
  t.after(() => { delete crypto.randomUUID; });
  const [a, b] = [newId(), newId()];
  assert.match(a, shape);
  assert.notEqual(a, b);
});

// ---------- all or nothing ----------

test('putMany writes records exactly as given, across stores', async () => {
  const fillup = { id: 'f', updatedAt: LATER, deletedAt: null };
  const setting = { key: 'k', value: 1, updatedAt: LATER };
  assert.deepEqual(await putMany({ fillups: [fillup], settings: [setting] }), { skipped: 0 });
  assert.deepEqual(database.records('fillups'), [fillup]);
  assert.deepEqual(database.records('settings'), [setting]);
});

test('if one write in a batch is refused, none of them are kept', async () => {
  await save('fillups', { id: 'old', odometer: 1 });
  const before = database.records('fillups');
  database.failOn = (store) => store === 'services';
  const batch = { fillups: [{ id: 'new' }], services: [{ id: 's' }] };
  await assert.rejects(putMany(batch), /disk is full/);
  assert.deepEqual(database.records('fillups'), before);
  // Import wipes everything first, so there it matters most.
  await assert.rejects(replaceEverything(batch), /disk is full/);
  assert.deepEqual(database.records('fillups'), before);
});

test('a record the database cannot take calls the whole batch off', async () => {
  await assert.rejects(putMany({ fillups: [{ id: 'fine' }, { odometer: 5 }] }), /no id/);
  assert.deepEqual(await getAll('fillups'), []);
});

test('replaceEverything leaves only what it was given', async () => {
  for (const name of ['fillups', 'problems']) await save(name, { id: 'old' });
  await replaceEverything({ fillups: [{ id: 'new' }] });
  assert.deepEqual((await getAll('fillups')).map((r) => r.id), ['new']);
  assert.deepEqual(await getAll('problems'), []);
});

test('a sync does not overwrite what was saved here while it was being worked out', async () => {
  const [a, b] = [await save('fillups', { id: 'a', v: 1 }), await save('fillups', { id: 'b', v: 1 })];
  const before = { fillups: [a, b] };
  await save('fillups', { ...a, v: 'typed just now' });
  await save('fillups', { id: 'c', v: 'typed just now' }); // was not there at all before
  const theirs = ['a', 'b', 'c'].map((id) => ({ id, v: 'theirs', updatedAt: LATER }));
  assert.deepEqual(await putMany({ fillups: theirs }, { unlessChangedSince: before }), { skipped: 2 });
  const now = Object.fromEntries((await getAll('fillups')).map((r) => [r.id, r.v]));
  assert.deepEqual(now, { a: 'typed just now', b: 'theirs', c: 'typed just now' });
});

// ---------- opening it ----------

test('a database from an earlier version gains the new stores and keeps its records', async () => {
  database.leaveOlder(1, { fillups: [{ id: 'old', odometer: 5 }], settings: [{ key: 'setupDone', value: true }] });
  assert.equal((await getAll('fillups'))[0].odometer, 5);
  assert.equal(await getSetting('setupDone'), true);
  for (const name of STORES) assert.deepEqual(typeof (await getAll(name)).length, 'number');
});

test('a database closed by the phone in the background is opened again by itself', async () => {
  await save('fillups', { id: 'a' });
  const opened = database.opened;
  database.close();
  await save('fillups', { id: 'b' });
  assert.equal((await getAll('fillups')).length, 2);
  assert.equal(database.opened, opened + 1);
});

test('the app is told when another tab is holding up an update', async () => {
  let told = 0;
  onBlocked(() => { told += 1; });
  database.blocked = true;
  await getAll('fillups');
  database.blocked = false;
  assert.equal(told, 1);
});

// ---------- telling the rest of the app ----------

test('automatic sync hears of saves, but not of photos or this device\'s own settings', async () => {
  let news = 0;
  let writes = 0;
  onChange(() => { news += 1; });
  onWrite(() => { writes += 1; });
  await save('fillups', { id: 'a' });
  await remove('fillups', 'a');
  await setSetting('setupDone', true);
  assert.equal(news, 3);
  await save('photos', { id: 'p', blob: null });
  await setSetting('local:sounds', false);
  await putMany({ fillups: [{ id: 'b' }] }); // what a sync brought in is not news to send back
  assert.equal(news, 3);
  assert.equal(writes, 6); // the counts on the tabs want to know about all of it
});

// ---------- taking it back ----------

test('undo puts back an edit, a deletion and a new record, all together', async () => {
  const edited = await save('fillups', { id: 'edited', v: 'before' });
  await save('fillups', { id: 'deleted', v: 'before' });
  const { result, changes } = await recordChanges(async () => {
    await save('fillups', { ...edited, v: 'after' });
    await save('fillups', { ...edited, v: 'after that' }); // twice: it is the start that matters
    await remove('fillups', 'deleted');
    await save('services', { id: 'made' });
    return 'done';
  });
  assert.equal(result, 'done');
  assert.equal(changes.length, 3);
  const gone = await get('fillups', 'deleted');

  assert.equal(await undoChanges(changes), true);
  assert.deepEqual((await getAll('fillups')).map((r) => [r.id, r.v]), [['edited', 'before'], ['deleted', 'before']]);
  assert.deepEqual(await getAll('services'), []);
  // A newer change than the deletion, so it wins on the other device too.
  assert.ok((await get('fillups', 'deleted')).updatedAt > gone.updatedAt);
});

test('undo touches nothing if any of it has been changed again since', async () => {
  const a = await save('fillups', { id: 'a', v: 1 });
  const b = await save('fillups', { id: 'b', v: 1 });
  const { changes } = await recordChanges(async () => {
    await save('fillups', { ...a, v: 2 });
    await save('fillups', { ...b, v: 2 });
  });
  await save('fillups', { ...b, v: 3 });
  assert.equal(await undoChanges(changes), false);
  assert.deepEqual((await getAll('fillups')).map((r) => r.v), [2, 3]);
});

test('undo brings a deleted photo back with its picture, and throws away one that was added', async () => {
  const blob = new Blob(['picture'], { type: 'image/jpeg' });
  const photo = await save('photos', { id: 'old', blob });
  const { changes } = await recordChanges(async () => {
    await save('photos', { ...photo, blob: null, deletedAt: LATER });
    await save('photos', { id: 'new', blob });
  });
  assert.equal(await undoChanges(changes), true);
  const back = await get('photos', 'old');
  assert.equal(await back.blob.text(), 'picture');
  assert.equal(back.blob.type, 'image/jpeg');
  assert.equal((await get('photos', 'new')).blob, null);
  assert.ok((await get('photos', 'new')).deletedAt);
});

test('settings are never part of an undo, and nothing is noted once the work is over', async () => {
  const { changes } = await recordChanges(() => setSetting('setupDone', true));
  assert.deepEqual(changes, []);
  await assert.rejects(recordChanges(async () => { throw new Error('went wrong'); }), /went wrong/);
  const again = await recordChanges(async () => {});
  await save('fillups', { id: 'a' });
  assert.deepEqual(again.changes, []);
});
