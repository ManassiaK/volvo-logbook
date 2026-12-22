// A tiny web server for development only. Run it with:  npm start
// Then open http://localhost:8000 in a browser.
//
// Why it exists: browsers refuse to load JavaScript modules (and, later, the
// service worker) from a file opened by double-clicking. They need a real
// http:// address. This serves the project folder at one, using nothing but
// what ships with Node. It is not part of the app. The tests that open the app
// in a browser use it too (tests/helpers/phone.js).

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

// Tells the browser what kind of file it is receiving.
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.ics': 'text/calendar',
};

async function answer(req, res) {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';

    // Never serve anything outside the project folder.
    const file = normalize(join(ROOT, path));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
      // Always send the newest file, so edits show up on refresh.
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
}

/** Starts one at a port, or at any free one for 0. Gives its address, and a way to stop it. */
export const serve = (port) => new Promise((ready, failed) => {
  const server = createServer(answer);
  server.once('error', failed);
  server.listen(port, () => ready({
    address: `http://localhost:${server.address().port}`,
    stop: () => { server.closeAllConnections(); server.close(); },
  }));
});

// Only when run by hand, not when a test borrows it.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { address } = await serve(Number(process.env.PORT) || 8000);
  console.log(`Volvo Logbook running at ${address}`);
}
