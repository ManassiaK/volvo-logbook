// Draws the app icon and the launch screens, and saves them as picture files.
// Run with:  node tools/make-icons.js
//
// The icon is the dial from the app's Fill-up screen, with a plain arc in place
// of its ticks, which would be too fine at this size: flat, one dark shade on a
// pale one, lit up as far as the needle.
// It is drawn by maths, one pixel at a time, so no image editor or extra
// software is needed. You only need to run this again if you change the design.
//
// A launch screen is the picture an iPhone shows for the moment between
// tapping the app's icon and the app appearing: the page's background colour
// with the icon in the middle. An iPhone only uses one made for exactly its
// own screen, so each phone needs its own (see LAUNCH_SCREENS at the bottom),
// in a light and a dark version.

import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

// The dial card's own colours in Blue, light mode: --container behind,
// --on-container for the dial, and a fifth of the one over the other for the
// part of the arc that is not lit.
const PALE = [0xcf, 0xe4, 0xff];
const DARK = [0x0d, 0x2b, 0x58];
const TRACK = PALE.map((p, i) => Math.round(p + (DARK[i] - p) * 0.2));

// The design, on a square that runs from 0 to 1 in each direction.
// Everything important sits inside the middle 80%, because Android may crop
// the icon to a circle.
const CX = 0.5, CY = 0.54;          // centre of the dial
const DIAL_R = 0.27, DIAL_W = 0.055;
const NEEDLE_LEN = 0.17, NEEDLE_W = 0.045, HUB_R = 0.05;
const NEEDLE_ANGLE = (-50 * Math.PI) / 180; // pointing up and to the right

function colourAt(x, y) {
  const dx = x - CX, dy = y - CY;
  const dist = Math.hypot(dx, dy);

  // Needle: how far is this point from the line running out from the centre?
  const nx = Math.cos(NEEDLE_ANGLE), ny = Math.sin(NEEDLE_ANGLE);
  const along = Math.min(NEEDLE_LEN, Math.max(0, dx * nx + dy * ny));
  const fromNeedle = Math.hypot(dx - along * nx, dy - along * ny);
  if (dist <= HUB_R || fromNeedle <= NEEDLE_W / 2) return DARK;

  // Dial: part of a ring, 240 degrees of it, with round ends. "turn" is how
  // far round this point is, from the lower left (0) over the top to the
  // lower right (240). Below that is the gap.
  const turn = ((Math.atan2(dy, dx) * 180) / Math.PI - 150 + 720) % 360;
  const lit = (NEEDLE_ANGLE * 180) / Math.PI + 360 - 150;
  const atEnd = (degrees) => {
    const a = ((150 + degrees) * Math.PI) / 180;
    return Math.hypot(dx - DIAL_R * Math.cos(a), dy - DIAL_R * Math.sin(a)) <= DIAL_W / 2;
  };
  const onRing = Math.abs(dist - DIAL_R) <= DIAL_W / 2;
  if ((onRing && turn <= lit) || atEnd(0) || atEnd(lit)) return DARK;
  if ((onRing && turn <= 240) || atEnd(240)) return TRACK;

  return PALE;
}

function drawIcon(size) {
  const SAMPLES = 4; // each pixel averages 4 x 4 points, which smooths the edges
  const rows = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 3); // first byte 0 = "no filter" for this row
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const c = colourAt((px + (sx + 0.5) / SAMPLES) / size, (py + (sy + 0.5) / SAMPLES) / size);
          sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2];
        }
      }
      for (let i = 0; i < 3; i++) row[1 + px * 3 + i] = Math.round(sum[i] / (SAMPLES * SAMPLES));
    }
    rows.push(row);
  }
  return png(size, size, Buffer.concat(rows));
}

// The page background, light and dark. These must match --bg in styles.css,
// or the launch screen will be a visibly different shade from the app. (The
// icon on it stays blue whatever colour is chosen: a launch screen is a fixed
// picture and cannot know the choice.)
const PAGE_LIGHT = [0xff, 0xff, 0xff];
const PAGE_DARK = [0x13, 0x13, 0x14];

// The icon as it appears on a launch screen: the same drawing with its
// corners rounded off, the way the phone rounds the one on the home screen.
// x and y run from 0 to 1 across the icon; outside the corners it returns
// the page colour.
function roundedIconAt(x, y, page) {
  const RADIUS = 0.225;
  // How far this point is past the straight part of the nearest edges.
  const pastX = Math.max(Math.abs(x - 0.5) - (0.5 - RADIUS), 0);
  const pastY = Math.max(Math.abs(y - 0.5) - (0.5 - RADIUS), 0);
  return Math.hypot(pastX, pastY) > RADIUS ? page : colourAt(x, y);
}

function drawLaunchScreen(width, height, page) {
  const SAMPLES = 4;
  const side = Math.round(width * 0.22);              // the icon: about a fifth of the screen's width
  const left = Math.round((width - side) / 2);
  const top = Math.round(height * 0.45 - side / 2);   // a little above the middle, where the eye expects it

  // Most rows are nothing but page colour, so one such row is made and reused.
  const plain = Buffer.alloc(1 + width * 3);
  for (let px = 0; px < width; px++) plain.set(page, 1 + px * 3);

  const rows = [];
  for (let py = 0; py < height; py++) {
    if (py < top || py >= top + side) {
      rows.push(plain);
      continue;
    }
    const row = Buffer.from(plain);
    for (let px = left; px < left + side; px++) {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const c = roundedIconAt(
            (px - left + (sx + 0.5) / SAMPLES) / side, (py - top + (sy + 0.5) / SAMPLES) / side, page);
          sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2];
        }
      }
      for (let i = 0; i < 3; i++) row[1 + px * 3 + i] = Math.round(sum[i] / (SAMPLES * SAMPLES));
    }
    rows.push(row);
  }
  return png(width, height, Buffer.concat(rows));
}

// A PNG file is a fixed signature followed by labelled chunks.
function png(width, height, pixels) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 8 bits per colour
  header[9] = 2; // colour type: red, green, blue
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(new URL('../icons/', import.meta.url), { recursive: true });
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(new URL(`../icons/${name}`, import.meta.url), drawIcon(size));
  console.log(`icons/${name}  ${size} x ${size}`);
}

// One entry per phone: the size of its screen in real pixels, upright.
// To add a phone, add its size here, run this file again, then add the two
// new files to index.html (copy the lines already there; the numbers in them
// are the screen's size in "points", which is pixels divided by 3 on these
// phones) and to FILES in sw.js.
const LAUNCH_SCREENS = [
  [1320, 2868], // iPhone 16 Pro Max (440 x 956 points)
];
for (const [width, height] of LAUNCH_SCREENS) {
  for (const [suffix, page] of [['', PAGE_LIGHT], ['-dark', PAGE_DARK]]) {
    const name = `launch-${width}x${height}${suffix}.png`;
    writeFileSync(new URL(`../icons/${name}`, import.meta.url), drawLaunchScreen(width, height, page));
    console.log(`icons/${name}  ${width} x ${height}`);
  }
}
