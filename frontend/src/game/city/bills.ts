// Paper that has been stuck on steel, shutters and poles and torn off again, or half of it: what is left keeps the corners that the
// tape held, its edge is torn across the print, white where the paper's own inside shows. Not a picture of a scrap: its outline is
// built, so that whatever it hangs on is seen round it. DOM-free.
import type { Walls } from './houses';
import type { Dice, V3 } from './mesh';
import { signUv, type Region } from './signs';

/** a place on whatever it is stuck to: m to the right of its left edge, m over its foot, m out */
export type At = (r: number, h: number, out: number) => V3;

/** the strips of tape on the print sheet (region I, its lowest 44 px): clear tape gone yellow, brown paper, grey cloth, white paper */
const TAPES = 4;
/** which corners are left of a sheet: along the top; the left or the right corner; both upper corners; the whole of it but one corner */
const LEFT = { top: 0, left: 1, right: 2, ears: 3, most: 4 } as const;

/** what is left of a bill `w` × `h`, whose print is cell `i` of region `region` */
export function torn(faces: Walls, at: At, w: number, h: number, region: Region, i: number, d: Dice) {
  const [u0, v0, u1, v1] = signUv(region, i), seed = d.int(4096), kind = d.pick([LEFT.top, LEFT.top, LEFT.left, LEFT.right, LEFT.ears, LEFT.most]), n = 9, deep = d.range(0.25, 0.7), run = d.range(1.2, 2.6), fold = d.range(-0.12, 0.12);
  /** how far down it is still there at `t` (0 … 1 along it), a share of its height; torn in short jerks */
  const reach = (t: number): number => {
    const jag = (d.next() - 0.5) * 0.09;
    const k = kind === LEFT.top ? deep + fold * (t - 0.5) * 3 : kind === LEFT.left ? 1 - t * run : kind === LEFT.right ? 1 - (1 - t) * run : kind === LEFT.ears ? Math.abs(t - 0.5) * run - 0.12 : t > 0.62 ? 1 - (t - 0.62) * run : 1.2;
    return Math.max(0, Math.min(1, k + (k < 1 ? jag : 0)));
  };
  const down = Array.from({ length: n + 1 }, (_, k) => reach(k / n)), [t0, s0, t1, s1] = signUv('I', 0);
  for (const under of [true, false]) for (let k = 0; k < n; k++) {
    // (the inside of the paper stands out a few millimetres under the print)
    const more = (q: number) => (q > 0 && q < 1 ? Math.min(1, q + (under ? 0.003 + 0.004 * ((k * 7) % 3) : 0) / h) : q), a = more(down[k]), b = more(down[k + 1]), x0 = (k / n) * w, x1 = ((k + 1) / n) * w;
    if (a < 0.02 && b < 0.02) continue;
    const o = under ? 0 : 0.0006, uv = (t: number, q: number): [number, number] => (under ? [t0 + (t1 - t0) * 0.94, s0 + (s1 - s0) * 0.09] : [u0 + (u1 - u0) * (0.01 + 0.98 * t), v1 - (v1 - v0) * (0.01 + 0.98 * q)]);
    faces.scrap([at(x0, h * (1 - a), o), at(x1, h * (1 - b), o), at(x1, h, o), at(x0, h, o)], [uv(k / n, a), uv((k + 1) / n, b), uv((k + 1) / n, 0), uv(k / n, 0)], seed, 1);
  }
  // ---- the tape: across the corners that are left, and what stayed of it where the paper has gone
  const which = d.int(TAPES), band = (t1 - t0) / TAPES, tape = (r: number, up: number, len: number, wide: number, tilt: number) => {
    const c = Math.cos(tilt) / 2, s = Math.sin(tilt) / 2, p = (a: number, b: number): V3 => at(r + a * len * c - b * wide * s, up + a * len * s + b * wide * c, 0.0012), x = t0 + band * (which + 0.08), y = band * 0.84;
    faces.scrap([p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], [[x, s0 + (s1 - s0) * 0.02], [x + y, s0 + (s1 - s0) * 0.02], [x + y, s0 + (s1 - s0) * 0.15], [x, s0 + (s1 - s0) * 0.15]], seed, 1);
  };
  const long = Math.min(0.055, w * 0.3), wide = Math.min(0.018, long * 0.4);
  for (const [r, up, turn] of [[0, h, 0.7], [w, h, -0.7], [0, 0, -0.7], [w, 0, 0.7]] as const) if (d.chance(up ? 0.9 : 0.6)) tape(r, up, long * d.range(0.7, 1.1), wide, turn + d.range(-0.3, 0.3));
}
