// At the station's tight bends the wheels can pass within a hand's breadth of the
// ironwork. Keep the half-metre planting clearance until the last loose thing has
// been placed, then give the physics the two faces of each rail and its uprights.
import { RUN, type Run } from './format';
import type { V3 } from './mesh';

/** Top and bottom crossbars, the height of the cap above the top
 * rail, and both radii. Shared by the mesh and the collision shapes. */
export const IRON = { top: 1.3, bottom: .12, cap: .05, upright: .03, bar: .02 };

export interface Railing {
  first: number;
  line: V3[];
}

/** East plaza from Shinjuku-dori to the south taxi lane, and the mouth
 * of Koshu-kaido on the west side of the tracks. Local points in cm. */
export function stationIron(r: Run, corner: readonly number[]) {
  if (r.t !== RUN.fence || r.p !== 1) return false;
  const [x0, z0] = corner;
  if (z0 < 768 || z0 > 1152 || x0 < -1024 || x0 > -768) return false;
  for (let i = 0; i < r.pts.length; i += 2) {
    const x = x0 + r.pts[i] / 100, z = z0 + r.pts[i + 1] / 100;
    if ((x >= -784 && x <= -755 && z >= 852 && z <= 965) ||
        (x >= -914 && x <= -890 && z >= 1202 && z <= 1213)) return true;
  }
  return false;
}

export function fitIron(runs: Railing[], posts: number[], feet: number[], stops: number[]) {
  // Work back so that the old post indices ahead of us still apply.
  for (let k = runs.length - 1; k >= 0; k--) {
    const { first, line } = runs[k], rods: number[] = [], at: number[] = [];
    for (const [x, y, z] of line) {
      rods.push(x, z, IRON.upright, IRON.top + IRON.cap);
      at.push(y);
    }
    const old = (line.length - 1) * 2;
    posts.splice(first * 4, old * 4, ...rods);
    feet.splice(first, old, ...at);
    for (let i = 1; i < line.length; i++) {
      const [a, b, c] = line[i - 1], [x, y, z] = line[i];
      const length = Math.hypot(x - a, z - c);
      if (!length) continue;
      const u = IRON.bar * (z - c) / length, v = IRON.bar * (a - x) / length;
      const low = Math.min(b, y) + IRON.bottom - IRON.bar, high = Math.max(b, y) + IRON.top + IRON.bar;
      stops.push(a + u, c + v, x + u, z + v, low, high,
                 x - u, z - v, a - u, c - v, low, high);
    }
  }
}
