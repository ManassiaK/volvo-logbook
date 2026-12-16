// badges.js: the small counts on the tab bar.
//
//   Due        how many items are overdue, plus any urgent problems (red)
//   Settings   how many photos are waiting in the inbox (blue)
//
// They are there so that something wanting attention can be seen without
// opening the tab. A count of nothing shows no badge at all.

import { onWrite } from './db.js';
import { overdueCount, urgentCount } from './calc.js';
import { loadDueList, loadProblems } from './maintenance.js';
import { inboxPhotos } from './photos.js';

// Puts a count on one tab, or takes its badge off when the count is 0.
// `what` finishes what a screen reader says for the tab: "Due, 3 overdue".
function setBadge(tab, count, what) {
  const link = document.querySelector(`.tab-bar a[data-tab="${tab}"]`);
  const badge = link.querySelector('.badge');
  if (count === 0) {
    badge.hidden = true;
    badge.textContent = '';
    link.removeAttribute('aria-label');
    return;
  }
  const text = count > 99 ? '99+' : String(count);
  const changed = badge.hidden || badge.textContent !== text;
  badge.textContent = text;
  badge.hidden = false;
  link.setAttribute('aria-label', `${link.querySelector('span').textContent}, ${count} ${what}`);
  // A badge that has just appeared, or whose number has just changed, pops
  // (see "badge-in" in styles.css). Taking the class off and putting it back
  // is what makes the movement play again.
  if (changed) {
    badge.classList.remove('pop');
    void badge.offsetWidth;
    badge.classList.add('pop');
  }
}

/** Counts again and updates both badges. */
export async function refreshBadges() {
  try {
    const [{ rows }, problems, photos] = await Promise.all([loadDueList(), loadProblems(), inboxPhotos()]);
    const urgent = urgentCount(problems);
    setBadge('due', overdueCount(rows) + urgent, urgent > 0 ? 'overdue or urgent' : 'overdue');
    setBadge('settings', photos.length, photos.length === 1 ? 'photo waiting' : 'photos waiting');
  } catch (err) {
    console.warn('Badges unavailable:', err); // a badge must never get in the way of the app
  }
}

/** Called once by app.js. Counts now, and again whenever the answer may have changed. */
export function startBadges() {
  // Several things are often saved in a row, so wait for a short pause and
  // count once.
  let timer = null;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(refreshBadges, 300);
  };
  onWrite(soon);
  // An item can become overdue just by the days going by while the app sits open.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') soon();
  });
  refreshBadges();
}
