// undo.js: the dark bar that slides up after something is saved or deleted,
// with an Undo button on it ("Fill-up deleted   Undo").
//
// A screen wraps whatever it is about to do:
//
//   await withUndo('Fill-up deleted', async () => {
//     await remove('fillups', id);
//     await deletePhoto(photoId);
//   });
//
// While that runs, db.js notes what each record looked like beforehand. Undo
// puts every one of them back. So a screen never has to say how to reverse
// what it did, even when one tap changes several things (logging an oil
// change also moves its due date).
//
// The change itself is made straight away. Undo is a second change that
// reverses it, so closing the app in the meantime loses nothing.

import { recordChanges, undoChanges } from './db.js';
import { el } from './ui.js';
import { play } from './sound.js';

const SHOWN_FOR = 8000; // thousandths of a second

// app.js registers a function here that redraws the screen after an undo.
let undoneListener = null;
export function onUndone(listener) {
  undoneListener = listener;
}

/** Does `work`, then offers to take it back. Returns whatever `work` returned. */
export async function withUndo(message, work) {
  const { result, changes } = await recordChanges(work);
  if (changes.length > 0) offer(message, changes);
  return result;
}

function offer(message, changes) {
  const button = el('button', { type: 'button', onclick: async () => {
    button.disabled = true; // a double tap must not undo twice
    const undone = await undoChanges(changes);
    if (undone) {
      play('save');
      if (undoneListener) undoneListener();
    }
    show(2500, undone ? 'Undone' : 'It has been changed since, so it was left as it is.');
  } }, 'Undo');
  show(SHOWN_FOR, message, button);
}

// ---------- the bar itself ----------

// The outer box stays on the page all the time, empty, because a screen
// reader only reads out changes to a box it already knew about. There is one
// bar at most: a new one takes the place of the last.
const holder = el('div', { class: 'undo-holder', role: 'status' });
let timer = null;

function show(ms, message, button) {
  clearTimeout(timer);
  if (!holder.isConnected) document.body.append(holder);
  const bar = el('div', { class: 'undo-bar' }, el('span', {}, message), button);
  holder.replaceChildren(bar);
  timer = setTimeout(() => {
    bar.classList.add('going'); // styles.css fades it out
    timer = setTimeout(() => bar.remove(), 250);
  }, ms);
}
