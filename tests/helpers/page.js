// page.js: a pretend web page, so that the screens can be drawn, filled in and
// tapped in a test. Node has no browser in it, and this project adds no
// libraries, so this is a small one of our own.
//
// It knows elements, their text, attributes and events, and enough about
// finding them ("form .problem") for what the app asks. It knows nothing
// about looks: no sizes, no colours, no keyboard. So a test here can say that
// a screen has the right words and saves the right thing. Whether it looks
// right still has to be seen in a browser.
//
//   import { open, press, type } from './helpers/page.js';
//   const screen = await open('service/new');
//   type(screen.box('title'), 'New tires');
//   await screen.save();
//   screen.text()        everything written on it
//   screen.wentTo        where it sent the owner afterwards, such as "#due"

// ---------- elements ----------

class Node {
  constructor() { this.parent = null; }
  get parentElement() { return this.parent; }
  get isConnected() { return this === document.documentElement || Boolean(this.parent?.isConnected); }
  remove() {
    if (this.parent) this.parent.childNodes = this.parent.childNodes.filter((node) => node !== this);
    this.parent = null;
  }
  replaceWith(...nodes) {
    const { parent } = this;
    const at = parent.childNodes.indexOf(this);
    const after = parent.childNodes.slice(at + 1);
    parent.childNodes = parent.childNodes.slice(0, at);
    this.parent = null;
    parent.append(...nodes);
    parent.childNodes.push(...after);
  }
}

class Text extends Node {
  constructor(text) { super(); this.textContent = String(text); }
}

// The names of properties that simply mirror an attribute.
const SWITCHES = ['hidden', 'disabled', 'open', 'multiple'];
const WORDS = ['id', 'type', 'href', 'src', 'name', 'alt', 'download'];

class Element extends Node {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
    this.tag = tag;
    this.attributes = new Map();
    this.childNodes = [];
    this.listeners = [];
    this.typed = null;   // what has been put in a box, once anything has
    this.ticked = null;  // the same for a checkbox
    this.dataset = {};
    this.style = { values: {}, setProperty(name, value) { this.values[name] = value; } };
  }

  // attributes
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }

  // children
  get children() { return this.childNodes.filter((node) => node instanceof Element); }
  append(...nodes) {
    for (const node of nodes) {
      const child = node instanceof Node ? node : new Text(node);
      child.remove();
      child.parent = this;
      this.childNodes.push(child);
    }
  }
  replaceChildren(...nodes) {
    for (const node of [...this.childNodes]) node.remove();
    this.append(...nodes);
  }
  contains(node) { return node === this || (node?.parent != null && this.contains(node.parent)); }
  get textContent() { return this.childNodes.map((node) => node.textContent).join(''); }
  set textContent(text) { this.replaceChildren(...(text === '' ? [] : [text])); }

  // what is in a box
  get defaultValue() { return this.tag === 'textarea' ? this.textContent : this.getAttribute('value') ?? ''; }
  set defaultValue(value) { this.setAttribute('value', value); }
  get value() {
    if (this.tag === 'select') {
      const options = this.querySelectorAll('option');
      return this.typed ?? (options.find((o) => o.hasAttribute('selected')) ?? options[0])?.getAttribute('value') ?? '';
    }
    return this.typed ?? this.defaultValue;
  }
  set value(value) { this.typed = String(value); }
  get checked() { return this.ticked ?? this.hasAttribute('checked'); }
  set checked(on) { this.ticked = Boolean(on); }
  get files() { return this.picked ?? []; }
  setSelectionRange() {}

  // classes
  get className() { return this.getAttribute('class') ?? ''; }
  get classList() {
    const now = () => this.className.split(/\s+/).filter(Boolean);
    const set = (names) => this.setAttribute('class', names.join(' '));
    return {
      contains: (name) => now().includes(name),
      add: (name) => { if (!now().includes(name)) set([...now(), name]); },
      remove: (name) => set(now().filter((n) => n !== name)),
      toggle(name, on = !this.contains(name)) { if (on) this.add(name); else this.remove(name); },
    };
  }

  // finding
  matches(selector) { return selector.split(',').some((one) => fits(this, one.trim())); }
  closest(selector) { return this.matches(selector) ? this : this.parent?.closest(selector) ?? null; }
  querySelectorAll(selector) {
    return this.children.flatMap((child) => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }

  // events
  addEventListener(type, listener, options) { this.listeners.push({ type, listener, once: options?.once }); }
  removeEventListener(type, listener) {
    this.listeners = this.listeners.filter((l) => l.type !== type || l.listener !== listener);
  }
  click() { return fire(this, 'click'); }
  focus() { document.activeElement = this; }
  blur() { document.activeElement = document.body; }

  // panels and pictures: nothing to see, but the app asks
  showModal() { this.open = true; }
  close() { this.open = false; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  get offsetWidth() { return 0; }
  get offsetHeight() { return 0; }
}
for (const name of SWITCHES) {
  Object.defineProperty(Element.prototype, name, {
    get() { return this.hasAttribute(name); },
    set(on) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); },
  });
}
for (const name of WORDS) {
  Object.defineProperty(Element.prototype, name, {
    get() { return this.getAttribute(name) ?? ''; },
    set(value) { this.setAttribute(name, value); },
  });
}

// Does an element fit a selector like 'form .field', 'a[href^="#"]' or '.a.b'?
function fits(node, selector) {
  const steps = selector.split(/\s+/);
  if (!fitsOne(node, steps.pop())) return false;
  if (steps.length === 0) return true;
  for (let up = node.parent; up; up = up.parent) if (fits(up, steps.join(' '))) return true;
  return false;
}
function fitsOne(node, selector) {
  const pieces = selector.match(/^[\w-]+|[.#][\w-]+|\[[^\]]+\]/g) ?? [];
  if (pieces.join('') !== selector) throw new Error(`page.js cannot read the selector ${selector}`);
  return pieces.every((piece) => {
    if (piece[0] === '.') return node.classList.contains(piece.slice(1));
    if (piece[0] === '#') return node.id === piece.slice(1);
    if (piece[0] !== '[') return node.tag === piece;
    const [, name, how, wanted] = piece.match(/^\[([\w-]+)(?:(\^?=)"([^"]*)")?\]$/);
    const value = node.getAttribute(name);
    if (!how) return value != null;
    return how === '=' ? value === wanted : Boolean(value?.startsWith(wanted));
  });
}

/**
 * Sends an event to an element and on up through everything it sits in, as a
 * browser does. Returns a promise that is done when every listener is.
 */
export async function fire(node, type, details = {}) {
  let stopped = false;
  const event = {
    type, target: node, isPrimary: true, button: 0, timeStamp: 0, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stopped = true; }, ...details,
  };
  const answers = [];
  for (let at = node; at && !stopped; at = at.parent) {
    for (const { type: wanted, listener } of [...at.listeners]) if (wanted === type) answers.push(listener(event));
  }
  await Promise.all(answers);
  return event;
}

// ---------- the page and the browser round it ----------

const page = new Element('html');
globalThis.document = Object.assign(page, {
  documentElement: page,
  head: new Element('head'),
  body: new Element('body'),
  visibilityState: 'visible',
  createElement: (tag) => new Element(tag),
  createElementNS: (family, tag) => new Element(tag),
  getElementById: (id) => page.querySelector(`#${id}`),
});
page.append(page.head, page.body);
page.activeElement = page.body;

/** What the pretend browser has been asked to do. Emptied by `forget()`. */
export const browser = { downloads: [], shared: [], copied: [], canShare: () => false, share: null };

// The app's long waits (the Undo bar's eight seconds, say) must not hold up the
// end of a test, so a timer here never keeps Node running by itself.
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (...args) => {
  const timer = realTimeout(...args);
  timer.unref?.();
  return timer;
};

globalThis.window = globalThis;
globalThis.location = { hash: '', reload() {} };
globalThis.history = { back() { globalThis.location.hash = 'back'; } };
globalThis.innerHeight = 956;
globalThis.innerWidth = 440;
globalThis.visualViewport = null;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
let nextFrame = Promise.resolve(); // done when what was last asked for has been drawn
globalThis.requestAnimationFrame = (draw) => {
  nextFrame = new Promise((done) => { realTimeout(() => { draw(performance.now()); done(); }, 1); });
};
globalThis.matchMedia = () => ({ matches: true, addEventListener() {} }); // "reduce motion" is on, so nothing moves
globalThis.look = {
  themes: [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']], colours: [['blue', 'Blue', '#ffffff', '#000000']],
  theme: () => 'auto', colour: () => 'blue', setTheme() {}, setColour() {},
};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  canShare: (what) => browser.canShare(what),
  share: async (what) => { if (browser.share) await browser.share(what); browser.shared.push(what); },
  clipboard: { writeText: async (text) => { browser.copied.push(text); } },
  storage: { persist: async () => true },
} });
globalThis.FileReader = class {
  readAsDataURL(blob) {
    blob.arrayBuffer().then((bytes) => {
      this.result = `data:${blob.type};base64,${Buffer.from(bytes).toString('base64')}`;
      this.onload();
    }, (err) => { this.error = err; this.onerror(); });
  }
};

// A download is a link that the app makes and clicks. Note what was in it.
const blobs = new Map();
URL.createObjectURL = (blob) => { const url = `blob:${blobs.size}`; blobs.set(url, blob); return url; };
URL.revokeObjectURL = () => {};
const plainClick = Element.prototype.click;
Element.prototype.click = function click() {
  if (this.tag === 'a' && this.download) browser.downloads.push({ name: this.download, blob: blobs.get(this.href) });
  return plainClick.call(this);
};

// ---------- using a screen ----------

export const press = (button) => {
  if (!button) throw new Error('There is no such button.');
  if (button.disabled) throw new Error('That button is switched off.');
  return button.click();
};
/** Types into a box, replacing what was there, or picks from a list or a date box. */
export const type = async (box, text) => {
  box.value = text;
  await fire(box, 'input');
  await fire(box, 'change');
};
/** Ticks a box, or with `false` unticks it. */
export const tick = async (box, on = true) => {
  box.checked = on;
  await fire(box, 'change');
};

/** Everything a person could read in `node`, leaving out what is hidden. */
export function textOf(node) {
  if (!(node instanceof Element)) return node.textContent;
  if (node.hidden) return '';
  return node.childNodes.map(textOf).join(' ').replace(/\s+/g, ' ').trim();
}

/** The bar with the Undo button, or null when it is not there. */
export const undoBar = () => document.body.querySelector('.undo-bar');

/** Clears the page and forgets what the browser was asked to do. */
export function forget() {
  page.body.replaceChildren();
  Object.assign(browser, { downloads: [], shared: [], copied: [], canShare: () => false, share: null });
  globalThis.location.hash = '';
}

/** Draws the screen at an address, such as "service/done/sched-oil". */
export async function open(address) {
  const [name, ...rest] = address.split('/');
  const module = await import(`../../js/screens/${name}.js`);
  const box = new Element('div');
  const first = new Element('div');
  box.append(first);
  // The parts of index.html round a screen that the screens themselves ask for.
  const [bar, scroller] = [new Element('header'), new Element('main')];
  bar.setAttribute('class', 'app-header');
  scroller.id = 'scroller';
  scroller.append(box);
  page.body.replaceChildren(bar, scroller);
  globalThis.location.hash = '';
  const screen = {
    title: module.title,
    back: null,
    get root() { return box.children[0]; }, // a redraw puts a new one in its place
    get wentTo() { return globalThis.location.hash; },
    text: () => textOf(box),
    all: (selector) => box.querySelectorAll(selector),
    find: (selector) => box.querySelector(selector),
    box: (id) => box.querySelector(`#${id}`),
    button: (words) => box.querySelectorAll('button').find((b) => textOf(b) === words),
    /** The tick box beside some words. */
    tickBox: (words) => box.querySelectorAll('label').find((l) => textOf(l).startsWith(words))?.querySelector('input'),
    save: () => fire(box.querySelector('form'), 'submit'),
    /** The red messages on show. */
    problems: () => box.querySelectorAll('.problem').map(textOf).filter(Boolean),
  };
  await module.render(first, {
    param: rest.join('/'),
    setTitle: (title) => { screen.title = title; },
    setBack: (href) => { screen.back = href; },
  });
  await nextFrame; // Fill-up puts the cursor in its first box one frame after it opens
  return screen;
}
