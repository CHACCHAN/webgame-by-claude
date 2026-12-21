import * as THREE from 'three';
import type { Track } from '../track/Track';
import { KIRIFURI_TOWN as town, KIRIFURI_F1 as f1, f1Point, type TownPoint as Point } from '../track/kirifuriTown';
import { SHOULDER } from '../track/roadGeometry';
import type { TerrainData } from '../track/terrain';
import { lerp, smoothstep } from '../util/math';
import { GROUND_BACK } from './beamPattern';
import { roadMaterial } from './roadMaterial';
import { Shape } from './roadside';
import { concreteMaterial, metalMaterial } from './structureMaterials';
import { receiveVehicleShade } from './vehicleShade';

type Span = readonly [Point, Point];
type Corners = readonly [number, number, number, number];
type Frame = (x: number, z: number) => Point;
const at = ([x, z]: Point, y: number) => new THREE.Vector3(x, y, z);
const between = (a: Point, b: Point, t: number): Point => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const length = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The lanes and the shore both run west to east. Interpolate their bends in plan. */
function along(line: readonly Point[], x: number) {
  let i = 1;
  while (i < line.length - 1 && line[i][0] < x) i++;
  const [a, b] = [line[i - 1], line[i]];
  return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
}
const lane: Frame = (x, dz) => [x, along(town.lane, x) + dz];
const { from, via } = town.access;
const run = length(from, via), dx = (via[0] - from[0]) / run, dz = (via[1] - from[1]) / run;
const branch: Frame = (u, v) => [from[0] + u * dx - v * dz, from[1] + u * dz + v * dx];
const west = from[0] - 4.5, east = from[0] + 6.8;
const [corner, near, far] = f1.forecourt;
const half = length(near, far) / 2, end = length([f1.hotel.x, f1.hotel.z], f1.access.from);
const start = end - length(corner, near);
export const PAVING = 0.06, SIDEWALK = 0.16;

/** East and west of the hotel, outside the two paths to the village. */
export const promenadePosts: Point[] = [-127, -64].map((x) => [x, along(town.shore, x) + 4.8]);

const rows: { lot: 'village' | 'f1'; count: number; point: Frame }[] = [
  { lot: 'village', count: 8, point: (x, z) => branch(13.4 + x, 20.6 - z) },
  { lot: 'village', count: 2, point: (x, z) => branch(13.4 + x, 4.2 + z) },
  { lot: 'village', count: 2, point: (x, z) => branch(26.4 + x, 4.2 + z) },
  { lot: 'f1', count: 8, point: (x, z) => f1Point(-9 - x, start + z) },
  { lot: 'f1', count: 8, point: (x, z) => f1Point(9 + x, start + z) },
];

/** Bay centres at pavement height. Local +Z faces the aisle. */
export function townParkingSpaces() {
  return rows.flatMap(({ lot, count, point }) => {
    const [x0, z0] = point(0, 0), [x1, z1] = point(0, 5);
    const yaw = Math.atan2(x1 - x0, z1 - z0), y = (lot === 'f1' ? f1 : town).level + PAVING;
    return Array.from({ length: count }, (_, i) => {
      const [x, z] = point(2.6 * (i + 0.5), 2.5);
      return { x, y, z, yaw, lot };
    });
  });
}

/** A slab with a closed edge. Leave out the buried faces between neighbouring slabs.
 * Grounded slabs use the splash zone at the foot of each wall. */
function slab(shape: Shape, a: Point, b: Point, c: Point, d: Point, top: number, base: number, edges = '0123', endTop = top) {
  const p = [at(a, top), at(b, endTop), at(c, endTop), at(d, top)];
  const inside = p[0].clone().lerp(p[2], 0.5).setY((top + base) / 2);
  shape.quadFrom(inside, p[0], p[1], p[2], p[3], 0, 1.8);
  const ground = top >= f1.level ? f1.level : town.level;
  const splash = base < ground && top > ground && base > ground - 1.5;
  for (const i of edges) {
    const v = p[+i], w = p[(+i + 1) % 4];
    const u = Math.abs(w.x - v.x) > Math.abs(w.z - v.z) ? v.x : v.z;
    shape.quadFrom(inside, v.clone().setY(base), w.clone().setY(base), w, v,
      splash ? u : 0, splash ? base - ground + 0.28 : 1.8);
  }
}

function strip(shape: Shape, p: Frame, a: number, b: number, left: number, right: number, top: number, base: number, edges?: string) {
  slab(shape, p(a, left), p(b, left), p(b, right), p(a, right), top, base, edges);
}

function quadIndices(shape: Shape, i: number, flip: boolean) {
  if (flip) shape.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  else shape.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

/** One indexed surface per material per site. Keep the two sites separately cullable. */
class Street {
  readonly concrete = new Shape();
  readonly asphalt = new Shape();
  private readonly paving: number[] = [];
  readonly grade: number;
  readonly walk: number;

  constructor(level: number) {
    this.grade = level + PAVING;
    this.walk = level + SIDEWALK;
  }

  /** One byte each for paint, lateral position, rain reaching the surface and runoff.
   * The cross section runs from −3 to +3 at opposite kerbs, zero on an open lot.
   * UVs remain in world metres through the painted faces, ramps and sheltered areas. */
  pave(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3,
    white = false, across?: Corners, rain?: Corners) {
    const shape = this.asphalt, i = shape.count;
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a)).normalize();
    const flip = n.y < 0;
    if (flip) n.negate();
    // Keep a film on the approaches. From a 2% grade to 7%, drain the pools away.
    const runoff = Math.round(255 * smoothstep(0.9998, 0.9976, n.y));
    for (const [k, p] of [a, b, c, d].entries()) {
      this.paving.push(white ? 255 : 0, Math.round((3 + (across?.[k] ?? 0)) * 255 / 6), (rain?.[k] ?? 1) * 255, runoff);
      shape.vertex(p, n, p.x + 200, p.z);
    }
    quadIndices(shape, i, flip);
  }

  rectangle(p: Frame, x0: number, x1: number, z0: number, z1: number, white = false, kerbs?: readonly [number, number]) {
    const y = this.grade;
    this.pave(at(p(x0, z0), y), at(p(x1, z0), y), at(p(x1, z1), y), at(p(x0, z1), y), white,
      kerbs && [kerbs[0], kerbs[0], kerbs[1], kerbs[1]]);
  }

  surface(detail: number) {
    const g = this.asphalt.geometry()!;
    if (detail) g.setAttribute('paving', new THREE.Uint8BufferAttribute(this.paving, 4, true));
    else {
      const color = [], tar = new THREE.Color(0x515254), paint = new THREE.Color(0xdddcd0);
      for (let i = 0; i < this.paving.length; i += 4) {
        const c = this.paving[i] ? paint : tar;
        color.push(c.r, c.g, c.b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    }
    return g;
  }

  /** Lay out 2.6 × 5 m bays, open on the +z side. Concrete wheel stops sit
   * back from the kerb so a parked car's nose stays clear of the footway. */
  parking(p: Frame, count: number) {
    const width = count * 2.6;
    this.rectangle(p, 0, width, 0, 0.12, true);
    this.rectangle(p, 0, 0.12, 0.12, 5, true);
    let last = 0.12;
    for (let i = 0; i < count; i++) {
      const x = i * 2.6;
      const line = Math.min(width - 0.12, x + 2.54);
      this.rectangle(p, last, line, 0.12, 5);
      this.rectangle(p, line, line + 0.12, 0.12, 5, true);
      last = line + 0.12;
      for (const dx of [0.55, 2.05]) {
        strip(this.concrete, p, x + dx - 0.28, x + dx + 0.28, 0.86, 1.04, this.grade + 0.12, this.grade);
      }
    }
  }

  /** Flare the apron to a ten-metre break in the roadside. The main road has a row
   * every two metres. Odd stations must be on its chords to meet the shoulder exactly. */
  entrance(track: Track, access: typeof town.access | typeof f1.access, mouth: Span, inner: Span) {
    const { s, side } = access;
    // At the hotel the kerbs turn away from the drive along the edge of the lot.
    const kerbAtInnerEdge = access === f1.access ? 0 : 1;
    const edge = (i: number) => track.pointAt(i, side * (track.widthAt(i) / 2 + SHOULDER));
    const shoulder = (i: number) => i % 2 ? edge(i - 1).lerp(edge(i + 1), 0.5) : edge(i);
    const throat = (i: number, [left, right] = mouth) => at(between(left, right, (i - s + 5) / 10), this.grade);
    const inside = shoulder(s).lerp(throat(s), 0.5);
    for (let i = s - 5; i < s + 5;) {
      const j = Math.min(s + 5, i + (i % 2 ? 1 : 2));
      // Match every vertex on both sides of the grade change. A single long
      // edge against the five or six short ones opens cracks after Float32 rounding.
      const a = throat(i), b = throat(j), u = (i - s) * 0.6, v = (j - s) * 0.6;
      this.pave(shoulder(i), shoulder(j), b, a, false, [u * 0.76, v * 0.76, v, u]);
      this.pave(a, b, throat(j, inner), throat(i, inner), false, [u, v, v * kerbAtInnerEdge, u * kerbAtInnerEdge]);
      i = j;
    }
    // Return the kerbs down the slope. Stop just short of the main road's open drain.
    for (const i of [s - 5, s + 5]) {
      const a = shoulder(i), b = throat(i), c = a.clone().lerp(b, 0.27);
      const base = a.y - 0.9;
      this.concrete.quadFrom(inside, a.clone().setY(base), c.clone().setY(base), c, a, 0, 1.8);
      const out = throat(i).sub(throat(s)).setLength(0.24);
      footway(this, [c.x, c.z], [b.x, b.z], [b.x + out.x, b.z + out.z], [c.x + out.x, c.z + out.z],
        c.y + 0.035, base, '13', this.walk);
    }
  }
}

/** The first edge follows the asphalt. Ease the arris by 18 × 12 mm,
 * leaving a lip even on the 15 mm dropped kerbs. Project in metres so
 * the pour joints continue through the dips and across skew ends. */
function footway(site: Street, a: Point, b: Point, c: Point, d: Point, top: number, base: number, ends = '', endTop = top) {
  const shape = site.concrete;
  const section = (p: Point, q: Point, y: number) => {
    const width = length(p, q);
    const inset = (w: number) => at(between(p, q, w / width), y);
    return [at(p, base), at(p, y - 0.012), inset(0.018), inset(0.18), at(q, y), at(q, base)];
  };
  const left = section(a, d, top), right = section(b, c, endTop);
  const along = at(b, 0).sub(at(a, 0)).normalize();
  const across = new THREE.Vector3(-along.z, 0, along.x);
  if (across.dot(left[4].clone().sub(left[0])) < 0) across.negate();
  const inside = left[0].clone().lerp(right[5], 0.5);
  // Use the formed concrete's splash zone on the kerb and exposed faces.
  const surfaceV = [0, 0.52, 0.54, 0.94]; // bevel, kerb top and paving above the splash line
  for (let k = 0; k < 5; k++) {
    const p = left[k], q = right[k], r = right[k + 1], s = left[k + 1];
    // At a skew corner the chamfer can taper. Average both triangle normals.
    const n = r.clone().sub(p).cross(s.clone().sub(q)).normalize();
    const flip = n.dot(p.clone().sub(inside)) < 0;
    if (flip) n.negate();
    const i = shape.count;
    for (const v of [p, q, r, s]) {
      const dv = k === 0 || k === 4 ? v.y - site.grade + 0.28 : surfaceV[k] + across.dot(v.clone().sub(p));
      shape.vertex(v, n, along.dot(v), dv);
    }
    quadIndices(shape, i, flip);
  }
  for (const edge of ends) {
    const [bottom, lip, bevel, , back, foot] = edge === '1' ? right : left;
    const join = bevel.clone().setY(base);
    shape.quadFrom(inside, bottom, join, bevel, lip, 0, 0.12);
    shape.quadFrom(inside, join, foot, back, bevel, 0.018, 0.12);
  }
}

/** The side street and the two banks of parking behind the houses, in metres
 * from the T junction towards the main road and across towards the lot. */
function sideStreet(site: Street, track: Track) {
  const p = branch, len = run;
  const { concrete, grade, walk } = site;
  site.pave(at(lane(west, 3), grade), at(lane(east, 3), grade), at(p(6, -3), grade), at(p(6, 3), grade),
    false, [3, -3, -3, 3]);
  site.rectangle(p, 6, 18.6, -3, 3, false, [-3, 3]);
  site.rectangle(p, 18.6, 26.4, -3, 0, false, [-3, 0]);
  site.rectangle(p, 18.6, 26.4, 0, 3);
  site.rectangle(p, 26.4, len - 3, -3, 3, false, [-3, 3]);
  // Stop bar in the outbound (left) lane. Turn the throat to meet the shoulder squarely.
  site.rectangle(p, len - 3, len - 2.6, -3, 0, true, [-3, 0]);
  site.rectangle(p, len - 3, len - 2.6, 0, 3, false, [0, 3]);
  const tangent = track.getFwd(town.access.s);
  const skew = (tangent.x * dx + tangent.z * dz) / (tangent.z * dx - tangent.x * dz);
  const throat = (v: number) => p(len + skew * v, v);
  site.entrance(track, town.access, [throat(-3), throat(3)], [p(len - 2.6, -3), p(len - 2.6, 3)]);

  // The gap in the nearside row is the only drive into the central aisle.
  site.rectangle(p, 13.4, 34.2, 9.2, 15.6);
  site.rectangle(p, 18.6, 26.4, 3, 9.2);
  site.rectangle(p, 31.6, 34.2, 4.2, 9.2);
  strip(concrete, p, 13.4, 34.2, 20.6, 20.87, walk, grade - 0.3);
  for (const u of [13.13, 34.2]) strip(concrete, p, u, u + 0.27, 4.2, 20.87, walk, grade - 0.85);
  footway(site, p(6, 3), p(18.6, 3), p(18.6, 4.2), p(6, 4.2), walk, grade - 0.35, '1');
  footway(site, p(26.4, 3), throat(3), throat(4.2), p(26.4, 4.2), walk, grade - 0.5, '13');
  footway(site, p(6, -3), throat(-3), throat(-4.2), p(6, -4.2), walk, grade - 0.5, '1');
  footway(site, lane(west, 3), p(6, 3), p(6, 4.2), lane(west, 4.65), walk, grade - 0.35);
  footway(site, lane(east, 3), p(6, -3), p(6, -4.2), lane(east, 4.65), walk, grade - 0.35);
}

/** The drip strip falls away from the footing. Its inner edge uses the splash
 * zone of the concrete material. Return exposed edges below the soil. */
function dripStrip(shape: Shape, a: Point, b: Point, c: Point, d: Point, edges = '2') {
  const top = town.level + 0.05, edge = town.level + 0.025, base = town.level - 0.08;
  const below = at(between(a, b, 0.5), base);
  shape.quadFrom(below, at(a, top), at(b, top), at(c, edge), at(d, edge), 0, 0.26);
  if (edges.includes('1')) shape.quadFrom(below, at(b, top), at(c, edge), at(c, base), at(b, base), 0, 0.6);
  if (edges.includes('2')) shape.quadFrom(below, at(c, edge), at(d, edge), at(d, base), at(c, base), 0, 0.6);
}

/** The house has two doors. Approach the front step through the gate and take
 * a narrower path around the side to the kitchen step, clear of the LP cylinders.
 * Each plot ends independently, including the narrow one beside the junction. */
function yards(site: Street) {
  const { concrete, grade } = site, base = grade - 0.36;
  const drives: [number, number][] = [];
  for (const house of town.houses) {
    const c = Math.cos(house.yaw), s = Math.sin(house.yaw);
    const p: Frame = (x, z) => [house.x + x * c + z * s, house.z - x * s + z * c];
    const front: Frame = (x, z) => lane(p(x, 5.1)[0], 4.65 + z);
    const deep = house.z - front(0, 0)[1] > 12;
    const width = deep ? 6.9 : 6.45, setback = deep ? 0.68 : 0.35;
    const wall = grade + (deep ? 0.58 : 0.44);
    // An open gate between capped piers. A second, wider break only where
    // the yard is deep enough for a car, with a matching dropped kerb.
    const approach = (a: number, b: number, depth: number) =>
      slab(concrete, front(a, 0), front(b, 0), p(b, depth), p(a, depth), grade, base, '123');
    approach(1.4, 3.5, 5.1);
    if (deep) {
      approach(-4.9, -1.5, house.z - front(0, 0)[1] - 5.6);
      drives.push([front(-1.5, 0)[0], front(-4.9, 0)[0]]);
      strip(concrete, front, -width, -4.9, setback, setback + 0.18, wall, base);
    }
    strip(concrete, front, deep ? -1.5 : -width, 0.81, setback, setback + 0.18, wall, base);
    strip(concrete, front, 4.09, width, setback, setback + 0.18, wall, base);
    for (const x of [0.99, 3.91]) {
      strip(concrete, front, x - 0.18, x + 0.18, setback - 0.1, setback + 0.28, wall + 0.32, base);
      strip(concrete, front, x - 0.22, x + 0.22, setback - 0.14, setback + 0.32, wall + 0.39, wall + 0.32);
    }
    // A 37 cm concrete apron around the exposed sides. Mitre the front
    // corners, stop at the porch steps and keep the kitchen equipment clear.
    dripStrip(concrete, p(-4.57, 3.66), p(1.01, 3.66), p(1.01, 4.04), p(-4.95, 4.04));
    dripStrip(concrete, p(3.81, 3.66), p(4.57, 3.66), p(4.95, 4.04), p(3.81, 4.04), '');
    for (const side of [-1, 1]) {
      const x = 4.57 * side, edge = 4.95 * side;
      dripStrip(concrete, p(x, 3.66), p(x, -3.66), p(edge, -3.66), p(edge, 4.04), side < 0 ? '12' : '1');
    }
    const rear = -6.1;
    for (const x of [-width, width - 0.18]) {
      slab(concrete, front(x, setback + 0.18), front(x + 0.18, setback + 0.18),
        p(x + 0.18, rear), p(x, rear), wall - 0.1, base, '123');
    }
    for (const [a, b] of [[-width, 0.36], [2.04, width]]) {
      strip(concrete, p, a, b, rear - 0.18, rear, wall - 0.04, base);
    }
    strip(concrete, p, 0.59, 5.95, -5.51, -4.51, grade, base);
    strip(concrete, p, 4.95, 5.95, -4.51, 4.04, grade, base, '13');
    strip(concrete, p, 3.81, 5.95, 4.04, 5.04, grade, base);
  }
  return drives;
}

/** A crossing to the hotel and dropped kerbs at the drives. The footway
 * turns down both sides of the junction, leaving the whole mouth open. */
function village(site: Street) {
  const { concrete, grade, walk } = site;
  const { lane: line, hotel } = town;
  const crossing = hotel.x + 19.25;
  const cuts = [line[0][0], crossing, crossing + 2.6, west, east, line[line.length - 1][0]];
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i];
    if (a === crossing) {
      for (let j = 0; j < 13; j++) {
        const lo = -3 + j * 6 / 13, hi = -3 + (j + 1) * 6 / 13;
        site.rectangle(lane, a, b, lo, hi, j % 2 === 1, [lo, hi]);
      }
    } else if (a === west) {
      site.rectangle(lane, a, b, -3, 0, false, [-3, 0]);
      site.rectangle(lane, a, b, 0, 3);
    } else site.rectangle(lane, a, b, -3, 3, false, [-3, 3]);
  }
  // Close the exposed edges at both cul-de-sacs.
  for (const [x, step] of [[cuts[0], -0.38], [cuts[cuts.length - 1], 0.38]]) {
    strip(concrete, lane, x, x + step, -4.65, 4.65, walk, grade - 0.35);
  }
  const drives = yards(site);
  for (const side of [-1, 1]) {
    let prev = cuts[0];
    const pavement = (x: number, y0: number, y1: number) => {
      footway(site, lane(prev, side * 3), lane(x, side * 3), lane(x, side * 4.65), lane(prev, side * 4.65),
        y0, grade - 0.35, '', y1);
      prev = x;
    };
    const low = grade + 0.015;
    const dips = side > 0 ? [...drives, [crossing, crossing + 2.6]] : [[crossing, crossing + 2.6]];
    for (const [a, b] of dips.sort((a, b) => a[0] - b[0])) {
      pavement(a - 0.6, walk, walk);
      pavement(a, walk, low);
      pavement(b, low, low);
      pavement(b + 0.6, low, walk);
    }
    pavement(west, walk, walk);
    if (side > 0) prev = east;
    else pavement(east, walk, walk);
    pavement(cuts[cuts.length - 1], walk, walk);
  }
  const left = hotel.x - 23.5, right = hotel.x + 23.5;
  slab(concrete, [left, hotel.z + 7.55], [right, hotel.z + 7.55], lane(right, -4.65), lane(left, -4.65),
    grade, grade - 0.2, '013');
}

/** The wall reaches below the water, the promenade across the eroded lip of
 * the terrain grid. The hotel lobby opens onto a wider viewing terrace. */
function lakefront(site: Street, terrain: TerrainData) {
  const { concrete, grade } = site;
  const { shore, hotel } = town;
  const h = hotel.x, foot = terrain.landform.waterLevel! - 0.45;
  const last = town.lane[town.lane.length - 1][0];
  const links = [[h - 28, h - 25.4], [h + 25.4, h + 28], [from[0] - 1.5, from[0] + 1.5], [last - 2.6, last]];
  const xs = [...new Set([shore[2][0] - 2, ...shore.slice(2, -1).map(q => q[0]), shore[shore.length - 2][0] + 4,
    h - 10, h - 6, h + 6, h + 10, ...links.flat()])].sort((a, b) => a - b);
  const bank = (x: number) => along(shore, x);
  const front = (x: number) => Math.abs(x - h) <= 6 ? Math.min(bank(x), hotel.z - 14.2) : bank(x);
  const back = (x: number): Point => [x, Math.abs(x - h) <= 25.4 ? Math.max(bank(x) + 6, hotel.z - 5.8) : bank(x) + 6];
  const rail = new Shape('metal').use('rope');
  const coping = grade + 0.18;
  let u = 0;
  for (let i = 1; i < xs.length; i++) {
    const a = xs[i - 1], b = xs[i];
    const face: Frame = (x, z) => [x, lerp(front(a), front(b), (x - a) / (b - a)) + z];
    const l = face(a, 0), r = face(b, 0), w = length(l, r);
    concrete.quad(at(r, foot), at(l, foot), at(l, grade), at(r, grade), -u - w, -0.45);
    u += w;
    const ends = (i === 1 ? '3' : '') + (i === xs.length - 1 ? '1' : '');
    slab(concrete, face(a, 0.38), face(b, 0.38), back(b), back(a), grade, foot, '2' + ends);
    strip(concrete, face, a, b, 0, 0.38, coping, grade, '02' + ends);
    // Dark square posts and two continuous rails. Keep the thin members matt at a distance.
    const bays = Math.ceil(w / 2.8);
    for (let j = 0; j < bays + (i === xs.length - 1 ? 1 : 0); j++) {
      const x = lerp(a, b, j / bays);
      strip(rail, face, x - 0.033, x + 0.033, 0.157, 0.223, coping + 0.9, coping, '0123');
    }
    for (const [y, d] of [[0.42, 0.044], [0.9, 0.072]]) {
      strip(rail, face, a, b, 0.19 - d / 2, 0.19 + d / 2, coping + y + d, coping + y, '02' + ends);
    }
  }
  for (const [a, b] of links) {
    slab(concrete, back(a), back(b), lane(b, -4.65), lane(a, -4.65), grade, grade - 0.45, '123');
  }
  // Connect both service steps to the existing links. Their centres are
  // 3.45 m either side of the end walls' midline, 0.8 m behind the origin.
  for (const side of [-1, 1]) {
    const z = hotel.z + 0.8 - 3.45 * side;
    const landing = h + 24.06 * side, path = h + 25.4 * side;
    slab(concrete, [landing, z - 0.8], [path, z - 0.8], [path, z + 0.8], [landing, z + 0.8],
      grade, grade - 0.2, '02');
  }
  // The west end is occupied by the fire escape. Return the east strip
  // between the promenade, the service step and the street entrance.
  const x = h + 23.16, out = h + 23.5;
  const step = hotel.z - 2.65;
  dripStrip(concrete, back(x), [x, step - 0.79], [out, step - 0.79], back(out));
  dripStrip(concrete, [x, step + 0.79], [x, hotel.z + 7.55], [out, hotel.z + 7.55], [out, step + 0.79]);
  return rail;
}

/** F1 faces the road. Keep a clear pull-through under the porte-cochère
 * between the two rows of bays, and a full-width two-way aisle behind them. */
function forecourt(site: Street, track: Track) {
  const { concrete, grade, walk } = site;
  const p = f1Point;
  const aisle = start + 5;
  // The edge facing the road is kerbed except at the drive.
  for (const sign of [-1, 1]) site.rectangle(p, sign * 3.2, sign * half, aisle, end, false, [0, 3]);
  // Recessed automatic doors behind the facade. Carry the passenger landing
  // under their sill and leave 3.9 m to the island supporting the canopy.
  strip(concrete, p, -9, 9, 5.8, 7.8, grade + 0.05, grade - 0.3);
  // In town_hotel.py the canopy spans 11 m, centred at −0.075 and ending at 13 m.
  // Allow windblown rain one metre in from its three open sides. Shared positions
  // at the drip line keep the change in the film independent of the asphalt scan.
  const canopy = (halfWidth: number, z: number, centre: number) => [
    at(p(centre - halfWidth, 7.8), grade), at(p(centre - halfWidth, z), grade),
    at(p(centre + halfWidth, z), grade), at(p(centre + halfWidth, 7.8), grade),
  ] as const;
  const dry = canopy(4.5, 12, -0.075), drip = canopy(5.5, 13, -0.075), outside = canopy(9, aisle, 0);
  site.pave(...dry, false, undefined, [0, 0, 0, 0]);
  for (let i = 0; i < 3; i++) {
    site.pave(dry[i], dry[i + 1], drip[i + 1], drip[i], false, undefined, [0, 0, 1, 1]);
    site.pave(drip[i], drip[i + 1], outside[i + 1], outside[i]);
  }
  for (const sign of [-1, 1]) {
    const row: Frame = (x, z) => p(sign * (9 + x), start + z);
    site.rectangle(row, 20.8, half - 9, 0, 5);
    strip(concrete, p, sign * 9, sign * half, 6, start, walk, grade - 0.3);
    strip(concrete, p, sign * half, sign * (half + 0.22), start, end, walk, grade - 0.8);
    // Lap the sloping return by 4–6 mm at the outer corner.
    slab(concrete, p(sign * 3.44, end), p(sign * (half + 0.22), end), p(sign * (half + 0.22), end + 0.25),
      p(sign * 3.56, end + 0.25), walk, grade - 1.3);
  }
  site.entrance(track, f1.access, [p(-3.2, end), p(3.2, end)], [p(-3.2, aisle), p(3.2, aisle)]);
}

/** Local paving only. The road, its collision walls, lights and buildings are independent. */
export function buildTownStreets(track: Track, terrain: TerrainData, detail: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'town-streets';
  if (track.design.id !== 'kirifuri-lakeside') return group;

  const streets = new Street(town.level), court = new Street(f1.level);
  village(streets);
  sideStreet(streets, track);
  const railing = lakefront(streets, terrain);
  forecourt(court, track);
  for (const row of rows) (row.lot === 'f1' ? court : streets).parking(row.point, row.count);

  const asphalt = detail ? roadMaterial({ markings: 'touge', localPaving: true }, detail as 1 | 2 | 3)
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
  asphalt.userData.beamBack = GROUND_BACK.asphalt;
  if (detail) receiveVehicleShade(asphalt);
  const concrete = detail ? concreteMaterial('formed') : new THREE.MeshStandardMaterial({ color: 0xa49e94, roughness: 0.88 });
  const steel = detail ? metalMaterial() : new THREE.MeshStandardMaterial({ color: 0x44494b, metalness: 0.45, roughness: 0.68 });
  function add(name: string, geometry: THREE.BufferGeometry, material: THREE.Material) {
    // Pad the three components to eight bytes for WebGPU's snorm16x4.
    // The plain materials need neither texture coordinates nor the steel's finish.
    const n = geometry.attributes.normal;
    const src = n.array, packed = new Int16Array(n.count * 4);
    for (let i = 0, j = 0; i < src.length; i += 3, j += 4) {
      packed[j] = Math.round(32767 * src[i]);
      packed[j + 1] = Math.round(32767 * src[i + 1]);
      packed[j + 2] = Math.round(32767 * src[i + 2]);
    }
    const buffer = new THREE.InterleavedBuffer(packed, 4);
    geometry.setAttribute('normal', new THREE.InterleavedBufferAttribute(buffer, 3, 0, true));
    if (!detail) geometry.deleteAttribute('uv').deleteAttribute('tint').deleteAttribute('pbr');
    material.userData.lampBeam = 1;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  add('town-asphalt', streets.surface(detail), asphalt);
  add('town-concrete', streets.concrete.geometry()!, concrete);
  add('town-handrail', railing.geometry()!, steel);
  add('town-f1-asphalt', court.surface(detail), asphalt);
  add('town-f1-concrete', court.concrete.geometry()!, concrete);
  return group;
}
