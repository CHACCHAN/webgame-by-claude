// Paints the one picture all the loose things of Shinjuku's streets share (`src/game/city/things/`): boards, banners,
// posters, leaves, spokes, bags, crates and the plain surfaces they are made of. All of it is drawn here from numbers.
//   FONTS=<dir> node tools/city/things-atlas.cjs [out dir]      (default public/models/things)
//     → things.webp    2048 × 2048: colour; alpha = what is there (cut-outs) or how much of a thing's own colour it takes
//       things-n.webp  1024 × 1024: normal x, normal y, roughness; alpha = 0.5 (no metal) … 1 (metal): where it is 0 the
//                      encoder throws the other three away
//       and src/game/city/things/atlas.json: where each cell lies (x, y, w, h in px of 2048, y from the top)
//   --png also writes what it painted as PNG files, for looking at.
// The shops on the boards are the town's own invented ones (`signs.cjs`), the lit stands show its projecting signs (cut
// from public/textures/city/signs.webp and more.webp: `src/game/city/things/stands.json` says which); what is not a name is the plain word for what is sold. FONTS as for `signs.cjs`.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { chromium, executablePath } = require('../browser.cjs');

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const FONTS = process.env.FONTS, OUT = args[0] || path.join(__dirname, '../../public/models/things'), S = 2048;
if (!FONTS) {
  console.error('FONTS=<folder of unpacked @fontsource packages> node tools/city/things-atlas.cjs [out dir]');
  process.exit(1);
}
const FAMILIES = {
  'zen-kaku-gothic-new': ['700', '900'], 'shippori-mincho': ['700', '800'], 'dela-gothic-one': ['400'], 'reggae-one': ['400'], 'potta-one': ['400'], 'yusei-magic': ['400'], 'kaisei-decol': ['700'],
  'yuji-syuku': ['400'], 'mochiy-pop-one': ['400'], 'zen-antique': ['400'], 'm-plus-rounded-1c': ['800'], 'rocknroll-one': ['400'],
};

/** the projecting signs on the lit stands: region (`signs.ts`) and cell */
const STANDS = require('../../src/game/city/things/stands.json');
/** the cells: name, width, height (px) */
const SWATCHES = ['paint', 'chrome', 'alu', 'galva', 'black', 'grey', 'white', 'tyre', 'saddle', 'brown', 'wood', 'pine', 'terra', 'glaze', 'soil', 'stone', 'bottle', 'cap', 'red', 'lens', 'chain', 'vinyl', 'cloth', 'steel', 'orange', 'foam', 'lid', 'rope'];
const CELLS = [
  ...Array.from({ length: 16 }, (_, i) => [`board${i}`, 208, 312]),
  ...Array.from({ length: 16 }, (_, i) => [`lit${i}`, 96, 288]),
  ...Array.from({ length: 7 }, (_, i) => [`flag${i}`, 128, 384]),
  ...Array.from({ length: 8 }, (_, i) => [`leaf${i}`, 256, 256]),
  ['spokes', 256, 256], ['mesh', 256, 256], ['bag0', 256, 256], ['bag1', 256, 256], ['net', 256, 256],
  ['crate0', 256, 176], ['crate1', 256, 176], ['crate2', 256, 176], ['crateend', 208, 176], ['cratetop', 176, 144],
  ['cone', 64, 192], ['cone1', 64, 192], ['post', 64, 192], ['bar', 256, 48], ['bin', 128, 256], ['bin1', 128, 256], ['carton', 192, 128], ['cartontop', 192, 128], ['fish', 192, 80], ['chalkledge', 128, 32],
  ...SWATCHES.map((n) => [n, 128, 128]),
];
// (what came later finds its place after all the others: their places are in the model file, too)
const LATER = STANDS.slice(16).map((_, i) => [`lit${16 + i}`, 96, 288]);

/** each cell its place: the tallest first, each where it wastes least */
function pack(...lists) {
  const free = [[0, 0, S, S]], at = {}, order = (a, b) => b[2] - a[2] || b[1] - a[1] || (a[0] < b[0] ? -1 : 1);
  for (const [name, w, h] of lists.flatMap((l) => [...l].sort(order))) {
    let best = null, least = Infinity;
    for (const f of free) if (f[2] >= w && f[3] >= h) {
      const s = Math.min(f[2] - w, f[3] - h) * 4096 + f[1];
      if (s < least) (least = s), (best = f);
    }
    if (!best) throw new Error(`no room for ${name}`);
    const [x, y] = best;
    at[name] = [x, y, w, h];
    for (const f of free.splice(0)) {
      const [a, b, c, d] = f;
      if (x >= a + c || x + w <= a || y >= b + d || y + h <= b) {
        free.push(f);
        continue;
      }
      if (x > a) free.push([a, b, x - a, d]);
      if (x + w < a + c) free.push([x + w, b, a + c - x - w, d]);
      if (y > b) free.push([a, b, c, y - b]);
      if (y + h < b + d) free.push([a, y + h, c, b + d - y - h]);
    }
    for (let i = free.length - 1; i >= 0; i--) if (free.some((o, j) => j !== i && o[0] <= free[i][0] && o[1] <= free[i][1] && o[0] + o[2] >= free[i][0] + free[i][2] && o[1] + o[3] >= free[i][1] + free[i][3] && (j < i || o.join() !== free[i].join()))) free.splice(i, 1);
  }
  return at;
}

/** what the page draws (runs in the browser) */
async function draw(at, S, sheets, stands) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#777', g.fillRect(0, 0, S, S);
  const F = {
    kaku: '900 100px "Zen Kaku Gothic New"', kakub: '700 100px "Zen Kaku Gothic New"', mincho: '800 100px "Shippori Mincho"', dela: '400 100px "Dela Gothic One"', reggae: '400 100px "Reggae One"', potta: '400 100px "Potta One"',
    yusei: '400 100px "Yusei Magic"', decol: '700 100px "Kaisei Decol"', brush: '400 100px "Yuji Syuku"', pop: '400 100px "Mochiy Pop One"', antique: '400 100px "Zen Antique"', round: '800 100px "M PLUS Rounded 1c"', rock: '400 100px "RocknRoll One"',
  };
  let seed = 11;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647), range = (a, b) => a + rnd() * (b - a), pick = (l) => l[Math.floor(rnd() * l.length)];
  // alpha, height (px), roughness and metal of every pixel
  const A = new Uint8Array(S * S).fill(255), H = new Float32Array(S * S), R = new Float32Array(S * S).fill(0.6), M = new Uint8Array(S * S);

  // ---- noise
  const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, s = 0) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };
  const fbm = (x, y, n = 4, s = 0) => { let v = 0, a = 0.5, t = 0; for (let k = 0; k < n; k++, x *= 2.03, y *= 2.03, a *= 0.5) (v += a * noise(x, y, s + k)), (t += a); return v / t; };
  const ridge = (x, y, n = 3, s = 0) => { let v = 0, a = 0.5, t = 0; for (let k = 0; k < n; k++, x *= 2.1, y *= 2.1, a *= 0.5) (v += a * (1 - Math.abs(2 * noise(x, y, s + k) - 1))), (t += a); return v / t; };
  const sat = (v) => Math.min(1, Math.max(0, v)), smooth = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  /** text set to fill a box (stretched a little at most), one line or upright */
  const text = (c, t, x, y, w, h, font, fill, { line, thick = 0, upright = false, stretch = 1.25, align = 'center' } = {}) => {
    c.save();
    c.font = F[font], c.textBaseline = 'alphabetic', c.textAlign = 'left', c.lineJoin = 'round';
    const paint = (str, bx, by, bw, bh) => {
      const m = c.measureText(str), tw = m.actualBoundingBoxRight + m.actualBoundingBoxLeft || 1, th = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || 1;
      let sx = bw / tw, sy = bh / th;
      if (sx > sy * stretch) sx = sy * stretch;
      if (sy > sx * stretch) sy = sx * stretch;
      const ox = align === 'left' ? bx : align === 'right' ? bx + bw - tw * sx : bx + (bw - tw * sx) / 2;
      c.save(), c.translate(ox + m.actualBoundingBoxLeft * sx, by + (bh - th * sy) / 2 + m.actualBoundingBoxAscent * sy), c.scale(sx, sy);
      if (line) (c.strokeStyle = line), (c.lineWidth = thick / Math.min(sx, sy)), c.strokeText(str, 0, 0);
      (c.fillStyle = fill), c.fillText(str, 0, 0), c.restore();
    };
    if (upright) {
      const cs = [...t], step = h / cs.length;
      cs.forEach((q, i) => {
        if (q === 'ー') return c.save(), c.translate(x + w / 2, y + step * (i + 0.5)), c.rotate(Math.PI / 2), c.scale(1, -1), paint(q, -step * 0.36, -w * 0.08, step * 0.72, w * 0.16), c.restore();
        const small = /[ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/.test(q), e = Math.min(w, step) * (small ? 0.66 : 0.9);
        paint(q, x + (w - e) / 2 + (small ? e * 0.12 : 0), y + step * i + (step - e) / 2, e, e);
      });
    } else paint(t, x, y, w, h);
    c.restore();
  };

  /** a cell painted with the canvas */
  const cell = (name, body) => {
    const [x, y, w, h] = at[name];
    g.save(), g.beginPath(), g.rect(x, y, w, h), g.clip(), g.translate(x, y), body(g, w, h), g.restore();
  };
  /** … worked over pixel by pixel: `f(u, v, r, g, b, i)` gives { c: [r, g, b] (0 … 255), a, h, r, m } or part of it */
  const each = (name, f) => {
    const [x, y, w, h] = at[name], d = g.getImageData(x, y, w, h), q = d.data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = 4 * (j * w + i), o = (y + j) * S + x + i, v = f((i + 0.5) / w, (j + 0.5) / h, q[k], q[k + 1], q[k + 2], i, j);
      if (v.c) (q[k] = v.c[0]), (q[k + 1] = v.c[1]), (q[k + 2] = v.c[2]);
      if (v.a !== undefined) A[o] = Math.round(sat(v.a) * 255);
      if (v.h !== undefined) H[o] = v.h;
      if (v.r !== undefined) R[o] = v.r;
      if (v.m !== undefined) M[o] = Math.round(sat(v.m) * 255);
    }
    g.putImageData(d, x, y);
  };
  /** a picture painted apart, the size of a cell: what is drawn there, 0 … 1 */
  const layer = (name, body) => {
    const [, , w, h] = at[name], c = document.createElement('canvas');
    (c.width = w), (c.height = h);
    const q = c.getContext('2d', { willReadFrequently: true });
    body(q, w, h);
    return q.getImageData(0, 0, w, h).data;
  };
  const grey = (v) => [v, v, v], hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), mul = (c, k) => c.map((v) => v * k), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  // ------------------------------------------------------------------ plain surfaces
  // (the weight of a thing's own colour runs from 0.5 = none to 1 = all in alpha: an alpha of 0 would lose what is under it)
  const own = (t) => 0.5 + 0.5 * t;
  each('paint', (u, v, r, gg, b, i, j) => { const chip = smooth(0.80, 0.84, fbm(u * 26, v * 26, 3, 5)) * smooth(0.45, 0.7, fbm(u * 3, v * 3, 2, 9)), d = 0.86 + 0.14 * fbm(u * 5, v * 5, 4, 2); return { c: mix(grey(236 * d), [104, 70, 48], chip), a: own(1 - chip), h: -0.7 * chip + 0.05 * hash(i, j, 3), r: 0.3 + 0.22 * fbm(u * 6, v * 6, 3, 7) + 0.4 * chip, m: 0 }; });
  const metal = (name, tone, rough, stain, seedOf, brushed = 0) => each(name, (u, v, r, gg, b, i, j) => { const rust = smooth(0.62, 0.86, fbm(u * 9, v * 9, 4, seedOf)) * stain, s = brushed * (hash(i, 0, seedOf) - 0.5); return { c: mix(mul(hex(tone), 0.9 + 0.12 * fbm(u * 4, v * 14, 3, seedOf + 3) + s * 0.1), [92, 58, 36], rust), a: 1, h: s * 0.5 + rust * 0.8 * hash(i, j, 1), r: rough + 0.14 * fbm(u * 12, v * 12, 3, seedOf + 6) + rust * 0.45, m: 1 - rust }; });
  metal('chrome', '#d2d5d8', 0.12, 0.5, 21), metal('alu', '#b9bdc0', 0.34, 0, 31, 1), metal('galva', '#9ba0a2', 0.42, 0.18, 41), metal('steel', '#c4c8ca', 0.38, 0, 51, 0.6);
  const plastic = (name, tone, rough, dirt, seedOf) => each(name, (u, v, r, gg, b, i, j) => { const f = fbm(u * 5, v * 5, 4, seedOf), s = smooth(0.5, 0.95, f) * dirt, scratch = ridge(u * 7 + v * 3, v * 40, 2, seedOf + 4) > 0.965 ? 0.06 : 0; return { c: mul(mix(hex(tone), [70, 62, 52], s), 0.94 + 0.12 * fbm(u * 19, v * 19, 2, seedOf + 1) + scratch), a: 1, h: 0.12 * hash(i, j, seedOf) - scratch * 6, r: rough + 0.2 * f + s * 0.2, m: 0 }; });
  plastic('black', '#1d1e20', 0.42, 0.25, 61), plastic('grey', '#6c7073', 0.45, 0.3, 65), plastic('white', '#d4d5d0', 0.4, 0.42, 69), plastic('orange', '#e2461a', 0.48, 0.34, 73), plastic('lid', '#d3d7d9', 0.44, 0.35, 77);
  each('tyre', (u, v, r, gg, b, i, j) => { const e = Math.abs(v - 0.5) * 2, tread = e < 0.62 ? 0.5 + 0.5 * Math.sin((u * 26 + (v > 0.5 ? e : -e) * 2.4) * Math.PI * 2) : 0, wall = e > 0.7 && e < 0.86 ? 1 : 0; return { c: mul(mix([32, 32, 33], [86, 80, 72], 0.35 * fbm(u * 6, v * 9, 3, 81) + (e < 0.5 ? 0.22 : 0)), 0.8 + 0.25 * tread + 0.1 * wall), a: 1, h: 1.6 * smooth(0.3, 0.7, tread), r: 0.86, m: 0 }; });
  each('saddle', (u, v, r, gg, b, i, j) => ({ c: mul([34, 33, 34], 0.85 + 0.4 * fbm(u * 9, v * 9, 3, 85)), a: 1, h: 0.8 * ridge(u * 22, v * 22, 2, 86), r: 0.5 + 0.15 * fbm(u * 4, v * 4, 2, 87), m: 0 }));
  each('brown', (u, v, r, gg, b, i, j) => ({ c: mul([96, 58, 34], 0.75 + 0.5 * fbm(u * 7, v * 7, 4, 88)), a: 1, h: 0.8 * ridge(u * 20, v * 20, 2, 89), r: 0.52, m: 0 }));
  const wood = (name, a, b, seedOf) => each(name, (u, v, r, gg, bb, i, j) => { const w = u * 5 + 0.9 * fbm(u * 3, v * 1.2, 3, seedOf), k = 0.5 + 0.5 * Math.sin(w * 11), fine = noise(u * 90, v * 5, seedOf + 1); return { c: mul(mix(hex(a), hex(b), 0.55 * k + 0.45 * fine), 0.9 + 0.2 * fbm(u * 3, v * 3, 2, seedOf + 5)), a: 1, h: 0.8 * fine + 0.5 * k, r: 0.62 + 0.18 * fine, m: 0 }; });
  wood('wood', '#2e1c12', '#4f3220', 91), wood('pine', '#a87c4e', '#c89f6c', 95);
  each('terra', (u, v, r, gg, b, i, j) => { const lime = smooth(0.5, 0.85, fbm(u * 4, v * 7, 4, 101)) * smooth(0.1, 0.9, v), moss = smooth(0.6, 0.9, fbm(u * 6, v * 6, 4, 103)) * smooth(0.5, 1, v); return { c: mix(mix(mul([168, 88, 56], 0.8 + 0.35 * fbm(u * 8, v * 8, 4, 100)), [206, 190, 172], 0.55 * lime), [70, 78, 48], 0.55 * moss), a: 1, h: 0.7 * fbm(u * 30, v * 30, 2, 104) + 0.3 * Math.sin(v * 120), r: 0.86, m: 0 }; });
  each('glaze', (u, v, r, gg, b, i, j) => { const run = smooth(0.35, 0.6, v + 0.25 * fbm(u * 7, 0.5, 3, 106)); return { c: grey(220 * (0.82 + 0.2 * fbm(u * 6, v * 6, 3, 107)) * (0.72 + 0.28 * run)), a: own(1), h: 0.2 * fbm(u * 12, v * 12, 2, 108), r: 0.18 + 0.12 * fbm(u * 9, v * 9, 2, 109), m: 0 }; });
  each('soil', (u, v, r, gg, b, i, j) => { const n = fbm(u * 16, v * 16, 4, 111), p = hash(i >> 1, j >> 1, 112) > 0.985; return { c: p ? [168, 160, 146] : mul([62, 44, 32], 0.5 + 0.95 * n), a: 1, h: 4 * n, r: 0.95, m: 0 }; });
  each('stone', (u, v, r, gg, b, i, j) => ({ c: mul([150, 147, 140], 0.7 + 0.4 * fbm(u * 9, v * 9, 5, 115) + 0.1 * (hash(i, j, 116) - 0.5)), a: 1, h: 1.6 * fbm(u * 30, v * 30, 3, 117), r: 0.9, m: 0 }));
  each('bottle', (u, v) => ({ c: mul([54, 24, 8], 0.8 + 0.5 * smooth(0.3, 0.5, u) * smooth(0.7, 0.5, u)), a: 1, h: 0, r: 0.08, m: 0 }));
  each('cap', (u, v, r, gg, b, i) => ({ c: mul([196, 170, 96], 0.8 + 0.3 * noise(u * 30, v * 4, 121)), a: 1, h: 0.6 * Math.sin(u * 130), r: 0.35, m: 0.8 }));
  each('red', (u, v, r, gg, b, i, j) => { const c = 0.5 + 0.5 * Math.sin((u + v) * 60) * Math.sin((u - v) * 60); return { c: mul([196, 14, 16], 0.6 + 0.5 * c), a: 1, h: 2 * c, r: 0.16, m: 0 }; });
  each('lens', (u, v) => { const c = 0.5 + 0.5 * Math.sin(u * 70); return { c: mul([226, 230, 232], 0.72 + 0.28 * c), a: 1, h: 2 * c, r: 0.1, m: 0 }; });
  each('chain', (u, v, r, gg, b, i, j) => { const l = Math.abs(((u * 20) % 1) - 0.5) * 2, on = Math.abs(v - 0.5) < 0.42 - 0.16 * smooth(0.4, 1, l); return { c: on ? mul([84, 78, 70], 0.6 + 0.6 * (1 - l)) : [14, 13, 12], a: 1, h: on ? 2 : 0, r: 0.5, m: on ? 0.9 : 0 }; });
  each('vinyl', (u, v, r, gg, b, i, j) => { const f = ridge(u * 5, v * 1.2, 3, 131); return { c: mul([214, 224, 230], 0.72 + 0.3 * f), a: 0.42 + 0.5 * smooth(0.72, 0.95, f), h: 3 * f, r: 0.12, m: 0 }; });
  each('cloth', (u, v, r, gg, b, i, j) => { const f = ridge(u * 6, v * 1.4, 3, 135); return { c: grey(120 + 120 * f * (0.92 + 0.1 * hash(i, j, 136))), a: own(1), h: 3 * f + 0.3 * ((i + j) & 1), r: 0.62, m: 0 }; });
  each('foam', (u, v, r, gg, b, i, j) => { let e = 9; const x = u * 22, y = v * 22; for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) { const a = Math.floor(x) + p, c = Math.floor(y) + q; e = Math.min(e, Math.hypot(a + hash(a, c, 141) - x, c + hash(a, c, 142) - y)); } return { c: mul([232, 234, 232], 0.9 + 0.1 * smooth(0.7, 0.2, e) - 0.16 * smooth(0.6, 0.95, fbm(u * 4, v * 4, 3, 143))), a: 1, h: -1.6 * smooth(0.35, 0.75, e), r: 0.78, m: 0 }; });
  each('rope', (u, v, r, gg, b, i, j) => { const t = 0.5 + 0.5 * Math.sin((u * 9 + v * 9) * 6.283); return { c: mul([198, 190, 170], 0.55 + 0.5 * t), a: 1, h: 2 * t, r: 0.9, m: 0 }; });
  each('chalkledge', (u, v) => ({ c: mul([70, 46, 30], 0.8 + 0.4 * noise(u * 60, v * 4, 146)), a: 1, h: 0, r: 0.7, m: 0 }));

  // ------------------------------------------------------------------ a wheel, a basket
  {
    // the spokes of one side of a wheel, 18 of its 36, crossed three by three, from the flange of the hub to the rim; a
    // reflector between two of them (hub, rim and tyre are shapes)
    const w = at.spokes[2], C = w / 2, ink = layer('spokes', (c) => {
      c.translate(C, C), (c.lineCap = 'butt'), (c.strokeStyle = '#fff'), (c.lineWidth = 1.5);
      for (let k = 0; k < 18; k++) { const a = (k / 18) * 6.2832, b = a + (k % 2 ? 1 : -1) * 0.95; c.beginPath(), c.moveTo(Math.cos(b) * 0.09 * C, Math.sin(b) * 0.09 * C), c.lineTo(Math.cos(a) * 0.99 * C, Math.sin(a) * 0.99 * C), c.stroke(); }
    }), lens = layer('spokes', (c) => { c.translate(C, C), c.rotate(0.6), (c.fillStyle = '#fff'), c.beginPath(), c.ellipse(0, -0.68 * C, 0.13 * C, 0.05 * C, 0, 0, 7), c.fill(); });
    each('spokes', (u, v, r0, g0, b0, i, j) => {
      const k = 4 * (j * w + i), s = ink[k + 3] / 255, l = lens[k + 3] / 255;
      if (l > 0.5) return { c: [236, 168, 40], a: 1, h: 1.5 * Math.abs(Math.sin(u * 90)), r: 0.2, m: 0 };
      return { c: [178, 181, 184], a: Math.max(0.02, 0.9 * s), h: 0, r: 0.3, m: 1 };
    });
  }
  each('mesh', (u, v, r, gg, b, i, j) => {
    // a wire every 25 mm across and every 50 mm down, on a panel of 40 cm: the cell is that panel
    const a = Math.abs(((u * 16) % 1) - 0.5) * 2, c = Math.abs(((v * 7) % 1) - 0.5) * 2, on = Math.max(smooth(0.76, 0.86, a), smooth(0.89, 0.94, c));
    return { c: [150, 153, 156], a: Math.max(0.02, on), h: 0, r: 0.3, m: 1 };
  });

  // ------------------------------------------------------------------ refuse
  for (const k of [0, 1]) {
    // a half clear bag: what is in it shows as dull patches behind white film; the film runs together at the knot (v = 0)
    cell(`bag${k}`, (c, w, h) => {
      c.fillStyle = '#b9bbb6', c.fillRect(0, 0, w, h);
      const tones = k ? ['#d8d6cc', '#8f8a7c', '#b7a58a', '#5f6a60', '#c9c4b4', '#7a6a58', '#a0522f', '#e4e2da'] : ['#e2e0d8', '#c7bfae', '#9aa5ac', '#6d7a86', '#b49a78', '#d9b7a0', '#7f8c70', '#4f5a68', '#c2402f', '#e8c23c'];
      for (let q = 0; q < 95; q++) { const x = range(-20, w), y = range(h * 0.24, h + 10), s = range(10, 46); c.save(), c.translate(x, y), c.rotate(range(0, 6.28)), (c.globalAlpha = range(0.35, 0.85)), (c.fillStyle = pick(tones)), c.beginPath(), c.roundRect(-s / 2, -s * range(0.2, 0.5), s, s * range(0.35, 0.8), s * 0.12), c.fill(), c.restore(); }
      (c.filter = 'blur(5px)'), c.drawImage(canvas, at[`bag${k}`][0], at[`bag${k}`][1], w, h, 0, 0, w, h), (c.filter = 'none');
    });
    each(`bag${k}`, (u, v, r, gg, b, i, j) => {
      // creases fan out from the knot and get lost in the bulge
      const top = smooth(0.62, 0.0, v), fan = ridge(u * 26, v * 1.7 + 3, 3, 151 + k), lump = ridge(u * 6 + 0.6 * fbm(u * 3, v * 3, 2, 157), v * 6, 3, 153 + k), crease = Math.max(top * smooth(0.55, 0.95, fan), 0.55 * smooth(0.74, 0.96, lump));
      const film = 0.52 + 0.34 * top + 0.2 * crease;
      return { c: mix([r, gg, b], [226, 229, 228], sat(film)).map((q) => q * (0.84 + 0.2 * crease + 0.08 * fbm(u * 8, v * 8, 2, 159))), a: 1, h: 9 * (top * fan * 0.7 + 0.8 * lump + 0.6 * fbm(u * 4, v * 4, 2, 161)), r: 0.2 + 0.16 * fbm(u * 7, v * 7, 2, 163), m: 0 };
    });
  }
  each('net', (u, v, r, gg, b, i, j) => {
    // the ward's net against crows: a fine square mesh, a thicker thread every so often
    const a = Math.abs((((u + v) * 28) % 1) - 0.5) * 2, c = Math.abs((((u - v + 2) * 28) % 1) - 0.5) * 2, on = Math.max(smooth(0.5, 0.72, a), smooth(0.5, 0.72, c));
    return { c: grey(215 * (0.75 + 0.3 * fbm(u * 9, v * 9, 3, 171))), a: Math.max(0.02, 0.92 * on), h: 1.5 * on, r: 0.7, m: 0 };
  });

  // ------------------------------------------------------------------ crates, boxes
  // (`WINDOW` in `yard.py` has the same numbers: from a few metres on the bottles behind it are only painted)
  const WINDOW = [0.2, 0.14, 0.8, 0.47];
  const crate = (name, W, { brand, ink: tone = '#ffffff', plate }) => {
    const ink = layer(name, (c, w, h) => {
      if (plate) (c.fillStyle = plate), c.beginPath(), c.roundRect(w * 0.12, h * 0.55, w * 0.76, h * 0.34, 4), c.fill();
      if (brand) text(c, brand, w * 0.16, h * 0.59, w * 0.68, h * 0.26, 'dela', tone, { stretch: 1.6 });
    });
    // the bottles behind the window: brown necks, broad shoulders, the next row darker between them
    const glass = layer(name, (c, w, h) => {
      c.fillStyle = '#0a0705', c.fillRect(0, 0, w, h);
      const mm = w / (448 * W), y = (up) => h - up * (h / 314);
      for (const [row, dim] of [[0.5, 0.45], [0, 1]]) for (let k = -1; k < 6; k++) {
        const x = (18 + 82 * (k + 0.5 + row)) * mm, q = c.createLinearGradient(x - 36 * mm, 0, x + 36 * mm, 0), t = (f) => `rgb(${[78, 36, 14].map((v) => Math.round(Math.min(255, v * f * dim))).join()})`;
        q.addColorStop(0, t(0.35)), q.addColorStop(0.3, t(1.9)), q.addColorStop(0.42, t(0.9)), q.addColorStop(0.8, t(0.6)), q.addColorStop(1, t(0.25));
        (c.fillStyle = q), c.beginPath(), c.moveTo(x - 14 * mm, y(296)), c.lineTo(x - 15 * mm, y(258)), c.quadraticCurveTo(x - 20 * mm, y(236), x - 36 * mm, y(196)), c.lineTo(x - 37 * mm, y(140)), c.lineTo(x + 37 * mm, y(140)), c.lineTo(x + 36 * mm, y(196)), c.quadraticCurveTo(x + 20 * mm, y(236), x + 15 * mm, y(258)), c.lineTo(x + 14 * mm, y(296)), c.fill();
      }
    });
    each(name, (u, v, r, gg, b, i, j) => {
      const w = at[name][2], k = 4 * (j * w + i), print = ink[k + 3] / 255, [l, t, e, f] = WINDOW, ax = (0.018 / 0.448) / W, ay = 0.018 / 0.314;
      // the window, its corners cut
      const inx = Math.min(u - l, e - u) / ax, iny = Math.min(v - t, f - v) / ay, inside = inx > 0 && iny > 0 && (inx > 1 || iny > 1 || inx + iny > 1);
      if (inside) return { c: mul([glass[k], glass[k + 1], glass[k + 2]], Math.min(1, 0.35 + 0.3 * iny)), a: own(0), h: -6, r: 0.3, m: 0 };
      const x = u * W, post = u < 0.055 / W || u > 1 - 0.055 / W ? 1 : 0, rim = v < 0.08 || v > 0.93 ? 1 : 0, belt = Math.abs(v - 0.505) < 0.016 ? 1 : 0, frame = Math.max(inx > -0.6 && iny > -0.6 ? 1 : 0, 0), rib = v < 0.5 && !frame && Math.abs(((x * 26) % 1) - 0.5) > 0.36 ? 0.7 : 0, relief = Math.max(post, rim, belt, frame * 0.8, rib);
      const dirt = smooth(0.45, 0.95, fbm(x * 6, v * 5, 4, 181)) * (0.3 + 0.7 * v), wear = 0.5 * smooth(0.7, 0.9, fbm(x * 22, v * 22, 3, 183)) * relief, scratch = print * (1 - 0.45 * smooth(0.64, 0.82, fbm(x * 30, v * 12, 3, 187)));
      return { c: mix(mix(grey(232 * (0.86 + 0.14 * relief) * (0.92 + 0.1 * fbm(x * 9, v * 9, 2, 185))), [66, 58, 50], 0.5 * dirt), [ink[k], ink[k + 1], ink[k + 2]], 0.92 * scratch), a: own((1 - scratch) * (1 - 0.45 * dirt) * (1 - wear)), h: 4 * relief + 0.6 * print, r: 0.42 + 0.3 * dirt, m: 0 };
    });
  };
  crate('crate0', 1, { brand: '雷鳥麦酒', ink: '#b3140e' }), crate('crate1', 1, { brand: '峠麦酒' }), crate('crate2', 1, { brand: '雷鳥麦酒', plate: '#b3140e' }), crate('crateend', 0.815, {});
  // from above: empties in their places, the walls between them
  cell('cratetop', (c, w, h) => { c.fillStyle = '#0c0a09', c.fillRect(0, 0, w, h); const X = w / 5, Y = h / 4; (c.strokeStyle = '#4c4436'), (c.lineWidth = 2); for (let k = 1; k < 5; k++) c.beginPath(), c.moveTo(k * X, 0), c.lineTo(k * X, h), c.stroke(); for (let k = 1; k < 4; k++) c.beginPath(), c.moveTo(0, k * Y), c.lineTo(w, k * Y), c.stroke(); for (let x = 0; x < 5; x++) for (let y = 0; y < 4; y++) { if ((x * 7 + y * 3) % 11 === 4) continue; const p = (x + 0.5) * X, q = (y + 0.5) * Y, o = c.createRadialGradient(p - 4, q - 4, 2, p, q, 15); o.addColorStop(0, '#7a4218'), o.addColorStop(0.7, '#321606'), o.addColorStop(1, '#120803'), (c.fillStyle = o), c.beginPath(), c.arc(p, q, 14.5, 0, 7), c.fill(), (c.strokeStyle = '#8a5426'), (c.lineWidth = 2), c.beginPath(), c.arc(p, q, 5.4, 0, 7), c.stroke(), (c.fillStyle = '#050302'), c.beginPath(), c.arc(p, q, 4, 0, 7), c.fill(); } });
  each('cratetop', () => ({ a: 1, h: 0, r: 0.3, m: 0 }));
  cell('fish', (c, w, h) => { c.fillStyle = '#e4e6e3', c.fillRect(0, 0, w, h), text(c, '活魚', w * 0.12, h * 0.18, w * 0.3, h * 0.6, 'dela', '#1c4f9c'), text(c, '雷鳥水産', w * 0.5, h * 0.3, w * 0.38, h * 0.34, 'kaku', '#1c4f9c'); });
  each('fish', (u, v, r, gg, b, i, j) => ({ c: mul([r, gg, b], 0.9 + 0.1 * hash(i >> 1, j >> 1, 191) - 0.14 * smooth(0.55, 0.95, fbm(u * 6, v * 3, 3, 192))), a: 1, h: 1.2 * hash(i >> 2, j >> 2, 193), r: 0.75, m: 0 }));
  const board = (u, v, i, j) => 0.88 + 0.1 * fbm(u * 12, v * 5, 3, 195) + 0.05 * Math.sin(v * 400);
  cell('carton', (c, w, h) => { c.fillStyle = '#b08a5c', c.fillRect(0, 0, w, h), text(c, 'みかん', w * 0.1, h * 0.2, w * 0.46, h * 0.36, 'pop', '#c4501a'), text(c, '十キロ入', w * 0.1, h * 0.66, w * 0.34, h * 0.16, 'kaku', '#8a3a14'), (c.strokeStyle = '#8a3a14'), (c.lineWidth = 3), c.strokeRect(w * 0.66, h * 0.22, w * 0.22, h * 0.5), text(c, '天地無用', w * 0.68, h * 0.26, w * 0.18, h * 0.42, 'kaku', '#8a3a14', { upright: false, stretch: 3 }); });
  each('carton', (u, v, r, gg, b, i, j) => ({ c: mul([r, gg, b], board(u, v)), a: 1, h: 0.6 * Math.sin(u * 300), r: 0.88, m: 0 }));
  cell('cartontop', (c, w, h) => { c.fillStyle = '#b48e60', c.fillRect(0, 0, w, h), (c.fillStyle = 'rgba(190,160,110,0.9)'), c.fillRect(0, h * 0.43, w, h * 0.14), (c.fillStyle = '#e6e2d6'); for (const x of [0.28, 0.72]) c.fillRect(w * x - 1.5, 0, 3, h); c.fillRect(0, h * 0.5 - 1.5, w, 3); });
  each('cartontop', (u, v, r, gg, b, i, j) => ({ c: mul([r, gg, b], board(u, v)), a: 1, h: 0.6 * Math.sin(u * 300) + (r > 220 ? 2 : 0), r: 0.86, m: 0 }));

  // ------------------------------------------------------------------ cones, poles, the bin
  /** a cone's or a pole's skin from its tip down to `foot`; below that the plain plastic of what it stands on. `own`: takes the thing's colour */
  const band = (name, orange, bands, foot, takes = 0) => {
    // (its left edge meets its right one at the back of the cone)
    const round = (u, v, a, b, o, s) => fbm(u * a, v * b, o, s) * (1 - u) + fbm((u - 1) * a, v * b, o, s) * u;
    each(name, (u, v) => {
      const y = v < foot ? 1 - v / foot : 0, white = bands.some(([p, q]) => y > p && y < q), dirt = smooth(0.4, 0.8, round(u, v, 6, 9, 4, 201)) * (0.35 + 0.65 * smooth(0.5, 0, y)), scuff = smooth(0.62, 0.76, round(u, v, 18, 40, 3, 203)) * 0.5, soil = 0.5 * dirt + 0.35 * scuff;
      // (what takes the thing's colour gets darker with the dirt, never the picture's grey)
      return { c: mix(mul(white ? [226, 228, 226] : hex(orange), 0.92 + 0.1 * round(u, v, 9, 30, 2, 204)), takes ? [118, 110, 102] : [52, 46, 42], takes ? 0.7 * soil : soil), a: own(takes * (1 - 0.12 * dirt)), h: white ? 0.6 : 0, r: (white ? 0.34 : 0.5) + 0.25 * dirt, m: 0 };
    });
  };
  band('cone', '#e0421a', [[0.42, 0.6], [0.74, 0.86]], 0.94), band('cone1', '#eceae6', [], 0.94, 1), band('post', '#e6501c', [[0.3, 0.42], [0.54, 0.66], [0.78, 0.9]], 1);
  each('bar', (u, v, r, gg, b) => { const s = ((u * 9 + v * 0.55) % 1) < 0.5, d = 0.45 * smooth(0.4, 0.9, fbm(u * 24, v * 4, 4, 206)); return { c: mix(s ? [238, 186, 20] : [26, 25, 25], [82, 74, 64], d), a: 1, h: 0, r: 0.5 + 0.2 * d, m: 0 }; });
  // (the bin beside a drinks machine, two makers': a white plate with a coloured head)
  for (const [n, what, how, ink] of [['bin', 'びん・かん', 'ペットボトル', '#1f4f9c'], ['bin1', '空き容器入れ', 'びん・かん・ペット', '#a8420c']]) cell(n, (c, w, h) => {
    c.fillStyle = '#4b5a63', c.fillRect(0, 0, w, h), (c.fillStyle = '#e9ebe8'), c.fillRect(12, h * 0.2, w - 24, h * 0.3), (c.fillStyle = ink), c.fillRect(12, h * 0.2, w - 24, h * 0.125);
    text(c, what, 18, h * 0.222, w - 36, h * 0.08, 'kaku', '#f4f4ee', { stretch: 1.5 }), text(c, how, 18, h * 0.35, w - 36, h * 0.05, 'kaku', ink, { stretch: 1.5 }), text(c, '一般のごみは入れないでください', 18, h * 0.438, w - 36, h * 0.034, 'kakub', '#a3130f', { stretch: 1.6 });
  });
  for (const n of ['bin', 'bin1']) each(n, (u, v, r, gg, b, i, j) => { const d = 0.5 * smooth(0.45, 0.95, fbm(u * 5, v * 8, 4, 211)) * (0.4 + 0.6 * v); return { c: mix([r, gg, b], [58, 52, 46], d), a: 1, h: 0.3 * hash(i, j, 212), r: 0.5 + 0.2 * d, m: 0 }; });

  // ------------------------------------------------------------------ leaves: seen from the side, growing up from the foot of the cell
  const leaf = (c, x, y, len, wid, a, tone, { tip = 0.5, vein = true, light = 1, bend = 0 } = {}) => {
    c.save(), c.translate(x, y), c.rotate(a);
    const q = c.createLinearGradient(-wid / 2, 0, wid / 2, 0), col = (k) => `rgb(${tone.map((v) => Math.round(Math.min(255, v * k * light))).join()})`;
    q.addColorStop(0, col(0.74)), q.addColorStop(0.48, col(1.02)), q.addColorStop(0.52, col(0.82)), q.addColorStop(1, col(1.16));
    c.fillStyle = q, c.beginPath(), c.moveTo(0, 0), c.quadraticCurveTo(-wid * 0.62, -len * tip, bend * len, -len), c.quadraticCurveTo(wid * 0.62, -len * tip, 0, 0), c.fill();
    if (vein) (c.strokeStyle = col(1.35)), (c.lineWidth = Math.max(0.6, wid * 0.05)), c.beginPath(), c.moveTo(0, 0), c.quadraticCurveTo(0, -len * 0.5, bend * len, -len * 0.95), c.stroke();
    c.restore();
  };
  const vary = (t, k = 0.16) => { const l = 1 + range(-k, k), y = range(-0.07, 0.07); return [t[0] * l * (1 + y), t[1] * l, t[2] * l * (1 - y)]; };
  const foliage = (name, back, body, { rough = 0.55, hangs = false } = {}) => {
    // (drawn a little smaller than its cell: what a neighbour has at its edge comes in with the smaller copies of the picture)
    const p = layer(name, (c, w, h) => { c.translate(w / 2, hangs ? 0 : h), c.scale(0.92, 0.95), c.translate(-w / 2, hangs ? 0 : -h), body(c, w, h); }), [, , w, h] = at[name];
    // (what is drawn, and beyond its edges the leaves' mean colour: no dark fringe in the smaller copies)
    each(name, (u, v, r, gg, b, i, j) => { const k = 4 * (j * w + i), a = (p[k + 3] / 255) * smooth(1, 6, Math.min(i, w - 1 - i, j, h - 1 - j)); return { c: p[k + 3] > 5 ? [p[k], p[k + 1], p[k + 2]] : back, a: Math.max(0.01, a), h: ((p[k] + p[k + 1]) / 100) * a, r: rough, m: 0 }; });
  };
  const stem = (c, pts, w, tone) => { (c.strokeStyle = tone), (c.lineWidth = w), (c.lineCap = 'round'), c.beginPath(), c.moveTo(...pts[0]), pts.slice(1).forEach((p) => c.lineTo(...p)), c.stroke(); };
  // 0: box, azalea: a dense head of small leaves
  foliage('leaf0', [54, 78, 34], (c, w, h) => {
    for (let k = 0; k < 16; k++) { const a = range(-0.95, 0.95); stem(c, [[w / 2, h], [w / 2 + Math.sin(a) * h * 0.45, h - Math.cos(a) * h * 0.5], [w / 2 + Math.sin(a * 1.15) * h * 0.72, h - Math.cos(a) * h * 0.86]], 2.4, '#4a3a26'); }
    for (let k = 0; k < 780; k++) { const f = Math.sqrt(rnd()), a = range(-1.25, 1.25), r = h * (0.14 + 0.8 * f) * (0.93 + 0.12 * Math.sin(a * 7)), x = w / 2 + Math.sin(a) * r * 0.62, y = h - 4 - Math.cos(a) * r; leaf(c, x, y, range(13, 21), range(7, 10), a + range(-1, 1), vary([62, 96, 38], 0.28), { light: 0.55 + 0.6 * (k / 780) }); }
  });
  // 1: geranium: round leaves, red heads
  foliage('leaf1', [70, 100, 46], (c, w, h) => {
    for (let k = 0; k < 14; k++) { const a = range(-0.9, 0.9), r = range(0.45, 0.72) * h; stem(c, [[w / 2, h], [w / 2 + Math.sin(a) * r * 0.8, h - Math.cos(a) * r]], 3, '#5c7a3a'); }
    for (let k = 0; k < 120; k++) { const a = range(-1.3, 1.3), r = h * range(0.1, 0.66), x = w / 2 + Math.sin(a) * r * 0.72, y = h - Math.cos(a) * r, s = range(14, 24), t = vary([82, 122, 52], 0.24), l = 0.6 + 0.5 * (k / 120); c.save(), c.translate(x, y), c.scale(1, range(0.55, 1)), c.rotate(range(0, 6.28)); const q = c.createRadialGradient(0, 0, 1, 0, 0, s); q.addColorStop(0, `rgb(${t.map((v) => v * l * 1.2).join()})`), q.addColorStop(0.62, `rgb(${t.map((v) => v * l * 0.72).join()})`), q.addColorStop(1, `rgb(${t.map((v) => v * l).join()})`); (c.fillStyle = q), c.beginPath(); for (let m = 0; m <= 40; m++) { const e = (m / 40) * 6.283, R0 = s * (0.88 + 0.12 * Math.abs(Math.sin(e * 3.5))); c.lineTo(Math.cos(e) * R0, Math.sin(e) * R0); } c.fill(), c.restore(); }
    for (let k = 0; k < 6; k++) { const x = w * range(0.18, 0.82), y = h * range(0.1, 0.36); stem(c, [[w / 2 + (x - w / 2) * 0.5, h * 0.7], [x, y]], 2.4, '#6a8a44'); for (let m = 0; m < 26; m++) { const a = range(0, 6.28), r = 17 * Math.sqrt(rnd()); (c.fillStyle = pick(['#c4201c', '#e0342a', '#a81414', '#ee5a48'])), c.beginPath(), c.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, 5.4, 4, a, 0, 7), c.fill(); } }
  });
  // 2: long straps, striped
  foliage('leaf2', [96, 118, 58], (c, w, h) => {
    for (let k = 0; k < 46; k++) { const s = (k / 45) * 2 - 1, up = range(0.55, 0.95) * h, x1 = w / 2 + s * w * range(0.3, 0.5), y1 = h - up * (1 - 0.55 * Math.abs(s)), cx = w / 2 + s * w * 0.16, cy = h - up, t = vary([92, 124, 52], 0.2), W = range(6, 10); for (const [q, m] of [[W, 0.78], [W * 0.36, 1.75]]) { c.strokeStyle = `rgb(${t.map((v) => Math.min(255, v * m * (0.7 + 0.4 * (k / 46)))).join()})`; const n = 14; for (let i = 0; i < n; i++) { const f = (e) => { const u = e / n; return [(1 - u) ** 2 * (w / 2 + s * 6) + 2 * u * (1 - u) * cx + u * u * x1, (1 - u) ** 2 * h + 2 * u * (1 - u) * cy + u * u * y1]; }; (c.lineWidth = q * (1 - (i / n) * 0.86)), (c.lineCap = 'round'), c.beginPath(), c.moveTo(...f(i)), c.lineTo(...f(i + 1)), c.stroke(); } } }
  });
  // 3: a goldcrest: thin upright sprays set with scales, dark within, yellow at their tips
  foliage('leaf3', [80, 98, 38], (c, w, h) => {
    c.lineCap = 'round';
    for (let k = 0; k < 900; k++) {
      const f = k / 900, y = h * (0.06 + 0.98 * rnd() ** 0.85), half = w * 0.46 * Math.min(1, 1.3 * (y / h) ** 0.8), side = range(-1, 1), a = side * 0.7 + range(-0.35, 0.35), len = range(20, 38), t = mix([34, 52, 24], [172, 186, 74], f * f * range(0.35, 1)), curl = range(-0.25, 0.25);
      c.save(), c.translate(w / 2 + side * half * (0.3 + 0.7 * Math.sqrt(f)), y + 8), c.rotate(a);
      const at = (u) => [curl * len * u * u, -len * u];
      for (let m = 0; m < 15; m++) {
        // (a twig to one side, then to the other, each its own length)
        const u = m / 15, [x0, y0] = at(u), l = len * 0.3 * (1 - 0.75 * u) * range(0.5, 1.1), e = (m & 1 ? 1 : -1) * range(0.45, 0.95), q = (0.62 + 0.55 * u) * range(0.75, 1.2);
        (c.strokeStyle = `rgb(${t.map((v) => Math.round(Math.min(255, v * q))).join()})`), (c.lineWidth = range(1, 1.9)), c.beginPath(), c.moveTo(x0, y0), c.quadraticCurveTo(x0 + Math.sin(e) * l * 0.7, y0 - Math.cos(e) * l * 0.35, x0 + Math.sin(e * 0.6) * l, y0 - Math.cos(e * 0.6) * l), c.stroke();
      }
      (c.strokeStyle = `rgb(${t.map((v) => Math.round(Math.min(255, v * 1.12))).join()})`), (c.lineWidth = 1.5), c.beginPath(), c.moveTo(...at(0.45)), c.lineTo(...at(0.75)), c.lineTo(...at(1.12)), c.stroke();
      c.restore();
    }
  });
  // 4: olive: narrow grey leaves on thin twigs
  foliage('leaf4', [104, 116, 82], (c, w, h) => {
    for (let k = 0; k < 13; k++) { const s = (k / 12) * 2 - 1, x1 = w / 2 + s * w * 0.44, y1 = h * (0.08 + 0.42 * s * s + range(0, 0.12)); const f = (u) => [w / 2 + (x1 - w / 2) * (u * 0.6 + 0.4 * u * u), h + (y1 - h) * u]; stem(c, [0, 0.33, 0.66, 1].map(f), 2.2, '#6d6250'); for (let m = 0; m < 26; m++) { const u = range(0.16, 1), [x, y] = f(u), d = m & 1 ? 1 : -1, t = rnd() < 0.3 ? [158, 166, 138] : [92, 108, 66]; leaf(c, x, y, range(20, 30), range(5, 7.4), s * 0.7 + d * range(0.4, 1.1), vary(t, 0.18), { light: 0.72 + 0.4 * rnd(), vein: true }); } }
  }, { rough: 0.5 });
  // 5: broad glossy leaves
  foliage('leaf5', [44, 78, 36], (c, w, h) => {
    for (let k = 0; k < 9; k++) { const s = (k / 8) * 2 - 1; stem(c, [[w / 2, h], [w / 2 + s * w * 0.2, h * 0.55], [w / 2 + s * w * 0.3, h * 0.3]], 4, '#5a4c34'); }
    for (let k = 0; k < 74; k++) { const s = range(-1, 1), y = h * range(0.2, 0.94), x = w / 2 + s * w * 0.3 * (0.4 + 0.6 * (1 - Math.abs(y / h - 0.5))); leaf(c, x, y, range(44, 66), range(24, 34), s * 1.25 + range(-0.5, 0.5), vary([48, 90, 38], 0.22), { light: 0.6 + 0.6 * (k / 74), tip: 0.45 }); }
  }, { rough: 0.32 });
  // 6: pansies and petunias, low
  foliage('leaf6', [66, 96, 44], (c, w, h) => {
    for (let k = 0; k < 230; k++) { const x = w * range(0.05, 0.95), y = h * (1 - 0.62 * rnd() * Math.sin((x / w) * 3.1416) ** 0.5); leaf(c, x, y, range(18, 30), range(9, 14), range(-1.3, 1.3), vary([70, 112, 48], 0.25), { light: 0.55 + 0.55 * (k / 230) }); }
    for (let k = 0; k < 34; k++) { const x = w * range(0.1, 0.9), y = h * (1 - range(0.34, 0.68) * Math.sin((x / w) * 3.1416) ** 0.5), s = range(10, 15), t = pick([['#7a3aa8', '#f2d23a'], ['#f0e8f4', '#e8b820'], ['#e2b21c', '#6a2a10'], ['#c43a7a', '#f6e6a0'], ['#4a3a9c', '#f0d040']]); for (let m = 0; m < 5; m++) { const a = (m / 5) * 6.283 + 0.3; (c.fillStyle = t[0]), c.beginPath(), c.ellipse(x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.42, s * 0.52, s * 0.44, a, 0, 7), c.fill(), (c.strokeStyle = 'rgba(0,0,0,0.18)'), (c.lineWidth = 0.8), c.stroke(); } (c.fillStyle = t[1]), c.beginPath(), c.arc(x, y, s * 0.24, 0, 7), c.fill(); }
  });
  // 7: ivy: hangs down (the cell's head is the rim of its pot)
  foliage('leaf7', [72, 100, 54], (c, w, h) => {
    for (let k = 0; k < 17; k++) { let x = w * (0.06 + 0.88 * ((k + range(0.1, 0.9)) / 17)), y = 0; const end = h * range(0.42, 0.98); let from = [x, y]; while (y < end) { (x += range(-6, 6)), (y += 9), stem(c, [from, [x, y]], 1.6, '#5a6a3a'), (from = [x, y]); const s = range(9, 16), t = vary([74, 110, 56], 0.22), a = range(-0.8, 0.8); c.save(), c.translate(x + range(-7, 7), y), c.rotate(a), (c.fillStyle = '#cfd6b0'), c.beginPath(); const star = (r) => { for (const [p, q] of [[0, 1.05], [0.42, 0.42], [1, 0.5], [0.52, -0.1], [0.62, -0.66], [0, -0.4], [-0.62, -0.66], [-0.52, -0.1], [-1, 0.5], [-0.42, 0.42]]) c.lineTo(p * r * 0.72, q * r); }; star(s), c.fill(), (c.fillStyle = `rgb(${t.map((v) => v * range(0.7, 1.15)).join()})`), c.beginPath(), star(s * 0.84), c.fill(), c.restore(); } }
  }, { hangs: true });

  // ------------------------------------------------------------------ boards: what is on offer, in chalk or in print
  const chalk = (i, body) => {
    const name = `board${i}`, ink = layer(name, body), [, , w] = at[name];
    each(name, (u, v, r, gg, b, x, y) => {
      // (yesterday's words wiped away under today's; chalk takes on the grain's tops only)
      const k = 4 * (y * w + x), grain = 0.42 + 0.72 * noise(x * 0.9, y * 0.9, 301 + i), a = sat((ink[k + 3] / 255) * grain * 1.15), dust = 0.1 * fbm(u * 5 + i, v * 2.4, 4, 303) + 0.06 * smooth(0.55, 0.8, fbm(u * 3 + v * 2, v * 9, 3, 305 + i));
      return { c: mix(mix([27, 33, 31], [168, 176, 170], dust), [ink[k], ink[k + 1], ink[k + 2]], a), a: 1, h: 0.4 * a, r: 0.78, m: 0 };
    });
  };
  const print = (i, body) => {
    cell(`board${i}`, body);
    each(`board${i}`, (u, v, r, gg, b) => ({ c: mul([r, gg, b], 0.95 + 0.06 * fbm(u * 3, v * 3, 2, 311 + i)), a: 1, h: 0.4 * fbm(u * 5, v * 5, 2, 313), r: 0.3, m: 0 }));
  };
  const W = '#f4f1e6', Y = '#ffd95a', P = '#ff9fa8', B = '#9fd4ff', G = '#b6e08a';
  const rule = (c, y, w, tone = W, m = 16) => { (c.strokeStyle = tone), (c.lineWidth = 2), c.beginPath(), c.moveTo(m, y), c.bezierCurveTo(w * 0.3, y - 3, w * 0.6, y + 3, w - m, y - 1), c.stroke(); };
  const menu = (c, w, y, lines, step = 30, font = 'yusei') => lines.forEach(([a, b, tone = W], k) => { text(c, a, 16, y + k * step, (w - 32) * (b ? 0.64 : 1), step * 0.7, font, tone, { align: 'left', stretch: 1.15 }); if (b) text(c, b, 16 + (w - 32) * 0.68, y + k * step + 1, (w - 32) * 0.32, step * 0.64, font, Y, { align: 'right', stretch: 1.15 }); });
  chalk(2, (c, w, h) => { text(c, '本日のおすすめ', 16, 14, w - 32, 30, 'yusei', Y), rule(c, 52, w), menu(c, w, 64, [['寒ぶり刺身', '七八〇'], ['牛すじ煮込み', '五二〇'], ['だし巻き玉子', '四八〇'], ['里芋の唐揚げ', '四五〇'], ['熱燗 一合', '四二〇', P]], 31), rule(c, 224, w), text(c, '三日月', 60, 240, w - 80, 54, 'brush', W); (c.strokeStyle = Y), (c.lineWidth = 4), c.beginPath(), c.arc(36, 266, 18, 0.6, 5.1), c.stroke(); });
  chalk(3, (c, w, h) => { text(c, '炭火やきとり', 14, 14, w - 28, 34, 'yusei', W), text(c, '一本 百三十円から', 26, 54, w - 52, 20, 'yusei', Y); for (let k = 0; k < 4; k++) { const y = 98 + k * 30; stem(c, [[24, y], [112, y - 3]], 2.5, '#d9b98a'); for (let m = 0; m < 4; m++) (c.fillStyle = m & 1 && k < 2 ? G : '#e0a06a'), c.beginPath(), c.ellipse(40 + m * 17, y - 1.5, 8, 9, 0.2, 0, 7), c.fill(); text(c, ['ねぎま', 'つくね', 'かわ', 'レバー'][k], 122, y - 13, 70, 22, 'yusei', W, { align: 'left' }); } rule(c, 214, w), text(c, '生ビール 五百円', 16, 224, w - 32, 24, 'yusei', P), text(c, '灯り', 58, 256, 92, 44, 'brush', '#ffb45a'); });
  const cup = (c, x, y, s, tone) => { (c.strokeStyle = tone), (c.lineWidth = 3), c.beginPath(), c.moveTo(x - s, y - s * 0.5), c.quadraticCurveTo(x - s * 0.8, y + s * 0.7, x, y + s * 0.7), c.quadraticCurveTo(x + s * 0.8, y + s * 0.7, x + s, y - s * 0.5), c.closePath(), c.stroke(), c.beginPath(), c.arc(x + s * 1.1, y - s * 0.02, s * 0.32, -1.6, 1.8), c.stroke(), c.beginPath(), c.ellipse(x, y + s * 0.92, s * 1.3, s * 0.16, 0, 0, 7), c.stroke(); for (const d of [-0.35, 0.05, 0.45]) c.beginPath(), c.moveTo(x + d * s, y - s * 0.7), c.bezierCurveTo(x + d * s - 7, y - s, x + d * s + 7, y - s * 1.25, x + d * s, y - s * 1.6), c.stroke(); };
  chalk(4, (c, w, h) => { text(c, '喫茶', 20, 16, 60, 26, 'mincho', W), text(c, '霧降', 92, 12, 96, 38, 'decol', W), rule(c, 60, w, Y), text(c, '朝食', 20, 72, 66, 30, 'yusei', Y), text(c, '十一時まで', 98, 78, 90, 20, 'yusei', W), menu(c, w, 112, [['厚切りトースト'], ['ゆで玉子'], ['珈琲か紅茶']], 26), cup(c, 58, 242, 26, B), text(c, '五百五十円', 104, 228, 88, 30, 'yusei', P); });
  chalk(5, (c, w, h) => { text(c, '本日の珈琲', 22, 16, w - 44, 32, 'antique', W), rule(c, 58, w), menu(c, w, 70, [['深煎り 夜想', '六〇〇'], ['中煎り 月影', '六〇〇'], ['水出し', '六五〇'], ['焼き菓子', '三八〇', P]], 31, 'yusei'), cup(c, 98, 238, 34, Y); });
  chalk(8, (c, w, h) => { text(c, '今月の新刊', 20, 16, w - 40, 34, 'yusei', Y), rule(c, 60, w); [['#ff9fa8', 40], ['#9fd4ff', 80], ['#b6e08a', 120], ['#f4f1e6', 160]].forEach(([t, x], k) => { (c.strokeStyle = t), (c.lineWidth = 3), c.strokeRect(x - 13, 82 + (k & 1) * 6, 26, 78 - (k & 1) * 6), c.beginPath(), c.moveTo(x - 7, 100), c.lineTo(x + 7, 100), c.stroke(); }), rule(c, 170, w), menu(c, w, 184, [['文庫・雑誌'], ['お取り寄せします', '', B]], 32), text(c, '文月堂', 44, 256, 120, 40, 'mincho', W); });
  chalk(9, (c, w, h) => { text(c, '古本', 24, 16, 160, 74, 'antique', W, { stretch: 1.4 }), text(c, '買い入れます', 18, 104, w - 36, 34, 'yusei', Y), rule(c, 150, w), menu(c, w, 166, [['一冊から'], ['全集・画集・地図']], 32), text(c, '均一 百円', 26, 238, w - 52, 44, 'yusei', P); });
  const bloom = (c, x, y, s, t) => { for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283; (c.strokeStyle = t), (c.lineWidth = 2.6), c.beginPath(), c.ellipse(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6, s * 0.42, s * 0.28, a, 0, 7), c.stroke(); } (c.fillStyle = Y), c.beginPath(), c.arc(x, y, s * 0.24, 0, 7), c.fill(); };
  chalk(12, (c, w, h) => { text(c, '本日の花', 20, 16, w - 40, 38, 'yusei', P), bloom(c, 46, 96, 26, P), bloom(c, 104, 110, 22, W), bloom(c, 160, 92, 26, Y), menu(c, w, 146, [['シクラメン', '六八〇'], ['葉ぼたん', '二五〇'], ['花束', '千円〜']], 32), rule(c, 246, w, G), text(c, 'つぼみ', 48, 258, 112, 40, 'yusei', W); });
  chalk(13, (c, w, h) => { text(c, 'お正月の花', 16, 18, w - 32, 38, 'yusei', Y), rule(c, 66, w, G), menu(c, w, 80, [['松'], ['南天', '', P], ['千両', '', P], ['水仙']], 34), bloom(c, 150, 128, 30, P), bloom(c, 156, 186, 22, W), rule(c, 226, w, G), text(c, 'ご予約受付中', 20, 244, w - 40, 32, 'yusei', W); });
  chalk(14, (c, w, h) => { text(c, '焼きたて', 18, 14, w - 36, 44, 'yusei', Y); (c.strokeStyle = '#e8b878'), (c.lineWidth = 4), c.beginPath(), c.ellipse(104, 104, 62, 26, 0, Math.PI, 0), c.quadraticCurveTo(178, 130, 104, 130), c.quadraticCurveTo(30, 130, 42, 104), c.stroke(); for (const x of [74, 104, 134]) c.beginPath(), c.moveTo(x - 8, 92), c.lineTo(x + 6, 112), c.stroke(); menu(c, w, 148, [['くるみパン', '二二〇'], ['あんパン', '一八〇'], ['食パン 一斤', '三八〇'], ['十時と三時に', '', P]], 32), text(c, 'こむぎ野', 50, 278, 108, 24, 'pop', W); });
  chalk(15, (c, w, h) => { text(c, '洋菓子 白樺', 20, 16, w - 40, 32, 'decol', W), rule(c, 58, w, P); (c.strokeStyle = W), (c.lineWidth = 3), c.beginPath(), c.moveTo(54, 128), c.lineTo(146, 106), c.lineTo(146, 138), c.lineTo(54, 160), c.closePath(), c.moveTo(54, 128), c.lineTo(80, 96), c.lineTo(146, 106), c.stroke(), c.beginPath(), c.moveTo(54, 144), c.lineTo(146, 122), c.stroke(), (c.fillStyle = '#ff6a6a'), c.beginPath(), c.arc(92, 88, 11, 0, 7), c.fill(); menu(c, w, 176, [['いちごのケーキ', '五二〇'], ['シュークリーム', '二八〇'], ['予約承ります', '', Y]], 33), rule(c, 282, w, P); });
  // … printed: a bowl seen from above
  const bowl = (c, x, y, r, rim, soup) => {
    const disc = (R0, t) => ((c.fillStyle = t), c.beginPath(), c.arc(x, y, R0, 0, 7), c.fill());
    disc(r * 1.04, 'rgba(0,0,0,0.35)'), disc(r, rim);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283; (c.strokeStyle = 'rgba(255,255,255,0.55)'), (c.lineWidth = r * 0.03), c.beginPath(), c.arc(x, y, r * 0.93, a, a + 0.28), c.stroke(); }
    const q = c.createRadialGradient(x - r * 0.2, y - r * 0.25, r * 0.1, x, y, r * 0.86); q.addColorStop(0, soup[0]), q.addColorStop(1, soup[1]), (c.fillStyle = q), c.beginPath(), c.arc(x, y, r * 0.84, 0, 7), c.fill();
    c.save(), c.beginPath(), c.arc(x, y, r * 0.82, 0, 7), c.clip();
    for (let k = 0; k < 46; k++) { const a = -0.5 + 0.02 * k; (c.strokeStyle = pick(['#f0d48a', '#e2bf6c', '#f6e2a4'])), (c.lineWidth = r * 0.035), c.beginPath(), c.arc(x - r * 0.9 + k * r * 0.022, y + r * 1.1, r * (0.7 + k * 0.022), -1.9 + a * 0.2, -0.7 + a * 0.2), c.stroke(); }
    for (let k = 0; k < 40; k++) (c.fillStyle = 'rgba(255,210,110,0.35)'), c.beginPath(), c.arc(x + range(-0.7, 0.7) * r, y + range(-0.7, 0.7) * r, r * range(0.015, 0.05), 0, 7), c.fill();
    (c.fillStyle = '#16261c'), c.save(), c.translate(x + r * 0.42, y - r * 0.5), c.rotate(0.35), c.fillRect(-r * 0.22, -r * 0.3, r * 0.44, r * 0.6), c.restore();
    for (const [dx, dy] of [[-0.36, 0.18], [-0.1, 0.36]]) { const X = x + dx * r, Z = y + dy * r, e = c.createRadialGradient(X, Z, 1, X, Z, r * 0.28); e.addColorStop(0, '#d9a07c'), e.addColorStop(0.7, '#b26a48'), e.addColorStop(1, '#6e3420'), (c.fillStyle = e), c.beginPath(), c.ellipse(X, Z, r * 0.28, r * 0.25, 0.4, 0, 7), c.fill(), (c.strokeStyle = 'rgba(255,230,205,0.7)'), (c.lineWidth = r * 0.03), c.beginPath(), c.arc(X, Z, r * 0.14, 0.5, 3.4), c.stroke(); }
    const X = x + r * 0.3, Z = y + r * 0.28; (c.fillStyle = '#f8f4e8'), c.beginPath(), c.ellipse(X, Z, r * 0.23, r * 0.18, 0.3, 0, 7), c.fill(), (c.fillStyle = '#f0962a'), c.beginPath(), c.arc(X, Z, r * 0.11, 0, 7), c.fill();
    for (let k = 0; k < 34; k++) (c.strokeStyle = pick(['#8fc65a', '#cfe6a4', '#5f9a3c'])), (c.lineWidth = r * 0.03), c.beginPath(), c.arc(x - r * 0.3 + range(-0.2, 0.2) * r, y - r * 0.4 + range(-0.16, 0.16) * r, r * 0.05, 0, 5), c.stroke();
    c.restore();
  };
  const flat = (c, t, x, y, w, h) => ((c.fillStyle = t), c.fillRect(x, y, w, h));
  print(0, (c, w, h) => { flat(c, '#8c0f0c', 0, 0, w, h), flat(c, '#1a0c08', 0, h * 0.56, w, h * 0.44), text(c, '特製', 14, 16, 50, 24, 'kaku', '#ffd65a'), text(c, 'らーめん', 14, 44, w - 28, 50, 'reggae', '#ffffff'), bowl(c, w / 2, 176, 78, '#b81c14', ['#8a4a18', '#4e2208']), text(c, '九百八十円', 16, 266, 120, 34, 'dela', '#ffe28a', { align: 'left' }), text(c, '雷鳥', 144, 266, 52, 30, 'brush', '#ffffff'); });
  print(1, (c, w, h) => { flat(c, '#f2bf12', 0, 0, w, h), flat(c, '#b3160f', 0, 0, w, 14), flat(c, '#b3160f', 0, h - 14, w, 14), text(c, '中華そば', 14, 26, w - 28, 50, 'potta', '#b3160f'), bowl(c, w / 2, 160, 74, '#e8e2d2', ['#a8641c', '#6e3a0c']), text(c, '八百円', 14, 246, 110, 44, 'potta', '#1c1410', { align: 'left' }), text(c, '大盛無料', 128, 252, 66, 24, 'kaku', '#b3160f'); });
  const coat = (c, x, y, s, t, dark) => { (c.fillStyle = t), c.beginPath(), c.moveTo(x - s * 0.26, y - s * 0.9), c.lineTo(x - s * 0.56, y - s * 0.66), c.lineTo(x - s * 0.8, y + s * 0.36), c.lineTo(x - s * 0.56, y + s * 0.44), c.lineTo(x - s * 0.44, y - s * 0.1), c.lineTo(x - s * 0.5, y + s), c.lineTo(x + s * 0.5, y + s), c.lineTo(x + s * 0.44, y - s * 0.1), c.lineTo(x + s * 0.56, y + s * 0.44), c.lineTo(x + s * 0.8, y + s * 0.36), c.lineTo(x + s * 0.56, y - s * 0.66), c.lineTo(x + s * 0.26, y - s * 0.9), c.fill(), (c.fillStyle = dark), c.beginPath(), c.moveTo(x - s * 0.26, y - s * 0.9), c.lineTo(x, y - s * 0.2), c.lineTo(x + s * 0.26, y - s * 0.9), c.lineTo(x + s * 0.12, y - s * 0.96), c.lineTo(x - s * 0.12, y - s * 0.96), c.fill(), (c.strokeStyle = dark), (c.lineWidth = 2.4), c.beginPath(), c.moveTo(x, y - s * 0.2), c.lineTo(x, y + s), c.stroke(); for (const d of [0, 0.28, 0.56]) c.beginPath(), c.arc(x + 7, y + s * d, 2.6, 0, 7), c.stroke(); };
  print(6, (c, w, h) => { flat(c, '#ece6da', 0, 0, w, h), text(c, '冬物', 18, 18, 76, 44, 'mincho', '#3a2a22'), text(c, '三割引', 104, 22, 90, 38, 'mincho', '#a3202a'), coat(c, w / 2, 164, 78, '#8a5a3c', '#4a2c1c'), text(c, 'すずかけ洋品店', 24, 272, w - 48, 24, 'mincho', '#3a2a22'); });
  print(7, (c, w, h) => { flat(c, '#15233f', 0, 0, w, h), text(c, '古着', 16, 16, 84, 48, 'rock', '#f1c232'), text(c, '買います', 108, 24, 86, 30, 'rock', '#ffffff'), coat(c, w / 2, 162, 72, '#3f5f8c', '#223a5e'), text(c, '一点から その場で現金', 16, 248, w - 32, 20, 'kaku', '#f4f0e4'), text(c, 'こだま', 52, 274, 104, 28, 'potta', '#f1c232'); });
  const list = (c, w, y, lines, tone, step = 30, font = 'kakub') => lines.forEach(([a, b], k) => { text(c, a, 20, y + k * step, 86, step * 0.62, font, tone, { align: 'left' }), text(c, b, w - 100, y + k * step, 80, step * 0.62, font, tone, { align: 'right' }), flat(c, 'rgba(60,50,50,0.25)', 20, y + (k + 0.82) * step, w - 40, 1.5); });
  print(10, (c, w, h) => { flat(c, '#f6ecec', 0, 0, w, h); const q = c.createLinearGradient(0, 0, 0, 120); q.addColorStop(0, '#caa3a8'), q.addColorStop(1, '#f0dcdc'), flat(c, q, 0, 0, w, 122); (c.fillStyle = '#4a3230'), c.beginPath(), c.ellipse(104, 66, 38, 46, 0, 0, 7), c.fill(), c.beginPath(), c.moveTo(66, 66), c.quadraticCurveTo(54, 122, 78, 122), c.lineTo(132, 122), c.quadraticCurveTo(154, 122, 142, 66), c.fill(), (c.fillStyle = '#f0cdb8'), c.beginPath(), c.ellipse(104, 72, 25, 33, 0, 0, 7), c.fill(), (c.fillStyle = '#4a3230'), c.beginPath(), c.moveTo(76, 60), c.quadraticCurveTo(104, 26, 134, 62), c.quadraticCurveTo(110, 50, 76, 60), c.fill(), (c.strokeStyle = '#6a3a34'), (c.lineWidth = 2), c.beginPath(), c.arc(94, 74, 5, 0.3, 2.8), c.moveTo(119, 76), c.arc(114, 74, 5, 0.3, 2.8), c.stroke(), (c.strokeStyle = '#c04a4a'), c.beginPath(), c.arc(104, 88, 6, 0.4, 2.7), c.stroke(); list(c, w, 134, [['カット', '四八〇〇'], ['カラー', '六五〇〇'], ['パーマ', '七八〇〇'], ['着付け', '六〇〇〇']], '#5a4a4e', 29), text(c, 'しののめ', 40, 262, w - 80, 34, 'decol', '#8c4a5b'); });
  print(11, (c, w, h) => { flat(c, '#ffffff', 0, 0, w, h); for (let k = -4; k < 22; k++) { c.save(), c.beginPath(), c.rect(0, 0, 26, h), c.rect(w - 26, 0, 26, h), c.clip(), (c.fillStyle = ['#c8202c', '#ffffff', '#1c4fa3', '#ffffff'][((k % 4) + 4) % 4]); for (const x of [0, w - 26]) c.beginPath(), c.moveTo(x, k * 18), c.lineTo(x + 26, k * 18 - 14), c.lineTo(x + 26, k * 18 + 4), c.lineTo(x, k * 18 + 18), c.fill(); c.restore(); } text(c, '理容', 48, 18, 112, 56, 'kaku', '#1c4fa3'), text(c, 'あさひ', 48, 80, 112, 38, 'round', '#c8202c'); [['調髪', '三九〇〇'], ['丸刈り', '二二〇〇'], ['顔そり', '二〇〇〇'], ['学生', '二八〇〇']].forEach(([a, b], k) => { text(c, a, 40, 136 + k * 32, 54, 20, 'kaku', '#23211f', { align: 'left' }), text(c, b, 100, 136 + k * 32, 68, 20, 'kaku', '#23211f', { align: 'right' }); }), text(c, '月曜定休', 54, 274, 100, 22, 'kaku', '#c8202c'); });

  // ------------------------------------------------------------------ banners, 60 × 180 cm
  const flag = (i, t, bg, fg, font, extra) => {
    cell(`flag${i}`, (c, w, h) => { flat(c, bg, 0, 0, w, h), extra?.(c, w, h), text(c, t, 16, 40, w - 32, h - 90, font, fg[0], { upright: true, line: fg[1], thick: 12 }), text(c, t, 16, 40, w - 32, h - 90, font, fg[0], { upright: true }); });
    each(`flag${i}`, (u, v, r, gg, b, x, y) => ({ c: mul([r, gg, b], 0.9 + 0.08 * fbm(u * 4, v * 9, 3, 331 + i) + 0.03 * ((x + y) & 1)), a: 1, h: 0.4 * ((x + y) & 1), r: 0.82, m: 0 }));
  };
  const waves = (tone) => (c, w, h) => { (c.fillStyle = tone); for (const k of [0, 1, 2]) { c.beginPath(), c.moveTo(0, h); for (let x = 0; x <= w; x += 4) c.lineTo(x, h - 34 + k * 11 - 6 * Math.sin(x / 11 + k * 1.4)); c.lineTo(w, h), c.fill(); } };
  flag(0, 'らーめん', '#b8140f', ['#ffffff', '#5a0604'], 'potta', waves('rgba(255,208,70,0.5)')), flag(1, '処方せん', '#0f7a45', ['#ffffff', '#084a28'], 'kaku', (c, w) => { flat(c, '#ffffff', 0, 0, w, 30), flat(c, '#0f7a45', 58, 4, 12, 22), flat(c, '#0f7a45', 53, 9, 22, 12); }), flag(2, '営業中', '#1c2f5e', ['#ffffff', '#0c1734'], 'brush', waves('rgba(255,255,255,0.35)'));
  flag(3, '高価買取', '#ffd21c', ['#c4141c', '#ffffff'], 'dela', (c, w, h) => flat(c, '#c4141c', 0, h - 40, w, 40)), flag(4, '新台入替', '#d81e10', ['#ffe94a', '#5a0604'], 'dela', (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#ff5a1c'), q.addColorStop(1, '#a80a12'), flat(c, q, 0, 0, w, h); }), flag(5, '景品入荷', '#e4418c', ['#ffffff', '#7a0f4a'], 'pop', waves('rgba(120,220,255,0.6)')), flag(6, 'おでん', '#e8641b', ['#ffffff', '#7a2a04'], 'pop', waves('rgba(255,240,190,0.5)'));

  // ------------------------------------------------------------------ the lit stands: the town's own projecting signs
  stands.forEach(([r, k], i) => { cell(`lit${i}`, (c, w, h) => { (c.imageSmoothingQuality = 'high'), c.drawImage(sheets[r], (k % 16) * 128, (r === 'V' ? 1024 : 1280) + Math.floor(k / 16) * 384, 128, 384, 0, 0, w, h); }), each(`lit${i}`, () => ({ a: 1, h: 0, r: 0.25, m: 0 })); });

  // ------------------------------------------------------------------ out: colour + alpha; normals from the heights at half the size, roughness, metal
  const img = g.getImageData(0, 0, S, S).data, colour = new Uint8Array(S * S * 4), N = S / 2, surface = new Uint8Array(N * N * 4), who = new Uint16Array(S * S);
  Object.values(at).forEach(([x, y, w, h], k) => { for (let j = y; j < y + h; j++) who.fill(k + 1, j * S + x, j * S + x + w); });
  for (let i = 0; i < S * S; i++) (colour[4 * i] = img[4 * i]), (colour[4 * i + 1] = img[4 * i + 1]), (colour[4 * i + 2] = img[4 * i + 2]), (colour[4 * i + 3] = A[i]);
  const high = (x, y, o) => { const p = Math.min(S - 1, Math.max(0, y)) * S + Math.min(S - 1, Math.max(0, x)); return who[p] === who[o] ? H[p] : H[o]; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let nx = 0, ny = 0, rough = 0, met = 0;
    for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const x = 2 * i + p, y = 2 * j + q, o = y * S + x; (nx += (high(x - 1, y, o) - high(x + 1, y, o)) / 2), (ny += (high(x, y + 1, o) - high(x, y - 1, o)) / 2), (rough += R[o]), (met += M[o]); }
    // (heights are in fourths of a px: soft)
    (nx *= 0.25 * 0.5), (ny *= 0.25 * 0.5);
    const l = Math.hypot(nx, ny, 1), o = 4 * (j * N + i);
    (surface[o] = Math.round((nx / l) * 127.5 + 127.5)), (surface[o + 1] = Math.round((ny / l) * 127.5 + 127.5)), (surface[o + 2] = Math.round(sat(rough / 4) * 255)), (surface[o + 3] = Math.round(127.5 + met / 8));
  }
  const send = (a) => { let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
  return { colour: send(colour), surface: send(surface) };
}

(async () => {
  const at = pack(CELLS, LATER), css = Object.entries(FAMILIES).flatMap(([f, weights]) => {
    const dir = fs.readdirSync(FONTS).find((d) => d.startsWith(`fontsource-${f}-`)) ?? f, root = path.resolve(FONTS, dir, fs.existsSync(path.join(FONTS, dir, 'package')) ? 'package' : '.');
    return weights.map((w) => `<link rel="stylesheet" href="file://${root}/${w}.css">`);
  });
  const page0 = path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'things-')), 'things.html');
  fs.writeFileSync(page0, `<!doctype html><meta charset="utf-8">${css.join('')}<body></body>`);
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => (console.error(e.stack), (process.exitCode = 1)));
  await page.goto(`file://${page0}`);
  const all = [...new Set(draw.toString().match(/[^\x00-\x7f]/g))].join('');
  const sheets = Object.fromEntries([['V', 'signs'], ['U', 'more']].map(([r, n]) => [r, `data:image/webp;base64,${fs.readFileSync(path.join(__dirname, `../../public/textures/city/${n}.webp`)).toString('base64')}`]));
  const out = await page.evaluate(async ([code, cells, size, chars, urls, stands]) => {
    for (const f of ['900 40px "Zen Kaku Gothic New"', '700 40px "Zen Kaku Gothic New"', '800 40px "Shippori Mincho"', '400 40px "Dela Gothic One"', '400 40px "Reggae One"', '400 40px "Potta One"', '400 40px "Yusei Magic"', '700 40px "Kaisei Decol"', '400 40px "Yuji Syuku"', '400 40px "Mochiy Pop One"', '400 40px "Zen Antique"', '800 40px "M PLUS Rounded 1c"', '400 40px "RocknRoll One"'])
      if (!(await document.fonts.load(f, chars)).length) throw new Error(`no font for ${f}`);
    const pictures = {};
    for (const [r, url] of Object.entries(urls)) (pictures[r] = new Image()), (pictures[r].src = url), await pictures[r].decode();
    return (0, eval)(`(${code})`)(cells, size, pictures, stands);
  }, [draw.toString(), at, S, all, sheets, STANDS]);
  await browser.close();
  fs.rmSync(path.dirname(page0), { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  const raw = (s, n) => sharp(Buffer.from(s, 'base64'), { raw: { width: n, height: n, channels: 4 } }), sizes = [];
  for (const [name, s, n, o] of [['things', out.colour, S, { quality: 86, alphaQuality: 90, smartSubsample: true }], ['things-n', out.surface, S / 2, { quality: 88, alphaQuality: 80, smartSubsample: true }]]) {
    await raw(s, n).webp(o).toFile(path.join(OUT, `${name}.webp`));
    if (process.argv.includes('--png')) await raw(s, n).removeAlpha().png().toFile(path.join(OUT, `${name}.png`)), await raw(s, n).extractChannel(3).png().toFile(path.join(OUT, `${name}-a.png`));
    sizes.push(`${name}.webp ${(fs.statSync(path.join(OUT, `${name}.webp`)).size / 1e3).toFixed(0)} kB`);
  }
  fs.writeFileSync(path.join(__dirname, '../../src/game/city/things/atlas.json'), `{\n${Object.entries(at).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
  console.log(`${CELLS.length + LATER.length} cells, ${((100 * [...CELLS, ...LATER].reduce((s, c) => s + c[1] * c[2], 0)) / S / S).toFixed(0)} % of the picture; ${sizes.join(', ')}`);
})();
