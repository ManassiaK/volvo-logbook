// Tests for js/backup.js: a backup brings everything back, and Send and Receive
// lose nothing. The shape of the file is tested in export.test.js.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { database } from './helpers/database.js';
import { browser, forget } from './helpers/page.js';
import './helpers/github.js'; // for reading photos back, which the browser does with fetch()
import { STORES, save, get, getAll, remove, getSetting, setSetting } from '../js/db.js';
import {
  exportEverything, exportFillupsCsv, exportServicesCsv, checkBackupFile, restoreBackup, sendSync, receiveSync,
} from '../js/backup.js';
import { toDateField } from '../js/format.js';

beforeEach(() => { database.wipe(); forget(); });

const picture = () => new Blob(['picture'], { type: 'image/jpeg' });
const everything = () => Object.fromEntries(STORES.map((name) => [name, database.records(name)]));
const fileOf = (text) => new Blob([text]);

async function fillLogbook() {
  await save('fillups', { id: 'f', date: '2026-01-02T12:00:00.000Z', odometer: 1000, gallons: 10, totalCost: 30, photoId: 'p' });
  await save('fillups', { id: 'gone', date: '2026-01-01T12:00:00.000Z', odometer: 900, gallons: 10, totalCost: 30 });
  await remove('fillups', 'gone');
  await save('services', { id: 's', date: '2026-01-03T12:00:00.000Z', title: 'Oil', cost: 80 });
  await save('photos', { id: 'p', blob: picture(), linkedTo: { store: 'fillups', id: 'f' } });
  await save('carDetails', { id: 'papers', vin: 'TESTVIN' });
  await setSetting('setupDone', true);
  await setSetting('local:cloudToken', 'made-up-token');
}

test('a backup brings back every record, deleted ones and pictures included', async () => {
  await fillLogbook();
  const before = everything();
  await exportEverything();
  const [{ name, blob }] = browser.downloads;
  assert.equal(name, `volvo-logbook-backup-${toDateField(new Date())}.json`);

  database.wipe();
  const backup = await checkBackupFile(blob);
  assert.equal(backup.ok, true);
  assert.deepEqual(await getAll('fillups'), []); // checking changes nothing
  await restoreBackup(backup);
  const after = everything();
  for (const store of ['fillups', 'services', 'carDetails']) assert.deepEqual(after[store], before[store], store);
  assert.equal(await (await get('photos', 'p')).blob.text(), 'picture');
  assert.equal(await getSetting('setupDone'), true);
});

test('the access token is never written to a file', async () => {
  await fillLogbook();
  await exportEverything();
  await sendSync({ includePhotos: true });
  assert.equal(browser.downloads.length, 2);
  for (const { blob } of browser.downloads) assert.doesNotMatch(await blob.text(), /made-up-token|local:/);
});

test('restoring keeps this device\'s own settings and ignores any in the file', async () => {
  await setSetting('local:sounds', false);
  const backup = { stores: Object.fromEntries(STORES.map((name) => [name, []])) };
  backup.stores.settings = [{ key: 'local:sounds', value: 'theirs' }, { key: 'setupDone', value: true }];
  await restoreBackup(backup);
  assert.equal(await getSetting('local:sounds'), false);
  assert.equal(await getSetting('setupDone'), true);
  // An old backup without a car or a schedule gets them again.
  assert.equal((await getAll('vehicles')).length, 1);
  assert.ok((await getAll('scheduleItems')).length > 0);
});

test('a restore that cannot be saved leaves the logbook as it was', async () => {
  await fillLogbook();
  await exportEverything();
  const backup = await checkBackupFile(browser.downloads[0].blob);
  await save('fillups', { id: 'since', odometer: 5 });
  const before = everything();
  database.failOn = (store) => store === 'services';
  await assert.rejects(restoreBackup(backup));
  assert.deepEqual(everything().fillups, before.fillups);
});

test('a file that is no backup, or cannot be opened, is turned away in words', async () => {
  assert.equal((await checkBackupFile(fileOf('hello'))).ok, false);
  const unreadable = { text: async () => { throw new Error('gone'); } };
  assert.match((await checkBackupFile(unreadable)).error, /could not be opened/);
  assert.equal((await receiveSync(fileOf('hello'))).ok, false);
});

test('Send takes the papers along, and photos only when asked', async () => {
  await fillLogbook();
  await sendSync();
  await sendSync({ includePhotos: true });
  const [plain, whole] = await Promise.all(browser.downloads.map(async ({ blob }) => JSON.parse(await blob.text())));
  assert.equal(plain.kind, 'sync');
  assert.equal(plain.stores.carDetails[0].vin, 'TESTVIN');
  assert.deepEqual([plain.stores.photos.length, whole.stores.photos.length], [0, 1]);
});

test('only a copy with the photos in it counts as a copy of the photos', async () => {
  await sendSync();
  assert.ok(await getSetting('local:lastBackupAt'));
  assert.equal(await getSetting('local:lastExportAt'), null);
  await sendSync({ includePhotos: true });
  assert.ok(await getSetting('local:lastExportAt'));
  await setSetting('local:lastExportAt', null);
  await exportEverything();
  assert.ok(await getSetting('local:lastExportAt'));
});

test('Send uses the share sheet if it takes the file, and closing the sheet sends nothing', async () => {
  browser.canShare = ({ files }) => files[0].name.endsWith('.txt'); // some browsers refuse .json
  assert.equal(await sendSync(), 'shared');
  assert.match(browser.shared[0].files[0].name, /\.txt$/);

  database.wipe();
  browser.share = async () => { throw Object.assign(new Error('closed'), { name: 'AbortError' }); };
  assert.equal(await sendSync(), 'cancelled');
  assert.equal(await getSetting('local:lastBackupAt'), null); // no copy was made
  browser.share = async () => { throw new Error('not allowed'); };
  assert.equal(await sendSync(), 'downloaded');
  assert.equal(browser.downloads.length, 1);
});

test('Receive adds what is new, says what it did, and removes nothing', async () => {
  await fillLogbook();
  await sendSync({ includePhotos: true });
  const [{ blob }] = browser.downloads;
  database.use('desktop');
  await save('fillups', { id: 'mine', odometer: 5 });
  const result = await receiveSync(blob);
  assert.equal(result.ok, true);
  assert.match(result.summary, /^1 fill-up added, 1 service added, .*1 photo added\.$/);
  assert.deepEqual((await getAll('fillups')).map((f) => f.id).sort(), ['f', 'mine']);
  assert.match((await receiveSync(blob)).summary, /Nothing new/);
});

test('the spreadsheets hold live records only', async () => {
  await fillLogbook();
  await exportFillupsCsv();
  await exportServicesCsv();
  const [fillups, services] = await Promise.all(browser.downloads.map(({ blob }) => blob.text()));
  assert.match(fillups, /,1000,/);
  assert.doesNotMatch(fillups, /,900,/);
  assert.match(services, /Oil/);
});
