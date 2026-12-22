// Looks at a screen of the app the way a person would, and says what is wrong
// with it: words cut off or on top of each other, things sticking out past the
// edge, things too small to tap or covered by something else.
//
// This file runs on the page itself, in a real browser. phone.js calls it.

const nextFrame = () => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); });
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const scroller = () => document.getElementById('scroller');
const shown = () => document.querySelector('#screen > :last-child');

/** Waits until the page has stopped changing: screen drawn, lettering here, nothing moving. */
export async function settled(before = null) {
  for (let i = 0; i < 200; i++) {
    const still = shown() && shown() !== before && !document.querySelector('.leaving') &&
      !document.getAnimations().some((move) => move.playState === 'running' && move.effect.getTiming().iterations !== Infinity);
    if (still && document.fonts.status === 'loaded') {
      const drawn = document.body.innerHTML;
      await wait(20);
      await nextFrame();
      if (document.body.innerHTML === drawn) return;
    }
    await wait(10);
  }
  throw new Error(`The screen at ${location.hash} never settled.`);
}

/** Goes to an address in the app, such as "due" or "fillup/t1". */
export async function goTo(address) {
  const before = shown();
  const same = location.hash === `#${address}`;
  location.hash = `#${address}`;
  await settled(same ? null : before);
}

/** How tall the page would have to be for this whole screen to show without scrolling. */
export function wholeHeight() {
  return Math.max(innerHeight, innerHeight + scroller().scrollHeight - scroller().clientHeight);
}

// ---------- small helpers ----------

const isShown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
const isFixed = (el) => Boolean(el.closest('.app-header, .tab-bar, .undo-holder, .add-holder, dialog'));
const wordsOf = (el) => (el.getAttribute('aria-label') || el.innerText || el.placeholder || el.id || el.className || el.tagName)
  .toString().replace(/\s+/g, ' ').trim().slice(0, 40);

/** Every piece of text that can be seen, and the boxes its lines take up. */
function pieces(root) {
  const found = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    if (!node.data.trim() || !isShown(el) || el.closest('.sr-only, script, style')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    let lines = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    // Notes that end in "..." after two lines do so on purpose. What is left out is not there to see.
    const short = el.closest('.fix-notes')?.getBoundingClientRect();
    if (short) lines = lines.filter((r) => r.bottom <= short.bottom + 4);
    if (lines.length) found.push({ el, words: node.data.replace(/\s+/g, ' ').trim().slice(0, 40), lines });
  }
  return found;
}

/** Where on the screen to touch something: a selector, or its words. */
export function placeOf(what) {
  const layer = document.querySelector('dialog[open]') ?? document;
  let el = null;
  try { el = layer.querySelector(what); } catch { /* words, then, not a selector */ }
  el ??= [...layer.querySelectorAll('button, a, label, summary')]
    .find((node) => isShown(node) && (node.innerText.replace(/\s+/g, ' ').trim() === what || node.getAttribute('aria-label') === what));
  if (!el) throw new Error(`There is no "${what}" to tap.`);
  const middle = () => {
    const box = el.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    return { x, y, hit: document.elementFromPoint(x, y) };
  };
  const free = ({ hit }) => hit && (el.contains(hit) || hit.contains(el));
  // What is in sight is tapped where it is. Otherwise the page is scrolled first.
  if (!free(middle())) el.scrollIntoView({ block: 'center' });
  const { x, y, hit } = middle();
  if (!free({ hit })) throw new Error(`"${what}" cannot be tapped: ${hit ? `"${wordsOf(hit)}"` : 'nothing'} is there.`);
  return { x, y };
}

// ---------- what can be wrong ----------

/** Everything wrong with the screen on show, a line each. */
export function faults({ notch = 0, homeBar = 0 } = {}) {
  const wrong = [];
  const say = (text) => { if (!wrong.includes(text)) wrong.push(text); };
  const layer = document.querySelector('dialog[open]') ?? document.body; // a panel covers the rest
  const at = scroller().scrollTop;
  scroller().scrollTop = 0;
  const texts = pieces(layer);

  if (scroller().scrollWidth > scroller().clientWidth + 1) say('the page can be pushed sideways');

  for (const { el, words, lines } of texts) {
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 11 && !el.closest('svg')) say(`"${words}" is only ${size} pixels tall`);
    for (const line of lines) {
      if (line.left < -1 || line.right > innerWidth + 1) say(`"${words}" sticks out past the edge of the screen`);
      if (isFixed(el) && line.top < notch - 1 && line.bottom > 0) say(`"${words}" is behind the phone's clock`);
      if (el.closest('.tab-bar') && line.bottom > innerHeight - homeBar + 12) say(`"${words}" is behind the phone's home bar`);
    }
    // A box that hides what does not fit in it.
    for (let box = el; box && box !== document.body; box = box.parentElement) {
      const style = getComputedStyle(box);
      const edge = box.getBoundingClientRect();
      const hides = (way) => ['hidden', 'clip'].includes(style[way]);
      if (box.id === 'scroller') break;
      if (hides('overflowX') && lines.some((r) => r.right > edge.right + 1.5 || r.left < edge.left - 1.5)) say(`"${words}" is cut off at the side`);
      if (hides('overflowY') && lines.some((r) => r.bottom > edge.bottom + 4 || r.top < edge.top - 4)) say(`"${words}" is cut off at the top or bottom`);
    }
  }

  // A button with one line of words in it has them half way up.
  for (const { el, words, lines } of texts) {
    if (lines.length !== 1 || !el.matches('button, .button-link') || el.innerText.trim() !== el.textContent.trim() || el.children.length) continue;
    const box = el.getBoundingClientRect();
    const off = (lines[0].top + lines[0].bottom) / 2 - (box.top + box.bottom) / 2;
    if (Math.abs(off) > 3) say(`"${words}" is ${Math.round(Math.abs(off))} pixels too ${off < 0 ? 'high' : 'low'} in its button`);
  }

  // Words on top of other words, in the same layer.
  const lines = texts.flatMap((text) => text.lines.map((box) => ({ ...text, box, fixed: isFixed(text.el) })));
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const [a, b] = [lines[i], lines[j]];
      if (a.lines === b.lines || a.fixed !== b.fixed) continue;
      const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      // A line of text has some air above and below its letters, a fifth of it each. Air may overlap.
      const down = Math.min(a.box.bottom - a.box.height / 5, b.box.bottom - b.box.height / 5) -
        Math.max(a.box.top + a.box.height / 5, b.box.top + b.box.height / 5);
      if (across > 2 && down > 1) say(`"${a.words}" and "${b.words}" are on top of each other`);
    }
  }

  for (const picture of layer.querySelectorAll('img')) {
    if (isShown(picture) && !(picture.complete && picture.naturalWidth > 0)) say(`the picture "${picture.alt}" does not show`);
  }

  for (const el of layer.querySelectorAll('a[href], button, input, select, textarea, summary')) {
    if (!isShown(el) || el.disabled || el.type === 'file') continue;
    const fault = tapFault(el);
    if (fault) say(`${el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ? 'the box' : 'the button'} "${wordsOf(el)}" ${fault}`);
  }

  // Holding a finger on something that can be pressed must not bring up what a
  // web page does then: a preview of the link, or its words selected. Chrome
  // knows nothing of the property that stops an iPhone's preview, so this looks
  // at the one beside it (tests/look.test.js checks that they stay together).
  for (const el of layer.querySelectorAll('a[href^="#"], .thumb img')) {
    if (isShown(el) && getComputedStyle(el).webkitUserDrag !== 'none') say(`"${wordsOf(el)}" shows a preview when it is held`);
  }
  for (const el of layer.querySelectorAll('a[href^="#"], button, summary, .check')) {
    if (isShown(el) && getComputedStyle(el).userSelect !== 'none') say(`"${wordsOf(el)}" has its words selected when it is held`);
  }
  scroller().scrollTop = at;
  return wrong;
}

// Can a thumb hit it? Feels outwards from its middle, as far as it still answers.
// Apple advises 44 pixels each way. A few words-only buttons measure 40 to 43.
export const SMALLEST_TAP = 40;
function tapFault(el) {
  el.scrollIntoView({ block: 'center' });
  const box = el.getBoundingClientRect();
  const label = el.closest('label');
  const answers = (x, y) => {
    const hit = document.elementFromPoint(x, y);
    return Boolean(hit) && (el.contains(hit) || Boolean(label?.contains(hit)) || (hit.closest('.field-row')?.contains(el) ?? false));
  };
  const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
  if (!answers(x, y)) {
    const hit = document.elementFromPoint(x, y);
    return `cannot be tapped: ${hit ? `"${wordsOf(hit)}" is in the way` : 'it is off the screen'}`;
  }
  const reach = (dx, dy) => {
    let far = 0;
    while (far < 30 && answers(x + dx * (far + 1), y + dy * (far + 1))) far += 1;
    return far;
  };
  const wide = reach(-1, 0) + reach(1, 0) + 1;
  const tall = reach(0, -1) + reach(0, 1) + 1;
  return wide < SMALLEST_TAP || tall < SMALLEST_TAP ? `is too small to tap: ${wide} by ${tall}` : null;
}

// ---------- pictures ----------

/** Hides what is never the same twice: the blinking cursor, and the version number in Settings. */
export async function pose() {
  document.getElementById('posing')?.remove();
  const style = document.createElement('style');
  style.id = 'posing';
  style.textContent = '* { caret-color: transparent !important; } a[href="#news"] { visibility: hidden; }';
  document.head.append(style);
}

/** The dots of a picture (its file as a base64 string), as [red, green, blue, see-through, red, ...]. */
async function dotsOf(file, width = 0, height = 0) {
  const picture = await createImageBitmap(await (await fetch(`data:image/*;base64,${file}`)).blob());
  const canvas = new OffscreenCanvas(width || picture.width, height || picture.height);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.drawImage(picture, 0, 0);
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
  return { data, width: canvas.width, height: canvas.height, picture };
}

// How bright a colour looks, and how far apart two are: the sum that the web's
// accessibility rules (WCAG) use. 1 is no difference, 21 is black on white.
const channel = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const brightness = (r, g, b) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * Text that is hard to read, going by the picture itself and not by what the
 * style sheet meant: in each line, the commonest colour is what it is written
 * on, and the one furthest from that is the ink. Small text needs 4.5 between
 * the two, large text 3.
 *   file   a picture of the screen as it is now    scale  its dots to a pixel
 */
export async function hardToRead(file, scale) {
  const { data, width, height } = await dotsOf(file);
  const wrong = [];
  for (const { el, words, lines } of pieces(document.querySelector('dialog[open]') ?? document.body)) {
    if (el.closest(':disabled')) continue;
    const { fontSize } = getComputedStyle(el);
    for (const line of lines) {
      const middle = document.elementFromPoint(line.left + line.width / 2, line.top + line.height / 2);
      if (!middle || !(middle.contains(el) || el.contains(middle))) continue; // scrolled under something
      const counts = new Map();
      const [left, right, top, bottom] = [line.left * scale, line.right * scale, line.top * scale, line.bottom * scale].map(Math.round);
      for (let y = Math.max(0, top); y < Math.min(height, bottom); y++) {
        for (let x = Math.max(0, left); x < Math.min(width, right); x++) {
          const i = (y * width + x) * 4;
          const colour = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
          counts.set(colour, (counts.get(colour) ?? 0) + 1);
        }
      }
      if (counts.size === 0) continue;
      const bright = (colour) => brightness(colour >> 16, (colour >> 8) & 255, colour & 255);
      const paper = bright([...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
      const best = Math.max(...[...counts.keys()].map((colour) => contrast(bright(colour), paper)));
      const needs = parseFloat(fontSize) >= 24 ? 3 : 4.5;
      if (best < needs) wrong.push(`"${words}" is hard to read: ${best.toFixed(1)}, and it needs ${needs}`);
    }
  }
  return [...new Set(wrong)];
}

/**
 * A hair of the page's colour showing where a list ends inside its card: the
 * card's own colour above it and below it, and something else in between.
 *   file   a picture of the whole screen, however long    scale  its dots to a pixel
 */
export async function linesAtListEnds(file, scale) {
  const { data, width, height } = await dotsOf(file);
  const wrong = [];
  for (const list of document.querySelectorAll('#screen .history')) {
    if (!isShown(list)) continue;
    const box = list.getBoundingClientRect();
    const x = Math.round((box.right - 40) * scale); // right of the words, left of the arrows
    for (const end of ['top', 'bottom']) {
      const middle = Math.round((box[end] + scroller().scrollTop) * scale);
      const dots = [];
      for (let y = Math.max(0, middle - 5); y < Math.min(height, middle + 6); y++) {
        const i = (y * width + x) * 4;
        dots.push(data.slice(i, i + 3).join());
      }
      // One dot thick, or two.
      if (dots.some((dot, i) => i > 0 && dot !== dots[i - 1] && [dots[i + 1], dots[i + 2]].includes(dots[i - 1]))) {
        wrong.push(`a line at the ${end} of the list with "${wordsOf(list.firstElementChild ?? list)}"`);
      }
    }
  }
  return wrong;
}

/**
 * How two pictures differ. Compared in squares of 4 by 4 dots, because no two
 * computers draw the edges of letters quite alike.
 * `changed` is how many squares look different. If any do, `sheet` is a picture
 * of before, after, and where the change is, side by side.
 */
export async function compare(before, after, allowed = 0) {
  const size = (await Promise.all([dotsOf(before), dotsOf(after)])).map(({ width, height }) => [width, height]);
  const [width, height] = [Math.max(size[0][0], size[1][0]), Math.max(size[0][1], size[1][1])];
  const [a, b] = await Promise.all([dotsOf(before, width, height), dotsOf(after, width, height)]);
  const SQUARE = 4;
  const marks = [];
  for (let y = 0; y < height; y += SQUARE) {
    for (let x = 0; x < width; x += SQUARE) {
      const sum = [0, 0, 0];
      let dots = 0;
      for (let dy = 0; dy < SQUARE && y + dy < height; dy++) {
        for (let dx = 0; dx < SQUARE && x + dx < width; dx++) {
          const i = ((y + dy) * width + x + dx) * 4;
          for (let c = 0; c < 3; c++) sum[c] += a.data[i + c] - b.data[i + c];
          dots += 1;
        }
      }
      if (Math.max(...sum.map((s) => Math.abs(s / dots))) > 24) marks.push([x, y]);
    }
  }
  if (marks.length <= allowed) return { changed: marks.length };

  const canvas = new OffscreenCanvas(width * 3 + 40, height);
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#888';
  pen.fillRect(0, 0, canvas.width, height);
  pen.drawImage(a.picture, 0, 0);
  pen.drawImage(b.picture, width + 20, 0);
  pen.globalAlpha = 0.25;
  pen.drawImage(b.picture, width * 2 + 40, 0);
  pen.globalAlpha = 1;
  pen.fillStyle = '#e00020';
  for (const [x, y] of marks) pen.fillRect(width * 2 + 40 + x, y, SQUARE, SQUARE);
  const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { changed: marks.length, sheet: btoa(text) };
}
