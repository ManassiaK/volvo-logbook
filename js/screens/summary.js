// Summary screen. For now it holds the fill-up history; the three headline
// lines and the charts are built in stage 4, and the history will then move
// under a "More" tap.

import { el } from '../ui.js';
import { getAll } from '../db.js';
import { sortByDate, pricePerGallon, mpgByFillup } from '../calc.js';
import { fmtDate, fmtGallons, fmtMiles, fmtMoney, fmtMpg } from '../format.js';

export const title = 'Summary';

export async function render(root) {
  const fillups = await getAll('fillups');

  if (fillups.length === 0) {
    root.append(
      el('div', { class: 'card' },
        el('h2', {}, 'Fill-up history'),
        el('p', { class: 'muted' }, 'Nothing logged yet. Your fill-ups will appear here.'))
    );
    return;
  }

  const mpg = mpgByFillup(fillups);
  const newestFirst = sortByDate(fillups).reverse();

  root.append(
    el('div', { class: 'card' },
      el('h2', {}, 'Fill-up history'),
      el('p', { class: 'small muted' }, 'Tap an entry to edit or delete it.'),
      el('ul', { class: 'history' }, newestFirst.map((f) => historyRow(f, mpg.get(f.id)))))
  );
}

function historyRow(f, mpg) {
  const price = pricePerGallon(f.totalCost, f.gallons);
  return el('li', {},
    el('a', { href: `#fillup/${f.id}` },
      el('div', { class: 'history-top' },
        el('span', {}, fmtDate(f.date)),
        el('strong', {}, mpg != null ? `${fmtMpg(mpg)} MPG` : '—')),
      el('div', { class: 'small muted' },
        `${fmtMiles(f.odometer)} mi · ${fmtGallons(f.gallons)} gal · ${fmtMoney(f.totalCost)} · ${fmtMoney(price)}/gal`),
      (f.isPartial || f.missedPrevious) && el('div', { class: 'small tags' },
        f.isPartial && el('span', { class: 'tag' }, 'not filled to full'),
        f.missedPrevious && el('span', { class: 'tag' }, 'missed one before')))
  );
}
