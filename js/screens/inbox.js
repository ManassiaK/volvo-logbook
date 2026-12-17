// Photo inbox: photos snapped at the pump, waiting to be typed in.
// Reached from Settings, or from the link under the fill-up form.

import { el, deleteButton, redraw } from '../ui.js';
import { emptyState } from '../drawings.js';
import { inboxPhotos, deletePhoto, thumbnail } from '../photos.js';
import { fmtDate } from '../format.js';
import { play } from '../sound.js';
import { withUndo } from '../undo.js';

export const title = 'Photo inbox';
export const bigTitle = true; // large, and shrinks as you scroll (title.js)
export const tab = 'settings';

const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export async function render(root, ctx) {
  const photos = await inboxPhotos();

  if (photos.length === 0) {
    root.append(
      el('div', { class: 'card' },
        emptyState('photo', 'No photos waiting',
          'No time to type at the pump? Snap a photo on the Fill-up screen, and it waits here until you enter the numbers.',
          el('a', { href: '#fillup', class: 'button-link filled' }, 'Go to Fill-up'))));
    return;
  }

  root.append(
    el('div', { class: 'card' },
      el('p', { class: 'small muted' }, 'Oldest first. Enter each one as a fill-up, or delete it.'),
      el('ul', { class: 'history' }, photos.map((photo) =>
        el('li', { class: 'inbox-item' },
          el('div', { class: 'photo-row' },
            thumbnail(photo, 'Inbox photo'),
            el('div', {},
              el('div', {}, fmtDate(photo.takenAt)),
              el('div', { class: 'small muted' }, timeOf(photo.takenAt)))),
          el('div', { class: 'button-row' },
            deleteButton(async () => {
              await withUndo('Photo deleted', () => deletePhoto(photo.id));
              play('delete');
              await redraw(root, (box) => render(box, ctx)); // in place, so the list does not jump
            }),
            el('a', { href: `#fillup/from/${photo.id}`, class: 'button-link outline' }, 'Enter fill-up')))))));
}
