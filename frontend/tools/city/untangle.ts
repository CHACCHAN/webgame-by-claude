// A tile's borders as they are stored are whole centimetres: two that ran a hair apart may cross after the rounding, or one
// may pass through a corner of the other. The triangulation cannot keep such borders, and through every one it loses the
// kinds on its two sides run into each other (half a deck became air). Here they are made to meet in points of their own:
// every corner and every crossing is a point of the centimetre grid, and a border that passes through the square centimetre
// round one goes through its middle (snap rounding: after that no two cross or touch anywhere but in shared points).
// Where two borders then lie on one another nothing is left between them: one border with the outer kinds takes their place.
import type { Border } from '../../src/game/city/format';

/** the segments near one place: cells of 4 m */
const CELL = 400;

interface Seg { b: number; ax: number; az: number; bx: number; bz: number }
type Side = [kind: number, a: number, b: number];

export function untangle(borders: Border[]): { borders: Border[]; cut: number; merged: number } {
  const segs: Seg[] = [], first: number[] = [];
  borders.forEach((e, b) => {
    first.push(segs.length);
    const n = e.pts.length / 2;
    for (let k = 0; k < n - (e.closed ? 0 : 1); k++) segs.push({ b, ax: e.pts[2 * k], az: e.pts[2 * k + 1], bx: e.pts[(2 * k + 2) % (2 * n)], bz: e.pts[(2 * k + 3) % (2 * n)] });
  });
  // ---- the points: all corners, all crossings
  const near = new Map<number, number[]>(), key = (x: number, z: number) => z * 20000 + x, cell = (x: number, z: number) => Math.floor(z / CELL) * 64 + Math.floor(x / CELL);
  const through = (s: Seg, put: (c: number) => void) => {
    const i0 = Math.floor((Math.min(s.ax, s.bx) - 1) / CELL), i1 = Math.floor((Math.max(s.ax, s.bx) + 1) / CELL), j0 = Math.floor((Math.min(s.az, s.bz) - 1) / CELL), j1 = Math.floor((Math.max(s.az, s.bz) + 1) / CELL), dx = s.bx - s.ax, dz = s.bz - s.az, l = Math.hypot(dx, dz) || 1;
    // (of a long slanting one only the cells it really passes)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.abs(((i + 0.5) * CELL - s.ax) * dz - ((j + 0.5) * CELL - s.az) * dx) / l < CELL * 0.71 + 2) put(j * 64 + i);
  };
  segs.forEach((s, n) => through(s, (c) => (near.get(c) ?? near.set(c, []).get(c)!).push(n)));
  const hot = new Map<number, [number, number]>();
  for (const s of segs) hot.set(key(s.ax, s.az), [s.ax, s.az]), hot.set(key(s.bx, s.bz), [s.bx, s.bz]);
  const turn = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
  for (const list of near.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const s = segs[list[i]], t = segs[list[j]];
    const a = turn(s.ax, s.az, s.bx, s.bz, t.ax, t.az), b = turn(s.ax, s.az, s.bx, s.bz, t.bx, t.bz);
    if (a === 0 || b === 0 || a > 0 === b > 0) continue;
    const c = turn(t.ax, t.az, t.bx, t.bz, s.ax, s.az), d = turn(t.ax, t.az, t.bx, t.bz, s.bx, s.bz);
    if (c === 0 || d === 0 || c > 0 === d > 0) continue;
    const u = a / (a - b), x = Math.round(t.ax + (t.bx - t.ax) * u), z = Math.round(t.az + (t.bz - t.az) * u);
    hot.set(key(x, z), [x, z]);
  }
  const spots = new Map<number, [number, number][]>();
  for (const p of hot.values()) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const c = cell(p[0] + a, p[1] + b), l = spots.get(c) ?? spots.set(c, []).get(c)!;
    if (!l.includes(p)) l.push(p);
  }
  // ---- every border through the points on its way
  let cut = 0;
  const lines = borders.map((e, b) => {
    const pts: number[] = [], y: number[] = [], n = segs.length > first[b] ? (b + 1 < first.length ? first[b + 1] : segs.length) : first[b];
    const put = (x: number, z: number, l: number, r: number) => {
      if (pts.length && pts[pts.length - 2] === x && pts[pts.length - 1] === z) return;
      pts.push(x, z);
      if (e.y) y.push(l, r);
    };
    for (let q = first[b]; q < n; q++) {
      const s = segs[q], k = q - first[b], m = (k + 1) % (e.pts.length / 2), dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1, on: [number, number, number][] = [], seen = new Set<number>();
      through(s, (c) => {
        for (const [x, z] of spots.get(c) ?? []) {
          if ((x === s.ax && z === s.az) || (x === s.bx && z === s.bz) || seen.has(key(x, z))) continue;
          // does it pass through the square centimetre round the point?
          let t0 = 0, t1 = 1;
          for (const [o, d, p] of [[s.ax, dx, x], [s.az, dz, z]]) {
            if (!d) {
              if (Math.abs(o - p) >= 0.5) t0 = 2;
              continue;
            }
            const u = (p - 0.5 - o) / d, v = (p + 0.5 - o) / d;
            (t0 = Math.max(t0, Math.min(u, v))), (t1 = Math.min(t1, Math.max(u, v)));
          }
          if (t0 < t1) seen.add(key(x, z)), on.push([((x - s.ax) * dx + (z - s.az) * dz) / l2, x, z]);
        }
      });
      const L = (t: number, o: 0 | 1) => (e.y ? Math.round(e.y[2 * k + o] + (e.y[2 * m + o] - e.y[2 * k + o]) * Math.min(1, Math.max(0, t))) : 0);
      put(s.ax, s.az, L(0, 0), L(0, 1));
      for (const [t, x, z] of on.sort((p, r) => p[0] - r[0])) put(x, z, L(t, 0), L(t, 1)), cut++;
      put(s.bx, s.bz, L(1, 0), L(1, 1));
    }
    if (e.closed && pts.length > 2 && pts[0] === pts[pts.length - 2] && pts[1] === pts[pts.length - 1]) pts.length -= 2, e.y && (y.length -= 2);
    return { left: e.left, right: e.right, closed: e.closed, pts, y: e.y ? y : undefined } as Border;
  });
  // ---- where they lie on one another
  const laid = new Map<string, { b: number; k: number; back: boolean }[]>(), count = (e: Border) => e.pts.length / 2 - (e.closed ? 0 : 1);
  lines.forEach((e, b) => {
    for (let k = 0, n = e.pts.length / 2; k < count(e); k++) {
      const m = (k + 1) % n, p = key(e.pts[2 * k], e.pts[2 * k + 1]), q = key(e.pts[2 * m], e.pts[2 * m + 1]);
      if (p === q) continue;
      const id = p < q ? `${p}/${q}` : `${q}/${p}`;
      (laid.get(id) ?? laid.set(id, []).get(id)!).push({ b, k, back: p > q });
    }
  });
  const gone = lines.map(() => new Set<number>()), extra: Border[] = [];
  let merged = 0;
  for (const list of laid.values()) {
    if (list.length < 2) continue;
    merged++;
    // (both sides of each, as seen on the way from the lesser point to the greater)
    let all = list.map(({ b, k, back }): { l: Side; r: Side } => {
      const e = lines[b], m = (k + 1) % (e.pts.length / 2), [p, q] = back ? [m, k] : [k, m], side = (o: 0 | 1): Side => [o ? e.right : e.left, e.y ? e.y[2 * p + o] : NaN, e.y ? e.y[2 * q + o] : NaN];
      gone[b].add(k);
      return back ? { l: side(1), r: side(0) } : { l: side(0), r: side(1) };
    });
    const { b, k, back } = list[0], e = lines[b], m = (k + 1) % (e.pts.length / 2), [p, q] = back ? [m, k] : [k, m];
    for (let found = true; found && all.length > 1; ) {
      found = false;
      for (let i = 0; i < all.length && !found; i++) for (let j = 0; j < all.length && !found; j++) {
        if (i === j) continue;
        const [s, t] = [all[i], all[j]], same = s.l[0] === t.l[0] && s.r[0] === t.r[0];
        if (!same && s.r[0] !== t.l[0]) continue;
        const known = (u: Side, v: Side): Side => (Number.isNaN(u[1]) ? v : u);
        all = [...all.filter((_, n) => n !== i && n !== j), same ? { l: known(s.l, t.l), r: known(s.r, t.r) } : { l: s.l, r: t.r }];
        found = true;
      }
    }
    const { l, r } = all[0];
    if (l[0] === r[0]) continue;
    const told = !Number.isNaN(l[1]) || !Number.isNaN(r[1]), v = (u: Side, w: Side, o: 1 | 2) => (Number.isNaN(u[o]) ? w[o] : u[o]);
    extra.push({ left: l[0], right: r[0], closed: false, pts: [e.pts[2 * p], e.pts[2 * p + 1], e.pts[2 * q], e.pts[2 * q + 1]], ...(told ? { y: [v(l, r, 1), v(r, l, 1), v(l, r, 2), v(r, l, 2)] } : {}) });
  }
  const out: Border[] = [];
  lines.forEach((e, b) => {
    const n = e.pts.length / 2, all = count(e);
    if (!gone[b].size) {
      if (n > 1) out.push(e);
      return;
    }
    const start = e.closed ? (Math.min(...gone[b]) + 1) % n : 0;
    let now: Border | null = null;
    const put = (k: number) => (now!.pts.push(e.pts[2 * k], e.pts[2 * k + 1]), e.y && now!.y!.push(e.y[2 * k], e.y[2 * k + 1]));
    for (let q = 0; q < all; q++) {
      const k = (start + q) % n;
      if (gone[b].has(k)) {
        now = null;
        continue;
      }
      if (!now) out.push((now = { left: e.left, right: e.right, closed: false, pts: [], ...(e.y ? { y: [] } : {}) })), put(k);
      put((k + 1) % n);
    }
  });
  return { borders: cut || merged ? [...out, ...extra] : borders, cut, merged };
}
