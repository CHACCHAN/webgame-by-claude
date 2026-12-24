// What closes and holds a tile's floors (`floors.ts`): the sides and undersides of bridges and viaducts with the parapets
// on them, the walls of cuts, tunnels with their roofs, the abutments where a bridge comes down to the ground (DOM-free:
// the city's workers). Everything hangs on the rims of the meshes: the edges where a floor, or the ground, ends.
import { FLOOR, KIND, TILE } from './format';
import { Floors, isDeck, type Storey } from './floors';
import { RAISE, beside, type Mesh2 } from './ground';
import { STUFF, paint, type Paint, type Solids } from './mesh';

export interface StructureOut {
  solids: Solids;
  /** x0, z0, x1, z1, y0, y1 per wall a vehicle can run into (`NearTile.stops`) */
  stops: number[];
}
/** the ground a tile's floors are over and under */
export interface Land {
  m: Mesh2;
  /** its height at a place of the tile (m), null over an opening */
  at(x: number, z: number): number | null;
}

/** how thick each kind of deck is at its edge (m), and how high the parapet stands over the road */
const DECK: Record<number, { thick: number; wall: number }> = { [FLOOR.street]: { thick: 0.9, wall: 1.05 }, [FLOOR.viaduct]: { thick: 1.3, wall: 1.1 }, [FLOOR.rail]: { thick: 0.8, wall: 0.75 } };
/** the clear height of a tunnel; what is left of the earth over its roof (m) */
const CLEAR = 4.9, COVER = 0.35;
/** two surfaces nearer to each other than this lie level: no wall between them (m); one higher than that by more than a step gets a face */
const LEVEL = 0.35, STEP = 0.03;
/** a parapet's width at its top (m) */
const BROAD = 0.25;
/** a rim ends where the height of its next edge is so much another (m) */
const JUMP = 0.25;

const SIDE = paint('#97948c', STUFF.concrete), UNDER = paint('#85827b', STUFF.concrete), WALL = paint('#a19e95', STUFF.concrete), LINING = paint('#b9b7ae', STUFF.concrete);

/** an edge of a surface: a line of points with the surface on its left, what lies beyond on its right */
export interface Rim {
  closed: boolean;
  x: number[];
  z: number[];
  /** the carriageway's height there (m): without what a pavement or the ballast stands above it */
  y: number[];
  /** the way outwards at each point, as long as the mitre asks */
  nx: number[];
  nz: number[];
}

/** the lines along which `from` ends at `to` (kinds of ground) */
export function rims(m: Mesh2, from: (k: number) => boolean, to: (k: number) => boolean): Rim[] {
  const at = new Map<number, { p: number; q: number; k: number; done: boolean }[]>(), all: { p: number; q: number; k: number; done: boolean }[] = [];
  let turn = 0;
  for (let t = 0; t < m.kind.length; t++) {
    const k = m.kind[t];
    if (!from(k)) continue;
    for (let e = 0; e < 3; e++) {
      const o = beside(m, t, e);
      if (o < 0 || !to(m.kind[o])) continue;
      let p = m.tri[3 * t + e], q = m.tri[3 * t + ((e + 1) % 3)];
      const c = m.tri[3 * t + ((e + 2) % 3)];
      // (all triangles run the same way round; the surface's side is the left: (dz, −dx))
      if (!turn) turn = Math.sign((m.x[c] - m.x[p]) * (m.z[q] - m.z[p]) - (m.z[c] - m.z[p]) * (m.x[q] - m.x[p]));
      if (turn < 0) [p, q] = [q, p];
      const edge = { p, q, k, done: false };
      all.push(edge);
      (at.get(p) ?? at.set(p, []).get(p)!).push(edge);
    }
  }
  const ends = new Set(all.map((e) => e.q)), out: Rim[] = [], base = (p: number, k: number) => (m.y[p] + m.raise(p, k)) / 100 - (k === KIND.ballast ? 0.1 : k === KIND.pavement || k === KIND.island ? RAISE[k] : 0);
  // (those that begin somewhere first, then the rings)
  for (const first of [...all.filter((e) => !ends.has(e.p)), ...all]) {
    if (first.done) continue;
    const x: number[] = [], z: number[] = [], y: number[] = [];
    let e = first, last = first;
    for (;;) {
      e.done = true;
      x.push(m.x[e.p] / 100), z.push(m.z[e.p] / 100), y.push(base(e.p, e.k));
      last = e;
      // (at a tunnel's mouth the road's edge ends at the foot of what the bank's edge is the top of: two rims)
      const here = base(e.q, e.k), next = at.get(e.q)?.find((n) => !n.done && Math.abs(base(n.p, n.k) - here) < JUMP);
      if (!next) break;
      e = next;
    }
    const closed = last.q === first.p && Math.abs(y[0] - base(last.q, last.k)) < JUMP;
    if (!closed) x.push(m.x[last.q] / 100), z.push(m.z[last.q] / 100), y.push(base(last.q, last.k));
    out.push(mitred({ closed, x, z, y, nx: [], nz: [] }));
  }
  return out;
}

function mitred(r: Rim): Rim {
  const n = r.x.length, way = (i: number, j: number): [number, number] | null => {
    const dx = r.x[j] - r.x[i], dz = r.z[j] - r.z[i], l = Math.hypot(dx, dz);
    return l > 1e-6 ? [-dz / l, dx / l] : null;
  };
  for (let i = 0; i < n; i++) {
    const a = i > 0 ? way(i - 1, i) : r.closed ? way(n - 1, 0) : null, b = i < n - 1 ? way(i, i + 1) : r.closed ? way(n - 1, 0) : null, u = a ?? b ?? [1, 0], v = b ?? a ?? [1, 0];
    const x = u[0] + v[0], z = u[1] + v[1], q = Math.hypot(x, z), s = q < 0.3 ? 0 : Math.min(1.5, 2 / q);
    r.nx.push(s ? (x / q) * s : u[0]), r.nz.push(s ? (z / q) * s : u[1]);
  }
  return r;
}

/** the stretches of a rim on which `of` says the same (edge i runs from point i to the next): what it says, first and last edge */
function runs<T>(r: Rim, of: (i: number) => T): { what: T; from: number; to: number }[] {
  const n = r.x.length - (r.closed ? 0 : 1), what = Array.from({ length: n }, (_, i) => of(i)), out: { what: T; from: number; to: number }[] = [];
  let first = 0;
  // (a ring begins where it changes, if it does)
  if (r.closed) while (first < n && what[(first + n - 1) % n] === what[first]) first++;
  if (first === n) return [{ what: what[0], from: 0, to: n - 1 }];
  for (let k = 0; k < n; k++) {
    const i = (first + k) % n, last = out[out.length - 1];
    if (last && last.what === what[i]) last.to = first + k;
    else out.push({ what: what[i], from: first + k, to: first + k });
  }
  return out;
}

/** a cross-section: metres outwards from the rim and height (m), from the lower outer side over the top to the inner one */
type Section = readonly (readonly [number, number])[];

/** Draws a cross-section along a rim's edges `from` … `to`; `caps` closes its ends where they are not the tile's side. */
function sweep(out: Solids, r: Rim, from: number, to: number, section: (i: number) => Section, c: Paint, caps = false) {
  const n = r.x.length, at = (i: number) => {
    const k = i % n;
    return section(k).map(([o, y]): [number, number, number] => [r.x[k] + r.nx[k] * o, y, r.z[k] + r.nz[k] * o]);
  };
  let a = at(from);
  const cap = (s: [number, number, number][], back: boolean) => {
    const [x, , z] = s[0];
    if (!caps || s.length !== 4 || x < 0.02 || z < 0.02 || x > TILE - 0.02 || z > TILE - 0.02) return;
    if (back) out.quad(s[3], s[0], s[1], s[2], c);
    else out.quad(s[0], s[3], s[2], s[1], c);
  };
  const whole = r.closed && to - from + 1 >= n;
  if (!whole) cap(a, true);
  for (let i = from; i <= to; i++) {
    const b = at(i + 1);
    for (let k = 0; k + 1 < a.length; k++) out.quad(a[k], b[k], b[k + 1], a[k + 1], c);
    a = b;
  }
  if (!whole) cap(a, false);
}

const solid = (k: number) => k !== KIND.air && k !== KIND.void, air = (k: number) => k === KIND.air, open = (k: number) => k === KIND.void;

/** the underside of a deck or a tunnel's roof: the floor's own triangles turned over, each point at `y(p)` (m) */
function ceiling(out: Solids, m: Mesh2, y: (p: number) => number, c: Paint) {
  const of = new Map<number, number>(), v = (p: number) => {
    let i = of.get(p);
    if (i === undefined) of.set(p, (i = out.vertex(m.x[p] / 100, y(p), m.z[p] / 100, 0, -1, 0, c)));
    return i;
  };
  for (let t = 0; t < m.kind.length; t++) {
    if (!solid(m.kind[t])) continue;
    const [a, b, d] = [m.tri[3 * t], m.tri[3 * t + 1], m.tri[3 * t + 2]], up = (m.x[b] - m.x[a]) * (m.z[d] - m.z[a]) - (m.z[b] - m.z[a]) * (m.x[d] - m.x[a]) > 0;
    // (seen from below: a, b, d is that way round when it is clockwise on the map, x to the right and z down)
    if (up) out.index.push3(v(a), v(b), v(d));
    else out.index.push3(v(a), v(d), v(b));
  }
}

const mid = (r: Rim, i: number) => {
  const j = (i + 1) % r.x.length, dx = r.x[j] - r.x[i], dz = r.z[j] - r.z[i], l = Math.hypot(dx, dz) || 1;
  return { j, x: (r.x[i] + r.x[j]) / 2, z: (r.z[i] + r.z[j]) / 2, y: (r.y[i] + r.y[j]) / 2, nx: -dz / l, nz: dx / l };
};
/** a wall a vehicle runs into, along an edge of a rim, `o` m outwards of it */
const stop = (o: StructureOut, r: Rim, i: number, off: number, y0: number, y1: number) => {
  const j = (i + 1) % r.x.length;
  if (y1 - y0 > 0.3) o.stops.push(r.x[i] + r.nx[i] * off, r.z[i] + r.nz[i] * off, r.x[j] + r.nx[j] * off, r.z[j] + r.nz[j] * off, y0, y1);
};

/** `far`: seen from afar only, without the inner sides */
export function addStructures(o: StructureOut, land: Land, list: readonly Storey[], far = false) {
  const all = new Floors(list), out = o.solids;
  const parapet = (top: number, h: number): Section => [[0, top], [0, top + h], [-BROAD, top + h], [-BROAD, top - 0.05]];
  for (const s of list) {
    const { t, id } = s.floor, others = (_: number, n: number) => n !== id, roof = (x: number, z: number, y: number) => {
      const g = land.at(x, z);
      return Math.min(y + CLEAR, g !== null && g > y + 2 ? g - COVER : Infinity);
    };
    if (t === FLOOR.tunnel) ceiling(out, s.m, (p) => roof(s.m.x[p] / 100, s.m.z[p] / 100, s.m.y[p] / 100), LINING);
    else if (isDeck(t)) ceiling(out, s.m, (p) => s.m.y[p] / 100 - DECK[t].thick, UNDER);
    // what lies beside each edge: something level with it, or a drop, or a bank
    const beyond = (r: Rim) => (i: number) => {
      const e = mid(r, i), x = e.x + e.nx * 0.55, z = e.z + e.nz * 0.55, near = [land.at(x, z), all.below(x, z, e.y + LEVEL, others), all.above(x, z, e.y - LEVEL, others)].filter((y): y is number => y !== null);
      return near.some((y) => Math.abs(y - e.y) < LEVEL) ? 'level' : 'edge';
    };
    // (where it should go on over the ground and nothing level lies there it is closed)
    if (!far) for (const r of rims(s.m, solid, open)) for (const { what, from, to } of runs(r, beyond(r))) {
      const e = mid(r, from % r.x.length);
      if (what === 'level' || Math.min(e.x, e.z) < 0.6 || Math.max(e.x, e.z) > TILE - 0.6) continue;
      sweep(out, r, from, to, (i) => parapet(r.y[i], 1.05), SIDE, true);
      for (let i = from; i <= to; i++) stop(o, r, i % r.x.length, -BROAD, r.y[i % r.x.length] - 0.4, r.y[i % r.x.length] + 1.45);
    }
    for (const r of rims(s.m, solid, air)) {
      for (const { what, from, to } of runs(r, beyond(r))) {
        if (what === 'level') continue;
        if (t === FLOOR.tunnel) {
          sweep(out, r, from, to, (i) => [[0, roof(r.x[i], r.z[i], r.y[i])], [0, r.y[i] - 0.2]], LINING);
          for (let i = from; i <= to; i++) stop(o, r, i % r.x.length, 0, r.y[i % r.x.length] - 0.4, r.y[i % r.x.length] + 3);
          continue;
        }
        if (t === FLOOR.open) {
          // (the ground's own rim draws the wall where the ground is open there: this one is for where it is not)
          for (let i = from; i <= to; i++) stop(o, r, i % r.x.length, 0, r.y[i % r.x.length] - 0.4, r.y[i % r.x.length] + 1.2);
          continue;
        }
        const { thick, wall } = DECK[t];
        sweep(out, r, from, to, (i) => [[0, r.y[i] - thick], [0, r.y[i]]], SIDE);
        if (far) {
          sweep(out, r, from, to, (i) => [[0, r.y[i]], [0, r.y[i] + wall]], SIDE);
          sweep(out, r, from, to, (i) => [[-BROAD, r.y[i] + wall], [-BROAD, r.y[i]]], SIDE);
          continue;
        }
        sweep(out, r, from, to, (i) => parapet(r.y[i], wall), SIDE, true);
        for (let i = from; i <= to; i++) stop(o, r, i % r.x.length, -BROAD, r.y[i % r.x.length] - 0.4, r.y[i % r.x.length] + wall + 0.4);
      }
    }
  }
  // the ground's own rims: along a cut its walls, over a tunnel's mouth the portal, under a bridge the abutment
  for (const r of rims(land.m, solid, open)) {
    const what = (i: number) => {
      const e = mid(r, i), x = e.x + e.nx * 0.45, z = e.z + e.nz * 0.45, deck = all.above(x, z, e.y + STEP, isDeck), under = all.below(x, z, e.y - STEP);
      const level = all.below(x, z, e.y + LEVEL), near = level !== null && level > e.y - LEVEL;
      if (near && Math.abs(level! - e.y) < STEP + 0.02) return 'none';
      if (near) return level! > e.y ? 'abutment' : 'step';
      if (under !== null) return all.below(e.x - e.nx * 0.8, e.z - e.nz * 0.8, e.y - 2, (t) => !isDeck(t)) !== null ? 'portal' : 'wall';
      return deck !== null ? 'abutment' : 'hole';
    };
    for (const { what: w, from, to } of runs(r, what)) {
      if (w === 'none') continue;
      const n = r.x.length, floor = (i: number, up: boolean) => {
        const x = r.x[i] + r.nx[i] * 0.45, z = r.z[i] + r.nz[i] * 0.45;
        return (up ? all.above(x, z, r.y[i] - 0.02) : all.below(x, z, r.y[i] + 0.02)) ?? r.y[i];
      };
      if (w === 'abutment') {
        const top = (i: number) => {
          const y = floor(i, true);
          return Math.max(r.y[i], y - (y - r.y[i] < LEVEL ? 0 : DECK[FLOOR.street].thick - 0.1));
        };
        sweep(out, r, from, to, (i) => [[0.02, top(i)], [0.02, r.y[i] - 0.3]], WALL);
        // (a step that a wheel climbs is no wall)
        for (let i = from; i <= to; i++) if (top(i % n) - r.y[i % n] > LEVEL) stop(o, r, i % n, 0.02, r.y[i % n] - 0.3, top(i % n));
      } else if (w === 'step') sweep(out, r, from, to, (i) => [[0, floor(i, false) - 0.05], [0, r.y[i]]], WALL);
      else {
        const foot = (i: number) => (w === 'hole' ? r.y[i] - 0.5 : w === 'portal' ? floor(i, false) + CLEAR - 0.1 : floor(i, false) - 0.2);
        sweep(out, r, from, to, (i) => [[0, foot(i)], [0, r.y[i]]], WALL);
        sweep(out, r, from, to, (i) => parapet(r.y[i], 0.9), WALL, true);
        for (let i = from; i <= to; i++) stop(o, r, i % n, 0, w === 'wall' ? foot(i % n) : r.y[i % n] - 0.4, r.y[i % n] + 1.1);
      }
    }
  }
}
