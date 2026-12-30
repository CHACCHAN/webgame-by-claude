// Roof structures sit on the low centre of the surveyed roof ring, not on
// the upper edge of the parapet. Mast coordinates are in metres in the tile.
import type { Building } from './format';
import type { Mast } from './redlamps';
import { STUFF, paint, type Solids, type V3 } from './mesh';

const red = paint('#b7372a', STUFF.paint), white = paint('#e3e0d8', STUFF.paint);
const concrete = paint('#8a7e71', STUFF.concrete), steel = paint('#514e48', STUFF.metal);
const dx = 6103 / Math.hypot(6103, 843), dz = -843 / Math.hypot(6103, 843);

export function centerMasts(b: Building): Mast[] {
  // Lights sit just above the top platform. The lightning rod is higher.
  const y0 = b.base / 10 + 212.4, y1 = b.base / 10 + 233.85;
  return [{ x: 68.2, z: 21.1, y0, y1 }, { x: 112, z: 15, y0, y1 }];
}

const axis = 58.25 / Math.hypot(58.25, 11.4), tilt = -11.4 / Math.hypot(58.25, 11.4);
const at = (u: number, v: number): [number, number] =>
  [77.83 + axis * u - tilt * v, 127.25 + tilt * u + axis * v];
const screen = 218.98, edge = 17.9, offset = 3.6, depth = 12.4;
const enamel = paint('#dedfdd', STUFF.paint), panel = paint('#d7dad9', STUFF.paint);

export function mitsuiMasts(b: Building): Mast[] {
  const [x, z] = at(offset - 19.2, 0.6 - edge), base = b.base / 10;
  return [{ x, z, y0: base + screen, y1: base + screen + 2.65 }];
}

/** The white enclosure of the roof-mounted tuned mass dampers. */
export function addMitsuiRoof(s: Solids, b: Building) {
  const e = b.base / 10, top = e + screen;
  // Three units along each long edge with a gap for the penthouse.
  // The two rows are staggered. See CH03 from the north and CH05 from
  // the south. A single enclosure in the centre hides behind the parapet.
  for (const side of [-1, 1]) {
    const [x, z] = at(-side * offset, side * (edge - depth / 2));
    // Leave the outer face for the flush panels. Thin trim over a
    // continuous face broke into dots at the distance of the avenue.
    s.box(x, z, e + 203.8, top, 39.6, depth, axis, tilt, enamel, side > 0 ? 0b010111 : 0b011011);
    const p = (i: number, j: number): V3 => {
      const [u, v] = at(((i - 3) * 6.6 - offset) * side, side * edge);
      return [u, j === 0 ? e + 203.8 : top - (5 - j) * 2.8, v];
    };
    for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) {
      s.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), (i + 3 * j) % 5 < 2 ? panel : enamel);
    }
  }
  for (const m of mitsuiMasts(b)) {
    s.tube(m.x, m.z, m.y0, m.y1 - 1.2, 0.24, 0.18, 5, white, false);
    s.tube(m.x, m.z, m.y1 - 1.2, m.y1, 0.18, 0.12, 5, red);
  }
}

// A vertical round antenna face, with a shallow conical rear housing.
function receiver(s: Solids, x: number, y: number, z: number, a: number) {
  const u = Math.cos(a), v = Math.sin(a), n = s.sides(8);
  const p = (i: number): V3 => {
    const b = 2 * Math.PI * i / n;
    return [x + 1.55 * u + v * 0.52 * Math.cos(b), y + 0.52 * Math.sin(b), z + 1.55 * v - u * 0.52 * Math.cos(b)];
  };
  for (let i = 0; i < n; i++) {
    s.tri(p(i), p(i + 1), [x + 1.55 * u, y, z + 1.55 * v], white);
    s.tri(p(i + 1), p(i), [x + 0.42 * u, y, z + 0.42 * v], steel);
  }
}

export function addCenterRoof(s: Solids, b: Building) {
  const e = b.base / 10;
  // Lift overruns and their dark ventilation grilles.
  for (const end of [-1, 1]) {
    const x = 89 + end * 9.5 * dx, z = 21 + end * 9.5 * dz;
    s.box(x, z, e + 212.4, e + 222.95, 14, 11, dx, dz, concrete);
    for (const side of [-1, 1]) for (const k of [-1, 0, 1]) {
      s.box(x + dx * 4 * k - dz * 5.57 * side, z + dz * 4 * k + dx * 5.57 * side,
        e + 216.1, e + 222.1, 1.1, 0.16, dx, dz, steel);
    }
  }
  for (const m of centerMasts(b)) {
    const { x, z, y0, y1 } = m;
    s.box(x, z, y0, e + 215, 5.6, 5.6, dx, dz, steel);
    // Two towers. The east one is behind the chamfer in the view from
    // the station. From the Metropolitan Government Building both show.
    for (let i = 0; i < 5; i++) {
      const lo = e + 215 + 3.77 * i, hi = lo + 3.77, colour = i % 2 ? white : red;
      s.tube(x, z, lo, hi, 1.03 - i * 0.08, 0.95 - i * 0.08, 8, colour, i === 4);
      if (i < 2) continue;
      const r = 2.25 - i * 0.1;
      s.tube(x, z, hi, hi + 0.23, r, r, 10, colour);
      if (i !== 4) for (let side = 0; side < 3; side++) {
        const a = 2 * Math.PI * side / 3 + i * 0.4;
        receiver(s, x, hi + 1.2, z, a);
        const u = Math.cos(a), v = Math.sin(a);
        // Cross stays inside the footprint of both platforms.
        const at = (d: number, high: number): V3 => [x + u - v * d, hi + high, z + v + u * d];
        for (const dir of [1, -1]) {
          const lo = -dir * 0.88, up = -lo;
          const p = at(lo - 0.085, 0.21), q = at(lo + 0.085, 0.21), r1 = at(up + 0.085, 3.78), t = at(up - 0.085, 3.78);
          s.quad(p, q, r1, t, colour);
          s.quad(p, t, r1, q, colour);
        }
      }
      // Circular landings viewed from below.
      const p = (a: number): V3 => [x + r * Math.cos(a), hi, z + r * Math.sin(a)];
      const n = s.sides(10), step = 2 * Math.PI / n;
      for (let j = 0; j < n; j++) s.tri([x, hi, z], p(j * step), p((j + 1) * step), colour);
    }
    receiver(s, x, y1 + 1.7, z, 0.4);
    receiver(s, x, y1 + 1.7, z, Math.PI + 0.4);
    for (let i = 0; i < 3; i++) {
      const a = Math.PI * (i * 2 / 3 + 0.21), u = Math.cos(a), v = Math.sin(a);
      const at = y1 + 0.23;
      s.tube(x + u * 1.3, z + v * 1.3, at, at + 2.5, 0.19, 0.15, 5, white);
    }
    s.tube(x, z, y1 + 0.23, e + 237, 0.51, 0.38, 6, white, false);
    s.tube(x, z, e + 237, e + 239.9, 0.38, 0.21, 6, red);
    s.tube(x, z, e + 239.9, e + 241.2, 0.075, 0.025, 4, steel);
  }
}
