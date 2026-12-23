// The leaves of the town's hedges and pot plants, laid one by one: a tile of 60 cm of clipped azalea that repeats.
//   node tools/city/leaves.cjs     → public/textures/city/leaves.webp, leaves-1k.webp (half the size)
// Red: how much of its colour a leaf shows there (its own shade, the shade of those over it, the pale midrib); green
// and blue: which way it is turned (the normal's slopes along u and v, 0.5 = flat); alpha: is there a leaf near the
// outside at all (what is cut away where the plant ends).
const path = require('path');
const sharp = require('sharp');

const N = 1024, METRES = 0.6, PX = N / METRES, TAU = Math.PI * 2;
let seed = 20261224;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0), seed / 4294967296), range = (a, b) => a + (b - a) * rnd();

const shade = new Float32Array(N * N).fill(0.16), nu = new Float32Array(N * N), nv = new Float32Array(N * N), top = new Float32Array(N * N).fill(-1);
const LEAVES = 2600;
for (let k = 0; k < LEAVES; k++) {
  // from the inside out; whorls of five round a twig's end, as an azalea has them
  const deep = k / LEAVES, twig = [rnd() * N, rnd() * N], n = 3 + Math.floor(rnd() * 3), first = rnd() * TAU;
  for (let j = 0; j < n; j++) {
    const a = first + (j / n) * TAU + range(-0.3, 0.3), L = range(0.022, 0.04) * PX, W = L * range(0.36, 0.46), c = Math.cos(a), s = Math.sin(a);
    // (it hangs outwards from the twig: its tip is lower, and turned that way)
    const droop = range(0.15, 0.6), roll = range(-0.35, 0.35), own = range(0.7, 1.1) * (0.2 + 0.8 * deep ** 2.2);
    for (let y = Math.floor(twig[1] - L); y <= twig[1] + L; y++) for (let x = Math.floor(twig[0] - L); x <= twig[0] + L; x++) {
      const dx = x + 0.5 - twig[0], dy = y + 0.5 - twig[1], u = (dx * c + dy * s) / L, v = (-dx * s + dy * c) / W;
      if (u < 0.04 || u > 1) continue;
      const half = 0.5 * Math.sin(Math.PI * u ** 0.86) ** 0.85;
      if (Math.abs(v) > half) continue;
      const z = deep + 0.03 * (1 - u * droop) - 0.01 * Math.abs(v), i = ((y + N) % N) * N + ((x + N) % N);
      if (z < top[i]) continue;
      top[i] = z;
      const fold = Math.sign(v) * 0.32 * (1 - Math.exp(-Math.abs(v) * 9)), rib = Math.exp(-((v * W) ** 2) / 1.6) * (1 - u * 0.6);
      const tu = droop * (0.35 + u), tv = roll + fold;
      (nu[i] = c * tu - s * tv), (nv[i] = s * tu + c * tv);
      // paler at the rib, darker where it goes under its neighbours at the twig
      shade[i] = own * (0.62 + 0.38 * Math.min(1, u * 2.4)) * (1 + 0.28 * rib) * (1 - 0.12 * Math.abs(v) / half);
    }
  }
}
// what lies lower than the leaves round it gets less light
const R = 7, sum = Float32Array.from(top), step = (from, to, dx, dy) => {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (let k = -R; k <= R; k++) s += from[((y + k * dy + N) % N) * N + ((x + k * dx + N) % N)];
    to[y * N + x] = s / (2 * R + 1);
  }
};
const mid = new Float32Array(N * N);
step(sum, mid, 1, 0), step(mid, sum, 0, 1);
// (three fifths of the outermost layer are leaves, the rest is cut away)
const OUTER = Float32Array.from(top).sort()[Math.floor(N * N * 0.4)];
const out = Buffer.alloc(N * N * 4), byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
let there = 0;
for (let i = 0; i < N * N; i++) {
  const under = Math.max(0, sum[i] - top[i]), cover = top[i] > OUTER ? 1 : 0;
  there += cover;
  out[4 * i] = byte((shade[i] * (1 - Math.min(0.6, under * 2.2))) / 1.25), out[4 * i + 1] = byte(0.5 + 0.5 * Math.max(-1, Math.min(1, nu[i]))), out[4 * i + 2] = byte(0.5 + 0.5 * Math.max(-1, Math.min(1, nv[i]))), out[4 * i + 3] = cover * 255;
}
(async () => {
  console.log(`${((100 * there) / (N * N)).toFixed(0)} % of the outermost layer is leaf`);
  for (const [size, name] of [[1024, 'leaves'], [512, 'leaves-1k']]) {
    const f = path.join(__dirname, `../../public/textures/city/${name}.webp`), r = await sharp(out, { raw: { width: N, height: N, channels: 4 } }).resize(size, size, { kernel: 'cubic' }).webp({ quality: 80, alphaQuality: 90, exact: true }).toFile(f);
    console.log(path.relative(process.cwd(), f), r.size);
  }
  if (process.argv[2]) await sharp(out, { raw: { width: N, height: N, channels: 4 } }).extractChannel(0).toFile(`${process.argv[2]}-shade.png`), await sharp(out, { raw: { width: N, height: N, channels: 4 } }).extractChannel(3).toFile(`${process.argv[2]}-cut.png`);
})();
