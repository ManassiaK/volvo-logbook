import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, readBackup, csvCell, fillupsCsv, servicesCsv } from '../js/exportformat.js';

const STORES = ['fillups', 'services', 'settings'];
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString();

// ---------- backup ----------

test('a backup survives the round trip to text and back', () => {
  const stores = {
    fillups: [{ id: 'a', odometer: 1000, deletedAt: null }, { id: 'b', odometer: 900, deletedAt: at(2026, 1, 2) }],
    services: [],
    settings: [{ key: 'setupDone', value: true }],
  };
  const text = JSON.stringify(buildBackup(stores, new Date(2026, 0, 5)));
  const result = readBackup(text, STORES);
  assert.equal(result.ok, true);
  assert.deepEqual(result.stores, stores);          // deleted records are kept
  assert.deepEqual(result.counts, { fillups: 1, services: 0, settings: 1 }); // but not counted
});

test('readBackup turns away files that are not backups', () => {
  assert.equal(readBackup('hello', STORES).ok, false);
  assert.equal(readBackup('{"some":"json"}', STORES).ok, false);
  assert.equal(readBackup('null', STORES).ok, false);
  assert.equal(readBackup(JSON.stringify({ app: 'other-app', version: 1, stores: {} }), STORES).ok, false);
});

test('readBackup turns away a backup from a newer version', () => {
  const result = readBackup(JSON.stringify({ app: 'volvo-logbook', version: 99, stores: {} }), STORES);
  assert.equal(result.ok, false);
  assert.match(result.error, /newer version/);
});

test('readBackup turns away damaged records', () => {
  const bad = { app: 'volvo-logbook', version: 1, stores: { fillups: [{ odometer: 5 }] } }; // no id
  assert.equal(readBackup(JSON.stringify(bad), STORES).ok, false);
  const worse = { app: 'volvo-logbook', version: 1, stores: { fillups: 'nope' } };
  assert.equal(readBackup(JSON.stringify(worse), STORES).ok, false);
});

test('a store missing from an older backup reads as empty', () => {
  const result = readBackup(JSON.stringify({ app: 'volvo-logbook', version: 1, stores: {} }), STORES);
  assert.equal(result.ok, true);
  assert.deepEqual(result.stores.fillups, []);
});

// ---------- CSV ----------

test('csvCell quotes commas, quotes and line breaks', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a, b'), '"a, b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('two\nlines'), '"two\nlines"');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(12.5), '12.5');
});

test('csvCell stops text being run as a spreadsheet formula, but leaves numbers alone', () => {
  assert.equal(csvCell('=SUM(A1:A9)'), "'=SUM(A1:A9)");
  assert.equal(csvCell('-5 degrees'), "'-5 degrees");
  assert.equal(csvCell(-5), '-5');
});

test('fillupsCsv has a header, date order, price and MPG', () => {
  const text = fillupsCsv([
    { id: 'b', date: at(2026, 1, 8, 17, 30), odometer: 1300, gallons: 10, totalCost: 32, isPartial: false, missedPrevious: false },
    { id: 'a', date: at(2026, 1, 1, 9, 5), odometer: 1000, gallons: 12, totalCost: 36, isPartial: false, missedPrevious: false },
  ]);
  assert.deepEqual(text.trimEnd().split('\r\n'), [
    'date,odometer,gallons,total_cost,price_per_gallon,mpg,partial_fill,missed_previous',
    '2026-01-01 09:05,1000,12,36,3,,no,no',
    '2026-01-08 17:30,1300,10,32,3.2,30,no,no',
  ]);
});

test('servicesCsv keeps awkward notes in one cell', () => {
  const text = servicesCsv([
    { id: 's', date: at(2026, 3, 14), odometer: 98100, title: 'Front wheel bearing', kind: 'repair',
      cost: 310, doneBy: 'shop', notes: 'Left side, "humming" noise' },
    { id: 't', date: at(2026, 3, 20), odometer: 99000, odometerEstimated: true, title: 'Wiper blades', kind: 'maintenance',
      cost: null, doneBy: null, notes: '' },
  ]);
  assert.deepEqual(text.trimEnd().split('\r\n'), [
    'date,odometer,title,kind,cost,done_by,notes,odometer_estimated',
    '2026-03-14,98100,Front wheel bearing,repair,310,shop,"Left side, ""humming"" noise",no',
    '2026-03-20,99000,Wiper blades,maintenance,,,,yes',
  ]);
});
