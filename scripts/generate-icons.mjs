/**
 * Generates the PWA icon set.
 *
 * Writes real PNGs with no image dependency: the mark is rasterised into an RGBA
 * buffer by hand and encoded with Node's built-in zlib. Keeping this as a
 * checked-in script rather than checked-in binaries means the icon can be
 * changed by editing numbers, and it can never drift from the in-app logo.
 *
 * Run with: npm run icons
 */

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'icons');

// Matches --canvas / --ink in globals.css so the icon and the app agree.
const BG = [12, 12, 13, 255];
const FG = [250, 250, 249, 255];
const TRACK_ALPHA = 0.2;

/** 4x supersampling — cheap, and the only way to get clean curves without a rasteriser. */
const SS = 4;

function drawIcon(size, { padding = 0.22 } = {}) {
  const pixels = new Uint8Array(size * size * 4);

  const cx = size / 2;
  const cy = size / 2;
  // The ring sits inside the maskable safe zone so no launcher crops it.
  const radius = size * (0.5 - padding);
  const stroke = size * 0.085;
  const inner = radius - stroke / 2;
  const outer = radius + stroke / 2;

  // The logo arc: starts at 12 o'clock, sweeps 270 degrees clockwise.
  const startAngle = -Math.PI / 2;
  const sweep = Math.PI * 1.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let ringHits = 0;
      let trackHits = 0;

      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;
          const dx = px - cx;
          const dy = py - cy;
          const dist = Math.hypot(dx, dy);

          if (dist < inner || dist > outer) continue;

          trackHits += 1;

          // Angle measured clockwise from 12 o'clock, in [0, 2pi).
          let angle = Math.atan2(dy, dx) - startAngle;
          while (angle < 0) angle += Math.PI * 2;
          while (angle >= Math.PI * 2) angle -= Math.PI * 2;

          if (angle <= sweep) ringHits += 1;
        }
      }

      const total = SS * SS;
      const i = (y * size + x) * 4;

      // Start from the background, then composite the track and the arc.
      let r = BG[0];
      let g = BG[1];
      let b = BG[2];

      if (trackHits > 0) {
        const trackCoverage = (trackHits / total) * TRACK_ALPHA;
        r = r + (FG[0] - r) * trackCoverage;
        g = g + (FG[1] - g) * trackCoverage;
        b = b + (FG[2] - b) * trackCoverage;
      }

      if (ringHits > 0) {
        const coverage = ringHits / total;
        r = r + (FG[0] - r) * coverage;
        g = g + (FG[1] - g) * coverage;
        b = b + (FG[2] - b) * coverage;
      }

      pixels[i] = Math.round(r);
      pixels[i + 1] = Math.round(g);
      pixels[i + 2] = Math.round(b);
      pixels[i + 3] = 255;
    }
  }

  return pixels;
}

// ---------------------------------------------------------------------------
// Minimal PNG encoder (8-bit RGBA, no interlacing)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

function encodePNG(pixels, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.writeUInt8(8, 8); // bit depth
  ihdr.writeUInt8(6, 9); // colour type: RGBA
  ihdr.writeUInt8(0, 10); // compression
  ihdr.writeUInt8(0, 11); // filter
  ihdr.writeUInt8(0, 12); // interlace

  // Each scanline is prefixed with filter type 0 (None).
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(pixels.buffer, y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------

const TARGETS = [
  { name: 'icon-192.png', size: 192, padding: 0.22 },
  { name: 'icon-512.png', size: 512, padding: 0.22 },
  // Apple does not apply a mask, so the mark can be larger and still look right.
  { name: 'apple-touch-icon.png', size: 180, padding: 0.18 },
  { name: 'favicon-32.png', size: 32, padding: 0.16 },
];

mkdirSync(OUT_DIR, { recursive: true });

for (const target of TARGETS) {
  const pixels = drawIcon(target.size, { padding: target.padding });
  const png = encodePNG(pixels, target.size);
  writeFileSync(join(OUT_DIR, target.name), png);
  console.log(`wrote public/icons/${target.name} (${target.size}x${target.size}, ${png.length} bytes)`);
}
