// keyboard.js: keeps a form's Save button in reach while the phone's
// keyboard is up.
//
// A phone's keyboard covers the bottom third of the screen, which on the
// Fill-up form is right where Save is, and the number pad has no "enter" key
// to save with either. So while you are typing in a form, a copy of its Save
// button rides just above the keyboard. One tap saves, with no need to put
// the keyboard away first. If the form refuses the entry, its red message is
// shown in the bar too, because the form's own copy may be under the keyboard.
//
// How it knows where the keyboard is: the browser reports the part of the
// page that can really be seen (the "visual viewport"). When a keyboard
// slides up, that part gets shorter, and the bar is pinned to its bottom edge.
//
// This could only be tried against a pretend keyboard where it was written.
// On a real phone the things to watch are whether the bar sits flush on the
// keyboard and whether it keeps up when the page is dragged. If it misbehaves
// the form's own Save button is untouched and works as before.
//
// (This file builds its three elements by hand rather than with el() from
// ui.js. That keeps it free of other files, so tests/keyboard.test.js can
// load it outside a browser to check the sums.)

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

// Kinds of <input> that do not bring up a keyboard.
const NOT_TYPED = ['checkbox', 'radio', 'file', 'date', 'datetime-local', 'button', 'submit'];

/** Called once by app.js. Does nothing in a browser that cannot say where the keyboard is. */
export function startKeyboardBar() {
  const view = window.visualViewport;
  if (!view) return;
  const scroller = document.getElementById('scroller');

  // The bar: the form's red message if it has one, and the button.
  // (Screen readers already hear the message from the form itself.)
  const problem = document.createElement('div');
  problem.className = 'small problem';
  problem.setAttribute('aria-hidden', 'true');
  const button = document.createElement('button');
  button.type = 'button';
  const bar = document.createElement('div');
  bar.className = 'keyboard-bar';
  bar.hidden = true;
  bar.append(problem, button);
  document.body.append(bar);

  let form = null;    // the form being typed in, while the bar is showing
  let cleared = null; // the box that has already been moved clear of the bar
  let edge = 0;       // where the keyboard begins (see keyboardState)

  // The box being typed in and its form's Save button, or null if the cursor
  // is somewhere a keyboard is not needed or there is nothing to save.
  function typingIn() {
    const field = document.activeElement;
    if (!field || !field.matches('input, textarea') || NOT_TYPED.includes(field.type)) return null;
    if (field.closest('.sheet')) return null; // a panel rises above the keyboard by itself (sheet.js)
    const save = field.form && field.form.querySelector('button[type="submit"]');
    return save ? { field, save } : null;
  }

  function place() {
    bar.style.top = `${edge - bar.offsetHeight}px`;
  }

  // Copies the form's red message into the bar. The form writes it when it
  // refuses an entry and clears it as soon as you type again.
  function copyProblem() {
    const lines = form ? [...form.querySelectorAll('.problem')] : [];
    problem.textContent = lines.map((line) => line.textContent.trim()).find(Boolean) || '';
    place(); // the bar is taller with a message in it
  }
  // Tells us whenever anything inside the form changes.
  const watcher = new MutationObserver(copyProblem);

  function hide() {
    if (bar.hidden) return;
    bar.hidden = true;
    watcher.disconnect();
    form = null;
    cleared = null;
    document.documentElement.classList.remove('keyboard-up');
  }

  // Runs whenever the keyboard, the cursor or the page may have moved.
  function update() {
    const state = keyboardState({
      pageHeight: window.innerHeight, viewHeight: view.height, viewTop: view.offsetTop, scale: view.scale,
    });
    const typing = state.up ? typingIn() : null;
    if (!typing) return hide();

    if (typing.field.form !== form) {
      form = typing.field.form;
      watcher.disconnect();
      watcher.observe(form, { childList: true, characterData: true, subtree: true });
    }
    button.textContent = typing.save.textContent;
    bar.hidden = false;
    edge = state.edge;
    // styles.css uses these to leave room to scroll: with the keyboard up,
    // the bottom of the screen needs to be able to come up above it.
    document.documentElement.classList.add('keyboard-up');
    document.documentElement.style.setProperty('--keyboard', `${Math.round(state.height)}px`);
    copyProblem();

    // The phone brings the box being typed in to just above the keyboard,
    // which is now just behind the bar. Move it clear, once per box, so the
    // page can still be dragged about by hand afterwards.
    const box = typing.field.closest('.field-row, .minor-field') || typing.field;
    if (box !== cleared) {
      cleared = box;
      const under = box.getBoundingClientRect().bottom + 10 - (edge - bar.offsetHeight);
      if (under > 0) scroller.scrollTop += under;
    }
  }

  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  document.addEventListener('focusin', update);
  // Moving from one box to the next leaves the first a moment before it
  // enters the second. Waiting that moment stops the bar blinking in between.
  document.addEventListener('focusout', () => setTimeout(update, 100));

  // Without this, touching the bar would take the cursor out of the box,
  // and the keyboard would drop away under the finger.
  bar.addEventListener('mousedown', (event) => event.preventDefault());
  button.addEventListener('click', () => {
    if (!form) return;
    const sent = form;
    sent.requestSubmit(sent.querySelector('button[type="submit"]'));
    // If the entry was saved, the screen is redrawn and that form is gone.
    // The keyboard is then put away, so the result can be seen. If the form
    // refused the entry it is still there, with the cursor in the box at
    // fault, and the keyboard stays. Saving takes a moment, so look every
    // tenth of a second (for a second and a half at most), and once the form
    // has gone, give the new screen one more look's worth of time to settle.
    let looks = 0;
    let gone = false;
    const timer = setInterval(() => {
      looks += 1;
      if (gone) {
        if (typingIn()) document.activeElement.blur(); // taking the cursor out drops the keyboard
        clearInterval(timer);
        update();
      } else if (!sent.isConnected) {
        gone = true;
      } else if (looks >= 15) {
        clearInterval(timer);
      }
    }, 100);
  });
}
