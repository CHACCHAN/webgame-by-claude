// What closes and holds a tile's floors (`floors.ts`): the sides and undersides of bridges and viaducts with the parapets
// on them, the walls of cuts, tunnels with their roofs, the abutments where a bridge comes down to the ground (DOM-free:
// the city's workers). Everything hangs on the rims of the meshes: the edges where a floor, or the ground, ends.
import { SCREEN_FOOT, along as every, edgeOf, netting, rail, railings } from './bridges';
import { EDGE, FLOOR, KIND, PART, TILE, type Part } from './format';
import { Floors, isDeck, type Storey } from './floors';
import type { Mesh2 } from './ground';
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { nishiFork } from './nishiJctFork';
import { nishiNose } from './nishiJctNose';
import { nishiScreens } from './nishiJctScreens';
import { omeRibs } from './omeSteel';
import { TSUNO_RAIL } from './tsunohazuPassage';
import { rims, runs, sweep, type Rim, type Section } from './rims';
import { bar } from './street';
import { southDeck } from './southPaving';
import { CLEAR, COVER, lined, lining, roofUnder, waysOf } from './tunnels';

export interface StructureOut {
  corner?: readonly [number, number];
  solids: Solids;
  /** what only matters close by: rails, railings, nets */
  low: Solids;
  /** x0, z0, x1, z1, y0, y1 per wall a vehicle can run into (`NearTile.stops`) */
  stops: number[];
  /** what throws light on the ground (`light.ts`) */
  glows?: number[];
}
/** the ground a tile's floors are over and under */
export interface Land {
  m: Mesh2;
  /** its height at a place of the tile (m), null over an opening */
  at(x: number, z: number): number | null;
}

/** how thick each kind of deck is at its edge (m), and how high the parapet stands over the road */
const DECK: Record<number, { thick: number; wall: number }> = { [FLOOR.street]: { thick: 0.9, wall: 1.05 }, [FLOOR.viaduct]: { thick: 1.3, wall: 1.1 }, [FLOOR.rail]: { thick: 0.8, wall: 0.75 } };
/** two surfaces nearer to each other than this lie level: no wall between them (m); one higher than that by more than a step gets a face */
const LEVEL = 0.35, STEP = 0.03;
/** a parapet's width at its top (m) */
const BROAD = 0.25;

const POST = paint('#8f9a94', STUFF.paint), SIDE = paint('#97948c', STUFF.concrete), UNDER = paint('#85827b', STUFF.concrete), WALL = paint('#a19e95', STUFF.concrete), JOINT = paint('#6b6963', STUFF.concrete), DARK = paint('#33312d', STUFF.concrete);

/** a railway over a street lies between girders of steel plate: how far they reach under and over the rails' bed (m), the paints they wear by the girders' look (`GIRDER_PAINT`) */
const PLATE = { under: 1.22, over: 0.62, lip: 0.17 }, PLATES: Record<number, Paint> = { 2: paint('#47806c', STUFF.paint), 3: paint('#827b68', STUFF.paint), 4: paint('#688392', STUFF.paint) }, CABLE = paint('#8b8e8c', STUFF.paint);
const TUBE = paint('#eef4ff', STUFF.tube), CASE = paint('#c9cbc6', STUFF.paint);
/** the light of a lamp under a bridge */
const UNDER_LAMP = 15;

const solid = (k: number) => k !== KIND.air && k !== KIND.void, air = (k: number) => k === KIND.air, open = (k: number) => k === KIND.void;

/** the underside of a deck or a tunnel's roof: the floor's own triangles turned over, each point at `y(p)` (m) */
function ceiling(out: Solids, m: Mesh2, y: (p: number) => number, c: (p: number) => Paint) {
  const of = new Map<number, number>(), v = (p: number) => {
    let i = of.get(p);
    if (i === undefined) of.set(p, (i = out.vertex(m.x[p] / 100, y(p), m.z[p] / 100, 0, -1, 0, c(p))));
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

/** the foot of a ramp, closed with walls (PART.bank), in metres: the line from the wall across it down to the ground, how far it reaches to either side */
interface Bank { x: number[]; z: number[]; l: number; r: number; dx: number; dz: number; closed: boolean }
const banksOf = (parts: readonly Part[], id: number): Bank[] => parts.filter((q) => q.t === PART.bank && q.p[0] === id).map(({ p, pts }) => {
  const x = pts.filter((_, i) => i % 3 === 0).map((v) => v / 100), z = pts.filter((_, i) => i % 3 === 1).map((v) => v / 100), l = Math.hypot(x[1] - x[0], z[1] - z[0]) || 1;
  return { x, z, l: p[1] / 10, r: p[2] / 10, dx: (x[1] - x[0]) / l, dz: (z[1] - z[0]) / l, closed: p[3] === 1 };
});
/** is a place of a deck's edge in a ramp's foot? */
const inBank = (b: Bank, x: number, z: number) => {
  if ((x - b.x[0]) * b.dx + (z - b.z[0]) * b.dz < -0.02) return false;
  for (let i = 0; i + 1 < b.x.length; i++) {
    const dx = b.x[i + 1] - b.x[i], dz = b.z[i + 1] - b.z[i], L = Math.hypot(dx, dz) || 1, a = ((x - b.x[i]) * dx + (z - b.z[i]) * dz) / L, o = ((x - b.x[i]) * -dz + (z - b.z[i]) * dx) / L;
    if (a > (i ? -1 : -0.02) && a < L + (i + 2 === b.x.length ? 4 : 1) && o > -b.l - 1 && o < b.r + 1) return true;
  }
  return false;
};
/** a rim with a point more where one of its edges passes the line of a wall across */
function divided(r: Rim, banks: readonly Bank[]): Rim {
  if (!banks.length) return r;
  const q: Rim = { closed: r.closed, x: [], z: [], y: [], nx: [], nz: [] }, n = r.x.length;
  for (let i = 0; i < n; i++) {
    q.x.push(r.x[i]), q.z.push(r.z[i]), q.y.push(r.y[i]), q.nx.push(r.nx[i]), q.nz.push(r.nz[i]);
    if (!r.closed && i === n - 1) break;
    const j = (i + 1) % n, dx = r.x[j] - r.x[i], dz = r.z[j] - r.z[i], L = Math.hypot(dx, dz) || 1, cuts: number[] = [];
    for (const b of banks) {
      const s = (r.x[i] - b.x[0]) * b.dx + (r.z[i] - b.z[0]) * b.dz, e = (r.x[j] - b.x[0]) * b.dx + (r.z[j] - b.z[0]) * b.dz;
      if (s > 0 === e > 0) continue;
      const t = s / (s - e), o = (r.x[i] + dx * t - b.x[0]) * -b.dz + (r.z[i] + dz * t - b.z[0]) * b.dx;
      if (t > 0.001 && t < 0.999 && o > -b.l - 1 && o < b.r + 1) cuts.push(t);
    }
    for (const t of cuts.sort((a, b) => a - b)) q.x.push(r.x[i] + dx * t), q.z.push(r.z[i] + dz * t), q.y.push(r.y[i] + (r.y[j] - r.y[i]) * t), q.nx.push(-dz / L), q.nz.push(dx / L);
  }
  return q;
}

/** a rim with a point at least every `most` metres: a ramp's road is no straight line between two corners of its wall */
function pieces(r: Rim, most: number): Rim {
  const q: Rim = { closed: r.closed, x: [], z: [], y: [], nx: [], nz: [] }, n = r.x.length;
  for (let i = 0; i < n; i++) {
    q.x.push(r.x[i]), q.z.push(r.z[i]), q.y.push(r.y[i]), q.nx.push(r.nx[i]), q.nz.push(r.nz[i]);
    if (!r.closed && i === n - 1) break;
    const j = (i + 1) % n, dx = r.x[j] - r.x[i], dz = r.z[j] - r.z[i], L = Math.hypot(dx, dz) || 1, k = Math.ceil(L / most);
    for (let t = 1; t < k; t++) q.x.push(r.x[i] + (dx * t) / k), q.z.push(r.z[i] + (dz * t) / k), q.y.push(r.y[i] + ((r.y[j] - r.y[i]) * t) / k), q.nx.push(-dz / L), q.nz.push(dx / L);
  }
  return q;
}

/** what `of` says of the points of a rim's edges `from` … `to`; where it says nothing (at a corner, on the tile's side) as at the point nearest along it that has something */
function told(r: Rim, from: number, to: number, of: (i: number) => number | null): (i: number) => number | null {
  const n = r.x.length, list = Array.from({ length: to - from + 2 }, (_, q) => of((from + q) % n));
  const all = list.map((v, q) => {
    for (let d = 0; v === null && d < list.length; d++) v = list[q - d] ?? list[q + d] ?? null;
    return v;
  });
  return (i) => all[(((i - from) % n) + n) % n];
}

/** Where a floor goes on level into another one, or into the ground, the two meshes need not have the same corners: what stands right behind the hairline between them, or one sees through it (a black dashed line across the road). */
const joint = (out: Solids, r: Rim, from: number, to: number) => sweep(out, r, from, to, (i) => [[0, r.y[i] - 0.25], [0, r.y[i]]], JOINT);

/**
 * The side of a railway bridge over a street: a girder of steel plate with its flanges and stiffeners, the cables along it, a rail for those who walk beside the tracks,
 * and under the deck behind it the lamps that light the street there, by day too.
 */
function plated(o: StructureOut, r: Rim, from: number, to: number, c: Paint, far: boolean, ome: boolean) {
  const { under, over, lip } = PLATE, out = o.solids;
  if (far) return sweep(out, r, from, to, (i) => [[-0.2, r.y[i] - under], [0.02, r.y[i] - under], [0.02, r.y[i] + over], [-BROAD, r.y[i] + over], [-BROAD, r.y[i]]], c);
  sweep(out, r, from, to, (i) => [[-0.2, r.y[i] - under - 0.03], [lip, r.y[i] - under - 0.03], [lip, r.y[i] - under], [0.012, r.y[i] - under], [0.012, r.y[i] + over], [lip, r.y[i] + over], [lip, r.y[i] + over + 0.03], [-BROAD, r.y[i] + over + 0.03], [-BROAD, r.y[i] - 0.05]], c);
  sweep(out, r, from, to, (i) => [[-0.2, r.y[i] - DECK[FLOOR.rail].thick], [-0.2, r.y[i] - under - 0.03]], c);
  const n = r.x.length, y = (i: number) => r.y[i];
  if (ome) omeRibs(o.low, r, from, to, under, over);
  else {
    for (const [x, z, b, dx, dz] of every(r, from, to, y, 1.45)) o.low.box(x - dz * 0.085, z + dx * 0.085, b - under, b + over, 0.024, 0.15, dx, dz, c, 0b001111);
    for (let i = from; i <= to; i++) for (const [h, w] of [[-0.12, 0.05], [0.06, 0.032]]) {
      const at = (k: number): V3 => [r.x[k % n] + r.nx[k % n] * (0.17 + w), r.y[k % n] + h, r.z[k % n] + r.nz[k % n] * (0.17 + w)];
      bar(o.low, at(i), at(i + 1), w, w, 6, CABLE);
    }
    rail(o.low, r, from, to, (i) => r.y[i] + over, 0.62, -BROAD / 2);
  }
  // (dx, dz) runs along the edge with the outside at (−dz, dx): the lamps hang on its other side
  for (const [x, z, b, dx, dz] of every(r, from, to, y, 7.5)) {
    const X = x + dz * 1.5, Z = z - dx * 1.5, Y = b - DECK[FLOOR.rail].thick;
    o.low.box(X, Z, Y - 0.1, Y + 0.02, 1.3, 0.16, dx, dz, CASE, 0b101111), o.low.box(X, Z, Y - 0.145, Y - 0.1, 1.2, 0.1, dx, dz, TUBE, 0b101111);
    const l = UNDER_LAMP;
    for (const e of [1, -1]) o.glows?.push(X, Z, -dz * e, dx * e, 0.6, 4.4, l * 0.93, l * 0.98, l * 1.05, Y - 0.12, 0.04, 3, 3.15, 3.3, 2);
  }
}

/** `parts`: what the city's data says of these floors' edges; `light`: how much daylight gets to a place in a tunnel; `far`: seen from afar only, without the inner sides */
export function addStructures(o: StructureOut, land: Land, list: readonly Storey[], parts: readonly Part[] = [], light: (x: number, z: number) => number = () => 0, far = false) {
  const all = new Floors(list), out = o.solids, roof = roofUnder((x, z) => land.at(x, z)), way = waysOf(parts);
  const parapet = (top: number, h: number): Section => [[0, top], [0, top + h], [-BROAD, top + h], [-BROAD, top - 0.05]];
  for (const s of list) {
    const { t, id } = s.floor, { m } = s, others = (_: number, n: number) => n !== id;
    if (t === FLOOR.rail && id === TSUNO_RAIL) continue;
    if (t === FLOOR.tunnel) {
      const top = (p: number) => roof(m.x[p] / 100, m.z[p] / 100, m.y[p] / 100);
      ceiling(out, m, top, far ? () => DARK : (p) => lining(light(m.x[p] / 100, m.z[p] / 100), top(p) - m.y[p] / 100, true));
    } else if (isDeck(t)) ceiling(out, m, (p) => m.y[p] / 100 - DECK[t].thick, () => UNDER);
    if (t === FLOOR.viaduct && id === 7) nishiNose(o, s, far);
    if (t === FLOOR.viaduct && id === 8) nishiFork(o, s, far);
    // what lies beside each edge: something level with it, or a drop, or a bank
    const beyond = (r: Rim) => (i: number) => {
      const e = mid(r, i), x = e.x + e.nx * 0.55, z = e.z + e.nz * 0.55, near = [land.at(x, z), all.below(x, z, e.y + LEVEL, others), all.above(x, z, e.y - LEVEL, others)].filter((y): y is number => y !== null);
      return near.some((y) => Math.abs(y - e.y) < LEVEL) ? 'level' : 'edge';
    };
    // (where it should go on over the ground and nothing level lies there it is closed)
    if (!far) for (const r of rims(s.m, solid, open)) for (const { what, from, to } of runs(r, beyond(r))) {
      const e = mid(r, from % r.x.length);
      if (what === 'level') joint(out, r, from, to);
      if (what === 'level' || Math.min(e.x, e.z) < 0.6 || Math.max(e.x, e.z) > TILE - 0.6) continue;
      sweep(out, r, from, to, (i) => parapet(r.y[i], 1.05), SIDE, true);
      for (let i = from; i <= to; i++) stop(o, r, i % r.x.length, -BROAD, r.y[i % r.x.length] - 0.4, r.y[i % r.x.length] + 1.45);
    }
    const banks = t === FLOOR.viaduct ? banksOf(parts, id) : [], style = edgeOf(parts, id), plate = PLATES[parts.find((q) => q.t === PART.girder && q.p[0] === 1)?.p[3] ?? 2] ?? PLATES[2];
    /** does a street pass under a railway's edge? */
    const spans = (r: Rim, i: number) => {
      const e = mid(r, i), y = land.at(e.x + e.nx * 0.6, e.z + e.nz * 0.6);
      return t === FLOOR.rail && y !== null && e.y - y > 3;
    };
    for (const b of banks) {
      // the wall across a ramp's foot, towards the open side
      if (!b.closed || b.x[0] < 0 || b.z[0] < 0 || b.x[0] >= TILE || b.z[0] >= TILE) continue;
      const at = (u: number): [number, number] => [b.x[0] - b.dz * u, b.z[0] + b.dx * u], [lx, lz] = at(-b.l), [rx, rz] = at(b.r), y = all.at(b.x[0], b.z[0], (_, n) => n === id).next().value;
      if (y === undefined) continue;
      const foot = Math.min(land.at(lx, lz) ?? y - 4, land.at(rx, rz) ?? y - 4, land.at(b.x[0], b.z[0]) ?? y - 4) - 0.3, v = (x: number, h: number, z: number): V3 => [x, h, z];
      out.quad(v(lx, foot, lz), v(rx, foot, rz), v(rx, y - 0.9, rz), v(lx, y - 0.9, lz), WALL), o.stops.push(lx, lz, rx, rz, foot, y - 0.9);
    }
    for (const rim of rims(s.m, solid, air)) {
      const r = divided(rim, banks), lies = beyond(r), held = (i: number) => {
        const e = mid(r, i);
        return banks.some((b) => inBank(b, e.x, e.z));
      };
      // (a tunnel has a wall along both its sides, whatever lies level behind it: another tunnel does)
      const along = (i: number) => {
        const e = mid(r, i), w = t === FLOOR.tunnel ? way(e.x, e.z) : null;
        return w !== null && Math.abs(e.nz * w.dx - e.nx * w.dz) > 0.7;
      };
      for (const { what, from, to } of runs(r, (i) => (along(i) ? 'edge' : lies(i) === 'level' ? 'level' : held(i) ? 'bank' : spans(r, i) ? 'plate' : 'edge'))) {
        if (what === 'level') {
          if (!far) joint(out, r, from, to);
          continue;
        }
        if (t === FLOOR.tunnel) {
          if (far) sweep(out, r, from, to, (i) => [[0, roof(r.x[i], r.z[i], r.y[i])], [0, r.y[i] - 0.2]], DARK);
          else lined(out, r, from, to, roof, light);
          for (let i = from; i <= to; i++) stop(o, r, i % r.x.length, 0, r.y[i % r.x.length] - 0.4, r.y[i % r.x.length] + 3);
          continue;
        }
        if (t === FLOOR.open) {
          // (the ground's own rim draws the wall where the ground is open there: this one is for where it is not)
          for (let i = from; i <= to; i++) stop(o, r, i % r.x.length, 0, r.y[i % r.x.length] - 0.4, r.y[i % r.x.length] + 1.2);
          continue;
        }
        if (what === 'plate') {
          plated(o, r, from, to, plate, far, id === 149 && o.corner?.[1] === 5 * TILE);
          for (let i = from; i <= to; i++) stop(o, r, i % r.x.length, -BROAD, r.y[i % r.x.length] - 0.4, r.y[i % r.x.length] + PLATE.over + 0.5);
          continue;
        }
        const { thick, wall } = DECK[t], n = r.x.length, foot = (i: number) => (what === 'bank' ? Math.min(r.y[i] - 0.1, (land.at(r.x[i] + r.nx[i] * 0.4, r.z[i] + r.nz[i] * 0.4) ?? r.y[i] - thick) - 0.3) : r.y[i] - thick);
        sweep(out, r, from, to, (i) => [[0, foot(i)], [0, r.y[i]]], what === 'bank' ? WALL : SIDE);
        const screens = what === 'edge' && style === EDGE.wall && nishiScreens(o, s.floor, r, from, to, far);
        if (far) {
          const height = screens ? SCREEN_FOOT : wall;
          sweep(out, r, from, to, (i) => [[0, r.y[i]], [0, r.y[i] + height]], SIDE);
          sweep(out, r, from, to, (i) => [[-BROAD, r.y[i] + height], [-BROAD, r.y[i]]], SIDE);
          if (screens) sweep(out, r, from, to, (i) => [[0, r.y[i] + height], [-BROAD, r.y[i] + height]], SIDE);
          continue;
        }
        // On 甲州街道 at 新宿駅 both long pavements meet occupied buildings.
        // Keep the wheel stops at the surveyed deck boundary. The open
        // three-bar rail lets one see the gates beyond it. Leave returns
        // and the exposed bridge over the tracks as surveyed.
        const frontage = style === EDGE.net && southDeck(o.corner, t, id) &&
          Math.abs(r.x[from % n] - r.x[(to + 1) % n]) > 36;
        const trim = frontage ? EDGE.railings : style;
        const solidly = t === FLOOR.rail ? wall : trim === EDGE.railings ? 0.3 : trim === EDGE.net ? 1.05 : SCREEN_FOOT;
        sweep(out, r, from, to, (i) => parapet(r.y[i], solidly), SIDE, true);
        if (!screens && t !== FLOOR.rail) {
          if (trim === EDGE.railings) railings(o.low, r, from, to, 1.25, POST);
          else if (trim === EDGE.net) netting(o.low, r, from, to, 1.05, 2.6);
          else rail(o.low, r, from, to, (i) => r.y[i] + solidly, wall - solidly, -BROAD / 2);
        }
        for (let i = from; i <= to; i++) stop(o, r, i % n, -BROAD, what === 'bank' ? foot(i % n) : r.y[i % n] - 0.4, r.y[i % n] + wall + 0.4);
      }
    }
  }
  // the ground's own rims: along a cut its walls, over a tunnel's mouth the portal, under a bridge the abutment
  for (const rim of rims(land.m, solid, open)) {
    const r = far ? rim : pieces(rim, 8);
    const what = (i: number) => {
      const e = mid(r, i), x = e.x + e.nx * 0.45, z = e.z + e.nz * 0.45, deck = all.above(x, z, e.y + STEP, isDeck), under = all.below(x, z, e.y - STEP);
      const level = all.below(x, z, e.y + LEVEL), near = level !== null && level > e.y - LEVEL;
      if (near && Math.abs(level! - e.y) < STEP + 0.02) return 'none';
      if (near) return level! > e.y ? 'abutment' : 'step';
      if (under !== null) return all.below(e.x - e.nx * 0.8, e.z - e.nz * 0.8, e.y - 2, (t) => t === FLOOR.tunnel) !== null ? 'portal' : 'wall';
      return deck !== null ? 'abutment' : 'hole';
    };
    for (const { what: w, from, to } of runs(r, what)) {
      if (w === 'none') {
        if (!far) joint(out, r, from, to);
        continue;
      }
      const n = r.x.length, own = told(r, from, to, (i) => {
        // (at the point itself, else a step along the edge from it: on the tile's side its own outside is another tile's)
        for (const o of [0, -1, 1]) {
          if (!r.closed && (i + o < 0 || i + o >= n)) continue;
          const j = (i + o + n) % n, L = Math.hypot(r.x[j] - r.x[i], r.z[j] - r.z[i]) || 1, a = o ? Math.min(1.5, L / 2) / L : 0;
          for (const d of [0.45, 0.9, 1.6]) {
            const x = r.x[i] + (r.x[j] - r.x[i]) * a + r.nx[i] * d, z = r.z[i] + (r.z[j] - r.z[i]) * a + r.nz[i] * d, y = w === 'abutment' ? all.above(x, z, r.y[i] - 0.02) : all.below(x, z, r.y[i] + 0.02);
            if (y !== null) return y;
          }
        }
        return null;
      }), floor = (i: number) => own(i) ?? r.y[i];
      if (w === 'abutment') {
        const top = (i: number) => {
          const y = floor(i);
          return Math.max(r.y[i], y - (y - r.y[i] < LEVEL ? 0 : DECK[FLOOR.street].thick - 0.1));
        };
        sweep(out, r, from, to, (i) => [[0.02, top(i)], [0.02, r.y[i] - 0.3]], WALL);
        // (a step that a wheel climbs is no wall)
        for (let i = from; i <= to; i++) if (top(i % n) - r.y[i % n] > LEVEL) stop(o, r, i % n, 0.02, r.y[i % n] - 0.3, top(i % n));
      } else if (w === 'step') sweep(out, r, from, to, (i) => [[0, floor(i) - 0.05], [0, r.y[i]]], WALL);
      else {
        // (over a tunnel it ends in the ceiling's concrete: behind a deep portal it hung out of it, a black line from wall to wall)
        const foot = (i: number) => (w === 'hole' ? r.y[i] - 0.5 : w === 'portal' ? Math.min(floor(i) + CLEAR, r.y[i] - COVER) + 0.06 : floor(i) - 0.2);
        sweep(out, r, from, to, (i) => [[0, foot(i)], [0, r.y[i]]], WALL);
        sweep(out, r, from, to, (i) => parapet(r.y[i], 0.9), WALL, true);
        for (let i = from; i <= to; i++) stop(o, r, i % n, 0, w === 'wall' ? foot(i % n) : r.y[i % n] - 0.4, r.y[i % n] + 1.1);
      }
    }
  }
}
