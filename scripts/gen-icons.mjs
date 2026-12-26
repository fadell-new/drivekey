// Generates a 512x512 PNG brand mark for USB KEY using only Node's built-in zlib.
// Then run: npx tauri icon src-tauri/icons/source.png -o src-tauri/icons
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const out = resolve(__dirname, '..', 'src-tauri', 'icons', 'source.png');
const SIZE = 512;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * clamp(t);

function insideRoundedRect(x, y, rx, ry, w, h, r) {
  const cx = x < rx + r ? rx + r : x > rx + w - r ? rx + w - r : x;
  const cy = y < ry + r ? ry + r : y > ry + h - r ? ry + h - r : y;
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function pointInPolygon(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const shield = [
  [256, 132],
  [378, 180],
  [360, 306],
  [256, 398],
  [152, 306],
  [134, 180],
];

function shade(x, y) {
  // Background: rounded graphite square with subtle top-to-bottom gradient.
  if (!insideRoundedRect(x, y, 16, 16, 480, 480, 112)) return [0, 0, 0, 0];
  const t = y / SIZE;
  let r = mix(22, 10, t);
  let g = mix(29, 14, t);
  let b = mix(42, 21, t);

  // Soft top highlight arc.
  const glow = Math.max(0, 1 - Math.hypot(x - 256, y - 120) / 300) ** 2;
  r += glow * 10;
  g += glow * 16;
  b += glow * 26;

  // Shield with blue gradient.
  if (pointInPolygon(x, y, shield)) {
    const st = (y - 132) / (398 - 132);
    r = mix(104, 46, st);
    g = mix(164, 108, st);
    b = mix(255, 246, st);
    // Inner bevel line
    const inner = [
      [256, 158],
      [354, 196],
      [340, 298],
      [256, 368],
      [172, 298],
      [158, 196],
    ];
    if (!pointInPolygon(x, y, inner)) {
      const lt = (x - 134) / 244;
      r = mix(126, 60, lt);
      g = mix(182, 122, lt);
      b = mix(255, 250, lt);
    }
  }

  // Keyhole cut-out.
  const keyCircle = Math.hypot(x - 256, y - 238) <= 30;
  const keyStem =
    y >= 244 &&
    y <= 322 &&
    x >= 256 - mix(24, 10, (y - 244) / 78) &&
    x <= 256 + mix(24, 10, (y - 244) / 78);
  if (keyCircle || keyStem) {
    r = 12;
    g = 18;
    b = 30;
  }
  return [r, g, b, 255];
}

// 2x2 supersampling for clean edges.
const pixels = Buffer.alloc(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const [sr, sg, sb, sa] = shade(x + dx, y + dy);
      r += sr; g += sg; b += sb; a += sa;
    }
    const i = (y * SIZE + x) * 4;
    pixels[i] = Math.round(r / 4);
    pixels[i + 1] = Math.round(g / 4);
    pixels[i + 2] = Math.round(b / 4);
    pixels[i + 3] = Math.round(a / 4);
  }
}

// Encode PNG (RGB inside RGBA, filter type 0 per scanline).
function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const byte of buf) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  pixels.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png);
console.log(`Wrote ${out} (${png.length} bytes)`);
