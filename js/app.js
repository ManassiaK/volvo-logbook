// app.js: starts the app and switches between the four screens.
//
// How screen switching works: each tab is a link to "#fillup", "#due" and so
// on. When the part of the address after # changes, the browser fires a
// "hashchange" event, and we draw the matching screen. Because it is a real
// address change, the phone's back button works for free.

import { ensureVehicle } from './db.js';
import * as fillup from './screens/fillup.js';
import * as due from './screens/due.js';
import * as summary from './screens/summary.js';
import * as settings from './screens/settings.js';

// Every screen file exports a `title` and a `render(element)` function.
const SCREENS = { fillup, due, summary, settings };
const HOME = 'fillup';

const screenEl = document.getElementById('screen');
const titleEl = document.getElementById('screen-title');

function currentScreenName() {
  const name = location.hash.slice(1);
  return SCREENS[name] ? name : HOME;
}

async function showScreen() {
  const name = currentScreenName();
  const screen = SCREENS[name];

  titleEl.textContent = screen.title;
  document.title = `${screen.title} · Volvo Logbook`;

  // Highlight the active tab (and tell screen readers which one it is).
  for (const link of document.querySelectorAll('.tab-bar a')) {
    if (link.dataset.tab === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  screenEl.replaceChildren();
  try {
    await screen.render(screenEl);
  } catch (err) {
    console.error(err);
    showError(`Something went wrong showing this screen: ${err.message}`);
  }
  window.scrollTo(0, 0);
}

function showError(message) {
  const box = document.createElement('div');
  box.className = 'card error';
  box.textContent = message;
  screenEl.replaceChildren(box);
}

async function start() {
  try {
    await ensureVehicle();
  } catch (err) {
    console.error(err);
    showError(
      'This browser would not open the app\'s storage, so nothing can be saved. ' +
      'Private browsing windows often block it.'
    );
    return;
  }
  window.addEventListener('hashchange', showScreen);
  await showScreen();
}

start();
