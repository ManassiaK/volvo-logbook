// Tests for js/screens/: each screen draws, says the right things and saves
// what was typed. The page is a pretend one (helpers/page.js) with no looks at
// all, so a change to a screen still has to be tried in a browser as well.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { database } from './helpers/database.js';
import { open, press, type, tick, forget, fire, textOf, undoBar, browser } from './helpers/page.js';
import './helpers/github.js';
import { save, get, getAll, remove, setSetting, ensureVehicle } from '../js/db.js';
import { seedSchedule } from '../js/maintenance.js';
import { toDateField } from '../js/format.js';

const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const fillup = (id, days, odometer, extra = {}) => save('fillups',
  { id, date: ago(days), odometer, gallons: 10, totalCost: 35, isPartial: false, missedPrevious: false, ...extra });
const newest = async (store) => (await getAll(store)).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).at(-1);

beforeEach(async () => {
  database.wipe();
  forget();
  await ensureVehicle();
  await seedSchedule();
});

/** A logbook with some of everything in it. */
async function fillLogbook() {
  await fillup('f1', 400, 100000);
  for (let i = 0; i < 6; i++) await fillup(`t${i}`, 60 - i * 10, 110000 + i * 250);
  await fillup('part', 4, 111300, { gallons: 3, isPartial: true, photoId: 'pic' });
  await save('photos', { id: 'pic', takenAt: ago(4), linkedTo: { store: 'fillups', id: 'part' }, blob: new Blob(['x']) });
  await save('photos', { id: 'waiting', takenAt: ago(1), linkedTo: null, blob: new Blob(['x']) });
  await save('services', { id: 's1', date: ago(30), odometer: 110700, title: 'Front brakes', kind: 'repair', cost: 310, doneBy: 'shop', notes: 'Squeal' });
  await save('services', { id: 's2', date: ago(20), odometer: null, title: 'Wax', kind: 'other', cost: null, doneBy: null, notes: '' });
  await save('odometerReadings', { id: 'r1', date: ago(2), odometer: 111400 });
  await save('problems', { id: 'p1', title: 'Coolant leak', urgency: 'urgent', date: ago(3), notes: 'Left side' });
  await save('carDetails', { id: 'facts', pressureFront: '38' });
  await save('carDetails', { id: 'papers', vin: 'TESTVIN', insurerPhone: '555 0100' });
  const oil = await get('scheduleItems', 'sched-oil');
  await save('scheduleItems', { ...oil, historyUnknown: false, lastDoneDate: ago(500), lastDoneOdometer: 100500, calendarDate: ago(90), calendarRound: ago(500) });
  const wipers = await get('scheduleItems', 'sched-wipers');
  await save('scheduleItems', { ...wipers, historyUnknown: false, lastDoneDate: ago(345) });
  const belt = await get('scheduleItems', 'sched-timing-belt');
  await save('scheduleItems', { ...belt, historyUnknown: false, lastDoneDate: ago(200), lastDoneOdometer: 105000 });
}

// ---------- every screen ----------

const ADDRESSES = [
  'fillup', 'due', 'summary', 'settings', 'setup', 'schedule', 'schedule/new', 'service/new', 'service/done/sched-oil',
  'problem/new', 'car', 'car/edit', 'inbox', 'news', 'chart/mpg', 'chart/spending', 'chart/price',
  // These need an entry to show. In an empty logbook they say it is gone.
  'fillup/part', 'fillup/from/waiting', 'schedule/sched-oil', 'service/s1', 'service/s2', 'service/fix/p1', 'problem/p1', 'reading/r1',
];
// The address book in app.js, which cannot be loaded here: it needs the real page.
const inApp = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8')
  .match(/const SCREENS = \{([^}]+)\}/)[1].split(',').map((name) => name.trim());

test('every screen file is known to app.js, and is drawn by the tests below', () => {
  const files = readdirSync(new URL('../js/screens/', import.meta.url)).map((file) => file.replace('.js', '')).sort();
  assert.deepEqual([...inApp].sort(), files);
  assert.deepEqual([...new Set(ADDRESSES.map((address) => address.split('/')[0]))].sort(), files);
});

// Draws every screen and looks for the marks a mistake leaves.
async function sweep(which) {
  for (const address of ADDRESSES) {
    const screen = await open(address);
    const words = screen.text();
    assert.ok(words.length > 10, `${which}, ${address}: nothing on it`);
    assert.doesNotMatch(words, /\b(undefined|null|NaN|false|true|Infinity)\b|\[object|Invalid Date/, `${which}, ${address}`);
    assert.deepEqual(screen.problems(), [], `${which}, ${address}: opened with an error on it`);
    for (const link of screen.all('a[href^="#"]')) {
      const [name] = link.href.slice(1).split('/');
      assert.ok(inApp.includes(name), `${which}, ${address}: a link leads to ${link.href}`);
    }
    // The boxes and their labels belong together, so that a label can be tapped.
    for (const label of screen.all('label[for]')) {
      assert.ok(screen.box(label.getAttribute('for')), `${which}, ${address}: no box for "${textOf(label)}"`);
    }
  }
}
test('every screen draws with an empty logbook', () => sweep('empty'));
test('every screen draws with a full logbook', async () => { await fillLogbook(); await sweep('full'); });

test('something deleted says so, on every screen that opens one', async () => {
  await fillLogbook();
  for (const [store, id] of [['fillups', 'part'], ['services', 's1'], ['problems', 'p1'], ['odometerReadings', 'r1'], ['scheduleItems', 'sched-oil']]) {
    await remove(store, id);
  }
  for (const address of ['fillup/part', 'service/s1', 'problem/p1', 'service/fix/p1', 'reading/r1', 'schedule/sched-oil', 'service/done/sched-oil']) {
    const screen = await open(address);
    assert.match(screen.text(), /no longer here/, address);
    assert.equal(screen.find('form'), null, address);
  }
});

test('opening an entry and saving it untouched changes nothing about it', async () => {
  await fillLogbook();
  await fillup('vouched', 0, 112000, { missedPrevious: true });
  const forms = {
    fillups: ['fillup/t2', 'fillup/part', 'fillup/vouched'],
    services: ['service/s1', 'service/s2'],
    problems: ['problem/p1'],
    odometerReadings: ['reading/r1'],
    scheduleItems: ['schedule/sched-oil', 'schedule/sched-timing-belt', 'schedule/sched-winter-tyres'],
    carDetails: ['car/edit'],
  };
  for (const [store, addresses] of Object.entries(forms)) {
    const now = () => database.records(store).map(({ updatedAt, ...rest }) => rest);
    for (const address of addresses) {
      const before = now();
      const screen = await open(address);
      await screen.save();
      assert.deepEqual(screen.problems(), [], address);
      assert.ok(screen.wentTo, `${address}: not saved`);
      const after = now();
      for (const [i, record] of before.entries()) {
        // A field that was never there may be written down as blank or "no".
        for (const [key, value] of Object.entries(after[i])) {
          assert.deepEqual(value || null, record[key] || null, `${address}: ${key}`);
        }
      }
      assert.equal(after.length, before.length, address);
    }
  }
});

// ---------- Fill-up ----------

/** Fills in the three boxes and taps Save. */
async function logFillup(screen, odometer, gallons = '10', total = '35.00') {
  await type(screen.box('odometer'), odometer);
  await type(screen.box('gallons'), gallons);
  await type(screen.box('total'), total);
  await screen.save();
}

test('a fill-up is three numbers and Save, and the card shows its MPG', async () => {
  await fillup('a', 7, 1000);
  const screen = await open('fillup');
  assert.equal(screen.box('odometer').value, '1000'); // so only the last digits need changing
  assert.equal(document.activeElement, screen.box('odometer'));
  await logFillup(screen, '1,250', '10', '$35.00');
  const saved = await newest('fillups');
  assert.deepEqual([saved.odometer, saved.gallons, saved.totalCost], [1250, 10, 35]);
  assert.ok(Date.now() - Date.parse(saved.date) < 5000);
  assert.match(textOf(screen.find('.hero')), /Saved 25\.0 MPG \$3\.50\/gal/);
  assert.equal(screen.box('gallons').value, ''); // ready for the next
});

test('a fill-up with something missing is refused, and says what', async () => {
  const screen = await open('fillup');
  const refused = async (words) => {
    await screen.save();
    assert.deepEqual(screen.problems(), [words]);
    assert.deepEqual(await getAll('fillups'), []);
  };
  await refused('Enter the odometer reading.');
  await type(screen.box('odometer'), '1000');
  await refused('Enter the gallons.');
  await type(screen.box('gallons'), '10,5'); // a decimal comma, not 105 gallons
  await refused('Enter the gallons.');
  await type(screen.box('gallons'), '10.5');
  await refused('Enter the total paid.');
  assert.equal(document.activeElement, screen.box('total'));
});

test('odd figures are questioned but not stopped', async () => {
  await fillup('a', 7, 91320);
  const screen = await open('fillup');
  await type(screen.box('odometer'), '9132');
  assert.match(screen.text(), /lower than the last reading \(91,320\)/);
  await type(screen.box('gallons'), '35');
  await type(screen.box('total'), '10');
  assert.match(screen.text(), /That price looks unusual/);
  await screen.save();
  assert.equal((await getAll('fillups')).length, 2);
});

test('a free tank can be logged, and one with nothing in it cannot', async () => {
  const screen = await open('fillup');
  await logFillup(screen, '1000', '0', '0');
  assert.deepEqual(screen.problems(), ['Enter the gallons.']);
  await logFillup(screen, '1000', '10', '0');
  assert.equal((await newest('fillups')).totalCost, 0);
});

test('photos waiting in the inbox are mentioned on Fill-up', async () => {
  const waiting = (id) => save('photos', { id, takenAt: ago(1), linkedTo: null, blob: new Blob(['x']) });
  assert.equal((await open('fillup')).find('a[href="#inbox"]'), null);
  await waiting('a');
  assert.match((await open('fillup')).text(), /\b1 photo waiting in the inbox/);
  await waiting('b');
  assert.match((await open('fillup')).text(), /\b2 photos waiting in the inbox/);
});

test('a tank far above the usual is asked about, and either answer settles it', async () => {
  for (const [words, field, mpg] of [['No, it is right', 'nothingMissed', /50\.0/], ['Yes, I missed one', 'missedPrevious', /^(?!.*50\.0)/]]) {
    database.wipe();
    for (let i = 0; i < 5; i++) await fillup(`t${i}`, 50 - i * 7, 1000 + i * 250);
    const screen = await open('fillup');
    await logFillup(screen, '2500'); // 500 miles on 10 gallons
    assert.match(screen.text(), /Did you forget to log a fill-up\?.*50\.0 MPG/);
    await press(screen.button(words));
    assert.equal((await newest('fillups'))[field], true);
    assert.doesNotMatch(screen.text(), /Did you forget/);
    assert.match((await open('chart/mpg')).text(), mpg);
  }
});

test('an edit changes that fill-up only, keeps its exact time, and can be undone', async () => {
  await fillLogbook();
  const before = await get('fillups', 't2');
  const screen = await open('fillup/t2');
  assert.equal(screen.title, 'Edit fill-up');
  await type(screen.box('total'), '40');
  await screen.save();
  const after = await get('fillups', 't2');
  assert.deepEqual([after.totalCost, after.date, after.odometer], [40, before.date, before.odometer]);
  assert.equal(screen.wentTo, '#summary');
  await press(undoBar().querySelector('button'));
  assert.equal((await get('fillups', 't2')).totalCost, 35);
  assert.equal(screen.all('a[href="#inbox"]').length, 0); // an edit is not the place for new photos
});

test('"missed one" and "nothing was missed" cannot both be on', async () => {
  for (let i = 0; i < 5; i++) await fillup(`t${i}`, 50 - i * 7, 1000 + i * 250);
  await fillup('odd', 1, 2500);
  const screen = await open('fillup/odd');
  const [missed, vouch] = [screen.box('missed'), screen.box('nothing-missed')];
  await tick(missed);
  await tick(vouch);
  assert.deepEqual([missed.checked, vouch.checked], [false, true]);
  await tick(missed);
  assert.deepEqual([missed.checked, vouch.checked], [true, false]);
  assert.equal((await open('fillup/t2')).box('nothing-missed'), null); // only asked where it matters
});

test('a photo from the inbox becomes a fill-up dated when it was taken', async () => {
  await fillup('later', 0, 5000);
  await save('photos', { id: 'pic', takenAt: ago(3), linkedTo: null, blob: new Blob(['x']) });
  const screen = await open('fillup/from/pic');
  await logFillup(screen, '4800');
  const saved = await newest('fillups');
  assert.equal(toDateField(saved.date), toDateField(ago(3)));
  assert.equal(saved.photoId, 'pic');
  assert.deepEqual((await get('photos', 'pic')).linkedTo, { store: 'fillups', id: saved.id });
  assert.match((await open('inbox')).text(), /No photos waiting/);
});

test('deleting a fill-up takes its photo along, and Undo brings both back', async () => {
  await fillLogbook();
  const screen = await open('fillup/part');
  await press(screen.button('Delete'));
  assert.ok((await get('fillups', 'part')).deletedAt);
  assert.equal((await get('photos', 'pic')).blob, null);
  await press(undoBar().querySelector('button'));
  assert.equal((await get('fillups', 'part')).deletedAt, null);
  assert.equal(await (await get('photos', 'pic')).blob.text(), 'x');
});

// ---------- services ----------

test('an ordinary repair asks what was done, and a job from the schedule does not', async () => {
  const screen = await open('service/new');
  assert.match(screen.text(), /What was done/); // this box once vanished, and no test noticed
  assert.doesNotMatch(screen.text(), /Which job/);
  await screen.save();
  assert.deepEqual(screen.problems(), ['Say what was done.']);

  await type(screen.box('kind'), 'maintenance');
  assert.match(screen.text(), /Which job on your schedule/);
  assert.match(screen.text(), /What was done/); // "Something else" still needs a name
  await type(screen.box('job'), 'sched-oil');
  assert.doesNotMatch(screen.text(), /What was done/);
  await type(screen.box('odometer'), '90000');
  await screen.save();
  const saved = await newest('services');
  assert.deepEqual([saved.title, saved.scheduleItemId, saved.kind], ['Engine oil and filter', 'sched-oil', 'maintenance']);
  assert.equal((await get('scheduleItems', 'sched-oil')).lastDoneOdometer, 90000);
});

test('picking a job and then going back to Repair does not mark the job as done', async () => {
  const screen = await open('service/new');
  await type(screen.box('kind'), 'maintenance');
  await type(screen.box('job'), 'sched-oil');
  await type(screen.box('kind'), 'repair');
  await type(screen.box('title'), 'Door handle');
  await screen.save();
  const saved = await newest('services');
  assert.deepEqual([saved.title, saved.scheduleItemId, saved.kind], ['Door handle', null, 'repair']);
  assert.equal((await get('scheduleItems', 'sched-oil')).historyUnknown, true);
});

test('"Done today" is one tap, and its filled-in odometer counts as an estimate only', async () => {
  await fillup('a', 20, 1000);
  await fillup('b', 10, 1400);
  const screen = await open('service/done/sched-oil');
  assert.equal(screen.title, 'Done today');
  assert.equal(screen.box('odometer').value, '1800'); // 40 a day for ten days
  await screen.save();
  const saved = await newest('services');
  assert.deepEqual([saved.odometer, saved.odometerEstimated], [1800, true]);
  assert.equal((await get('scheduleItems', 'sched-oil')).lastDoneOdometer, 1800);
  assert.equal(screen.wentTo, '#due');
  assert.match((await open('due')).text(), /last reading 1,400/); // not moved by the app's own guess
});

test('an odometer typed over the estimate is a real reading', async () => {
  await fillup('a', 10, 1000);
  const screen = await open('service/done/sched-oil');
  await type(screen.box('odometer'), '1234');
  await screen.save();
  assert.equal((await newest('services')).odometerEstimated, false);
});

test('for an earlier day the estimate is cleared, and a job that goes by mileage insists on one', async () => {
  await fillup('a', 10, 1000);
  const screen = await open('service/done/sched-tyre-rotation');
  await type(screen.box('date'), toDateField(ago(5)));
  assert.equal(screen.box('odometer').value, '');
  assert.match(screen.text(), /Enter the odometer from that day\. This item goes by mileage/);
  await type(screen.box('date'), toDateField(new Date()));
  assert.notEqual(screen.box('odometer').value, ''); // today after all: the estimate is back
  await type(screen.box('date'), toDateField(ago(5)));
  await screen.save();
  assert.match(screen.problems()[0], /goes by mileage/);
  assert.deepEqual(await getAll('services'), []);
  await type(screen.box('odometer'), '1100');
  await screen.save();
  assert.equal((await getAll('services')).length, 1);
  assert.deepEqual(screen.problems(), []);
});

test('costs: blank is unknown, 0 is free, and nonsense is refused', async () => {
  for (const [typed, stored] of [['', null], ['0', 0], ['1,250.50', 1250.5]]) {
    const screen = await open('service/new');
    await type(screen.box('title'), 'Something');
    await type(screen.box('cost'), typed);
    await screen.save();
    assert.equal((await newest('services')).cost, stored, `typed "${typed}"`);
  }
  const screen = await open('service/new');
  await type(screen.box('title'), 'Something');
  await type(screen.box('cost'), 'lots');
  await screen.save();
  assert.deepEqual(screen.problems(), ['That cost does not look right.']);
});

test('"Fixed" fills in the repair, and saving it takes the problem off the list', async () => {
  await fillLogbook();
  const due = await open('due');
  await press(due.button('Fixed'));
  assert.equal(due.wentTo, '#service/fix/p1');
  const screen = await open('service/fix/p1');
  assert.equal(screen.box('title').value, 'Coolant leak');
  assert.equal(screen.box('notes').value, 'Left side');
  await screen.save();
  assert.equal((await newest('services')).problemId, 'p1');
  assert.doesNotMatch((await open('due')).text(), /Coolant leak/);
  assert.match((await open('service/fix/p1')).text(), /already been fixed/); // or it could be logged twice
  assert.match((await open('problem/p1')).text(), /has been fixed/);
});

test('a receipt that is only on the other device stays linked after an edit here', async () => {
  await save('services', { id: 's', date: ago(5), odometer: 5, title: 'Belt', kind: 'repair', cost: 10, notes: '', photoId: 'elsewhere' });
  const screen = await open('service/s');
  await type(screen.box('cost'), '20');
  await screen.save();
  const saved = await get('services', 's');
  assert.deepEqual([saved.cost, saved.photoId], [20, 'elsewhere']);
});

test('a receipt stays through an edit, and goes only when Remove is followed by Save', async () => {
  await save('services', { id: 's', date: ago(5), title: 'Belt', kind: 'repair', cost: 10, notes: '', photoId: 'pic' });
  await save('photos', { id: 'pic', takenAt: ago(5), linkedTo: { store: 'services', id: 's' }, blob: new Blob(['x']) });
  const kept = async () => Boolean((await get('photos', 'pic')).blob);
  let screen = await open('service/s');
  await type(screen.box('cost'), '20');
  await screen.save();
  assert.equal(await kept(), true);
  screen = await open('service/s');
  await press(screen.button('Remove'));
  assert.equal(await kept(), true); // Cancel must still be able to cancel
  await screen.save();
  assert.equal(await kept(), false);
  assert.equal((await get('services', 's')).photoId, null);
});

// ---------- the other forms ----------

test('a problem needs only a few words', async () => {
  const screen = await open('problem/new');
  await screen.save();
  assert.match(screen.problems()[0], /Say what is wrong/);
  await type(screen.box('what'), '  Rattle  ');
  await screen.save();
  const saved = await newest('problems');
  assert.deepEqual([saved.title, saved.urgency], ['Rattle', 'soon']);
});

test('setup stores what was ticked and leaves the rest unknown', async () => {
  const screen = await open('setup');
  await type(screen.box('setup-odometer'), '91000');
  const belt = screen.tickBox('Timing belt');
  await tick(belt);
  assert.equal(screen.box('date-sched-timing-belt').value, ''); // never a made-up date
  await screen.save();
  assert.match(screen.problems()[0], /or untick this item/);
  await type(screen.box('odo-sched-timing-belt'), '60000');
  await screen.save();
  const items = await getAll('scheduleItems');
  assert.deepEqual(items.filter((item) => !item.historyUnknown).map((item) => [item.id, item.lastDoneOdometer]), [['sched-timing-belt', 60000]]);
  assert.equal((await getAll('odometerReadings'))[0].odometer, 91000);
  assert.equal(screen.wentTo, '#due');
});

test('setup opened again shows what is known, and saving it untouched changes nothing', async () => {
  await fillLogbook();
  const before = [database.records('scheduleItems'), database.records('odometerReadings')];
  await (await open('setup')).save();
  assert.deepEqual([database.records('scheduleItems'), database.records('odometerReadings')], before);
  await setSetting('setupDone', true);
  const screen = await open('setup');
  await press(screen.button('Cancel'));
  assert.equal(screen.wentTo, '#settings');
});

test('a schedule item needs a name and an interval, and enough history to be of use', async () => {
  const screen = await open('schedule/new');
  const refused = async (words) => {
    await screen.save();
    assert.match(screen.problems()[0], words);
  };
  await refused(/Give the item a name/);
  await type(screen.box('name'), 'Diff fluid');
  await refused(/Set miles, months, or both/);
  await type(screen.box('miles'), '30,000');
  assert.doesNotMatch(screen.text(), /Odometer then/);
  await tick(screen.tickBox('I know when'));
  assert.match(screen.text(), /Odometer then/);
  await refused(/goes by mileage/);
  await type(screen.box('doneOdo'), '80000');
  await screen.save();
  const saved = await newest('scheduleItems');
  assert.deepEqual([saved.name, saved.intervalMiles, saved.intervalMonths, saved.enabled, saved.lastDoneOdometer],
    ['Diff fluid', 30000, null, true, 80000]);
});

test('unticking "I know when" makes a schedule item unknown again', async () => {
  await fillLogbook();
  const screen = await open('schedule/sched-oil');
  await tick(screen.tickBox('I know when'), false);
  await type(screen.box('note'), 'Two\nlines');
  await screen.save();
  const saved = await get('scheduleItems', 'sched-oil');
  assert.deepEqual([saved.historyUnknown, saved.lastDoneDate, saved.lastDoneOdometer, saved.note], [true, null, null, 'Two lines']);
});

test('a schedule item with an interval of 0 is refused', async () => {
  for (const [box, words] of [['miles', /That mileage/], ['months', /That number of months/]]) {
    const screen = await open('schedule/new');
    await type(screen.box('name'), 'x');
    await type(screen.box(box), '0');
    await screen.save();
    assert.match(screen.problems()[0], words);
  }
});

test('a mistyped odometer update can be put right, or deleted', async () => {
  await save('odometerReadings', { id: 'r', date: ago(2), odometer: 910000 });
  await fillup('a', 9, 91000);
  const screen = await open('reading/r');
  assert.match(screen.text(), /more than the reading before it/); // shown at once
  await type(screen.box('odometer'), '91100');
  await screen.save();
  assert.equal((await get('odometerReadings', 'r')).odometer, 91100);
  await press((await open('reading/r')).button('Delete'));
  assert.deepEqual(await getAll('odometerReadings'), []);
});

test('car details: only what changed is saved, and a private one can be copied', async () => {
  const screen = await open('car/edit');
  await type(screen.box('vin'), 'yv1 test-1');
  assert.match(screen.text(), /A VIN has 17 characters/);
  await screen.save();
  assert.deepEqual(database.records('carDetails').map((record) => [record.id, record.vin]), [['papers', 'YV1TEST1']]);
  const page = await open('car');
  await press(page.all('button').find((button) => textOf(button).startsWith('VIN')));
  assert.deepEqual(browser.copied, ['YV1TEST1']);
});

test('Settings takes an odometer reading, and exports a backup', async () => {
  const screen = await open('settings');
  await type(screen.box('odo-update'), 'abc');
  await screen.save();
  assert.deepEqual(screen.problems(), ['Enter the odometer reading.']);
  await type(screen.box('odo-update'), '91,000');
  await screen.save();
  assert.equal((await getAll('odometerReadings'))[0].odometer, 91000);
  await press(screen.all('button').find((button) => textOf(button).startsWith('Export everything')));
  assert.match(browser.downloads[0].name, /backup/);
  assert.match(screen.text(), /Backup file saved/);
  assert.deepEqual(screen.problems(), []);
});

test('Settings will not replace a logbook with a file that is not a full backup', async () => {
  await fillup('a', 1, 1000);
  const screen = await open('settings');
  const pick = async (text) => {
    const box = screen.all('input[type="file"]').find((input) => input.getAttribute('accept') === '.json,application/json');
    box.picked = [new Blob([text])];
    await fire(box, 'change');
  };
  await pick('hello');
  assert.equal(screen.button('Replace everything'), undefined);
  await pick(JSON.stringify({ app: 'volvo-logbook', version: 1, kind: 'sync', stores: {} }));
  assert.match(screen.text(), /That is a sync file/);
  assert.equal(screen.button('Replace everything'), undefined);

  await pick(JSON.stringify({ app: 'volvo-logbook', version: 1, stores: { fillups: [{ id: 'b', odometer: 5 }] } }));
  const replace = screen.button('Replace everything');
  await press(replace);
  assert.deepEqual((await getAll('fillups')).map((f) => f.id), ['a']); // one tap does nothing yet
  await press(replace);
  assert.deepEqual((await getAll('fillups')).map((f) => f.id), ['b']);
});

// ---------- lists and charts ----------

test('Due shows overdue first, and the calendar button remembers its date', async () => {
  await fillLogbook();
  const screen = await open('due');
  const words = screen.text();
  const at = (name) => { assert.ok(words.includes(name), name); return words.indexOf(name); };
  assert.ok(at('Coolant leak') < at('Engine oil and filter'));
  assert.ok(at('Engine oil and filter') < at('with no record'));
  assert.ok(at('with no record') < at('Wiper blades'));
  assert.ok(at('Wiper blades') < at('Timing belt'));

  const wipers = screen.all('button').find((button) => button.getAttribute('aria-label') === 'Add to calendar: Wiper blades');
  await press(wipers);
  assert.equal(browser.downloads[0].name, 'volvo-wiper-blades.ics');
  assert.match(screen.text(), /On calendar for/);
});

test('a calendar date that no longer fits is called out of date', async () => {
  const done = ago(345);
  const onCalendar = async (date) => {
    await save('scheduleItems', { ...(await get('scheduleItems', 'sched-wipers')), historyUnknown: false, lastDoneDate: done, calendarDate: date, calendarRound: done });
    return (await open('due')).text();
  };
  assert.match(await onCalendar(ago(-20)), /On calendar for/); // due in about 20 days
  assert.match(await onCalendar(ago(-60)), /Calendar says .*out of date/);
});

test('spending adds fuel and services together, on Summary and in its chart', async () => {
  await fillup('a', 0, 1000, { totalCost: 40 });
  await save('services', { id: 's', date: ago(0), title: 'Belt', kind: 'repair', cost: 310 });
  await save('services', { id: 'n', date: ago(0), title: 'Bulb', kind: 'repair', cost: null });
  assert.match((await open('summary')).text(), /\$350\b/);
  const chart = await open('chart/spending');
  assert.match(textOf(chart.find('tbody tr')), /\$40\.00\s*\$310\.00\s*\$350\.00/);
  assert.match(chart.text(), /1 service has no cost written down, so it is left out/);
});

test('the history can be searched, and its rows lead to the entries', async () => {
  await fillLogbook();
  const screen = await open('summary');
  const fold = screen.all('details').find((box) => textOf(box).startsWith('History'));
  fold.open = true;
  await fire(fold, 'toggle');
  assert.match(screen.text(), /Odometer updates/);
  await type(screen.box('history-search'), 'brakes');
  assert.match(screen.text(), /1 entry, \$310\.00/);
  assert.ok(screen.find('a[href="#service/s1"]'));
  await type(screen.box('history-search'), '');
  await press(screen.button('Repairs') ?? screen.button('Services'));
  assert.equal(screen.find('a[href="#fillup/t1"]'), null);
  assert.ok(screen.find('a[href="#service/s1"]'));
  await type(screen.box('history-search'), 'zebra');
  assert.match(screen.text(), /Nothing matches/);
  await press(screen.button('Show everything'));
  assert.ok(screen.find('a[href="#fillup/t1"]'));
});

test('the time buttons redraw a chart for that range only', async () => {
  await fillLogbook();
  await fillup('old2', 395, 100250);
  const screen = await open('chart/mpg');
  assert.match(screen.text(), /over 6 tanks/);
  await press(screen.button('3 months'));
  assert.match(screen.text(), /over 5 tanks/);
  assert.equal(screen.all('tbody tr').length, 5);
});
