// Tests for js/news.js. The first one is there to be noticed: it fails when a
// release goes out without a word about what changed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHANGES, newsSince } from '../js/news.js';
import { VERSION, RELEASED } from '../js/version.js';

test('the newest entry is for the version in js/version.js', () => {
  assert.equal(CHANGES[0].version, VERSION, 'add an entry to the top of CHANGES in js/news.js');
  assert.equal(CHANGES[0].date, RELEASED);
});

test('versions run newest first, and every item has a name and a sentence', () => {
  CHANGES.forEach((change, i) => {
    if (i > 0) assert.ok(change.version < CHANGES[i - 1].version);
    assert.match(change.date, /^\d{4}-\d\d-\d\d$/);
    assert.ok(change.items.length > 0);
    for (const [name, text] of change.items) {
      assert.ok(name && !name.endsWith('.'));
      assert.match(text, /\.$/);
    }
  });
});

test('newsSince gives every version missed, and nothing on a new device', () => {
  const changes = [{ version: 5 }, { version: 4 }, { version: 2 }];
  assert.deepEqual(newsSince(5, changes), []);
  assert.deepEqual(newsSince(4, changes), [{ version: 5 }]);
  assert.deepEqual(newsSince(1, changes), changes);
  assert.deepEqual(newsSince(null, changes), []);
});
