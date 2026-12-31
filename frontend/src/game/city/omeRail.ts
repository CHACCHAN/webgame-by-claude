// Under the railway the footway has its own light. A square lantern
// at the rail and, on the wider walk, a pair on the same post.
import type { BridgeOut } from './bridges';
import { paint, STUFF, type Paint, type V3 } from './mesh';
import { X, Z, type Fence } from './omePlan';
import { bar } from './shapes';

const IRON = paint('#473e35', STUFF.metal), HAND = paint('#746655', STUFF.paint);
const FOOT = paint('#786f60', STUFF.metal), BAND = paint('#382f23', STUFF.paint);
const OPAL = paint('#eeeeda', STUFF.tube), AMBER = paint('#ffad53', STUFF.tube);
type Out = Pick<BridgeOut, 'low' | 'stops'> & { glows: number[] };

function lantern(o: Out, x: number, z: number, floor: number, dx: number, dz: number, north: boolean, warm: boolean) {
  const y = floor + 2.78, face = north ? -1 : 1;
  const box = (u: number, d: number, width: number, thick: number, h: number, rise: number, c: Paint, mask = 63) =>
    o.low.box(x + dx * u - dz * d, z + dz * u + dx * d, y + h, y + h + rise, width, thick, dx, dz, c, mask);
  o.low.tube(x, z, floor - 0.18, y - 0.17, 0.071, 0.047, 8, IRON, false);
  o.low.tube(x, z, floor - 0.18, floor + 0.25, 0.091, 0.083, 8, FOOT);
  box(0, 0, north ? 0.16 : 0.59, 0.105, -0.245, 0.095, IRON);
  const c = warm ? AMBER : OPAL;
  for (const u of north ? [0] : [-0.221, 0.221]) {
    box(u, 0, 0.36, 0.36, -0.169, 0.338, c, 47);
    for (const h of [-0.193, 0.169]) box(u, 0, 0.397, 0.397, h, 0.024, IRON);
    for (const s of [-0.178, 0.178]) for (const d of [-0.178, 0.178]) box(u + s, d, 0.027, 0.027, -0.169, 0.338, BAND, 15);
    // Give the inward pane to the light grid. The wall behind the
    // lantern receives its light even when all the street lamps are off.
    const nx = -dz * face, nz = dx * face;
    o.glows.push(x + dx * u + nx * 0.181, z + dz * u + nz * 0.181, nx, nz, 0.18, 2.78,
      4.1, warm ? 1.85 : 4.15, warm ? 0.83 : 3.58, y, 0.169, 2.28, warm ? 1.06 : 2.3, warm ? 0.48 : 1.97, 2);
  }
}

export function litRail(o: Out, x0: number, row: Fence, north: boolean) {
  const out = o.low;
  for (let i = 1; i < row.length; i++) {
    const [x, z, y] = row[i - 1], [u, v, w] = row[i];
    const l = Math.hypot(u - x, v - z), dx = (u - x) / l, dz = (v - z) / l;
    const at = (t: number, h: number): V3 => [x - x0 + t * (u - x), y + t * (w - y) + h, z - Z + t * (v - z)];
    const n = Math.ceil(l / 3.8), bays = 2 * n;
    o.stops.push(x - x0, z - Z, u - x0, v - Z, Math.min(y, w) - 0.18, Math.max(y, w) + 1.045);
    for (const h of [0.165, 0.866, 1.017]) {
      const r = h > 1 ? 0.035 : 0.024;
      bar(out, at(0, h), at(1, h), r, r, 6, h > 1 ? HAND : IRON);
    }
    for (let k = 0; k <= bays; k++) {
      const [a, b, c] = at(k / bays, 0);
      if (k === 0 && (i > 1 || (x === x0 && x0 !== X))) continue;
      if (k % 2) lantern(o, a, c, b, dx, dz, north, north && (k + i) % 5 === 0);
      else out.box(a, c, b - 0.19, b + 1.022, 0.072, 0.082, dx, dz, IRON, 15);
    }
    const m = Math.max(3, Math.ceil(l / (bays * (out.sides(8) === 8 ? 0.121 : 0.165))));
    for (let k = 1; k < m * bays; k++) if (k % m) {
      const [a, b, c] = at(k / (m * bays), 0);
      out.box(a, c, b + 0.165, b + 0.866, 0.022, 0.022, dx, dz, IRON, 15);
    }
  }
}
