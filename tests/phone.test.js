// Tests that look at the app: it is opened in a real browser shaped like the
// owner's phone (helpers/phone.js), and every screen is checked for what a
// person would notice (helpers/eyes.js). Words cut off, things on top of each
// other, buttons too small for a thumb, pale text, and pictures that are no
// longer the same as the approved ones in tests/pictures/.
//
// After changing how something looks on purpose:
//
//   npm run pictures      takes the approved pictures again
//
// and look through them before committing: they are the only thing that says
// what the app should look like.

import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ADDRESSES } from './helpers/logbook.js';
import { openPhone, closePhones, noBrowser, IPHONE, SMALL_PHONE } from './helpers/phone.js';

// Several phones at a time, or this would take a minute.
const LOOKS = []; // run at the end of this file
const look = (name, work) => { LOOKS.push([name, work]); };

/** Opens a phone with a logbook on it. */
async function phoneWith(logbook, options) {
  const phone = await openPhone(options);
  if (logbook) await phone.fill(logbook);
  return phone;
}

// ---------- every screen ----------

// Faults that are known and not put right yet, so that a new one stands out.
// A line here that no longer happens fails the test too: take it out.
const KNOWN = [];
const seenKnown = new Set();

async function sweep(which, logbook, options) {
  const phone = await phoneWith(logbook, options);
  const found = [];
  for (const address of ADDRESSES) {
    await phone.go(address);
    for (const fault of await phone.faults()) {
      const known = KNOWN.findIndex((words) => words.test(`${address}: ${fault}`));
      if (known >= 0) seenKnown.add(known);
      else found.push(`${which}, ${address}: ${fault}`);
    }
  }
  await phone.close();
  assert.deepEqual(found, []);
  assert.deepEqual(phone.complaints, []); // nothing went wrong behind the scenes either
}

look('nothing is cut off, covered or too small, on any screen', async () => {
  await Promise.all([
    sweep('with an empty logbook', null),
    sweep('with a full one', 'fillLogbook'),
    sweep('with awkwardly long words and large figures', 'fillAwkwardly'),
    sweep('on the smallest iPhone', 'fillLogbook', { size: SMALL_PHONE }),
    sweep('on the smallest iPhone, with awkward words', 'fillAwkwardly', { size: SMALL_PHONE }),
  ]);
  assert.deepEqual(KNOWN.filter((_, i) => !seenKnown.has(i)), [], 'these are put right: take them out of KNOWN');
});

look('all text can be read, in every colour, light and dark', async () => {
  const found = [];
  await Promise.all(['light', 'dark'].map(async (theme) => {
    const phone = await phoneWith('fillLogbook');
    for (const colour of await phone.run(() => window.look.colours.map(([key]) => key))) {
      await phone.run((t, c) => { window.look.setTheme(t); window.look.setColour(c); }, theme, colour);
      for (const address of ['fillup', 'due', 'summary', 'settings', 'chart/mpg', 'chart/spending', 'service/s1']) {
        await phone.go(address);
        const picture = (await phone.picture({ scale: 3 })).toString('base64');
        for (const fault of await phone.eyes('hardToRead', picture, 3)) found.push(`${theme} ${colour}, ${address}: ${fault}`);
      }
    }
    await phone.close();
  }));
  assert.deepEqual(found, []);
});

look('a list ends without a stray line across its card', async () => {
  const found = [];
  await Promise.all([false, true].map(async (dark) => {
    const phone = await phoneWith('fillLogbook', { dark });
    for (const address of ['due', 'summary', 'settings', 'car', 'schedule']) {
      await phone.go(address);
      await phone.run(() => { for (const fold of document.querySelectorAll('#screen details')) fold.open = true; });
      const picture = (await phone.picture({ whole: true, scale: 3 })).toString('base64');
      for (const fault of await phone.eyes('linesAtListEnds', picture, 3)) found.push(`${address}${dark ? ' dark' : ''}: ${fault}`);
    }
    await phone.close();
  }));
  assert.deepEqual(found, []);
});

look('the blank Fill-up screen fits without scrolling, notch and all', async () => {
  const phone = await phoneWith('fillLogbook');
  await phone.go('fillup');
  assert.equal(await phone.eyes('wholeHeight'), IPHONE.height);
  await phone.close();
});

look('the app\'s own lettering is what is on the screen', async () => {
  const phone = await phoneWith(null);
  const { root } = await phone.ask('DOM.getDocument');
  await phone.ask('CSS.enable');
  const { nodeId } = await phone.ask('DOM.querySelector', { nodeId: root.nodeId, selector: '#screen-title' });
  const { fonts } = await phone.ask('CSS.getPlatformFontsForNode', { nodeId });
  assert.equal(fonts.length, 1);
  assert.match(fonts[0].familyName, /^Google Sans Flex/);
  assert.equal(fonts[0].isCustomFont, true); // the file that comes with the app
  await phone.close();
});

// ---------- by touch ----------

look('a fill-up by thumb: nothing that matters stays behind the keyboard', async () => {
  const phone = await phoneWith('fillLogbook');
  const KEYS = 400; // a tall one, with a strip on top for its checkmark
  await phone.go('fillup');
  await phone.tap('#odometer');
  await phone.keyboard(KEYS);
  await phone.run(() => document.activeElement.select());
  await phone.type('111650');
  await phone.tap('#total');
  await phone.type('36.5');
  await phone.keyboard(0); // the checkmark

  // Gallons were forgotten. The cursor goes there, and says why.
  await phone.tap('form button[type="submit"]');
  assert.equal(await phone.run(() => document.activeElement.id), 'gallons');
  await phone.keyboard(KEYS);
  await phone.sees(/Enter the gallons/);

  // Save can be reached without putting the keyboard away. (A tap fails if
  // the keyboard is over it.) After it, the cursor is not in a box again.
  await phone.type('10.2');
  await phone.tap('form button[type="submit"]');
  await phone.sees(/Saved .*\$3\.58\/gal/);
  assert.equal(await phone.run(() => document.activeElement.matches('input')), false);
  await phone.keyboard(0);
  assert.equal(await phone.run(() => document.getElementById('scroller').scrollTop), 0);
  await phone.close();
});

look('typing a fill-up never moves the page, so the dial stays in sight', async () => {
  await Promise.all([336, 400].map(async (keys) => { // the keyboard alone, and with a tall strip on top
    const phone = await phoneWith('fillLogbook');
    await phone.go('fillup');
    const now = () => phone.run(() => ({
      dial: document.querySelector('.dial').getBoundingClientRect().top,
      slides: window.pretendKeyboard.slides,
      cursor: `${document.activeElement.id} ${document.activeElement.selectionStart}`,
    }));
    const { dial } = await now();
    const still = async (cursor) => assert.deepEqual(await now(), { dial, slides: 0, cursor });

    // Each box as the first one tapped. Odometer has the cursor already then,
    // but no keyboard yet, and its cursor goes to the end of the number.
    for (const box of ['odometer', 'gallons', 'total']) {
      await phone.tap(`#${box}`);
      await phone.keyboard(keys);
      await still(box === 'odometer' ? 'odometer 6' : `${box} 0`);
      await phone.keyboard(0);
      await phone.run(() => document.activeElement.blur()); // as the checkmark does
    }

    // From box to box: by tapping, and with the arrows above the keyboard.
    await phone.tap('#odometer');
    await phone.keyboard(keys);
    await phone.tap('#total');
    await still('total 0');
    await phone.run(() => document.querySelector('#gallons').focus());
    await still('gallons 0');
    await phone.close();
  }));
});

look('if the phone slides the page all the same, it is put back, and the box is still in sight', async () => {
  const phone = await phoneWith('fillLogbook');
  await phone.go('service/new');
  await phone.run(() => document.querySelector('#cost').focus()); // not a tap, so nothing stops it
  await phone.keyboard(400);
  const { slides, offset, bottom } = await phone.run(() => ({
    slides: window.pretendKeyboard.slides,
    offset: visualViewport.offsetTop,
    bottom: document.querySelector('#cost').getBoundingClientRect().bottom,
  }));
  assert.ok(slides > 0, 'the pretend phone did not slide the page, so this proves nothing');
  assert.equal(offset, 0);
  assert.ok(bottom < IPHONE.height - 400);
  await phone.close();
});

look('a box low on a form comes up above the keyboard, and so does its message', async () => {
  const phone = await phoneWith('fillLogbook');
  const KEYS = 400;
  const covered = (what) => phone.run((selector, edge) =>
    document.querySelector(selector).getBoundingClientRect().bottom > edge, what, IPHONE.height - KEYS);
  await phone.go('service/new');
  await phone.tap('#title');
  await phone.type('Tires');
  await phone.tap('#cost');
  assert.equal(await covered('#cost'), true, 'this box would have been in sight anyway');
  await phone.keyboard(KEYS);
  assert.equal(await covered('#cost'), false);

  // Saved with the keyboard's own Go key, so nothing else moves the page.
  await phone.type('x');
  await phone.run(() => {
    document.querySelector('#cost').closest('.field').nextElementSibling.id = 'message';
    document.querySelector('#screen form').requestSubmit();
  });
  await phone.sees(/That cost does not look right/);
  await phone.run(() => new Promise((done) => { setTimeout(done, 150); })); // the app waits a moment too
  assert.equal(await covered('#message'), false);
  await phone.close();
});

look('a form that refuses says why where the keyboard does not hide it', async () => {
  const hidden = [];
  await Promise.all([[IPHONE, 400], [SMALL_PHONE, 260]].map(async ([size, keys]) => {
    const phone = await phoneWith('fillLogbook', { size });
    for (const address of ['fillup', 'service/new', 'problem/new', 'schedule/new']) {
      await phone.go(address);
      await phone.tap('#screen form button[type="submit"]');
      await phone.keyboard(keys);
      const wrong = await phone.run((edge) => {
        const message = [...document.querySelectorAll('#screen form .problem')].find((line) => line.textContent.trim());
        if (!message) return 'no message';
        const box = document.activeElement.getBoundingClientRect();
        if (box.top < document.querySelector('.app-header').getBoundingClientRect().bottom) return 'the box is behind the title';
        const { top, bottom } = message.getBoundingClientRect();
        if (top < box.bottom || top > box.bottom + 24) return 'the message is not right under its box';
        return bottom > edge ? 'the message is behind the keyboard' : null;
      }, size.height - keys);
      if (wrong) hidden.push(`${address}, ${size.width} wide: ${wrong}`);
      await phone.tap('#screen form button[type="submit"]'); // fails if it cannot be scrolled clear
      await phone.keyboard(0);
    }
    await phone.close();
  }));
  assert.deepEqual(hidden, []);
});

look('a panel slides up above the keyboard, and closes after saving', async () => {
  const phone = await phoneWith('fillLogbook');
  await phone.go('due');
  await phone.tap('Update');
  assert.deepEqual(await phone.faults(), []);
  await phone.keyboard(336);
  const bottom = await phone.run(() => document.querySelector('dialog button[type="submit"]').getBoundingClientRect().bottom);
  assert.ok(bottom <= IPHONE.height - 336, 'Save is behind the keyboard');
  await phone.run(() => document.activeElement.select());
  await phone.type('111555');
  await phone.tap('dialog button[type="submit"]');
  await phone.keyboard(0);
  assert.equal(await phone.run(() => document.querySelector('dialog')), null);
  await phone.sees(/Odometer: 111,555 mi, read Jun 15, 2026/);
  await phone.close();
});

look('swiping a row away deletes it, and Undo brings it back', async () => {
  const phone = await phoneWith('fillLogbook');
  await phone.go('summary');
  await phone.tap('details summary');
  const there = () => phone.run(() => Boolean(document.querySelector('a[href="#fillup/part"]')));
  assert.equal(await there(), true);
  await phone.swipe('a[href="#fillup/part"]', -40);
  assert.equal(await there(), true); // not far enough
  await phone.swipe('a[href="#fillup/part"]', -260);
  await phone.sees(/7 fill-ups/);
  assert.equal(await there(), false);
  await phone.tap('Undo');
  await phone.sees(/8 fill-ups/);
  assert.equal(await there(), true);
  await phone.close();
});

look('with movement on, screens end up exactly where they do without', async () => {
  const phone = await phoneWith('fillLogbook', { moving: true });
  const still = await phoneWith('fillLogbook');
  const places = [['fillup', null], ['due', '.tab-bar a[href="#due"]'], ['service/done/sched-oil', 'a[href="#service/done/sched-oil"]'], ['due', '#back'], ['settings', '.tab-bar a[href="#settings"]']];
  for (const [address, tap] of places) {
    if (tap) { await phone.tap(tap); await still.tap(tap); } else { await phone.go(address); await still.go(address); }
    await phone.run(() => new Promise((done) => { setTimeout(done, 1000); })); // figures have counted up
    const pictures = [];
    for (const one of [phone, still]) {
      assert.equal(await one.run(() => location.hash), `#${address}`);
      await one.eyes('pose');
      pictures.push((await one.picture()).toString('base64'));
    }
    const { changed } = await phone.eyes('compare', ...pictures);
    assert.ok(changed < 10, `${address}: ${changed} squares differ`);
  }
  await Promise.all([phone.close(), still.close()]);
});

look('a pressed button turns squarer and a pressed row rounder, and both change back', async () => {
  const phone = await phoneWith('fillLogbook', { moving: true });
  const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
  // How round the top left corner of something is, in pixels, once it has
  // stopped moving. It springs a little too far first, so it passes the right
  // number on its way.
  const corner = (what, part = null) => phone.run((selector, pseudo) => {
    const el = document.querySelector(selector);
    if (el.getAnimations({ subtree: true }).some((move) => move.transitionProperty?.startsWith('border-'))) return 'moving';
    return Math.round(parseFloat(getComputedStyle(el, pseudo).borderTopLeftRadius));
  }, what, part);
  const settles = async (at, ...what) => {
    const until = Date.now() + 3000;
    let is = await corner(...what);
    while (is !== at && Date.now() < until) { await pause(30); is = await corner(...what); }
    assert.equal(is, at, what[0]);
  };

  await phone.go('fillup');
  const snap = '.snap-area button.wide';
  await settles(28, snap);
  let finger = await phone.hold('No time? Snap a photo for later');
  await settles(12, snap);
  await finger.slide(30); // off it again, so that the camera does not open
  await finger.lift();
  await settles(28, snap);

  await phone.go('schedule');
  const row = '.history li:nth-child(3)';
  await settles(4, row, '::after');
  finger = await phone.hold(`${row} a`);
  await settles(16, row, '::after');
  await settles(4, '.history li:nth-child(5)', '::after'); // only the one that is pressed
  await finger.slide(30); // it is scrolling the page, then, and not pressing
  await settles(4, row, '::after');
  await finger.lift();

  // The first and the last row of a card are filled right to the card's edge.
  await phone.go('settings');
  for (const [end, link] of [['top', '#car'], ['bottom', '#inbox']]) {
    finger = await phone.hold(`#screen a[href="${link}"]`);
    const short = await phone.run(async (side) => {
      while (!document.querySelector('.history .ripples')) await new Promise(requestAnimationFrame);
      const fill = document.querySelector('.history .ripples');
      return Math.abs(fill.getBoundingClientRect()[side] - fill.closest('.card').getBoundingClientRect()[side]);
    }, end);
    assert.ok(short < 0.1, `${link}: ${short} pixels short of the ${end}`);
    await finger.slide(30);
    await finger.lift();
    await phone.run(async () => { while (document.querySelector('.ripples')) await new Promise(requestAnimationFrame); });
  }
  await phone.close();
});

look('the dial wakes up with the app, follows what is typed, and never moves the form', async () => {
  const phone = await phoneWith('fillLogbook', { moving: true });
  const moving = () => phone.run(() => document.querySelector('.dial').getAnimations().map((a) => a.animationName ?? a.transitionProperty));
  const needle = () => phone.run(() => Number(getComputedStyle(document.querySelector('.dial')).getPropertyValue('--fill')));
  const formTop = () => phone.run(() => document.querySelector('#screen form').getBoundingClientRect().top);
  const still = () => phone.run(() => Promise.all(document.querySelector('.hero').getAnimations({ subtree: true }).map((a) => a.finished)));

  const arrival = () => phone.run(() => getComputedStyle(document.querySelector('.dial')).animationName); // by now it is over

  // Right across when the app opens; only up to its place from another tab.
  await phone.load();
  assert.equal(await arrival(), 'dial-wake');
  await phone.go('due');
  await phone.go('fillup');
  assert.equal(await arrival(), 'dial-swing');

  // Back after a minute somewhere else, it wakes up again. After a moment, not.
  const away = (seconds) => phone.run((ms) => {
    const show = (state) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const Before = Date;
    show('hidden');
    globalThis.Date = class extends Before {
      constructor(...given) { if (given.length) super(...given); else super(Before.now() + ms); }
      static now() { return Before.now() + ms; }
    };
    show('visible');
  }, seconds * 1000);
  await away(20);
  assert.deepEqual(await moving(), []);
  await away(90);
  assert.deepEqual(await moving(), ['dial-wake']);
  await still();

  // On another day the screen is drawn again as well, and it is the new card that wakes up.
  await phone.run(() => { document.querySelector('.hero').id = 'yesterday'; });
  await away(24 * 60 * 60);
  assert.equal(await phone.run(async () => {
    const card = () => document.querySelector('.hero:not(#yesterday)');
    for (let i = 0; i < 60 && !card()?.matches('.waking'); i++) await new Promise((done) => { setTimeout(done, 20); });
    return card()?.className;
  }), 'hero waking');
  await still();

  // It glides to the new figure, and the form under it stays where it is.
  const [from, top] = [await needle(), await formTop()];
  const put = async (box, words) => {
    await phone.run((id) => { const it = document.getElementById(id); it.focus(); it.select(); }, box);
    await phone.type(words);
  };
  await put('odometer', '111650');
  await put('gallons', '11.1');
  assert.deepEqual(await moving(), ['--fill']);
  await still();
  assert.ok(await needle() > from + 10);
  await phone.sees(/This tank 28\.4/);
  assert.equal(await formTop(), top);
  await phone.close();
});

look('once opened, the app opens again with no signal', async () => {
  const phone = await phoneWith('fillLogbook');
  await phone.run(async () => { await navigator.serviceWorker.ready; }); // everything is saved
  await phone.go('due');
  phone.loseSignal();
  await phone.ask('Network.clearBrowserCache');
  await phone.load({ again: true });
  await phone.sees(/Coolant leak/);
  await phone.go('chart/price');
  await phone.sees(/Last paid/);
  await phone.close();
});

// ---------- pictures ----------

const APPROVED = new URL('pictures/', import.meta.url);
const CHANGED = new URL('pictures/changed/', import.meta.url);
const approving = process.argv.includes('approve');
// Squares of 4 by 4 that may differ. Two computers never draw letters quite alike.
const ALLOWED = 12;

// Which logbook, light or dark, which screen, and anything to do there first.
const PICTURES = [
  ...ADDRESSES.filter((address) => address !== 'news').map((address) => ({ address })), // What's new is new every time
  ...['fillup', 'due', 'summary', 'settings', 'chart/spending', 'service/s1'].map((address) => ({ address, dark: true })),
  ...['fillup', 'due', 'summary', 'inbox', 'chart/mpg'].map((address) => ({ address, empty: true })),
  { address: 'due', name: 'panel', first: async (phone) => { await phone.tap('Update'); await phone.keyboard(336); }, whole: false },
  { address: 'due', name: 'add menu', first: (phone) => phone.tap('.add-button'), whole: false },
  { address: 'fillup', name: 'keyboard', first: async (phone) => { await phone.tap('#total'); await phone.keyboard(336); }, whole: false },
  // These two come last, because they leave one more fill-up behind.
  { address: 'fillup', name: 'saved', first: logOne, whole: false },
  { address: 'fillup', name: 'saved', first: logOne, whole: false, dark: true },
];
async function logOne(phone) {
  for (const [box, words] of [['#odometer', '111650'], ['#gallons', '11.1'], ['#total', '38']]) {
    await phone.tap(box);
    if (box === '#odometer') await phone.run(() => document.activeElement.select());
    await phone.type(words);
  }
  await phone.tap('#screen form button[type="submit"]');
  await phone.sees(/Saved .*28\.4/);
}
const nameOf = ({ address, dark, empty, name }) => [address.replaceAll('/', '-'), name, empty && 'empty', dark && 'dark'].filter(Boolean).join(' ');

look('every screen looks like its approved picture', async (t) => {
  // Windows, Linux and a Mac each draw letters a little thicker or thinner, so
  // pictures only say anything on the kind of computer that took them.
  const takenOn = new URL('taken-on.txt', APPROVED);
  if (!approving && readFileSync(takenOn, 'utf8').trim() !== process.platform) {
    t.skip('the approved pictures were taken on another kind of computer');
    return;
  }
  rmSync(CHANGED, { recursive: true, force: true });
  mkdirSync(approving ? APPROVED : CHANGED, { recursive: true });
  const have = readdirSync(APPROVED).filter((file) => file.endsWith('.webp'));
  if (approving) {
    for (const file of have) rmSync(new URL(file, APPROVED));
    writeFileSync(takenOn, `${process.platform}\n`);
  }
  const different = [];

  // Three phones share the work: light, dark, and one with nothing on it.
  await Promise.all([{}, { dark: true }, { empty: true }].map(async ({ dark = false, empty = false }) => {
    const phone = await phoneWith(empty ? null : 'fillLogbook', { dark });
    for (const picture of PICTURES.filter((one) => Boolean(one.dark) === dark && Boolean(one.empty) === empty)) {
      const name = nameOf(picture);
      await phone.go(picture.address);
      if (picture.first) await picture.first(phone);
      await phone.eyes('pose');
      const file = new URL(`${name}.webp`, APPROVED);
      const now = await phone.picture({ whole: picture.whole ?? true, format: approving ? 'webp' : 'png' });
      if (approving) {
        writeFileSync(file, now);
      } else if (!have.includes(`${name}.webp`)) {
        different.push(`${name}: has no approved picture`);
      } else {
        const { changed, sheet } = await phone.eyes('compare', readFileSync(file, 'base64'), now.toString('base64'), ALLOWED);
        if (sheet) {
          writeFileSync(new URL(`${name}.png`, CHANGED), Buffer.from(sheet, 'base64'));
          different.push(`${name}: ${changed} squares differ`);
        }
      }
      if (picture.first) await phone.load(); // whatever was opened is shut again
    }
    await phone.close();
  }));
  if (approving) return;
  for (const file of have) if (!PICTURES.some((one) => `${nameOf(one)}.webp` === file)) different.push(`${file}: no such picture any more`);
  if (different.length === 0) rmSync(CHANGED, { recursive: true, force: true });
  assert.deepEqual(different, [],
    `\nBefore, after and where, side by side, in ${fileURLToPath(CHANGED)}\nIf it was meant to change: npm run pictures\n`);
});

describe('looking at the app', { skip: noBrowser, concurrency: 4 }, () => {
  after(closePhones);
  for (const [name, work] of LOOKS) test(name, work);
});
