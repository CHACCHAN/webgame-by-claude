// The survey's streets were drawn on a raster of half metres: a street that runs aslant to it has edges like stairs, a step
// of half a metre every metre or two, and kerb and gutter followed them. Here such stairs become the straight line they
// stand for; what is a corner, an arc or a single set-back stays as it is. (DOM-free: the city's workers.)
import { KIND, TILE, type Border } from './format';

const SIDE = TILE * 100;

/** cm: how long a stair's step is at most, how far one of its points lies from the way between its neighbours at most, how far the finished line may leave the middles of the steps */
const STEP = 620, HIGH = 42, FINE = 14;
/** the least a stair turns at each end of a step (sine) */
const TURN = 0.05;

/** the points of a way with its stairs taken out; the same array where there are none */
export function unstepped(pts: number[]): number[] {
  const n = pts.length / 2;
  if (n < 5) return pts;
  // which way it turns at each point: 0 where hardly
  const turn = new Int8Array(n), len = new Float64Array(n);
  for (let i = 1; i < n; i++) len[i] = Math.sqrt((pts[2 * i] - pts[2 * i - 2]) ** 2 + (pts[2 * i + 1] - pts[2 * i - 1]) ** 2);
  for (let i = 1; i + 1 < n; i++) {
    const ux = pts[2 * i] - pts[2 * i - 2], uz = pts[2 * i + 1] - pts[2 * i - 1], vx = pts[2 * i + 2] - pts[2 * i], vz = pts[2 * i + 3] - pts[2 * i + 1], c = ux * vz - uz * vx, s = c / (len[i] * len[i + 1] || 1);
    // (a corner sharper than a right angle is no stair's)
    if (ux * vx + uz * vz > 0 && Math.abs(c) < HIGH * Math.sqrt((ux + vx) ** 2 + (uz + vz) ** 2)) turn[i] = s > TURN ? 1 : s < -TURN ? -1 : 0;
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

const kept = new WeakMap<readonly Border[], Border[]>();
/** a tile's borders with their stairs taken out, but where that would bring one over another (worked out once for a list) */
export function straightened(borders: readonly Border[]): Border[] {
  let out = kept.get(borders);
  if (!out) kept.set(borders, (out = drawnStraight(borders)));
  return out;
}
function drawnStraight(borders: readonly Border[]): Border[] {
  const ways = borders.map((b) => b.pts), closed = borders.map((b) => b.closed), done = new Uint8Array(borders.length);
  /** takes the new ways of some borders, if none of them then meets another */
  const take = (some: Map<number, number[]>) => {
    const old = [...some.keys()].map((i) => [i, ways[i]] as const);
    for (const [i, p] of some) ways[i] = p;
    if (![...some].some(([i, p]) => meets(p, i, ways, closed))) return true;
    for (const [i, p] of old) ways[i] = p;
    return false;
  };
  // a street's edge goes on where the kind of ground beside it changes: such borders are drawn straight as one, and what
  // ends at them follows
  const at = new Map<number, number[]>(), key = (p: readonly number[], end: number) => (end ? p[p.length - 2] * 20000 + p[p.length - 1] : p[0] * 20000 + p[1]);
  for (const [i, b] of borders.entries()) if (!b.closed) for (const end of [0, 1]) {
    const k = key(b.pts, end), l = at.get(k);
    if (l) l.push(2 * i + end);
    else at.set(k, [2 * i + end]);
  }
  for (const kind of [KIND.road, KIND.pavement]) {
    const edge = (i: number) => !done[i] && !borders[i].y && !borders[i].closed && (borders[i].left === kind) !== (borders[i].right === kind);
    /** the border that goes on where one ends: its number × 2 + which of its ends lies there; −1: none, or more than one */
    const on = (i: number, end: number) => {
      const b = borders[i], x = b.pts[end ? b.pts.length - 2 : 0], z = b.pts[end ? b.pts.length - 1 : 1], l = at.get(key(b.pts, end))!, more = l.filter((q) => q >> 1 !== i && edge(q >> 1));
      if (more.length !== 1 || x <= 0 || z <= 0 || x >= SIDE || z >= SIDE || l.some((q) => borders[q >> 1].y)) return -1;
      return more[0];
    };
    for (let i = 0; i < borders.length; i++) {
      if (!edge(i)) continue;
      // (back to where it begins, then all of it)
      let q = 2 * i, first = q;
      for (let n = 0; n < 60; n++) {
        const p = on(q >> 1, q & 1);
        if (p < 0 || p >> 1 === i) break;
        first = q = p ^ 1;
      }
      const chain = [first], line = [...(first & 1 ? turned(ways[first >> 1]) : ways[first >> 1])], nodes: number[] = [];
      for (let n = 0; n < 60; n++) {
        const last = chain[chain.length - 1], p = on(last >> 1, (last & 1) ^ 1);
        if (p < 0 || chain.some((c) => c >> 1 === p >> 1)) break;
        nodes.push(line.length / 2 - 1), chain.push(p);
        line.push(...(p & 1 ? turned(ways[p >> 1]) : ways[p >> 1]).slice(2));
      }
      for (const c of chain) done[c >> 1] = 1;
      const straight = unstepped(line), some = straight === line ? null : split(straight, nodes.map((n) => [line[2 * n], line[2 * n + 1]]));
      if (some && some.length === chain.length) {
        const all = new Map<number, number[]>(chain.map((c, k) => [c >> 1, c & 1 ? turned(some[k]) : some[k]]));
        // (what else ends where two of them meet)
        for (const [k, n] of nodes.entries()) for (const q of at.get(line[2 * n] * 20000 + line[2 * n + 1])!) {
          if (all.has(q >> 1) && chain.some((c) => c >> 1 === q >> 1)) continue;
          const p = [...(all.get(q >> 1) ?? ways[q >> 1])], e = q & 1 ? p.length - 2 : 0;
          (p[e] = some[k + 1][0]), (p[e + 1] = some[k + 1][1]), all.set(q >> 1, p);
        }
        if (take(all)) continue;
      }
      for (const c of chain) {
        const p = unstepped(ways[c >> 1]);
        if (p !== ways[c >> 1]) take(new Map([[c >> 1, p]]));
      }
    }
  }
  for (const [i, b] of borders.entries()) {
    if (done[i] || b.y || b.closed) continue;
    const p = unstepped(ways[i]);
    if (p !== ways[i]) take(new Map([[i, p]]));
  }
  return borders.some((b, i) => ways[i] !== b.pts) ? borders.map((b, i) => (ways[i] === b.pts ? b : { ...b, pts: ways[i] })) : (borders as Border[]);
}

const turned = (p: readonly number[]) => {
  const out: number[] = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]);
  return out;
};
/** a way cut where it passes nearest to some places, in their order */
function split(p: readonly number[], places: readonly number[][]): number[][] {
  const out: number[][] = [];
  let piece = [p[0], p[1]], i = 0, from = 0;
  for (const [x, z] of places) {
    let best = Infinity, on = i, t = from;
    for (let k = i; 2 * k + 3 < p.length; k++) {
      const ex = p[2 * k + 2] - p[2 * k], ez = p[2 * k + 3] - p[2 * k + 1], u = Math.max(k === i ? from : 0, Math.min(1, ((x - p[2 * k]) * ex + (z - p[2 * k + 1]) * ez) / (ex * ex + ez * ez || 1))), d = (p[2 * k] + ex * u - x) ** 2 + (p[2 * k + 1] + ez * u - z) ** 2;
      if (d < best - 1e-6) (best = d), (on = k), (t = u);
    }
    for (; i < on; i++) piece.push(p[2 * i + 2], p[2 * i + 3]);
    from = t;
    const cx = Math.round(p[2 * on] + (p[2 * on + 2] - p[2 * on]) * t), cz = Math.round(p[2 * on + 1] + (p[2 * on + 3] - p[2 * on + 1]) * t);
    if (piece[piece.length - 2] !== cx || piece[piece.length - 1] !== cz) piece.push(cx, cz);
    out.push(piece), (piece = [cx, cz]);
  }
  for (; 2 * i + 3 < p.length; i++) if (piece[piece.length - 2] !== p[2 * i + 2] || piece[piece.length - 1] !== p[2 * i + 3]) piece.push(p[2 * i + 2], p[2 * i + 3]);
  out.push(piece);
  // (two places that fall together would leave a border without a length)
  return out.every((q) => q.length >= 4) ? out : [];
}
