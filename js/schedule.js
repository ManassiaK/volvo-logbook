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
  item('sched-tyre-rotation', 'Tyre rotation', 7500, null,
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
  item('sched-winter-tyres', 'Winter tyre swap', null, 6, '', false),
];
