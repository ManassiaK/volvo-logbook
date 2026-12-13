// app.js: starts the app and switches between the four screens.
//
// How screen switching works: each tab is a link to "#fillup", "#due" and so
// on. When the part of the address after # changes, the browser fires a
// "hashchange" event, and we draw the matching screen. Because it is a real
// address change, the phone's back button works for free.

import { ensureVehicle, getSetting, onChange } from './db.js';
import { syncNow } from './cloud.js';
import { loadSoundSetting } from './sound.js';
import { seedSchedule, correctSchedule } from './maintenance.js';
import * as fillup from './screens/fillup.js';
import * as due from './screens/due.js';
import * as summary from './screens/summary.js';
import * as settings from './screens/settings.js';
import * as setup from './screens/setup.js';
import * as schedule from './screens/schedule.js';
import * as service from './screens/service.js';
import * as inbox from './screens/inbox.js';

// Every screen file exports a `title` and a `render(element, ctx)` function.
// The first four have a tab. The rest are reached from inside another screen
// and export `tab` to say which tab should stay highlighted.
const SCREENS = { fillup, due, summary, settings, setup, schedule, service, inbox };
const HOME = 'fillup';

const screenEl = document.getElementById('screen');
const titleEl = document.getElementById('screen-title');

// Splits an address like "#fillup/abc123" into the screen name ("fillup")
// and whatever follows ("abc123", here the id of the entry to edit).
function currentRoute() {
  const [name, ...rest] = location.hash.slice(1).split('/');
  return SCREENS[name] ? { name, param: rest.join('/') } : { name: HOME, param: '' };
}

function setTitle(text) {
  titleEl.textContent = text;
  document.title = `${text} · Volvo Logbook`;
}

let latestShow = 0;

// `keepScroll` is for redrawing the screen you are already on (new entries
// arrived from the other device): the page stays where you had scrolled to.
// A tap on a tab or link starts the new screen at the top.
async function showScreen({ keepScroll = false } = {}) {
  const { name, param } = currentRoute();
  const screen = SCREENS[name];
  const thisShow = ++latestShow;
  setTitle(screen.title);

  // Highlight the active tab (and tell screen readers which one it is).
  for (const link of document.querySelectorAll('.tab-bar a')) {
    if (link.dataset.tab === (screen.tab || name)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  // Each screen draws into its own fresh box. Reading the database takes a
  // moment, so if another tab was tapped meanwhile, this box is thrown away
  // instead of landing on top of the newer screen.
  const box = document.createElement('div');
  // A screen opened by a tap fades up into place (see "screen-in" in
  // styles.css). One that is only being redrawn where it stands does not.
  if (!keepScroll) box.className = 'screen-in';
  let failed = null;
  try {
    await screen.render(box, {
      param,
      setTitle: (text) => { if (thisShow === latestShow) setTitle(text); },
    });
  } catch (err) {
    console.error(err);
    failed = err;
  }
  if (thisShow !== latestShow) return;

  if (failed) showError(`Something went wrong showing this screen: ${failed.message}`);
  else screenEl.replaceChildren(box);
  if (!keepScroll) document.getElementById('scroller').scrollTop = 0;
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
    await seedSchedule();
    await correctSchedule();
    await loadSoundSetting();
  } catch (err) {
    console.error(err);
    showError(
      'This browser would not open the app\'s storage, so nothing can be saved. ' +
      'Private browsing windows often block it.'
    );
    return;
  }
  // First time here? Open the short setup screen instead of the fill-up form.
  if (!location.hash && !(await getSetting('setupDone', false))) {
    history.replaceState(null, '', '#setup');
  }
  window.addEventListener('hashchange', () => showScreen());
  watchScroll();
  await showScreen();
  goOffline();
  startCloudSync();
}

// Once a screen has been scrolled, the title gets a hairline under it, so it
// is clear the screen is sliding underneath. styles.css draws the line for
// the "scrolled" class; all this does is switch that class on and off.
function watchScroll() {
  const scroller = document.getElementById('scroller');
  const header = document.querySelector('.app-header');
  scroller.addEventListener('scroll', () => {
    header.classList.toggle('scrolled', scroller.scrollTop > 2);
  }, { passive: true });
}

// Automatic sync (see cloud.js). It does nothing unless it has been turned
// on in Settings, and it never gets in the way: everything is saved on this
// device first, and the upload follows a moment later.
function startCloudSync() {
  async function sync() {
    const result = await syncNow();
    // If the other device's entries just arrived, redraw the screens that
    // list things. Forms are left alone so nothing being typed is lost.
    if (!result.received) return;
    const { name, param } = currentRoute();
    const untouched = [...screenEl.querySelectorAll('input')].every((input) =>
      input.type === 'checkbox' ? input.checked === input.defaultChecked : input.value === input.defaultValue);
    const blankFillup = name === 'fillup' && !param && untouched && !screenEl.querySelector('.hero.saved');
    if (['due', 'summary', 'inbox'].includes(name) || blankFillup) showScreen({ keepScroll: true });
  }
  let timer = null;
  onChange(() => {
    clearTimeout(timer);
    timer = setTimeout(sync, 2000); // wait for a pause, so several saves go up together
  });
  // Coming back to the app (switching to it, unlocking the phone) checks for news.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sync();
  });
  sync();
}

// Two things that make the app dependable on a phone. Neither is needed for
// the app to work, so a browser that refuses is simply ignored.
function goOffline() {
  // 1. The service worker (sw.js) saves the app's files so it opens with no signal.
  if ('serviceWorker' in navigator) {
    // If a service worker was already in charge when the page loaded and a
    // different one takes over, a new version of the app has just been saved.
    // The page is still running the old code, so offer to reload. (Not done
    // automatically: you might be half way through typing an entry.)
    const hadOne = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne) offerReload(); });
    navigator.serviceWorker.register('sw.js')
      .then((registration) => {
        // An installed app can stay open for days, so also look when coming back to it.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') registration.update().catch(() => {});
        });
      })
      .catch((err) => console.warn('Offline mode unavailable:', err));
  }
  // 2. Ask the browser not to clear the logbook data when the device runs low on space.
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
}

function offerReload() {
  if (document.querySelector('.update-bar')) return;
  const bar = document.createElement('button');
  bar.type = 'button';
  bar.className = 'update-bar';
  bar.textContent = 'New version ready. Tap to reload.';
  bar.addEventListener('click', () => location.reload());
  screenEl.before(bar);
}

start();
