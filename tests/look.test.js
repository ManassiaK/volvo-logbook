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

// The values set between the brackets of one rule in styles.css.
function valuesIn(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `styles.css has no rule for ${selector}`);
  const body = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/g)].map((m) => [m[1], m[2]]));
}

// How far apart two colours are in brightness, from 1 (the same) to 21 (black
// on white). 4.5 is the accepted least for ordinary text.
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const brightness = (rgb) => {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function contrast(a, b) {
  const [low, high] = [brightness(a), brightness(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}
// What you see when `top` is laid over `under` at part strength.
const wash = (top, strength, under) => parts(top).map((c, i) => c * strength + parts(under)[i] * (1 - strength));

const light = valuesIn('/* Light. */\n:root');
const dark = valuesIn(':root[data-theme="dark"]');

test('the page colour in look.js is the one in styles.css', () => {
  for (const [theme, saved] of [[light, 'light'], [dark, 'dark']]) {
    const { meta } = open({ saved: { 'volvo-logbook:theme': saved } });
    assert.equal(meta.content, theme.bg);
  }
});

test('words are readable in every colour, light and dark', () => {
  const readable = (what, a, b) => {
    const ratio = contrast(a, b);
    assert.ok(ratio >= 4.5, `${what}: contrast is only ${ratio.toFixed(2)}`);
  };
  const white = parts('#ffffff');
  for (const [key] of open().look.colours) {
    const c = valuesIn(`[data-colour="${key}"]`);
    assert.equal(Object.keys(c).length, 8, `${key} has all its shades`);
    readable(`${key}: white on a light-mode button`, white, parts(c['accent-light']));
    readable(`${key}: white on a dark-mode button`, white, parts(c['accent-dark']));
    readable(`${key}: link on its wash, light`, parts(c['accent-light']), wash(c['accent-light'], 0.1, light.bg));
    readable(`${key}: link on its wash, dark`, parts(c['link-dark']), wash(c['link-dark'], 0.16, dark.surface));
    readable(`${key}: Undo, light`, parts(c['link-dark']), parts(light.undo));
    readable(`${key}: Undo, dark`, parts(c['link-dark']), parts(dark.undo));
    readable(`${key}: small words on the big card`, wash('#ffffff', 0.7, c['hero-1']), parts(c['hero-1']));
  }
});

test('the page reads look.js before it reads its styles or anything else is drawn', () => {
  const page = read('index.html');
  const at = page.indexOf('<script src="js/look.js"></script>');
  assert.ok(at > page.indexOf('name="theme-color"'));
  assert.ok(at > 0 && at < page.indexOf('href="styles.css"'));
});
