// ripple.js: what happens under your finger when you press something. A circle
// spreads out from it, and a button turns squarer or a list row rounder.
//
// One listener for the whole page does all of it, so a screen never has to
// ask for ripples: anything in PRESSABLE gets them. For each press it lays a
// sheet over the thing pressed, puts a round "wave" in it centred on the
// finger, and grows the wave until it covers the whole thing. When the finger
// lifts, the wave fades and the sheet is taken away again.
//
// The change of shape is a class, "pressed", that is on the thing for as long
// as the wave is strong.
//
// styles.css ("presses", in section 3) says what all of it looks like. This
// file only decides where the wave goes and when.

// Everything that can be pressed. A sheet is pinned inside the thing itself,
// so each of these has "position: relative" (or similar) in styles.css.
const PRESSABLE = [
  'button', '.button-link', '.hero-edit', 'a.hero', 'a.headline-row', 'a.panel', '.tab-bar a', '.back', '.add-choice',
  '.history a', 'a.due-main', '.check', 'summary',
].join(', ');

const GROW = 450; // how long a wave takes to spread, in thousandths of a second
const FADE = 250; // and to fade
// A finger that lands on a list is often about to scroll it, not press it.
// So a touch waits this long before its wave starts; if the page begins to
// move in the meantime, there is no wave at all.
const WAIT = 80;

/**
 * Where a wave goes: how far it has to reach from the point pressed to cover
 * the whole box, and where that puts its left and top edges.
 *
 *   box   { left, top, width, height } of the thing pressed
 *   x, y  where the finger is, measured the same way
 *
 * The reach is the distance to the furthest corner, and a bit, because the
 * outer part of a wave is see-through.
 */
export function waveFor(box, x, y) {
  const across = Math.max(x - box.left, box.left + box.width - x);
  const down = Math.max(y - box.top, box.top + box.height - y);
  const reach = Math.hypot(across, down) * 1.4;
  return { size: 2 * reach, left: x - box.left - reach, top: y - box.top - reach };
}

// The sheet that was last laid over each thing. Two quick taps overlap, and the
// end of the first must not take the pressed look away from the second.
const latest = new WeakMap();

// Starts a wave on `target`. Gives back a function that lets it go. Leaving
// out x and y starts it from the middle (a press made with the keyboard).
function start(target, x, y) {
  const sheet = document.createElement('span');
  sheet.className = 'ripples';
  sheet.setAttribute('aria-hidden', 'true');
  target.append(sheet);
  const box = sheet.getBoundingClientRect();
  const { size, left, top } = waveFor(box, x ?? box.left + box.width / 2, y ?? box.top + box.height / 2);

  const wave = document.createElement('span');
  wave.className = 'wave';
  wave.style.cssText = `width:${size}px;height:${size}px;left:${left}px;top:${top}px`;
  sheet.append(wave);
  latest.set(target, sheet);
  // For people who ask for less movement the whole thing lights up at once,
  // and keeps its shape.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!calm) {
    target.classList.add('pressed');
    wave.animate([{ transform: 'scale(0.08)' }, { transform: 'none' }],
      { duration: GROW, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  }

  const began = performance.now();
  return function letGo() {
    // A quick tap still gets to see most of its wave before it fades.
    const soonest = calm ? 100 : GROW * 0.55;
    setTimeout(() => {
      if (latest.get(target) === sheet) target.classList.remove('pressed');
      wave.animate([{ opacity: getComputedStyle(wave).opacity }, { opacity: 0 }], { duration: FADE, fill: 'forwards' });
      // A timer, not the end of the fade: a browser in the background may
      // never finish the fade, and the sheet must not be left behind.
      setTimeout(() => sheet.remove(), FADE);
    }, Math.max(0, soonest - (performance.now() - began)));
  };
}

/** Called once by app.js. */
export function startRipples() {
  let press = null; // the press going on now: { begin, letGo, timer }

  const end = () => {
    if (!press) return;
    clearTimeout(press.timer);
    if (press.letGo) press.letGo();
    press = null;
  };

  document.addEventListener('pointerdown', (event) => {
    end();
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    const target = event.target.closest(PRESSABLE);
    if (!target) return;
    press = { x: event.clientX, y: event.clientY, begin() { this.letGo ??= start(target, event.clientX, event.clientY); } };
    const mine = press;
    if (event.pointerType === 'touch') press.timer = setTimeout(() => mine.begin(), WAIT);
    else press.begin();
  }, { passive: true });

  // A finger sliding along is not pressing: it is swiping a row (swipe.js) or
  // dragging something. The wave fades, or never starts.
  document.addEventListener('pointermove', (event) => {
    if (press && event.isPrimary && event.pointerType === 'touch' &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) end();
  }, { passive: true });

  document.addEventListener('pointerup', () => {
    if (press) press.begin(); // a tap quicker than the wait still shows
    end();
  }, { passive: true });
  // The phone has taken the touch over, to scroll the page.
  document.addEventListener('pointercancel', end, { passive: true });

  // Pressing with the keyboard: Enter or the space bar on whatever is lit.
  // (The space bar does nothing on a link, so there it makes no wave.)
  document.addEventListener('keydown', (event) => {
    if (event.repeat || !(event.target instanceof Element)) return;
    const target = event.target.matches('input') ? event.target.closest('.check') : event.target;
    const presses = event.key === ' ' ? !target?.matches('a') : event.key === 'Enter' && !target?.matches('.check');
    if (presses && target?.matches(PRESSABLE)) start(target)();
  });
}
