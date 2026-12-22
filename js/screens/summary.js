// Summary screen. From the top:
//   1. the last tank's MPG, very large, with a sentence saying how that
//      compares and a small sketch of the tanks before it
//   2. what is due next
//   3. four small cards: spending, price per gallon, and cost per mile twice
//   4. the one thing most worth knowing, in words (insights.js)
//   5. folded away, the full history, which can be searched and filtered
//      (history.js)
//
// The MPG, spending and price cards are previews: tap one and its chart opens
// on a screen of its own (chart.js). Straight after an update a card at the
// very top says what is new (news.js). Before anything has been logged there
// is one card that says how to start, and no charts.

import { el, figure, textInput, redraw } from '../ui.js';
import { get, getAll, getSetting, setSetting } from '../db.js';
import { LAST_BACKUP_KEY, LAST_EXPORT_KEY } from '../backup.js';
import { cloudStatus } from '../cloud.js';
import {
  sortByDate, pricePerGallon, mpgSegments, mpgByFillup, averageMpg, lastMpg,
  costPerMile, monthlySpending, missingCosts, backupOverdue, unsyncedNeedBackup, MIN_MILES_FOR_ALL_IN,
} from '../calc.js';
import { loadDueList } from '../maintenance.js';
import { lineSketch, columnSketch } from '../charts.js';
import { emptyState } from '../drawings.js';
import { SEEN_KEY, newsSince } from '../news.js';
import { VERSION } from '../version.js';
import { insights, versusUsual } from '../insights.js';
import { insightRows } from '../insightrows.js';
import { HISTORY_KINDS, NO_FILTER, isFiltering, filterHistory, historyTotal } from '../history.js';
import { jobTile, picture, tile } from '../icons.js';
import { swipeable } from '../swipe.js';
import { refreshScreen } from '../refresh.js';
import { deleteFillup } from './fillup.js';
import { deleteEntry } from './service.js';
import { deleteReading } from './reading.js';
import { PAPERS_ID } from '../cardetails.js';
import {
  fmtDate, fmtDue, fmtGallons, fmtMiles, fmtMoney, fmtDollars, fmtMpg, toDateField, STATUS_LABEL,
} from '../format.js';

export const title = 'Summary';
export const bigTitle = true; // large, and shrinks as you scroll (title.js)
export const addButton = true; // the floating + (addmenu.js)

// A section that folds away. Which ones are open is remembered, so coming
// back from editing an entry returns you to the list you were looking at.
const openFolds = new Set();

// What is inside a folded section is made by `fill`, and only when it is
// opened: a long history is many hundreds of rows, and most visits never
// look at them.
function fold(name, hint, fill) {
  const box = el('details', { class: 'more', open: openFolds.has(name) },
    el('summary', {}, name, hint && el('span', { class: 'small muted' }, ` · ${hint}`)));
  let filled = false;
  const fillOnce = () => {
    if (filled) return;
    filled = true;
    box.append(...[fill()].flat().filter(Boolean));
  };
  if (box.open) fillOnce();
  box.addEventListener('toggle', () => {
    openFolds[box.open ? 'add' : 'delete'](name);
    if (box.open) fillOnce();
  });
  return box;
}

export async function render(root) {
  const [fillups, services, manual, dueList] = await Promise.all([
    getAll('fillups'), getAll('services'), getAll('odometerReadings'), loadDueList(),
  ]);
  const news = newsSince(await getSetting(SEEN_KEY));
  if (news.length > 0) root.append(newsCard(news, () => redraw(root, render)));

  // Nothing logged yet: no point in a page of dashes.
  if (fillups.length + services.length === 0) {
    root.append(el('div', { class: 'summary' },
      el('div', { class: 'card start' },
        emptyState('car', 'Your numbers start here',
          'Log a fill-up each time you buy gas. MPG, cost per mile and spending build up from there.',
          el('a', { href: '#fillup', class: 'button-link filled' }, 'Log a fill-up'))),
      dueTile(dueList.rows),
      await quietNotes(manual)));
    // An odometer update can be all there is, and it has to be reachable too.
    if (manual.length > 0) root.append(historyFold(fillups, services, manual));
    return;
  }

  // Only the first of them here: the rest are with the chart they are about.
  const worthKnowing = insights(fillups, new Date(), 1);
  const cost = costPerMile(fillups, services, [...fillups, ...services, ...manual]);
  root.append(
    el('div', { class: 'summary' },
      mpgPanel(mpgSegments(fillups)),
      dueTile(dueList.rows),
      numberCards(fillups, services, cost),
      worthKnowing.length > 0 && el('div', { class: 'card insights' }, insightRows(worthKnowing)),
      await quietNotes([...fillups, ...services, ...manual])),
    historyFold(fillups, services, manual)
  );
}

const historyFold = (fillups, services, readings) => fold('History',
  [countOf(fillups.length, 'fill-up'), countOf(services.length, 'service'),
    readings.length > 0 && countOf(readings.length, 'odometer update')].filter(Boolean).join(', '),
  () => historySection(fillups, services, readings));

const countOf = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;

// ---------- what's new ----------

// What has changed since this device last looked. If several updates came in
// at once, the first few things are listed and the rest are a tap away.
function newsCard(news, redrawPage) {
  const items = news.flatMap((change) => change.items);
  return el('div', { class: 'card news' },
    el('h2', { class: 'titled' }, tile('star', 'blue'), 'What\'s new'),
    el('ul', {}, items.slice(0, 4).map(([name, text]) =>
      el('li', {}, el('strong', {}, name), el('div', { class: 'small muted' }, text)))),
    el('div', { class: 'button-row' },
      el('a', { href: '#news', class: 'button-link' }, items.length > 4 ? `${items.length - 4} more` : 'Older updates'),
      el('button', { type: 'button', class: 'outline', onclick: async () => {
        await setSetting(SEEN_KEY, VERSION);
        await redrawPage();
      } }, 'Got it')));
}

// One quiet line each for the things that could lose your records.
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
  const lastBackup = await getSetting(LAST_BACKUP_KEY);
  if (backupOverdue(lastBackup, firstRecordAt, new Date())) {
    notes.push(el('p', { class: 'small muted lead' },
      'No backup in over 60 days. ', el('a', { href: '#settings' }, 'Export one from Settings')));
  } else if (cloud.on) {
    // Synced, but photos and the car's papers never go there (see backup.js).
    const papers = await get('carDetails', PAPERS_ID);
    const left = [...(await getAll('photos')).filter((p) => p.blob), papers && !papers.deletedAt && papers].filter(Boolean);
    if (unsyncedNeedBackup(left, await getSetting(LAST_EXPORT_KEY), new Date())) {
      notes.push(el('p', { class: 'small muted lead' },
        'Sync leaves out photos and the car\'s papers, and some have had no backup for over 60 days. ',
        el('a', { href: '#settings' }, 'Export one from Settings')));
    }
  }
  return notes.length > 0 && el('div', { class: 'summary-notes' }, notes);
}

// ---------- last MPG ----------

// The card borrows its colours and small text styles from the dial card on
// Fill-up ("hero-..."), so the two read as a pair. With two tanks or more
// there is a chart to open, so it becomes a link to it.
function mpgPanel(segments) {
  const tanks = segments.filter((s) => s.valid);
  const inside = [
    el('div', { class: 'hero-label' }, 'Last tank'),
    el('div', { class: 'panel-value' }, figure(fmtMpg(lastMpg(segments))), el('span', { class: 'hero-unit' }, 'MPG')),
    el('div', { class: 'panel-words' },
      tanks.length === 0 ? 'Appears after two full fill-ups in a row.' :
      tanks.length === 1 ? 'The chart starts with your next full tank.' :
      versusUsual(segments) ?? `Average ${fmtMpg(averageMpg(segments))} so far`),
  ];
  if (tanks.length < 2) return el('div', { class: 'panel' }, inside);
  return el('a', { class: 'panel', href: '#chart/mpg' }, inside,
    lineSketch(tanks.map((s) => ({ t: Date.parse(s.endDate), v: s.mpg })), 340, 70));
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
  // Items with no record sort right after the overdue ones. So if the first row
  // has no record, every other one counted here has none either, and if it is
  // only coming up there are no others.
  const badge = jobTile(item.id, item.name);
  return due.status === 'unknown'
    ? box(due.status, badge, item.name, 'No record, so assume due.', others > 0 && `${others} more like it`)
    : box(due.status, badge, item.name, `${STATUS_LABEL[due.status]}: ${fmtDue(due)}`,
        others > 0 && `and ${others} more overdue or with no record`);
}

// Figures with money left out of them say so: "2 costs missing", or nothing.
const costGap = (n) => (n > 0 ? `${n} ${n === 1 ? 'cost' : 'costs'} missing` : '');

const perMile = (n) => (n == null ? '—' : `$${n.toFixed(2)}`);

// A small card with one figure on it. Each figure is wrapped in figure(), so it
// counts up when the screen opens. A missing one is a dash, with the reason
// underneath. One with a chart behind it is a link, with a sketch of the chart.
// `topic` gives the card a colour of its own (.topic-... in styles.css), and
// `gap` is what the figure leaves out, on a line of its own.
function numberCard({ label, value, detail, gap, href, sketch, topic }) {
  const classes = ['headline-row', href && 'preview', topic && `topic-${topic}`].filter(Boolean).join(' ');
  return el(href ? 'a' : 'div', { class: classes, href },
    el('div', { class: 'headline-label' }, label),
    el('div', { class: 'headline-value' }, figure(value)),
    el('div', { class: 'small muted' }, detail, gap && el('div', {}, gap)),
    sketch);
}

function numberCards(fillups, services, { fuelOnly, allIn, totalMiles }) {
  const months = monthlySpending(fillups, services);
  const total = (m) => m.fuel + m.other;
  const month = months[months.length - 1];
  const monthName = month && new Date(`${month.month}-15T12:00:00`).toLocaleDateString('en-US', { month: 'long' });

  const gapThisMonth = month && costGap(missingCosts(services.filter((s) => toDateField(s.date).startsWith(month.month))));
  const gapInAll = costGap(missingCosts(services));

  const priced = sortByDate(fillups)
    .map((f) => ({ t: Date.parse(f.date), v: pricePerGallon(f.totalCost, f.gallons) }))
    .filter((p) => p.v != null);
  const paid = priced[priced.length - 1];

  const waiting = 'Appears with your first MPG figure.'; // the card above says when that is
  return el('div', { class: 'headline' },
    numberCard({
      label: 'Spending', topic: 'spending', href: month && '#chart/spending',
      value: month ? fmtDollars(total(month)) : '—',
      detail: month ? `in ${monthName}` : 'Nothing yet.', gap: gapThisMonth,
      sketch: months.length > 1 && columnSketch(months.slice(-8).map(total), 140, 44),
    }),
    numberCard({
      label: 'Price per gallon', topic: 'price', href: priced.length > 1 && '#chart/price',
      value: paid ? fmtMoney(paid.v) : '—',
      detail: paid ? `on ${new Date(paid.t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : 'Comes from your fill-ups.',
      sketch: priced.length > 1 && lineSketch(priced.slice(-12), 140, 44),
    }),
    numberCard({
      label: 'Cost per mile, all-in', value: perMile(allIn),
      gap: allIn != null && gapInAll,
      detail: allIn != null ? 'Fuel, service, repairs'
        : fuelOnly == null ? waiting
        : `Appears after ${fmtMiles(MIN_MILES_FOR_ALL_IN)} tracked miles (${fmtMiles(totalMiles)} so far).`,
    }),
    numberCard({
      label: 'Cost per mile, fuel', value: perMile(fuelOnly),
      detail: fuelOnly != null ? 'Filling up only' : waiting,
    }));
}

// ---------- history ----------

// What is typed in the search box and which buttons are on. Kept while the
// app is open, so coming back from an entry returns you to what you had found.
let filter = { ...NO_FILTER };

function historySection(fillups, services, readings) {
  // MPG comes from the whole list. Worked out from a filtered one it would
  // measure between the wrong fill-ups.
  const mpg = mpgByFillup(fillups);
  const results = el('div', { class: 'history-results' });
  const show = () => {
    results.replaceChildren(...(isFiltering(filter)
      ? foundCards(filterHistory({ fillups, services, readings }, filter, new Date()), mpg, () => tools.showAll())
      : historyCards(fillups, services, readings, mpg)));
  };
  const tools = historyTools(show);
  show();
  return [tools.node, results];
}

// The search box and the filter buttons. Both change the list underneath as
// you type or tap; `show` draws it again. Returns them as `node`, and
// showAll(), which clears the lot.
function historyTools(show) {
  const box = textInput('history-search', filter.text);
  box.placeholder = 'Search history';
  box.setAttribute('aria-label', 'Search history');
  box.setAttribute('enterkeyhint', 'search');
  const clear = el('button', {
    type: 'button', class: 'icon-button', 'aria-label': 'Clear the search', hidden: !filter.text,
    onclick: () => { change({ text: '' }); box.focus(); },
  }, picture('cross'));

  function change(part) {
    filter = { ...filter, ...part };
    if (box.value !== filter.text) box.value = filter.text;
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
    const bar = document.querySelector('.app-header').offsetHeight; // the slim title bar covers that much
    scroller.scrollTop += tools.getBoundingClientRect().top - bar - 8;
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
  return { node: tools, showAll: () => change(NO_FILTER) };
}

// What a search or filter found: how many and what they cost, then the entries.
function foundCards(found, mpg, showAll) {
  const { fillups, services, readings } = found;
  if (fillups.length + services.length + readings.length === 0) {
    return [el('div', { class: 'card', role: 'status' },
      emptyState('search', 'Nothing matches', 'Try fewer letters, or turn off one of the buttons above.',
        el('button', { type: 'button', class: 'outline', onclick: showAll }, 'Show everything')))];
  }
  return [
    el('p', { class: 'small muted lead', role: 'status' }, historyTotal(found)),
    fillups.length > 0 && el('div', { class: 'card' },
      el('ul', { class: 'history' }, sortByDate(fillups).reverse().map((f) => fillupRow(f, mpg.get(f.id))))),
    services.length > 0 && el('div', { class: 'card' },
      el('ul', { class: 'history tiled' }, sortByDate(services).reverse().map(serviceRow))),
    readings.length > 0 && el('div', { class: 'card' },
      el('ul', { class: 'history' }, sortByDate(readings).reverse().map(readingRow))),
  ].filter(Boolean);
}

// The whole history, when nothing is being looked for.
function historyCards(fillups, services, readings, mpg) {
  return [
    el('p', { class: 'small muted lead' }, 'Tap an entry to edit it. Swipe one sideways to delete it.'),
    fillups.length === 0
      ? el('div', { class: 'card' },
          emptyState('car', 'No fill-ups yet', 'Log one each time you buy gas, and they will be listed here.',
            el('a', { href: '#fillup', class: 'button-link outline' }, 'Log a fill-up')))
      : el('div', { class: 'card' },
          el('h2', {}, 'Fill-up history'),
          el('ul', { class: 'history' },
            sortByDate(fillups).reverse().map((f) => fillupRow(f, mpg.get(f.id))))),
    services.length === 0
      ? el('div', { class: 'card' },
          emptyState('list', 'No services yet', 'Log repairs, maintenance and other costs, and they will be listed here.',
            el('a', { href: '#service/new', class: 'button-link outline' }, 'Log a service')))
      : el('div', { class: 'card' },
          el('h2', {}, 'Service history'),
          el('ul', { class: 'history tiled' }, sortByDate(services).reverse().map(serviceRow))),
    // Only there once there are some: many people never need one.
    readings.length > 0 && el('div', { class: 'card' },
      el('h2', {}, 'Odometer updates'),
      el('ul', { class: 'history' }, sortByDate(readings).reverse().map(readingRow))),
  ].filter(Boolean);
}

// A row that slides off to either side to be deleted (swipe.js), with Undo.
const historyRow = (entry, remove, link) => el('li', {}, swipeable({
  icon: 'bin', words: 'Delete', kind: 'bad', leaves: true,
  act: async () => { await remove(entry); await refreshScreen(); },
}, link));

function fillupRow(f, mpg) {
  const price = pricePerGallon(f.totalCost, f.gallons);
  return historyRow(f, deleteFillup,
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

function readingRow(r) {
  return historyRow(r, deleteReading,
    el('a', { href: `#reading/${r.id}` },
      el('div', { class: 'history-top' },
        el('span', {}, fmtDate(r.date)),
        el('strong', {}, `${fmtMiles(r.odometer)} mi`))));
}

function serviceRow(s) {
  const details = [
    s.odometer != null && `${s.odometerEstimated ? 'about ' : ''}${fmtMiles(s.odometer)} mi`,
    s.kind,
    s.doneBy === 'diy' ? 'DIY' : s.doneBy === 'shop' ? 'shop' : null,
  ].filter(Boolean).join(' · ');
  return historyRow(s, deleteEntry,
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
