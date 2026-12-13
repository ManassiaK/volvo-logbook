// icons.js: the small pictures on the coloured squares in Settings.
//
// Each picture is a few lines on a 24 by 24 grid, written in SVG's "path"
// shorthand: M moves the pen, l/h/v draw straight lines, a draws part of a
// circle, z closes the shape. (Capital letters are positions on the grid,
// small letters are distances from where the pen is.) They are drawn as
// white outlines, in the same style as the tab bar's icons; styles.css gives
// each square its colour.

import { el, svg } from './ui.js';

const SHAPES = {
  // A dial with a needle: the odometer.
  gauge: ['M4.6 17a8 8 0 1 1 14.8 0', 'M12 14l3.8-4.8'],
  // A calendar page: the maintenance schedule.
  calendar: [
    'M5.5 6h13A1.5 1.5 0 0 1 20 7.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6z',
    'M4 10.5h16', 'M8.5 3.5v4', 'M15.5 3.5v4', 'M8 15h.01', 'M12 15h.01', 'M16 15h.01',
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
  // A loudspeaker: sounds.
  speaker: ['M4 10v4h3.2l4.3 3.8V6.2L7.2 10z', 'M15 9.6a3.4 3.4 0 0 1 0 4.8', 'M17.6 7a7 7 0 0 1 0 10'],
  // Two arrows chasing each other round: automatic sync.
  sync: ['M19.5 12a7.5 7.5 0 0 1-13.2 4.9', 'M4.5 12a7.5 7.5 0 0 1 13.2-4.9', 'M18 3.6v3.8h-3.8', 'M6 20.4v-3.8h3.8'],
  // One arrow each way: sync by hand.
  swap: ['M4 8.5h15', 'M15.5 5L19 8.5 15.5 12', 'M20 15.5H5', 'M8.5 12L5 15.5 8.5 19'],
  // An arrow into a tray: backup and export.
  tray: ['M12 3.5V14', 'M8 10.2l4 4 4-4', 'M4.5 14.5V18A1.5 1.5 0 0 0 6 19.5h12a1.5 1.5 0 0 0 1.5-1.5v-3.5'],
};

/**
 * A coloured square with one of the pictures above on it.
 *
 *   tile('bell', 'red')
 *
 * The colours are the --tile-... ones at the top of styles.css. The square is
 * decoration (the row's words say what it is), so screen readers skip it.
 */
export function tile(name, colour) {
  return el('span', { class: `tile tile-${colour}`, 'aria-hidden': 'true' },
    svg('svg', { viewBox: '0 0 24 24' }, SHAPES[name].map((d) => svg('path', { d }))));
}
