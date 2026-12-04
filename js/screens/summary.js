// Summary screen. For now it holds the fill-up and service history; the
// three headline lines and the charts are built in stage 4, and the history
// will then move under a "More" tap.

import { el } from '../ui.js';
import { getAll } from '../db.js';
import { sortByDate, pricePerGallon, mpgByFillup } from '../calc.js';
import { fmtDate, fmtGallons, fmtMiles, fmtMoney, fmtMpg } from '../format.js';

export const title = 'Summary';

export async function render(root) {
  const [fillups, services] = await Promise.all([getAll('fillups'), getAll('services')]);

  const mpg = mpgByFillup(fillups);
  root.append(
    el('div', { class: 'card' },
      el('h2', {}, 'Fill-up history'),
      fillups.length === 0
        ? el('p', { class: 'muted' }, 'Nothing logged yet. Your fill-ups will appear here.')
        : [
            el('p', { class: 'small muted' }, 'Tap an entry to edit or delete it.'),
            el('ul', { class: 'history' },
              sortByDate(fillups).reverse().map((f) => fillupRow(f, mpg.get(f.id)))),
          ]),
    el('div', { class: 'card' },
      el('h2', {}, 'Service history'),
      services.length === 0
        ? el('p', { class: 'muted' }, 'No services or repairs logged yet.')
        : el('ul', { class: 'history' }, sortByDate(services).reverse().map(serviceRow)))
  );
}

function fillupRow(f, mpg) {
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

function serviceRow(s) {
  const details = [
    s.odometer != null && `${fmtMiles(s.odometer)} mi`,
    s.kind,
    s.doneBy === 'diy' ? 'DIY' : s.doneBy === 'shop' ? 'shop' : null,
  ].filter(Boolean).join(' · ');
  return el('li', {},
    el('a', { href: `#service/${s.id}` },
      el('div', { class: 'history-top' },
        el('span', {}, s.title),
        el('strong', {}, s.cost != null ? fmtMoney(s.cost) : '')),
      el('div', { class: 'small muted' }, `${fmtDate(s.date)} · ${details}`),
      s.notes && el('div', { class: 'small muted' }, s.notes))
  );
}
