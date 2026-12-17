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
