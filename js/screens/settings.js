// Settings screen. For now it only proves the database works: it shows the
// car that was saved on first start and how many records each store holds.
// The real settings (schedule editor, sync, backup) arrive in later stages.

import { el } from '../ui.js';
import { STORES, DEFAULT_VEHICLE_ID, get, getAll, getSetting, setSetting } from '../db.js';

export const title = 'Settings';

export async function render(root) {
  const vehicle = await get('vehicles', DEFAULT_VEHICLE_ID);

  // A throwaway counter: each tap writes to the database, and the number
  // survives closing the browser. It is removed once real features exist.
  const taps = await getSetting('storageTestTaps', 0);
  const tapCount = el('strong', {}, String(taps));
  const tapButton = el('button', {
    type: 'button',
    onclick: async () => {
      const next = (await getSetting('storageTestTaps', 0)) + 1;
      await setSetting('storageTestTaps', next);
      tapCount.textContent = String(next);
    },
  }, 'Save a test tap');

  const counts = [];
  for (const name of STORES) {
    const rows = await getAll(name);
    counts.push(el('div', { class: 'kv' }, el('span', {}, name), el('span', {}, String(rows.length))));
  }

  root.append(
    el('div', { class: 'card' },
      el('h2', {}, 'Vehicle'),
      el('div', {}, `${vehicle.year} ${vehicle.name}`),
      el('div', { class: 'muted small' }, 'Read back from this device\'s storage.')
    ),
    el('div', { class: 'card' },
      el('h2', {}, 'Storage check'),
      el('p', { class: 'small muted' },
        'Tap the button, then close and reopen the page. The count should still be there.'),
      el('p', {}, 'Saved taps: ', tapCount),
      tapButton
    ),
    el('div', { class: 'card' },
      el('h2', {}, 'Records on this device'),
      counts
    )
  );
}
