// grow.js: works out how a tapped card grows into the screen it opens, and
// how that screen shrinks back into its card on the way back.
//
// The trick: the new screen is put on the page at its full size straight
// away, but with everything outside the card's outline cut off, so it looks
// like the card. Then the cut widens until the whole screen shows. Going back
// is the same in reverse. The cutting is CSS's "clip-path: inset(...)", which
// takes how much to cut off each side: top, right, bottom, left.
//
// This file finds the card and does the sums. app.js puts the screens on the
// page, and styles.css ("going in and coming back") plays the movement.

// What can grow: a whole row or card, not only the words in it.
const CARDS = '.history li, .due-row, a.headline-row, a.hero, a.panel';

/** The card or row that something tapped belongs to. */
export function cardOf(node) {
  // The + menu's choices come out of the + button, so a screen does too.
  if (node.closest('.add')) return document.querySelector('.add-button');
  return node.closest(CARDS) ?? node;
}

/** The card in `box` that leads to `address`, for a screen to shrink back into. Null if there is none. */
export function cardLeadingTo(box, address) {
  // (A button that leads to a screen says where in "data-to".)
  const link = [...box.querySelectorAll('a[href], [data-to]')]
    .find((node) => (node.dataset.to ?? node.getAttribute('href')) === `#${address}`);
  if (link) return cardOf(link);
  const choice = document.documentElement.classList.contains('has-add') &&
    [...document.querySelectorAll('.add-choice')].some((a) => a.getAttribute('href') === `#${address}`);
  return choice ? document.querySelector('.add-button') : null;
}

/**
 * How much to cut off each side of a screen to leave only the card.
 *   page   { left, top, right, bottom } of the screen
 *   card   the same for the card
 *   view   { top, bottom }: the part of the window that screens show in
 *
 * Returns { card, whole }, each a list of four (top, right, bottom, left).
 * `whole` is the cut that leaves everything that can be seen: a long screen
 * carries on below the window, and growing all the way down there would make
 * the part you can see rush past. Returns null when the card cannot be seen.
 */
export function cuts(page, card, view) {
  const left = Math.max(page.left, card.left);
  const right = Math.min(page.right, card.right);
  const seen = Math.min(view.bottom, card.bottom) - Math.max(view.top, card.top);
  if (right - left < 16 || seen < 16) return null;
  return {
    card: [card.top - page.top, page.right - right, page.bottom - card.bottom, left - page.left],
    whole: [Math.max(0, view.top - page.top), 0, Math.max(0, page.bottom - view.bottom), 0],
  };
}

const inset = (sides, radius) => `inset(${sides.map((n) => `${n.toFixed(1)}px`).join(' ')} round ${radius})`;

/** What the card looks like now, while it can still be measured. */
export function lookOf(card) {
  const style = getComputedStyle(card);
  let { left, top, right, bottom } = card.getBoundingClientRect();
  // The + button may still be on its way in, and small. Take its real size.
  if (card.matches('.add-button')) {
    const x = (left + right) / 2;
    const y = (top + bottom) / 2;
    const half = card.offsetWidth / 2;
    [left, top, right, bottom] = [x - half, y - half, x + half, y + half];
  }
  // A row in a list has no colour of its own; the card around it has.
  const painted = [card, card.closest('.card')].find((node) =>
    node && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(getComputedStyle(node).backgroundColor));
  return {
    rect: { left, top, right, bottom },
    colour: painted ? getComputedStyle(painted).backgroundColor : 'var(--surface)',
    radius: card.matches('li:not(.due-row)') ? '16px' : style.borderTopLeftRadius,
  };
}

/**
 * Gives a screen's box what styles.css needs to grow it out of a card, or
 * shrink it into one. Returns false if that cannot be done.
 */
export function setCuts(box, look, view) {
  const sides = look && cuts(box.getBoundingClientRect(), look.rect, view);
  if (!sides) return false;
  box.style.setProperty('--card-cut', inset(sides.card, look.radius));
  box.style.setProperty('--whole-cut', inset(sides.whole, '0px'));
  box.style.setProperty('--card-colour', look.colour);
  return true;
}
