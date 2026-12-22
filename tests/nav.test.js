// Tests for the pure half of js/nav.js: how far in a screen is, which way a
// move went, and so how the next screen should arrive.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { depthOf, stepTrail, arrivalStyle, arrowStepsBack, nearestTab } from '../js/nav.js';

test('depthOf: tabs are 0, screens opened from them are deeper', () => {
  assert.equal(depthOf({ ownTab: true, param: '' }), 0);           // #summary
  assert.equal(depthOf({ ownTab: true, param: 'abc' }), 1);        // #fillup/abc (edit)
  assert.equal(depthOf({ ownTab: false, param: '' }), 1);          // #schedule
  assert.equal(depthOf({ ownTab: false, param: 'sched-oil' }), 2); // #schedule/sched-oil
});

test('nearestTab: an entry belongs to the tab it was opened from', () => {
  const isTab = (address) => ['due', 'summary', 'settings', 'fillup'].includes(address);
  assert.equal(nearestTab(['due', 'summary', 'service/abc'], isTab), 'summary');
  assert.equal(nearestTab(['settings', 'schedule', 'schedule/a'], isTab), 'settings');
  assert.equal(nearestTab(['service/abc'], isTab), null); // the app was opened here
});

test('stepTrail: a new screen makes the trail longer', () => {
  assert.deepEqual(stepTrail([], 'fillup'), { trail: ['fillup'], went: 'on' });
  assert.deepEqual(stepTrail(['settings'], 'schedule'), { trail: ['settings', 'schedule'], went: 'on' });
});

test('stepTrail: the screen you came from makes it shorter', () => {
  assert.deepEqual(
    stepTrail(['settings', 'schedule', 'schedule/a'], 'schedule'),
    { trail: ['settings', 'schedule'], went: 'back' });
});

test('stepTrail: the screen already showing changes nothing', () => {
  const trail = ['due'];
  assert.deepEqual(stepTrail(trail, 'due'), { trail: ['due'], went: 'nowhere' });
});

test('stepTrail: leaves the list it was given alone, and never grows past fifty', () => {
  const trail = ['a', 'b'];
  stepTrail(trail, 'c');
  assert.deepEqual(trail, ['a', 'b']);

  let long = [];
  for (let i = 0; i < 80; i++) long = stepTrail(long, `screen-${i}`).trail;
  assert.equal(long.length, 50);
  assert.equal(long.at(-1), 'screen-79');
});

test('arrivalStyle: the first screen and tab taps rise', () => {
  assert.equal(arrivalStyle({ from: null, to: 0, went: 'on' }), 'rise');
  assert.equal(arrivalStyle({ from: null, to: 1, went: 'on' }), 'rise');   // opened straight onto #schedule
  assert.equal(arrivalStyle({ from: 0, to: 0, went: 'on' }), 'rise');      // tab to tab
  assert.equal(arrivalStyle({ from: 0, to: 0, went: 'back' }), 'rise');    // tab back to the tab before
  assert.equal(arrivalStyle({ from: 2, to: 0, went: 'on', byTab: true }), 'rise'); // a tab tapped from deep inside
});

test('arrivalStyle: a step in slides forward, a step out slides back', () => {
  assert.equal(arrivalStyle({ from: 0, to: 1, went: 'on' }), 'forward');   // Summary -> edit fill-up
  assert.equal(arrivalStyle({ from: 1, to: 2, went: 'on' }), 'forward');   // Schedule -> one item
  assert.equal(arrivalStyle({ from: 2, to: 1, went: 'back' }), 'back');
  // Saving goes to a tab you did not come from: still a step out.
  assert.equal(arrivalStyle({ from: 1, to: 0, went: 'on' }), 'back');
});

test('arrivalStyle: between screens equally deep, the trail decides', () => {
  assert.equal(arrivalStyle({ from: 1, to: 1, went: 'on' }), 'forward');   // inbox -> fill-up from photo
  assert.equal(arrivalStyle({ from: 1, to: 1, went: 'back' }), 'back');    // ...and Cancel
});

test('arrivalStyle: the same screen drawn again stays still', () => {
  assert.equal(arrivalStyle({ from: 0, to: 0, went: 'nowhere' }), 'still');
  assert.equal(arrivalStyle({ from: 1, to: 1, went: 'nowhere', byTab: true }), 'still');
});

test('the back arrow steps back to the screen it names, or to one further out', () => {
  // Summary, then a chart: back to Summary.
  assert.equal(arrowStepsBack({ behind: 'summary', behindDepth: 0, depth: 2, href: '#summary' }), true);
  // The photo inbox, then a fill-up from a photo (equally far in): back to the inbox.
  assert.equal(arrowStepsBack({ behind: 'inbox', behindDepth: 1, depth: 1, href: '#inbox' }), true);
  // Settings, then the inbox: back to Settings.
  assert.equal(arrowStepsBack({ behind: 'settings', behindDepth: 0, depth: 1, href: '#settings' }), true);
  // Nothing behind (opened straight onto this screen): follow the link.
  assert.equal(arrowStepsBack({ behind: null, behindDepth: null, depth: 2, href: '#schedule' }), false);
});

test('after a reload on an item, the list\'s back arrow leads out, not back into the item', () => {
  // Reloaded on schedule/sched-oil, then the arrow led out to the schedule.
  // Behind the schedule is now the item, which is further in: not "back".
  assert.equal(arrowStepsBack({ behind: 'schedule/sched-oil', behindDepth: 2, depth: 1, href: '#settings' }), false);
});
