// Summary screen. First view is three lines and nothing else:
//   1. what is due next
//   2. cost per mile (all-in, with fuel-only beneath)
//   3. last MPG
// Everything else (charts and the full history) sits behind a "More" tap.

import { el } from '../ui.js';
import { getAll, getSetting } from '../db.js';
import { LAST_BACKUP_KEY } from '../backup.js';
import {
  sortByDate, pricePerGallon, mpgSegments, mpgByFillup, averageMpg, lastMpg,
  costPerMile, monthlySpending, backupOverdue, MIN_MILES_FOR_ALL_IN,
} from '../calc.js';
import { loadDueList } from '../maintenance.js';
import { lineChart, columnChart, dataTable } from '../charts.js';
import { fmtDate, fmtDue, fmtGallons, fmtMiles, fmtMoney, fmtMpg, STATUS_LABEL } from '../format.js';

export const title = 'Summary';

// Remembers whether "More" was open, so coming back from editing an entry
// returns you to the list you were looking at.
let moreOpen = false;

export async function render(root) {
  const [fillups, services, manual, dueList] = await Promise.all([
    getAll('fillups'), getAll('services'), getAll('odometerReadings'), loadDueList(),
  ]);
  const segments = mpgSegments(fillups);
  const cost = costPerMile(fillups, services, [...fillups, ...services, ...manual]);

  root.append(
    el('div', { class: 'card headline' },
      dueLine(dueList.rows),
      costLine(cost),
      mpgLine(segments))
  );

  // One quiet line if nothing has been backed up for a while.
  const firstRecordAt = [...fillups, ...services, ...manual].map((r) => r.createdAt).sort()[0] ?? null;
  if (backupOverdue(await getSetting(LAST_BACKUP_KEY), firstRecordAt, new Date())) {
    root.append(el('p', { class: 'small muted lead' },
      'No backup in over 60 days. ', el('a', { href: '#settings' }, 'Export one from Settings')));
  }

  const more = el('details', { class: 'more', open: moreOpen },
    el('summary', {}, 'More'),
    chartsSection(fillups, services, segments),
    historySection(fillups, services));
  more.addEventListener('toggle', () => { moreOpen = more.open; });
  root.append(more);
}

// ---------- the three lines ----------

function headline(label, value, detail, href) {
  return el(href ? 'a' : 'div', { class: 'headline-row', href },
    el('div', { class: 'small muted' }, label),
    el('div', { class: 'headline-value' }, value),
    detail && el('div', { class: 'small muted' }, detail));
}

function dueLine(rows) {
  if (rows.length === 0) return headline('Due next', '—', 'Nothing on the schedule.', '#due');
  const { item, due } = rows[0];
  const others = rows.slice(1).filter((r) => r.due.status === 'overdue' || r.due.status === 'unknown').length;
  const detail = `${STATUS_LABEL[due.status]}: ${fmtDue(due)}` +
    (others ? ` (and ${others} more overdue or unknown)` : '');
  return headline('Due next', item.name, detail, '#due');
}

const perMile = (n) => (n == null ? '—' : `$${n.toFixed(2)}`);

function costLine({ fuelOnly, allIn, totalMiles }) {
  let detail = `Fuel only: ${perMile(fuelOnly)}`;
  if (fuelOnly == null) {
    detail = 'Appears after two full fill-ups in a row.';
  } else if (allIn == null) {
    detail += `. All-in appears after ${fmtMiles(MIN_MILES_FOR_ALL_IN)} tracked miles ` +
      `(${fmtMiles(totalMiles)} so far).`;
  }
  return headline('Cost per mile, all-in', perMile(allIn), detail);
}

function mpgLine(segments) {
  const valid = segments.filter((s) => s.valid).length;
  const detail = valid >= 2
    ? `Average ${fmtMpg(averageMpg(segments))} over ${valid} tanks`
    : valid === 0 ? 'Appears after two full fill-ups in a row.' : null;
  return headline('Last MPG', fmtMpg(lastMpg(segments)), detail);
}

// ---------- charts ----------

function chartsSection(fillups, services, segments) {
  const mpgPoints = segments.filter((s) => s.valid).map((s) => ({
    t: Date.parse(s.endDate), v: s.mpg, label: fmtDate(s.endDate),
  }));
  const pricePoints = sortByDate(fillups)
    .map((f) => ({ t: Date.parse(f.date), v: pricePerGallon(f.totalCost, f.gallons), label: fmtDate(f.date) }))
    .filter((p) => p.v != null);

  // The last twelve months of spending.
  const months = monthlySpending(fillups, services).slice(-12).map((m) => {
    const [year, month] = m.month.split('-').map(Number);
    const d = new Date(year, month - 1, 1);
    return {
      ...m,
      label: d.toLocaleDateString('en-US', { month: 'short' }),
      longLabel: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    };
  });
  const wholeDollars = (n) => `$${Math.round(n).toLocaleString('en-US')}`;

  return el('div', { class: 'charts' },
    el('div', { class: 'card' },
      el('h2', {}, 'MPG by tank'),
      lineChart({ points: mpgPoints, format: fmtMpg, name: 'MPG by tank' }),
      mpgPoints.length >= 2 && dataTable(['Date', 'MPG'], mpgPoints.map((p) => [p.label, fmtMpg(p.v)]))),
    el('div', { class: 'card' },
      el('h2', {}, 'Price per gallon'),
      lineChart({ points: pricePoints, format: fmtMoney, name: 'Price per gallon' }),
      pricePoints.length >= 2 && dataTable(['Date', 'Price'], pricePoints.map((p) => [p.label, fmtMoney(p.v)]))),
    el('div', { class: 'card' },
      el('h2', {}, 'Spending by month'),
      columnChart({ months, format: wholeDollars, name: 'Spending by month, last twelve months' }),
      months.length > 0 && dataTable(['Month', 'Fuel', 'Other', 'Total'],
        months.map((m) => [m.longLabel, fmtMoney(m.fuel), fmtMoney(m.other), fmtMoney(m.fuel + m.other)])))
  );
}

// ---------- history ----------

function historySection(fillups, services) {
  const mpg = mpgByFillup(fillups);
  return [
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
        : el('ul', { class: 'history' }, sortByDate(services).reverse().map(serviceRow))),
  ];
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
