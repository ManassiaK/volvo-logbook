// icons.js: the small pictures on coloured circles, in front of the rows in
// Settings, every maintenance job and the insights on Summary.
//
// Each picture is a few lines on a 24 by 24 grid, written in SVG's "path"
// shorthand: M moves the pen, l/h/v draw straight lines, a draws part of a
// circle, z closes the shape. (Capital letters are positions on the grid,
// small letters are distances from where the pen is.) They are drawn as
// white outlines, in the same style as the tab bar's icons; styles.css gives
// each circle its colour.

import { el, svg } from './ui.js';
import { jobLook } from './jobs.js';

const SHAPES = {
  // ----- Settings -----
  // A dial with a needle: the odometer.
  gauge: ['M4.6 17a8 8 0 1 1 14.8 0', 'M12 14l3.8-4.8'],
  // A calendar page: the maintenance schedule.
  calendar: [
    'M5.5 6h13A1.5 1.5 0 0 1 20 7.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6z',
    'M4 10.5h16', 'M8.5 3.5v4', 'M15.5 3.5v4', 'M8 15h.01', 'M12 15h.01', 'M16 15h.01',
  ],
  // The same page with a plus, and with a tick: "Add to calendar" on Due.
  calendarAdd: [
    'M20 12.2V7.5A1.5 1.5 0 0 0 18.5 6h-13A1.5 1.5 0 0 0 4 7.5v11A1.5 1.5 0 0 0 5.5 20h6.7',
    'M4 10.5h16', 'M8.5 3.5v4', 'M15.5 3.5v4', 'M18 15.5v5', 'M15.5 18h5',
  ],
  calendarDone: [
    'M20 12.2V7.5A1.5 1.5 0 0 0 18.5 6h-13A1.5 1.5 0 0 0 4 7.5v11A1.5 1.5 0 0 0 5.5 20h6.7',
    'M4 10.5h16', 'M8.5 3.5v4', 'M15.5 3.5v4', 'M15 18l2 2 3.7-4.2',
  ],
  // Two ticked lines: going through setup.
  checklist: ['M4 7.2l1.9 1.9 3.3-3.6', 'M12.5 7.5H20', 'M4 15.7l1.9 1.9 3.3-3.6', 'M12.5 16H20'],
  // A camera: the photo inbox.
  camera: [
    'M5 7.5h2.6l1.6-2.5h5.6l1.6 2.5H19A1.5 1.5 0 0 1 20.5 9v8.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5V9A1.5 1.5 0 0 1 5 7.5z',
    'M12 9.9a3.3 3.3 0 1 0 0 6.6a3.3 3.3 0 1 0 0-6.6z',
  ],
  // A bell: reminders.
  bell: ['M6.5 16.5v-5a5.5 5.5 0 0 1 11 0v5l1.5 2h-14z', 'M10.2 20.5a2 2 0 0 0 3.6 0'],
  // A painter's palette: appearance. And a plain tick, for the colour in use.
  palette: [
    'M12 4a8 8 0 0 0 0 16c1.3 0 1.9-.9 1.7-2-.3-1.5.5-2.5 2-2.5h1.8c1.5 0 2.5-1.1 2.5-2.8C20 7.6 16.4 4 12 4z',
    'M8 11.5h.01', 'M10.5 7.9h.01', 'M14.8 8.3h.01',
  ],
  tick: ['M6 12.5l4 4 8-9'],
  // A bin: behind a row being swiped away.
  bin: ['M5 7h14', 'M9.5 7V4.5h5V7', 'M6.7 7l.8 12.5h9l.8-12.5', 'M10.3 11v5', 'M13.7 11v5'],
  // A loudspeaker: sounds.
  speaker: ['M4 10v4h3.2l4.3 3.8V6.2L7.2 10z', 'M15 9.6a3.4 3.4 0 0 1 0 4.8', 'M17.6 7a7 7 0 0 1 0 10'],
  // Two arrows chasing each other round: automatic sync.
  sync: ['M19.5 12a7.5 7.5 0 0 1-13.2 4.9', 'M4.5 12a7.5 7.5 0 0 1 13.2-4.9', 'M18 3.6v3.8h-3.8', 'M6 20.4v-3.8h3.8'],
  // One arrow each way: sync by hand.
  swap: ['M4 8.5h15', 'M15.5 5L19 8.5 15.5 12', 'M20 15.5H5', 'M8.5 12L5 15.5 8.5 19'],
  // An arrow into a tray: backup and export.
  tray: ['M12 3.5V14', 'M8 10.2l4 4 4-4', 'M4.5 14.5V18A1.5 1.5 0 0 0 6 19.5h12a1.5 1.5 0 0 0 1.5-1.5v-3.5'],

  // ----- Summary -----
  // A star, a line going up, a line going down, a petrol pump and a price
  // tag: the insights.
  star: ['M12 4l2.4 5 5.4.7-4 3.8 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.8 5.4-.7z'],
  trendUp: ['M4 16.5l5-5 3.5 3.5L20 7.5', 'M15 7.5h5v5'],
  trendDown: ['M4 7.5l5 5L12.5 9l7.5 7.5', 'M15 16.5h5v-5'],
  pump: [
    'M5.5 19.5V6A1.5 1.5 0 0 1 7 4.5h5A1.5 1.5 0 0 1 13.5 6v13.5', 'M4.5 19.5h10', 'M8 8h3v3H8z',
    'M13.5 12.5H15a1.5 1.5 0 0 1 1.5 1.5v2.5a1.3 1.3 0 0 0 2.6 0V10l-2.4-2.4',
  ],
  tag: ['M4.5 12V6A1.5 1.5 0 0 1 6 4.5h6l7.3 7.3a1.4 1.4 0 0 1 0 2l-5.5 5.5a1.4 1.4 0 0 1-2 0z', 'M8.5 8.5h.01'],
  // A plus, and a warning triangle: the + button and its "Problem".
  plus: ['M12 5v14', 'M5 12h14'],
  warning: ['M12 4.5l8.3 14.3H3.7z', 'M12 10v4', 'M12 16.4h.01'],
  // A magnifying glass and a cross: the search box over the history.
  search: ['M10.5 4.5a6 6 0 1 0 0 12a6 6 0 1 0 0-12z', 'M15 15l4.5 4.5'],
  cross: ['M7 7l10 10', 'M17 7L7 17'],

  // ----- maintenance jobs (jobs.js says which job gets which) -----
  // A belt round two wheels: the timing belt. ("h.01" is a line too short to
  // see, which with round ends makes a dot.)
  belt: [
    'M8.2 7.5L18 9a3 3 0 0 1 0 6L8.2 16.5a4.5 4.5 0 1 1 0-9z', 'M7.5 12h.01', 'M17.4 12h.01',
  ],
  // A belt round three wheels: the accessory belt.
  belt3: [
    'M6.5 19h11a2.5 2.5 0 0 0 2.16-3.75l-5.5-9.5a2.5 2.5 0 0 0-4.32 0l-5.5 9.5A2.5 2.5 0 0 0 6.5 19z',
    'M6.6 16.4h.01', 'M17.4 16.4h.01', 'M12 7.1h.01',
  ],
  // A drop with a glint on it: oil.
  drop: ['M12 3.5c3.4 4 5.8 7 5.8 10.2a5.8 5.8 0 0 1-11.6 0C6.2 10.5 8.6 7.5 12 3.5z', 'M9.2 14a2.9 2.9 0 0 0 2.3 2.7'],
  // A wheel inside a tyre.
  tyre: [
    'M12 3.7a8.3 8.3 0 1 0 0 16.6a8.3 8.3 0 1 0 0-16.6z',
    'M12 8.2a3.8 3.8 0 1 0 0 7.6a3.8 3.8 0 1 0 0-7.6z', 'M12 12h.01',
  ],
  // A brake disc with the caliper gripping its right-hand edge.
  disc: [
    'M10.6 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z', 'M10.6 9.9a2.1 2.1 0 1 0 0 4.2a2.1 2.1 0 1 0 0-4.2z',
    'M18.8 6.3a10 10 0 0 1 0 11.4',
  ],
  // The dashboard's own brake warning light: brake fluid.
  brakefluid: [
    'M12 6.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z', 'M12 9.4v3', 'M12 14.8h.01',
    'M5.4 6.2a9 9 0 0 0 0 11.6', 'M18.6 6.2a9 9 0 0 1 0 11.6',
  ],
  // Moving air: the cabin filter.
  wind: ['M3.5 9h10.2a2.6 2.6 0 1 0-2.6-2.6', 'M3.5 13h14a2.8 2.8 0 1 1-2.8 2.8', 'M3.5 17h6.5'],
  // A pleated panel: the engine air filter.
  filter: [
    'M5.5 5.5h13A1.5 1.5 0 0 1 20 7v10a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17V7a1.5 1.5 0 0 1 1.5-1.5z',
    'M8 9v6', 'M12 9v6', 'M16 9v6',
  ],
  // A flash: the spark plugs.
  spark: ['M13 3.5L6 13.5h5.3L10.8 20.5l7.2-10h-5.4z'],
  // A gear lever's gate: the transmission.
  gears: ['M6 5.5v13', 'M12 5.5v13', 'M18 5.5V12H6'],
  // A thermometer: the coolant.
  thermometer: ['M8.7 13.6V5.5a1.9 1.9 0 0 1 3.8 0v8.1a3.6 3.6 0 1 1-3.8 0z', 'M10.6 10v6.4', 'M16 6h3', 'M16 9.5h3'],
  // A car battery, with its plus and minus.
  battery: [
    'M5 8h14a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z',
    'M7.5 8V5.7', 'M16.5 8V5.7', 'M6.8 13.2h3', 'M14.2 13.2h3', 'M15.7 11.7v3',
  ],
  // A windscreen with a wiper across it.
  wiper: ['M3.5 9.3a13.5 13.5 0 0 1 17 0l-2.8 8.9H6.3z', 'M11 18.2l4.6-7.6'],
  // A car seen from the side, with jets of water coming up at it from
  // below: the underbody wash.
  wash: ['M3.5 12.5v-2.6l2.7-.9 2.7-4.3h5.6l3 4.3 3 .9v2.6z', 'M7 16l-1 3.5', 'M12 16v3.5', 'M17 16l1 3.5'],
  // A snowflake: winter tyres.
  snowflake: ['M12 3.5v17', 'M4.6 7.75l14.8 8.5', 'M19.4 7.75l-14.8 8.5', 'M9.7 5L12 7.2 14.3 5', 'M9.7 19l2.3-2.2 2.3 2.2'],
  // A light bulb.
  bulb: ['M9.3 16.3c0-2-2.6-3-2.6-6.4a5.3 5.3 0 0 1 10.6 0c0 3.4-2.6 4.4-2.6 6.4z', 'M10 19.8h4'],
  // A sheet of paper with writing on it: registration and the like.
  paper: ['M6.5 3.8h7.3l3.7 3.7v12.7h-11z', 'M9.3 11.2h5.4', 'M9.3 15h5.4'],
  // A spanner: any other job.
  spanner: ['M15.6 4.2a4.7 4.7 0 0 0-5.8 6.1l-5.5 5.5a2.2 2.2 0 0 0 3.1 3.1l5.5-5.5a4.7 4.7 0 0 0 6.1-5.8l-2.9 2.9-2.7-.7-.7-2.7z'],
};

/** Just the picture, in the colour of the text around it. For buttons. */
export function picture(name) {
  return svg('svg', { class: 'picture', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    (SHAPES[name] || SHAPES.spanner).map((d) => svg('path', { d })));
}

/**
 * A coloured circle with one of the pictures above on it.
 *
 *   tile('bell', 'red')
 *
 * The colours are the --tile-... ones at the top of styles.css. The circle is
 * decoration (the row's words say what it is), so screen readers skip it.
 */
export function tile(name, colour) {
  return el('span', { class: `tile tile-${colour}`, 'aria-hidden': 'true' }, picture(name));
}

/**
 * The circle for a maintenance job: a schedule item, or a service you logged.
 *
 *   jobTile(item.id, item.name)
 *   jobTile(service.scheduleItemId, service.title)
 */
export const jobTile = (itemId, name) => tile(...jobLook(itemId, name));
