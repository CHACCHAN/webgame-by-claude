// At the southeast corner across from Gyoen-dori. Only the outlines in
// the survey and the two fronts in the photographs are known. See
// tools/city/gyoen-crossing-fit.ts and docs/realism/gyoen-crossing.
import { USE, type Building } from './format';
import type { HouseOut, Look } from './houses';
import { STUFF, paint, type Paint, type Solids } from './mesh';
import { Plane } from './shops';

const hall = [6521, 8387, 6828, 7666, 7420, 7919, 7112, 8639];
const kiosk = [7009, 7674, 6815, 7588, 6936, 7316, 7129, 7401];
export function gyoenCrossing(corner: readonly number[] | undefined, b: Building) {
  if (corner?.[0] !== -384 || corner[1] !== 1152 || b.ring.length !== 8 || b.base !== 359
    || b.build !== 1 || b.roofs.length) return;
  if (b.use === USE.transport && b.storeys === 2 && b.height === 68
    && hall.every((v, i) => b.ring[i] === v)) return 'hall';
  if (b.use === USE.public && b.storeys === 1 && b.height === 26
    && kiosk.every((v, i) => b.ring[i] === v)) return 'kiosk';
}

// Heights from the shared 35.90 m datum. The roof rise is above the
// edge of the sheet, 43 cm beyond the surveyed side of the building.
export const crossingFront = {
  eave: 6.78, crown: 7.8, over: .43, band: 3.49, head: 6.39, bar: 4.88, sill: 3.90,
  first: 1.83, pitch: .77, wide: .56, shutter: 2.86, entry: 1.9, span: 2.8,
  boardLow: .98, boardHigh: 2.04, cap: 2.71,
} as const;

const brick = paint('#795343', STUFF.brick), strip = paint('#c1ac91', STUFF.tile);
const stone = paint('#63564b', STUFF.stone), bronze = paint('#483932', STUFF.metal);
const sheet = paint('#584940', STUFF.metal), black = paint('#2d2726', STUFF.metal);
const dark = paint('#3c4243', STUFF.glass), blind = paint('#868579', STUFF.glass);
const red = paint('#953f35', STUFF.paint), fold = paint('#712e29', STUFF.paint);
const steel = paint('#999998', STUFF.metal), zinc = paint('#b1b2af', STUFF.metal);
const grey = paint('#b6b8b8', STUFF.siding), enamel = paint('#63656a', STUFF.paint);
const paper = paint('#e5deca', STUFF.plaster);

function wall(s: Solids, f: Plane, x: number, u: number, y: number, h: number, c: Paint, d = 0) {
  s.quad(f.p(x, y, d), f.p(u, y, d), f.p(u, h, d), f.p(x, h, d), c);
}

// A cylindrical segment in the front's own frame. The front and back
// infill follow their own surveyed edges, which are not quite parallel.
function barrel(s: Solids, front: Plane, back: Plane, near: boolean) {
  const { over, crown, eave, head } = crossingFront;
  const half = front.L / 2 + over, rise = crown - eave;
  const radius = (half * half + rise * rise) / (2 * rise);
  const top = (x: number) => crown - radius + Math.sqrt(radius * radius - x * x);
  const end = .42, rear = -8.16, skin = .32;
  const n = near ? 2 * s.sides(12) : 10;
  for (let i = 0; i < n; i++) {
    const a = 2 * i / n - 1, b = 2 * (i + 1) / n - 1;
    const x = a * half + front.L / 2, u = b * half + front.L / 2;
    const y = top(a * half), h = top(b * half), p = (d: number) => front.p(x, y, d);
    s.quad(p(end), front.p(u, h, end), front.p(u, h, rear), p(rear), sheet);
    s.quad(front.p(x, y - skin, rear), front.p(u, h - skin, rear),
      front.p(u, h - skin, end), front.p(x, y - skin, end), black);
    s.quad(front.p(x, y - skin, end), front.p(u, h - skin, end), front.p(u, h, end), p(end), bronze);
    s.quad(front.p(u, h - skin, rear), front.p(x, y - skin, rear), p(rear), front.p(u, h, rear), bronze);
    if (near) {
      // Fold at the lower edge of the fascia.
      s.quad(front.p(x, y - .27, end + .012), front.p(u, h - .27, end + .012),
        front.p(u, h - .24, end + .012), front.p(x, y - .24, end + .012), black);
    }
  }
  for (const f of [front, back]) {
    const cuts = Array.from({ length: n + 1 }, (_, i) => i * f.L / n);
    if (f === front) cuts.push(1.76, 4.76), cuts.sort((a, b) => a - b);
    const join = (u: number) => f.p(u, top(u - f.L / 2) - .22, 0);
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1], b = cuts[i];
      s.quad(f.p(a, head, 0), f.p(b, head, 0), join(b), join(a), f === front && a >= 1.76 && b <= 4.76 ? strip : brick);
    }
  }
  for (const u of [-over, front.L + over]) {
    const [d, e] = u < 0 ? [rear, end] : [end, rear];
    s.quad(front.p(u, eave - skin, d), front.p(u, eave - skin, e), front.p(u, eave, e), front.p(u, eave, d), bronze);
    if (near) front.box(s, u - .04, u + .04, eave - .34, eave - .21, rear - .035, end + .035, bronze, 63);
  }
}

function window(s: Solids, f: Plane, a: number, near: boolean) {
  const { head, sill, bar, wide } = crossingFront;
  const b = a + wide;
  if (!near) return wall(s, f, a, b, sill, head, dark);
  // Thin returns, bronze frames and two distinct panes in the reveal.
  wall(s, f, a + .065, b - .065, sill + .077, bar - .064, blind, -.103);
  wall(s, f, a + .065, b - .065, bar + .064, head - .07, dark, -.103);
  f.box(s, a, a + .065, sill, head, -.11, .027, black);
  f.box(s, b - .065, b, sill, head, -.11, .027, black);
  for (const [y, h] of [[sill, sill + .077], [bar - .064, bar + .064], [head - .07, head]]) {
    f.box(s, a + .065, b - .065, y, h, -.11, .027, black, 56);
  }
  f.box(s, a - .02, b + .02, sill - .04, sill, -.01, .082, bronze);
}

function rollDoor(s: Solids, f: Plane, a: number, near: boolean) {
  const { span, shutter } = crossingFront, b = a + span;
  if (!near) return wall(s, f, a, b, -1.2, shutter, red);
  // Shallow rolled slats meet at the same points. No painted insignia.
  const n = 32, base = .13, run = (shutter - base) / n, left = a + .056, right = b - .056;
  for (let i = 0; i < n; i++) {
    const y = base + i * run, turn = y + .82 * run;
    s.quad(f.p(left, y, -.082), f.p(right, y, -.082), f.p(right, turn, -.063), f.p(left, turn, -.063), red);
    s.quad(f.p(left, turn, -.063), f.p(right, turn, -.063), f.p(right, y + run, -.082), f.p(left, y + run, -.082), fold);
  }
  f.box(s, left, right, -1.2, base, -.10, -.04, bronze, 24);
  f.box(s, a, left, -1.2, shutter, -.11, .006, stone, 11);
  f.box(s, right, b, -1.2, shutter, -.11, .006, stone, 11);
  f.box(s, a - .085, b + .085, shutter - .05, shutter + .026, -.11, .106, bronze);
}

function facade(s: Solids, f: Plane, near: boolean) {
  const { head, sill, first, pitch, wide, shutter, band, entry } = crossingFront;
  const left = 1.76, right = 4.76;
  for (const [a, b] of [[0, left], [right, f.L]]) {
    wall(s, f, a, b, -1.2, .79, stone);
    wall(s, f, a, b, .79, head, brick);
    if (near) f.box(s, a, b, .79, .87, 0, .024, bronze);
  }
  wall(s, f, left, entry, -1.2, shutter, strip);
  wall(s, f, entry + crossingFront.span, right, -1.2, shutter, strip);
  rollDoor(s, f, entry, near);
  wall(s, f, left, right, shutter, sill, strip);
  let last = left;
  for (let i = 0; i < 4; i++) {
    const a = first + i * pitch;
    wall(s, f, last, a, sill, head, strip);
    window(s, f, a, near);
    last = a + wide;
  }
  wall(s, f, last, right, sill, head, strip);
  if (near) {
    f.box(s, left - .08, right + .08, head - .032, head + .018, -.01, .113, bronze);
    f.box(s, left, right, band + .226, band + .247, -.01, .06, stone);
  }
}

// Mitre the projecting belt on the bisector of each surveyed corner.
// A box per wall would duplicate both horizontal faces at all four ends.
function belt(s: Solids, f: Plane, before: Plane, after: Plane, y: number) {
  const d = .045, h = y + .205;
  const offset = (g: Plane) => d * (f.rx * g.nx + f.rz * g.nz) / (1 + f.nx * g.nx + f.nz * g.nz);
  const a = offset(after), b = f.L + offset(before);
  wall(s, f, a, b, y, h, bronze, d);
  s.quad(f.p(a, h, d), f.p(b, h, d), f.p(f.L, h, 0), f.p(0, h, 0), bronze);
  s.quad(f.p(0, y, 0), f.p(f.L, y, 0), f.p(b, y, d), f.p(a, y, d), bronze);
}

function twoStoreys(s: Solids, sides: Plane[], near: boolean) {
  const { head, band } = crossingFront;
  for (const [i, f] of sides.entries()) {
    if (i === 1) facade(s, f, near);
    else {
      wall(s, f, 0, f.L, -1.2, .79, stone);
      wall(s, f, 0, f.L, .79, i === 3 ? head : 6.77, brick);
      if (near) f.box(s, 0, f.L, .79, .87, 0, .024, bronze);
    }
    belt(s, f, sides[(i + 3) % 4], sides[(i + 1) % 4], band);
    if (near && (i === 0 || i === 2)) {
      // Catch the eaves at both sides. Downpipes stay against the walls.
      const u = i === 0 ? f.L - .21 : .21;
      s.tube(f.x(u, .063), f.z(u, .063), f.zero, f.zero + 6.49, .047, .047, 9, bronze);
      f.box(s, u - .056, u + .056, 6.38, 6.52, .01, .44, bronze, 63);
      for (const y of [.56, 2.52, 4.27, 6.2]) f.box(s, u - .062, u + .062, y, y + .038, 0, .122, sheet);
    }
  }
  barrel(s, sides[1], sides[3], near);
}

function noticeCase(s: Solids, f: Plane, near: boolean) {
  const { boardLow: y, boardHigh: h } = crossingFront, l = .33, r = 1.71;
  f.box(s, l, r, y, h, 0, .068, black, near ? 43 : 59);
  wall(s, f, l + .092, r - .092, y + .109, h - .155, paper, .076);
  if (!near) return;
  for (const a of [l + .012, r - .061]) {
    f.box(s, a, a + .049, -1.2, y, 0, .063, bronze, 11);
    f.box(s, a, a + .049, y, h - .081, .068, .111, bronze, 11);
  }
  f.box(s, l - .018, r + .018, h - .081, h, 0, .147, black);
  f.box(s, l + .042, r - .042, y + .077, y + .108, .06, .114, bronze);
  f.box(s, r - .079, r - .043, y + .4, y + .5, .104, .129, steel);
}

function cabin(s: Solids, sides: Plane[], near: boolean) {
  const f = sides[2];
  for (const side of sides) {
    wall(s, side, 0, side.L, -1.2, .16, enamel);
    wall(s, side, 0, side.L, .16, 2.58, grey);
    if (near) {
      for (const u of [.022, side.L - .022]) side.box(s, u - .022, u + .022, .16, 2.58, 0, .018, steel);
    }
  }
  f.box(s, -.105, f.L + .105, 2.58, 2.631, -3.07, .13, enamel, 47);
  f.box(s, -.121, f.L + .121, 2.631, crossingFront.cap, -3.084, .15, zinc);
  noticeCase(s, f, near);
  if (!near) return;
  const side = sides[1];
  side.box(s, .12, 2.21, .163, 2.09, 0, .037, bronze);
  for (const u of [.18, 1.18]) {
    side.box(s, u, u + .954, .2, 2.034, .03, .061, steel);
    side.box(s, u, u + .954, 1.976, 2.043, .058, .079, zinc);
  }
  side.box(s, 1.063, 1.11, .87, 1.04, .06, .104, black);
  side.box(s, .109, 2.214, 2.083, 2.146, 0, .16, enamel);
}

export function addGyoenCrossing(out: HouseOut, kind: 'hall' | 'kiosk', P: number[], b: Building, l: Look, near: boolean) {
  const zero = b.base / 10, height = b.height / 10;
  const sides = [0, 2, 4, 6].map((i) => {
    const j = (i + 2) % 8, ax = P[i], az = P[i + 1], bx = P[j], bz = P[j + 1];
    if (near) out.stops.push(ax, az, bx, bz, zero - 1.2, zero + height);
    return new Plane(ax, az, bx, bz, zero, Math.hypot(ax - bx, az - bz));
  });
  if (kind === 'kiosk') return cabin(out.solids, sides, near);
  twoStoreys(out.solids, sides, near);
  // The hall takes its original place in the street's scatter order.
  // Only keep the two scooters off the rolling door's apron.
  if (near && out.spots) {
    const { entry, span } = crossingFront;
    out.spots.houses.push({ b, l, planes: sides, shops: sides.map(() => false), plan: null });
    out.spots.keep(sides[1], entry, entry + span, 1.4);
  }
}
