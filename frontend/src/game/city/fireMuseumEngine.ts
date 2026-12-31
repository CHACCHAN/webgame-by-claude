// A parked pump appliance seen from the street. The proportions
// follow the metropolitan 6.23 × 2.29 × 2.76 m example. The bodywork
// and equipment are original, with no maker, crest or identifier.
// There is no traffic object, light source or animation here.
import { PUMP_FLOOR } from './fireMuseumLot';
import type { HouseOut } from './houses';
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import { bar, disc, pipe, rounded } from './shapes';
import type { Plane } from './shops';

const red = paint('#c82d26', STUFF.paint), shade = paint('#8e211d', STUFF.paint);
const rubber = paint('#232527', STUFF.concrete), axle = paint('#313234', STUFF.metal);
const silver = paint('#bcbec1', STUFF.metal), grey = paint('#777a7b', STUFF.metal);
const chalk = paint('#dddacb', STUFF.paint), ink = paint('#1f2226', STUFF.metal);
const glass = paint('#293843', STUFF.glass), visor = paint('#1c2936', STUFF.glass);
const stop = paint('#c31c15', STUFF.glass), indicator = paint('#e59529', STUFF.glass);
const head = paint('#dadada', STUFF.glass), hose = paint('#e3c585', STUFF.worn);
const slab = paint('#878884', STUFF.concrete), wall = paint('#6a6d68', STUFF.paint);
const bulb = paint('#dcddcf', STUFF.tube), yellow = paint('#c49c3b', STUFF.paint);
const nose = 2.64, bed = PUMP_FLOOR.flat;

function pump(s: Solids, f: Plane, mid: number, near: boolean) {
  // x transverse, v towards the rear, y above the level part of the floor.
  const p = (x: number, v: number, y: number) => f.p(mid + x, bed + y, -nose - v);
  function box(x: number, v: number, y: number, h: number, w: number, l: number, c: Paint, mask = 63) {
    f.box(s, mid + x - w / 2, mid + x + w / 2, bed + y, bed + h, -nose - v - l / 2, -nose - v + l / 2, c, mask);
  }
  function shell(v: number, y: number, h: number, w: number, l: number, r: number, c: Paint) {
    const [x, y0, z] = p(0, v, y);
    rounded(s, x, z, y0, f.zero + bed + h, w, l, f.rx, f.rz, r, c, r * .58);
  }
  if (!near) {
    box(0, 1.38, .29, 1.38, 2.28, 2.66, red);
    box(0, 1.44, 1.38, 2.26, 2.18, 2.44, glass);
    box(0, 1.48, 2.26, 2.55, 2.14, 2.42, red);
    box(0, 4.44, .37, 2.35, 2.29, 3.55, shade);
    box(0, .036, .76, 1.044, 1.71, .071, silver);
    return;
  }

  // Twin cab on a ladder frame. Leave the arches clear of the tyres.
  box(0, 3.14, .34, .79, 1.46, 5.89, axle);
  box(0, 1.43, .82, 1.33, 2.18, 2.56, red);
  box(0, .455, .39, .839, 2.19, .572, red);
  box(0, 2.211, .39, .839, 2.19, .981, red);
  shell(1.47, .827, 1.376, 2.253, 2.674, .093, red);
  shell(1.53, 2.236, 2.418, 2.222, 2.534, .11, red);
  box(0, 2.73, 1.33, 2.245, 2.167, .088, shade);

  // Slightly bowed, raked windscreen. The narrow rubber lip and
  // darker band across the top follow the same curve.
  const wind = (x: number, h: number, step = 0) => p(x, .133 + (h - 1.32) * .161 + .074 * x * x - step, h);
  for (let i = 0; i < 12; i++) {
    const u = -1.06 + 2.12 * i / 12, v = -1.06 + 2.12 * (i + 1) / 12;
    for (const [lo, hi, c] of [[1.31, 1.402, rubber], [1.402, 2.142, glass], [2.142, 2.224, visor], [2.224, 2.25, rubber]] as const) {
      s.quad(wind(u, lo), wind(v, lo), wind(v, hi), wind(u, hi), c);
    }
  }
  for (const x of [-.58, .43]) {
    bar(s, wind(x, 1.354, .034), wind(x + .24, 1.485, .036), .018, .013, 6, rubber);
    bar(s, wind(x - .15, 1.436, .034), wind(x + .577, 1.536, .034), .017, .017, 6, ink);
  }

  // Bumper, lower intake, blank plate. The lens faces use glass
  // even at night: these are parked, with the lights off.
  shell(.164, .317, .588, 2.29, .292, .066, silver);
  box(0, .128, .274, .343, 2.21, .191, ink);
  box(0, .026, .39, .562, 1.363, .044, rubber);
  box(0, .014, .351, .57, .393, .028, chalk);
  box(0, .128, .627, 1.106, 1.289, .056, ink);
  for (let i = 0; i < 5; i++) {
    const h = .654 + i * .101;
    box(0, .092, h, h + .03, 1.272, .048, i === 2 ? silver : grey, 59);
  }
  box(0, .118, 1.158, 1.232, 2.087, .042, chalk, 59);
  box(0, .111, 1.124, 1.143, 2.09, .049, hose, 59);
  // Unlit roof bar and the speaker louvres between the covers.
  shell(.716, 2.41, 2.492, 1.962, .421, .054, ink);
  shell(.716, 2.492, 2.713, 1.931, .408, .092, stop);
  box(0, .621, 2.484, 2.718, .641, .282, grey);
  for (let i = 0; i < 4; i++) box(0, .469, 2.516 + i * .047, 2.54 + i * .047, .547, .027, ink, 8);

  // Equipment lockers with two rolled hose lengths on their rack.
  box(0, 4.475, .83, 2.33, 2.29, 3.415, shade);
  box(0, 3.48, .46, .83, 2.254, 1.394, grey);
  box(0, 5.697, .46, .83, 2.254, .945, grey);
  box(0, 6.12, .329, .51, 2.28, .22, silver);
  box(0, 4.494, 2.33, 2.386, 2.21, 3.291, grey);
  for (const x of [-.42, .42]) {
    bar(s, p(x, 2.95, 2.558), p(x, 6.015, 2.558), .152, .152, 9, hose);
    disc(s, ...p(x, 2.95, 2.558), f.nx, f.nz, .152, s.sides(9), grey);
    disc(s, ...p(x, 2.946, 2.558), f.nx, f.nz, .097, s.sides(9), ink);
  }
  for (const v of [3.15, 5.86]) box(0, v, 2.678, 2.76, 1.643, .086, grey);

  for (const side of [-1, 1]) {
    const x = (width: number) => side * width;
    box(x(.856), .126, .661, .999, .385, .085, silver);
    box(x(.817), .069, .702, .952, .232, .044, head);
    box(x(.991), .077, .698, .96, .086, .041, indicator);
    box(x(.857), .027, .396, .548, .249, .036, head);
    // Two doors per side. Close the three-dimensional corner all
    // the way from the raked glass to the side window.
    const left = wind(x(1.06), 1.302), right = wind(x(1.06), 2.26);
    const a = p(x(1.102), .514, 1.302), b = p(x(1.102), .605, 2.26);
    if (side > 0) s.quad(left, a, b, right, red);
    else s.quad(a, left, right, b, red);
    box(x(1.064), 1.651, 1.306, 2.249, .067, 2.17, glass);
    for (const v of [.582, 1.584, 2.675]) box(x(1.082), v, 1.334, 2.249, .081, .115, red);
    box(x(1.101), 1.601, 1.143, 1.231, .069, 2.6, chalk);
    box(x(1.102), 1.589, .849, 1.129, .069, .02, shade);
    for (const v of [1.338, 2.47]) box(x(1.125), v, 1.274, 1.329, .051, .19, rubber);
    box(x(1.079), 2.122, .344, .431, .244, .769, silver);
    box(x(1.074), 2.124, .447, .778, .174, .719, shade);
    // Mirror bracket and casing.
    pipe(s, [p(x(1.07), .486, 2.148), p(x(1.292), .234, 2.203), p(x(1.32), .065, 2.091)], .028, 6, ink);
    box(x(1.32), .046, 1.692, 2.115, .178, .146, rubber);
    box(x(1.32), .121, 1.72, 2.089, .15, .013, glass, 4);
    for (const v of [1.226, 4.698]) {
      // A multiple of four puts a tread vertex exactly on the slab.
      // The plain mesh reduces a nominal 18 to 12 sectors.
      const centre = .394, wheel = s.sides(16) === 16 ? 16 : 18;
      bar(s, p(x(.724), v, centre), p(x(1.083), v, centre), .394, .394, wheel, rubber);
      const circle = (w: number, r: number, c: Paint) =>
        disc(s, ...p(x(w), v, centre), x(f.rx), x(f.rz), r, s.sides(wheel), c);
      circle(1.083, .394, rubber);
      circle(1.088, .232, silver);
      circle(1.096, .175, axle);
      circle(1.104, .1, grey);
      for (let i = 0; i < 6; i++) {
        const t = i * Math.PI / 3;
        disc(s, ...p(x(1.112), v + .136 * Math.cos(t), centre + .136 * Math.sin(t)),
          x(f.rx), x(f.rz), .019, 5, silver);
      }
      // Mudguard following the tyre, with its return along the axle.
      for (let i = 0; i < 9; i++) {
        const arch = (k: number, w: number, r: number): V3 => {
          const a = Math.PI * k / 9;
          return p(x(w), v + Math.cos(a) * r, centre + Math.sin(a) * r);
        };
        const j = side > 0 ? i + 1 : i, k = side > 0 ? i : i + 1;
        s.quad(arch(j, 1.135, .423), arch(k, 1.135, .423), arch(k, 1.135, .489), arch(j, 1.135, .489), red);
        s.quad(arch(k, 1.135, .423), arch(j, 1.135, .423), arch(j, .736, .423), arch(k, .736, .423), rubber);
      }
    }
    // Compartment handles, couplings and the step below the hose taps.
    for (const v of [3.497, 5.118]) {
      box(x(1.145), v, 1.072, 2.205, .024, 1.383, grey);
      for (let i = 0; i < 9; i++) box(x(1.154), v, 1.18 + i * .114, 1.2 + i * .114, .027, 1.354, silver, side > 0 ? 1 : 2);
      box(x(1.169), v, 1.114, 1.163, .044, .373, ink);
    }
    box(x(1.123), 3.475, .349, .422, .228, 1.373, silver);
    for (const v of [3.136, 3.763]) {
      bar(s, p(x(1.111), v, .681), p(x(1.23), v, .681), .138, .119, 9, silver);
      disc(s, ...p(x(1.23), v, .681), x(f.rx), x(f.rz), .119, s.sides(9), ink);
    }
  }
}

// Only the middle roller is open. Its sloped apron meets a level
// vehicle floor behind the original surveyed wall. The wall remains
// the collision limit, with no route to spawn or walk in this bay.
export function openBay(out: HouseOut, f: Plane, a: number, b: number, near: boolean) {
  const s = out.solids, mid = (a + b) / 2, back = -PUMP_FLOOR.depth, top = 4.93;
  const run = -PUMP_FLOOR.run, lip = -1.9, rise = PUMP_FLOOR.lip;
  const at = (u: number, z: number, y: number) => f.p(u, y, z);
  s.quad(at(a, lip, rise), at(b, lip, rise), at(b, run, bed), at(a, run, bed), slab);
  s.quad(at(a, run, bed), at(b, run, bed), at(b, back, bed), at(a, back, bed), slab);
  s.quad(at(a, back, bed), at(b, back, bed), at(b, back, top), at(a, back, top), wall);
  s.quad(at(a, back, top), at(b, back, top), at(b, lip, top), at(a, lip, top), wall);
  for (const [u, lo, hi] of [[a, lip, back], [b, back, lip]]) {
    s.quad(at(u, lo, .15), at(u, hi, .15), at(u, hi, top), at(u, lo, top), wall);
  }
  pump(s, f, mid, near);
  if (!near) return;

  const lights = out.street?.tall ?? s;
  // Narrow stop line and two guide stripes beneath the spare hose rack.
  for (const [u, d] of [[a, 1], [b, -1]]) {
    const x = u + .87 * d;
    f.box(s, x - .046, x + .046, bed, bed + .007, back, run, yellow, 16);
    f.box(s, u - .064, u + .064, .38, 1.36, back, lip, grey);
    for (const v of [-3.12, -5.67, -8.24]) {
      f.box(s, u - .092, u + .092, 1.36, top, v - .087, v + .087, slab);
      f.box(s, u - .1, u + .1, 1.67, 1.826, v - .101, v + .101, red);
    }
    const c = u + .71 * d;
    f.box(s, c - .122, c + .122, top - .133, top, -7.91, -3.29, silver);
    for (const v of [-7.75, -5.51]) {
      f.box(lights, c - .072, c + .072, top - .163, top - .131, v, v + 1.947, bulb, 43);
    }
  }
  f.box(s, a + .22, b - .22, bed, bed + .009, -9.269, -9.165, chalk, 16);
  f.box(s, a, b, 4.533, top, lip - .129, lip + .023, silver, 59);
  for (let i = 0; i < 4; i++) {
    const h = 4.59 + i * .089;
    f.box(s, a, b, h, h + .019, lip + .017, lip + .034, grey, 8);
  }
  for (const u of [a + .038, b - .038]) {
    f.box(s, u - .038, u + .038, rise, top, lip, lip + .127, axle);
  }
  // A high band of diffused glazing across the rear wall.
  f.box(s, a + .39, b - .39, 2.57, 4.23, back, back + .069, grey);
  for (let i = 0; i < 5; i++) {
    const u = a + .451 + .834 * i;
    f.box(s, u, u + .724, 2.641, 4.159, back + .069, back + .082, glass, 8);
  }
}
