// The survey's streets were drawn on a raster of half metres: a street that runs aslant to it has edges like stairs, a step
// of half a metre every metre or two, and kerb and gutter followed them. Here such stairs become the straight line they
// stand for; what is a corner, an arc or a single set-back stays as it is. (DOM-free: the city's workers.)
import { type Border } from './format';

/** cm: how long a stair's step is at most, how far the finished line may leave the middles of the steps */
const STEP = 230, FINE = 14;
/** the least a stair turns at each end of a step (sine) */
const TURN = 0.13;

/** the points of a way with its stairs taken out; the same array where there are none */
export function unstepped(pts: number[]): number[] {
  const n = pts.length / 2;
  if (n < 5) return pts;
  // which way it turns at each point: 0 where hardly
  const turn = new Int8Array(n), len = new Float64Array(n);
  for (let i = 1; i < n; i++) len[i] = Math.sqrt((pts[2 * i] - pts[2 * i - 2]) ** 2 + (pts[2 * i + 1] - pts[2 * i - 1]) ** 2);
  for (let i = 1; i + 1 < n; i++) {
    const ux = pts[2 * i] - pts[2 * i - 2], uz = pts[2 * i + 1] - pts[2 * i - 1], vx = pts[2 * i + 2] - pts[2 * i], vz = pts[2 * i + 3] - pts[2 * i + 1], s = (ux * vz - uz * vx) / (len[i] * len[i + 1] || 1);
    // (a corner sharper than a right angle is no stair's)
    turn[i] = ux * vx + uz * vz < 0 ? 0 : s > TURN ? 1 : s < -TURN ? -1 : 0;
  }
  const out: number[] = [];
  let any = false;
  for (let i = 0; i < n;) {
    let e = i;
    while (i > 0 && turn[i] && e + 1 < n - 1 && turn[e + 1] === -turn[e] && len[e + 1] < STEP) e++;
    if (e - i < 2) {
      out.push(pts[2 * i], pts[2 * i + 1]);
      i++;
      continue;
    }
    // points i … e go to and fro: the middles of every other step lie on the line that was meant
    any = true;
    const line: number[] = [];
    for (let k = i; k + 1 <= e; k += 2) line.push((pts[2 * k] + pts[2 * k + 2]) / 2, (pts[2 * k + 1] + pts[2 * k + 3]) / 2);
    if ((e - i) % 2 === 0) line.push((pts[2 * e - 2] + pts[2 * e]) / 2, (pts[2 * e - 1] + pts[2 * e + 1]) / 2);
    thin(line, 0, line.length / 2 - 1, out);
    i = e + 1;
  }
  return any ? out.map(Math.round) : pts;
}

/** adds points a … b of a line to `out`, without those that lie on the way between their neighbours */
function thin(p: number[], a: number, b: number, out: number[]) {
  const keep = new Set([a, b]), cut = (i: number, j: number) => {
    const ex = p[2 * j] - p[2 * i], ez = p[2 * j + 1] - p[2 * i + 1], L = Math.sqrt(ex * ex + ez * ez) || 1;
    let far = FINE, at = -1;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs(ex * (p[2 * k + 1] - p[2 * i + 1]) - ez * (p[2 * k] - p[2 * i])) / L;
      if (d > far) (far = d), (at = k);
    }
    if (at >= 0) keep.add(at), cut(i, at), cut(at, j);
  };
  cut(a, b);
  for (const k of [...keep].sort((x, y) => x - y)) out.push(p[2 * k], p[2 * k + 1]);
}

const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
/** whether a way meets any of the others but at its own ends */
function meets(pts: number[], self: number, all: readonly number[][], closed: readonly boolean[]) {
  const n = pts.length;
  for (let i = 0; i + 3 < n; i += 2) {
    const ax = pts[i], az = pts[i + 1], bx = pts[i + 2], bz = pts[i + 3], x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    for (let o = 0; o < all.length; o++) {
      const q = all[o], m = q.length;
      for (let k = 0; k < m - (closed[o] ? 0 : 2); k += 2) {
        const cx = q[k], cz = q[k + 1], dx = q[(k + 2) % m], dz = q[(k + 3) % m];
        if ((cx < x0 && dx < x0) || (cx > x1 && dx > x1) || (cz < z0 && dz < z0) || (cz > z1 && dz > z1)) continue;
        if (o === self && Math.abs(k - i) <= 2) continue;
        if ((ax === cx && az === cz) || (ax === dx && az === dz) || (bx === cx && bz === cz) || (bx === dx && bz === dz)) continue;
        if (side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) <= 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) <= 0) return true;
      }
    }
  }
  return false;
}

/** a tile's borders with their stairs taken out, but where that would bring one over another */
export function straightened(borders: readonly Border[]): Border[] {
  const ways = borders.map((b) => b.pts), closed = borders.map((b) => b.closed);
  let any = false;
  for (const [i, b] of borders.entries()) {
    if (b.y || b.closed) continue;
    const p = unstepped(b.pts);
    if (p === b.pts) continue;
    ways[i] = p;
    if (meets(p, i, ways, closed)) ways[i] = b.pts;
    else any = true;
  }
  return any ? borders.map((b, i) => (ways[i] === b.pts ? b : { ...b, pts: ways[i] })) : (borders as Border[]);
}
