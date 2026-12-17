// title.js: the large title that shrinks into a slim bar as you scroll.
//
// A screen that is a list or an overview exports `bigTitle = true`. It opens
// with its title large, in a space of its own. As the screen scrolls up, the
// title shrinks by the same amount, until it is the size of any other title
// in a slim bar. Forms keep the slim bar from the start, so that their boxes
// and Save button stay as high up as they can.
//
// There is only ever one title. This file works out how far it has shrunk, a
// number from 0 (large) to 1 (slim), and hands it to styles.css as --shrunk.
// The rules there turn that into a size and a place.

/**
 * How far the title has shrunk.
 *   scrolled  how far down the screen has been scrolled
 *   extra     how much taller than the slim bar the large title's space is
 * Pulling a phone's page down past its top gives a negative `scrolled`.
 */
export function shrunkBy(scrolled, extra) {
  if (!(extra > 0)) return 1;
  return Math.min(1, Math.max(0, scrolled / extra));
}

/** Brings the title into line with how far the screen is scrolled now. */
export function placeTitle() {
  const { scrollTop } = document.getElementById('scroller');
  const header = document.querySelector('.app-header');
  const extra = parseFloat(getComputedStyle(document.body).getPropertyValue('--extra')) || 0;
  header.style.setProperty('--shrunk', shrunkBy(scrollTop, extra).toFixed(3));
  // With the screen sliding underneath it, the bar takes on a card's colour.
  header.classList.toggle('scrolled', scrollTop > extra + 2);
}

/** Called by app.js as each screen goes on: a large title or not, and is there a back arrow? */
export function setTitleKind({ big, deep }) {
  document.querySelector('.app-header').classList.toggle('deep', deep);
  document.body.classList.toggle('big-title', big);
  document.body.classList.toggle('deep-title', deep);
}

/** Called once by app.js. */
export function startTitle() {
  document.getElementById('scroller').addEventListener('scroll', placeTitle, { passive: true });
}
