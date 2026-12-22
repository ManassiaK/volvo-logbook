// Tests for the one piece of js/format.js that does a sum: partWay(), the
// text of a figure part of the way through counting up.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partWay, parseNumber } from '../js/format.js';

test('partWay: starts at zero and keeps the decimal places', () => {
  assert.equal(partWay('25.6', 0), '0.0');
  assert.equal(partWay('$0.42', 0), '$0.00');
  assert.equal(partWay('122,010', 0), '0');
});

test('partWay: half way is half the figure, in the same shape', () => {
  assert.equal(partWay('25.6', 0.5), '12.8');
  assert.equal(partWay('$1,250.00', 0.5), '$625.00');
  assert.equal(partWay('$0.42', 0.5), '$0.21');
});

test('partWay: commas appear as the number grows, only if the figure has them', () => {
  assert.equal(partWay('122,010', 0.5), '61,005');
  assert.equal(partWay('122010', 0.5), '61005');
});

test('partWay: only the first number moves; the text round it stays', () => {
  assert.equal(partWay('25.6 MPG', 0.5), '12.8 MPG');
  assert.equal(partWay('$3.20/gal · average 25.7', 0.5), '$1.60/gal · average 25.7');
});

test('partWay: at the end it is the very text it was given', () => {
  // Not re-formatted: "39.90" must not come back as "39.9".
  for (const text of ['25.6', '$39.90', '122,010', '1,000.50 mi']) {
    assert.equal(partWay(text, 1), text);
    assert.equal(partWay(text, 1.2), text);
  }
});

test('partWay: text with no number in it is left alone', () => {
  assert.equal(partWay('—', 0), '—');
  assert.equal(partWay('—', 0.5), '—');
  assert.equal(partWay('Engine oil and filter', 0.3), 'Engine oil and filter');
  assert.equal(partWay('', 0.3), '');
});

test('partWay: never goes below zero', () => {
  assert.equal(partWay('25.6', -0.2), '0.0');
});

test('parseNumber reads thousands commas and dollar signs', () => {
  assert.equal(parseNumber('123,456'), 123456);
  assert.equal(parseNumber('$1,250.00'), 1250);
  assert.equal(parseNumber(' 41.20 '), 41.2);
  assert.equal(parseNumber('7500'), 7500);
});

test('parseNumber refuses a decimal comma rather than reading it ten times too big', () => {
  assert.ok(Number.isNaN(parseNumber('12,5')));
  assert.ok(Number.isNaN(parseNumber('3,49')));
  assert.ok(Number.isNaN(parseNumber('1,2,3')));
  assert.ok(Number.isNaN(parseNumber('')));
  assert.ok(Number.isNaN(parseNumber('abc')));
});
