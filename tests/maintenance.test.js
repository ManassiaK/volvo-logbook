// Tests for js/maintenance.js: the schedule and the service records staying in
// step in the database. The sums themselves are tested in calc.test.js.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { database } from './helpers/database.js';
import { get, getAll, save, remove, putRaw } from '../js/db.js';
import { DEFAULT_SCHEDULE } from '../js/schedule.js';
import {
  seedSchedule, correctSchedule, renameStarters, loadReadings, loadDueList, loadProblems, saveService, deleteService,
} from '../js/maintenance.js';

beforeEach(() => database.wipe());

const at = (month, day) => new Date(2026, month - 1, day, 12).toISOString();
const oil = () => get('scheduleItems', 'sched-oil');
const oilChange = (id, date, odometer) => ({ id, scheduleItemId: 'sched-oil', title: 'Oil', date, odometer });

test('a new logbook gets the starter schedule once, all of it unknown and older than any real edit', async () => {
  await seedSchedule();
  const items = await getAll('scheduleItems');
  assert.equal(items.length, DEFAULT_SCHEDULE.length);
  assert.ok(items.every((item) => item.historyUnknown && item.updatedAt.startsWith('2000-01-01')));
  assert.deepEqual(items.map((item) => item.sortOrder), DEFAULT_SCHEDULE.map((item, i) => i));

  // Deleting items, even every one, does not bring the starters back.
  for (const { id } of items) await remove('scheduleItems', id);
  await seedSchedule();
  assert.deepEqual(await getAll('scheduleItems'), []);
});

test('logging, correcting and deleting an oil change keeps its "last done" right', async () => {
  await seedSchedule();
  await saveService(oilChange('jan', at(1, 10), 90000));
  const mar = await saveService(oilChange('mar', at(3, 10), 95000));
  assert.deepEqual([(await oil()).lastDoneDate, (await oil()).lastDoneOdometer, (await oil()).historyUnknown], [at(3, 10), 95000, false]);

  const corrected = await saveService({ ...mar, odometer: 95100 }, mar);
  assert.equal((await oil()).lastDoneOdometer, 95100);

  await deleteService(corrected);
  assert.deepEqual([(await oil()).lastDoneDate, (await oil()).lastDoneOdometer], [at(1, 10), 90000]);
  await deleteService(await get('services', 'jan'));
  assert.equal((await oil()).historyUnknown, true);
});

test('an edit that changes nothing about when it was done leaves the item\'s time alone', async () => {
  await seedSchedule();
  const service = await saveService(oilChange('jan', at(1, 10), 90000));
  const before = await oil();
  await saveService({ ...service, cost: 80 }, service);
  assert.deepEqual(await oil(), before); // or it would beat a real edit from the other device
});

test('a one-off, or a job whose item has been deleted, touches no schedule item', async () => {
  await seedSchedule();
  await remove('scheduleItems', 'sched-oil');
  const before = database.records('scheduleItems');
  await saveService({ id: 'x', title: 'Door handle', date: at(1, 1), odometer: 1 });
  await saveService(oilChange('jan', at(1, 10), 90000));
  assert.deepEqual(database.records('scheduleItems'), before);
});

test('readings come from fill-ups, services and updates alike, and never from estimates', async () => {
  await save('fillups', { date: at(1, 1), odometer: 1000 });
  await save('services', { date: at(1, 3), odometer: 1200 });
  await save('services', { date: at(1, 4), odometer: 1300, odometerEstimated: true });
  await save('odometerReadings', { date: at(1, 2), odometer: 1100 });
  assert.deepEqual((await loadReadings()).map((r) => r.odometer), [1000, 1100, 1200]);
});

test('the due list leaves out what is switched off, and works without any odometer', async () => {
  await seedSchedule();
  await save('scheduleItems', { ...(await get('scheduleItems', 'sched-wipers')), historyUnknown: false, lastDoneDate: at(1, 1) });
  const { estimate, rows } = await loadDueList(new Date(2027, 1, 1));
  assert.equal(estimate, null);
  assert.equal(rows[0].item.id, 'sched-wipers');
  assert.equal(rows[0].due.status, 'overdue');
  assert.equal(rows.length, DEFAULT_SCHEDULE.filter((item) => item.enabled).length);
  assert.ok(!rows.some((row) => row.item.id === 'sched-winter-tyres')); // off to start with
});

test('a problem leaves the list once a repair is logged for it', async () => {
  await save('problems', { id: 'leak', title: 'Leak', urgency: 'urgent', date: at(1, 1) });
  assert.equal((await loadProblems()).length, 1);
  await saveService({ id: 's', title: 'Leak', problemId: 'leak', date: at(1, 2), odometer: null });
  assert.equal((await loadProblems()).length, 0);
});

test('the two clean-ups of old schedules run once, so a value set back on purpose stays', async () => {
  const old = { id: 'sched-spark-plugs', name: 'Spark plugs', intervalMiles: 60000, intervalMonths: null, note: '', updatedAt: at(1, 1) };
  const tyres = { id: 'sched-tyre-rotation', name: 'Tyre rotation', updatedAt: at(1, 1) };
  await putRaw('scheduleItems', old);
  await putRaw('scheduleItems', tyres);
  await correctSchedule();
  await renameStarters();
  const plugs = await get('scheduleItems', old.id);
  assert.equal(plugs.intervalMiles, 70000);
  assert.equal((await get('scheduleItems', tyres.id)).name, 'Tire rotation');

  await save('scheduleItems', { ...plugs, intervalMiles: 60000 });
  await save('scheduleItems', { ...tyres, name: 'Tyre rotation' });
  await correctSchedule();
  await renameStarters();
  assert.equal((await get('scheduleItems', old.id)).intervalMiles, 60000);
  assert.equal((await get('scheduleItems', tyres.id)).name, 'Tyre rotation');
});
