// ui.js: small helpers for building page elements from JavaScript, shared by
// all the screens.
//
//   el('p', { class: 'muted' }, 'Hello')
//
// makes <p class="muted">Hello</p>. Text passed this way is always treated as
// plain text, never as HTML, so nothing typed into a notes field can break
// the page.

import { play } from './sound.js';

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

// Wraps a form's submit handler so a double tap cannot save the same thing
// twice: further submits are ignored until the first one has finished.
export function once(handler) {
  let busy = false;
  return async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    try {
      await handler(event);
      // If the form refused the entry, it has written why in its red
      // "problem" line. That is the moment for the error sound.
      const refused = [...event.target.querySelectorAll('.problem')].some((p) => p.textContent.trim());
      if (refused && event.target.isConnected) play('error');
    } finally {
      busy = false;
    }
  };
}

// A button that needs two taps, so a slip of the thumb is harmless.
// A third tap while the action is still running is ignored, so nothing is
// ever done twice.
export function confirmButton(label, onConfirm) {
  let armed = false;
  let busy = false;
  let timer = null;
  const disarm = () => { armed = false; button.textContent = label; };
  const button = el('button', {
    type: 'button', class: 'danger',
    onclick: async () => {
      if (busy) return;
      if (!armed) {
        armed = true;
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
 * Draws a screen again after something on it changed.
 *
 * The new version is built off to one side and swapped in whole. Emptying
 * the screen and filling it again would blink, and the page would jump back
 * to the top (an empty screen has nothing to stay scrolled down in).
 *
 *   root    the box the screen was drawn in
 *   render  draws the screen into the box it is given
 */
export async function redraw(root, render) {
  const fresh = document.createElement('div');
  await render(fresh);
  root.replaceWith(fresh);
}
