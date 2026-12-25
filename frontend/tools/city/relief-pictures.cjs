// The parts that stick out of Shinjuku's houses, as the game loads them (`src/game/city/relief/`).
//   blender -b --factory-startup -P ../tools/blender/city/relief.py -- --out <dir>        the shapes and their baked pictures
//   LEAK=<dir> node tools/city/relief-pictures.cjs <dir> [out dir]                        (default public/models/city)
//     → relief.bin       as Blender wrote it
//       relief.webp      colour; alpha = how much of a thing's own colour goes over it, or where something is at all
//       relief-n.webp    normal x, y, roughness; alpha = how open to the sky, 0 to 0.46, or for bare metal 0.54 to 1
//       stains.webp      4 × 2 cells of what rain, rust and soot leave on a wall (`STAIN` in `parts.ts`): colour = what is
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
  const sheet = sharp({ create: { width: C * 4, height: C * 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });
  // (a composite would blend: the cells are put in as they are)
  const all = Buffer.alloc(C * 4 * C * 2 * 4);
  cells.forEach((b, k) => { for (let y = 0; y < C; y++) b.copy(all, ((Math.floor(k / 4) * C + y) * C * 4 + (k % 4) * C) * 4, y * C * 4, (y + 1) * C * 4); });
  void sheet;
  await sharp(all, { raw: { width: C * 4, height: C * 2, channels: 4 } }).webp({ quality: 82, alphaQuality: 82, exact: true, effort: 6 }).toFile(path.join(out, 'stains.webp'));
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  if (LEAK) await stains();
  if (from && fs.existsSync(path.join(from, 'relief.bin'))) fs.copyFileSync(path.join(from, 'relief.bin'), path.join(out, 'relief.bin'));
  if (from && fs.existsSync(path.join(from, 'colour.png'))) {
    await sharp(path.join(from, 'colour.png')).webp({ quality: 88, alphaQuality: 90, exact: true, effort: 6, smartSubsample: true }).toFile(path.join(out, 'relief.webp'));
    // (no colours: packed with loss its channels bleed into one another, blocks to be seen in every pane near a lamp. In steps
    // nobody sees, and without loss, it is as small)
    const { data, info } = await sharp(path.join(from, 'surface.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), STEP = [2, 2, 6, 4], ZERO = [128, 128, 0, 0];
    for (let i = 0; i < data.length; i++) data[i] = Math.min(255, Math.max(0, ZERO[i & 3] + Math.round((data[i] - ZERO[i & 3]) / STEP[i & 3]) * STEP[i & 3]));
    await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toFile(path.join(out, 'relief-n.webp'));
  }
  for (const f of fs.readdirSync(out)) console.log(f, (fs.statSync(path.join(out, f)).size / 1024).toFixed(0), 'kB');
})();
