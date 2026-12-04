// Settings screen. For now it shows the car and how many records each store
// holds. The real settings (schedule editor, sync, backup) arrive in later stages.

import { el } from '../ui.js';
import { STORES, DEFAULT_VEHICLE_ID, get, getAll } from '../db.js';

export const title = 'Settings';

export async function render(root) {
  const vehicle = await get('vehicles', DEFAULT_VEHICLE_ID);

  const counts = [];
  for (const name of STORES) {
    const rows = await getAll(name);
    counts.push(el('div', { class: 'kv' }, el('span', {}, name), el('span', {}, String(rows.length))));
  }

  root.append(
    el('div', { class: 'card' },
      el('h2', {}, 'Vehicle'),
      el('div', {}, `${vehicle.year} ${vehicle.name}`)
    ),
    el('div', { class: 'card' },
      el('h2', {}, 'Records on this device'),
      counts
    )
  );
}
