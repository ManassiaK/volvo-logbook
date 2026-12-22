// sw.js: the service worker. This is what makes the app open with no signal.
//
// A service worker is a small script the browser keeps running in the
// background for this site. Every time the app asks for one of its own files
// (the page, the styles, the JavaScript), the request passes through here
// first, and this script can answer from a saved copy instead of the network.
//
// It only ever handles the app's own files. Your logbook data is not stored
// here; that lives in the database (see js/db.js), and only automatic sync
// (js/cloud.js) ever sends it anywhere.

const CACHE = 'volvo-logbook-v35';

// Every file the app needs to run. tests/sw.test.js fails if a file is added
// to the project and forgotten here, because a missing file would mean a
// broken app at the pump.
const FILES = [
  './',
  'index.html',
  'styles.css',
  'fonts/google-sans-flex.woff2',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/launch-1320x2868.png',
  'icons/launch-1320x2868-dark.png',
  'js/addmenu.js',
  'js/app.js',
  'js/backup.js',
  'js/badges.js',
  'js/calc.js',
  'js/cardetails.js',
  'js/charts.js',
  'js/cloud.js',
  'js/db.js',
  'js/drawings.js',
  'js/exportformat.js',
  'js/format.js',
  'js/gestures.js',
  'js/grow.js',
  'js/haptics.js',
  'js/history.js',
  'js/icons.js',
  'js/ics.js',
  'js/insightrows.js',
  'js/insights.js',
  'js/jobs.js',
  'js/keyboard.js',
  'js/look.js',
  'js/ripple.js',
  'js/maintenance.js',
  'js/nav.js',
  'js/news.js',
  'js/odometer.js',
  'js/photos.js',
  'js/ranges.js',
  'js/refresh.js',
  'js/schedule.js',
  'js/sheet.js',
  'js/sound.js',
  'js/swipe.js',
  'js/sync.js',
  'js/ui.js',
  'js/title.js',
  'js/undo.js',
  'js/version.js',
  'js/screens/car.js',
  'js/screens/chart.js',
  'js/screens/due.js',
  'js/screens/fillup.js',
  'js/screens/inbox.js',
  'js/screens/news.js',
  'js/screens/problem.js',
  'js/screens/reading.js',
  'js/screens/schedule.js',
  'js/screens/service.js',
  'js/screens/settings.js',
  'js/screens/setup.js',
  'js/screens/summary.js',
];

// While developing on this computer, always prefer fresh files so edits show
// up on refresh. Saved copies are still used if the dev server is stopped.
const DEVELOPING = ['localhost', '127.0.0.1'].includes(self.location.hostname);

// "install" runs once, the first time the app is opened: save every file.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

// "activate" runs when this version takes over: clear out any older saved set.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Only this app's own older sets: other apps at the same address
      // (any other app on the same github.io address) share the same storage.
      .then((names) => Promise.all(names
        .filter((n) => n.startsWith('volvo-logbook-') && n !== CACHE)
        .map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(DEVELOPING ? freshFirst(request) : savedFirst(request));
});

// The normal way, on the phone: answer from the saved copy, and never change
// it. A saved set is one version of the app, whole. An update arrives as a set
// of its own: each release has a new CACHE name, the browser notices that this
// script has changed, and "install" above saves every file or none of them.
//
// (It used to swap in newer files one at a time as they were asked for. If the
// signal dropped half way, that left some files from the old version and some
// from the new, and the app might not open at all.)
async function savedFirst(request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(request, { ignoreSearch: true })) ?? fetch(request);
}

// The development way: network first, saved copy only if the network fails.
async function freshFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const saved = await cache.match(request, { ignoreSearch: true });
    if (saved) return saved;
    throw err;
  }
}
