// What was sprayed or written by night on shutters, hoardings and the backs of cabinets: a name of four or five letters in one go of
// the hand (invented ones), drawn from strokes with dice, with a line under it, a crown over it, paint that ran. Ribbons that lie on what
// they are written on: no picture. DOM-free.
import type { At } from './bills';
import { STUFF, paint, type Dice, type Paint, type Solids, type V3 } from './mesh';

/** the strokes of a hand in a hurry, letter by letter as in `ORDER`, each a run of points a curve goes through (0 … 1 to the right and up) */
const ORDER = 'ABCEKORSZNWTYU4';
const LETTERS: readonly (readonly (readonly number[])[])[] = [
  [[0, 0, 0.35, 1, 0.55, 0.95, 0.7, -0.05], [-0.1, 0.35, 0.95, 0.42]], [[0.15, 0.95, 0.05, 0.05], [0, 0.95, 0.75, 0.85, 0.2, 0.5, 0.85, 0.3, 0.05, 0]], [[0.85, 0.85, 0.3, 1, 0, 0.4, 0.35, -0.02, 0.9, 0.2]],
  [[0.8, 1, 0.1, 0.9, 0.05, 0.5, 0.6, 0.52, 0.1, 0.45, 0.05, 0.02, 0.9, 0.08]], [[0.1, 1, 0, -0.1], [0.85, 1, 0.05, 0.45, 0.95, -0.12]], [[0.35, 1, -0.02, 0.45, 0.4, -0.02, 0.85, 0.5, 0.4, 1.02, 0.2, 0.9]],
  [[0.05, 0, 0.12, 1, 0.8, 0.85, 0.12, 0.45, 0.9, -0.15]], [[0.85, 0.9, 0.35, 1.05, 0.12, 0.72, 0.78, 0.35, 0.4, -0.05, -0.05, 0.12]], [[0, 0.95, 0.9, 1.02, 0.05, 0.02, 1, 0.08]], [[0, 0, 0.1, 1, 0.75, 0, 0.88, 1.15]],
  [[0, 1, 0.3, 0, 0.55, 0.7, 0.75, 0, 1.1, 1.1]], [[-0.1, 1, 0.95, 0.95], [0.5, 1, 0.4, -0.15]], [[0, 0.95, 0.45, 0.5, 0.9, 1], [0.45, 0.5, 0.3, -0.2]], [[0.05, 1, 0, 0.2, 0.45, -0.02, 0.8, 0.25, 0.85, 1.05]], [[0.75, 1, 0, 0.35, 0.95, 0.4], [0.7, 0.75, 0.62, -0.12]],
];
/** whose names: nobody's */
const NAMES = 'KEZO NOBAK TERUZ ZOKA YOWA SONEK RAKU4 OKZE BANTO WAZEK NERZO KUZE SAKRO AZUKE ROWAK TENKO BEZU CUTA EKATO UBASE YAKRO SOBAR 4KAZE TSUKA BOKAN OTERU'.split(' ');
/** black and silver mostly, as the tins sell */
const INKS: readonly Paint[] = ['#121316', '#121316', '#121316', '#b4b9bc', '#1c3c8f', '#8e1f28', '#e2e2dc', '#17573a'].map((c) => paint(c, STUFF.paint));

/** one stroke `wide` m broad through points (r, h …, m): a curve through them, thinner where the hand is fast and where it lifts */
function stroke(o: Solids, at: At, p: readonly number[], wide: number, c: Paint) {
  const n = p.length / 2, q = (i: number, k: number) => p[2 * Math.max(0, Math.min(n - 1, i)) + k], line: [number, number][] = [];
  for (let i = 0; i + 1 < n; i++) for (let s = 0; s < 5 || (i === n - 2 && s === 5); s++) {
    const t = s / 5, to = (k: number) => { const a = q(i - 1, k), b = q(i, k), e = q(i + 1, k), f = q(i + 2, k); return b + 0.5 * t * (e - a + t * (2 * a - 5 * b + 4 * e - f + t * (3 * (b - e) + f - a))); };
    line.push([to(0), to(1)]);
  }
  const a = at(0, 0, 0), b = at(0, 0, 1), nx = b[0] - a[0], ny = b[1] - a[1], nz = b[2] - a[2], first = o.count, m = line.length;
  for (const [i, [r, h]] of line.entries()) {
    const [r0, h0] = line[Math.max(0, i - 1)], [r1, h1] = line[Math.min(m - 1, i + 1)], l = Math.hypot(r1 - r0, h1 - h0) || 1, w = (wide / 2) * (i === 0 || i === m - 1 ? 0.55 : 0.85 + 0.25 * Math.sin(i * 1.7)), x = (-(h1 - h0) / l) * w, y = ((r1 - r0) / l) * w;
    for (const e of [-1, 1]) { const v: V3 = at(r + e * x, h + e * y, 0); o.vertex(v[0], v[1], v[2], nx, ny, nz, c); }
    if (i) { const k = first + 2 * i; o.index.push3(k - 2, k, k + 1), o.index.push3(k - 2, k + 1, k - 1); }
  }
}

/** a name about `w` m long, its foot's left end at (0, 0) of `at`, sprayed (`wide` 2 cm) or with a felt pen */
export function scrawl(o: Solids, at: At, w: number, wide: number, d: Dice) {
  const name = d.pick(NAMES), n = name.length, step = w / (n + 0.2), high = step * d.range(1.15, 1.7), lean = d.range(0.05, 0.32), rise = d.range(-0.05, 0.12), c = d.pick(INKS);
  for (let i = 0; i < n; i++) {
    const own = d.range(0.8, 1.15) * (i === 0 || (i === n - 1 && d.chance(0.5)) ? 1.25 : 1), r0 = i * step, h0 = rise * r0 + d.range(-0.04, 0.04) * high;
    for (const s of LETTERS[ORDER.indexOf(name[i])]) stroke(o, at, s.map((v, j) => (j & 1 ? h0 + v * high * own : r0 + (v * 1.02 + s[j + 1] * lean) * step * own)), wide, c);
  }
  if (d.chance(0.55)) stroke(o, at, [w * 1.02, rise * w - high * 0.12, w * 0.5, -high * 0.26, -step * 0.2, -high * 0.2, w * 0.35, -high * 0.36].slice(0, d.chance(0.5) ? 8 : 6), wide * 0.9, c);
  if (d.chance(0.25)) { const x = step * 0.4, y = high * 1.42; stroke(o, at, [x, y, x + step * 0.1, y + high * 0.24, x + step * 0.25, y + high * 0.06, x + step * 0.38, y + high * 0.3, x + step * 0.52, y + high * 0.04, x + step * 0.68, y + high * 0.22, x + step * 0.7, y], wide * 0.8, c); }
  // (where the hand was slow it ran)
  if (wide > 0.012) for (let i = 0, m = d.int(5); i < m; i++) {
    const x = d.range(0.1, 0.95) * w, y = d.range(0.05, 0.5) * high, l = d.range(0.06, 0.3), e = 0.0025;
    o.quad(at(x - e, y - l, 0), at(x + e, y - l, 0), at(x + e, y, 0), at(x - e, y, 0), c);
  }
}
