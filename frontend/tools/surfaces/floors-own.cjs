// The two sheets of the town's floors that nobody can photograph for us: `made/covers_*.png` (iron covers) and `made/masks_*.png`
// (what has happened to a floor: cracks, gum, stains, wear, leaves). Drawn from numbers, the same every time; not kept in git:
//   node tools/surfaces/floors-own.cjs && node tools/surface-arrays.cjs floors covers masks
// covers: two by two, each 0.66 m wide with its iron 0.62 m across: rows of studs, rings of bars, a leaf-and-ring figure of our own, a plain
//   lattice (the small covers' own). masks, 4 m wide, read as numbers and not as colours: red cracks, green spots (½ nothing, under it gum, over it
//   pale specks), blue stains, the height the wear (every value as often as any other: a threshold is a share of the ground); the roughness a
//   slower wear, the occlusion the leaves that lie about.
const fs = require('fs'), path = require('path'), sharp = require('sharp');
const OUT = path.join(__dirname, 'made'), N = 1024;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => ((v = clamp((v - a) / (b - a))), v * v * (3 - 2 * v));
const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const rnd = (a, b, c = 0) => {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + Math.imul(c | 0, 977), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d), (h = Math.imul(h ^ (h >>> 12), 0x297a2d39)), (h ^= h >>> 15);
  return (h >>> 0) / 4294967296;
};
const wrap = (i, n) => ((i % n) + n) % n;
/** a tile's own noise, `n` cells across it */
const noise = (x, y, n, salt) => {
  const u = x * n, v = y * n, i = Math.floor(u), j = Math.floor(v), a = smooth(0, 1, u - i), b = smooth(0, 1, v - j), at = (p, q) => rnd(wrap(i + p, n), wrap(j + q, n), salt);
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
};
const fbm = (x, y, n, salt, octaves, keep = 0.55) => {
  let s = 0, w = 0, a = 1;
  for (let o = 0; o < octaves; o++, a *= keep) (s += a * noise(x, y, n << o, salt + o)), (w += a);
  return s / w;
};
/** the edges of a mosaic of `n` × `n` cells: how far the place is from the nearest edge (in tiles), and a number of that edge's own */
function edge(x, y, n, salt) {
  const u = x * n, v = y * n, i = Math.floor(u), j = Math.floor(v), near = [];
  for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) {
    const a = wrap(i + p, n), b = wrap(j + q, n), dx = i + p + 0.1 + 0.8 * rnd(a, b, salt) - u, dy = j + q + 0.1 + 0.8 * rnd(a, b, salt + 1) - v;
    near.push([dx * dx + dy * dy, b * n + a, dx, dy]);
  }
  near.sort((s, t) => s[0] - t[0]);
  const [f, g] = near, lx = g[2] - f[2], ly = g[3] - f[3], L = Math.hypot(lx, ly) || 1;
  return [((((f[2] + g[2]) / 2) * lx + ((f[3] + g[3]) / 2) * ly) / L) / n, rnd(Math.min(f[1], g[1]), Math.max(f[1], g[1]), salt + 2)];
}
/** every value as often as any other */
function level(v) {
  const order = Uint32Array.from(v.keys()).sort((a, b) => v[a] - v[b]), out = new Float32Array(v.length);
  order.forEach((k, r) => (out[k] = r / (v.length - 1)));
  return out;
}
const save = (name, data, channels) => sharp(Buffer.from(Uint8Array.from(data, (v) => Math.round(clamp(v) * 255)).buffer), { raw: { width: N, height: N, channels } }).png({ compressionLevel: 9 }).toFile(path.join(OUT, name));
/** x and y of the way up over heights `h` (texels), as a normal map (y up the picture); `wrapAt`: where the picture repeats */
function normals(h, wrapAt = N) {
  const out = new Float32Array(N * N * 3), at = (i, j) => h[(Math.floor(j / wrapAt) * wrapAt + wrap(j, wrapAt)) * N + Math.floor(i / wrapAt) * wrapAt + wrap(i, wrapAt)];
  const cell = (k, d) => Math.floor(k / wrapAt) * wrapAt + wrap(k + d, wrapAt);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = h[j * N + cell(i, 1)] - h[j * N + cell(i, -1)], dy = h[cell(j, 1) * N + i] - h[cell(j, -1) * N + i], l = Math.hypot(dx / 2, dy / 2, 1), o = 3 * (j * N + i);
    (out[o] = -dx / 2 / l / 2 + 0.5), (out[o + 1] = dy / 2 / l / 2 + 0.5), (out[o + 2] = 1 / l / 2 + 0.5);
  }
  void at;
  return out;
}

async function covers() {
  const M = N / 2, W = 0.66, R = 0.31, high = new Float32Array(N * N), worn = new Float32Array(N * N);
  /** 1 on raised iron, 0 in the ground of the pattern; (x, y) m from the middle, a pattern of its own each */
  const box = (x, y, w, h, soft = 0.0016) => smooth(soft, -soft, Math.max(Math.abs(x) - w / 2, Math.abs(y) - h / 2));
  const patterns = [
    // rows of studs, every other row half a step on, and a smooth plate for the number in the middle
    (x, y) => {
      const s = 0.034, row = Math.round(y / (s * 0.75)), u = x / s + (row & 1) * 0.5;
      return Math.hypot(x, y) < 0.052 ? box(x, y, 0.07, 0.045) : box((u - Math.round(u)) * s, y - row * s * 0.75, 0.021, 0.0155);
    },
    // rings of bars
    (x, y) => {
      const r = Math.hypot(x, y), a = Math.atan2(y, x), ring = Math.floor(r / 0.042);
      if (ring === 0) return smooth(0.026, 0.023, r);
      const n = Math.round((ring * 0.264) / 0.05), t = ((a / (2 * Math.PI)) * n + (ring & 1) * 0.5) % 1, u = (t < 0 ? t + 1 : t) - 0.5;
      return box(u * ((2 * Math.PI * r) / n), r - (ring + 0.5) * 0.042, ((2 * Math.PI * r) / n) - 0.013, 0.029);
    },
    // eight leaves round a ring, studs between them
    (x, y) => {
      const r = Math.hypot(x, y), a = Math.atan2(y, x), t = Math.abs((((a / Math.PI) * 4 + 9) % 1) - 0.5) * 2, w = 0.5 + 0.5 * Math.cos(((r - 0.155) / 0.085) * Math.PI);
      const leaf = r > 0.07 && r < 0.24 ? smooth(0.03, -0.03, 1 - t - 0.62 * w) * smooth(0.004, 0.0075, Math.abs((1 - t) * r * 0.39) + (r < 0.1 ? 0.004 : 0)) : 0;
      const u = ((a / Math.PI) * 24 + 48) % 1, rim = box((u - 0.5) * r * 0.131, r - 0.262, 0.022, 0.017), hub = Math.max(smooth(0.05, 0.047, r) * smooth(0.034, 0.037, r), smooth(0.02, 0.017, r));
      return Math.max(leaf, rim, hub);
    },
    // a lattice of short bars that change their way
    (x, y) => {
      const s = 0.036, i = Math.round(x / s), j = Math.round(y / s), u = x - i * s, v = y - j * s;
      return (i + j) & 1 ? box(u, v, 0.029, 0.0105) : box(u, v, 0.0105, 0.029);
    },
  ];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = Math.floor(j / M) * 2 + Math.floor(i / M), x = ((i % M) + 0.5) / M - 0.5, y = ((j % M) + 0.5) / M - 0.5, X = x * W, Y = y * W, r = Math.hypot(X, Y);
    const inside = smooth(R - 0.031, R - 0.034, r), rim = smooth(R - 0.03, R - 0.027, r) * smooth(R - 0.002, R - 0.005, r), key = Math.min(1, smooth(0.011, 0.014, Math.hypot(X, Math.abs(Y) - 0.2)) + (q === 2 ? 1 : 0));
    const h = Math.max(inside * patterns[q](X, Y) * key, rim) * (r < R ? 1 : 0), k = j * N + i;
    high[k] = h - 0.9 * smooth(R - 0.0055, R - 0.002, r) * smooth(R + 0.009, R + 0.004, r) * 1.2 - (1 - key) * inside * 1.4 - 0.5 * smooth(0.0035, 0.0015, Math.abs(r - R + 0.0325));
    worn[k] = fbm(i / N, j / N, 24, 5, 5);
  }
  const c = new Float32Array(N * N * 3), r = new Float32Array(N * N), a = new Float32Array(N * N), scale = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) {
    const h = clamp(high[k]), dirt = smooth(0.35, 0.65, worn[k]);
    // (feet and tyres keep what stands up bright; rust and dirt lie between)
    const top = [0.105, 0.1, 0.094], deep = [0.045 + 0.02 * dirt, 0.036 + 0.014 * dirt, 0.028 + 0.01 * dirt];
    for (let q = 0; q < 3; q++) c[3 * k + q] = srgb((deep[q] + (top[q] * (0.75 + 0.5 * worn[k]) - deep[q]) * h) * (high[k] < 0 ? 0.35 : 1));
    r[k] = 0.72 - 0.3 * h + 0.12 * (worn[k] - 0.5), (a[k] = 0.45 + 0.55 * clamp(high[k] + 0.25)), (scale[k] = high[k] * 3.2);
  }
  await Promise.all([save('covers_c.png', c, 3), save('covers_n.png', normals(scale, M), 3), save('covers_r.png', r, 1), save('covers_h.png', high.map((v) => 0.55 + 0.42 * v), 1), save('covers_a.png', a, 1)]);
}

async function masks() {
  const c = new Float32Array(N * N * 3), high = new Float32Array(N * N), wear = new Float32Array(N * N), slow = new Float32Array(N * N), leaves = new Float32Array(N * N), spots = new Float32Array(N * N).fill(0.5);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N, y = (j + 0.5) / N, k = j * N + i;
    const wx = x + (fbm(x, y, 9, 21, 4) - 0.5) * 0.05 + (noise(x, y, 160, 3) - 0.5) * 0.0035, wy = y + (fbm(x, y, 9, 31, 4) - 0.5) * 0.05 + (noise(x, y, 160, 4) - 0.5) * 0.0035;
    // cracks: a few long ones, and where the ground has given way the net of short ones between them
    const [a, ra] = edge(wx, wy, 5, 41), [b, rb] = edge(wx, wy, 23, 51), weak = smooth(0.52, 0.66, fbm(x, y, 4, 61, 3)), thick = 0.5 + 0.9 * noise(x, y, 30, 71);
    const long = ra < 0.42 ? smooth(1.7, 0.4, (a * N) / thick) : 0, net = rb < 0.75 ? smooth(1.4, 0.3, (b * N) / thick) * weak : 0;
    c[3 * k] = Math.max(long, 0.8 * net);
    high[k] = -3 * c[3 * k];
    wear[k] = 0.42 * fbm(x, y, 14, 81, 3) + 0.34 * fbm(x, y, 70, 91, 3) + 0.24 * noise(x, y, 420, 95);
    slow[k] = fbm(x, y, 5, 101, 5, 0.62);
    // stains: what was spilt lies in one another's edges
    const s = fbm(x + 0.02 * noise(x, y, 40, 7), y, 7, 111, 5, 0.5), t = fbm(x, y + 0.02 * noise(x, y, 40, 8), 13, 121, 4, 0.5);
    c[3 * k + 2] = clamp(0.75 * smooth(0.55, 0.66, s) + 0.5 * smooth(0.6, 0.68, t) + 0.3 * smooth(0.012, 0.002, Math.abs(s - 0.56)));
  }
  /** `n` things of a kind at places of their own, each asked for at every texel within `r` of it (tiles) */
  const scatter = (n, salt, r, put) => {
    for (let q = 0; q < n; q++) {
      const px = rnd(q, 1, salt), py = rnd(q, 2, salt), R = Math.ceil(r * N) + 1, i0 = Math.floor(px * N), j0 = Math.floor(py * N);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) put(wrap(j0 + j, N) * N + wrap(i0 + i, N), (i0 + i + 0.5) / N - px, (j0 + j + 0.5) / N - py, q);
    }
  };
  scatter(150, 131, 0.0075, (k, x, y, q) => {
    const r = 0.0022 + 0.0034 * rnd(q, 3, 131) ** 1.5, a = Math.atan2(y, x), d = Math.hypot(x, y) / (r * (1 + 0.22 * Math.sin(2 * a + 6 * rnd(q, 4, 131)) + 0.1 * Math.sin(5 * a + 9 * rnd(q, 5, 131))));
    spots[k] = Math.min(spots[k], 0.5 - 0.5 * (0.4 + 0.6 * rnd(q, 6, 131)) * smooth(1.15, 0.8, d));
  });
  scatter(90, 141, 0.004, (k, x, y, q) => {
    const a = 6.3 * rnd(q, 4, 141), u = x * Math.cos(a) + y * Math.sin(a), v = y * Math.cos(a) - x * Math.sin(a), d = Math.max(Math.abs(u) / (0.0009 + 0.0018 * rnd(q, 5, 141)), Math.abs(v) / (0.0006 + 0.0006 * rnd(q, 6, 141)));
    spots[k] = Math.max(spots[k], 0.5 + 0.5 * (0.3 + 0.7 * rnd(q, 7, 141)) * smooth(1.4, 0.8, d));
  });
  scatter(170, 151, 0.0125, (k, x, y, q) => {
    const a = 6.3 * rnd(q, 4, 151), L = 0.0055 + 0.0065 * rnd(q, 5, 151), u = (x * Math.cos(a) + y * Math.sin(a)) / L, v = (y * Math.cos(a) - x * Math.sin(a)) / L;
    const wide = 0.42 * (1 - u * u) ** 0.8 * (1 - 0.25 * u), body = Math.abs(u) < 1 ? smooth(0.06, -0.06, Math.abs(v) - wide) : 0, stalk = u > 0.95 && u < 1.6 ? smooth(0.1, 0.04, Math.abs(v)) : 0;
    leaves[k] = Math.max(leaves[k], (0.45 + 0.55 * rnd(q, 6, 151)) * Math.max(body * (1 - 0.35 * smooth(0.09, 0.02, Math.abs(v))), stalk));
  });
  for (let k = 0; k < N * N; k++) c[3 * k + 1] = spots[k], (high[k] += (spots[k] < 0.5 ? 1 - 2 * spots[k] : 0) * 1.2 + leaves[k] * 2);
  await Promise.all([save('masks_c.png', c.map(srgb), 3), save('masks_n.png', normals(high), 3), save('masks_r.png', level(slow), 1), save('masks_h.png', level(wear), 1), save('masks_a.png', leaves, 1)]);
}

fs.mkdirSync(OUT, { recursive: true });
Promise.all([covers(), masks()]).then(() => console.log(`written to ${OUT}`));
