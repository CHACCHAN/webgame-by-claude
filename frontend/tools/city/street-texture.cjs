// The town's asphalt: the scanned photo (textures/asphalt_albedo.webp, CC0) without its pale stains, which showed
// every 2.7 m on the wide, straight streets. What is slower than a hand's width is divided out; the stones stay.
//   node tools/city/street-texture.cjs     → public/textures/terrain/{512,1024}/street_c.webp
const path = require('path');
const sharp = require('sharp');

const DIR = path.join(__dirname, '../../public/textures');
const SLOW = 22; // px of 1024: a box of this half width, three times (≈ a bell of 7 cm)

/** mean over a box, round the picture's edges (it tiles) */
function box(a, n, r) {
  const out = new Float32Array(a.length), w = 2 * r + 1;
  const pass = (from, to, step, line) => {
    for (let k = 0; k < n; k++) {
      const o = k * line;
      let s = 0;
      for (let i = -r; i <= r; i++) s += from[o + ((i + n) % n) * step];
      for (let i = 0; i < n; i++) {
        to[o + i * step] = s / w;
        s += from[o + ((i + r + 1) % n) * step] - from[o + ((i - r + n) % n) * step];
      }
    }
  };
  const mid = new Float32Array(a.length);
  pass(a, mid, 1, n), pass(mid, out, n, 1);
  return out;
}

(async () => {
  const { data, info } = await sharp(path.join(DIR, 'asphalt_albedo.webp')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.width, m = n * n, out = Buffer.alloc(m * 3);
  // (one level for all three channels: a stain is paler, the stones keep their own colours)
  const level = new Float32Array(m);
  for (let i = 0; i < m; i++) level[i] = (data[3 * i] * 0.3 + data[3 * i + 1] * 0.59 + data[3 * i + 2] * 0.11) / 255;
  const mean = level.reduce((s, v) => s + v, 0) / m;
  let slow = level;
  for (let k = 0; k < 3; k++) slow = box(slow, n, SLOW);
  let most = 0, least = 9;
  for (let i = 0; i < m; i++) {
    const g = mean / slow[i];
    most = Math.max(most, g), least = Math.min(least, g);
    // (a stain is flatter than the asphalt round it as well: the grain is given back its strength)
    for (let c = 0; c < 3; c++) out[3 * i + c] = Math.min(255, Math.max(0, Math.round(data[3 * i + c] * g)));
  }
  console.log(`mean ${mean.toFixed(3)}, corrected by ${least.toFixed(2)} … ${most.toFixed(2)}`);
  for (const size of [1024, 512]) {
    const f = path.join(DIR, `terrain/${size}/street_c.webp`), r = await sharp(out, { raw: { width: n, height: n, channels: 3 } }).resize(size, size).webp({ quality: 82 }).toFile(f);
    console.log(path.relative(process.cwd(), f), r.size);
  }
})();
