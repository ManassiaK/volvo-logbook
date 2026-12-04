// Run with:  npm test   (or: node --test)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pricePerGallon,
  sortByDate,
  lastReading,
  mpgSegments,
  mpgByFillup,
  averageMpg,
} from '../js/calc.js';

// Shorthand for building a fill-up. Day 1 is 1 Jan 2026.
function fill(id, day, odometer, gallons, extra = {}) {
  return {
    id,
    date: new Date(Date.UTC(2026, 0, day)).toISOString(),
    odometer,
    gallons,
    totalCost: gallons * 3,
    isPartial: false,
    missedPrevious: false,
    ...extra,
  };
}

// ---------- pricePerGallon ----------

test('pricePerGallon divides total by gallons', () => {
  assert.equal(pricePerGallon(40, 12.5), 3.2);
});

test('pricePerGallon gives null rather than a nonsense number', () => {
  assert.equal(pricePerGallon(40, 0), null);
  assert.equal(pricePerGallon(40, -1), null);
  assert.equal(pricePerGallon(NaN, 10), null);
  assert.equal(pricePerGallon(undefined, 10), null);
});

// ---------- sorting and last reading ----------

test('sortByDate orders oldest first and does not change the original', () => {
  const input = [fill('b', 5, 200, 10), fill('a', 1, 100, 10)];
  assert.deepEqual(sortByDate(input).map((f) => f.id), ['a', 'b']);
  assert.equal(input[0].id, 'b');
});

test('lastReading returns the newest record, or null when there are none', () => {
  assert.equal(lastReading([]), null);
  assert.equal(lastReading([fill('b', 5, 200, 10), fill('a', 1, 100, 10)]).id, 'b');
});

// ---------- MPG ----------

test('one fill-up alone has no MPG', () => {
  assert.deepEqual(mpgSegments([fill('a', 1, 1000, 12)]), []);
});

test('two full fill-ups give miles divided by the second fill', () => {
  const segs = mpgSegments([fill('a', 1, 1000, 12), fill('b', 8, 1300, 10)]);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].miles, 300);
  assert.equal(segs[0].gallons, 10);
  assert.equal(segs[0].cost, 30);
  assert.equal(segs[0].mpg, 30);
});

test('entry order does not matter, only dates', () => {
  const segs = mpgSegments([fill('b', 8, 1300, 10), fill('a', 1, 1000, 12)]);
  assert.equal(segs[0].mpg, 30);
});

test('a partial fill is folded into the next full one', () => {
  const segs = mpgSegments([
    fill('a', 1, 1000, 12),
    fill('b', 4, 1150, 4, { isPartial: true }),
    fill('c', 8, 1300, 6),
  ]);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].miles, 300);
  assert.equal(segs[0].gallons, 10); // 4 + 6
  assert.equal(segs[0].mpg, 30);
  assert.equal(segs[0].endId, 'c');
});

test('partial fills before the first full fill-up are ignored', () => {
  const segs = mpgSegments([
    fill('p', 1, 900, 5, { isPartial: true }),
    fill('a', 2, 1000, 12),
    fill('b', 8, 1300, 10),
  ]);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].gallons, 10);
});

test('a missed fill-up blanks only its own segment', () => {
  const segs = mpgSegments([
    fill('a', 1, 1000, 12),
    fill('b', 8, 1300, 10),
    fill('c', 20, 1900, 10, { missedPrevious: true }), // 600 mi on "10 gal" would be a lie
    fill('d', 27, 2200, 10),
  ]);
  assert.deepEqual(segs.map((s) => s.mpg), [30, null, 30]);
  assert.deepEqual(segs.map((s) => s.valid), [true, false, true]);
});

test('a missed flag on a partial fill blanks the segment it sits in', () => {
  const segs = mpgSegments([
    fill('a', 1, 1000, 12),
    fill('b', 4, 1150, 4, { isPartial: true, missedPrevious: true }),
    fill('c', 8, 1300, 6),
  ]);
  assert.equal(segs[0].mpg, null);
});

test('an odometer that goes backwards gives no MPG, not a negative one', () => {
  const segs = mpgSegments([fill('a', 1, 1300, 12), fill('b', 8, 1000, 10)]);
  assert.equal(segs[0].mpg, null);
});

test('mpgByFillup maps the closing fill-up of each valid segment', () => {
  const map = mpgByFillup([
    fill('a', 1, 1000, 12),
    fill('b', 8, 1300, 10),
    fill('c', 20, 1900, 10, { missedPrevious: true }),
  ]);
  assert.equal(map.get('b'), 30);
  assert.equal(map.has('a'), false);
  assert.equal(map.has('c'), false);
});

test('averageMpg is total miles over total gallons, skipping invalid segments', () => {
  const segs = mpgSegments([
    fill('a', 1, 1000, 12),
    fill('b', 8, 1300, 10),  // 300 mi / 10 gal = 30
    fill('c', 15, 1400, 5),  // 100 mi / 5 gal  = 20
    fill('d', 30, 2400, 10, { missedPrevious: true }),
  ]);
  // (300 + 100) / (10 + 5), not the plain average of 30 and 20
  assert.equal(averageMpg(segs), 400 / 15);
});

test('averageMpg is null with nothing to average', () => {
  assert.equal(averageMpg([]), null);
});
