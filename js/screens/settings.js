// Settings screen. So far: update the odometer without a fill-up ("lazy
// mode"), and links to the schedule editor and setup. Sync and backup
// arrive in later stages.

import { el, numberInput, field } from '../ui.js';
import { STORES, DEFAULT_VEHICLE_ID, get, getAll, save } from '../db.js';
import { estimateOdometer } from '../calc.js';
import { loadReadings } from '../maintenance.js';
import { fmtDate, fmtMiles, parseNumber } from '../format.js';

export const title = 'Settings';

export async function render(root, ctx) {
  const vehicle = await get('vehicles', DEFAULT_VEHICLE_ID);
  const estimate = estimateOdometer(await loadReadings(), new Date());

  // ----- odometer update -----
  const odometer = numberInput('odo-update', 'numeric', estimate ? estimate.last.odometer : '', { big: true });
  const message = el('div', { class: 'small', role: 'status' });

  async function saveReading(event) {
    event.preventDefault();
    const value = parseNumber(odometer.value);
    if (!(value > 0)) {
      message.className = 'small problem';
      message.textContent = 'Enter the odometer reading.';
      odometer.focus();
      return;
    }
    await save('odometerReadings', { date: new Date().toISOString(), odometer: value });
    // Draw the screen again so the "last reading" line is current.
    root.replaceChildren();
    await render(root, ctx);
    root.querySelector('[role="status"]').textContent = `Saved ${fmtMiles(value)} mi.`;
  }

  const counts = [];
  for (const name of STORES) {
    const rows = await getAll(name);
    counts.push(el('div', { class: 'kv small' }, el('span', {}, name), el('span', {}, String(rows.length))));
  }

  root.append(
    el('form', { class: 'card', onsubmit: saveReading, novalidate: true },
      el('h2', {}, 'Update odometer'),
      el('p', { class: 'small muted' },
        estimate
          ? `Last reading ${fmtMiles(estimate.last.odometer)} on ${fmtDate(estimate.last.date)}. ` +
            `Estimated now: about ${fmtMiles(estimate.odometer)}.`
          : 'No reading yet.',
        ' Even one update a month keeps the due dates sensible.'),
      field('Odometer', odometer, 'mi'),
      message,
      el('button', { type: 'submit', class: 'wide' }, 'Save reading')),

    el('div', { class: 'card' },
      el('h2', {}, 'Maintenance'),
      el('ul', { class: 'history' },
        el('li', {}, el('a', { href: '#schedule' }, 'Maintenance schedule',
          el('div', { class: 'small muted' }, 'Intervals, turn items on or off, add your own'))),
        el('li', {}, el('a', { href: '#setup' }, 'Run setup again',
          el('div', { class: 'small muted' }, 'Tick off what you know has been done'))))),

    el('div', { class: 'card' },
      el('h2', {}, 'Vehicle'),
      el('div', {}, `${vehicle.year} ${vehicle.name}`)),

    el('details', { class: 'card' },
      el('summary', { class: 'muted small' }, 'Records on this device'),
      counts)
  );
}
