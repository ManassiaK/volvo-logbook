// Tests for js/ui.js and js/undo.js: a double tap cannot save or delete twice,
// a failure is never silent, and Undo puts things back. The page here is a
// pretend one (helpers/page.js).

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { database } from './helpers/database.js';
import { fire, press, textOf, undoBar, forget } from './helpers/page.js';
import { el, once, deleteButton, confirmButton, redraw, segmented, countUp } from '../js/ui.js';
import { withUndo, onUndone } from '../js/undo.js';
import { save, getAll, remove } from '../js/db.js';

beforeEach(() => {
  database.wipe();
  forget();
  console.error = () => {}; // some tests break things on purpose
});

/** A promise that is finished from outside, for catching something half done. */
function pause() {
  let carryOn;
  const waiting = new Promise((done) => { carryOn = done; });
  return { waiting, carryOn };
}
function formWith(handler) {
  const line = el('div', { class: 'problem' });
  const form = el('form', { onsubmit: once(() => handler(line)) }, line);
  document.body.append(form);
  return { form, line };
}

test('el leaves out what is false or missing, and never reads text as HTML', () => {
  const node = el('p', { class: 'a', title: null, hidden: false, disabled: true }, 'x', null, false, [0, ['<b>']]);
  assert.deepEqual([...node.attributes], [['class', 'a'], ['disabled', '']]);
  assert.equal(node.textContent, 'x0<b>');
  assert.equal(node.children.length, 0);
});

// ---------- saving ----------

test('a double tap on Save saves once, and stays deaf for a second after', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { waiting, carryOn } = pause();
  let saves = 0;
  const { form } = formWith(async () => { saves += 1; await waiting; });
  const first = fire(form, 'submit');
  await fire(form, 'submit'); // while the first is still at it
  carryOn();
  await first;
  await fire(form, 'submit'); // the form is still there while the next screen is drawn
  assert.equal(saves, 1);
  t.mock.timers.tick(1000);
  await fire(form, 'submit');
  assert.equal(saves, 2);
});

test('after a refusal the form listens again at once', async () => {
  let tries = 0;
  const { form, line } = formWith((problem) => {
    tries += 1;
    problem.textContent = 'Enter the gallons.';
  });
  await fire(form, 'submit');
  assert.ok(line.classList.contains('shake'));
  await fire(form, 'submit');
  assert.equal(tries, 2);
});

test('a save the database refuses says so, and can be tried again', async () => {
  let tries = 0;
  const { form, line } = formWith(async () => {
    tries += 1;
    throw new Error('The disk is full.');
  });
  const event = await fire(form, 'submit');
  assert.equal(event.defaultPrevented, true); // or the browser would load the page again
  assert.equal(line.textContent, 'That could not be saved. The disk is full.');
  await fire(form, 'submit');
  assert.equal(tries, 2);
});

// ---------- deleting ----------

test('Delete acts once however often it is tapped, and owns up if it fails', async () => {
  const { waiting, carryOn } = pause();
  let deletes = 0;
  const button = deleteButton(async () => { deletes += 1; await waiting; });
  const first = press(button);
  await press(button);
  carryOn();
  await first;
  assert.equal(deletes, 1);

  const line = el('div', { class: 'problem' });
  const broken = deleteButton(async () => { throw new Error('No room.'); });
  document.body.append(el('form', {}, line, broken));
  await press(broken);
  assert.equal(line.textContent, 'That could not be deleted. No room.');
});

test('a failure is told at the bottom of the form, by the buttons, and not in a part that is folded away', async () => {
  const line = (id) => el('div', { class: 'problem', id });
  const lines = [line('top'), line('low'), line('folded')];
  const form = el('form', { onsubmit: once(async () => { throw new Error('No room.'); }) },
    lines[0], lines[1], el('div', { hidden: true }, lines[2]));
  document.body.append(form);
  await fire(form, 'submit');
  assert.deepEqual(lines.map((l) => l.textContent), ['', 'That could not be saved. No room.', '']);
});

test('a button for what cannot be undone needs a second tap, within four seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let done = 0;
  const button = confirmButton('Turn off', () => { done += 1; });
  await press(button);
  assert.equal(button.textContent, 'Tap again to turn off');
  t.mock.timers.tick(4000);
  assert.equal(button.textContent, 'Turn off');
  await press(button); // too late: this is a first tap again
  assert.equal(done, 0);
  await press(button);
  assert.equal(done, 1);
  assert.equal(button.textContent, 'Turn off');
});

// ---------- drawing ----------

test('a redraw swaps the screen whole, and does nothing if it was left meanwhile', async () => {
  const root = el('div', {}, 'old');
  document.body.append(root);
  assert.equal(await redraw(root, async (box) => {
    assert.equal(textOf(document.body), 'old'); // still there while the new one is made
    box.append('new');
  }), true);
  assert.equal(textOf(document.body), 'new');

  const [left] = document.body.children;
  assert.equal(await redraw(left, async () => left.remove()), false);
  assert.equal(textOf(document.body), '');
});

test('in a row of choices exactly one is lit, and it moves when another is tapped', async () => {
  const picked = [];
  const options = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }];
  const bar = segmented('Pick', options, 'a', (option) => picked.push(option.key));
  const lit = () => bar.children.map((button) => button.getAttribute('aria-pressed'));
  assert.deepEqual(lit(), ['true', 'false']);
  await press(bar.children[1]);
  assert.deepEqual(lit(), ['false', 'true']);
  assert.deepEqual(picked, ['b']);
});

test('a figure that counts up always ends on its own exact text', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'matchMedia', () => ({ matches: false }));
  t.mock.method(globalThis, 'requestAnimationFrame', () => {}); // as in an app put in the background
  const node = el('span', {}, '$39.90');
  countUp(node);
  assert.equal(node.textContent, '$0.00');
  countUp(node); // a second start must not take "$0.00" for the real figure
  t.mock.timers.tick(1000);
  assert.equal(node.textContent, '$39.90');
});

// ---------- the Undo bar ----------

test('Undo puts back everything the action changed, and draws the screen again', async () => {
  let redrawn = 0;
  onUndone(() => { redrawn += 1; });
  await save('fillups', { id: 'a' });
  await save('services', { id: 'b' });
  const answer = await withUndo('Deleted', async () => {
    await remove('fillups', 'a');
    await remove('services', 'b');
    return 'answer';
  });
  assert.equal(answer, 'answer');
  assert.equal(textOf(undoBar()), 'Deleted Undo');

  const button = undoBar().querySelector('button');
  await press(button);
  assert.equal(textOf(undoBar()), 'Undone');
  assert.equal(button.disabled, true);
  assert.equal(redrawn, 1);
  assert.equal((await getAll('fillups')).length + (await getAll('services')).length, 2);
});

test('Undo says so when it is too late', async () => {
  const entry = await save('fillups', { id: 'a', v: 1 });
  await withUndo('Changes saved', () => save('fillups', { ...entry, v: 2 }));
  const button = undoBar().querySelector('button');
  await save('fillups', { ...entry, v: 3 });
  await press(button);
  assert.match(textOf(undoBar()), /changed since/);
  assert.equal((await getAll('fillups'))[0].v, 3);
});

test('there is no bar when nothing changed, and it goes away by itself', async (t) => {
  await withUndo('Nothing', async () => {});
  assert.equal(undoBar(), null);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await withUndo('Saved', () => save('fillups', { id: 'a' }));
  t.mock.timers.tick(7999);
  assert.ok(!undoBar().classList.contains('going'));
  t.mock.timers.tick(1);
  t.mock.timers.tick(250);
  assert.equal(undoBar(), null);
});
