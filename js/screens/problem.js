// Problem form: something you have noticed on the car and not fixed yet.
//   #problem/new    note a new one
//   #problem/<id>   edit or delete one
//
// It asks for very little, because it is filled in when you hear the noise,
// not when you know the cause. The cost and the rest are asked for on the day
// it is fixed: the "Fixed" button on the Due screen opens the repair form
// (service.js) with what was written here already filled in.
//
// Adding one from Due, or from the + button, uses the same form in a panel
// that slides up over the screen (openProblemSheet, at the end).

import { el, textInput, dateInput, selectInput, field, deleteButton, once } from '../ui.js';
import { get, getAll, save, remove } from '../db.js';
import { URGENCIES, repairFor } from '../calc.js';
import { URGENCY_LABEL, toDateField, fromDateField } from '../format.js';
import { play } from '../sound.js';
import { withUndo } from '../undo.js';
import { go, backToTab } from '../nav.js';
import { openSheet } from '../sheet.js';
import { refreshScreen } from '../refresh.js';

export const title = 'Problem';
export const tab = 'due';

export async function render(root, ctx) {
  const backTo = backToTab('due', 'summary'); // the + button is on both
  ctx.setBack(backTo);
  const editing = ctx.param === 'new' ? null : await get('problems', ctx.param);
  if (ctx.param !== 'new') {
    if (!editing || editing.deletedAt) return gone(root, 'That problem is no longer here.', '#due', 'Back');
    const repair = repairFor(editing, await getAll('services'));
    if (repair) return gone(root, 'That problem has been fixed.', `#service/${repair.id}`, 'See the repair');
  }
  ctx.setTitle(editing ? 'Edit problem' : 'Add a problem');
  root.append(problemForm(editing, () => go(backTo), { class: 'card' }));
}

// The form. `done` is called once it is finished with: saved, deleted or cancelled.
function problemForm(editing, done, attrs = {}) {
  const what = textInput('what', editing?.title ?? '');
  const urgency = selectInput('urgency', URGENCIES.map((u) => [u, URGENCY_LABEL[u]]), editing?.urgency ?? 'soon');
  const noticed = dateInput('noticed', toDateField(editing ? editing.date : new Date()));
  const notes = el('textarea', { id: 'notes', rows: '3' }, editing?.notes ?? '');
  // Each message sits right under the box it is about.
  const whatProblem = el('div', { class: 'problem small', role: 'alert' });
  const dateProblem = el('div', { class: 'problem small', role: 'alert' });

  async function onSubmit(event) {
    event.preventDefault();
    whatProblem.textContent = '';
    dateProblem.textContent = '';
    const when = fromDateField(noticed.value, editing?.date);
    if (!what.value.trim()) {
      whatProblem.textContent = 'Say what is wrong. A few words will do.';
      what.focus();
      return;
    }
    if (!when) {
      dateProblem.textContent = 'Enter the date.';
      noticed.focus();
      return;
    }
    await withUndo(editing ? 'Changes saved' : 'Problem added', () => save('problems', {
      ...editing,
      title: what.value.trim(),
      urgency: urgency.value,
      date: when,
      notes: notes.value.trim(),
    }));
    play('save');
    done();
  }

  return el('form', { ...attrs, onsubmit: once(onSubmit), novalidate: true },
    field('What is wrong', what),
    whatProblem,
    el('div', { class: 'field-pair' },
      field('How urgent', urgency),
      field('Noticed', noticed)),
    dateProblem,
    field('Notes (optional)', notes),
    el('button', { type: 'submit', class: 'wide' }, editing ? 'Save changes' : 'Save'),
    el('div', { class: 'button-row' },
      el('button', { type: 'button', class: 'plain', onclick: done }, 'Cancel'),
      editing && deleteButton(async () => {
        await withUndo('Problem deleted', () => remove('problems', editing.id));
        play('delete');
        done();
      })));
}

/** The form for a new problem, in a panel over the screen you are on. */
export function openProblemSheet() {
  openSheet('Add a problem', (close) => problemForm(null, () => { close(); refreshScreen(); }));
}

/** Shown instead of the form when there is nothing left to edit. */
function gone(root, message, href, label) {
  root.append(el('div', { class: 'card' }, el('p', {}, message), el('a', { href, class: 'button-link' }, label)));
}
