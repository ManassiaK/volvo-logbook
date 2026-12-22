// schedule.js: the starter maintenance schedule for a 2013 Volvo S60 T5.
//
// Checked against Volvo's own schedule for all 2013 models: the US warranty
// and maintenance booklet, pages 14 to 16. (The T5's five-cylinder engine is
// "engine code 61" in that table.) Where the app differs from Volvo on
// purpose, or adds something Volvo does not list, the item's note says so.
//
// These are starting values, not gospel. Every one can be changed in
// Settings > Maintenance schedule.
//
// Each item has a fixed id (not a random one) so that the phone and the
// desktop start with the very same items and a sync matches them up instead
// of doubling the list.

function item(id, name, intervalMiles, intervalMonths, note = '', enabled = true) {
  return { id, name, intervalMiles, intervalMonths, note, enabled };
}

// Listed in the order they appear in the schedule editor. The timing belt
// comes first because, with no service history, it is the one that matters most.
export const DEFAULT_SCHEDULE = [
  item('sched-timing-belt', 'Timing belt, tensioner and idler', 120000, 120,
    'Volvo: 120,000 miles or 10 years. Highest priority while history is unknown'),
  item('sched-oil', 'Engine oil and filter', 7500, 12,
    'Volvo\'s interval is 10,000; shorter is a common owner choice on a turbo'),
  item('sched-tyre-rotation', 'Tire rotation', 7500, null,
    'Not in Volvo\'s schedule; common practice'),
  item('sched-brake-inspection', 'Brake inspection', 10000, 12,
    'Volvo checks pads and discs at every 10,000-mile service'),
  item('sched-cabin-filter', 'Cabin air filter', 20000, 12,
    'Volvo: every 20,000 miles, and recommends at least once a year'),
  item('sched-air-filter', 'Engine air filter', 40000, 48,
    'Volvo: every 40,000 miles; sooner in dusty conditions'),
  item('sched-brake-fluid', 'Brake fluid', 40000, 36,
    'Volvo: every 3 years or 40,000 miles; yearly in humid or mountain areas'),
  item('sched-spark-plugs', 'Spark plugs', 70000, null,
    'Volvo: at 70,000 and 140,000 miles'),
  item('sched-trans-fluid', 'Transmission fluid drain and fill', 50000, null,
    'Volvo asks for this only when towing or when the car shows a message; a common precaution'),
  item('sched-coolant', 'Coolant', 100000, 120,
    'Volvo schedules no coolant change, only a strength check every 20,000 miles; a common precaution'),
  item('sched-accessory-belt', 'Accessory belt and tensioner', 120000, 120,
    'Volvo: 120,000 miles or 10 years. Often done with the timing belt'),
  item('sched-battery', 'Battery test', null, 12, 'Not in Volvo\'s schedule. Before winter'),
  item('sched-wipers', 'Wiper blades', null, 12, 'Volvo checks them at every service'),
  item('sched-underbody-wash', 'Underbody wash', null, 12, 'Not in Volvo\'s schedule. After road-salt season'),
  item('sched-winter-tyres', 'Winter tire swap', null, 6, '', false),
];

// ---------- names in American spelling, from version 28 ----------
//
// The ids above keep the old spelling for good: they are how two devices, and
// every service already logged, find the same item.

const OLD_NAMES = { 'sched-tyre-rotation': 'Tyre rotation', 'sched-winter-tyres': 'Winter tyre swap' };

/**
 * Copies of the starter items still under their old name, with the new one.
 * One renamed by the owner is left alone.
 *
 * The time on a copy goes up by a thousandth of a second and no more. That
 * beats the same item under its old name on the other device, but not a real
 * change made there that this device has yet to hear about.
 */
export function renamedStarters(items) {
  return items
    .filter((item) => !item.deletedAt && OLD_NAMES[item.id] && item.name === OLD_NAMES[item.id])
    .map((item) => ({
      ...item,
      name: DEFAULT_SCHEDULE.find((entry) => entry.id === item.id).name,
      updatedAt: new Date(Date.parse(item.updatedAt) + 1).toISOString(),
    }));
}

// ---------- corrections for logbooks started before version 11 ----------
//
// The first starter list had three intervals that did not match Volvo's
// booklet, and thinner notes. A logbook that already exists keeps its own
// copy of the list, so the app corrects that copy once, when it starts.

// What the starter list used to say: [intervalMiles, intervalMonths, note].
const BEFORE_V11 = {
  'sched-timing-belt': [120000, 120, 'Highest priority while history is unknown'],
  'sched-tyre-rotation': [7500, null, ''],
  'sched-brake-inspection': [10000, 12, ''],
  'sched-cabin-filter': [20000, 24, ''],
  'sched-air-filter': [40000, 48, 'Sooner in dusty conditions'],
  'sched-brake-fluid': [40000, 24, ''],
  'sched-spark-plugs': [60000, null, ''],
  'sched-trans-fluid': [50000, null, 'Not in Volvo\'s schedule; a common precaution'],
  'sched-coolant': [100000, 120, 'Verify'],
  'sched-accessory-belt': [120000, 120, 'Often done with the timing belt'],
  'sched-battery': [null, 12, 'Before winter'],
  'sched-wipers': [null, 12, ''],
  'sched-underbody-wash': [null, 12, 'After road-salt season'],
};

/**
 * Given the schedule items in a logbook, returns corrected copies of the ones
 * that need it. A value is only changed if it is still exactly what the old
 * starter list had, so anything the owner set by hand is left alone.
 */
export function scheduleCorrections(items) {
  const corrected = [];
  for (const item of items) {
    const old = BEFORE_V11[item.id];
    const now = DEFAULT_SCHEDULE.find((entry) => entry.id === item.id);
    if (!old || !now || item.deletedAt) continue;
    const next = { ...item };
    if (item.intervalMiles === old[0]) next.intervalMiles = now.intervalMiles;
    if (item.intervalMonths === old[1]) next.intervalMonths = now.intervalMonths;
    if ((item.note ?? '') === old[2]) next.note = now.note;
    const changed = next.intervalMiles !== item.intervalMiles ||
      next.intervalMonths !== item.intervalMonths || next.note !== (item.note ?? '');
    if (changed) corrected.push(next);
  }
  return corrected;
}
