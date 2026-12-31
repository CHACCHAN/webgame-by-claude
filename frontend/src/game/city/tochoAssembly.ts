// Central pavilion of the Tokyo Metropolitan Assembly. The outer walls
// keep the vertex order of the sheet. Only the entrance under the drum
// differs from the high footprint (tochoPlan).
import type { Building } from './format';
import type { HouseOut, pack565 } from './houses';
import { Assembly, CREST, STONE as K, slab } from './tochoStone';
import { enter } from './tochoEntry';
import { courses, drum, gallery } from './tochoDrum';
import { tochoFront } from './tochoFront';
import type { V3 } from './mesh';
import { Plane } from './shops';

// The side returns rise above the common roof. Only their upper
// grille is visible between the parapet of a wing and the drum.
function flank(a: Assembly, f: Plane) {
  const { out } = a, w = f.L;
  slab(out, f, 0, w, 34, CREST, K.wall);
  if (w < 21) {
    for (let i = 0; i < 4; i++) {
      const x = w * (.22 + i * .153);
      for (const [lo, hi] of [[65.57, 67.09], [64.48, 65.11], [67.38, 68.01]])
        slab(out, f, x - .155, x + .155, lo, hi, K.bronze, .045);
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const x = w * (i + .5) / 9;
      a.pane(f, x - .97, x + .97, 64.11, 67.28, 2, i + 49, .089);
      slab(out, f, x - .97, x + .97, 65.38, 65.92, K.bronze, .116);
    }
  }
  courses(a, f, 62.94, CREST, 8);
}

export function addAssembly(out: HouseOut, b: Building, p: number[], near: boolean, code: typeof pack565) {
  const a = new Assembly(out, near, code, -1536, 1024);
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n, x = p[2 * i], z = p[2 * i + 1], X = p[2 * k], Z = p[2 * k + 1];
    if (near) out.stops.push(x, z, X, Z, b.base / 10 - 1.2, (b.base + b.height) / 10);
    const f = new Plane(x, z, X, Z, 0, Math.hypot(x - X, z - Z));
    if (i < 3 || (i >= 14 && i < 18) || i === 27) {
      slab(out, f, 0, f.L, 34, 64.12, K.wall);
    } else if (i === 18 || i === 19 || i === 25 || i === 26) flank(a, f);
  }
  enter(a);
  gallery(a);
  const west = drum(a), east = tochoFront(a);
  const point = (i: number): V3 => [p[2 * i], CREST, p[2 * i + 1]];
  // Join the two curved ends to the same outline. A patchwork of
  // rectangular caps left narrow holes above the stepped shoulders.
  for (const [v, w] of [[west[west.length - 1], point(18)], [point(27), west[0]]]) {
    const f = new Plane(v[0], v[2], w[0], w[2], 0, Math.hypot(w[0] - v[0], w[2] - v[2]));
    slab(out, f, 0, f.L, 64.12, CREST, K.wall);
  }
  a.roof([point(18), point(19), point(20), ...east, point(25), point(26), point(27), ...west], K.cap);
}
