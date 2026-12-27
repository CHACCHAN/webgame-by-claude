// The parts that stick out of Shinjuku's houses, as the game loads them (`src/game/city/relief/`).
//   blender -b --factory-startup -P ../tools/blender/city/relief.py -- --out <dir>        the shapes and their baked pictures
//   LEAK=<dir> node tools/city/relief-pictures.cjs <dir> [out dir]                        (default public/models/city)
//     → relief.bin       as Blender wrote it
//       relief.webp      colour; alpha = how much of a thing's own colour goes over it, or where something is at all
//       relief-n.webp    normal x, y, roughness; alpha = how open to the sky, 0 to 0.46, or for bare metal 0.54 to 1
//       stains.webp      4 × 3 cells of what rain, rust, soot and years leave on a wall (`STAIN` in `parts.ts`): colour = what is
//                        left of the wall's light (linear), alpha = how much of the stain is there. Only with LEAK: the
//                        unpacked ambientCG sets Leaking001, 003 and 005 (1K-PNG, CC0) in folders of their names.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const [from, out = path.join(__dirname, '../../public/models/city')] = process.argv.slice(2), LEAK = process.env.LEAK, C = 512;
/** the same dice every time */
let seed = 7;
const dice = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** soft noise 0 … 1 on a square of C, `n` lumps across */
async function lumps(n, m = n) {
  const small = Buffer.from(Array.from({ length: n * m }, () => Math.floor(dice() * 256)));
  return sharp(small, { raw: { width: n, height: m, channels: 1 } }).resize(C, C, { kernel: 'cubic', fit: 'fill' }).toColourspace('b-w').raw().toBuffer();
}
const noise = async (n, m = n) => { const [a, b, c] = [await lumps(n, m), await lumps(n * 2, m * 2), await lumps(n * 5, m * 5)]; return (i) => (a[i] * 0.55 + b[i] * 0.3 + c[i] * 0.15) / 255; };
const leak = async (name, left) => sharp(path.join(LEAK, name, `${name}_1K-PNG_Opacity.png`)).extract({ left, top: 0, width: 512, height: 512 }).resize(C, C, { fit: 'fill' }).toColourspace('b-w').raw().toBuffer();

async function stains() {
  const cells = [], one = async (f) => {
    const b = Buffer.alloc(C * C * 4);
    for (let y = 0, i = 0; y < C; y++) for (let x = 0; x < C; x++, i++) {
      const [r, g, u, a] = f(x / (C - 1), y / (C - 1), i);
      (b[4 * i] = 255 * r), (b[4 * i + 1] = 255 * g), (b[4 * i + 2] = 255 * u), (b[4 * i + 3] = Math.round(255 * Math.min(1, Math.max(0, a))));
    }
    cells.push(b);
  };
  /** runs of water: gone towards the sides, not along a straight line; a soft veil behind them */
  const run = async (name, left, colour, veil, power = 1) => {
    const m = await leak(name, left), n = await noise(5, 2), q = await noise(9, 3);
    await one((x, y, i) => {
      const side = smooth(0.0, 0.2, x - 0.16 * n(i)) * smooth(0.0, 0.2, 1 - x - 0.16 * q(i)), v = (m[i] / 255) ** power;
      return [...colour, side * smooth(0, 0.012, y) * (1 - smooth(0.72, 1, y)) * (0.86 * v + veil * (1 - y) ** 1.6 * (0.35 + n(i)))];
    });
  };
  await run('Leaking001', 40, [0.3, 0.28, 0.25], 0.32);
  await run('Leaking003', 470, [0.33, 0.31, 0.27], 0.26);
  await run('Leaking005', 200, [0.5, 0.27, 0.13], 0.2, 0.8);
  await run('Leaking001', 500, [0.56, 0.33, 0.18], 0.12, 0.9);
  // soot: thickest in the middle and over it
  const s = await noise(6), s2 = await noise(22, 9);
  await one((x, y, i) => [0.16, 0.145, 0.125, smooth(0.5, 0.06, Math.hypot(x - 0.5, (y - 0.36) * (y < 0.36 ? 1.35 : 0.8)) + (s(i) - 0.5) * 0.22) * (0.75 + 0.4 * (s2(i) - 0.3))]);
  // the foot of a wall: splashed earth and damp that climbs, uneven at its upper edge
  const d = await noise(7, 3), d2 = await noise(40, 24), side = (x) => smooth(0, 0.06, x) * smooth(0, 0.06, 1 - x);
  await one((x, y, i) => { const t = 1 - y; return [0.4, 0.37, 0.31, (0.25 + 0.75 * side(x)) * (0.62 * smooth(0.55, 0.0, t + (d(i) - 0.5) * 0.55) + 0.5 * smooth(0.22, 0, t) * d2(i) * 1.6) * (0.6 + 0.6 * d2(i))]; });
  // the dark all round what stands against a wall
  await one((x, y) => { const dx = Math.max(0, Math.abs(x - 0.5) - 0.28) / 0.22, dy = Math.max(0, Math.abs(y - 0.47) - 0.28) / 0.22, q = Math.min(1, Math.hypot(dx, dy)); return [0.28, 0.27, 0.27, (1 - q) ** 2]; });
  // the dark under a ledge
  await one((x, y) => [0.3, 0.29, 0.29, side(x) * (1 - y) ** 2.4]);
  // a mended place: mortar of another day, spread with a trowel: its strokes, the thin line where it ends
  const p0 = await noise(5), p1 = await noise(3), arcs = Array.from({ length: 46 }, () => [dice(), dice(), 0.1 + 0.22 * dice(), dice() * 6.3, 0.35 + 0.65 * dice()]);
  await one((x, y, i) => {
    const ex = Math.min(x, 1 - x) - 0.05 - 0.09 * p0(i), ey = Math.min(y, 1 - y) - 0.05 - 0.09 * p1(i), e = Math.min(ex, ey);
    let stroke = 0;
    for (const [u, v, r, t, s] of arcs) { const q = Math.hypot(x - u, y - v) - r, w = Math.cos(Math.atan2(y - v, x - u) - t); if (Math.abs(q) < 0.02 && w > 0.2) stroke += s * (1 - Math.abs(q) / 0.02) * (w - 0.2); }
    return [0.6, 0.585, 0.56, smooth(0, 0.012, e) * (0.42 + 0.5 * (p1(i) - 0.35) + 0.3 * Math.min(1, stroke)) + 0.45 * smooth(0.014, 0.004, Math.abs(e - 0.004))];
  });
  // cracks: from one corner down, forking, fine as a hair; a dark veil where the water stands in them
  const near = new Float32Array(C * C).fill(9), draw = (x, y, way, long, wide) => {
    for (let t = 0; t < long; t++) {
      (way += (dice() - 0.5) * 0.9), (x += Math.cos(way) * 1.6), (y += Math.sin(way) * 1.6);
      way += (Math.PI * 0.38 - way) * 0.06;
      if (x < 4 || y < 4 || x > C - 5 || y > C - 5) return;
      const w = wide * (1 - (t / long) ** 2) * (0.6 + 0.8 * dice()), R = 9;
      for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { const i = Math.round(y + j) * C + Math.round(x + k), q = Math.hypot(j, k) / Math.max(0.35, w); if (i >= 0 && i < near.length && q < near[i]) near[i] = q; }
      if (dice() < 0.012 && wide > 0.6) draw(x, y, way + (dice() < 0.5 ? -0.9 : 0.9), long * 0.45, wide * 0.7);
    }
  };
  draw(40, 20, 0.7, 380, 1.25), draw(330, 12, 1.7, 260, 0.85);
  const c0 = await noise(6);
  await one((x, y, i) => [0.2, 0.185, 0.16, 0.95 * smooth(1.6, 0.7, near[i]) + 0.22 * smooth(11, 2, near[i]) * c0(i)]);
  // algae: green at the foot and up in stripes where water runs
  const g0 = await noise(9, 3), g1 = await noise(46, 7), g2 = await noise(60);
  await one((x, y, i) => { const t = 1 - y, up = 0.18 + 0.85 * g0(i) * (0.35 + 0.9 * g1(i)); return [0.36, 0.4, 0.2, side(x) * smooth(up, up * 0.35, t) * (0.42 + 0.75 * (g2(i) - 0.2)) + 0.4 * smooth(0.12, 0, t) * side(x) * g2(i)]; });
  // what bills leave behind: the glue of some, torn paper's edges
  const bills = Array.from({ length: 7 }, () => { const w = 0.14 + 0.12 * dice(); return [0.05 + 0.65 * dice(), 0.05 + 0.6 * dice(), w, w * (dice() < 0.7 ? 1.41 : 0.7), (dice() - 0.5) * 0.12, 0.3 + 0.7 * dice()]; }), b0 = await noise(30), b1 = await noise(12, 26);
  await one((x, y, i) => {
    let a = 0;
    for (const [u, v, w, h, t, s] of bills) {
      const c = Math.cos(t), n = Math.sin(t), p = (x - u) * c + (y - v) * n, q = (y - v) * c - (x - u) * n, e = Math.min(p, w - p, q, h - q);
      // (the glue lies in strokes along two edges and across, the paper held on where it was thickest: nowhere a whole outline)
      if (e > -0.004) a = Math.max(a, s * (0.2 * smooth(0.25, 0.7, b0(i)) + 0.3 * smooth(0.05, 0.012, Math.min(q, h - q)) * smooth(0.4, 0.62, b1(i)) + 0.45 * smooth(0.52, 0.66, b0(i) * 0.6 + b1(i) * 0.4)) * smooth(-0.004, 0.004, e - 0.02 * (b1(i) - 0.35)));
    }
    return [0.42, 0.38, 0.31, a];
  });
  // (a composite would blend: the cells are put in as they are)
  const all = Buffer.alloc(C * 4 * C * 3 * 4);
  cells.forEach((b, k) => { for (let y = 0; y < C; y++) b.copy(all, ((Math.floor(k / 4) * C + y) * C * 4 + (k % 4) * C) * 4, y * C * 4, (y + 1) * C * 4); });
  await sharp(all, { raw: { width: C * 4, height: C * 3, channels: 4 } }).webp({ quality: 82, alphaQuality: 82, exact: true, effort: 6 }).toFile(path.join(out, 'stains.webp'));
}

/**
 * The outlines of what is cut out (coils, bars, brooms). The bake says of a texel only whether something is there: cut at half of that, a slanting
 * cable goes in steps the size of a texel, and from a metre off each of them is eight pixels wide. A soft picture of it has its half where the edge
 * runs. What is only one texel wide, a bar or a gap, stays as it was baked: softened it would be gone.
 */
function outlines(data, size, bin) {
  const head = bin.readUInt32LE(0), { parts } = JSON.parse(bin.subarray(4, 4 + head).toString()), cut = new Uint8Array(size * size), CUT = 1;
  for (const { levels } of parts) for (const [first, n] of levels) for (let t = first; t < first + n; t++) {
    const at = 4 + head + t * 48;
    if (!(bin.readUInt16LE(at + 6) & CUT)) continue;
    const u = [0, 1, 2].map((k) => (bin.readUInt16LE(at + k * 16 + 12) / 65535) * size), v = [0, 1, 2].map((k) => (bin.readUInt16LE(at + k * 16 + 14) / 65535) * size);
    for (let y = Math.max(0, Math.floor(Math.min(...v)) - 2); y < Math.min(size, Math.ceil(Math.max(...v)) + 2); y++) cut.fill(1, y * size + Math.max(0, Math.floor(Math.min(...u)) - 2), y * size + Math.min(size, Math.ceil(Math.max(...u)) + 2));
  }
  const there = Float32Array.from({ length: size * size }, (_, i) => +(data[i * 4 + 3] > 127)), R = 3, K = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / 2)), all = K.reduce((a, b) => a + b);
  // (a gap of a single texel between two cables is a dot of wall in the middle of them, not a gap)
  for (let i = size, was = there.slice(); i < size * (size - 1); i++) if (cut[i] && !was[i] && was[i - 1] + was[i + 1] + was[i - size] + was[i + size] > 3) there[i] = 1;
  const along = (q, dx, dy) => q.map((was, i) => {
    if (!cut[i]) return was;
    const x = i % size, y = (i - x) / size;
    return K.reduce((a, k, j) => a + k * q[Math.min(size - 1, Math.max(0, y + (j - R) * dy)) * size + Math.min(size - 1, Math.max(0, x + (j - R) * dx))], 0) / all;
  });
  const soft = along(along(there, 1, 0), 0, 1);
  for (let i = size; i < size * (size - 1); i++) {
    if (!cut[i]) continue;
    const q = there[i], thin = (there[i - 1] !== q && there[i + 1] !== q) || (there[i - size] !== q && there[i + size] !== q), a = (soft[i] - 0.5) * 1.6 + 0.5;
    data[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, thin ? (q ? Math.max(a, 0.8) : Math.min(a, 0.2)) : a)));
  }
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  if (LEAK) await stains();
  if (from && fs.existsSync(path.join(from, 'relief.bin'))) fs.copyFileSync(path.join(from, 'relief.bin'), path.join(out, 'relief.bin'));
  if (from && fs.existsSync(path.join(from, 'colour.png'))) {
    const picture = await sharp(path.join(from, 'colour.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    outlines(picture.data, picture.info.width, fs.readFileSync(path.join(from, 'relief.bin')));
    await sharp(picture.data, { raw: { width: picture.info.width, height: picture.info.height, channels: 4 } }).webp({ quality: 88, alphaQuality: 90, exact: true, effort: 6, smartSubsample: true }).toFile(path.join(out, 'relief.webp'));
    // (no colours: packed with loss its channels bleed into one another, blocks to be seen in every pane near a lamp. In steps
    // nobody sees, and without loss, it is as small)
    const { data, info } = await sharp(path.join(from, 'surface.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), STEP = [2, 2, 6, 4], ZERO = [128, 128, 0, 0];
    for (let i = 0; i < data.length; i++) data[i] = Math.min(255, Math.max(0, ZERO[i & 3] + Math.round((data[i] - ZERO[i & 3]) / STEP[i & 3]) * STEP[i & 3]));
    await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toFile(path.join(out, 'relief-n.webp'));
  }
  for (const f of fs.readdirSync(out)) console.log(f, (fs.statSync(path.join(out, f)).size / 1024).toFixed(0), 'kB');
})();
