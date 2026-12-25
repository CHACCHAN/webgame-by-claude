// Pavements where the survey has none. For many streets it outlines only the whole ground between the buildings, and
// that ground came out as carriageway up to the houses' walls: 明治通り's east side by 新宿三丁目 had 19 m of asphalt for
// three lanes and nowhere to walk. On a big street (secondary and up) whose buildings stand straight on the kerb, what the
// lanes do not need becomes the pavement it has in reality; where the ground is only as wide as the lanes it stays.
import { RANK, samples, type Edge } from './network';

/** what a lane needs, and what is left beside the kerb (m) */
export const LANE_NEEDS = 3.1, GUTTER = 0.5;
/** the widest and the narrowest pavement worth laying (m), and how long a street without one must be (samples of 4 m) */
export const WIDEST = 5, NARROWEST = 1.4, LEAST = 5;

/** a street's carriageway at each sample (4 m), from its line to either side (m, 0 = none), and whether a side has houses straight on its kerb and no pavement */
export interface Side { w: Float32Array; bare: Uint8Array }
export interface Walk { side: 1 | -1; from: number; to: number; /** per sample from `from`: the new kerb and the old one (m from the line) */ kerb: number[]; edge: number[] }

/** Where along a street, and how wide, a pavement goes: `l`, `r` its two sides. */
export function cutsOf(l: Side, r: Side, lanes: number, oneway: boolean): Walk[] {
  const n = l.w.length, out: Walk[] = [];
  for (const side of [-1, 1] as const) {
    const me = side < 0 ? l : r, other = side < 0 ? r : l, needs = lanes * LANE_NEEDS + GUTTER * (oneway ? 1 : 2);
    /** the pavement there is room for at a sample */
    const room = (i: number) => Math.min(WIDEST, other.bare[i] ? (me.w[i] + other.w[i] - needs) / 2 : me.w[i] + other.w[i] - needs);
    for (let i = 0; i < n; i++) {
      if (!me.bare[i]) continue;
      let to = i;
      // (a gap of two samples is a drive or a lane's mouth: the pavement goes on behind it)
      for (let k = i + 1; k < n && k - to <= 3; k++) if (me.bare[k]) to = k;
      const from = i;
      i = to;
      if (to - from + 1 < LEAST) continue;
      const rooms = Array.from({ length: to - from + 1 }, (_, k) => (me.w[from + k] ? room(from + k) : NaN)), sorted = rooms.filter((v) => v === v).sort((a, b) => a - b), usual = sorted[sorted.length >> 1];
      if (!(usual >= NARROWEST)) continue;
      // one kerb all along, as straight as the lanes let it be: a drive's mouth or a step in the old edge does not bend it
      const edge = rooms.map((_, k) => me.w[from + k] || NaN), known = (v: number[]) => v.filter((q) => q === q);
      const raw = rooms.map((v, k) => (v === v ? edge[k] - Math.max(0, Math.min(v, usual + 0.6)) : NaN));
      const calm = raw.map((_, k) => known(raw.slice(Math.max(0, k - 4), k + 5)).sort((p, q) => p - q)).map((v) => (v.length ? v[v.length >> 1] : NaN));
      const kerb = calm.map((_, k) => {
        const v = known(calm.slice(Math.max(0, k - 3), k + 4)), least = other.bare[from + k] ? needs / 2 : needs - other.w[from + k];
        return v.length ? Math.max(v.reduce((p, q) => p + q, 0) / v.length, least) : NaN;
      });
      out.push({ side, from, to, kerb, edge });
    }
  }
  return out;
}

/** the streets this is asked of */
export const asked = (e: Edge) => e.level === 0 && RANK[e.cls] >= RANK.secondary && e.cls !== 'motorway' && e.fwd + e.back > 0;

/**
 * Lays them: `lay(x, z)` is asked for every place (half a cell apart) between a new kerb and the old one.
 */
export function place(e: Edge, cut: Walk, lay: (x: number, z: number) => void) {
  const at = samples(e.line, 4);
  for (let k = cut.from; k < cut.to; k++) {
    const a = at[k], b = at[k + 1], i = k - cut.from, ka = cut.kerb[i], kb = cut.kerb[i + 1], ea = cut.edge[i], eb = cut.edge[i + 1];
    if (![ka, kb, ea, eb].every(Number.isFinite)) continue;
    const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 0.25));
    for (let q = 0; q < n; q++) {
      const t = q / n, dx = a.dx + (b.dx - a.dx) * t, dz = a.dz + (b.dz - a.dz) * t, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, from = ka + (kb - ka) * t, to = Math.max(ea, eb) + 0.75;
      for (let u = from; u <= to; u += 0.25) lay(x - dz * u * cut.side, z + dx * u * cut.side);
    }
  }
}
/** how far a place is from a street's line (m) */
export function away(line: number[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const dx = line[i + 2] - line[i], dz = line[i + 3] - line[i + 1], t = Math.min(1, Math.max(0, ((x - line[i]) * dx + (z - line[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, (line[i] + dx * t - x) ** 2 + (line[i + 1] + dz * t - z) ** 2);
  }
  return Math.sqrt(best);
}
