// Summary screen. From the top:
//   1. last MPG, with the chart of every tank, on a card in the dial's colours
//   2. what is due next
//   3. cost per mile: all-in, and fuel only
//   4. spending by month
// Below those, folded away: the price per gallon chart, and the full history.

import { el, figure } from '../ui.js';
import { getAll, getSetting } from '../db.js';
import { LAST_BACKUP_KEY } from '../backup.js';
import { cloudStatus } from '../cloud.js';
import {
  sortByDate, pricePerGallon, averagePrice, mpgSegments, mpgByFillup, averageMpg, lastMpg,
  costPerMile, monthlySpending, backupOverdue, MIN_MILES_FOR_ALL_IN,
} from '../calc.js';
import { loadDueList } from '../maintenance.js';
import { lineChart, columnChart, averageKey, dataTable } from '../charts.js';
import { jobTile } from '../icons.js';
import { fmtDate, fmtDue, fmtGallons, fmtMiles, fmtMoney, fmtMpg, STATUS_LABEL } from '../format.js';

export const title = 'Summary';

// A section that folds away. Which ones are open is remembered, so coming
// back from editing an entry returns you to the list you were looking at.
const openFolds = new Set();
function fold(name, hint, ...children) {
  const box = el('details', { class: 'more', open: openFolds.has(name) },
    el('summary', {}, name, hint && el('span', { class: 'small muted' }, ` · ${hint}`)),
    children);
  box.addEventListener('toggle', () => { openFolds[box.open ? 'add' : 'delete'](name); });
  return box;
}

export async function render(root) {
  const [fillups, services, manual, dueList] = await Promise.all([
    getAll('fillups'), getAll('services'), getAll('odometerReadings'), loadDueList(),
  ]);
  const cost = costPerMile(fillups, services, [...fillups, ...services, ...manual]);

  root.append(
    el('div', { class: 'summary' },
      mpgPanel(mpgSegments(fillups)),
      dueTile(dueList.rows),
      costTiles(cost),
      await quietNotes([...fillups, ...services, ...manual]),
      spendingCard(fillups, services)),
    priceFold(fillups),
    fold('History', countOf(fillups.length, 'fill-up') + ', ' + countOf(services.length, 'service'),
      historySection(fillups, services))
  );
}

const countOf = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;

// One quiet line each for the two things that could lose your records.
async function quietNotes(records) {
  const notes = [];
  // Automatic sync is switched on but its last try failed (an expired token,
  // say). Otherwise nothing outside Settings would show it. Having no signal
  // is normal and is not counted as a problem.
  const cloud = await cloudStatus();
  if (cloud.on && cloud.problem) {
    notes.push(el('p', { class: 'small muted lead' },
      'Automatic sync is not working. ', el('a', { href: '#settings' }, 'See Settings')));
  }
  // Nothing has been backed up for a while.
  const firstRecordAt = records.map((r) => r.createdAt).sort()[0] ?? null;
  if (backupOverdue(await getSetting(LAST_BACKUP_KEY), firstRecordAt, new Date())) {
    notes.push(el('p', { class: 'small muted lead' },
      'No backup in over 60 days. ', el('a', { href: '#settings' }, 'Export one from Settings')));
  }
  return notes.length > 0 && el('div', { class: 'summary-notes' }, notes);
}

// ---------- last MPG, and every tank before it ----------

// The card borrows its colours and small text styles from the dial card on
// Fill-up ("hero-..."), so the two read as a pair.
function mpgPanel(segments) {
  const tanks = segments.filter((s) => s.valid);
  const average = averageMpg(segments);
  const detail = tanks.length === 0 ? 'Appears after two full fill-ups in a row.'
    : tanks.length === 1 ? 'The chart starts with your next full tank.'
    : [averageKey(`Average ${fmtMpg(average)}`), ` over ${tanks.length} tanks`];
  return el('div', { class: 'panel' },
    el('div', { class: 'hero-label' }, 'Last tank'),
    el('div', { class: 'panel-value' }, figure(fmtMpg(lastMpg(segments))), el('span', { class: 'hero-unit' }, 'MPG')),
    el('div', { class: 'hero-detail' }, detail),
    tanks.length >= 2 && lineChart({
      points: tanks.map((s) => ({ t: Date.parse(s.endDate), v: s.mpg, label: fmtDate(s.endDate) })),
      average, format: fmtMpg, name: 'MPG by tank',
    }));
}

// ---------- the tiles ----------

// What is due next: the job's picture, its name, and how it stands. The
// "status-..." class puts a dot in that status's colour in front of the label.
function dueTile(rows) {
  const tile = (status, picture, name, ...lines) =>
    el('a', { class: `headline-row next-due ${status ? `status-${status}` : ''}`, href: '#due' },
      picture,
      el('div', { class: 'next-due-text' },
        el('div', { class: 'headline-label' }, 'Due next'),
        el('div', { class: 'headline-value' }, name),
        lines.filter(Boolean).map((line) => el('div', { class: 'small muted' }, line))));

  if (rows.length === 0) return tile(null, null, '—', 'Nothing on the schedule.');
  const { item, due } = rows[0];
  const others = rows.slice(1).filter((r) => r.due.status === 'overdue' || r.due.status === 'unknown').length;
  // Items with no record sort below anything overdue or coming up. So if the
  // first row has no record, every other one counted here has none either.
  const picture = jobTile(item.id, item.name);
  return due.status === 'unknown'
    ? tile(due.status, picture, item.name, 'No record, so assume due.', others > 0 && `${others} more like it`)
    : tile(due.status, picture, item.name, `${STATUS_LABEL[due.status]}: ${fmtDue(due)}`,
        others > 0 && `and ${others} more overdue or with no record`);
}

const perMile = (n) => (n == null ? '—' : `$${n.toFixed(2)}`);

// Two figures side by side. Each is wrapped in figure(), so it counts up when
// the screen opens. A missing one is a dash, with the reason underneath.
function costTiles({ fuelOnly, allIn, totalMiles }) {
  const tile = (label, value, detail) =>
    el('div', { class: 'headline-row' },
      el('div', { class: 'headline-label' }, label),
      el('div', { class: 'headline-value' }, figure(perMile(value))),
      el('div', { class: 'small muted' }, detail));

  const waiting = 'Appears with your first MPG figure.'; // the card above says when that is
  return el('div', { class: 'headline' },
    tile('Cost per mile, all-in', allIn,
      allIn != null ? 'Fuel, service, repairs'
        : fuelOnly == null ? waiting
        : `Appears after ${fmtMiles(MIN_MILES_FOR_ALL_IN)} tracked miles (${fmtMiles(totalMiles)} so far).`),
    tile('Cost per mile, fuel', fuelOnly, fuelOnly != null ? 'Filling up only' : waiting));
}

// ---------- the other charts ----------

// The line above a chart: what it shows on the left, the latest figure on the right.
const chartHead = (name, value, when) =>
  el('div', { class: 'chart-head' },
    el('h2', {}, name),
    value && el('div', { class: 'small muted' }, el('strong', {}, value), ` ${when}`));

function spendingCard(fillups, services) {
  // The last twelve months.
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
  const latest = months[months.length - 1];

  return el('div', { class: 'card spending' },
    chartHead('Spending by month', latest && wholeDollars(latest.fuel + latest.other), latest && `in ${latest.label}`),
    columnChart({ months, format: wholeDollars, name: 'Spending by month, last twelve months' }),
    months.length > 0 && dataTable(['Month', 'Fuel', 'Other', 'Total'],
      months.map((m) => [m.longLabel, fmtMoney(m.fuel), fmtMoney(m.other), fmtMoney(m.fuel + m.other)])));
}

function priceFold(fillups) {
  const points = sortByDate(fillups)
    .map((f) => ({ t: Date.parse(f.date), v: pricePerGallon(f.totalCost, f.gallons), label: fmtDate(f.date) }))
    .filter((p) => p.v != null);
  const latest = points[points.length - 1];
  const average = averagePrice(fillups);
  const enough = points.length >= 2;
  return fold('Price per gallon', latest && `last paid ${fmtMoney(latest.v)}`,
    el('div', { class: 'card' },
      enough && el('p', { class: 'small muted' }, averageKey(`Average ${fmtMoney(average)}`)),
      lineChart({ points, average, format: fmtMoney, name: 'Price per gallon' }),
      enough && dataTable(['Date', 'Price'], points.map((p) => [p.label, fmtMoney(p.v)]))));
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
        : el('ul', { class: 'history tiled' }, sortByDate(services).reverse().map(serviceRow))),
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
    el('a', { href: `#service/${s.id}`, class: 'with-tile' },
      jobTile(s.scheduleItemId, s.title),
      el('div', {},
        el('div', { class: 'history-top' },
          el('span', {}, s.title),
          el('strong', {}, s.cost != null ? fmtMoney(s.cost) : '')),
        el('div', { class: 'small muted' }, `${fmtDate(s.date)} · ${details}`),
        s.notes && el('div', { class: 'small muted' }, s.notes)))
  );
}
