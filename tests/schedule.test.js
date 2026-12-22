// Tests for js/schedule.js: the starter list, and the two clean-ups of lists
// started with an older version. That each runs once is in maintenance.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SCHEDULE, renamedStarters, scheduleCorrections } from '../js/schedule.js';

test('every starter item has an id of its own and something to go by', () => {
  assert.equal(new Set(DEFAULT_SCHEDULE.map((item) => item.id)).size, DEFAULT_SCHEDULE.length);
  for (const item of DEFAULT_SCHEDULE) {
    assert.match(item.id, /^sched-/);
    assert.ok(item.intervalMiles > 0 || item.intervalMonths > 0, item.id);
  }
  // Two devices find the same item by these, so they never change, spelling included.
  assert.ok(DEFAULT_SCHEDULE.some((item) => item.id === 'sched-tyre-rotation'));
  assert.deepEqual(DEFAULT_SCHEDULE.filter((item) => !item.enabled).map((item) => item.id), ['sched-winter-tyres']);
});

test('old starter values are corrected, hand-set values are left alone', () => {
  const old = (id, intervalMiles, intervalMonths, note = '') => ({ id, intervalMiles, intervalMonths, note, deletedAt: null });
  const fixed = scheduleCorrections([
    old('sched-spark-plugs', 60000, null),
    old('sched-brake-fluid', 30000, 24),                 // miles set by hand
    old('sched-cabin-filter', 20000, 24, 'my own note'), // note set by hand
    old('sched-oil', 7500, 12, 'anything'),              // never needed correcting
    old('custom-item', 60000, 24),
  ]);
  const byId = Object.fromEntries(fixed.map((item) => [item.id, item]));
  assert.deepEqual(Object.keys(byId).sort(), ['sched-brake-fluid', 'sched-cabin-filter', 'sched-spark-plugs']);
  assert.equal(byId['sched-spark-plugs'].intervalMiles, 70000);
  assert.match(byId['sched-spark-plugs'].note, /70,000/);
  assert.deepEqual([byId['sched-brake-fluid'].intervalMiles, byId['sched-brake-fluid'].intervalMonths], [30000, 36]);
  assert.deepEqual([byId['sched-cabin-filter'].intervalMonths, byId['sched-cabin-filter'].note], [12, 'my own note']);
  // The new starter list itself needs no correcting, and a second pass changes nothing.
  assert.deepEqual(scheduleCorrections(DEFAULT_SCHEDULE.map((item) => ({ ...item, deletedAt: null }))), []);
  assert.deepEqual(scheduleCorrections(fixed), []);
});

test('starter items get American names, unless renamed by the owner', () => {
  const at = '2026-01-01T00:00:00.000Z';
  const item = (id, name, deletedAt = null) => ({ id, name, deletedAt, updatedAt: at, intervalMiles: 5 });
  assert.deepEqual(renamedStarters([
    item('sched-tyre-rotation', 'Tyre rotation'), item('sched-winter-tyres', 'My snow tyres'), item('sched-oil', 'Oil'),
  ]), [{ ...item('sched-tyre-rotation', 'Tire rotation'), updatedAt: '2026-01-01T00:00:00.001Z' }]);
});
