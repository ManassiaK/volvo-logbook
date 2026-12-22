// Guards the offline file list in sw.js. If a file the app needs is missing
// from that list, the app would break with no signal, and nobody would
// notice until they were standing at a pump.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const list = (dir) => readdirSync(new URL(dir, root), { withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => `${dir}${entry.name}`);

// Pull the quoted names out of "const FILES = [ ... ];"
const listed = [...read('sw.js').match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)]
  .map((m) => m[1]);

test('every app file is in the offline list', () => {
  const needed = [
    'index.html', 'styles.css', 'manifest.webmanifest',
    ...list('icons/'), ...list('js/'), ...list('js/screens/'),
    ...list('fonts/').filter((file) => file.endsWith('.woff2')),
  ];
  const missing = needed.filter((file) => !listed.includes(file));
  assert.deepEqual(missing, [], 'add these to FILES in sw.js');
});

test('the offline list has no files that do not exist', () => {
  for (const file of listed) {
    if (file === './') continue; // the folder itself, which serves index.html
    assert.doesNotThrow(() => read(file), `sw.js lists ${file}, which is not in the project`);
  }
});

test('the saved-files name in sw.js carries the current version number', async () => {
  const { VERSION } = await import('../js/version.js');
  assert.match(read('sw.js'), new RegExp(`const CACHE = 'volvo-logbook-v${VERSION}';`),
    'VERSION in js/version.js and CACHE in sw.js must be raised together');
});

test('the launch screens index.html points at exist and are the size their names say', () => {
  const links = [...read('index.html').matchAll(/rel="apple-touch-startup-image" href="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(links.length >= 2, 'expected a light and a dark launch screen');
  for (const href of links) {
    const file = readFileSync(new URL(href, root));
    // A PNG file states its width and height in bytes 16 to 23.
    const [, width, height] = href.match(/launch-(\d+)x(\d+)/).map(Number);
    assert.equal(file.readUInt32BE(16), width, `${href} width`);
    assert.equal(file.readUInt32BE(20), height, `${href} height`);
  }
});

test('the manifest only points at icons that exist', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  for (const icon of manifest.icons) assert.doesNotThrow(() => readFileSync(new URL(icon.src, root)));
});

// ---------- answering from the saved files ----------

// Runs the real sw.js against a pretend browser: a set of saved files, and a
// web server whose files can change or go out of reach.
async function pretendPhone(saved, server) {
  const handlers = {};
  const cache = {
    match: async (request) => saved.get(request.url),
    put: async (request, response) => { saved.set(request.url, response); },
  };
  const sandbox = {
    URL, Promise,
    self: { location: new URL('https://example.com/sw.js'), addEventListener: (name, run) => { handlers[name] = run; } },
    caches: { open: async () => cache },
    fetch: async (request) => {
      if (!server.has(request.url)) throw new TypeError('no signal');
      const body = server.get(request.url);
      return { ok: true, body, clone: () => ({ ok: true, body }) };
    },
  };
  const { runInNewContext } = await import('node:vm');
  runInNewContext(read('sw.js'), sandbox);
  return async (url) => {
    const waits = [];
    let answer;
    handlers.fetch({
      request: { url, method: 'GET' },
      respondWith: (promise) => { answer = promise; },
      waitUntil: (promise) => waits.push(promise),
    });
    const response = await answer;
    await Promise.all(waits);
    return response.body;
  };
}

test('a signal that drops part-way through an update never mixes old files with new', async () => {
  const [a, b] = ['https://example.com/js/a.js', 'https://example.com/js/b.js'];
  const saved = new Map([[a, { body: 'old a' }], [b, { body: 'old b' }]]);
  const open = await pretendPhone(saved, new Map([[a, 'new a']])); // a.js got through, b.js did not
  assert.deepEqual([await open(a), await open(b)], ['old a', 'old b']);
  assert.deepEqual([await open(a), await open(b)], ['old a', 'old b'], 'the next time the app is opened');
});

test('a file that is not saved still comes from the network', async () => {
  const url = 'https://example.com/js/a.js';
  const open = await pretendPhone(new Map(), new Map([[url, 'a']]));
  assert.equal(await open(url), 'a');
});
