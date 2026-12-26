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

/** heights on a pole a lead comes from, and goes to (m) */
const LINES = [8.95, 8.65, 8.28, 7.3, 6.44, 5.93, 5.93, 5.54, 5.36], ENDS = [10.4, 9.4, 8.4, 7.1, 6.2, 5.7, 5.2, 4.8];

/** `poles`: x, the ground there, z (m, from the tile's corner); `trees`: x, z; `y`: the ground */
export function lines(r: Relief, wires: Wires, runs: readonly Run[], poles: readonly (readonly number[])[], trees: readonly { x: number; z: number }[], buildings: Parameters<typeof inTheWay>[0], y: (x: number, z: number) => number) {
  const hang = (a: V3, b: V3, w: number, deep: number) => {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), N = Math.max(4, Math.min(8, Math.round(L / 5))), sag = L * L * 0.00045 * deep;
    wires.line(Array.from({ length: N + 1 }, (_, j): V3 => { const t = j / N; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; }), w);
    return sag;
  };
  /** the line's bow at `t` as it is drawn: straight between its places */
  const drawn = (t: number, L: number) => { const N = Math.max(4, Math.min(8, Math.round(L / 5))), k = Math.min(N - 1, Math.floor(t * N)), q = (v: number) => 4 * v * (1 - v); return q(k / N) + (q((k + 1) / N) - q(k / N)) * (t * N - k); };
  const wired: number[][] = [];
  for (const { t, p, pts } of runs) if (t === RUN.wires) for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i] / 100, az = pts[i + 1] / 100, bx = pts[i + 2] / 100, bz = pts[i + 3] / 100, L = Math.hypot(bx - ax, bz - az);
    if (L < 3 || L > 60) continue;
    wired.push([ax, az, bx, bz]);
    const d = new Dice(Math.round(ax * 13 + az * 29)), n = p === 1 ? 2 : p === 2 ? 5 + d.int(4) : 4 + d.int(3), sx = (bz - az) / L, sz = -(bx - ax) / L, ya = y(ax, az), yb = y(bx, bz), at = (k: number, h: number, side: number): V3 => (k ? [bx + sx * side, yb + h, bz + sz * side] : [ax + sx * side, ya + h, az + sz * side]);
    for (let k = 0; k < Math.min(n, MORE.length); k++) {
      const [h, side, w, deep] = MORE[k], dy = d.range(-0.07, 0.07), other = dy + d.range(-0.05, 0.05), sag = hang(at(0, h + dy, side), at(1, h + other, side), w, deep * d.range(0.8, 1.25));
      // (a sleeve where two lengths meet, always near a pole: that is where one can reach it)
      if (h < 6.2 && h > 5.4 && L > 9 && d.chance(0.5)) {
        const m = d.range(0.7, 1.7), t = (d.chance(0.5) ? m : L - m) / L, q = w > 0.014 ? 1 : 0.75;
        r.put(PART.closure, ax + (bx - ax) * t + sx * side, ya + (yb - ya) * t + h + dy + (other - dy) * t - drawn(t, L) * sag - w, az + (bz - az) * t + sz * side, Math.atan2(-(bz - az), bx - ax), { sx: q, sy: q, sz: q, dirt: 0.3 });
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
    // ---- leads from one line to another, over and under each other, none of them tight: what makes such a pole look like a nest from below
    const ways = wired.flatMap(([x0, z0, x1, z1]) => { const L = Math.hypot(x1 - x0, z1 - z0), at = (x: number, z: number) => Math.hypot(x - a[0], z - a[2]) < 0.5; return at(x0, z0) ? [[(x1 - x0) / L, (z1 - z0) / L]] : at(x1, z1) ? [[(x0 - x1) / L, (z0 - z1) / L]] : []; });
    if (ways.length) for (let e = new Dice(Math.round(a[0] * 23 + a[2] * 47)), n = 3 + e.int(6); n > 0; n--) {
      const [dx, dz] = e.pick(ways), h = e.pick(LINES), to = e.pick(ENDS), m = e.range(0.25, 1.15), side = e.range(-0.22, 0.22), t0 = e.range(0, 2 * Math.PI), low = Math.min(h, to), bow = e.range(0.15, 0.6), out = e.range(0.1, 0.5);
      const p: V3 = [a[0] + dx * m - dz * side, a[1] + h, a[2] + dz * m + dx * side], q: V3 = [a[0] + Math.sin(t0) * 0.15, a[1] + to, a[2] + Math.cos(t0) * 0.15], c: V3 = [(p[0] + q[0]) / 2 + dx * out - dz * side, a[1] + (h + to) / 2 - bow - (h + to - 2 * low) * 0.2, (p[2] + q[2]) / 2 + dz * out + dx * side];
      wires.line(Array.from({ length: 7 }, (_, j): V3 => { const t = j / 6, u = 1 - t; return [0, 1, 2].map((k) => p[k] * u * u + 2 * c[k] * u * t + q[k] * t * t) as V3; }), e.pick([0.004, 0.005, 0.006, 0.008, 0.011]));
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

/** numbers of a cable's place on a lane's wall: x, y, z, the way the wall faces (nx, nz); 0, 0 for a sign that stands out there, which no cable goes near */
export const TIE = 5;
const BOXES = ['#d6d2c4', '#a9aba8', '#8c8f8e', '#c9c4b2'];
/** cables over a lane, from house to house and along the fronts, one hanging into the next: where people built close there was never a pole for each */
export function tangle(r: Relief, wires: Wires, ties: readonly number[], buildings: Parameters<typeof inTheWay>[0]) {
  if (!ties.length) return;
  const meets = inTheWay(buildings), at: number[][] = [], signs: number[][] = [];
  for (let i = 0; i + TIE <= ties.length; i += TIE) (ties[i + 3] || ties[i + 4] ? at : signs).push(ties.slice(i, i + TIE));
  const held = new Set<number>(), past = (a: readonly number[], b: readonly number[]) => signs.some(([x, , z]) => { const dx = b[0] - a[0], dz = b[2] - a[2], s = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz))); return Math.hypot(a[0] + dx * s - x, a[2] + dz * s - z) < 0.5; });
  for (const [i, a] of at.entries()) {
    const d = new Dice(Math.round(a[0] * 37 + a[2] * 53)), much = d.chance(0.7) ? 1 + d.int(3) : 0;
    if (!much) continue;
    const others: [number, number, boolean][] = [];
    for (let k = i + 1; k < at.length; k++) {
      const b = at[k], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz);
      if (L < 1.2 || L > 11) continue;
      const over = a[3] * b[3] + a[4] * b[4] < -0.3 && (dx * a[3] + dz * a[4]) / L > 0.12 && -(dx * b[3] + dz * b[4]) / L > 0.12, along = !over && L < 6 && a[3] * b[3] + a[4] * b[4] > 0.98 && Math.abs(dx * a[3] + dz * a[4]) < 0.06;
      if (over || along) others.push([k, L, over]);
    }
    for (let n = 0, tries = 0; n < much && tries < 5 && others.length; tries++) {
      const [[k, L, over]] = others.splice(d.int(others.length), 1), b = at[k], o = over ? 0.05 : 0.07;
      const from: V3 = [a[0] + a[3] * o, a[1], a[2] + a[4] * o], to: V3 = [b[0] + b[3] * o, b[1], b[2] + b[4] * o];
      if (past(from, to) || (over && meets(from[0] + a[3] * 0.1, from[2] + a[4] * 0.1, to[0] + b[3] * 0.1, to[2] + b[4] * 0.1, Math.min(a[1], b[1]) - 0.4))) continue;
      const N = 8, slack = L * d.range(0.025, 0.075) * (over ? 1 : 1.3), w = d.pick([0.004, 0.005, 0.006, 0.009, 0.013]);
      wires.line(Array.from({ length: N + 1 }, (_, j): V3 => { const t = j / N; return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - slack * 4 * t * (1 - t), from[2] + (to[2] - from[2]) * t]; }), w);
      n++;
      for (const [q, m] of [[i, a], [k, b]] as const) if (!held.has(q)) held.add(q), d.chance(0.8) ? r.put(PART.pull, m[0], m[1] - 0.04, m[2], Math.atan2(m[3], m[4]), { dirt: 0.5, tint: d.pick(BOXES), sx: d.range(0.75, 1.15), sy: d.range(0.75, 1.3), sz: 1 }) : r.put(PART.hook, m[0], m[1], m[2], Math.atan2(m[3], m[4]), { dirt: 0.5 });
    }
  }
}
