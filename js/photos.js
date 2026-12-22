// photos.js: taking, shrinking, storing and showing photos.
//
// A photo is stored in the database as a record like any other, with the
// picture itself in its `blob` field ("blob" is the browser's word for a
// chunk of file data). `linkedTo` says what it belongs to:
//   null                              waiting in the inbox
//   { store: 'fillups', id: '...' }   attached to that fill-up
//   { store: 'services', id: '...' }  the receipt for that service

import { get, getAll, save } from './db.js';
import { fitWithin } from './calc.js';
import { el } from './ui.js';

/**
 * Shrinks a photo so its longest side is about 1280 pixels and re-saves it
 * as a JPEG. A phone photo is several megabytes; this makes it roughly a
 * tenth of that, and a pump display or a receipt is still easy to read.
 */
export async function shrinkImage(file) {
  const image = await loadImage(file);
  const size = fitWithin(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext('2d').drawImage(image, 0, 0, size.width, size.height);
  if (image.close) image.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  if (!blob) throw new Error('This browser could not process that photo.');
  return blob;
}

async function loadImage(file) {
  // The modern way, which also turns sideways phone photos the right way up.
  if (window.createImageBitmap) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch { /* fall through to the older way */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('That file could not be read as a photo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Saves an already-shrunk picture. With no `linkedTo` it goes to the inbox. */
export function addPhoto(blob, linkedTo = null) {
  return save('photos', { blob, takenAt: new Date().toISOString(), linkedTo });
}

/** Photos not yet attached to anything, oldest first. */
export async function inboxPhotos() {
  return (await getAll('photos'))
    .filter((photo) => !photo.linkedTo && photo.blob)
    .sort((a, b) => a.takenAt.localeCompare(b.takenAt));
}

/** A photo by id, or null if it is gone or its picture is not on this device. */
export async function getPhoto(id) {
  if (!id) return null;
  const photo = await get('photos', id);
  return photo && !photo.deletedAt && photo.blob ? photo : null;
}

export async function linkPhoto(id, linkedTo) {
  const photo = await get('photos', id);
  if (photo) await save('photos', { ...photo, linkedTo });
}

/**
 * Deletes a photo. The record stays, marked deleted, so the deletion can
 * reach the other device in a sync; the picture itself is thrown away now
 * to free the space.
 */
export async function deletePhoto(id) {
  if (!id) return;
  const photo = await get('photos', id);
  if (!photo || photo.deletedAt) return;
  await save('photos', { ...photo, blob: null, deletedAt: new Date().toISOString() });
}

/**
 * An invisible file picker for photos. Call `.click()` on it from a button.
 * With `camera: true` a phone opens the camera directly; otherwise it offers
 * the camera or the photo library. `onPhoto` receives the shrunk picture.
 */
export function photoPicker(onPhoto, onProblem, { camera = false } = {}) {
  const input = el('input', {
    type: 'file', accept: 'image/*', hidden: true, capture: camera ? 'environment' : null,
  });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    try {
      await onPhoto(await shrinkImage(file));
    } catch (err) {
      onProblem(err.message);
    }
  });
  return input;
}

// A picture is shown through a temporary address the browser makes for it,
// and each address holds its picture in memory until the app is closed. So
// one is made per picture and used again on every redraw, rather than a new
// one each time a screen is drawn.
const addresses = new Map();   // 'id:updatedAt' -> address, for stored pictures
const unsaved = new WeakMap(); // a picture just taken and not saved yet -> address

/** The address to show a picture at: a stored photo record, or { blob }. */
export function pictureUrl(photo) {
  if (!photo.id) {
    if (!unsaved.has(photo.blob)) unsaved.set(photo.blob, URL.createObjectURL(photo.blob));
    return unsaved.get(photo.blob);
  }
  const key = `${photo.id}:${photo.updatedAt}`;
  if (!addresses.has(key)) addresses.set(key, URL.createObjectURL(photo.blob));
  return addresses.get(key);
}

/** A small picture that opens full-size when tapped. */
export function thumbnail(photo, label = 'Photo') {
  const url = pictureUrl(photo);
  const big = el('dialog', { class: 'photo-view', onclick: () => big.close() },
    el('img', { src: url, alt: label }),
    el('div', { class: 'small' }, 'Tap anywhere to close'));
  return el('span', { class: 'thumb-wrap' },
    el('button', { type: 'button', class: 'thumb', 'aria-label': `${label}: view full size`, onclick: () => big.showModal() },
      el('img', { src: url, alt: '' })),
    big);
}
