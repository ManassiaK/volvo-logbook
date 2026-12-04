// Run with:  npm test   (or: node --test)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pricePerGallon } from '../js/calc.js';

test('pricePerGallon divides total by gallons', () => {
  assert.equal(pricePerGallon(40, 12.5), 3.2);
});

test('pricePerGallon gives null rather than a nonsense number', () => {
  assert.equal(pricePerGallon(40, 0), null);
  assert.equal(pricePerGallon(40, -1), null);
  assert.equal(pricePerGallon(NaN, 10), null);
  assert.equal(pricePerGallon(undefined, 10), null);
});
