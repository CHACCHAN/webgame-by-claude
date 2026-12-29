// The two folded concrete hoods at the north-east corner of 東通り × 北通り.
// Heights in m above sea level. The two gables of each follow the long
// edges of the surveyed plinth. See docs/realism/kita.md.
import type { V3 } from './mesh';

const EAST = [4117, 3967, 3976, 4469, 3700, 4392, 3841, 3889];
const WEST = [3832, 3763, 3728, 4134, 3373, 4035, 3477, 3664];

export interface KitaTower {
  rings: V3[][];
  mouth: 1 | 3;
}

export function kitaTower(corner: readonly [number, number] | undefined, p: readonly number[], base: number, height: number): KitaTower | undefined {
  if (!corner || corner[0] !== -1408 || corner[1] !== 768 || p.length !== 8) return;
  const east = base === 36.2 && height === 7.6;
  if (!east && (base !== 35.8 || height !== 8.1)) return;
  if (!(east ? EAST : WEST).every((v, i) => p[i] === v / 100)) return;

  // Inset from each end in metres, looking along the gable from
  // north to south. The hoods point away from one another.
  function ring(y: number, south = 0, north = 0, se = south, ne = north) {
    const corner = (i: number, j: number, inset: number): V3 => {
      const x = p[i * 2], z = p[i * 2 + 1];
      const dx = p[j * 2] - x, dz = p[j * 2 + 1] - z, t = inset / Math.hypot(dx, dz);
      return [x + t * dx, y, z + t * dz];
    };
    return [corner(0, 1, ne), corner(1, 0, se), corner(2, 3, south), corner(3, 2, north)];
  }
  const foot = [ring(base - 1.2), ring(39.74)];
  if (east) return {
    mouth: 1,
    rings: [...foot, ring(40.54, .66, .28), ring(42.04, 2.18, .76, 1.97), ring(43.03, 2.18, .76, 1.97),
      ring(44.43, .8, .13, .71), ring(46.14, 2.42, 1.77)],
  };
  return {
    mouth: 3,
    rings: [...foot, ring(40.55, .49, .8), ring(43.03, .49, .8),
      ring(44.18, .49, -.45, .49, .04), ring(45.68, 1.96, .99, 1.96, 1.49)],
  };
}

// Visit the same facets for the mesh and the city's 2 m light grid.
// Each pair of triangles shares its diagonal, including the twisted return.
export function kitaFaces(rings: V3[][], facet: (a: V3, b: V3, c: V3, d: V3, course: number, side: number) => void) {
  for (let k = 1; k < rings.length; k++) {
    const lo = rings[k - 1], hi = rings[k];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      facet(lo[j], lo[i], hi[i], hi[j], k, i);
    }
  }
  const [a, b, c, d] = rings[rings.length - 1];
  facet(d, c, b, a, rings.length, 4);
}

export function kitaRoof({ rings }: KitaTower, x: number, z: number) {
  let top = 0;
  function sample(a: V3, b: V3, c: V3) {
    const u = b[0] - a[0], v = b[2] - a[2], w = c[0] - a[0], t = c[2] - a[2];
    const area = v * w - u * t;
    if (area < 1e-8) return;
    const s = (w * (z - a[2]) - t * (x - a[0])) / area;
    const r = (v * (x - a[0]) - u * (z - a[2])) / area;
    if (s >= 0 && r >= 0 && s + r <= 1) top = Math.max(top, a[1] + s * (b[1] - a[1]) + r * (c[1] - a[1]));
  }
  kitaFaces(rings, (a, b, c, d) => {
    sample(a, b, c);
    sample(a, c, d);
  });
  return top;
}
