// Gallery under the tracks north of 青梅街道. The pavement in omePassage
// drops to the east. The ceiling and its two light troughs follow it.
import type { BridgeOut } from './bridges';
import { STUFF, paint, type Paint, type V3 } from './mesh';
import { fanPrint, sculpture } from './omeCraft';
import { galleryY } from './omePassage';
import { FOOT, SEAT, X, Z, type Gallery, type Point } from './omePlan';
import { Plane } from './shops';

type Out = BridgeOut & { glows: number[] };
const CAP = paint('#a19b90', STUFF.concrete), CASING = paint('#ded9c4', STUFF.paint);
const ENAMEL = paint('#dbdad0', STUFF.tile), BASE = paint('#625d53', STUFF.stone);
const STEEL = paint('#9c9d93', STUFF.metal), GROUT = paint('#827e73', STUFF.metal);
const OPAL = paint('#fdf6dd', STUFF.tube), SEAL = paint('#474644', STUFF.paint);
const PAPER = paint('#f4edd7', STUFF.paint);
const SHOULDER = 2.43, VAULT = 2.75;
const plane = ([x, z]: Point, [a, b]: Point) => new Plane(x - X, z - Z, a - X, b - Z, 0, Math.hypot(a - x, b - z));
const ground = (f: Plane, u: number) => galleryY(X + f.x(u));

export function addGallery(o: Out, [[sw, se], [, ne, nw]]: Gallery, far: boolean) {
  // Looking at the north wall, u grows eastwards. Looking across the
  // passage at the south wall it grows westwards. t always goes east.
  const north = plane(ne, nw), south = plane(sw, se);
  const cross = (t: number, d: number, h: number): V3 => {
    const u = t * north.L, v = (1 - t) * south.L;
    const x = north.x(u) * (1 - d) + south.x(v) * d, z = north.z(u) * (1 - d) + south.z(v) * d;
    return [x, galleryY(X + x) + h, z];
  };
  // A flat centre between splayed shoulders. Take the ends right to
  // the two jambs: at either mouth their x coordinates differ by over
  // half a metre.
  const profile = [[0, SHOULDER], [0.16, VAULT], [0.84, VAULT], [1, SHOULDER]];
  for (let i = 1; i < profile.length; i++) {
    const [a, h] = profile[i - 1], [b, k] = profile[i];
    const n = far ? 2 : 10;
    for (let j = 0; j < n; j++) {
      const t = j / n, v = (j + 1) / n;
      o.solids.quad(cross(t, a, h), cross(v, a, h), cross(v, b, k), cross(t, b, k), CASING);
    }
    for (const t of [0, 1]) {
      const l = cross(t, a, h), r = cross(t, b, k);
      const p: V3 = [l[0], SEAT, l[2]], q: V3 = [r[0], SEAT, r[2]];
      if (t === 0) o.solids.quad(l, r, q, p, CAP);
      else o.solids.quad(r, l, p, q, CAP);
    }
  }
  for (const f of [north, south]) {
    cases(o, f, f === south, far);
    if (far) continue;
    panelling(o, f);
    lights(o, f);
  }
}

function panelling(o: Out, f: Plane) {
  // Thin joints, the shoe of the tiling and the metal rail above it.
  const n = 30;
  for (let i = 0; i < n; i++) {
    const a = i * f.L / n, b = (i + 1) * f.L / n, y = ground(f, a), z = ground(f, b);
    const band = (h: number, k: number, d: number, c: Paint) =>
      o.low.quad(f.p(a, y + h, d), f.p(b, z + h, d), f.p(b, z + k, d), f.p(a, y + k, d), c);
    band(-0.21, 0.155, 0.014, BASE);
    band(0.155, 0.178, 0.014, STEEL);
    band(0.762, 0.771, 0.007, GROUT);
    band(1.992, 2.001, 0.007, GROUT);
    if (i) f.box(o.low, a - 0.005, a + 0.005, y + 0.178, y + 2.32, -0.004, 0.012, GROUT, 11);
  }
}

function lights(o: Out, f: Plane) {
  const n = 15;
  for (let i = 0; i < n; i++) {
    const a = i * f.L / n, b = (i + 1) * f.L / n, u = (a + b) / 2, y = ground(f, u);
    const box = (w: number, lo: number, hi: number, d: number, e: number, c: Paint, mask = 59) =>
      f.box(o.low, u - w / 2, u + w / 2, y + lo, y + hi, d, e, c, mask);
    // A shadow gap runs continuously behind the separate fittings.
    box(b - a, 2.285, 2.57, -0.005, 0.054, GROUT, 40);
    box(1.82, 2.314, 2.506, 0.046, 0.219, STEEL);
    box(1.72, 2.288, 2.476, 0.081, 0.222, SEAL);
    box(1.65, 2.276, 2.462, 0.087, 0.237, OPAL);
    o.glows.push(f.x(u, 0.238), f.z(u, 0.238), f.nx, f.nz, 0.825, 3.7,
      6.5, 6.06, 4.68, y + 2.369, 0.093, 1.43, 1.33, 1.04, 2);
  }
}

// On the side next to the road the ten deep cases are cut into the
// abutment. On the other side five shallow frames hang on the tiles.
// 120 × 90 × 85 and 120 × 85 × 8 cm (the ward's facility guide).
function cases(o: Out, f: Plane, deep: boolean, far: boolean) {
  const n = deep ? 10 : 5, w = deep ? 0.45 : 0.425;
  const tile = (a: number, b: number, lo: number, hi: number, d = 0, c = ENAMEL) =>
    o.solids.quad(f.p(a, lo, d), f.p(b, lo, d), f.p(b, hi, d), f.p(a, hi, d), c);
  if (far || !deep) tile(0, f.L, FOOT, SEAT);
  if (far) return;
  let last = 0;
  for (let j = 0; j < n; j++) {
    const u = f.L * (j + 0.5) / n, a = u - w, b = u + w;
    const y = ground(f, u) + 0.781, h = y + 1.2;
    const surround = deep ? 0.055 : 0.08;
    if (deep) {
      tile(last, a, FOOT, SEAT);
      tile(a, b, FOOT, y);
      tile(a, b, h, SEAT);
      last = b;
      const d = -0.85;
      tile(a, b, y, h, d, PAPER);
      o.solids.quad(f.p(a, y, 0), f.p(a, y, d), f.p(a, h, d), f.p(a, h, 0), CASING);
      o.solids.quad(f.p(b, y, d), f.p(b, y, 0), f.p(b, h, 0), f.p(b, h, d), CASING);
      o.solids.quad(f.p(a, y, 0), f.p(b, y, 0), f.p(b, y, d), f.p(a, y, d), STEEL);
      o.solids.quad(f.p(a, h, d), f.p(b, h, d), f.p(b, h, 0), f.p(a, h, 0), PAPER);
      // The diffuser is recessed in the soffit of the case.
      f.box(o.low, a + 0.087, b - 0.087, h - 0.054, h - 0.019, -0.47, -0.22, OPAL, 47);
      sculpture(o.low, f, u, y, j);
    } else {
      f.box(o.low, a, b, y, h, 0.024, 0.069, PAPER);
      fanPrint(o.low, f, u, y + 0.6, j);
    }
    // Brushed frame, rubber rebate, small latch and metal hinges.
    for (const x of [a, b]) {
      f.box(o.low, x - 0.033, x + 0.033, y - 0.033, h + 0.033, -0.002, surround, STEEL);
      f.box(o.low, x - 0.009, x + 0.009, y - 0.032, h + 0.032, surround, surround + 0.007, SEAL, 11);
    }
    for (const v of [y, h]) {
      f.box(o.low, a + 0.033, b - 0.033, v - 0.033, v + 0.033, -0.003, surround, STEEL, 56);
      f.box(o.low, a + 0.033, b - 0.033, v - 0.009, v + 0.009, surround, surround + 0.007, SEAL, 56);
    }
    f.box(o.low, b - 0.016, b + 0.016, y + 0.52, y + 0.596, surround + 0.006, surround + 0.025, STEEL);
    for (const v of [y + 0.13, h - 0.21])
      f.box(o.low, a - 0.022, a + 0.023, v, v + 0.08, surround + 0.007, surround + 0.021, CASING);
  }
  if (deep) tile(last, f.L, FOOT, SEAT);
}
