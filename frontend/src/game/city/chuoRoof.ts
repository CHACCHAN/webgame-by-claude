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
      // Circular landings viewed from below.
      const p = (a: number): V3 => [x + r * Math.cos(a), hi, z + r * Math.sin(a)];
      const n = s.sides(10), step = 2 * Math.PI / n;
      for (let j = 0; j < n; j++) s.tri([x, hi, z], p(j * step), p((j + 1) * step), colour);
    }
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
