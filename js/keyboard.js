// keyboard.js: keeps what matters in sight while the phone's keyboard is up.
//
// A phone's keyboard covers the bottom third of the screen, which on the
// Fill-up form is right where Save is. The keyboard's own checkmark puts it
// away. For anyone who would rather not, this gives the screen extra room at
// the bottom for as long as the keyboard is up, so that a form can be scrolled
// until its Save button is clear of the keys. It also makes sure that the box
// being typed in, and a red message if the form has one, are not behind them.
//
// Otherwise nothing should move. Left to itself, an iPhone slides the whole
// page, title and all, until the box you tapped is in the middle of what is
// left above the keyboard, even if it was in plain sight already. On Fill-up
// that pushed the dial off the top. It leaves the page alone if the app puts
// the cursor in the box itself and says "preventScroll", so for a form that is
// what happens here. Should the page slide all the same, it is put back.
//
// How it knows where the keyboard is: the browser reports the part of the
// page that can really be seen (the "visual viewport"). When a keyboard
// slides up, that part gets shorter.
//
// This could only be tried against a pretend keyboard where it was written.
//
// (It uses no other file, so that tests/keyboard.test.js can load it outside a
// browser to check the sums.)

/**
 * Works out whether a keyboard is showing, from what the browser reports.
 *
 *   pageHeight  the height of the whole page, keyboard or no keyboard
 *   viewHeight  how much of it can be seen right now
 *   viewTop     how far the seen part has been pushed down the page
 *               (a phone slides the page up to keep the cursor in view)
 *   scale       how far the page is pinch-zoomed; 1 is not at all
 *
 * Returns:
 *   up      true if a keyboard is showing
 *   height  how tall the keyboard is (0 when there is none)
 *   edge    where the seen part ends and the keyboard begins, measured from
 *           the top of the page
 *
 * A real keyboard is 250 pixels or more. The seen part also shrinks a little
 * when a browser shows its own toolbars, so anything under 120 is not counted.
 * While the page is zoomed in the sums stop meaning much, so that is "no".
 */
export function keyboardState({ pageHeight, viewHeight, viewTop = 0, scale = 1 }) {
  const hidden = Math.max(0, pageHeight - viewHeight);
  const up = Math.abs(scale - 1) < 0.01 && hidden > 120;
  return { up, height: up ? hidden : 0, edge: viewTop + viewHeight };
}

// The boxes that bring up the keyboard, on a form of the screen itself. A panel
// rises above the keyboard on its own (sheet.js), and a search box has no Save
// button to reach.
const isFormBox = (node) => node instanceof Element && Boolean(node.form) && !node.closest('.sheet') &&
  node.matches('input[type="text"], input[type="password"], textarea');

/** Called once by app.js. Does nothing in a browser that cannot say where the keyboard is. */
export function startKeyboardRoom() {
  const view = window.visualViewport;
  if (!view) return;
  const page = document.documentElement;
  const scroller = document.getElementById('scroller');
  const header = document.querySelector('.app-header');

  let shown = []; // the box and the message that were last brought into sight
  let finger = null; // where and when the finger now on the screen came down

  // Runs whenever the keyboard, the cursor or the page may have moved.
  function update() {
    const { up, height, edge } = keyboardState({
      pageHeight: window.innerHeight, viewHeight: view.height, viewTop: view.offsetTop, scale: view.scale,
    });
    const field = document.activeElement;
    const form = up && field && !field.closest('.sheet') ? field.form : null;
    // styles.css uses these two to make the room.
    page.classList.toggle('keyboard-up', Boolean(form));
    if (!form) { shown = []; return; }
    page.style.setProperty('--keyboard', `${Math.round(height)}px`);

    // The phone slid the page: put it back. That counts as a "scroll" of the
    // view, so this function runs again, and then finds the page in its place.
    if (view.offsetTop > 1 && !finger) {
      shown = [];
      window.scrollTo(0, 0);
      return;
    }

    // Bring the box and the message into sight, but only once for each, so
    // that the page can still be dragged about by hand afterwards.
    const box = field.closest('.field-row, .minor-field') || field;
    const message = [...form.querySelectorAll('.problem')].find((line) => line.textContent.trim());
    if (shown[0] === box && shown[1] === message) return;
    shown = [box, message];
    const bottomOf = (thing) => (thing ? thing.getBoundingClientRect().bottom : 0);
    const hidden = Math.max(0, Math.max(bottomOf(box), bottomOf(message)) + 10 - edge);
    // Never so far that the box itself goes behind the title.
    const spare = box.getBoundingClientRect().top - bottomOf(header) - 10;
    scroller.scrollTop += Math.min(hidden, spare);
  }

  // A tap on a box: the app puts the cursor in it, so that the page stays put.
  document.addEventListener('touchstart', (event) => {
    const { clientX: x, clientY: y } = event.touches[0];
    finger = { x, y, at: event.timeStamp, alone: event.touches.length === 1 };
  }, { passive: true });
  document.addEventListener('touchcancel', () => { finger = null; });
  document.addEventListener('touchend', (event) => {
    const began = finger;
    finger = null;
    const box = event.target;
    if (!began?.alone || !event.cancelable || !isFormBox(box)) return;
    // A drag, or a finger held down to select something, is not a tap.
    const { clientX, clientY } = event.changedTouches[0];
    if (Math.hypot(clientX - began.x, clientY - began.y) > 10 || event.timeStamp - began.at > 400) return;
    // Two cases are left to the phone, which puts the cursor where the finger
    // was: the box you are typing in already, and one with words in it. In a
    // number the end is the best place, as the last digits are what change.
    if (box === document.activeElement && page.classList.contains('keyboard-up')) return;
    if (box.value && !box.inputMode) return;
    event.preventDefault();
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
  });
  // The same for the arrows above the keyboard, which go from box to box.
  document.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (page.classList.contains('keyboard-up') && isFormBox(next)) next.focus({ preventScroll: true });
  });

  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  document.addEventListener('focusin', update);
  // Moving from one box to the next leaves the first a moment before it enters
  // the second. Waiting that moment stops the page jumping in between.
  document.addEventListener('focusout', () => setTimeout(update, 100));
  // A form that refuses writes its message a moment after Save is tapped.
  document.addEventListener('submit', () => setTimeout(() => { shown = []; update(); }, 100));
}
