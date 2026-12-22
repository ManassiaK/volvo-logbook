// Tests for js/cloud.js: automatic sync, against a pretend GitHub
// (helpers/github.js) and pretend devices (helpers/database.js). The merge
// rules themselves are tested in sync.test.js. A real token is still for the
// owner to try.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { database } from './helpers/database.js';
import './helpers/page.js';
import { github, gist } from './helpers/github.js';
import { save, get, getAll, remove, getSetting, setSetting } from '../js/db.js';
import { turnOn, turnOff, syncNow, cloudStatus } from '../js/cloud.js';

const FILE = 'volvo-logbook-sync.json';
const TOKEN = 'ghp_made_up_for_this_test';
const cloudFile = () => JSON.parse(github.gists[0].files[FILE].content);

beforeEach(async () => {
  github.reset();
  database.wipe();
  await turnOff(); // forgets what was last read
  database.wipe();
  console.error = () => {}; // some tests break things on purpose
});

/** Does something on a named device. Each has its own database. */
async function on(device, work) {
  database.use(device);
  return work();
}

test('nothing is sent anywhere until sync has been turned on', async () => {
  await save('fillups', { id: 'a' });
  assert.deepEqual(await syncNow(), { ok: false, off: true, received: false });
  assert.deepEqual(github.requests, []);
});

test('the first device makes a secret file, and the second finds it and gets everything', async () => {
  await on('phone', async () => {
    await save('fillups', { id: 'a', odometer: 1000 });
    assert.deepEqual(await turnOn(`  ${TOKEN}\n`), { ok: true, received: false });
  });
  const made = github.sent.find((sent) => sent.request === 'POST /gists');
  assert.equal(made.body.public, false);
  assert.equal(made.headers.Authorization, `Bearer ${TOKEN}`);

  await on('desktop', async () => {
    await save('fillups', { id: 'b', odometer: 2000 });
    assert.deepEqual(await turnOn(TOKEN), { ok: true, received: true });
    assert.deepEqual((await getAll('fillups')).map((f) => f.id).sort(), ['a', 'b']);
  });
  await on('phone', async () => {
    assert.equal((await syncNow()).received, true);
    assert.deepEqual((await getAll('fillups')).map((f) => f.id).sort(), ['a', 'b']);
  });
  assert.equal(github.gists.length, 1);
});

test('a deletion travels, and a sync with no news only reads', async () => {
  await on('phone', async () => { await save('fillups', { id: 'a' }); await turnOn(TOKEN); });
  await on('desktop', async () => { await turnOn(TOKEN); await remove('fillups', 'a'); await syncNow(); });
  await on('phone', async () => {
    await syncNow();
    assert.deepEqual(await getAll('fillups'), []);
    github.requests = [];
    assert.deepEqual(await syncNow(), { ok: true, received: false });
    assert.deepEqual(github.requests, [`GET /gists/${github.gists[0].id}`]);
  });
});

test('the token, photos, papers and this device\'s own settings never leave it', async () => {
  await save('photos', { id: 'p', blob: new Blob(['picture-bytes'], { type: 'image/jpeg' }) });
  await save('carDetails', { id: 'papers', vin: 'TESTVIN' });
  await save('carDetails', { id: 'facts', pressureFront: '38' });
  await setSetting('local:sounds', false);
  await turnOn(TOKEN);
  const text = JSON.stringify(github.gists);
  for (const secret of [TOKEN, 'TESTVIN', 'picture-bytes', 'local:']) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(cloudFile().stores.photos, []);
  assert.deepEqual(cloudFile().stores.carDetails.map((record) => record.id), ['facts']);
});

test('an unchanged file is not downloaded again', async () => {
  await turnOn(TOKEN);
  await syncNow(); // reads it, and remembers GitHub's tag for it
  await syncNow();
  const { headers } = github.sent.at(-1);
  assert.match(headers['If-None-Match'], /^"g/);
  // And after a change on the other side it is read afresh.
  const file = cloudFile();
  file.stores.fillups.push({ id: 'theirs', updatedAt: '2026-01-01T00:00:00.000Z', deletedAt: null });
  github.gists[0].files[FILE].content = JSON.stringify(file);
  github.gists[0].edition += 1;
  assert.equal((await syncNow()).received, true);
  assert.ok(await get('fillups', 'theirs'));
});

test('a file too long for one answer is fetched whole', async () => {
  await on('phone', async () => { await save('fillups', { id: 'a' }); await turnOn(TOKEN); });
  github.cutShort = true;
  await on('desktop', async () => {
    assert.equal((await turnOn(TOKEN)).ok, true);
    assert.ok(await get('fillups', 'a'));
    github.answer = (request) => (request.startsWith('GET /raw') ? 500 : undefined);
    github.gists[0].edition += 1;
    assert.match((await syncNow()).error, /500/); // an error page is not taken for the logbook
  });
});

test('no signal is not an error, and the next sync catches up', async () => {
  await turnOn(TOKEN);
  await save('fillups', { id: 'a' });
  github.answer = () => 'offline';
  assert.deepEqual(await syncNow(), { ok: false, offline: true, received: false });
  assert.equal((await cloudStatus()).problem, null);
  github.answer = null;
  assert.equal((await syncNow()).ok, true);
  assert.deepEqual(cloudFile().stores.fillups.map((f) => f.id), ['a']);
});

test('a token GitHub refuses is not kept, but one that expires later stays, with a message', async () => {
  github.answer = () => 401;
  const refused = await turnOn(TOKEN);
  assert.match(refused.error, /refused the token/);
  assert.equal(await getSetting('local:cloudToken'), null);
  github.answer = () => 403;
  assert.match((await turnOn(TOKEN)).error, /"gist" permission/);
  assert.equal((await cloudStatus()).on, false);

  github.answer = null;
  await turnOn(TOKEN);
  github.answer = () => 401;
  await syncNow();
  const status = await cloudStatus();
  assert.equal(status.on, true);
  assert.match(status.problem, /expired/);
  github.answer = null;
  await syncNow();
  assert.equal((await cloudStatus()).problem, null); // and it clears by itself
});

test('something that is not a token is turned away without asking GitHub', async () => {
  for (const pasted of ['', 'two words', 'token\u200b']) assert.equal((await turnOn(pasted)).refused, true);
  assert.deepEqual(github.requests, []);
  assert.equal(await getSetting('local:cloudToken'), null);
});

test('turning it off erases the token and leaves the file on GitHub', async () => {
  await turnOn(TOKEN);
  await turnOff();
  assert.ok(!JSON.stringify(database.records('settings')).includes(TOKEN));
  assert.equal((await cloudStatus()).on, false);
  assert.equal(github.gists.length, 1);
});

test('a file on GitHub that makes no sense is left alone, and nothing here changes', async () => {
  github.gists = [gist({ [FILE]: { content: 'not a logbook' } })];
  await save('fillups', { id: 'a' });
  assert.match((await turnOn(TOKEN)).error, /could not be read/);
  assert.equal(github.gists[0].files[FILE].content, 'not a logbook');
  assert.equal((await getAll('fillups')).length, 1);
});

test('if the file is deleted on GitHub, the devices settle on one new one between them', async () => {
  await on('phone', async () => { await save('fillups', { id: 'a' }); await turnOn(TOKEN); });
  await on('desktop', () => turnOn(TOKEN));
  github.gists = [];
  await on('phone', async () => assert.equal((await syncNow()).ok, true));
  await on('desktop', async () => assert.equal((await syncNow()).ok, true));
  assert.equal(github.gists.length, 1);
  assert.deepEqual(cloudFile().stores.fillups.map((f) => f.id), ['a']);
});

test('syncs asked for during a sync become one more run, not many', async () => {
  await turnOn(TOKEN);
  github.requests = [];
  const answers = await Promise.all([syncNow(), syncNow(), syncNow()]);
  assert.ok(answers.every((answer) => answer.ok));
  assert.equal(github.requests.length, 2); // each run is one look at the file
});

test('an entry saved while a sync is under way survives it, and goes up with it', async () => {
  await on('phone', async () => { await save('fillups', { id: 'a', v: 'old' }); await turnOn(TOKEN); });
  await on('desktop', async () => {
    await turnOn(TOKEN);
    await save('fillups', { ...(await get('fillups', 'a')), v: 'from the desktop' });
    await syncNow();
  });
  await on('phone', async () => {
    // Saved here just as the file is being fetched.
    let typed = false;
    github.answer = async (request) => {
      if (typed || !request.startsWith('GET /gists/')) return;
      typed = true;
      await save('fillups', { id: 'b', v: 'typed just now' });
    };
    await syncNow();
    assert.equal((await get('fillups', 'a')).v, 'from the desktop');
    assert.equal((await get('fillups', 'b')).v, 'typed just now');
  });
  assert.deepEqual(cloudFile().stores.fillups.map((f) => f.v), ['from the desktop', 'typed just now']);
});

test('a good sync counts as a backup; a failed one does not', async () => {
  github.answer = () => 'offline';
  await setSetting('local:cloudToken', TOKEN);
  await syncNow();
  assert.equal(await getSetting('local:lastBackupAt'), null);
  github.answer = null;
  await syncNow();
  assert.ok(await getSetting('local:lastBackupAt'));
  assert.equal(await getSetting('local:lastExportAt'), null); // photos are not in it
});
