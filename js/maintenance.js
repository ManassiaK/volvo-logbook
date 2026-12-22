// maintenance.js: the glue between the database and the maintenance maths.
// calc.js does the sums; this file fetches what the sums need and saves
// the results. The screens call these instead of repeating the steps.

import { DEFAULT_VEHICLE_ID, get, getAll, save, putRaw, remove, getSetting, setSetting } from './db.js';
import { DEFAULT_SCHEDULE, renamedStarters, scheduleCorrections } from './schedule.js';
import {
  DEFAULT_DAILY_MILES, collectReadings, estimateOdometer, dueStatus, sortDue, openProblems, lastDoneUpdate,
} from './calc.js';

/**
 * Puts the starter schedule into the database the first time the app runs.
 * Every item starts as "history unknown".
 */
export async function seedSchedule() {
  const existing = await getAll('scheduleItems', { includeDeleted: true });
  if (existing.length > 0) return;

  // The starter items carry a very old "last changed" time on purpose. When
  // two devices sync, the newer version of a record wins. A second device
  // creating its starter list today must never beat real edits made on the
  // first device last week, so starter items always count as the oldest.
  const longAgo = '2000-01-01T00:00:00.000Z';
  for (const [index, item] of DEFAULT_SCHEDULE.entries()) {
    await putRaw('scheduleItems', {
      ...item,
      sortOrder: index,
      lastDoneDate: null,
      lastDoneOdometer: null,
      historyUnknown: true,
      vehicleId: DEFAULT_VEHICLE_ID,
      createdAt: longAgo,
      updatedAt: longAgo,
      deletedAt: null,
    });
  }
}

/**
 * Brings a logbook started before version 11 into line with Volvo's booklet
 * (see schedule.js). Saved the normal way, so the fix syncs to the other
 * device. It runs once only: if you later set a value back on purpose, it
 * stays as you set it.
 */
export async function correctSchedule() {
  if (await getSetting('scheduleCheckedV11', false)) return;
  for (const item of scheduleCorrections(await getAll('scheduleItems'))) await save('scheduleItems', item);
  await setSetting('scheduleCheckedV11', true);
}

/**
 * Gives the starter items their American names, once on each device (see
 * renamedStarters in schedule.js for why these are not saved the normal way).
 */
export async function renameStarters() {
  if (await getSetting('local:namesCheckedV28', false)) return;
  for (const item of renamedStarters(await getAll('scheduleItems'))) await putRaw('scheduleItems', item);
  await setSetting('local:namesCheckedV28', true);
}

/** Every odometer reading on record, from fill-ups, services and manual updates. */
export async function loadReadings() {
  const [fillups, services, manual] = await Promise.all([
    getAll('fillups'), getAll('services'), getAll('odometerReadings'),
  ]);
  return collectReadings(fillups, services, manual);
}

/**
 * Everything the Due screen shows: the odometer estimate (or null if no
 * reading has ever been entered) and the enabled items sorted by urgency.
 */
export async function loadDueList(now = new Date()) {
  const [items, readings] = await Promise.all([getAll('scheduleItems'), loadReadings()]);
  const estimate = estimateOdometer(readings, now);
  const car = {
    odometer: estimate ? estimate.odometer : null,
    dailyRate: estimate ? estimate.dailyRate : DEFAULT_DAILY_MILES,
    now,
  };
  const rows = items
    .filter((item) => item.enabled)
    .map((item) => ({ item, due: dueStatus(item, car) }));
  return { estimate, rows: sortDue(rows) };
}

/** The problems that have been noted and not fixed yet, most urgent first. */
export async function loadProblems() {
  const [problems, services] = await Promise.all([getAll('problems'), getAll('services')]);
  return openProblems(problems, services);
}

/**
 * Saves a service record. If it belongs to a schedule item, that item's
 * "last done" is brought up to date. Pass `previous` (the record as it was)
 * when saving an edit.
 */
export async function saveService(record, previous = null) {
  const saved = await save('services', record);
  if (saved.scheduleItemId) await refreshLastDone(saved.scheduleItemId, previous);
  return saved;
}

export async function deleteService(service) {
  await remove('services', service.id);
  if (service.scheduleItemId) await refreshLastDone(service.scheduleItemId, service);
}

/**
 * Keeps a schedule item's "last done" in step with its service records
 * (lastDoneUpdate in calc.js has the rules). `changed` is the record as it
 * was before an edit or deletion. The item is only saved if it changes.
 */
async function refreshLastDone(itemId, changed) {
  const item = await get('scheduleItems', itemId);
  if (!item || item.deletedAt) return;
  const services = (await getAll('services')).filter((s) => s.scheduleItemId === itemId);
  const next = lastDoneUpdate(item, services, changed);
  if (next) await save('scheduleItems', { ...item, ...next });
}
