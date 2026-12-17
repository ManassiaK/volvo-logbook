// Tests for js/ranges.js: how far back each time button goes, and when it
// is worth showing.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL, RANGES, startOf, firstMonthOf, rangesToOffer, pickRange } from '../js/ranges.js';

const [THREE, SIX, YEAR] = RANGES;
const day = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');

test('a range starts on the same day, some months ago', () => {
  const now = new Date(2026, 11, 16, 15);
  assert.equal(day(startOf(THREE, now)), '2026-9-16');
  assert.equal(day(startOf(SIX, now)), '2026-6-16');
  assert.equal(day(startOf(YEAR, now)), '2025-12-16');
  assert.ok(+startOf(ALL, now) <= 0);
});

test('a day the earlier month does not have becomes its last day', () => {
  assert.equal(day(startOf(THREE, new Date(2026, 4, 31))), '2026-2-28');
  assert.equal(day(startOf(YEAR, new Date(2028, 1, 29))), '2027-2-28');
});

test('for monthly columns this month counts as one of them, across a new year too', () => {
  assert.equal(firstMonthOf(THREE, new Date(2026, 11, 16)), '2026-10');
  assert.equal(firstMonthOf(THREE, new Date(2027, 0, 31)), '2026-11');
  assert.equal(firstMonthOf(YEAR, new Date(2026, 11, 16)), '2026-01');
  assert.ok('1999-01' >= firstMonthOf(ALL, new Date(2026, 11, 16)));
});

// Points given as "months ago".
const offered = (points) => rangesToOffer(points, (ago, range) => ago < range.months).map((r) => r.key).join(' ');

test('only ranges that leave something out, and still have a line to draw, are offered', () => {
  assert.equal(offered([]), '');
  assert.equal(offered([0, 1, 2]), '', 'everything is in the last three months');
  assert.equal(offered([0, 1, 2, 4]), '3m all');
  assert.equal(offered([0, 1, 4, 8]), '3m 6m all');
  assert.equal(offered([0, 4, 5, 20]), '6m 1y all', 'one point in three months is not a line');
  assert.equal(offered([20, 21, 22]), '', 'nothing lately');
  assert.equal(offered([0, 1, 4, 8, 20]), '3m 6m 1y all');
});

test('a choice that is no longer on offer falls back to All', () => {
  assert.equal(pickRange(RANGES, '6m'), SIX);
  assert.equal(pickRange([THREE, ALL], '1y'), ALL);
  assert.equal(pickRange([], '3m'), ALL);
});
