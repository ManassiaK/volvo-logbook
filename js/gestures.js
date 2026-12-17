// gestures.js: decides what a moving finger means, for rows that are swiped
// (swipe.js) and panels that are dragged (sheet.js).
// Pure: numbers in, yes or no out, tested in tests/movement.test.js.
//
// Distances are in pixels, speeds in pixels per thousandth of a second.

const START = 12; // how far a finger moves before we decide what it is doing

/** Has the finger moved far enough to tell what it is doing? */
export const hasMoved = (dx, dy) => Math.hypot(dx, dy) > START;

/** Is it swiping a row sideways, rather than scrolling the page? */
export const isSwipe = (dx, dy) => Math.abs(dx) > START && Math.abs(dx) > Math.abs(dy) * 1.5;

/**
 * Has a row gone far enough to act, if the finger lets go now?
 *   dx     how far it has moved; to the left is negative
 *   width  how wide the row is
 *   speed  how fast it was moving at the end, the same way round as dx
 * A quick flick counts sooner than a slow drag. A row being pushed back
 * towards the middle does not act, however far out it still is.
 */
export function swipeActs({ dx, width, speed = 0 }) {
  const far = Math.abs(dx);
  const onwards = speed * Math.sign(dx); // how fast it is still going outwards
  if (onwards < -0.3) return false;
  return far >= Math.min(width * 0.4, 160) || (far > 48 && onwards > 0.6);
}

/**
 * Should a panel close when the finger lets go, or spring back up?
 *   down    how far it has been dragged down
 *   height  how tall it is
 *   speed   how fast the finger was moving down
 */
export const dragCloses = ({ down, height, speed }) =>
  down > height * 0.4 || down > 160 || (speed > 0.5 && down > 24);
