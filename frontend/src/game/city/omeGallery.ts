// Gallery under the tracks north of 青梅街道. The pavement in omePassage
// drops to the east. The ceiling and its two light troughs follow it.
import type { BridgeOut } from './bridges';
import { STUFF, paint, type Paint, type V3 } from './mesh';
import { fanPrint, sculpture } from './omeCraft';
import { BANK_CORNER, galleryY } from './omePassage';
import { FOOT, SEAT, X, Z, type Gallery, type Point } from './omePlan';
import { bar } from './shapes';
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
  // At the east end the abutment (structures.ts) is inset 2 cm.
  // Close that joint where the retaining wall meets it at the bank.
  o.solids.box(BANK_CORNER[0] / 100, BANK_CORNER[1] / 100, FOOT, 35.91, 0.16, 0.13, 1, 0, CAP);
  if (!far) lintel(o, plane(sw, nw));
  for (const f of [north, south]) {
    cases(o, f, f === south, far);
    if (far) continue;
    panelling(o, f);
    lights(o, f);
  }
}

// West entrance, viewed from the crossing. The bundle of feeders
// rises to the right of the arch, with one loop back to a fitting.
function lintel(o: Out, f: Plane) {
  const a = -1.72, b = f.L + 0.76, shade = paint('#5a5248', STUFF.worn);
  const box = (u: number, v: number, y: number, h: number, d: number, e: number, c: Paint) =>
    f.box(o.low, u, v, y, y + h, d, e, c);
  box(a, b, 36.035, 0.23, -0.024, 0.106, CAP);
  box(a, b, 36.002, 0.036, -0.014, 0.11, shade);
  box(a - 0.045, a + 0.04, 35.19, 0.51, -0.024, 0.15, shade);
  for (const u of [-0.57, 0.23, 2.17, b - 0.46]) {
    box(u - 0.03, u + 0.03, 35.22, 0.62, -0.02, 0.059, shade);
    for (const y of [35.245, 35.768]) box(u - 0.057, u + 0.057, y, 0.045, 0.058, 0.085, STEEL);
  }
  const junction = b - 0.13;
  box(junction - 0.14, junction + 0.14, 35.42, 0.37, -0.012, 0.182, SEAL);
  box(junction - 0.11, junction + 0.11, 35.45, 0.31, 0.181, 0.20, GROUT);
  for (let k = 0; k < 4; k++) {
    const at = (t: number) => f.p(a + (junction - a) * t,
      35.29 + 0.08 * k + (0.235 - 0.042 * k) * t - (0.31 - 0.045 * k) * t * (1 - t), 0.079 + 0.007 * k);
    const r = k === 1 ? 0.028 : 0.019;
    for (let j = 0; j < 6; j++) bar(o.low, at(j / 6), at((j + 1) / 6), r, r, 5, SEAL);
  }
  const loop = (t: number) => f.p(f.L - 0.86 + 0.83 * t, 35.48 - 0.84 * t - 1.34 * t * (1 - t), 0.101 - t * t * 0.24);
  for (let j = 0; j < 9; j++) bar(o.low, loop(j / 9), loop((j + 1) / 9), 0.012, 0.012, 5, SEAL);
  // Access cover and narrow trunking down the street-side jamb.
  const u = f.L + 0.43;
  box(u + 0.05, u + 0.107, 32.11, 3.45, -0.01, 0.048, GROUT);
  box(u - 0.245, u + 0.245, 32.72, 1.04, -0.015, 0.118, shade);
  box(u - 0.224, u + 0.224, 32.74, 1, 0.112, 0.129, STEEL);
  box(u + 0.165, u + 0.186, 33.14, 0.118, 0.127, 0.153, SEAL);
  for (let j = 0; j < 5; j++) box(u - 0.164, u + 0.164, 33.47 + 0.03 * j, 0.015, 0.128, 0.142, GROUT);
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
