// The rest of what hangs from pole to pole over the small streets (quality ultra; `street.ts` hangs seven lines at every quality): the fourth wire of the high voltage, the second pair of the
// low, a twisted bundle under it, the telephone's and the television's cables, none of them hanging as deep as the next; a black sleeve on one of them beside a pole, a coil of what was too long
// on the pole itself; and a few that cross the street from one row of poles to the other. Lines as ribbons (`Wires`), the rest as records. Never through a house or a tree's crown. In the workers.
import { RUN, type Run } from '../format';
import { Dice, type V3, type Wires } from '../mesh';
import { inTheWay } from './drops';
import { PART, type Relief } from './parts';

/** m over the ground, to the side, half as thick as the cable, how much deeper than the others it hangs */
const MORE: readonly (readonly [number, number, number, number])[] = [
  [6.44, 0.16, 0.009, 1.1], [5.93, -0.17, 0.017, 1.5], [5.54, 0.2, 0.012, 2.1], [8.28, 0.16, 0.017, 1.9], [5.36, -0.13, 0.008, 1.3], [8.95, -0.21, 0.011, 1.2], [11.4, -0.25, 0.011, 1], [8.65, -0.21, 0.014, 1.4],
];

/** `poles`: x, the ground there, z (m, from the tile's corner); `trees`: x, z; `y`: the ground */
export function lines(r: Relief, wires: Wires, runs: readonly Run[], poles: readonly (readonly number[])[], trees: readonly { x: number; z: number }[], buildings: Parameters<typeof inTheWay>[0], y: (x: number, z: number) => number) {
  const hang = (a: V3, b: V3, w: number, deep: number) => {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), N = Math.max(4, Math.min(8, Math.round(L / 5))), sag = L * L * 0.00045 * deep;
    wires.line(Array.from({ length: N + 1 }, (_, j): V3 => { const t = j / N; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; }), w);
    return sag;
  };
  const wired: number[][] = [];
  for (const { t, p, pts } of runs) if (t === RUN.wires) for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i] / 100, az = pts[i + 1] / 100, bx = pts[i + 2] / 100, bz = pts[i + 3] / 100, L = Math.hypot(bx - ax, bz - az);
    if (L < 3 || L > 60) continue;
    wired.push([ax, az, bx, bz]);
    const d = new Dice(Math.round(ax * 13 + az * 29)), n = p === 1 ? 2 : p === 2 ? 5 + d.int(4) : 4 + d.int(3), sx = (bz - az) / L, sz = -(bx - ax) / L, ya = y(ax, az), yb = y(bx, bz), at = (k: number, h: number, side: number): V3 => (k ? [bx + sx * side, yb + h, bz + sz * side] : [ax + sx * side, ya + h, az + sz * side]);
    for (let k = 0; k < Math.min(n, MORE.length); k++) {
      const [h, side, w, deep] = MORE[k], dy = d.range(-0.07, 0.07), sag = hang(at(0, h + dy, side), at(1, h + dy + d.range(-0.05, 0.05), side), w, deep * d.range(0.8, 1.25));
      // (a sleeve where two lengths meet, always near a pole: that is where one can reach it)
      if (h < 6.2 && h > 5.4 && L > 9 && d.chance(0.5)) {
        const m = d.range(0.7, 1.7), t = (d.chance(0.5) ? m : L - m) / L, q = w > 0.014 ? 1 : 0.75;
        r.put(PART.closure, ax + (bx - ax) * t + sx * side, ya + (yb - ya) * t + h + dy - sag * 4 * t * (1 - t) - 0.035, az + (bz - az) * t + sz * side, Math.atan2(-(bz - az), bx - ax), { sx: q, sy: q, sz: q, dirt: 0.3 });
      }
    }
  }
  if (!poles.length) return;
  const meets = inTheWay(buildings), crossed = new Set<number>();
  for (const [i, a] of poles.entries()) {
    const d = new Dice(Math.round(a[0] * 17 + a[2] * 41));
    // ---- what was too long hangs wound up on the pole
    for (let k = d.chance(0.75) ? 1 + d.int(3) : 0, h = d.range(0, 2 * Math.PI), y0 = d.range(4.7, 5.2); k > 0; k--, h += d.range(1.4, 3.4), y0 += d.range(0.35, 1.1)) {
      const o = 0.145, q = d.range(1, 1.5);
      r.put(PART.loops, a[0] + Math.sin(h) * o, a[1] + y0, a[2] + Math.cos(h) * o, h, { dirt: 0.4, sx: q, sy: q * d.range(0.85, 1.15), sz: 1.3 });
    }
    // ---- across the street to the next pole of another row
    if (crossed.has(i) || !d.chance(0.6)) continue;
    let best = -1, least = 19;
    for (const [k, b] of poles.entries()) {
      const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (k === i || L < 5 || L > least || wired.some(([x0, z0, x1, z1]) => { const same = (x: number, z: number, q: readonly number[]) => Math.hypot(x - q[0], z - q[2]) < 0.5; return (same(x0, z0, a) && same(x1, z1, b)) || (same(x0, z0, b) && same(x1, z1, a)); })) continue;
      const near = trees.some(({ x, z }) => { const s = Math.min(1, Math.max(0, ((x - a[0]) * (b[0] - a[0]) + (z - a[2]) * (b[2] - a[2])) / (L * L))); return Math.hypot(a[0] + (b[0] - a[0]) * s - x, a[2] + (b[2] - a[2]) * s - z) < 2.4; });
      if (!near && !meets(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) + 5.4)) (least = L), (best = k);
    }
    if (best < 0) continue;
    crossed.add(best);
    const b = poles[best], from = (q: readonly number[], h: number): V3 => [q[0], q[1] + h, q[2]];
    for (const [h, w] of [[8.9, 0.012], [8.6, 0.012], [6.02, 0.013], [5.75, 0.008]]) if (d.chance(0.8)) hang(from(a, h), from(b, h + d.range(-0.15, 0.15)), w, 2.2);
  }
}
