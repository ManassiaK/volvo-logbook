// A made-up logbook with some of everything in it, for the tests that draw
// screens: on the pretend page (screens.test.js) and in a real browser, which
// loads this same file. All its dates are counted back from now.

import { save, get } from '../../js/db.js';

const DAY = 24 * 60 * 60 * 1000;
export const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
export const fillup = (id, days, odometer, extra = {}) => save('fillups',
  { id, date: ago(days), odometer, gallons: 10, totalCost: 35, isPartial: false, missedPrevious: false, ...extra });

/** Every screen, by its address in the app. */
export const ADDRESSES = [
  'fillup', 'due', 'summary', 'settings', 'setup', 'schedule', 'schedule/new', 'service/new', 'service/done/sched-oil',
  'problem/new', 'car', 'car/edit', 'inbox', 'news', 'chart/mpg', 'chart/spending', 'chart/price',
  // These need an entry to show. In an empty logbook they say it is gone.
  'fillup/part', 'fillup/from/waiting', 'schedule/sched-oil', 'service/s1', 'service/s2', 'service/fix/p1', 'problem/p1', 'reading/r1',
];

/** A logbook with some of everything in it. */
export async function fillLogbook(photo = new Blob(['x'])) {
  await fillup('f1', 400, 100000);
  for (let i = 0; i < 6; i++) await fillup(`t${i}`, 60 - i * 10, 110000 + i * 250, { gallons: [10, 9.6, 10.3, 9.9, 10.6, 10][i] });
  await fillup('part', 4, 111300, { gallons: 3, totalCost: 10.5, isPartial: true, photoId: 'pic' });
  await save('photos', { id: 'pic', takenAt: ago(4), linkedTo: { store: 'fillups', id: 'part' }, blob: photo });
  await save('photos', { id: 'waiting', takenAt: ago(1), linkedTo: null, blob: photo });
  await save('services', { id: 's1', date: ago(30), odometer: 110700, title: 'Front brakes', kind: 'repair', cost: 310, doneBy: 'shop', notes: 'Squeal' });
  await save('services', { id: 's2', date: ago(20), odometer: null, title: 'Wax', kind: 'other', cost: null, doneBy: null, notes: '' });
  await save('odometerReadings', { id: 'r1', date: ago(2), odometer: 111400 });
  await save('problems', { id: 'p1', title: 'Coolant leak', urgency: 'urgent', date: ago(3), notes: 'Left side' });
  await save('carDetails', { id: 'facts', pressureFront: '38' });
  await save('carDetails', { id: 'papers', vin: 'TESTVIN', insurerPhone: '555 0100' });
  const oil = await get('scheduleItems', 'sched-oil');
  const done = ago(500); // once: asked twice, it can differ by a thousandth of a second, and then the dates do not match
  await save('scheduleItems', { ...oil, historyUnknown: false, lastDoneDate: done, lastDoneOdometer: 100500, calendarDate: ago(90), calendarRound: done });
  const wipers = await get('scheduleItems', 'sched-wipers');
  await save('scheduleItems', { ...wipers, historyUnknown: false, lastDoneDate: ago(345) });
  const belt = await get('scheduleItems', 'sched-timing-belt');
  await save('scheduleItems', { ...belt, historyUnknown: false, lastDoneDate: ago(200), lastDoneOdometer: 105000 });
}

/** A logbook of awkward things: long words, long notes, big figures and very small ones. */
export async function fillAwkwardly(photo = new Blob(['x'])) {
  await fillLogbook(photo);
  const long = 'Replaced the left front lower control arm bushing and the sway bar end links, then had the wheels aligned again';
  const unbroken = 'Lambdasondenvorkatalysatoranschlusskabel';
  for (let i = 0; i < 6; i++) await fillup(`big${i}`, 3 - i * 0.4, 998000 + i * 200, { gallons: 8.123, totalCost: 1234.56 });
  await fillup('both', 0.2, 999999, { gallons: 18.123, totalCost: 1999.99, isPartial: true, missedPrevious: true });
  await save('services', { id: 's1', date: ago(1), odometer: 999000, odometerEstimated: true, title: long, kind: 'maintenance', cost: 12345.67, doneBy: 'shop', notes: `${long}. ${long}. ${unbroken}` });
  await save('services', { id: 's2', date: ago(2), odometer: 1, title: unbroken, kind: 'other', cost: 0, doneBy: 'diy', notes: unbroken });
  await save('problems', { id: 'p1', title: long, urgency: 'urgent', date: ago(3), notes: `${long}. ${unbroken}` });
  await save('problems', { id: 'p2', title: unbroken, urgency: 'later', date: ago(300), notes: '' });
  await save('carDetails', { id: 'facts', pressureFront: '38', tyreSize: `${unbroken} ${unbroken}` });
  await save('carDetails', { id: 'papers', vin: 'TESTVIN0123456789', insurerPhone: '555 0100', insurer: long });
  const oil = await get('scheduleItems', 'sched-oil');
  await save('scheduleItems', { ...oil, name: long, note: long });
  const belt = await get('scheduleItems', 'sched-timing-belt');
  await save('scheduleItems', { ...belt, name: unbroken, lastDoneOdometer: 1 });
}
