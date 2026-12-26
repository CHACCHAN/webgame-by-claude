import { clamp, fbm, noise2, smoothstep } from '../util/math';

/**
 * What holds the face of a cutting beside a mountain road, stretch by stretch. A pass is never of one piece: every slide
 * and every budget of fifty years left its own few dozen metres, so along one cutting stand, one after another,
 *
 *  - `block`: sloped blocks (間知ブロック), up to five metres;
 *  - `cast`: a leaning wall poured against the slope (もたれ式擁壁), with the marks of its panels;
 *  - `mortar`: the rock itself under a skin of sprayed mortar (モルタル吹付): it follows every lump;
 *  - `frame`: the grid of beams (法枠) with sprayed fields, `planted`: the same with grass and scrub in the fields;
 *  - `net`: bare rock behind a hanging net (落石防護網).
 *
 * DOM-free and from the place alone. `roadside.ts` builds them, `weatheredConcrete.ts` draws their faces.
 */
export type SlopeWork = 'block' | 'cast' | 'mortar' | 'frame' | 'planted' | 'net';
export interface WorkedSlope { from: number; to: number; work: SlopeWork; dice: number; fence: boolean }

/** 0 … 1 for a place and a side */
const roll = (s: number, side: number, k: number) => {
  const v = Math.sin((s + 1) * 12.9898 + side * 4.1414 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** how often each is met, by the height of the wall there: low, a storey, high */
const OFTEN: Record<SlopeWork, readonly [number, number, number]> = {
  block: [6, 4.4, 0.7],
  cast: [3, 2.6, 1.2],
  mortar: [1.4, 2, 2.8],
  frame: [0, 0.9, 3],
  planted: [0, 0.5, 1.5],
  net: [0, 1.6, 2.7],
};
/** the highest a wall of that kind is built here (m) */
const LIMIT: Partial<Record<SlopeWork, number>> = { block: 5.2, cast: 5.6 };

/**
 * The cutting from `a` to `b` in stretches of 22 to 70 m on even stations, no two alike beside each other. `heightAt`: how high the
 * wall stands (m); `all`: also what only the best quality has the surfaces for (a net on rock, planted fields).
 */
export function slopeWorks(a: number, b: number, side: number, heightAt: (s: number) => number, all = true): WorkedSlope[] {
  const out: WorkedSlope[] = [];
  let from = a, last: SlopeWork | null = null;
  while (from < b) {
    const long = 22 + 2 * Math.floor(roll(from, side, 1) ** 1.4 * 25);
    let to = from + long + (from + long) % 2;
    if (b - to < 20) to = b;
    let top = 0;
    for (let s = from; s <= to; s++) top = Math.max(top, heightAt(s));
    // (between the heights the odds go over from one to the next)
    const at = top < 3.2 ? smoothstep(1.7, 3.2, top) : 1 + smoothstep(3.6, 5, top);
    let sum = 0;
    const odds = (Object.keys(OFTEN) as SlopeWork[]).map((work) => {
      const o = OFTEN[work], i = Math.min(1, Math.floor(at)), f = at - i;
      const often = work === last || top > (LIMIT[work] ?? 99) || (!all && (work === 'net' || work === 'planted')) ? 0 : o[i] + (o[i + 1] - o[i]) * f;
      sum += often;
      return [work, often] as const;
    });
    let dice = roll(from, side, 2) * sum, work: SlopeWork = 'mortar';
    for (const [w, often] of odds) {
      if (often <= 0) continue;
      work = w;
      if ((dice -= often) < 0) break;
    }
    out.push({ from, to, work, dice: roll(from, side, 3), fence: work !== 'net' && roll(from, side, 4) < 0.62 });
    last = work;
    from = to;
  }
  return out;
}

/** whether a face follows the rock under it */
export const rough = (work: SlopeWork) => work === 'mortar' || work === 'net';

/**
 * How far such a face stands out of (or lies behind) the plane of the wall at station `s`, `h` metres over the road (m, towards the
 * road). Nothing at the ends of a stretch, where it meets another's flat face; little at the foot, where the gutter runs.
 */
export function lumps(slope: WorkedSlope, side: number, s: number, h: number, top: number): number {
  const u = s + side * 531, end = smoothstep(0, 3.5, Math.min(s - slope.from, slope.to - s));
  const foot = smoothstep(-0.1, 1.3, h), brow = 1 - 0.55 * smoothstep(top - 0.9, top + 0.1, h);
  let d: number;
  if (slope.work === 'mortar') d = 0.3 * (fbm(u / 7.5, h / 4.2 + 9, 2) * 1.6) + 0.1 * noise2(u / 1.9, h / 1.5 + 40);
  else {
    // beds that lie a little askew, one standing out over the next, broken by upright clefts
    const bed = h + 0.16 * u + 0.5 * noise2(u / 9, h / 6 + 70), step = bed / 1.15, f = step - Math.floor(step);
    const own = noise2(Math.floor(step) * 7.7, u / 4.5);
    d = 0.42 * fbm(u / 8, h / 4 + 23, 2) * 1.6 + 0.2 * own + 0.12 * (1 - smoothstep(0, 0.35, f)) - 0.22 * smoothstep(0.25, 0.55, noise2(u / 1.7 + 3, h / 5));
  }
  return clamp(d, -0.45, 0.42) * end * foot * brow;
}
