// Shoulder clearance at the corner, the side returns and all eleven
// openings. Use the emitted triangles, including handles and low-detail
// batches. A nominal rectangular opening cannot describe the east splay.
import { edge } from '../../src/game/city/halcParts';
import type { HouseOut } from '../../src/game/city/houses';

type Point = { x: number; z: number };

function squared(p: Point, q: Point, u: number, d: number) {
  const x = u - p.x, z = d - p.z, a = q.x - p.x, b = q.z - p.z, l = a * a + b * b;
  const t = l === 0 ? 0 : Math.max(0, Math.min(1, (x * a + z * b) / l));
  return (x - t * a) ** 2 + (z - t * b) ** 2;
}

function cross(p: Point, q: Point, u: number, d: number) {
  return (q.x - p.x) * (d - p.z) - (q.z - p.z) * (u - p.x);
}

export function northProfile(o: HouseOut, ring: number[]) {
  const f = edge(ring, 10);
  const bins = new Map<number, [Point, Point, Point][]>();
  for (const mesh of [o.walls, o.solids, o.low]) {
    const p = mesh.pos.out, ix = mesh.index.out;
    function local(i: number) {
      const x = p[i] - f.bx, z = p[i + 2] - f.bz;
      return { x: x * f.rx + z * f.rz, z: x * f.nx + z * f.nz };
    }
    for (let i = 0; i < ix.length; i += 3) {
      const j = 3 * ix[i], k = 3 * ix[i + 1], l = 3 * ix[i + 2];
      // The alley rises from 36.30 to 37.10. Use the whole projection
      // of any face in the union of chest heights (0.99 to 1.56 above).
      if (Math.max(p[j + 1], p[k + 1], p[l + 1]) < 37.29 ||
          Math.min(p[j + 1], p[k + 1], p[l + 1]) > 38.66) continue;
      const a = local(j), b = local(k), c = local(l);
      if (Math.max(a.z, b.z, c.z) < -3 || Math.min(a.z, b.z, c.z) > 2) continue;
      for (let t = Math.floor(Math.min(a.x, b.x, c.x) - 1); t <= Math.floor(Math.max(a.x, b.x, c.x) + 1); t++) {
        let row = bins.get(t);
        if (!row) bins.set(t, row = []);
        row.push([a, b, c]);
      }
    }
  }
  return (u: number, d: number) => {
    let best = 1;
    for (const [a, b, c] of bins.get(Math.floor(u)) ?? []) {
      const x = cross(a, b, u, d), y = cross(b, c, u, d), z = cross(c, a, u, d);
      if (Math.min(x, y, z) > 0 || Math.max(x, y, z) < 0) return -.24;
      best = Math.min(best, squared(a, b, u, d), squared(b, c, u, d), squared(c, a, u, d));
    }
    return Math.sqrt(best) - .24;
  };
}
