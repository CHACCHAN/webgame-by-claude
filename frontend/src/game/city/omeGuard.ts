// The two bearing walls below 青梅街道ガード, where 靖国通り meets 青梅街道.
// The survey has the rail bed and the beams under each track, and the
// carriageways split 3 / 4 / 3, but the strips between them are asphalt.
// Measurements and the view from each end are in docs/SHINJUKU.md.
import type { BridgeOut } from './bridges';
import type { Storey } from './floors';
import type { Walls } from './houses';
import { FLOOR, PART, type Tile } from './format';
import { omePlates } from './omePlates';
import { DIVIDERS, FOOT, SEAT, X, Z, omeWalks, type End, type Point } from './omePlan';
import { addOmeWalk } from './omeWalk';
import { omeGirders } from './omeSteel';
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';

const CAP = paint('#a7a49a', STUFF.concrete), LEDGE = paint('#71716a', STUFF.concrete);
const PANEL = paint('#c4c4b9', STUFF.concrete), DADO = paint('#838f83', STUFF.concrete);
const JOINT = paint('#52554f', STUFF.paint), IRON = paint('#39413c', STUFF.paint);
const AMBER = paint('#ebb424', STUFF.paint), BLACK = paint('#191c1a', STUFF.paint);
const TOP = 35.32;

// Cut a diagonal band by the top and bottom of the jacket. Work on its
// unfolded face, so the stripes meet exactly round the bend, including
// where a cut goes through a corner. No layer of paint on top of a face.
function striped(out: Solids, a: Point, b: Point, s: number, length: number) {
  const rise = 1.06, step = 0.325;
  const wrap = ([u, h]: Point): V3 => {
    const t = u / length;
    return [a[0] + (b[0] - a[0]) * t, h, a[1] + (b[1] - a[1]) * t];
  };
  const trim = (p: Point[], y: number, side: number) => {
    const cut: Point[] = [];
    for (let i = 0; i < p.length; i++) {
      const x = p[i], z = p[(i + 1) % p.length];
      if ((x[1] - y) * side >= 0) cut.push(x);
      if ((x[1] - y) * (z[1] - y) < 0) cut.push([x[0] + (z[0] - x[0]) * (y - x[1]) / (z[1] - x[1]), y]);
    }
    return cut;
  };
  for (let i = Math.floor(s * rise / step); ; i++) {
    const h = FOOT + i * step - s * rise, k = h - length * rise;
    if (k >= TOP) break;
    const p = trim(trim([[0, h], [0, h + step], [length, k + step], [length, k]], FOOT, 1), TOP, -1);
    const c = i % 2 ? AMBER : BLACK;
    for (let j = 2; j < p.length; j++) {
      const [u, v] = p[0], [x, y] = p[j - 1], [z, w] = p[j];
      if (Math.abs((x - u) * (w - v) - (z - u) * (y - v)) > 1e-6) out.tri(wrap(p[0]), wrap(p[j - 1]), wrap(p[j]), c);
    }
  }
}

const at = (a: Point, y: number): V3 => [a[0], y, a[1]];

const HOOD = paint('#444b49', STUFF.metal), GLASS = paint('#f5f4e6', STUFF.tube);
type GuardOut = BridgeOut & { glows: number[]; walls: Walls };

// A row in the shade of the coping. These shine onto the carriageway
// even in daylight. The same rectangles go to the worker's street glow
// and to the directional lighting of the higher quality levels.
function lamps(o: GuardOut, a: Point, x: number, z: number, length: number) {
  const n = Math.ceil(length / 9);
  for (let k = 0; k < n; k++) {
    const d = length * (k + 0.5) / n, y = 35.95;
    // low uses the street material, with the always-on tube emission.
    const box = (reach: number, w: number, thick: number, lo: number, hi: number, c: Paint) =>
      o.low.box(a[0] + d * x + reach * z, a[1] + d * z - reach * x, y + lo, y + hi, w, thick, x, z, c, 63);
    box(0.06, 0.47, 0.17, -0.14, 0.22, IRON);
    box(0.185, 0.89, 0.20, -0.112, 0.16, HOOD);
    box(0.265, 0.79, 0.10, -0.101, 0.101, GLASS);
    box(0.242, 0.94, 0.26, 0.105, 0.145, LEDGE);
    o.glows.push(a[0] + d * x + 0.316 * z, a[1] + d * z - 0.316 * x, z, -x, 0.395, 4.3, 11.6, 11.9, 10.9, y, 0.101, 3.35, 3.43, 3.15, 2);
  }
}

function wall(o: GuardOut, west: End, east: End, far: boolean) {
  const dx = east[0] - west[0], dz = east[1] - west[1], angle = Math.atan2(dz, dx);
  // The sides are the common outer tangents of the two different radii.
  const turn = Math.acos((west[2] - east[2]) / Math.hypot(dx, dz));
  const end = (c: End, from: number, to: number) => {
    const n = far ? 5 : 12;
    return Array.from({ length: n + 1 }, (_, k) => {
      const a = angle + from + (to - from) * k / n;
      const point = (d: number): Point => [c[0] - X + Math.cos(a) * (c[2] + d), c[1] - Z + Math.sin(a) * (c[2] + d)];
      return { base: point(0), lip: point(0.15), side: k === n };
    });
  };
  const ring = [...end(east, -turn, turn), ...end(west, turn, 2 * Math.PI - turn)];
  const out = o.solids;
  let s = 0;
  for (const [i, { base: a, lip: u, side }] of ring.entries()) {
    const { base: b, lip: v } = ring[(i + 1) % ring.length];
    const face = (lo: number, hi: number, c: Paint) => out.quad(at(a, lo), at(a, hi), at(b, hi), at(b, lo), c);
    if (far) {
      face(FOOT, SEAT, side ? PANEL : AMBER);
      continue;
    }
    // The collider follows every facet of the jacket down into the road.
    o.stops.push(a[0], a[1], b[0], b[1], FOOT, SEAT);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (side) {
      s = 0;
      face(FOOT, 32.24, DADO);
      face(32.24, 34.58, PANEL);
      face(34.58, 34.65, JOINT);
      face(34.65, TOP, LEDGE);
      const x = (b[0] - a[0]) / length, z = (b[1] - a[1]) / length;
      for (let k = 1, n = Math.ceil(length / 2.4); k < n; k++) {
        const d = k * length / n;
        o.low.box(a[0] + x * d + z * 0.015, a[1] + z * d - x * 0.015, FOOT, TOP, 0.035, 0.047, x, z, JOINT, 7);
      }
    } else {
      striped(out, a, b, s, length);
      s += length;
    }
    out.quad(at(a, TOP), at(u, TOP), at(v, TOP), at(b, TOP), LEDGE);
    out.quad(at(u, TOP), at(u, SEAT), at(v, SEAT), at(v, TOP), CAP);
    if (side) {
      // Shoe plates beneath the beams. The concrete enters the slab above.
      const x = (b[0] - a[0]) / length, z = (b[1] - a[1]) / length;
      lamps(o, u, x, z, length);
      for (let d = 1.1; d < length; d += 4.4)
        o.low.box(u[0] + x * d + z * 0.05, u[1] + z * d - x * 0.05, 36.15, 36.75, 0.78, 0.13, x, z, IRON, 39);
    }
  }
}

/** Replace the seven square props and their crossbeam under the northern
 * walk. That tile has no PART.lamp whose seed depends on the order. */
export function addOmeGuard(o: GuardOut, x0: number, z0: number, tile: Tile, floors: readonly Storey[], far = false) {
  const walks = omeWalks(x0, z0, tile), main = x0 === X;
  if (!walks) return tile.parts;
  const deck = floors.find(({ floor: f }) => f.t === FLOOR.rail && f.id === 149);
  if (!deck) return tile.parts;
  omePlates(o, deck, z0, far);
  if (main) for (const [west, east] of DIVIDERS) wall(o, west, east, far);
  for (const w of walks) addOmeWalk(o, x0, w, far);
  const parts = !main ? tile.parts : tile.parts.filter(({ t, pts, p }) => {
    if (pts[1] < 3900 || pts[1] > 4700 || pts[0] < 8200 || pts[0] > 11600) return true;
    return !(t === PART.pier && p[0] === 135 && p[1] === 1 && p[2] === 8 && p[3] === 8)
      && !(t === PART.beam && p[0] === 10 && p[1] === 9);
  });
  return far ? parts : omeGirders(o.low, parts, main);
}
