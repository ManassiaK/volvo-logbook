// Summary screen. From the top:
//   1. last MPG, with the chart of every tank, on a card in the dial's colours
//   2. up to two insights: what the figures mean, in words (insights.js)
//   3. what is due next
//   4. cost per mile: all-in, and fuel only
//   5. spending by month
// Below those, folded away: the price per gallon chart, and the full history,
// which can be searched and filtered (history.js).

import { el, figure, textInput } from '../ui.js';
import { getAll, getSetting } from '../db.js';
import { LAST_BACKUP_KEY } from '../backup.js';
import { cloudStatus } from '../cloud.js';
import {
  sortByDate, pricePerGallon, averagePrice, mpgSegments, mpgByFillup, averageMpg, lastMpg,
  costPerMile, monthlySpending, backupOverdue, MIN_MILES_FOR_ALL_IN,
} from '../calc.js';
import { loadDueList } from '../maintenance.js';
import { lineChart, columnChart, averageKey, dataTable } from '../charts.js';
import { insights } from '../insights.js';
import { HISTORY_KINDS, NO_FILTER, isFiltering, filterHistory, historyTotal } from '../history.js';
import { jobTile, picture, tile } from '../icons.js';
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
      insightsCard(insights(fillups, new Date())),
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

// ---------- insights ----------

const INSIGHT_PICTURES = {
  best: () => 'star',
  economy: (good) => (good ? 'trendUp' : 'trendDown'),
  month: () => 'pump',
  price: () => 'tag',
};

// Green for good news and orange for bad. With nothing worth saying there is
// no card at all.
function insightsCard(list) {
  return list.length > 0 && el('div', { class: 'card insights' },
    el('ul', { class: 'history tiled' }, list.map(({ key, good, title: says, detail }) =>
      el('li', { class: 'with-tile' },
        tile(INSIGHT_PICTURES[key](good), good ? 'green' : 'orange'),
        el('div', {}, el('strong', {}, says), el('div', { class: 'small muted' }, detail))))));
}

// ---------- the tiles ----------

// What is due next: the job's picture, its name, and how it stands. The
// "status-..." class puts a dot in that status's colour in front of the label.
function dueTile(rows) {
  const box = (status, picture, name, ...lines) =>
    el('a', { class: `headline-row next-due ${status ? `status-${status}` : ''}`, href: '#due' },
      picture,
      el('div', { class: 'next-due-text' },
        el('div', { class: 'headline-label' }, 'Due next'),
        el('div', { class: 'headline-value' }, name),
        lines.filter(Boolean).map((line) => el('div', { class: 'small muted' }, line))));

  if (rows.length === 0) return box(null, null, '—', 'Nothing on the schedule.');
  const { item, due } = rows[0];
  const others = rows.slice(1).filter((r) => r.due.status === 'overdue' || r.due.status === 'unknown').length;
  // Items with no record sort below anything overdue or coming up. So if the
  // first row has no record, every other one counted here has none either.
  const square = jobTile(item.id, item.name);
  return due.status === 'unknown'
    ? box(due.status, square, item.name, 'No record, so assume due.', others > 0 && `${others} more like it`)
    : box(due.status, square, item.name, `${STATUS_LABEL[due.status]}: ${fmtDue(due)}`,
        others > 0 && `and ${others} more overdue or with no record`);
}

const perMile = (n) => (n == null ? '—' : `$${n.toFixed(2)}`);

// Two figures side by side. Each is wrapped in figure(), so it counts up when
// the screen opens. A missing one is a dash, with the reason underneath.
function costTiles({ fuelOnly, allIn, totalMiles }) {
  const box = (label, value, detail) =>
    el('div', { class: 'headline-row' },
      el('div', { class: 'headline-label' }, label),
      el('div', { class: 'headline-value' }, figure(perMile(value))),
      el('div', { class: 'small muted' }, detail));

  const waiting = 'Appears with your first MPG figure.'; // the card above says when that is
  return el('div', { class: 'headline' },
    box('Cost per mile, all-in', allIn,
      allIn != null ? 'Fuel, service, repairs'
        : fuelOnly == null ? waiting
        : `Appears after ${fmtMiles(MIN_MILES_FOR_ALL_IN)} tracked miles (${fmtMiles(totalMiles)} so far).`),
    box('Cost per mile, fuel', fuelOnly, fuelOnly != null ? 'Filling up only' : waiting));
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

// What is typed in the search box and which buttons are on. Kept while the
// app is open, so coming back from an entry returns you to what you had found.
let filter = { ...NO_FILTER };

function historySection(fillups, services) {
  // MPG comes from the whole list. Worked out from a filtered one it would
  // measure between the wrong fill-ups.
  const mpg = mpgByFillup(fillups);
  const results = el('div', { class: 'history-results' });
  const show = () => {
    results.replaceChildren(...(isFiltering(filter)
      ? foundCards(filterHistory({ fillups, services }, filter, new Date()), mpg)
      : historyCards(fillups, services, mpg)));
  };
  show();
  // With nothing logged yet there is nothing to search.
  return [fillups.length + services.length > 0 && historyTools(show), results];
}

// The search box and the filter buttons. Both change the list underneath as
// you type or tap; `show` draws it again.
function historyTools(show) {
  const box = textInput('history-search', filter.text);
  box.placeholder = 'Search history';
  box.setAttribute('aria-label', 'Search history');
  box.setAttribute('enterkeyhint', 'search');
  const clear = el('button', {
    type: 'button', class: 'icon-button', 'aria-label': 'Clear the search', hidden: !filter.text,
    onclick: () => { box.value = ''; change({ text: '' }); box.focus(); },
  }, picture('cross'));

  function change(part) {
    filter = { ...filter, ...part };
    clear.hidden = !filter.text;
    for (const draw of redrawChips) draw();
    show();
  }
  box.addEventListener('input', () => change({ text: box.value }));
  // Nothing to submit: the list is already up to date. Put the keyboard away.
  box.addEventListener('keydown', (event) => { if (event.key === 'Enter') box.blur(); });
  // Bring the box to the top, so the keyboard does not cover what is found.
  box.addEventListener('focus', () => {
    tools.classList.add('used'); // keeps room below for it, see styles.css
    const scroller = document.getElementById('scroller');
    scroller.scrollTop += tools.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
  });

  // A filter button: tap for on, tap again for off. Only one kind can be on
  // at a time, because an entry is only ever of one kind.
  const redrawChips = [];
  const chip = (words, isOn, onTap) => {
    const button = el('button', { type: 'button', class: 'chip', onclick: onTap }, words);
    const draw = () => button.setAttribute('aria-pressed', String(isOn()));
    redrawChips.push(draw);
    draw();
    return button;
  };
  // Coming back to a search: the room below is needed at once, so that the
  // page can be put back where it was.
  const tools = el('div', { class: isFiltering(filter) ? 'history-tools used' : 'history-tools' },
    el('div', { class: 'field-row search-row' }, picture('search'), box, clear),
    el('div', { class: 'chips' },
      HISTORY_KINDS.map(([kind, words]) =>
        chip(words, () => filter.kind === kind, () => change({ kind: filter.kind === kind ? null : kind }))),
      chip('This year', () => filter.thisYear, () => change({ thisYear: !filter.thisYear }))));
  return tools;
}

// What a search or filter found: how many and what they cost, then the entries.
function foundCards(found, mpg) {
  const { fillups, services } = found;
  if (fillups.length + services.length === 0) {
    return [el('p', { class: 'small muted lead', role: 'status' }, 'Nothing matches.')];
  }
  return [
    el('p', { class: 'small muted lead', role: 'status' }, historyTotal(found)),
    services.length > 0 && el('div', { class: 'card' },
      el('ul', { class: 'history tiled' }, sortByDate(services).reverse().map(serviceRow))),
    fillups.length > 0 && el('div', { class: 'card' },
      el('ul', { class: 'history' }, sortByDate(fillups).reverse().map((f) => fillupRow(f, mpg.get(f.id))))),
  ].filter(Boolean);
}

// The whole history, when nothing is being looked for.
function historyCards(fillups, services, mpg) {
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
