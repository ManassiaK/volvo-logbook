// addmenu.js: the round + button in the corner of Due and Summary. A tap
// opens it into the three things there are to add: a repair, a problem or a
// fill-up.
//
// A screen asks for it by exporting `addButton = true`; app.js then calls
// showAddButton() each time a screen arrives. It is not part of the screen
// itself, so it stays put while the page scrolls or redraws underneath it.

import { el } from './ui.js';
import { picture, tile } from './icons.js';

// From the top down. The one used most is last, nearest the thumb.
const CHOICES = [
  { href: '#problem/new', words: 'Problem', icon: 'warning', colour: 'red' },
  { href: '#service/new', words: 'Repair', icon: 'spanner', colour: 'orange' },
  { href: '#fillup', words: 'Fill-up', icon: 'pump', colour: 'blue' },
];

const button = el('button', {
  type: 'button', class: 'add-button', 'aria-label': 'Add', 'aria-expanded': 'false', 'aria-controls': 'add-menu',
  onclick: () => setOpen(!isOpen()),
}, picture('plus'));
// The choices are ordinary links, so app.js moves between screens as usual.
const menu = el('div', { class: 'add-menu', id: 'add-menu' }, CHOICES.map(({ href, words, icon, colour }) =>
  el('a', { href, class: 'add-choice', onclick: () => setOpen(false) }, words, tile(icon, colour))));
// While it is open the page behind is dimmed, and a tap on it closes the menu.
const dim = el('div', { class: 'add-dim', onclick: () => setOpen(false) });
const corner = el('div', { class: 'add' }, menu, button);

const isOpen = () => corner.classList.contains('open');

// styles.css does the moving, going by the "open" class. A closed menu is
// hidden there too, so neither a tap nor the Tab key can land on it.
function setOpen(open) {
  corner.classList.toggle('open', open);
  dim.classList.toggle('open', open);
  button.setAttribute('aria-expanded', String(open));
  button.setAttribute('aria-label', open ? 'Close' : 'Add');
}

/** Called once by app.js. */
export function startAddButton() {
  document.body.append(dim, corner);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return;
    setOpen(false);
    button.focus();
  });
}

/** Shows or hides the button. Moving to another screen also closes the menu. */
export function showAddButton(wanted) {
  setOpen(false);
  // styles.css uses this to bring the button in, and to leave room under the
  // screen so that the last thing on it can be scrolled clear of the button.
  document.documentElement.classList.toggle('has-add', wanted);
}
