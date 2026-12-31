// The two Yamate ramps leave the free-drive map here. The shutters
// are a game boundary. Fit both reveals into one headwall instead of
// superimposing two standard 9 m frames across the 10.84 m cut.
import { along, line, stripes } from './bridges';
import { SIGN, TILE, type Sheet } from './format';
import type { HouseOut } from './houses';
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { sweep } from './rims';
import { SIGNS, signUv } from './signs';
import { yamateLips } from './yamateCut';

const cast = paint('#a49e92', STUFF.concrete), edge = paint('#b4afa4', STUFF.concrete);
const shutter = paint('#929b9c', STUFF.siding), dark = paint('#434945', STUFF.metal);
const steel = paint('#a4a8a4', STUFF.galv), rail = paint('#66796c', STUFF.paint);
const seal = paint('#353837', STUFF.plaster);

// From the west wall along the shutter. A positive f projects out
// into the cut. All pieces share the axis of the transverse step.
const span = Math.hypot(10.67, 1.9), dx = 10.67 / span, dz = 1.9 / span;
const at = (u: number, f: number): [number, number] => [44.05 + u * dx + f * dz, 72.36 + u * dz - f * dx];
const v = (u: number, y: number, f: number): V3 => {
  const [x, z] = at(u, f);
  return [x, y, z];
};

function box(o: Solids, a: number, b: number, y: number, top: number, f: number, front: number, c: Paint, faces = 63) {
  o.box(...at((a + b) / 2, (f + front) / 2), y, top, b - a, front - f, dx, dz, c, faces);
}

// Same drawing and size as on the pole-mounted restrictions. The
// brackets here are bolted to the shutter, with no pole in the road.
function plate(o: HouseOut, u: number, y: number) {
  const { cell, outline, w, h } = SIGNS[SIGN.noVehicles];
  const [a, b, c, d] = signUv('R', cell);
  const points = outline.map(([i, j]) => v(u + (.5 - i) * w, y + (j - .5) * h, .263));
  o.walls.sheet(points, outline.map(([i, j]) => [a + i * (c - a), b + j * (d - b)] as const), dz, -dx);
  for (const low of [y - .14, y + .1]) box(o.low, u - .21, u + .21, low, low + .04, .19, .25, dark);
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length];
    o.low.quad([p[0] - dz * .022, p[1], p[2] + dx * .022], [q[0] - dz * .022, q[1], q[2] + dx * .022], q, p, steel);
  }
}

const underside = 32.59;
function bay(o: HouseOut, a: number, b: number, y: number, far: boolean) {
  // A dark rebate behind the curtain stays visible on both sides.
  box(o.solids, a, b, y - .21, underside, .09, .13, seal, 4);
  box(o.solids, a + .05, b - .05, y - .18, underside - .05, .145, .204, shutter, 4);
  if (far) return;
  const m = (a + b) / 2;
  plate(o, m, y + 2.1);
  const low = o.low;
  // Guides, weather strip, bottom rail and two recessed pulls.
  for (const x of [a, b - .106]) {
    box(low, x, x + .106, y - .06, underside, .13, .27, steel, 7);
    box(low, x + .032, x + .074, y - .03, underside, .27, .284, dark, 7);
  }
  box(low, a + .1, b - .1, y - .07, y + .09, .198, .24, seal);
  box(low, a + .1, b - .1, y + .09, y + .18, .198, .253, steel);
  for (const x of [m - .83, m + .83]) {
    box(low, x - .109, x + .109, y + .45, y + .521, .20, .222, dark);
    box(low, x - .112, x + .112, y + .496, y + .524, .22, .253, steel);
  }
  box(low, a, b, underside - .143, underside, .15, .36, dark);
  box(low, a, b, underside - .066, underside, .34, .395, steel);
  o.stops.push(...at(a, .225), ...at(b, .225), y - .35, underside);
}

// A continuous upstand protects the streets on both sides. Its face
// towards the cut is on the original wall. The kerb already stands
// 20 cm above the street. Keep the anchors on this strip of concrete.
function guard(o: HouseOut, pts: readonly number[], gate: boolean, far: boolean) {
  const r = line(pts), last = r.x.length - 1;
  const south = (i: number) => gate && r.z[i] !== 0;
  // The two longer posts on the headwall receive the side rails too.
  // Terminate all three bars inside those posts at the same height.
  for (const i of [0, last]) if (south(i)) {
    [r.x[i], r.z[i]] = at(i === 0 ? 0 : span, .24);
    r.y[i] = 32.955;
  }
  for (const i of [0, last]) {
    if (r.z[i] !== 0 && r.z[i] !== TILE) continue;
    // Identical joint at both tile resolutions, including the offset
    // along the slope. Keep the seam in the tile boundary plane.
    r.nx[i] = Math.sign(r.nx[i]) * Math.hypot(1, .32);
    r.nz[i] = 0;
  }
  const band = (out: Solids, a: number, b: number, low: number, high: number, c: Paint) => {
    sweep(out, r, 0, last - 1, i => [
      [b, r.y[i] + low], [b, r.y[i] + high], [a, r.y[i] + high], [a, r.y[i] + low],
    ], c, true);
  };
  band(o.solids, -.414, -.022, .08, .50, cast);
  band(o.solids, -.435, -.008, .50, .56, edge);
  if (far) return;

  // The street side is the side struck first. In the cut a wheel
  // already meets the retaining wall below.
  const side = (i: number) => [r.x[i] - .405 * r.nx[i], r.z[i] - .405 * r.nz[i]];
  for (let i = 0; i < last; i++) o.stops.push(...side(i), ...side(i + 1),
    Math.min(r.y[i], r.y[i + 1]) + .09, Math.max(r.y[i], r.y[i + 1]) + 1.475);
  band(o.low, -.417, -.41, .45, .485, dark);
  for (const h of [.835, 1.115, 1.415]) {
    const b = h > 1.4 ? .064 : .042;
    band(o.low, -.282, -.282 + b, h, h + b, rail);
    // The undersides are visible from the lower road.
    const at = (i: number, d: number): V3 => [r.x[i] + r.nx[i] * d, r.y[i] + h, r.z[i] + r.nz[i] * d];
    for (let i = 0; i < last; i++) o.low.quad(at(i, -.282), at(i + 1, -.282), at(i + 1, -.282 + b), at(i, -.282 + b), rail);
  }
  const seam = (i: number) => r.z[i] === 0 || r.z[i] === TILE;
  const a = seam(0) ? 1 : south(0) ? 1.96 : .15, b = seam(last) ? 1 : south(last) ? 1.96 : .15;
  let d = -a - b;
  for (let i = 0; i < last; i++) d += Math.hypot(r.x[i + 1] - r.x[i], r.z[i + 1] - r.z[i]);
  const step = d / Math.round(d / 2);
  for (const [x, z, y, dx, dz] of along(r, 0, last - 1, i => r.y[i], step, a)) {
    const u = x + dz * .19, v = z - dx * .19;
    o.low.box(u, v, y + .54, y + .615, .186, .202, dx, dz, steel, 31);
    o.low.box(u, v, y + .61, y + 1.473, .092, .11, dx, dz, rail, 31);
  }
}

export function yamateGate(o: HouseOut, sheet: Sheet, k: number, far = false) {
  const lips = yamateLips(sheet, k);
  if (!lips) return false;
  for (const pts of lips) guard(o, pts, k === 12, far);
  if (k === 8) return false;
  const solid = o.solids;
  const centre = 6.155;
  const piers = [[-.32, .34, 28.63], [centre - .46, centre + .46, 27.58], [span - .34, span + .32, 27.58]];
  for (const [a, b, y] of piers) {
    box(solid, a, b, y - .35, underside, -.04, .72, cast, 7);
    if (far) continue;
    stripes(o.low, ...at((a + b) / 2, .73), y + .48, dz, -dx, (b - a) / 2 - .065, 1.27, .012);
    box(o.low, a, b, y + 1.75, y + 1.8, .7, .766, edge);
    o.stops.push(...at(a, .72), ...at(b, .72), y - .42, underside);
    for (const u of [a, b]) o.stops.push(...at(u, .21), ...at(u, .72), y - .42, underside);
  }
  bay(o, .34, centre - .46, 28.65, far);
  bay(o, centre + .46, span - .34, 27.59, far);
  // The parapet and rails remain visible from the surface streets.
  box(solid, -.37, span + .37, underside, 33.44, -.42, .84, cast);
  box(solid, -.41, span + .41, 33.44, 33.525, -.47, .88, edge);
  if (far) return true;
  const low = o.low;
  box(low, -.37, span + .37, underside, underside + .064, .839, .852, dark, 4);
  for (const x of [2.09, 4.13, 6.17, 8.21, 10.25])
    box(low, x - .009, x + .009, underside + .064, 33.44, .839, .852, dark, 4);
  for (let i = 0; i <= 6; i++) {
    const u = i === 0 ? -.223 : i === 6 ? span + .223 : span * i / 6;
    box(low, u - .095, u + .095, 33.525, 33.58, .185, .395, steel);
    box(low, u - .06, u + .06, 33.578, 34.373, .213, .335, rail, 15);
  }
  for (const h of [33.79, 34.07, 34.37])
    box(low, -.265, span + .265, h, h + (h > 34.3 ? .072 : .039), .198, .239, rail);
  o.stops.push(...at(-.37, .82), ...at(span + .37, .82), underside, 33.53,
    ...at(-.37, .29), ...at(span + .37, .29), 33.53, 34.43);
  return true;
}
