// sheet.js: a panel that slides up from the bottom, for a quick job that
// should not take you away from the screen you are on.
//
//   openSheet('Update odometer', (close) => odometerForm({ onCancel: close, ... }));
//
// The second part is handed a function that closes the panel, and returns
// what to put in it. The panel also closes when you drag it down, tap outside
// it, press Escape or move to another screen. A tap outside is ignored once
// something has been typed, so that putting the keyboard away cannot lose it.
//
// It is a <dialog>, the browser's own kind of pop-up: while it is open nothing
// behind it can be tapped, and the Tab key stays inside it.

import { el } from './ui.js';
import { keyboardState } from './keyboard.js';
import { dragCloses } from './gestures.js';

const LEAVING = 250; // how long it takes to slide away, as in styles.css

let open = null; // the panel on show, if any

export function openSheet(title, fill) {
  if (open) return;
  const grip = el('div', { class: 'sheet-grip' },
    el('div', { class: 'sheet-handle', 'aria-hidden': 'true' }),
    el('h2', { id: 'sheet-title' }, title));
  const sheet = el('dialog', { class: 'sheet', 'aria-labelledby': 'sheet-title' }, grip);
  open = sheet;

  // The phone's keyboard covers the bottom of the page, so the panel sits on
  // top of it instead (keyboard.js explains how we know where it is).
  const view = window.visualViewport;
  function makeRoom() {
    const { up, edge } = keyboardState({
      pageHeight: window.innerHeight, viewHeight: view.height, viewTop: view.offsetTop, scale: view.scale,
    });
    sheet.style.setProperty('--lifted', up ? `${Math.round(window.innerHeight - edge)}px` : '0px');
  }

  function close() {
    if (open !== sheet) return;
    open = null;
    sheet.classList.add('closing');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => { sheet.close(); sheet.remove(); }, calm ? 0 : LEAVING);
    window.removeEventListener('hashchange', close);
    for (const event of ['resize', 'scroll']) view?.removeEventListener(event, makeRoom);
  }

  sheet.append(el('div', { class: 'sheet-body' }, fill(close)));
  sheet.addEventListener('cancel', (event) => { event.preventDefault(); close(); }); // Escape
  // A tap on the dimmed page counts as a tap on the dialog itself.
  sheet.addEventListener('click', (event) => {
    const outside = event.target === sheet && event.clientY < sheet.getBoundingClientRect().top;
    const typed = [...sheet.querySelectorAll('input, textarea')].some((box) => box.value !== box.defaultValue);
    if (outside && !typed) close();
  });
  window.addEventListener('hashchange', close);
  for (const event of ['resize', 'scroll']) view?.addEventListener(event, makeRoom);
  letDrag(sheet, grip, close);

  document.body.append(sheet);
  sheet.showModal();
  sheet.querySelector('input')?.focus();
}

// Dragging the panel down by its top edge.
function letDrag(sheet, grip, close) {
  let finger = null; // where it went down, where and when it last was, and how fast it is
  const down = () => Math.max(0, finger.y - finger.start);

  grip.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    finger = { start: event.clientY, y: event.clientY, at: event.timeStamp, speed: 0 };
    grip.setPointerCapture(event.pointerId); // keep hearing from it wherever it goes
  });
  grip.addEventListener('pointermove', (event) => {
    if (!finger) return;
    finger.speed = (event.clientY - finger.y) / Math.max(1, event.timeStamp - finger.at);
    finger.y = event.clientY;
    finger.at = event.timeStamp;
    sheet.style.transition = 'none';
    sheet.style.transform = `translateY(${down()}px)`;
  });
  function letGo(event) {
    if (!finger) return;
    const closes = event.type === 'pointerup' &&
      dragCloses({ down: down(), height: sheet.offsetHeight, speed: finger.speed });
    finger = null;
    sheet.style.transition = '';
    if (closes) close();
    else sheet.style.transform = '';
  }
  grip.addEventListener('pointerup', letGo);
  grip.addEventListener('pointercancel', letGo);
}
