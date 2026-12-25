// The coloured pieces of a carriageway: blue arrowheads along the kerb that say a bicycle belongs there (矢羽根, 75 cm wide and
// 1.5 m long, every ten metres), and the red anti-skid layer before some of the signals. Both go by the streets' lanes, not
// by the tile: a neighbour lays its own half of one that crosses the edge. And the yellow of the kerbs: a metre on, a metre
// off where nobody may park, all along where nobody may stop (DOM-free: the city's workers).
import { HOLD, KIND, ROAD as CLASS, TILE, type Roads, type Street } from './format';
import { hash } from './mesh';
import { boxOf } from './nearness';
import { KERB_DASHED, KERB_SOLID, LANE_ARROW, LANE_RED, MARK, type Layer } from './paving';
import { lanesOf } from './traffic/paths';

const ON = 1 << KIND.road, WIDE = 75, LONG = 150, EVERY = 1000;

/** has it blue arrowheads? A name has them along its whole way */
export const cycled = (s: Street, i: number) => s.level === 0 && !s.link && s.cls >= CLASS.tertiary && s.cls < CLASS.motorway && s.fwd + s.back >= 2 && hash(s.name || i, s.name ? 5 : 6, 41) < 0.5;
/** is the way up to one of its stop lines red? */
export const reddened = (s: Street, i: number, back: boolean) => s.level === 0 && s.cls >= CLASS.tertiary && s.cls < CLASS.motorway && (back ? s.back : s.fwd) >= 2 && hash(i, back ? 1 : 2, 43) < 0.2;

/** what is painted on its kerbs, the whole way of a name: a big street has something more often than not, a small one seldom */
export const yellowed = (s: Street, i: number) => {
  if (s.level !== 0 || s.link || s.cls < CLASS.street || s.cls >= CLASS.motorway) return 0;
  const d = hash(s.name || i, s.name ? 8 : 9, 47), big = s.cls >= CLASS.tertiary;
  return d < (big ? 0.42 : 0.1) ? KERB_DASHED : d > (big ? 0.9 : 0.98) ? KERB_SOLID : 0;
};
/** … at a place of a tile (cm from its corner `x`, `z`, m): what the nearest street has */
export function kerbPaint(roads: Roads, x: number, z: number): (px: number, pz: number) => number {
  const near: { s: Street; code: number }[] = [];
  let any = false;
  for (const [i, s] of roads.streets.entries()) {
    const b = boxOf(s), room = 300;
    if (s.level !== 0 || s.cls < CLASS.lane || b[2] < x * 10 - room || b[3] < z * 10 - room || b[0] > (x + TILE) * 10 + room || b[1] > (z + TILE) * 10 + room) continue;
    const code = yellowed(s, i);
    (any ||= code > 0), near.push({ s, code });
  }
  if (!any) return () => 0;
  return (px, pz) => {
    const qx = x * 10 + px / 10, qz = z * 10 + pz / 10;
    let best = 40, code = 0;
    for (const { s, code: c } of near) {
      const p = s.line, b = boxOf(s), half = Math.max(s.l, s.r);
      if (qx < b[0] - half - best || qx > b[2] + half + best || qz < b[1] - half - best || qz > b[3] + half + best) continue;
      for (let k = 2; k < p.length; k += 2) {
        const ex = p[k] - p[k - 2], ez = p[k + 1] - p[k - 1], t = Math.min(1, Math.max(0, ((qx - p[k - 2]) * ex + (qz - p[k - 1]) * ez) / (ex * ex + ez * ez || 1)));
        const d = Math.abs(Math.hypot(qx - p[k - 2] - ex * t, qz - p[k - 1] - ez * t) - half);
        if (d < best) (best = d), (code = c);
      }
    }
    return code;
  };
}

/** `x`, `z`: the tile's corner (m, from the city's origin) */
export function laneColours(l: Layer, roads: Roads, x: number, z: number) {
  const side = TILE * 100;
  for (const [i, s] of roads.streets.entries()) {
    const arrows = cycled(s, i), red = [false, true].map((back) => reddened(s, i, back));
    if (!arrows && !red[0] && !red[1]) continue;
    const b = boxOf(s), room = 150;
    if (b[2] < x * 10 - room || b[3] < z * 10 - room || b[0] > (x + TILE) * 10 + room || b[1] > (z + TILE) * 10 + room) continue;
    const pts = s.line.map((v, k) => v * 10 - (k & 1 ? z : x) * 100), at = [0];
    for (let k = 2; k < pts.length; k += 2) at.push(at[at.length - 1] + Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]));
    const L = at[at.length - 1], lanes = lanesOf(s), wide = lanes.map((w) => (w.length > 1 ? Math.abs(w[1] - w[0]) : 3));
    if (arrows) for (const [k, sign] of [[0, -1], [1, 1]] as const) {
      // (along the left edge of that traffic's first lane: lanes are told in metres to the right of the line)
      if (!lanes[k].length) continue;
      const off = (lanes[k][0] + sign * (wide[k] / 2 - 0.62)) * 100;
      for (let d = s.ma * 10 + 900; d < L - s.mb * 10 - 700; d += EVERY) {
        let q = 1;
        while (q < at.length - 1 && at[q] < d) q++;
        const n = at[q] - at[q - 1] || 1, tx = (pts[2 * q] - pts[2 * q - 2]) / n, tz = (pts[2 * q + 1] - pts[2 * q - 1]) / n, f = d - at[q - 1];
        const px = pts[2 * q - 2] + tx * f - tz * off, pz = pts[2 * q - 1] + tz * f + tx * off;
        if (px < -LONG || pz < -LONG || px > side + LONG || pz > side + LONG) continue;
        l.rect(px, pz, Math.atan2(tx, tz) + (k ? Math.PI : 0), WIDE + 4, LONG + 4, ON, MARK.colour, LANE_ARROW, 0.44);
      }
    }
    for (const h of s.holds) {
      if (h.kind !== HOLD.signal || !red[h.back ? 1 : 0]) continue;
      const way = lanes[h.back ? 1 : 0], w = wide[h.back ? 1 : 0] / 2, long = 1800 + 200 * Math.floor(hash(i, 7, 43) * 7), stop = h.at * 10;
      const from = h.back ? stop + 60 : Math.max(s.ma * 10, stop - long), to = h.back ? Math.min(L - s.mb * 10, stop + long) : stop - 60;
      if (to - from < 600) continue;
      const line = part(pts, at, from, to), a = -(Math.min(...way) - w) * 100, c = -(Math.max(...way) + w) * 100;
      l.strip(line, false, c + 8, a - 8, ON, MARK.colour, LANE_RED, 0.295);
    }
  }
}

/** the piece of a line between two places along it */
function part(p: number[], at: number[], from: number, to: number): number[] {
  const on = (d: number, k: number) => {
    const f = (d - at[k - 1]) / (at[k] - at[k - 1] || 1);
    return [p[2 * k - 2] + (p[2 * k] - p[2 * k - 2]) * f, p[2 * k - 1] + (p[2 * k + 1] - p[2 * k - 1]) * f];
  };
  const out: number[] = [];
  for (let k = 1; k < at.length; k++) {
    if (at[k] < from || at[k - 1] > to) continue;
    if (!out.length) out.push(...on(Math.max(from, at[k - 1]), k));
    out.push(...on(Math.min(to, at[k]), k));
  }
  return out;
}
