// A phone for tests to look at: the real app, in a real browser made to behave
// like an iPhone 16 Pro Max opened from the home screen. It has that phone's
// size and sharpness, its notch and home bar, touch, and a clock that always
// starts at ten in the morning on Monday June 15, 2026, so that a picture taken
// today and one taken next month show the same dates.
//
// The browser is the Chrome or Edge already on the computer (GitHub's test
// computers have Chrome too), run with no window. It is steered through the
// same door its own developer tools use, so nothing needs installing. An
// iPhone runs Safari, not Chrome, so what only Safari does is not seen here.
//
//   const phone = await openPhone();
//   await phone.go('due');
//   await phone.tap('Update');
//   await phone.faults();         what looks wrong (eyes.js)
//   await phone.picture();        what it looks like

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../../tools/serve.js';

export const IPHONE = { width: 440, height: 956, scale: 3, notch: 62, homeBar: 34 };
export const SMALL_PHONE = { width: 375, height: 667, scale: 2, notch: 20, homeBar: 0 }; // an iPhone SE
// The whole of eyes.js written out as an address, so the page has it even with no signal.
const EYES = `data:text/javascript;base64,${readFileSync(new URL('eyes.js', import.meta.url), 'base64')}`;
// What makes every day the same day. It runs on the page before anything else.
const CLOCK = `{
  const Real = Date, shift = Real.parse('2026-06-15T10:00:00-05:00') - Real.now();
  globalThis.Date = class extends Real {
    constructor(...given) { if (given.length) super(...given); else super(Real.now() + shift); }
    static now() { return Real.now() + shift; }
  };
}`;

// What Safari does when a box gets the cursor: it slides the whole page until
// the box is in the middle of what is left above the keyboard, unless it got
// the cursor from focus({ preventScroll: true }). Chrome does not, so this
// pretends. (Read from WebKit's own code: _zoomToRevealFocusedElement.) The
// page is only told that it has been moved; nothing is drawn differently.
// Panels are left out, as they go by where the keyboard is, wherever that is.
const SLIDING = `{
  const keys = globalThis.pretendKeyboard = { height: 0, slides: 0 };
  let calm = false; // did the box with the cursor get it without a slide?
  let asked = false;
  const tell = (what, value) => Object.defineProperty(visualViewport, what, { value, configurable: true });
  const move = (to) => { tell('offsetTop', to); visualViewport.dispatchEvent(new Event('scroll')); };
  const slide = () => {
    const box = document.activeElement;
    if (calm || !keys.height || !box.matches('input, textarea') || box.closest('.sheet')) return;
    const { top, bottom } = box.getBoundingClientRect();
    const to = Math.min(keys.height, Math.max(0, (top + bottom) / 2 - (innerHeight - keys.height) / 2));
    if (to < 1) return;
    keys.slides += 1;
    move(to);
  };
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (options) {
    asked = Boolean(options?.preventScroll);
    if (this === document.activeElement) calm = asked;
    focus.call(this, options);
    asked = false;
  };
  addEventListener('focusin', () => { calm = asked; slide(); }, true);
  // A tap the app leaves to the phone, on a box that has the cursor already.
  addEventListener('mousedown', (event) => { if (event.target === document.activeElement && !keys.height) calm = false; }, true);
  globalThis.scrollTo = () => { if (visualViewport.offsetTop) move(0); };
  keys.show = (height) => {
    keys.height = height;
    tell('height', innerHeight - height);
    tell('offsetTop', 0);
    visualViewport.dispatchEvent(new Event('resize'));
    slide();
  };
}`;

const PLACES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
];
const program = PLACES.find((place) => place && existsSync(place));
/** Why the tests that need a browser cannot run here, or false if they can. On GitHub it is never fine to skip them. */
export const noBrowser = !program && !process.env.CI && 'there is no Chrome or Edge on this computer';

// ---------- the browser ----------

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

let browser = null;
const servers = new Set();
// GitHub's computers are sometimes so slow that a browser is not up in time.
// So a start that takes too long is given up, and tried once more.
const startBrowser = () => tryToStart().catch(tryToStart);
async function tryToStart() {
  if (!program) throw new Error('No Chrome or Edge found. Set CHROME to where it is.');
  const folder = mkdtempSync(join(tmpdir(), 'logbook-phone-'));
  const running = spawn(program, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${folder}`, '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text',
    // Several phones are used at once, and a browser likes to put pages nobody is looking at to sleep.
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
    'about:blank',
  ], { stdio: 'ignore' });

  // If the tests are cut short, the browser must not be left running unseen.
  running.stop = () => running.kill();
  process.once('exit', running.stop);

  // It writes down which door it opened.
  let door = null;
  const giveUp = Date.now() + 20000;
  while (!door && Date.now() < giveUp) {
    await wait(50);
    try { door = readFileSync(join(folder, 'DevToolsActivePort'), 'utf8').split('\n'); } catch { /* not yet */ }
  }
  if (!door) {
    running.stop(); // left running, it would keep the tests from ever ending
    process.off('exit', running.stop);
    throw new Error('The browser did not start.');
  }
  const line = new WebSocket(`ws://127.0.0.1:${door[0]}${door[1]}`);
  await new Promise((open, failed) => { line.onopen = open; line.onerror = () => failed(new Error('The browser did not answer.')); });

  let last = 0;
  const waiting = new Map();   // question number -> who asked
  const listeners = new Map(); // tab -> what to do with its news
  line.onmessage = ({ data }) => {
    const { id, result, error, sessionId, method, params } = JSON.parse(data);
    if (!id) return listeners.get(sessionId)?.(method, params);
    if (!waiting.has(id)) return; // too late
    const { done, failed, what, patience } = waiting.get(id);
    clearTimeout(patience);
    waiting.delete(id);
    if (error) failed(new Error(`${what}: ${error.message}`));
    else done(result);
  };
  const ask = (what, params = {}, sessionId = undefined) => new Promise((done, failed) => {
    const id = ++last;
    const patience = setTimeout(() => { waiting.delete(id); failed(new Error(`The browser never answered: ${what} ${JSON.stringify(params).slice(0, 300)}`)); }, 25000);
    waiting.set(id, { done, failed, what, patience });
    line.send(JSON.stringify({ id, method: what, params, sessionId }));
  });
  return { ask, listeners, running, folder, line };
}

/** Closes the browser. Call it once, after the last test. */
export async function closePhones() {
  if (!browser) return;
  const started = await browser.catch(() => null);
  if (!started) return; // it never ran, and the tests have said so
  const { ask, running, folder, line } = started;
  const gone = new Promise((done) => { running.once('exit', done); });
  setTimeout(running.stop, 10000).unref(); // if it does not go when asked
  process.off('exit', running.stop);
  await ask('Browser.close').catch(() => {});
  await gone;
  line.close();
  for (const stop of servers) stop(); // those of phones a failed test left open
  rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  browser = null;
}

// ---------- a phone ----------

/** Runs on the page: fills the app with one of the logbooks in logbook.js. */
async function fillIn(which) {
  // A picture of nothing much, for the entries that have a photo.
  const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 300 });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#7f9c8a';
  pen.fillRect(0, 0, 400, 300);
  pen.fillStyle = '#e9e2cf';
  pen.fillRect(60, 60, 280, 180);
  const photo = await new Promise((done) => { canvas.toBlob(done, 'image/jpeg'); });
  await (await import('/tests/helpers/logbook.js'))[which](photo);
  await (await import('/js/db.js')).setSetting('setupDone', true);
}

/** A new phone, with nothing on it: the app has never been opened there. */
export async function openPhone({ size = IPHONE, dark = false, moving = false } = {}) {
  browser ??= startBrowser();
  const { ask: askBrowser, listeners } = await browser;
  const { address, stop } = await serve(0); // each phone has its own, so that one can lose its signal
  servers.add(stop);
  const { browserContextId } = await askBrowser('Target.createBrowserContext');
  const { targetId } = await askBrowser('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await askBrowser('Target.attachToTarget', { targetId, flatten: true });
  const ask = (what, params) => askBrowser(what, params, sessionId);

  // Anything the app complains about, though nothing on the screen may show it.
  const complaints = [];
  let loaded = () => {};
  listeners.set(sessionId, (method, params) => {
    if (method === 'Runtime.exceptionThrown') complaints.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') complaints.push(params.args.map((a) => a.description ?? a.value).join(' '));
    if (method === 'Page.loadEventFired') loaded();
  });

  const setSize = (height = size.height) => ask('Emulation.setDeviceMetricsOverride',
    { width: size.width, height, deviceScaleFactor: size.scale, mobile: true, screenWidth: size.width, screenHeight: height });
  await Promise.all([
    ask('Page.enable'), ask('Runtime.enable'), setSize(), ask('Emulation.setFocusEmulationEnabled', { enabled: true }),
    ask('Emulation.setSafeAreaInsetsOverride', { insets: { top: size.notch, bottom: size.homeBar } }),
    ask('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }),
    ask('Emulation.setTimezoneOverride', { timezoneId: 'America/Chicago' }),
    ask('Emulation.setLocaleOverride', { locale: 'en-US' }),
    ask('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' },
      { name: 'prefers-reduced-motion', value: moving ? 'no-preference' : 'reduce' }, // still, so that nothing is caught half way
    ] }),
    ask('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK }),
    ask('Page.addScriptToEvaluateOnNewDocument', { source: SLIDING }),
  ]);

  /** Runs a function on the page. It sees only what it is handed. */
  async function run(work, ...handed) {
    const { result, exceptionDetails } = await ask('Runtime.evaluate', {
      expression: `(${work})(...${JSON.stringify(handed)})`, awaitPromise: true, returnByValue: true, userGesture: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  const eyes = (name, ...handed) => run(
    async (file, what, rest) => (await import(file))[what](...rest), EYES, name, handed);

  /** Opens the app afresh: as from the home screen, or again at the screen it is on. */
  async function load({ again = false } = {}) {
    const done = new Promise((resolve) => { loaded = resolve; });
    await (again ? ask('Page.reload') : ask('Page.navigate', { url: `${address}/` }));
    const patience = setTimeout(() => { complaints.push('The page did not load.'); loaded(); }, 15000);
    await done;
    clearTimeout(patience);
    await eyes('settled');
  }
  await load();

  const phone = {
    ask, run, load, complaints, setSize,
    /** From now on the app's files cannot be reached. */
    loseSignal: stop,
    /** Goes to a screen, and waits for it to have arrived. */
    go: (where) => eyes('goTo', where),
    /** What looks wrong, in words. An empty list is a good screen. */
    faults: () => eyes('faults', size),
    /** Everything there is to read on the page. */
    text: () => run(() => document.body.innerText.replace(/\s+/g, ' ')),
    settled: () => eyes('settled'),
    /** Waits until some words can be read on the page, as a person would after tapping. */
    async sees(words) {
      let text = '';
      for (let i = 0; i < 100; i++) {
        text = await phone.text();
        if (words.test(text)) return eyes('settled');
        await wait(30);
      }
      throw new Error(`Never saw ${words}. On the screen: ${text}`);
    },
    /** Runs something from tests/helpers/logbook.js there, and shows the result. */
    async fill(which) {
      await run(fillIn, which);
      await load(); // opened afresh, as the next morning
    },
    /**
     * Brings up a pretend keyboard: the page is told that this much of it is
     * covered, as a phone does, and a grey box shows where. 0 puts it away.
     * SLIDING, above, is what else a phone does then.
     */
    async keyboard(tall) {
      await run((height) => {
        document.getElementById('pretend-keyboard')?.remove();
        if (height) {
          const keys = document.createElement('div');
          keys.id = 'pretend-keyboard';
          keys.style = `position:fixed;inset:auto 0 0;height:${height}px;background:#c8ccd4;z-index:99`;
          document.body.append(keys);
        }
        window.pretendKeyboard.show(height);
      }, tall);
      await eyes('settled');
    },

    /** Touches something: a CSS selector, or the words on a button or link. */
    async tap(what) {
      const { x, y } = await eyes('placeOf', what);
      await ask('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await ask('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await wait(30); // the browser turns a touch into a click a moment later
      await eyes('settled');
    },
    /** Puts a finger on something and keeps it there. Gives back what the finger
     *  can do next: `slide(down)` moves it that far, `lift()` takes it away. */
    async hold(what) {
      const { x, y } = await eyes('placeOf', what);
      const touch = (type, points) => ask('Input.dispatchTouchEvent', { type, touchPoints: points });
      await touch('touchStart', [{ x, y }]);
      return {
        slide: (down) => touch('touchMove', [{ x, y: y + down }]),
        lift: () => touch('touchEnd', []),
      };
    },
    type: (words) => ask('Input.insertText', { text: words }),
    /** Puts a finger on something and slides it sideways. */
    async swipe(what, across) {
      const { x, y } = await eyes('placeOf', what);
      const touch = (type, points) => ask('Input.dispatchTouchEvent', { type, touchPoints: points });
      await touch('touchStart', [{ x, y }]);
      for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: x + (across * i) / 8, y }]); await wait(16); }
      // Held still a moment before letting go. Straight after a flick, Chrome
      // takes the next tap as "stop coasting" and the button never hears of it.
      for (let i = 0; i < 4; i++) { await wait(30); await touch('touchMove', [{ x: x + across, y: y + (i % 2) }]); }
      await touch('touchEnd', []);
      await wait(400);
      await eyes('settled');
    },

    /** A picture of the screen: of all of it, however long, or as the phone shows it. */
    async picture({ whole = false, scale = 1, format = 'png' } = {}) {
      const height = whole ? await eyes('wholeHeight') : size.height;
      if (height !== size.height) { await setSize(height); await eyes('settled'); }
      const { data } = await ask('Page.captureScreenshot', {
        format, ...(format === 'webp' && { quality: 80 }),
        clip: { x: 0, y: 0, width: size.width, height, scale: scale / size.scale },
      });
      if (height !== size.height) { await setSize(); await eyes('settled'); }
      return Buffer.from(data, 'base64');
    },
    /** Something for the page to see that this file cannot pass along as words. */
    eyes,
    close: () => { stop(); listeners.delete(sessionId); return askBrowser('Target.disposeBrowserContext', { browserContextId }); },
  };
  return phone;
}
