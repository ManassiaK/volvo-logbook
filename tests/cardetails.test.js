// Tests for js/cardetails.js, and for keeping the private half out of sync.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FACTS, PAPERS, filledIn, detailsChanged, tidyVin, vinDoubt } from '../js/cardetails.js';
import { syncStores, mergeAll, hasNews } from '../js/sync.js';

const facts = { id: 'facts', pressureFront: '38', oilType: '', updatedAt: '2026-01-01T00:00:00Z' };
const papers = { id: 'papers', vin: 'TESTVIN', updatedAt: '2026-01-01T00:00:00Z' };

test('only lines with something in them are shown, with their unit', () => {
  assert.deepEqual(filledIn(FACTS, facts), [{ key: 'pressureFront', label: 'Front tire pressure', text: '38 psi' }]);
  assert.deepEqual(filledIn(FACTS, undefined), []);
});

test('a form left as it was is not a change, even with nothing stored', () => {
  const blank = Object.fromEntries(PAPERS.map((f) => [f.key, '']));
  assert.equal(detailsChanged(PAPERS, undefined, blank), false);
  assert.equal(detailsChanged(PAPERS, undefined, { ...blank, plate: 'ABC' }), true);
  assert.equal(detailsChanged(PAPERS, { plate: 'ABC' }, blank), true); // cleared on purpose
});

test('a VIN is tidied and checked gently', () => {
  assert.equal(tidyVin('yv1 abc-1'), 'YV1ABC1');
  assert.equal(vinDoubt(''), '');
  assert.equal(vinDoubt('A'.repeat(17)), '');
  assert.match(vinDoubt('A'.repeat(16)), /has 17 characters. This has 16/);
  assert.match(vinDoubt('O'.repeat(17)), /never contains/);
});

test('automatic sync leaves the papers out; only a sync by hand takes them', () => {
  const stores = { carDetails: [facts, papers] };
  assert.deepEqual(syncStores(stores).carDetails, [facts]);
  assert.deepEqual(syncStores(stores, { includePhotos: true }).carDetails, [facts]);
  assert.deepEqual(syncStores(stores, { includePrivate: true }).carDetails, [facts, papers]);
});

test('a synced copy without the papers does not take them off this device', () => {
  const { writes } = mergeAll({ carDetails: [facts, papers] }, { carDetails: [facts] }, ['carDetails']);
  assert.equal(hasNews(writes), false);
});
