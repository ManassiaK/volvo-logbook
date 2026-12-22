// swipe.js: rows you can swipe sideways to act on, as in a mail app.
//
//   el('li', {}, swipeable({ icon: 'bin', words: 'Delete', kind: 'bad', act: ... },
//     what is in the row))
//
// The row's contents sit on a layer of their own, which follows the finger.
// Behind it a colour shows, with a picture of what will happen. The colour
// turns strong once the row has gone far enough: let go then and it happens,
// let go sooner and the row springs back.
//
// It is for fingers only. Everything a swipe does can also be done by tapping
// the row or its button, so nothing depends on knowing about it.

import { el } from './ui.js';
import { picture } from './icons.js';
import { tick } from './haptics.js';
import { play } from './sound.js';
import { hasMoved, isSwipe, swipeActs } from './gestures.js';

const EDGE = 28; // a touch starting this close to the side is the phone's own "go back"

/**
 * The layers of a row that can be swiped, to go inside its <li>.
 *   icon, words  what shows behind it
 *   kind         'bad' (red, for deleting) or 'good' (green)
 *   leaves       true if the row is going: it slides off and the list closes up.
 *                Otherwise it springs back as `act` runs.
 *   act          what to do
 *   front        a class for the layer the contents are on
 */
export function swipeable({ icon, words, kind, leaves = false, act, front: name = '' }, ...contents) {
  const front = el('div', { class: `swipe-front ${name}` }, contents);
  const behind = el('div', { class: `swipe-behind ${kind}`, hidden: true, 'aria-hidden': 'true' },
    picture(icon), el('span', {}, words));

  let finger = null; // where it went down, where and when it last was, and how fast it is
  let swipedAt = 0;  // when a swipe last ended, so that a click after it can be ignored

  const move = (dx) => { front.style.transform = dx ? `translateX(${dx}px)` : ''; };
  // If what the swipe asked for did not work (the database refused), the row
  // comes back, so that it does not look deleted when it is not.
  function failed(err) {
    console.error(err);
    play('error');
    const row = front.parentElement;
    row.getAnimations().forEach((movement) => movement.cancel());
    row.style.overflow = '';
    springBack();
  }
  function springBack() {
    front.classList.remove('held');
    move(0);
    setTimeout(() => { if (!finger) behind.hidden = true; }, 300);
  }

  front.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.pointerType === 'mouse') return;
    if (event.clientX < EDGE || event.clientX > window.innerWidth - EDGE) return;
    finger = { x: event.clientX, y: event.clientY, lastX: event.clientX, at: event.timeStamp, speed: 0, swiping: false };
  });

  front.addEventListener('pointermove', (event) => {
    if (!finger) return;
    const dx = event.clientX - finger.x;
    const dy = event.clientY - finger.y;
    if (!finger.swiping) {
      if (!hasMoved(dx, dy)) return;
      if (!isSwipe(dx, dy)) { finger = null; return; } // scrolling, then
      finger.swiping = true;
      front.setPointerCapture(event.pointerId); // keep hearing from it wherever it goes
      front.classList.add('held');
      behind.hidden = false;
    }
    finger.speed = (event.clientX - finger.lastX) / Math.max(1, event.timeStamp - finger.at);
    finger.lastX = event.clientX;
    finger.at = event.timeStamp;
    behind.classList.toggle('from-right', dx < 0);
    const ready = swipeActs({ dx, width: front.offsetWidth });
    if (ready !== behind.classList.contains('ready')) {
      behind.classList.toggle('ready', ready);
      tick();
    }
    move(dx);
  });

  front.addEventListener('pointerup', (event) => {
    if (!finger) return;
    const { swiping, speed, x } = finger;
    finger = null;
    if (!swiping) return;
    swipedAt = Date.now();
    const dx = event.clientX - x;
    const acts = swipeActs({ dx, width: front.offsetWidth, speed });
    behind.classList.toggle('ready', acts);
    if (acts && leaves) {
      slideOff(front, Math.sign(dx)).then(act).catch(failed);
    } else {
      springBack();
      if (acts) {
        swipedAt = 0; // `act` may press a button in this very row
        try {
          Promise.resolve(act()).catch(failed);
        } catch (err) {
          failed(err);
        }
      }
    }
  });
  // The phone took the touch over, to scroll the page.
  front.addEventListener('pointercancel', () => {
    const swiping = finger && finger.swiping;
    finger = null;
    if (swiping) springBack();
  });
  // A browser may count the end of a swipe as a tap on the row. It was not.
  front.addEventListener('click', (event) => {
    if (Date.now() - swipedAt > 400) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  return [behind, front];
}

// Off to one side (-1 left, 1 right), and then the list closes over the gap.
async function slideOff(front, side) {
  front.classList.remove('held');
  front.style.transform = `translateX(${side * front.offsetWidth}px)`;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const row = front.parentElement;
  row.style.overflow = 'hidden';
  row.animate([{ height: `${row.offsetHeight}px` }, { height: 0 }],
    { duration: 180, delay: 160, fill: 'forwards', easing: 'ease-out' });
  // A timer, not the end of the movement: a browser in the background may
  // never finish the movement, and the row must still be deleted.
  await new Promise((done) => setTimeout(done, 340));
}
