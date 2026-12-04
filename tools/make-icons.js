// Draws the app icon and saves it at the sizes phones ask for.
// Run with:  node tools/make-icons.js
//
// The icon is a simple gauge: a white dial on dark blue with an amber needle.
// It is drawn by maths, one pixel at a time, so no image editor or extra
// software is needed. You only need to run this again if you change the design.

import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const BLUE = [0x14, 0x36, 0x5c];
const WHITE = [0xff, 0xff, 0xff];
const AMBER = [0xf2, 0xa6, 0x00];

// The design, on a square that runs from 0 to 1 in each direction.
// Everything important sits inside the middle 80%, because Android may crop
// the icon to a circle.
const CX = 0.5, CY = 0.54;          // centre of the dial
const DIAL_R = 0.27, DIAL_W = 0.055;
const NEEDLE_LEN = 0.21, NEEDLE_W = 0.045, HUB_R = 0.05;
const NEEDLE_ANGLE = (-50 * Math.PI) / 180; // pointing up and to the right

function colourAt(x, y) {
  const dx = x - CX, dy = y - CY;
  const dist = Math.hypot(dx, dy);

  // Needle: how far is this point from the line running out from the centre?
  const nx = Math.cos(NEEDLE_ANGLE), ny = Math.sin(NEEDLE_ANGLE);
  const along = Math.min(NEEDLE_LEN, Math.max(0, dx * nx + dy * ny));
  const fromNeedle = Math.hypot(dx - along * nx, dy - along * ny);
  if (dist <= HUB_R || fromNeedle <= NEEDLE_W / 2) return AMBER;

  // Dial: a ring with a gap at the bottom.
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI; // 90 is straight down
  const inGap = angle > 50 && angle < 130;
  if (!inGap && Math.abs(dist - DIAL_R) <= DIAL_W / 2) return WHITE;

  return BLUE;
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
