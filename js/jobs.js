// jobs.js: which picture and colour stand for which maintenance job.
//
// An oil change gets an oil drop, a brake inspection gets a brake disc, and
// so on. The pictures themselves are drawn in icons.js; this file only
// chooses, so that the choosing can be tested outside a browser.
//
// The items on the starter schedule are known by their fixed ids (see
// schedule.js), so they keep their picture even if they are renamed. Anything
// you add or log yourself is matched on the words in its name, and whatever
// matches nothing gets a spanner.

const BY_ID = {
  'sched-timing-belt': ['belt', 'indigo'],
  'sched-oil': ['drop', 'orange'],
  'sched-tyre-rotation': ['tyre', 'grey'],
  'sched-brake-inspection': ['disc', 'red'],
  'sched-cabin-filter': ['wind', 'teal'],
  'sched-air-filter': ['filter', 'green'],
  'sched-brake-fluid': ['brakefluid', 'red'],
  'sched-spark-plugs': ['spark', 'purple'],
  'sched-trans-fluid': ['gears', 'blue'],
  'sched-coolant': ['thermometer', 'teal'],
  'sched-accessory-belt': ['belt3', 'indigo'],
  'sched-battery': ['battery', 'green'],
  'sched-wipers': ['wiper', 'blue'],
  'sched-underbody-wash': ['wash', 'teal'],
  'sched-winter-tyres': ['snowflake', 'blue'],
};

// Tried from the top, and the first that matches wins. So the particular
// comes before the general: "brake fluid" before "brake", "winter tyre"
// before "tyre". \b means "the start or end of a word", which keeps "oil"
// from matching "coil". "tires?" and "tyres?" cover both spellings.
const BY_WORDS = [
  [/\b(winter|snow)\b/i, 'snowflake', 'blue'],
  [/\b(tyres?|tires?|wheels?|puncture|alignment)\b/i, 'tyre', 'grey'],
  [/\bbrake fluid\b/i, 'brakefluid', 'red'],
  [/\bbrake ?(lights?|lamps?|bulbs?)\b/i, 'bulb', 'orange'],
  [/\b(brakes?|rotors?|calipers?)\b/i, 'disc', 'red'],
  [/\btiming\b/i, 'belt', 'indigo'],
  [/\bbelts?\b/i, 'belt3', 'indigo'],
  [/\b(transmission|gearbox|clutch)\b/i, 'gears', 'blue'],
  [/\b(coolant|radiator|thermostat|water pump)\b/i, 'thermometer', 'teal'],
  [/\b(cabin|pollen|air con|a\/c|ac)\b/i, 'wind', 'teal'],
  [/\boil\b/i, 'drop', 'orange'],
  [/\bfilters?\b/i, 'filter', 'green'],
  [/\b(spark|plugs?|ignition|coils?)\b/i, 'spark', 'purple'],
  [/\b(battery|alternator)\b/i, 'battery', 'green'],
  [/\b(wipers?|windscreen|windshield)\b/i, 'wiper', 'blue'],
  [/\b(wash|detail(ing)?|wax)\b/i, 'wash', 'teal'],
  [/\b(bulbs?|lights?|headlights?|headlamps?|lamps?)\b/i, 'bulb', 'orange'],
  [/\b(registration|insurance|inspection|tax|licen[cs]e|permit|emissions?)\b/i, 'paper', 'grey'],
];

/**
 * The picture for a job, as [name of the picture, name of the colour].
 *
 *   itemId:  the schedule item it belongs to, or null for a one-off
 *   name:    what it is called ("Engine oil and filter", "Headlight bulb")
 */
export function jobLook(itemId, name) {
  if (BY_ID[itemId]) return BY_ID[itemId];
  const found = BY_WORDS.find(([words]) => words.test(name ?? ''));
  return found ? [found[1], found[2]] : ['spanner', 'grey'];
}
