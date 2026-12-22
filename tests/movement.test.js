// Tests for the sums behind things that move with a finger or a tap: the
// title that shrinks (title.js), cards that grow into screens (grow.js),
// rows that are swiped and panels that are dragged (gestures.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shrunkBy } from '../js/title.js';
import { cuts } from '../js/grow.js';
import { hasMoved, isSwipe, swipeActs, dragCloses } from '../js/gestures.js';

// ----- the title -----

test('the title is large at the top, slim once its room has scrolled past, and never beyond', () => {
  assert.equal(shrunkBy(0, 40), 0);
  assert.equal(shrunkBy(10, 40), 0.25);
  assert.equal(shrunkBy(40, 40), 1);
  assert.equal(shrunkBy(900, 40), 1);
  assert.equal(shrunkBy(-60, 40), 0); // pulled down past the top of the page
});

test('a screen without a large title always has a slim one', () => {
  assert.equal(shrunkBy(0, 0), 1);
  assert.equal(shrunkBy(50, 0), 1);
});

// ----- cards that grow -----

const page = { left: 16, top: 60, right: 424, bottom: 1060 };
const view = { top: 60, bottom: 956 };

test('the first cut leaves just the card, and the last leaves all that can be seen', () => {
  const card = { left: 16, top: 400, right: 424, bottom: 470 };
  const found = cuts(page, card, view);
  assert.deepEqual(found.card, [340, 0, 590, 0]); // top, right, bottom, left
  assert.deepEqual(found.whole, [0, 0, 104, 0]);  // the part below the window stays cut
});

test('a card narrower than the page is cut at both sides', () => {
  const found = cuts(page, { left: 224, top: 100, right: 400, bottom: 200 }, view);
  assert.deepEqual(found.card, [40, 24, 860, 208]);
});

test('a card out of sight gives no cuts, so the screen fades instead', () => {
  assert.equal(cuts(page, { left: 16, top: 970, right: 424, bottom: 1040 }, view), null); // below
  assert.equal(cuts(page, { left: 16, top: -80, right: 424, bottom: 70 }, view), null);   // above
  assert.equal(cuts(page, { left: 0, top: 0, right: 0, bottom: 0 }, view), null);         // not drawn at all
});

// ----- swiping a row -----

test('only a mostly sideways movement is a swipe', () => {
  assert.equal(isSwipe(30, 5), true);
  assert.equal(isSwipe(-30, 5), true);
  assert.equal(isSwipe(8, 0), false);   // hardly moved
  assert.equal(isSwipe(30, 28), false); // slantwise: let the page scroll
  assert.equal(isSwipe(5, 80), false);
  assert.equal(hasMoved(5, 5), false); // a tap is never quite still
  assert.equal(hasMoved(0, 20), true);
});

test('a row acts once it has gone far enough, either way', () => {
  assert.equal(swipeActs({ dx: 170, width: 408 }), true);
  assert.equal(swipeActs({ dx: -170, width: 408 }), true);
  assert.equal(swipeActs({ dx: 100, width: 408 }), false);
  assert.equal(swipeActs({ dx: 100, width: 240 }), true); // 40% of a narrow one
});

test('a quick flick acts sooner, but not a tiny one', () => {
  assert.equal(swipeActs({ dx: 70, width: 408, speed: 1 }), true);
  assert.equal(swipeActs({ dx: -70, width: 408, speed: -1 }), true);
  assert.equal(swipeActs({ dx: 30, width: 408, speed: 2 }), false);
});

test('a row being pushed back towards the middle does not act', () => {
  assert.equal(swipeActs({ dx: 200, width: 408, speed: -0.8 }), false);
  assert.equal(swipeActs({ dx: -200, width: 408, speed: 0.8 }), false);
  assert.equal(swipeActs({ dx: 70, width: 408, speed: -1 }), false);
});

// ----- dragging a panel -----

test('a panel closes when dragged well down or flicked, and otherwise springs back', () => {
  assert.equal(dragCloses({ down: 170, height: 600, speed: 0 }), true);
  assert.equal(dragCloses({ down: 90, height: 200, speed: 0 }), true);
  assert.equal(dragCloses({ down: 40, height: 600, speed: 1 }), true);
  assert.equal(dragCloses({ down: 40, height: 600, speed: 0.1 }), false);
  assert.equal(dragCloses({ down: 5, height: 600, speed: 3 }), false);
  assert.equal(dragCloses({ down: 100, height: 600, speed: 0 }), false);
});
