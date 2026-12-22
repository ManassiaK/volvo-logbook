// Tests for js/history.js: searching and filtering the history.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_FILTER, filterHistory, historyTotal, isFiltering } from '../js/history.js';

const NOW = new Date(2026, 11, 16);
const on = (year, month, day) => new Date(year, month - 1, day, 12).toISOString();
const fillups = [
  { id: 'f1', date: on(2025, 12, 20), odometer: 110000, totalCost: 40 },
  { id: 'f2', date: on(2026, 3, 5), odometer: 115250, totalCost: 42.5 },
];
const services = [
  { id: 's1', date: on(2025, 6, 1), odometer: 105000, title: 'Front brake pads', notes: '', kind: 'repair', doneBy: 'shop', cost: 310 },
  { id: 's2', date: on(2026, 3, 9), odometer: null, title: 'Tyre rotation', notes: 'checked the brakes too', kind: 'maintenance', doneBy: 'diy', cost: null },
  { id: 's3', date: on(2026, 8, 2), odometer: 118000, title: 'Registration', notes: '', kind: 'other', doneBy: null, cost: 90 },
];
const find = (filter) => {
  const found = filterHistory({ fillups, services }, { ...NO_FILTER, ...filter }, NOW);
  return [...found.fillups, ...found.services].map((r) => r.id).join(' ');
};

test('with nothing chosen, everything is there', () => {
  assert.equal(find({}), 'f1 f2 s1 s2 s3');
  assert.equal(isFiltering(NO_FILTER), false);
  assert.equal(isFiltering({ ...NO_FILTER, text: '  ' }), false);
  for (const chosen of [{ text: 'a' }, { kind: 'fuel' }, { thisYear: true }]) {
    assert.equal(isFiltering({ ...NO_FILTER, ...chosen }), true);
  }
});

test('a word is looked for in the name and the notes, whatever the capitals', () => {
  assert.equal(find({ text: 'BRAKE' }), 's1 s2');
  assert.equal(find({ text: 'brake pads' }), 's1');
  assert.equal(find({ text: 'pads brake' }), 's1');
  assert.equal(find({ text: 'clutch' }), '');
});

test('tire and tyre find each other', () => {
  assert.equal(find({ text: 'tire' }), 's2');
  assert.equal(find({ text: 'tyre' }), 's2');
});

test('dates, odometers, costs and who did it can be searched for too', () => {
  assert.equal(find({ text: 'march' }), 'f2 s2');
  assert.equal(find({ text: '2025' }), 'f1 s1');
  assert.equal(find({ text: '115,250' }), 'f2');
  assert.equal(find({ text: '115250' }), 'f2');
  assert.equal(find({ text: '42.50' }), 'f2');
  assert.equal(find({ text: 'diy' }), 's2');
  assert.equal(find({ text: 'gas' }), 'f1 f2');
});

test('the buttons narrow it down, together with the words', () => {
  assert.equal(find({ kind: 'fuel' }), 'f1 f2');
  assert.equal(find({ kind: 'repair' }), 's1');
  assert.equal(find({ kind: 'maintenance' }), 's2');
  assert.equal(find({ thisYear: true }), 'f2 s2 s3');
  assert.equal(find({ kind: 'fuel', thisYear: true }), 'f2');
  assert.equal(find({ text: 'brake', thisYear: true }), 's2');
});

test('the total says so when some costs are missing', () => {
  assert.equal(historyTotal({ fillups, services }), '5 entries, $482.50 (1 without a cost)');
  assert.equal(historyTotal({ fillups, services: [] }), '2 entries, $82.50 in all');
  assert.equal(historyTotal({ fillups: [], services: [services[0]] }), '1 entry, $310.00');
  assert.equal(historyTotal({ fillups: [], services: [services[1]] }), '1 entry, no cost recorded');
});

test('odometer updates are found by date and figure, and cost nothing', () => {
  const readings = [{ id: 'r1', date: on(2026, 3, 1), odometer: 115000 }, { id: 'r2', date: on(2025, 3, 1), odometer: 99000 }];
  const found = (filter) => filterHistory({ fillups, services, readings }, { ...NO_FILTER, ...filter }, NOW);
  assert.deepEqual(found({ kind: 'odometer' }).readings.map((r) => r.id), ['r1', 'r2']);
  assert.equal(found({ kind: 'odometer' }).fillups.length, 0);
  assert.deepEqual(found({ text: '115,000' }).readings.map((r) => r.id), ['r1']);
  assert.equal(found({ kind: 'fuel' }).readings.length, 0);
  assert.equal(find({ kind: 'other' }), 's3');
  assert.equal(historyTotal(found({ kind: 'odometer' })), '2 entries');
  assert.equal(historyTotal({ fillups, services: [], readings }), '4 entries, $82.50 in all');
});

test('a cost can be searched for with or without its comma', () => {
  const big = [{ id: 'big', date: on(2026, 4, 1), odometer: 116000, title: 'Timing belt', notes: '', kind: 'maintenance', doneBy: 'shop', cost: 1250 }];
  const search = (text) => filterHistory({ fillups: [], services: big }, { ...NO_FILTER, text }, NOW).services.length;
  assert.equal(search('1250'), 1);
  assert.equal(search('1,250'), 1);
  assert.equal(search('$1,250.00'), 1);
});
