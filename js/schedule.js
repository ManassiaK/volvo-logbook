// schedule.js: the starter maintenance schedule for a 2013 Volvo S60 T5.
//
// These are starting values, not gospel. Every one can be changed in
// Settings > Maintenance schedule, and should be checked against the owner's
// manual or a Volvo specialist.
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
    'Highest priority while history is unknown'),
  item('sched-oil', 'Engine oil and filter', 7500, 12,
    'Volvo\'s interval is 10,000; shorter is a common owner choice on a turbo'),
  item('sched-tyre-rotation', 'Tyre rotation', 7500, null),
  item('sched-brake-inspection', 'Brake inspection', 10000, 12),
  item('sched-cabin-filter', 'Cabin air filter', 20000, 24),
  item('sched-air-filter', 'Engine air filter', 40000, 48, 'Sooner in dusty conditions'),
  item('sched-brake-fluid', 'Brake fluid', 40000, 24),
  item('sched-spark-plugs', 'Spark plugs', 60000, null),
  item('sched-trans-fluid', 'Transmission fluid drain and fill', 50000, null,
    'Not in Volvo\'s schedule; a common precaution'),
  item('sched-coolant', 'Coolant', 100000, 120, 'Verify'),
  item('sched-accessory-belt', 'Accessory belt and tensioner', 120000, 120,
    'Often done with the timing belt'),
  item('sched-battery', 'Battery test', null, 12, 'Before winter'),
  item('sched-wipers', 'Wiper blades', null, 12),
  item('sched-underbody-wash', 'Underbody wash', null, 12, 'After road-salt season'),
  item('sched-winter-tyres', 'Winter tyre swap', null, 6, '', false),
];
