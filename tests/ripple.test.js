// Tests for js/ripple.js: wherever something is pressed, the wave is centred
// on the finger and ends up covering all of it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waveFor } from '../js/ripple.js';

const button = { left: 20, top: 300, width: 200, height: 50 };

test('a wave is centred on the point that was pressed', () => {
  const { size, left, top } = waveFor(button, 60, 310);
  // left and top are measured from the button's own corner.
  assert.equal(left + size / 2, 60 - 20);
  assert.equal(top + size / 2, 310 - 300);
});

test('its solid part (the inner 70%) reaches every corner', () => {
  for (const [x, y] of [[20, 300], [220, 350], [120, 325], [215, 302]]) {
    const { size } = waveFor(button, x, y);
    for (const [cx, cy] of [[20, 300], [220, 300], [20, 350], [220, 350]]) {
      assert.ok((size / 2) * 0.7 >= Math.hypot(cx - x, cy - y) * 0.97, `pressed at ${x},${y}`);
    }
  }
});
