// app.js: starts the app and switches between screens.
//
// How screen switching works: each tab is a link to "#fillup", "#due" and so
// on. When the part of the address after # changes, the browser fires a
// "hashchange" event, and we draw the matching screen. Because it is a real
// address change, the phone's back button works for free.
//
// How a screen arrives depends on where it sits (see nav.js): a tab fades up
// from below, a screen opened from inside another grows out of the card that
// was tapped, and going back shrinks it into that card again (grow.js).

import { ensureVehicle, getSetting, setSetting, onBlocked, onChange } from './db.js';
import { syncNow } from './cloud.js';
import { loadSoundSetting } from './sound.js';
import { tick } from './haptics.js';
import { startRipples } from './ripple.js';
import { startTitle, setTitleKind, placeTitle } from './title.js';
import { cardOf, cardLeadingTo, lookOf, setCuts } from './grow.js';
import { depthOf, arrivalStyle, arrive, cameFrom, cameThrough, leadsBack, arrowStepsBack } from './nav.js';
import { startBadges } from './badges.js';
import { countUp } from './ui.js';
import { startKeyboardRoom } from './keyboard.js';
import { onUndone } from './undo.js';
import { onRefresh } from './refresh.js';
import { startAddButton, showAddButton } from './addmenu.js';
import { SEEN_KEY, BEFORE_NEWS } from './news.js';
import { VERSION } from './version.js';
import { seedSchedule, correctSchedule, renameStarters } from './maintenance.js';
import * as fillup from './screens/fillup.js';
import * as due from './screens/due.js';
import * as summary from './screens/summary.js';
import * as settings from './screens/settings.js';
import * as setup from './screens/setup.js';
import * as schedule from './screens/schedule.js';
import * as service from './screens/service.js';
import * as problem from './screens/problem.js';
import * as reading from './screens/reading.js';
import * as car from './screens/car.js';
import * as inbox from './screens/inbox.js';
import * as news from './screens/news.js';
import * as chart from './screens/chart.js';

// Every screen file exports a `title` and a `render(element, ctx)` function.
// The first four have a tab. The rest are reached from inside another screen
// and export `tab` to say which tab they belong to: the one highlighted if the
// app was opened straight onto them (otherwise it is the tab you came from). One that wants
// the floating + button exports `addButton`, and one whose title starts large
// and shrinks as you scroll exports `bigTitle` (title.js).
const SCREENS = { fillup, due, summary, settings, setup, schedule, service, problem, reading, car, inbox, news, chart };
const HOME = 'fillup';

const screenEl = document.getElementById('screen');
const titleEl = document.getElementById('screen-title');
const scroller = document.getElementById('scroller');
const backEl = document.getElementById('back');

// Splits an address like "#fillup/abc123" into the screen name ("fillup")
// and whatever follows ("abc123", here the id of the entry to edit).
// "address" is the two put back together, the way nav.js keeps them.
function currentRoute() {
  const [name, ...rest] = location.hash.slice(1).split('/');
  if (!SCREENS[name]) return { name: HOME, param: '', address: HOME };
  const param = rest.join('/');
  return { name, param, address: param ? `${name}/${param}` : name };
}

// How far in the screen at an address is (see depthOf in nav.js).
function depthAt(address) {
  const [name, ...rest] = address.split('/');
  const screen = SCREENS[name] ?? SCREENS[HOME];
  return depthOf({ ownTab: !screen.tab, param: rest.join('/') });
}

const isTab = (address) => depthAt(address) === 0;

// Highlights one tab (and tells screen readers which one it is).
function lightTab(name) {
  for (const link of document.querySelectorAll('.tab-bar a')) {
    if (link.dataset.tab === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function setTitle(text) {
  titleEl.textContent = text;
  document.title = `${text} · Volvo Logbook`;
}

let latestShow = 0;
// The screen on show right now: its address and how far in it is (nav.js).
let shown = null;
// How far down each screen had been scrolled when it was left, by address,
// so that coming back to a long list returns you to the row you tapped.
const scrolledTo = new Map();
// True for the first-run setup screen, which has nowhere to go back to.
let firstRun = false;
// Set by a tap on the tab bar, and used up by the screen that tap opens.
let tabTapped = false;
// The last link or button tapped, and when: the next screen grows out of it.
let lastTap = null;
// When a touch last began at the very edge of the screen (see watchTaps).
let edgeTouchAt = 0;
// True while a screen that was moved to is still being drawn or moving in.
let navigating = false;
// A redraw asked for while that was going on, to be done once it is over.
let redrawWanted = false;
// The day the screen on show was drawn. Due dates are worked out for that day.
let drawnOn = null;

// `keepScroll` is for redrawing the screen you are already on (new entries
// arrived from the other device): the page stays where you had scrolled to.
// A tap on a tab or link starts the new screen at the top.
async function showScreen({ keepScroll = false } = {}) {
  // A redraw that arrives while another screen is on its way in would take
  // its place half-made (no movement, the wrong scroll position, no + button).
  // It waits until that screen has settled instead.
  if (keepScroll && (navigating || afterSwap)) {
    redrawWanted = true;
    return;
  }
  const { name, param, address } = currentRoute();
  const screen = SCREENS[name];
  const thisShow = ++latestShow;
  if (!keepScroll) navigating = true;

  // Which way is this move going, and so how should the screen arrive?
  // (nav.js has the rules.) Drawing the same screen again goes nowhere.
  const went = keepScroll ? 'nowhere' : arrive(address);
  const depth = depthOf({ ownTab: !screen.tab, param });
  let style = arrivalStyle({ from: shown && shown.depth, to: depth, went, byTab: tabTapped });
  tabTapped = false;
  // An iPhone slides the screens itself when you swipe in from the edge to
  // go back. Moving them a second time would look like a stutter.
  if (style !== 'rise' && Date.now() - edgeTouchAt < 800) style = 'still';

  // The tab you came through stays lit. With none (the app was opened straight
  // onto this screen) it is the screen's own, until the screen has said below
  // where its back arrow leads.
  const through = cameThrough(isTab);
  lightTab(through ?? screen.tab ?? name);

  // Each screen draws into its own fresh box. Reading the database takes a
  // moment, so if another tab was tapped meanwhile, this box is thrown away
  // instead of landing on top of the newer screen.
  const box = document.createElement('div');
  // "arriving" is on the box for its first moment only. styles.css hangs the
  // small arrival movements on it (bars filling up), so they play when a
  // screen is opened and not again when it merely redraws itself.
  if (!keepScroll) box.className = 'arriving';
  // The title, and where the back arrow leads if there is nothing behind this
  // screen, start with the screen's own answers. The screen can change either
  // while it draws ("Edit fill-up"). Both are held until the box is put on
  // the page, so the title changes in step with the screen under it.
  let title = screen.title;
  let backTo = `#${screen.tab || HOME}`;
  let landed = false;
  let failed = null;
  try {
    await screen.render(box, {
      param,
      setTitle: (text) => { title = text; if (landed && thisShow === latestShow) setTitle(text); },
      setBack: (hash) => { backTo = hash; if (landed && thisShow === latestShow) backEl.href = hash; },
    });
  } catch (err) {
    console.error(err);
    failed = err;
  }
  if (thisShow !== latestShow) return;
  landed = true;
  navigating = false;
  endSwap({ settle: false }); // in case the last move is still going

  // Remember how far down the screen being left was, then work out where the
  // new one starts: where you left it if this is a step back, else the top.
  if (shown && !keepScroll) scrolledTo.set(shown.address, scroller.scrollTop);
  const top = keepScroll ? scroller.scrollTop : went === 'back' ? scrolledTo.get(address) ?? 0 : 0;
  // Measure the old screen, and the card tapped on it, before anything moves.
  const old = screenEl.lastElementChild;
  const before = {
    rect: old && old.getBoundingClientRect(),
    card: style === 'forward' && lastTap && Date.now() - lastTap.at < 3000 && lastTap.node.isConnected
      ? lookOf(cardOf(lastTap.node)) : null,
    address: shown && shown.address,
  };

  setTitle(title);
  // A screen that is a step in gets a back arrow and a smaller title beside
  // it. (All but the first-run setup screen, which has nothing behind it.)
  const hasBack = depth > 0 && !(firstRun && cameFrom() == null);
  // A list's title starts large. An entry's own form keeps the slim one.
  setTitleKind({ big: Boolean(screen.bigTitle) && !param, deep: hasBack });
  backEl.hidden = !hasBack;
  backEl.href = backTo;
  if (!through && isTab(backTo.slice(1))) lightTab(backTo.slice(1));

  // Before the screen goes on, because it decides how much room is below it.
  if (!keepScroll) showAddButton(Boolean(screen.addButton) && !param);

  if (failed) {
    showError(`Something went wrong showing this screen: ${failed.message}`);
  } else if (style === 'forward' || style === 'back') {
    swapScreens(box, style, top, before);
    // The new title fades in with its screen. (Taking the class off and
    // putting it back is what makes the movement play again.)
    const row = titleEl.parentElement;
    row.classList.remove('new-title');
    void row.offsetWidth;
    row.classList.add('new-title');
  } else {
    // A screen opened from a tab builds itself from the top, block by block
    // (see "screen-in" in styles.css). One only being redrawn does not.
    if (style === 'rise') box.classList.add('screen-in');
    screenEl.replaceChildren(box);
    scroller.scrollTop = top;
  }
  placeTitle(); // large at the top, slim if this screen starts part-way down
  // The headline numbers on a screen that has just been opened count up.
  if (!keepScroll && !failed) box.querySelectorAll('.count-up').forEach((node) => countUp(node));
  // The arrival is over well within a second. Taking the classes off then
  // means anything the screen draws later (the form after a save) just appears.
  setTimeout(() => box.classList.remove('screen-in', 'arriving'), 900);
  shown = { address, depth };
  drawnOn = new Date().toDateString();
  if (!afterSwap) settled(); // a screen that moves in settles when the move ends
}

// Once a screen has arrived, does the redraw that was asked for meanwhile.
function settled() {
  if (!redrawWanted) return;
  redrawWanted = false;
  redrawIfSafe();
}

// ----- one screen growing out of another, or shrinking back into it -----

let swapTimer = null;
let afterSwap = null;

// Finishes the movement at once: the old screen is thrown away and everything
// goes back to normal. Called when a movement runs out, and before starting
// anything new in case one is still going (`settle: false`: the new screen
// settles when it has arrived, not now).
function endSwap({ settle = true } = {}) {
  clearTimeout(swapTimer);
  const finish = afterSwap;
  afterSwap = null;
  if (finish) {
    finish();
    if (settle) settled();
  }
}

// Puts `box` on the page while the screen already there leaves.
// `way` is 'forward' or 'back', and `before` is how things stood just before
// the move (see showScreen). styles.css has the movements themselves, under
// the class names used here:
//   grow     the new screen grows out of the card that was tapped
//   shrink   the old screen shrinks into the card it came from
//   fade     no card to be seen, so one simply fades into the other
function swapScreens(box, way, top, before) {
  const old = screenEl.lastElementChild;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!old || calm) {
    screenEl.replaceChildren(box);
    scroller.scrollTop = top;
    return;
  }

  // For under half a second both screens are on the page. The old one is
  // lifted out of the page's flow and pinned exactly where it is now, so the
  // new one can take its place in the flow. Both are made at least as tall
  // as the window, so that neither leaves a gap however short it is.
  const pane = scroller.getBoundingClientRect();
  const padding = parseFloat(getComputedStyle(scroller).paddingTop);
  const view = { top: pane.top + padding, bottom: pane.bottom };
  const height = `${view.bottom - view.top}px`;
  screenEl.style.minHeight = height;
  screenEl.classList.add('moving');
  old.inert = true; // it can still be seen, but not tapped or typed into
  old.classList.remove('screen-in');
  old.classList.add('leaving');
  screenEl.append(box);
  scroller.scrollTop = top;
  const frame = screenEl.getBoundingClientRect();
  old.style.top = `${before.rect.top - frame.top}px`;
  old.style.left = `${before.rect.left - frame.left}px`;
  old.style.width = `${before.rect.width}px`;

  let move = 'fade';
  if (way === 'forward') {
    box.style.minHeight = height;
    if (setCuts(box, before.card, view)) move = 'grow';
  } else {
    old.style.minHeight = height;
    const card = cardLeadingTo(box, before.address);
    if (card && setCuts(old, lookOf(card), view)) move = 'shrink';
  }
  box.classList.add(`entering-${move}`);
  old.classList.add(`leaving-${move}`);

  afterSwap = () => {
    old.remove();
    box.classList.remove(`entering-${move}`);
    box.removeAttribute('style');
    screenEl.classList.remove('moving');
    screenEl.style.minHeight = '';
  };
  swapTimer = setTimeout(endSwap, 460); // a little longer than the movement in styles.css
}

function showError(message) {
  const box = document.createElement('div');
  box.className = 'card error';
  box.textContent = message;
  endSwap();
  screenEl.replaceChildren(box);
}

async function start() {
  // This message goes away by itself: once the other tab is closed, the app
  // carries on below and draws its first screen over it.
  onBlocked(() => showError(
    'The app has been updated, but an older copy of it is still open in another tab or window. ' +
    'Close that one and this one will carry on.'));
  try {
    await ensureVehicle();
    await seedSchedule();
    await correctSchedule();
    await renameStarters();
    await loadSoundSetting();
    await startNews();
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
    firstRun = true;
  }
  // Opened from the home screen, the address has no # at all. Give it the
  // Fill-up screen's, so that a tap on the Fill-up tab is seen as going
  // nowhere, rather than as a move that would draw the form afresh and lose
  // what was typed into it.
  if (!location.hash) history.replaceState(null, '', `#${HOME}`);
  window.addEventListener('hashchange', () => showScreen());
  startTitle();
  watchTaps();
  startRipples();
  feelTaps();
  startAddButton();
  await showScreen();
  startBadges();
  onUndone(() => redrawIfSafe({ afterUndo: true }));
  onRefresh(() => showScreen({ keepScroll: true }));
  startKeyboardRoom();
  goOffline();
  startCloudSync();
  // An installed app can stay open for days. Coming back to it on another day,
  // what is due may have changed since the screen was drawn.
  let leftAt = Date.now();
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') { leftAt = Date.now(); return; }
    const longAway = Date.now() - leftAt > 60 * 1000;
    // Waited for, or the new card would take the place of the one waking up.
    if (drawnOn !== new Date().toDateString()) await redrawIfSafe({ newDay: true });
    if (longAway) fillup.wakeDial(); // as if the app had been opened afresh
  });
}

// The first time this device meets the "What's new" card it has no note of
// which version it last told you about. On a logbook already in use, that was
// the last one before the card existed. On a new one nothing is news.
async function startNews() {
  if (await getSetting(SEEN_KEY) != null) return;
  await setSetting(SEEN_KEY, await getSetting('setupDone', false) ? BEFORE_NEWS : VERSION);
}

// What showScreen needs to know about the tap that led to it.
function watchTaps() {
  // "true" at the end: hear of the tap before the link or button itself does.
  document.addEventListener('click', (event) => {
    const node = event.target instanceof Element && event.target.closest('a, button');
    if (node) lastTap = { node, at: Date.now() };
  }, true);
  document.addEventListener('click', (event) => {
    // Leave alone anything that is not a plain tap on one of the app's own links.
    const link = event.target instanceof Element && event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const href = link.getAttribute('href');
    // (A tab tapped while already on it goes nowhere, so it is not noted:
    // the note would be left over for the next move.)
    if (link.closest('.tab-bar') && href !== location.hash) tabTapped = true;

    // A link to the screen you just came from (Cancel, "Back to history",
    // the back arrow) steps back to it rather than opening a second copy on
    // top. The back arrow also steps back to any screen further out than this
    // one (nav.js has the rule); its own address is for when there is none,
    // as when the app was opened or reloaded straight onto this screen.
    const behind = cameFrom();
    const back = link === backEl
      ? arrowStepsBack({ behind, behindDepth: behind == null ? null : depthAt(behind), depth: shown ? shown.depth : 0, href })
      : leadsBack(href);
    if (back) {
      event.preventDefault();
      history.back();
    }
  });

  // Note when a touch starts at the very edge of the screen, and again when
  // it ends: that is how an iPhone's "swipe to go back" begins. showScreen
  // uses it to leave the moving to the phone.
  // A finger that lifts where it went down was a tap (on the back arrow,
  // say), not a swipe, so the app's own movement goes ahead as usual.
  let fromEdge = null; // where a touch at the edge began
  document.addEventListener('touchstart', (event) => {
    const { clientX: x, clientY: y } = event.touches[0];
    fromEdge = x < 28 || x > window.innerWidth - 28 ? { x, y } : null;
    if (fromEdge) edgeTouchAt = Date.now();
  }, { passive: true });
  document.addEventListener('touchend', (event) => {
    if (!fromEdge) return;
    const { clientX: x, clientY: y } = event.changedTouches[0];
    const moved = Math.hypot(x - fromEdge.x, y - fromEdge.y) > 10;
    edgeTouchAt = moved ? Date.now() : 0;
  }, { passive: true });
  // The phone taking the touch over for its own swipe ends it this way instead.
  document.addEventListener('touchcancel', () => { if (fromEdge) edgeTouchAt = Date.now(); }, { passive: true });
}

// Small things that make a press feel like a press. The app works the same
// without any of them.
function feelTaps() {
  // An iPhone only shows a "pressed" look (the :active rules in styles.css,
  // such as a switch's knob swelling) on a page that listens for touches. So
  // listen, and do nothing. The ripples are separate: see ripple.js.
  document.addEventListener('touchstart', () => {}, { passive: true });

  document.addEventListener('click', (event) => {
    // A click the app made itself (opening the camera, say) is not a press.
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    // A tick you can feel, for buttons, tabs, switches and fold-open bars.
    const pressed = event.target.closest(
      'button, .button-link, .add-choice, .tab-bar a, .back, a.hero, .hero-edit, a.headline-row, a.panel, input[type="checkbox"], summary');
    if (pressed) tick();
    // Mark a folded section that was opened by hand, so styles.css can ease
    // it open. One that is simply drawn already open has no mark and stays still.
    const summary = event.target.closest('summary');
    if (summary) summary.parentElement.classList.add('opened-by-tap');
  });
}

// Draws the current screen again because the records behind it have changed:
// the other device's entries arrived, or something was undone, or because it is
// another day (when a cursor left in a box is no sign of typing). Only screens
// that list things are redrawn, and a form nobody has touched. A form with
// something typed into it is left alone, so that nothing is lost.
async function redrawIfSafe({ afterUndo = false, newDay = false } = {}) {
  const { name, param } = currentRoute();
  if (param && name !== 'chart') return; // a form being filled in is left alone
  const untouched = [...screenEl.querySelectorAll('input')].every((input) =>
    input.type === 'checkbox' ? input.checked === input.defaultChecked : input.value === input.defaultValue);
  const blankForm = untouched && !screenEl.querySelector('.hero.saved') &&
    (name === 'fillup' || (afterUndo && name === 'settings'));
  // News from the other device can wait while you are typing (a search, or
  // a fill-up you have just put the cursor in): drawing the screen again
  // would take the box away from under you, and the keyboard with it.
  const typing = !afterUndo && !newDay && screenEl.contains(document.activeElement) &&
    document.activeElement.matches('input:not([type="checkbox"]), textarea, select');
  if (typing) return;
  const list = ['due', 'summary', 'chart', 'inbox', 'schedule', 'car'].includes(name);
  if (list || blankForm) await showScreen({ keepScroll: true });
}

// Automatic sync (see cloud.js). It does nothing unless it has been turned
// on in Settings, and it never gets in the way: everything is saved on this
// device first, and the upload follows a moment later.
function startCloudSync() {
  async function sync() {
    const result = await syncNow();
    if (result.received) redrawIfSafe();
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
