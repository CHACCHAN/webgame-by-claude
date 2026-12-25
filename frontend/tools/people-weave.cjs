// What people's clothes are woven of, seen from near (public/models/people/weave.avif): six squares one under the other, red and
// green = the normal's x and y (0.5 = flat, green up the picture), blue = how bright against the mean (0.5 = the mean).
//   node tools/people-weave.cjs <folder of unpacked 1K-JPG materials>      (Fabric036, Fabric018, Fabric069, Fabric030, Leather037)
// The photographs are ambientCG's (CC0, docs/ASSETS.md); the pores are worked out here. How wide each square is in reality stands in
// PeopleView.ts (`WOVEN`).
const { join, resolve } = require('node:path'), { statSync } = require('node:fs');
const sharp = require('sharp');

const [from, out = resolve(__dirname, '../public/models/people/weave.avif')] = process.argv.slice(2), SIZE = 512;
if (!from) throw new Error('usage: node tools/people-weave.cjs <folder> [out]');
// [picture, how much of its slopes, how much of its light and dark]
const LAYERS = [['Fabric036', 1, 0.9], ['Fabric018', 1, 0.62], ['Fabric069', 1, 0.7], ['Fabric030', 1, 0.8], ['Leather037', 1, 0.5], null];

/** pores: one in each cell of a wavy grid, and fine lines between them */
function pores() {
  const n = 104, h = new Float32Array(SIZE * SIZE), dice = (i, j, k) => { const s = Math.sin(((i + n) % n) * 127.1 + ((j + n) % n) * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const u = (x / SIZE) * n, v = (y / SIZE) * n, i = Math.floor(u), j = Math.floor(v);
    let a = 9, b = 9, deep = 0;
    for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) {
      const d = Math.hypot(i + p + dice(i + p, j + q, 1) - u, j + q + dice(i + p, j + q, 2) - v);
      if (d < a) (b = a), (a = d), (deep = dice(i + p, j + q, 3)); else if (d < b) b = d;
    }
    h[y * SIZE + x] = -1.1 * deep * Math.exp(-((a / 0.26) ** 2)) - 0.45 * Math.exp(-(((b - a) / 0.16) ** 2));
  }
  const at = (x, y) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)], to = Buffer.alloc(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const o = 3 * (y * SIZE + x);
    to[o] = 127.5 - 40 * (at(x + 1, y) - at(x - 1, y)), to[o + 1] = 127.5 + 40 * (at(x, y + 1) - at(x, y - 1)), to[o + 2] = 127.5 * (1 + 0.10 * (at(x, y) + 0.3));
  }
  return to;
}

(async () => {
  const all = [];
  for (const l of LAYERS) {
    if (!l) { all.push(pores()); continue; }
    const [id, slope, light] = l, file = (part) => join(from, id, `${id}_1K-JPG_${part}.jpg`), raw = (s) => s.resize(SIZE, SIZE, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
    const n = await raw(sharp(file('NormalGL')).toColourspace('srgb')), c = await raw(sharp(file('Color')).toColourspace('srgb')), to = Buffer.alloc(SIZE * SIZE * 3);
    const lit = Float32Array.from({ length: SIZE * SIZE }, (_, i) => 0.2126 * (c[3 * i] / 255) ** 2.2 + 0.7152 * (c[3 * i + 1] / 255) ** 2.2 + 0.0722 * (c[3 * i + 2] / 255) ** 2.2), mean = lit.reduce((s, v) => s + v, 0) / lit.length;
    const mid = [0, 1].map((q) => { let s = 0; for (let i = 0; i < SIZE * SIZE; i++) s += n[3 * i + q]; return s / SIZE / SIZE; });
    for (let i = 0; i < SIZE * SIZE; i++) {
      for (const q of [0, 1]) to[3 * i + q] = Math.max(0, Math.min(255, 127.5 + (n[3 * i + q] - mid[q]) * slope));
      to[3 * i + 2] = Math.max(0, Math.min(255, 127.5 * (1 + (lit[i] / mean - 1) * light)));
    }
    all.push(to);
  }
  await sharp(Buffer.concat(all), { raw: { width: SIZE, height: SIZE * all.length, channels: 3 } }).avif({ quality: 62, chromaSubsampling: '4:4:4', effort: 6 }).toFile(out);
  console.log(out, `${(statSync(out).size / 1e3).toFixed(0)} kB`);
})();
