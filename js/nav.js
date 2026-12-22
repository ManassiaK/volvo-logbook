// nav.js: remembers the way you came through the app, so it knows which way
// is "back".
//
// The four tabs sit side by side. Other screens are opened from inside one of
// them (Settings, then Maintenance schedule, then one item), each a step
// further in. On a step in, the new screen grows out of whatever was tapped, and
// a step back shrinks it into its place again. app.js and grow.js do the
// moving. This file answers the questions it has to ask first: how far in
// is this screen, and are we going on or coming back?
//
// The functions above "the trail" are pure (they only look at what they are given)
// and are tested in tests/nav.test.js. The rest keep the trail itself.
//
// An "address" here is the part after the # with the # taken off:
// "summary", "schedule/sched-oil", "fillup/from/abc123".

/**
 * How far in a screen is. The four tabs are 0. A screen with no tab of its
 * own is one step in, and anything after a slash in the address ("one
 * particular item") is a step further.
 *
 *   summary 0 · fillup/<id> 1 · schedule 1 · schedule/<id> 2 · service/new 2
 */
export function depthOf({ ownTab, param }) {
  return (ownTab ? 0 : 1) + (param ? 1 : 0);
}

/**
 * The trail after a move to `address`, and which way that move went:
 *   'nowhere'  it is the screen already showing
 *   'back'     it is the screen you came from, so the trail gets shorter
 *   'on'       anything else, so the trail gets longer
 * The list handed in is left alone; a new one is returned.
 */
export function stepTrail(trail, address) {
  if (trail.at(-1) === address) return { trail, went: 'nowhere' };
  if (trail.at(-2) === address) return { trail: trail.slice(0, -1), went: 'back' };
  // Fifty is far more than anyone goes, and stops the list growing for ever.
  return { trail: [...trail, address].slice(-50), went: 'on' };
}

/**
 * How the next screen should arrive:
 *   'rise'     fade up from below (the first screen, and any tap on a tab)
 *   'forward'  grow out of the card that was tapped (a step further in)
 *   'back'     shrink back into it (a step back out)
 *   'still'    no movement (the same screen drawn again)
 *
 * `from` and `to` are depths (`from` is null before any screen has been
 * shown), `went` is from stepTrail, `byTab` is true for a tap on the tab bar.
 */
export function arrivalStyle({ from, to, went, byTab = false }) {
  if (went === 'nowhere') return 'still';
  if (from == null || byTab || (from === 0 && to === 0)) return 'rise';
  if (to !== from) return to > from ? 'forward' : 'back';
  // Two screens equally far in (the photo inbox, then a fill-up from a photo).
  return went === 'back' ? 'back' : 'forward';
}

/**
 * The tab a trail leads out of: the last address on it that is a tab, or null.
 * It is the tab to light up, so that an entry opened from Summary does not
 * look as if it were part of Due. isTab(address) says which addresses are tabs.
 */
export function nearestTab(trail, isTab) {
  return [...trail].reverse().find(isTab) ?? null;
}

// ---------- the trail ----------

// Addresses in the order you went through them. The last is on screen now.
// It starts again from empty each time the app is opened.
let trail = [];

const addressOf = (hash) => hash.replace(/^#/, '');

/** Called by app.js for every screen it shows. Returns which way the move went. */
export function arrive(address) {
  const step = stepTrail(trail, address);
  trail = step.trail;
  return step.went;
}

/** The address of the screen you came here from, or null if this was the first. */
export function cameFrom() {
  return trail.at(-2) ?? null;
}

/** The tab you came to this screen through, or null if it was opened directly. */
export const cameThrough = (isTab) => nearestTab(trail, isTab);

/** True if a link to `hash` would lead to the screen you just came from. */
export function leadsBack(hash) {
  return cameFrom() != null && cameFrom() === addressOf(hash);
}

/**
 * Does the back arrow step back to the screen behind (true), or follow its
 * own link (false)?
 *
 *   behind       the address of the screen behind, or null if there is none
 *   behindDepth  how far in that screen is
 *   depth        how far in this one is
 *   href         where the arrow's own link leads
 *
 * It steps back if the screen behind is the one its link names, or is
 * further out than this one. A screen further in is not "back", even though
 * it came first: after a reload on an item, the arrow leads out to the list,
 * and the list's arrow must then lead on out, not back into the item again.
 */
export function arrowStepsBack({ behind, behindDepth, depth, href }) {
  if (behind == null) return false;
  return behind === addressOf(href) || behindDepth < depth;
}

/**
 * Where a form goes when it is done, if it can be opened from more than one
 * tab: the one it was opened from. If that is none of `tabs` (the app was
 * opened straight onto the form, say), the first of them.
 */
export function backToTab(...tabs) {
  const from = cameFrom();
  return `#${tabs.includes(from) ? from : tabs[0]}`;
}

/**
 * Moves to another screen from code, for example after a save. Screens call
 * this rather than setting location.hash themselves.
 *
 * If that screen is the one you came from, this steps back to it instead of
 * opening a second copy on top. That keeps the phone's own idea of "back"
 * (a swipe from the edge of the screen) the same as the app's.
 */
export function go(hash) {
  if (leadsBack(hash)) history.back();
  else location.hash = hash;
}
