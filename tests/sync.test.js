// Tests for js/sync.js: two devices always end up with the same logbook, and
// nothing is lost on the way. The files and the network are in backup.test.js
// and cloud.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeRecords, mergeAll, settleLastDone, stampAfter, syncStores, syncSummary, hasNews } from '../js/sync.js';

const STORES = ['fillups', 'services', 'scheduleItems', 'settings'];
const day = (d, h = 12) => new Date(2026, 0, d, h).toISOString();
const rec = (id, updated, extra = {}) => ({ id, updatedAt: day(updated), deletedAt: null, ...extra });

/** Applies a merge result the way the database would, for round-trip tests. */
function apply(local, result) {
  const out = {};
  for (const name of STORES) {
    const key = name === 'settings' ? 'key' : 'id';
    const map = new Map((local[name] ?? []).map((r) => [r[key], r]));
    for (const r of result.writes[name]) map.set(r[key], r);
    out[name] = [...map.values()].sort((a, b) => String(a[key]).localeCompare(String(b[key])));
  }
  return out;
}
const sync = (into, from) => apply(into, mergeAll(into, syncStores(from), STORES));

// ---------- one store ----------

test('a record only the other device has is added', () => {
  const { toWrite, tally } = mergeRecords([rec('a', 1)], [rec('b', 2)]);
  assert.deepEqual(toWrite.map((r) => r.id), ['b']);
  assert.deepEqual(tally, { added: 1, updated: 0, deleted: 0 });
});

test('a record only this device has is left alone', () => {
  const { toWrite } = mergeRecords([rec('a', 1)], []);
  assert.deepEqual(toWrite, []);
});

test('when both have it, the later change wins', () => {
  const newer = mergeRecords([rec('a', 1, { v: 'old' })], [rec('a', 2, { v: 'new' })]);
  assert.equal(newer.toWrite[0].v, 'new');
  assert.equal(newer.tally.updated, 1);

  const older = mergeRecords([rec('a', 3, { v: 'mine' })], [rec('a', 2, { v: 'theirs' })]);
  assert.deepEqual(older.toWrite, []);

  const same = mergeRecords([rec('a', 2, { v: 'mine' })], [rec('a', 2, { v: 'theirs' })]);
  assert.deepEqual(same, { toWrite: [], tally: { added: 0, updated: 0, deleted: 0 } });
});

test('a deletion on the other device travels here', () => {
  const { toWrite, tally } = mergeRecords([rec('a', 1)], [rec('a', 2, { deletedAt: day(2) })]);
  assert.ok(toWrite[0].deletedAt);
  assert.deepEqual(tally, { added: 0, updated: 0, deleted: 1 });
});

test('a deleted record stays deleted when the other copy is older', () => {
  const { toWrite } = mergeRecords([rec('a', 3, { deletedAt: day(3) })], [rec('a', 2)]);
  assert.deepEqual(toWrite, []);
});

test('a deleted record comes back if the other device edited it later', () => {
  const { toWrite, tally } = mergeRecords([rec('a', 3, { deletedAt: day(3) })], [rec('a', 4)]);
  assert.equal(toWrite[0].deletedAt, null);
  assert.equal(tally.added, 1);
});

test('a record created and deleted elsewhere is stored but not reported', () => {
  const { toWrite, tally } = mergeRecords([], [rec('a', 2, { deletedAt: day(2) })]);
  assert.equal(toWrite.length, 1);
  assert.deepEqual(tally, { added: 0, updated: 0, deleted: 0 });
});

test('a photo record without its picture takes the picture from the other side', () => {
  const empty = rec('p', 5, { blob: null });
  const full = rec('p', 5, { blob: 'picture' });
  assert.equal(mergeRecords([empty], [full]).toWrite[0].blob, 'picture');
  assert.deepEqual(mergeRecords([full], [empty]).toWrite, []);
  // A deleted photo has no picture on purpose and must not be refilled.
  assert.deepEqual(mergeRecords([{ ...empty, deletedAt: day(5) }], [full]).toWrite, []);
});

test('a newer photo record without its picture does not throw ours away', () => {
  const ours = rec('p', 1, { blob: 'picture' });
  const theirs = rec('p', 5, { blob: null, linkedTo: 'x' });
  const [kept] = mergeRecords([ours], [theirs]).toWrite;
  assert.equal(kept.blob, 'picture');
  assert.equal(kept.linkedTo, 'x');
  // Deleted on the other device: then the picture does go.
  assert.equal(mergeRecords([ours], [{ ...theirs, deletedAt: day(5) }]).toWrite[0].blob, null);
});

test('a save is always stamped later than the copy it replaces, whatever the clocks say', () => {
  const now = new Date(day(5));
  assert.equal(stampAfter(null, now), day(5));
  assert.equal(stampAfter(day(4), now), day(5));
  assert.ok(stampAfter(day(6), now) > day(6)); // the other device's clock runs ahead
  assert.ok(stampAfter(day(5), now) > day(5));
  assert.equal(stampAfter('nonsense', now), day(5));
});

// ---------- everything ----------

test('device-only settings never travel, in either direction', () => {
  const phone = { settings: [
    { key: 'setupDone', value: true, updatedAt: day(2) },
    { key: 'local:lastBackupAt', value: 'phone', updatedAt: day(9) },
  ] };
  const desktop = { settings: [{ key: 'local:lastBackupAt', value: 'desktop', updatedAt: day(1) }] };

  assert.deepEqual(syncStores(phone).settings.map((s) => s.key), ['setupDone']);
  // Even a file that does contain one (a full backup) must not overwrite ours.
  const result = mergeAll(desktop, phone, STORES);
  assert.deepEqual(result.writes.settings.map((s) => s.key), ['setupDone']);
});

test('photos are left out of a sync file unless asked for', () => {
  const stores = { photos: [rec('p', 1)], fillups: [rec('f', 1)] };
  assert.deepEqual(syncStores(stores).photos, []);
  assert.equal(syncStores(stores, { includePhotos: true }).photos.length, 1);
  assert.equal(syncStores(stores).fillups.length, 1);
});

test('a sync each way leaves both devices identical, with nothing lost or doubled', () => {
  const shared = rec('shared', 1, { v: 'original' });
  let phone = {
    fillups: [shared, rec('phone-only', 2), rec('gone', 5, { deletedAt: day(5) })],
    services: [rec('s1', 3, { v: 'phone edit' })],
    scheduleItems: [], settings: [],
  };
  let desktop = {
    fillups: [{ ...shared, v: 'desktop edit', updatedAt: day(4) }, rec('desktop-only', 2), rec('gone', 1)],
    services: [rec('s1', 2, { v: 'desktop edit' })],
    scheduleItems: [], settings: [],
  };

  desktop = sync(desktop, phone);
  phone = sync(phone, desktop);

  assert.deepEqual(phone, desktop);
  assert.deepEqual(phone.fillups.map((f) => f.id), ['desktop-only', 'gone', 'phone-only', 'shared']);
  assert.equal(phone.fillups.find((f) => f.id === 'shared').v, 'desktop edit');
  assert.ok(phone.fillups.find((f) => f.id === 'gone').deletedAt);
  assert.equal(phone.services[0].v, 'phone edit');
});

test('receiving the same file twice changes nothing the second time', () => {
  const phone = { fillups: [rec('a', 1), rec('b', 2)], services: [], scheduleItems: [], settings: [] };
  const once = sync({ fillups: [rec('c', 1)] }, phone);
  const second = mergeAll(once, syncStores(phone), STORES);
  for (const name of STORES) assert.deepEqual(second.writes[name], []);
  assert.equal(syncSummary(second.tallies), 'Nothing new. This device was already up to date.');
});

test('a sync file from before problems existed takes none away, and they are sent again', () => {
  const stores = [...STORES, 'problems'];
  const mine = { services: [rec('s1', 1)], problems: [rec('leak', 2)] };
  const older = { services: [rec('s1', 1)] }; // that version left "problems" out
  assert.deepEqual(mergeAll(mine, older, stores).writes.problems, []);
  assert.deepEqual(mergeAll(older, mine, stores).writes.problems, [rec('leak', 2)]);
});

test('hasNews tells an empty merge from one with something to write', () => {
  const same = { fillups: [rec('a', 1)], services: [], scheduleItems: [], settings: [] };
  assert.equal(hasNews(mergeAll(same, same, STORES).writes), false);
  assert.equal(hasNews(mergeAll(same, { fillups: [rec('b', 1)] }, STORES).writes), true);
});

// ---------- the report ----------

test('syncSummary reads like a sentence', () => {
  assert.equal(
    syncSummary({
      fillups: { added: 4, updated: 0, deleted: 0 },
      services: { added: 0, updated: 1, deleted: 0 },
      odometerReadings: { added: 1, updated: 0, deleted: 2 },
      problems: { added: 0, updated: 0, deleted: 1 },
      vehicles: { added: 0, updated: 1, deleted: 0 }, // not worth mentioning
    }),
    '4 fill-ups added, 1 service updated, 1 problem deleted, 1 odometer update added, 2 odometer updates deleted.'
  );
});

// ---------- schedule items keep up with services ----------

const item = (updated, extra = {}) => rec('sched-oil', updated, {
  intervalMiles: 5000, lastDoneDate: null, lastDoneOdometer: null, historyUnknown: true, ...extra,
});
const oilChange = (d, odometer) => rec(`svc-${d}`, d, { scheduleItemId: 'sched-oil', date: day(d), odometer });

test('an item edited on one device still picks up a service logged on the other', () => {
  // Phone: logged an oil change on the 3rd. Desktop: changed the interval on the 5th.
  let phone = {
    fillups: [], settings: [], services: [oilChange(3, 98000)],
    scheduleItems: [item(3, { lastDoneDate: day(3), lastDoneOdometer: 98000, historyUnknown: false })],
  };
  let desktop = { fillups: [], settings: [], services: [], scheduleItems: [item(5, { intervalMiles: 7500 })] };

  desktop = sync(desktop, phone);
  phone = sync(phone, desktop);

  assert.deepEqual(phone, desktop);
  const merged = phone.scheduleItems[0];
  assert.equal(merged.intervalMiles, 7500);          // the later edit
  assert.equal(merged.lastDoneOdometer, 98000);      // and the service
  assert.equal(merged.historyUnknown, false);
});

test('settleLastDone ignores deleted services and leaves newer history alone', () => {
  const deleted = { ...oilChange(6, 99000), deletedAt: day(7) };
  assert.deepEqual(settleLastDone([item(1)], [deleted]), []);

  const known = item(1, { lastDoneDate: day(8), lastDoneOdometer: 99500, historyUnknown: false });
  assert.deepEqual(settleLastDone([known], [oilChange(3, 98000)]), []);
});

// A service changed on one device, and its item on the other.

const done = (updated, service, extra = {}) => item(updated, {
  lastDoneDate: service.date, lastDoneOdometer: service.odometer, historyUnknown: false, ...extra,
});
const device = (services, scheduleItems) => ({ fillups: [], settings: [], services, scheduleItems });

// Syncs both ways round, checks both devices agree either way, and returns the item.
function settled(one, other) {
  const a1 = sync(one, other);
  const b1 = sync(other, a1);
  const b2 = sync(other, one);
  const a2 = sync(one, b2);
  assert.deepEqual(a1, b1);
  assert.deepEqual(a2, b2);
  assert.deepEqual(a1, a2);
  return a1.scheduleItems[0];
}

test('a deleted service does not live on in its item because the other device touched the item later', () => {
  const service = oilChange(3, 98000);
  const phone = device([{ ...service, deletedAt: day(5), updatedAt: day(5) }], [item(5)]);
  const desktop = device([service], [done(6, service, { calendarDate: day(20) })]);
  const result = settled(phone, desktop);
  assert.equal(result.historyUnknown, true);
  assert.equal(result.lastDoneDate, null);
  assert.equal(result.calendarDate, day(20)); // the later edit is kept
});

test('with an older service still there, the item goes back to that one', () => {
  const older = oilChange(1, 90000);
  const service = oilChange(3, 98000);
  const phone = device([older, { ...service, deletedAt: day(5), updatedAt: day(5) }], [done(5, older)]);
  const result = settled(phone, device([older, service], [done(6, service)]));
  assert.equal(result.lastDoneOdometer, 90000);
});

test('a corrected date or odometer reaches the item too', () => {
  const service = oilChange(9, 98000);
  const corrected = { ...service, date: day(2), odometer: 97000, updatedAt: day(10) };
  const result = settled(device([corrected], [done(10, corrected)]), device([service], [done(11, service)]));
  assert.equal(result.lastDoneDate, day(2));
  assert.equal(result.lastDoneOdometer, 97000);
});

test('a "last done" typed in by hand is not taken for one that came from a changed service', () => {
  const service = oilChange(3, 98000);
  const phone = device([{ ...service, deletedAt: day(5), updatedAt: day(5) }], [item(5)]);
  const byHand = item(6, { lastDoneDate: day(4), lastDoneOdometer: 98100, historyUnknown: false });
  assert.equal(settled(phone, device([service], [byHand])).lastDoneOdometer, 98100);
});

test('marking an item unknown is not undone when both sides already have the service', () => {
  const service = oilChange(3, 98000);
  const done = item(3, { lastDoneDate: day(3), lastDoneOdometer: 98000, historyUnknown: false });
  const cloud = { fillups: [], settings: [], services: [service], scheduleItems: [done] };
  const mine = { ...cloud, scheduleItems: [item(9)] };

  assert.deepEqual(mergeAll(mine, cloud, STORES).writes.scheduleItems, []);
  const other = sync(cloud, mine);
  assert.equal(other.scheduleItems[0].historyUnknown, true);
});

test('an item only gets a new time when its "last done" really moves', () => {
  // Two services that day, one of them corrected. What the item says is still so.
  const service = oilChange(3, 98000);
  const twin = { ...service, id: 'twin' };
  const removed = { ...twin, deletedAt: day(5), updatedAt: day(5) };
  const up = { ...item(6), lastDoneDate: service.date, lastDoneOdometer: 98000, historyUnknown: false };
  assert.deepEqual(settleLastDone([up], [service, removed], [twin]), []);
  // With no odometer written down, nothing has moved either.
  const noFigure = { ...service, odometer: undefined };
  assert.deepEqual(settleLastDone([{ ...up, lastDoneOdometer: null }], [noFigure], [noFigure]), []);
  // The correction is stamped just after the newest change behind it, on both devices alike.
  const newer = oilChange(8, 99000);
  assert.equal(settleLastDone([up], [service, newer])[0].updatedAt, new Date(Date.parse(day(8)) + 1).toISOString());
});

test('bringing one item up to date does not lose another that arrived with it', () => {
  const [oil, belt] = [item(1), { ...item(4), id: 'belt', name: 'Belt' }];
  const service = { ...oilChange(3, 98000), scheduleItemId: oil.id };
  const { writes } = mergeAll({ scheduleItems: [oil], services: [] }, { scheduleItems: [oil, belt], services: [service] }, ['scheduleItems', 'services']);
  assert.deepEqual(writes.scheduleItems.map((r) => [r.id, r.lastDoneOdometer ?? null]).sort(), [['belt', null], [oil.id, 98000]].sort());
});
