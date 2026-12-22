// ui.js: small helpers for building page elements from JavaScript, shared by
// all the screens.
//
//   el('p', { class: 'muted' }, 'Hello')
//
// makes <p class="muted">Hello</p>. Text passed this way is always treated as
// plain text, never as HTML, so nothing typed into a notes field can break
// the page. svg(...) does the same for the pieces of a drawing.

import { play } from './sound.js';
import { firstNumber, partWay } from './format.js';

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (value === true) node.setAttribute(name, '');
    else node.setAttribute(name, value);
  }
  node.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return node;
}

// The same as el(), for drawings: charts, the dial and the icons are made of
// SVG elements ("path", "circle"...), which the browser keeps in a separate
// family from ordinary page elements and which have to be made this way.
export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value != null && value !== false) node.setAttribute(name, value);
  }
  node.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return node;
}

// A text box that brings up the phone's number keypad. (type="text" with an
// inputmode behaves better than type="number", which fights commas and has
// tiny up/down arrows.) inputmode is 'numeric' for whole numbers or 'decimal'.
export function numberInput(id, inputmode, value = '', { big = false } = {}) {
  return el('input', {
    type: 'text', id, inputmode, value: value ?? '',
    autocomplete: 'off', enterkeyhint: 'next', class: big ? 'big-input' : null,
  });
}

export function textInput(id, value = '') {
  return el('input', { type: 'text', id, value: value ?? '', autocomplete: 'off' });
}

export function dateInput(id, value = '') {
  return el('input', { type: 'date', id, value: value ?? '' });
}

/** A drop-down. `options` is a list of [value, label] pairs. */
export function selectInput(id, options, current) {
  return el('select', { id },
    options.map(([value, label]) => el('option', { value, selected: value === current }, label)));
}

/** A label above an input, with an optional unit ("mi", "$") beside it. */
export function field(labelText, input, unit) {
  return el('div', { class: 'field' },
    el('label', { for: input.id }, labelText),
    el('div', { class: 'field-row' }, input, unit && el('span', { class: 'unit muted' }, unit)));
}

/** A labelled checkbox on one line. */
export function checkRow(checkbox, labelText) {
  return el('label', { class: 'check' }, checkbox, labelText);
}

/**
 * A row of choices where exactly one is on, like "3 months, 6 months, All".
 *   name     what is being chosen, for screen readers
 *   options  [{ key, label }]
 *   current  the key of the one that is on
 *   onPick   called with the option that was tapped
 *
 * How the one that is on is told apart is up to styles.css (.segments), which
 * goes by aria-pressed.
 */
export function segmented(name, options, current, onPick) {
  const bar = el('div', { class: 'segments', role: 'group', 'aria-label': name });
  const buttons = options.map((option) => el('button', {
    type: 'button', onclick: () => { light(option.key); onPick(option); },
  }, option.label));
  function light(key) {
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(options[i].key === key)));
  }
  light(current);
  bar.append(...buttons);
  return bar;
}

// Wraps a form's submit handler so a double tap cannot save the same thing
// twice: further submits are ignored until the first one has finished.
//
// After a save the form is still on the page for a moment (the next screen
// is being drawn, or the panel is sliding away), and a second tap would save
// it all again. So after a save it stays deaf for a second more. After a
// refusal (a message in its "problem" line) it listens again at once.
export function once(handler) {
  let busy = false;
  return async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const form = event.target;
    let saved = false;
    try {
      await handler(event);
      // If the form refused the entry, it has written why in its red
      // "problem" line. That is the moment for the error sound.
      const said = [...form.querySelectorAll('.problem')].filter((p) => p.textContent.trim());
      if (said.length > 0 && form.isConnected) {
        play('error');
        // ...and for the message, and the box the cursor was sent to, to shake.
        said.forEach(shake);
        const box = document.activeElement && document.activeElement.closest('.field-row, .minor-field');
        if (box && form.contains(box)) shake(box);
      } else {
        saved = true;
      }
    } catch (err) {
      // The database refused (a full or broken storage).
      sayFailed(lowestLine(form), err, 'That could not be saved.');
    } finally {
      if (saved) setTimeout(() => { busy = false; }, 1000);
      else busy = false;
    }
  };
}

// A form's red line nearest its buttons, for trouble that is not about any one
// box. One in a part of the form that is folded away would not be seen.
const lowestLine = (form) =>
  form && [...form.querySelectorAll('.problem')].filter((line) => !line.closest('[hidden]')).at(-1);

/**
 * Says in a red "problem" line that something failed, rather than look as if
 * nothing happened. `line` may be missing; then there is only the sound.
 */
export function sayFailed(line, err, message) {
  console.error(err);
  play('error');
  if (!line || !line.isConnected) return;
  line.textContent = `${message} ${err?.message ?? ''}`.trim();
  shake(line);
}

// Makes an element shake once (the movement itself is "shake" in styles.css).
// An animation only plays when its class is newly added, so to shake a second
// time the class is taken off, the browser is made to notice (reading
// offsetWidth does that), and the class is put back.
export function shake(node) {
  node.classList.remove('shake');
  void node.offsetWidth;
  node.classList.add('shake');
}

/**
 * A Delete button that acts on the first tap. Only for things that can be
 * taken back: `onDelete` should go through withUndo() in undo.js. While it is
 * running, further taps are ignored.
 */
export function deleteButton(onDelete) {
  let busy = false;
  return el('button', {
    type: 'button', class: 'danger',
    onclick: async (event) => {
      if (busy) return;
      busy = true;
      const line = lowestLine(event.target.closest('form'));
      try {
        await onDelete();
      } catch (err) {
        sayFailed(line, err, 'That could not be deleted.');
      } finally {
        busy = false;
      }
    },
  }, 'Delete');
}

// A button that needs two taps, for the few things Undo cannot take back
// (replacing everything with a backup, turning sync off).
// A third tap while the action is still running is ignored, so nothing is
// ever done twice.
export function confirmButton(label, onConfirm) {
  let armed = false;
  let busy = false;
  let timer = null;
  // "armed" also turns the button solid red (styles.css) while it waits.
  const disarm = () => { armed = false; button.textContent = label; button.classList.remove('armed'); };
  const button = el('button', {
    type: 'button', class: 'danger',
    onclick: async () => {
      if (busy) return;
      if (!armed) {
        armed = true;
        button.classList.add('armed');
        button.textContent = `Tap again to ${label.toLowerCase()}`;
        timer = setTimeout(disarm, 4000);
        return;
      }
      clearTimeout(timer);
      busy = true;
      try {
        await onConfirm();
      } finally {
        busy = false;
        disarm();
      }
    },
  }, label);
  return button;
}

/**
 * A headline number that counts up from zero when its screen opens, like a
 * pump's display. A screen wraps the text in this; app.js starts the count
 * (with countUp, below) when the screen arrives.
 */
export function figure(text) {
  return el('span', { class: 'count-up' }, text);
}

// Which elements are counting right now, and the real text of each.
const counting = new WeakMap();

/**
 * Rolls the number in `node` up from zero (or from `from`) to what it says, over
 * `ms` thousandths of a second: fast at first, slowing as it gets there.
 *
 * The figure it ends on is always the element's own text, put back exactly:
 *  - a dash, or any text with no number in it, is left alone;
 *  - if the browser stops drawing part-way (the app is put in the
 *    background), a timer still puts the real figure in place;
 *  - starting a second count on the same element takes over from the first
 *    and still ends on the real figure, not on wherever the first had got to.
 */
export function countUp(node, { ms = 800, from = 0 } = {}) {
  const before = counting.get(node);
  const final = before ? before.final : node.textContent;
  if (partWay(final, 0, from) === final) return; // nothing to count
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const run = { final };
  counting.set(node, run);
  const finish = () => {
    if (counting.get(node) !== run) return; // a newer count has taken over
    counting.delete(node);
    node.textContent = final;
  };
  const start = performance.now();
  const frame = (now) => {
    if (counting.get(node) !== run) return;
    const share = (now - start) / ms;
    if (share >= 1) return finish();
    node.textContent = partWay(final, 1 - (1 - share) ** 3, from); // the "slowing down" curve
    requestAnimationFrame(frame);
  };
  node.textContent = partWay(final, 0, from);
  requestAnimationFrame(frame);
  setTimeout(finish, ms + 200);
}

/** Changes a figure to another one, rolling from whatever number it shows now. */
export function rollTo(node, text) {
  if ((counting.get(node)?.final ?? node.textContent) === text) return; // it says so already
  const from = firstNumber(node.textContent);
  counting.delete(node); // stops a count that is still going
  node.textContent = text;
  countUp(node, { ms: 500, from });
}

/**
 * Draws a screen again after something on it changed.
 *
 * The new version is built off to one side and swapped in whole. Emptying
 * the screen and filling it again would blink, and the page would jump back
 * to the top (an empty screen has nothing to stay scrolled down in).
 *
 *   root    the box the screen was drawn in
 *   render  draws the screen into the box it is given
 *
 * Returns false, and changes nothing, if the screen was left meanwhile.
 */
export async function redraw(root, render) {
  const fresh = document.createElement('div');
  await render(fresh);
  // The owner may have moved to another screen while this was being drawn.
  // The old one is then leaving (or gone), and must not be put back.
  if (!root.isConnected || root.closest('.leaving')) return false;
  root.replaceWith(fresh);
  return true;
}
