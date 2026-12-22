// Tests for sw.js, which opens the app with no signal. First its list of files:
// if one the app needs is missing, the app would break offline, and nobody
// would notice until they were standing at a pump. Then how it answers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { VERSION } from '../js/version.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const list = (dir) => readdirSync(new URL(dir, root), { withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => `${dir}${entry.name}`);

const CURRENT = `volvo-logbook-v${VERSION}`; // what the saved set of this version is called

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

test('the saved-files name in sw.js carries the current version number', () => {
  assert.ok(read('sw.js').includes(`const CACHE = '${CURRENT}';`),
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

// Runs the real sw.js against a pretend browser. `sets` holds the saved sets of
// files (name -> address -> body), and `server` the files on the web, which can
// change or go out of reach.
function pretendPhone({ sets, server, at = 'https://example.com/' }) {
  const handlers = {};
  const reach = (request) => {
    if (!server.has(request.url)) throw new TypeError('no signal');
    const body = server.get(request.url);
    return { ok: true, body, clone: () => ({ ok: true, body }) };
  };
  const open = async (name) => {
    if (!sets.has(name)) sets.set(name, new Map());
    const saved = sets.get(name);
    return {
      match: async (request) => (saved.has(request.url) ? { body: saved.get(request.url) } : undefined),
      put: async (request, response) => { saved.set(request.url, response.body); },
      // The browser's own rule: every file, or none of them.
      addAll: async (requests) => {
        const got = requests.map((request) => [request.url, reach(request).body]);
        for (const [url, body] of got) saved.set(url, body);
      },
    };
  };
  runInNewContext(read('sw.js'), {
    URL, Promise,
    Request: class { constructor(file) { this.url = new URL(file, at).href; } },
    self: {
      location: new URL('sw.js', at), addEventListener: (name, run) => { handlers[name] = run; },
      skipWaiting() {}, clients: { claim() {} },
    },
    caches: { open, keys: async () => [...sets.keys()], delete: async (name) => sets.delete(name) },
    fetch: async (request) => reach(request),
  });
  /** Runs one of the script's stages, and waits for all it said to wait for. */
  const run = async (stage) => {
    const waits = [];
    handlers[stage]({ waitUntil: (promise) => waits.push(promise) });
    await Promise.all(waits);
  };
  /** Asks for a file as the page would. Undefined if the script leaves it to the browser. */
  const ask = async (url, method = 'GET') => {
    let answer;
    handlers.fetch({ request: { url, method }, respondWith: (promise) => { answer = promise; } });
    return (await answer)?.body;
  };
  return { run, ask };
}

const [A, B] = ['https://example.com/js/a.js', 'https://example.com/js/b.js'];

test('a signal that drops part-way through an update never mixes old files with new', async () => {
  const sets = new Map([[CURRENT, new Map([[A, 'old a'], [B, 'old b']])]]);
  const { ask } = pretendPhone({ sets, server: new Map([[A, 'new a']]) }); // a.js got through, b.js did not
  assert.deepEqual([await ask(A), await ask(B)], ['old a', 'old b']);
  assert.deepEqual([await ask(A), await ask(B)], ['old a', 'old b'], 'the next time the app is opened');
});

test('a file that is not saved still comes from the network', async () => {
  const { ask } = pretendPhone({ sets: new Map(), server: new Map([[A, 'a']]) });
  assert.equal(await ask(A), 'a');
});

test('installing saves every file, or, if one cannot be fetched, none at all', async () => {
  const server = new Map(listed.map((file) => [new URL(file, 'https://example.com/').href, file]));
  const sets = new Map();
  await pretendPhone({ sets, server }).run('install');
  assert.equal(sets.get(CURRENT).size, listed.length);

  const short = new Map();
  server.delete('https://example.com/js/calc.js');
  await assert.rejects(pretendPhone({ sets: short, server }).run('install'), /no signal/);
  assert.equal(short.get(CURRENT).size, 0);
});

test('taking over clears this app\'s older files, and leaves other apps\' alone', async () => {
  const sets = new Map(['volvo-logbook-v1', CURRENT, 'another-app-v1'].map((name) => [name, new Map()]));
  await pretendPhone({ sets, server: new Map() }).run('activate');
  assert.deepEqual([...sets.keys()], [CURRENT, 'another-app-v1']);
});

test('requests to other sites, and anything sent rather than fetched, are not its business', async () => {
  const { ask } = pretendPhone({ sets: new Map(), server: new Map([[A, 'a']]) });
  assert.equal(await ask('https://api.github.com/gists'), undefined);
  assert.equal(await ask(A, 'POST'), undefined);
});

test('on the development computer an edit shows at once, and the saved copy is for when the server is off', async () => {
  const at = 'http://localhost:8000/';
  const file = `${at}js/a.js`;
  const server = new Map([[file, 'edited']]);
  const { ask } = pretendPhone({ sets: new Map([[CURRENT, new Map([[file, 'old']])]]), server, at });
  assert.equal(await ask(file), 'edited');
  server.clear();
  assert.equal(await ask(file), 'edited');
});
