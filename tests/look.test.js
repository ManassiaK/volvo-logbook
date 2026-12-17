// Tests for js/look.js and the colours in styles.css that it switches between:
// the right labels go on the page, and words stay readable in every colour.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = read('styles.css');
const script = read('js/look.js');

// look.js is an ordinary script that expects a page. This is a stand-in with
// only the parts it touches.
function open({ saved = {}, phoneIsDark = false, blocked = false } = {}) {
  const notebook = { ...saved };
  const page = { dataset: {} };
  const meta = { setAttribute(name, value) { this[name] = value; } };
  const phone = { matches: phoneIsDark, addEventListener(type, listener) { this.changed = listener; } };
  const window = { matchMedia: (query) => (query.includes('dark') ? phone : { matches: true }) };
  const refuse = () => { throw new Error('blocked'); };
  runInNewContext(script, {
    window,
    document: { documentElement: page, querySelector: () => meta },
    localStorage: {
      getItem: (key) => (blocked ? refuse() : notebook[key] ?? null),
      setItem: (key, value) => { if (blocked) refuse(); notebook[key] = value; },
    },
  });
  return { look: window.look, page: page.dataset, meta, phone, notebook };
}

test('with nothing chosen it is blue and follows the phone', () => {
  assert.deepEqual(open().page, { theme: 'light', colour: 'blue' });
  const dark = open({ phoneIsDark: true });
  assert.deepEqual(dark.page, { theme: 'dark', colour: 'blue' });
  dark.phone.matches = false;
  dark.phone.changed();
  assert.equal(dark.page.theme, 'light');
});

test('a choice shows at once, is remembered, and no longer follows the phone', () => {
  const first = open({ phoneIsDark: true });
  first.look.setTheme('light');
  first.look.setColour('teal');
  assert.deepEqual(first.page, { theme: 'light', colour: 'teal' });
  first.phone.changed();
  assert.equal(first.page.theme, 'light');
  const again = open({ phoneIsDark: true, saved: first.notebook });
  assert.deepEqual(again.page, { theme: 'light', colour: 'teal' });
  assert.equal(again.look.theme(), 'light');
});

test('a saved choice that makes no sense, or a browser that refuses, is no trouble', () => {
  const odd = open({ saved: { 'volvo-logbook:theme': 'sepia', 'volvo-logbook:colour': 'tartan' } });
  assert.deepEqual(odd.page, { theme: 'light', colour: 'blue' });
  const shut = open({ blocked: true });
  shut.look.setColour('berry');
  assert.equal(shut.page.colour, 'berry');
});

// ---------- the colours themselves ----------

// The custom properties set by one rule in styles.css, as they are written.
function valuesIn(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `styles.css has no rule for ${selector}`);
  const body = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
}

// Works a value out the way a browser does, down to red, green and blue
// between 0 and 1. It knows the three forms styles.css uses for colours:
//   #1a56b0      var(--name)      color-mix(in srgb, A 10%, B)
function colour(value, all) {
  const name = value.match(/^var\(--([\w-]+)\)$/);
  if (name) {
    assert.ok(all[name[1]], `nothing sets --${name[1]}`);
    return colour(all[name[1]], all);
  }
  const mix = value.match(/^color-mix\(in srgb, (\S+) ([\d.]+)%, (\S+)\)$/);
  if (mix) return blend(colour(mix[1], all), mix[2] / 100, colour(mix[3], all));
  assert.match(value, /^#[0-9a-f]{6}$/, `cannot work out ${value}`);
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
}
const blend = (a, share, b) => a.map((c, i) => c * share + b[i] * (1 - share));

// How far apart two colours are in brightness, from 1 (the same) to 21 (black
// on white). 4.5 is the accepted least for ordinary text.
const brightness = (rgb) => {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function contrast(a, b) {
  const [low, high] = [brightness(a), brightness(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const LIGHT = valuesIn('"white with a tenth of blue in it". */\n:root');
const DARK = { ...LIGHT, ...valuesIn(':root[data-theme="dark"]') };

// Runs `check` for each of the six colours, in light and in dark. It is given
// a function that looks a colour up by name, as it would be on that page.
function everyLook(check) {
  for (const [key, , light, dark] of open().look.colours) {
    const own = valuesIn(`[data-colour="${key}"]`);
    for (const [theme, set, page] of [['light', LIGHT, light], ['dark', DARK, dark]]) {
      check(`${key}, ${theme}`, (name) => colour(`var(--${name})`, { ...set, ...own }), page);
    }
  }
}

test('the page tints in look.js are the ones in styles.css', () => {
  everyLook((look, get, page) => assert.deepEqual(get('bg'), colour(page, {}), look));
  const teal = open({ saved: { 'volvo-logbook:theme': 'dark', 'volvo-logbook:colour': 'teal' } });
  assert.equal(teal.meta.content, '#141a1d');
});

test('words are readable in every colour, light and dark', () => {
  everyLook((look, get) => {
    const readable = (words, behind, what, least = 4.5) => {
      const ratio = contrast(words, behind);
      assert.ok(ratio >= least, `${look}: ${what} has a contrast of only ${ratio.toFixed(2)}`);
    };
    // Ordinary, quiet and tappable words, on the page, a card and a box.
    for (const words of ['text', 'muted', 'link']) {
      for (const behind of ['bg', 'surface', 'field']) readable(get(words), get(behind), `${words} on ${behind}`);
    }
    readable(get('accent-text'), get('accent'), 'words on the main button');
    readable(get('on-container'), get('container'), 'words on a big card or quiet button');
    readable(get('undo-text'), get('undo'), 'the Undo bar');
    readable(get('undo-link'), get('undo'), 'the word Undo');
    // Status colours, as words and as a small label on a wash of themselves.
    for (const status of ['overdue', 'soon', 'fine', 'unknown']) {
      readable(get(status), get('surface'), `${status} on a card`);
      readable(get(status), get('bg'), `${status} on the page`);
      readable(get(status), blend(get(status), 0.12, get('surface')), `the ${status} label`);
    }
    readable(get('overdue'), get('danger'), 'red on a red card');
    readable(get('muted'), get('danger'), 'quiet words on a red card');
    readable(get('surface'), get('overdue'), 'the solid red label');
  });
});

test('the page reads look.js before it reads its styles or anything else is drawn', () => {
  const page = read('index.html');
  const at = page.indexOf('<script src="js/look.js"></script>');
  assert.ok(at > page.indexOf('name="theme-color"'));
  assert.ok(at > 0 && at < page.indexOf('href="styles.css"'));
});
