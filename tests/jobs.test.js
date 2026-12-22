// Tests for js/jobs.js: the right picture for each maintenance job.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jobLook } from '../js/jobs.js';
import { DEFAULT_SCHEDULE } from '../js/schedule.js';

const pictureFor = (name) => jobLook(null, name)[0];

test('every starter item has a picture of its own, and no two share one', () => {
  const pictures = DEFAULT_SCHEDULE.map((item) => jobLook(item.id, item.name)[0]);
  assert.ok(!pictures.includes('spanner'), 'a starter item fell through to the spanner');
  assert.equal(new Set(pictures).size, DEFAULT_SCHEDULE.length);
});

test('a starter item keeps its picture when it is renamed', () => {
  assert.equal(jobLook('sched-oil', 'Mobil 1 change')[0], 'drop');
});

test('the words in a starter item\'s name would find the same picture', () => {
  // So a one-off entry called "Spark plugs" looks like the schedule's own.
  for (const item of DEFAULT_SCHEDULE) {
    assert.deepEqual(jobLook(null, item.name), jobLook(item.id, item.name), item.name);
  }
});

test('the particular beats the general', () => {
  assert.equal(pictureFor('Brake fluid flush'), 'brakefluid');
  assert.equal(pictureFor('Front brake pads'), 'disc');
  assert.equal(pictureFor('Winter tires on'), 'snowflake');
  assert.equal(pictureFor('New tires'), 'tyre');
  assert.equal(pictureFor('Ignition coil'), 'spark'); // not "oil"
});

test('one-offs are matched on their words, whatever the capitals', () => {
  assert.equal(pictureFor('HEADLIGHT BULB'), 'bulb');
  assert.equal(pictureFor('Registration renewal'), 'paper');
});

test('anything unrecognised, or with no name, gets a spanner', () => {
  assert.deepEqual(jobLook(null, 'Door handle'), ['spanner', 'grey']);
  assert.deepEqual(jobLook(null, undefined), ['spanner', 'grey']);
  assert.deepEqual(jobLook('some-random-id', ''), ['spanner', 'grey']);
});

test('every picture and colour that can be chosen exists', () => {
  // icons.js and styles.css cannot be loaded here, so look in their text.
  const root = new URL('../', import.meta.url);
  const icons = readFileSync(new URL('js/icons.js', root), 'utf8');
  const styles = readFileSync(new URL('styles.css', root), 'utf8');
  const jobs = readFileSync(new URL('js/jobs.js', root), 'utf8');
  const pairs = [...jobs.matchAll(/'([a-z0-9]+)', '([a-z]+)'\]/g)];
  assert.ok(pairs.length > 25, 'expected to find the lists in jobs.js');
  for (const [, picture, colour] of pairs) {
    assert.match(icons, new RegExp(`^  ${picture}: \\[`, 'm'), `no picture called ${picture}`);
    assert.ok(styles.includes(`.tile-${colour} {`), `no colour called ${colour}`);
  }
});

test('a brake light bulb gets the bulb, not the brake disc', () => {
  assert.equal(pictureFor('Brake light bulb'), 'bulb');
  assert.equal(pictureFor('Third brake light'), 'bulb');
  assert.equal(pictureFor('Front brakes'), 'disc');
  assert.equal(pictureFor('Brake fluid flush'), 'brakefluid');
});
