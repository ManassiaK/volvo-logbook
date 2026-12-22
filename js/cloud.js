// cloud.js: automatic sync through one secret file ("gist") on GitHub.
//
// "Secret" is GitHub's word for unlisted: the file cannot be found or
// searched for, but anyone who had its exact link could read it. It holds
// mileage and costs, nothing more personal than that.
//
// Each device does the same thing whenever it syncs:
//   1. fetch the shared file
//   2. merge it into this device (the same tested rules as Send/Receive)
//   3. if this device knows anything the file does not, write the file back
//
// Only logbook data goes into the file. Photos, the car's papers (VIN, plate,
// insurance) and device-only settings (including the access token itself)
// never do. If there is no signal the
// sync quietly does nothing and catches up next time.

import { STORES, getAll, getSetting, setSetting, putMany } from './db.js';
import { buildBackup, readBackup } from './exportformat.js';
import { mergeAll, syncStores, hasNews } from './sync.js';
import { LAST_BACKUP_KEY } from './backup.js';

const TOKEN_KEY = 'local:cloudToken';
const GIST_KEY = 'local:cloudGistId';
const LAST_SYNC_KEY = 'local:cloudLastSyncAt';
const FILE_NAME = 'volvo-logbook-sync.json';
const API = 'https://api.github.com';

// The last problem, in plain words, for Settings to show. Null when all is well.
let problem = null;

export async function cloudStatus() {
  return {
    on: Boolean(await getSetting(TOKEN_KEY)),
    lastSyncAt: await getSetting(LAST_SYNC_KEY),
    problem,
  };
}

/** Saves the token and tries a first sync. Returns the same as syncNow. */
export async function turnOn(token) {
  const pasted = token.trim();
  // A token is plain letters, digits and underscores. Anything else (an
  // invisible character that came along with the paste, say) cannot be sent
  // at all, which would look just like having no signal, for ever.
  if (!/^[\w.-]+$/.test(pasted)) {
    return { ok: false, refused: true, error: 'That does not look like an access token. Copy it again and paste only that.' };
  }
  await setSetting(TOKEN_KEY, pasted);
  const result = await syncNow();
  // A token GitHub refuses is no use; do not leave it switched on.
  if (result.refused || result.forbidden) await turnOff();
  return result;
}

/** Stops syncing on this device. The file on GitHub is left where it is. */
export async function turnOff() {
  // Overwritten with nothing, rather than marked deleted, so the token
  // itself is really gone from this device.
  for (const key of [TOKEN_KEY, GIST_KEY, LAST_SYNC_KEY]) await setSetting(key, null);
  problem = null;
  lastRead = null;
}

class CloudError extends Error {}

// How long to wait for GitHub, in thousandths of a second. Without a limit, a
// request that never gets an answer would hold up every sync after it.
const PATIENCE = 60000;

// Reads what GitHub sent, as 'json' or 'text'. The signal can drop between the
// start of an answer and its end, and that is no more of a problem than having
// no signal to begin with.
async function read(response, as) {
  try {
    return await response[as]();
  } catch (err) {
    if (err instanceof SyntaxError) throw err; // it all came, but it is not JSON
    throw new CloudError('offline');
  }
}

async function github(token, path, options = {}) {
  let response;
  try {
    response = await fetch(API + path, {
      ...options,
      cache: 'no-store',
      signal: AbortSignal.timeout?.(PATIENCE),
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new CloudError('offline');
  }
  if (response.status === 304 && options.allowUnchanged) return response;
  if (response.status === 401) throw new CloudError('refused');
  if (response.status === 403 || response.status === 404) throw new CloudError(`status ${response.status}`);
  if (!response.ok) throw new CloudError(`GitHub answered with an error (${response.status}).`);
  return response;
}

/** The id of the shared file, looking it up on GitHub the first time. */
async function findGist(token) {
  const known = await getSetting(GIST_KEY);
  if (known) return known;
  const list = await read(await github(token, '/gists?per_page=100'), 'json');
  const found = list.find((gist) => gist.files && gist.files[FILE_NAME]);
  if (found) await setSetting(GIST_KEY, found.id);
  return found ? found.id : null;
}

// The file as it was last read, and GitHub's tag for that version of it.
// Asking with the tag, GitHub answers "not changed" without sending the
// file again, which saves downloading the whole logbook on every sync.
// Kept only while the app is open.
let lastRead = null; // { id, etag, text }

async function readGist(token, id) {
  const known = lastRead && lastRead.id === id ? lastRead : null;
  const response = await github(token, `/gists/${id}`,
    known ? { allowUnchanged: true, headers: { 'If-None-Match': known.etag } } : {});
  if (response.status === 304) return known.text;
  const etag = response.headers.get('ETag');
  const text = await fileFrom(await read(response, 'json'));
  lastRead = etag ? { id, etag, text } : null;
  return text;
}

async function fileFrom(gist) {
  const file = gist.files && gist.files[FILE_NAME];
  if (!file) return null;
  // GitHub cuts long files short in this answer and gives a link to the rest.
  if (!file.truncated) return file.content;
  let rest;
  try {
    rest = await fetch(file.raw_url, { cache: 'no-store', signal: AbortSignal.timeout?.(PATIENCE) });
  } catch {
    throw new CloudError('offline');
  }
  // An error page is not the logbook. Stop here rather than try to read it.
  if (!rest.ok) throw new CloudError(`GitHub answered with an error (${rest.status}).`);
  return read(rest, 'text');
}

async function localStores() {
  const stores = {};
  for (const name of STORES) stores[name] = await getAll(name, { includeDeleted: true });
  return syncStores(stores); // no photos, no car papers, no device-only settings
}

let running = null;
let again = false;

/**
 * Syncs now. Safe to call as often as you like: calls made while one is
 * already under way are folded into one follow-up run.
 * Returns { ok, received } where `received` says whether anything new
 * arrived on this device, or { ok: false, offline | refused | error }.
 */
export function syncNow() {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let result;
    let received = false; // true if any of the runs brought something new
    let runs = 0;
    do {
      again = false;
      result = await syncOnce();
      received = received || Boolean(result.received);
      runs += 1;
      // A few runs in a row at most. Anything still waiting after that goes
      // with the next sync, rather than keeping this one going for ever.
    } while (again && result.ok && runs < 4);
    return { ...result, received };
  })().finally(() => { running = null; });
  return running;
}

async function syncOnce() {
  const token = await getSetting(TOKEN_KEY);
  if (!token) return { ok: false, off: true };
  try {
    let received = false;
    let id = await findGist(token);
    let remote = { stores: {} };

    if (id) {
      let text;
      try {
        text = await readGist(token, id);
      } catch (err) {
        if (err.message !== 'status 404') throw err;
        // The file was deleted on GitHub. The other device may have made a
        // new one already, so look for that before making another: two
        // files would leave each device syncing with only itself.
        const gone = id;
        await setSetting(GIST_KEY, null);
        id = await findGist(token);
        if (id === gone) { // GitHub's list has not caught up yet
          await setSetting(GIST_KEY, null);
          id = null;
        }
        text = id ? await readGist(token, id) : null;
      }
      if (text) {
        const incoming = readBackup(text, STORES);
        if (!incoming.ok) throw new CloudError(`The file on GitHub could not be read. ${incoming.error}`);
        remote = incoming;
        const before = await localStores();
        const { writes } = mergeAll(before, incoming.stores, STORES);
        if (hasNews(writes)) {
          // A save made on this device while the merge was being worked out
          // is not overwritten: that record is left for the next run.
          const { skipped } = await putMany(writes, { unlessChangedSince: before });
          if (skipped > 0) again = true;
          received = true;
        }
      }
    }

    // Does this device hold anything the file lacks? Only then write it back.
    const mine = await localStores();
    if (!id || hasNews(mergeAll(remote.stores, mine, STORES).writes)) {
      const content = JSON.stringify(buildBackup(mine, new Date(), 'sync'));
      const body = JSON.stringify({
        description: 'Volvo Logbook sync file (written by the app; do not edit)',
        public: false,
        files: { [FILE_NAME]: { content } },
      });
      if (id) {
        await github(token, `/gists/${id}`, { method: 'PATCH', body });
      } else {
        const made = await read(await github(token, '/gists', { method: 'POST', body }), 'json');
        await setSetting(GIST_KEY, made.id);
      }
      lastRead = null; // the file has changed, so the next read fetches it whole
    }

    const now = new Date().toISOString();
    await setSetting(LAST_SYNC_KEY, now);
    await setSetting(LAST_BACKUP_KEY, now); // a copy off this device counts as a backup
    problem = null;
    return { ok: true, received };
  } catch (err) {
    if (!(err instanceof CloudError)) console.error(err);
    if (err.message === 'offline') return { ok: false, offline: true }; // normal at the pump
    if (err.message === 'refused') {
      problem = 'GitHub refused the token. It may have been mistyped, cancelled or expired.';
      return { ok: false, refused: true, error: problem };
    }
    const forbidden = /^status 40[34]$/.test(err.message);
    problem = forbidden
      ? 'GitHub would not allow that. Check the token has the "gist" permission ticked.'
      : err.message || 'Sync failed.';
    return { ok: false, forbidden, error: problem };
  }
}
