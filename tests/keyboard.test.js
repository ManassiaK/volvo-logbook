// Tests for keyboardState() in js/keyboard.js: telling from the browser's
// figures whether a keyboard is showing, how tall it is and where it starts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyboardState } from '../js/keyboard.js';

test('no keyboard: the whole page can be seen', () => {
  assert.deepEqual(
    keyboardState({ pageHeight: 956, viewHeight: 956, viewTop: 0, scale: 1 }),
    { up: false, height: 0, edge: 956 });
});

test('keyboard up: its height is what can no longer be seen', () => {
  assert.deepEqual(
    keyboardState({ pageHeight: 956, viewHeight: 620, viewTop: 0, scale: 1 }),
    { up: true, height: 336, edge: 620 });
});

test('keyboard up and the page slid up to keep the cursor in view', () => {
  // The seen part starts 80 down the page, so the keyboard begins at 700.
  const state = keyboardState({ pageHeight: 956, viewHeight: 620, viewTop: 80, scale: 1 });
  assert.equal(state.up, true);
  assert.equal(state.height, 336);
  assert.equal(state.edge, 700);
});

test('a browser toolbar appearing is not a keyboard', () => {
  assert.equal(keyboardState({ pageHeight: 956, viewHeight: 870 }).up, false);
  assert.equal(keyboardState({ pageHeight: 956, viewHeight: 836 }).up, false); // exactly 120
  assert.equal(keyboardState({ pageHeight: 956, viewHeight: 835 }).up, true);
});

test('zoomed in: not counted, whatever the heights say', () => {
  assert.deepEqual(
    keyboardState({ pageHeight: 956, viewHeight: 400, viewTop: 100, scale: 2 }),
    { up: false, height: 0, edge: 500 });
});

test('a seen part taller than the page never gives a negative height', () => {
  assert.equal(keyboardState({ pageHeight: 900, viewHeight: 956 }).height, 0);
});
