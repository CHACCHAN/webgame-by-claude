import type { Run, Web } from './paths';

// Where two nearly parallel roads meet, their lane centres can differ
// sideways by more than the entire link. The link locates the car, but
// it is too short to steer along it. A sideways heading sampled on the
// joint pulls a second of the Hermite curve across the next lane or kerb.
export function throughJoin(web: Web, e: number) {
  // paths.curve represents a link shorter than 1.5 m by one chord.
  if (web.length[e] >= 1.5) return false;
  const a = web.runs[web.runOf[web.from[e]]].to, b = web.runs[web.runOf[web.to[e]]].from;
  return a[2] * b[2] + a[3] * b[3] > .985; // within about 10 degrees
}

type PaintedJoin = {
  a: number; b: number; x: number; z: number; before: number; after: number; back?: boolean;
  /** m right of the new lane centre on entry, indexed by incoming lane */
  shift?: number[];
  /** lane centres from left to right, in metres right of the survey axis */
  approach?: number[]; departure?: number[]; shortRun?: boolean;
};
const PAINTED: PaintedJoin[] = [
  // Meiji-dori. Four lanes into three, the left parapet starts at -7.16.
  { a: 4960, b: 4970, x: 134.29, z: -1625.82, before: 4, after: 3,
    approach: [-5.68, -3.12, -.54, 2.06], shift: [-.78, 1.78, .86, 0] },
  // Yamate-dori. The right kerb closes to +3.78, with a post at +5.68.
  { a: 11897, b: 11898, x: -2458.7, z: 286.6, before: 3, after: 2,
    approach: [-2.43, -.03, 2.37], shift: [0, -.96, .28] },
  // Joshi-idai-dori. A single lane bends right by the post.
  { a: 12126, b: 11757, x: 860.6, z: 241.9, before: 1, after: 1, shift: [-.22] },
  // Koshu-kaido. The three-metre run borrowed lines beyond the median.
  { a: 15743, b: 15394, x: -1301.6, z: 1401.9, before: 3, after: 4,
    departure: [-4.5, -1.15, 2.23, 5.56], shortRun: true },
  // Expressway 4. The wall at the ramp narrows the left lane.
  { a: 17708, b: 17700, x: 793.7, z: 2226.3, before: 2, after: 2, shift: [-.57, -.4] },
  // Koshu-kaido entering the underpass. Both pillars are inside the rails.
  { a: 15497, b: 15834, x: 434.9, z: 1417.6, before: 2, after: 2, shift: [.36, .44] },
  // Expressway 4, westbound portal. The opening is -3.83 to +1.88.
  { a: 17128, b: 17127, x: 1589.8, z: 2036.3, before: 2, after: 2,
    approach: [-2.32, .34], departure: [-2.32, .34], shift: [0, 0] },
  // Senkawa-dori. The two lanes have already been laid between the kerbs.
  { a: 65, b: 8, back: true, x: -2957.8, z: -3575.3, before: 1, after: 1, shift: [-.34] },
  // The left post after the southern underpass is only 1.96 m from the axis.
  { a: 18055, b: 18058, back: true, x: 108.9, z: 2732.8, before: 1, after: 1,
    approach: [-.28], shift: [-.3] },
  // Route 72. The bridge loses a lane just before the left post at -2.87.
  { a: 9311, b: 9317, x: -805.97, z: -451.5, before: 2, after: 1,
    approach: [-4.66, -1.16], shift: [-1.6, -1.14] },
];

// At a handful of junctions, the fitted road and the original lane
// centres differ enough for the turn to run through a wall. Store only
// the fitted endpoints and shifts. The timetable still runs on the
// original distances, lane reservations, directions and widths.
type End = { centres: number[]; beginning: boolean; whole: boolean };

export class PaintedJoins {
  readonly shifts = new Map<number, number>();
  private readonly ends = new Map<number, End>();

  constructor(web: Web) {
    for (let e = web.lanes; e < web.n; e++) {
      if (!throughJoin(web, e)) continue;
      const a = web.from[e], b = web.to[e], r = web.runs[web.runOf[a]], t = web.runs[web.runOf[b]];
      const p = r.pieces.at(-1)!, q = t.pieces[0];
      const fit = PAINTED.find(f =>
        p.street === f.a && q.street === f.b && p.back === !!f.back && q.back === !!f.back &&
        r.lanes === f.before && t.lanes === f.after && Math.hypot(t.from[0] - f.x, t.from[1] - f.z) < .2);
      if (!fit || (fit.departure && !!fit.shortRun !== (t.length < 3.1))) continue;
      if (fit.approach) this.ends.set(r.id, { centres: fit.approach, beginning: false, whole: false });
      if (fit.departure) this.ends.set(t.id, { centres: fit.departure, beginning: true, whole: !!fit.shortRun });
      // Match Timetable.go. Below this threshold there is no shift on exit.
      if (fit.shift && Math.abs(web.aside[e]) > .05) this.shifts.set(e, fit.shift[web.slotOf[a]]);
    }
  }

  /** Keep the lane straight for four metres at the opening. Return to
   * its own paint over the next 17 m, less on a short approach. */
  align(run: number, length: number, step: number, offsets: Float64Array[]) {
    const end = this.ends.get(run);
    if (!end) return;
    const span = Math.min(17, Math.max(1, length - 4));
    for (let i = 0; i < offsets[0].length; i++) {
      const d = end.beginning ? i * step : length - i * step;
      const q = end.whole ? 0 : Math.min(1, Math.max(0, (d - 4) / span));
      if (q === 1) continue;
      const w = q * q * (3 - 2 * q);
      for (let k = 0; k < offsets.length; k++) {
        offsets[k][i] = offsets[k][i] * w + end.centres[k] * (1 - w);
      }
    }
  }
}

// The ramp runs between two parapets. The ground network cannot pick
// up the lines on the deck, which drift west through the bend. Each
// row gives distance from the surveyed start and the two lane centres
// in metres to its right. Both ends meet the unshifted deck joints.
const cut = [[0, -1.46, 1.35], [74, -1.46, 1.35], [110, -1.575, 1.175]];
const bend = [
  [0, -1.575, 1.175], [40, -1.55, 1.11], [130, -1.63, 1.2], [211, -2.21, .95],
  [326, -2.17, .95], [360, -2.12, .76], [405, -1.575, 1.175],
];

export function alignYamate(run: Run, step: number, offsets: Float64Array[]) {
  if (run.lanes !== 2 || run.pieces.length !== 1) return;
  const p = run.pieces[0];
  if (p.back || Math.abs(run.o0[0] + 1.575) > .001 || Math.abs(run.o0[1] - 1.175) > .001) return;
  const spans = p.street === 17913 && p.skip === 13 && run.a === 13437 && run.b === 13350 ? cut :
    p.street === 17794 && !p.skip && run.a === 13350 && run.b === 12686 ? bend : null;
  if (!spans) return;
  for (let i = 0, j = 1; i < offsets[0].length; i++) {
    const d = i * step + p.skip;
    while (j < spans.length - 1 && d > spans[j][0]) j++;
    const a = spans[j - 1], b = spans[j], f = Math.min(1, (d - a[0]) / (b[0] - a[0]));
    const w = f * f * (3 - 2 * f);
    for (let k = 0; k < 2; k++) offsets[k][i] = a[k + 1] * (1 - w) + b[k + 1] * w;
  }
}
