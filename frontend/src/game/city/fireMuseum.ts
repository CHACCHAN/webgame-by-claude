// 四谷消防署・消防博物館. Thirteen roof polygons in the survey,
// several shared edges ending midway along their neighbours. Heights
// below are relative to the survey datum of 34.30 m, not the road.
import type { Building } from './format';
import { FRONT, HAS } from './fronts';
import { PANE, frontRoom } from './glazing';
import { pack565, type HouseOut } from './houses';
import { ears, paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import { bar } from './shapes';
import { Plane, glow } from './shops';
import { HALL } from './signs';
import { FIRE_DOORS as DOORS, MUSEUM, landing, type FireDoor } from './fireMuseumLot';
import { openBay } from './fireMuseumEngine';
import { museumName } from './fireMuseumName';
import { addExhibit, addTruss } from './fireMuseumDisplay';

const ash = paint('#99968e', STUFF.stone), limestone = paint('#b8b4a9', STUFF.tile);
const jamb = paint('#79776e', STUFF.stone), dark = paint('#44423c', STUFF.stone);
const line = paint('#68645d', STUFF.concrete), joint = paint('#514e49', STUFF.concrete);
const sill = paint('#b5b7b8', STUFF.metal), steel = paint('#898d91', STUFF.metal);
const trim = paint('#494c4e', STUFF.metal), bronze = paint('#4d4940', STUFF.metal);
const slot = paint('#232729', STUFF.metal), black = paint('#15191b', STUFF.concrete);
const glass = paint('#2e3c49', STUFF.glass);
const gold = paint('#bc8d47', STUFF.metal), lens = paint('#f4ebcf', STUFF.tube);
const deck = paint('#8d8e88', STUFF.membrane);

function edge(p: number[], k: number, zero: number) {
  const j = (2 * k + 2) % p.length;
  const a = p[k * 2], b = p[k * 2 + 1], c = p[j], d = p[j + 1];
  return new Plane(a, b, c, d, zero, Math.hypot(a - c, b - d));
}

function face(s: Solids, f: Plane, a: number, b: number, y: number, h: number, c: Paint, d = 0) {
  s.quad(f.p(a, y, d), f.p(b, y, d), f.p(b, h, d), f.p(a, h, d), c);
}

// Return to the glass, including the ceiling and sill of the niche.
function reveal(s: Solids, f: Plane, a: number, b: number, y: number, h: number, d: number, c = jamb) {
  s.quad(f.p(a, y, 0), f.p(a, y, d), f.p(a, h, d), f.p(a, h, 0), c);
  s.quad(f.p(b, y, d), f.p(b, y, 0), f.p(b, h, 0), f.p(b, h, d), c);
  s.quad(f.p(a, y, 0), f.p(b, y, 0), f.p(b, y, d), f.p(a, y, d), c);
  s.quad(f.p(a, h, d), f.p(b, h, d), f.p(b, h, 0), f.p(a, h, 0), c);
}

function clad(s: Solids, f: Plane, a: number, b: number, y: number, h: number, close: boolean, c = ash) {
  if (h - y < .001 || b - a < .001) return;
  face(s, f, a, b, y, h, c);
  if (!close) return;
  const rows = Math.max(1, Math.round((h - y) / 1.74)), cols = Math.max(1, Math.round((b - a) / 2.2));
  for (let j = 1; j < rows; j++) {
    const t = y + j * (h - y) / rows;
    face(s, f, a, b, t - .012, t + .012, line, .012);
  }
  for (let i = 1; i < cols; i++) {
    const t = a + i * (b - a) / cols;
    face(s, f, t - .012, t + .012, y, h, line, .014);
  }
}

// A band uses the existing room shader even when its outline bends.
// Use the same seed across adjacent lights of a single curved strip.
function pane(o: HouseOut, f: Plane, a: number, b: number, y: number, h: number,
  d: number, bays: number, seed: number, lively = false) {
  o.walls.add(f.x(b, d), f.z(b, d), f.x(a, d), f.z(a, d), f.zero + y, f.zero + h, f.zero + h,
    f.zero + y - 3.98, 0, b - a, { front: FRONT.curtain, seed, bays, storeys: 2, ground: 3.4,
      storey: h - y + 1.13, has: lively ? HAS.lively : 0, colour: pack565(lively ? '#628395' : '#354756'), age: 1 });
}

function glazed(o: HouseOut, f: Plane, a: number, b: number, y: number, h: number,
  near: boolean, bays: number, rows: number, depth: number, lit = false) {
  const s = o.solids, seed = Math.round(77 * f.L + y * 67 + 135 * a) & 4095;
  reveal(s, f, a, b, y, h, -depth, dark);
  if (near) {
    pane(o, f, a, b, y, h, -depth, bays, seed, lit);
    for (let i = 0; i <= bays; i++) {
      const t = a + .035 + (b - a - .07) * i / bays;
      f.box(s, t - .035, t + .035, y, h, -depth, .02 - depth / 2, sill, 11);
    }
    for (let i = 0; i <= rows; i++) {
      const t = y + .044 + (h - y - .088) * i / rows;
      f.box(s, a, b, t - .044, t + .044, -depth, .031 - depth / 2, steel, 56);
    }
  } else face(s, f, a, b, y, h, glass, -depth);
}

// The raised granite courses come out in front of the entrance,
// the oblique joints remaining separate from the joints above them.
function pier(s: Solids, f: Plane, a: number, b: number, near: boolean) {
  face(s, f, a, b, -1.2, 5.5, near ? joint : jamb);
  if (!near) return;
  for (let i = 0; i < 11; i++) {
    const y = 5.5 - .5 * (i + 1);
    f.box(s, a, b, y + .023, y + .491, 0, .065, i % 3 ? ash : jamb, 59);
  }
}

// Interpolate each apron from the measured street lip to its door.
// Let the jamb sides follow the same breakpoints. Without the return
// at the lip the gable appears to hover above the lower corner.
function apron(s: Solids, f: Plane, door: FireDoor | undefined, a: number, b: number, h: number, d: number) {
  const rows = landing(door, a, b);
  for (let i = 1; i < rows.length; i++) {
    const [u, y, l] = rows[i - 1], [v, z, r] = rows[i];
    s.quad(f.p(u, -1.2, 0), f.p(v, -1.2, 0), f.p(v, z, 0), f.p(u, y, 0), jamb);
    s.quad(f.p(u, y, 0), f.p(v, z, 0), f.p(v, r, d), f.p(u, l, d), jamb);
  }
  const [, lo, left] = rows[0], [, hi, right] = rows[rows.length - 1];
  s.quad(f.p(a, lo, 0), f.p(a, left, d), f.p(a, h, d), f.p(a, h, 0), dark);
  s.quad(f.p(b, right, d), f.p(b, hi, 0), f.p(b, h, 0), f.p(b, h, d), dark);
  s.quad(f.p(a, h, d), f.p(b, h, d), f.p(b, h, 0), f.p(a, h, 0), dark);
}

function entry(o: HouseOut, f: Plane, door: FireDoor, a: number, b: number, h: number, near: boolean, inset = false) {
  const s = o.solids, { u, width: w, sill: y, depth } = door, d = -depth, front = door === MUSEUM;
  if (!inset) apron(s, f, door, a, b, h, d);
  if (!near) return face(s, f, a, b, y, h, glass, d);
  const seed = Math.floor(57 * u + f.L * 11), room = front ? HALL.entry : door === DOORS.stair ? HALL.stair : HALL.stone;
  const light = front ? .72 : .28;
  o.walls.pane(f.p(a, y, d), f.p(b, y, d), f.p(b, h, d), f.p(a, h, d), [0, 0, b - a, h - y],
    b - a, h - y, seed, room, PANE.hall, light, [u - a, w, 0]);
  frontRoom(o.walls, f, a, y, d, b - a, h - y, seed, room, light, { u, w });
  glow(o.glows, f, (a + b) / 2, (b - a) / 2, (y + h) / 2, d + .04, [1, .93, .82],
    (h - y) * (b - a) * .16 * light, (h - y) / 2, light, 0);
  const bars = [a + .05, u - w / 2, u + w / 2, b - .05];
  if (front) bars.push((a + u - w / 2) / 2, (b + u + w / 2) / 2);
  for (const j of bars) f.box(s, j - .046, j + .046, y, h, d, d + .107, bronze, 11);
  for (const t of [y + .04, y + 2.25, h - .06]) f.box(s, a, b, t - .04, t + .04, d, d + .118, steel, 56);
  for (const j of [u - .095, u + .095]) {
    f.box(o.low, j - .022, j + .022, y + .84, y + 1.44, d + .08, d + .158, sill, 63);
  }
  if (!inset) f.box(o.street?.tall ?? s, u - .57, u + .57, h - .041, h - .014, d * .57, d * .57 + .07, lens, 43);
}

// Cut a tall slot around the glazed entrance. Above the doors a
// bronze gable casts a wedge of shadow into the recess.
function museum(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, m = f.L / 2;
  for (const [a, b] of [[0, .72], [f.L - .72, f.L]]) pier(s, f, a, b, near);
  entry(o, f, MUSEUM, .72, f.L - .72, 3.4, near);
  face(s, f, .72, f.L - .72, 3.4, 5.5, slot, -1.36);
  s.quad(f.p(.72, 3.4, 0), f.p(.72, 3.4, -1.36), f.p(.72, 5.5, -1.36), f.p(.72, 5.5, 0), jamb);
  s.quad(f.p(f.L - .72, 3.4, -1.36), f.p(f.L - .72, 3.4, 0), f.p(f.L - .72, 5.5, 0), f.p(f.L - .72, 5.5, -1.36), jamb);
  for (const [a, b] of [[0, m - .35], [m + .35, f.L]]) clad(s, f, a, b, 5.5, 10.9, near);
  face(s, f, m - .35, m + .35, 5.5, 10.9, slot, -.38);
  reveal(s, f, m - .35, m + .35, 5.5, 10.9, -.38);
  f.box(s, 0, f.L, 10.78, 10.92, -.38, .11, limestone, 59);
  // A slightly deeper centre and a drip edge in front of the stone.
  const at = (u: number) => 7.52 - 2.09 * Math.abs(u - m) / m;
  const end = .41;
  s.tri(f.p(0, 5.38, end), f.p(f.L, 5.38, end), f.p(m, 7.47, end), glass);
  f.box(s, 0, f.L, 5.28, 5.46, -1.36, end + .09, bronze, 63);
  for (const [a, b] of [[0, m], [m, f.L]]) {
    const l = at(a), r = at(b);
    s.quad(f.p(a, l, end + .08), f.p(b, r, end + .08), f.p(b, r, -.03), f.p(a, l, -.03), steel);
    s.quad(f.p(a, l - .13, end + .08), f.p(b, r - .13, end + .08), f.p(b, r, end + .08), f.p(a, l, end + .08), bronze);
    s.quad(f.p(a, l - .13, -.03), f.p(b, r - .13, -.03), f.p(b, r - .13, end + .08), f.p(a, l - .13, end + .08), bronze);
  }
  if (!near) return;
  museumName(s, f, true);
  // Ribbed wall of the lobby above the tall glazing. Keep its narrow
  // headlight behind the outside beam and frame the two end returns.
  const rib = paint('#977e5d', STUFF.paint);
  f.box(s, .72, f.L - .72, 3.39, 3.54, -1.37, -.032, steel, 59);
  face(s, f, .73, f.L - .73, 3.54, 5.28, glass, -1.315);
  for (let j = 0; j < 18; j++) {
    const u = .81 + .121 * j;
    f.box(s, u, u + .053, 3.54, 5.27, -1.312, -1.213, rib, 11);
  }
  for (const u of [3.01, 4.57, 5.68]) f.box(s, u - .039, u + .039, 3.53, 5.27, -1.31, -1.207, sill, 11);
  f.box(s, .72, f.L - .72, 5.191, 5.238, -1.31, -1.178, steel, 59);
  for (let j = 1; j < 10; j++) {
    const u = f.L * j / 10;
    f.box(s, u - .021, u + .021, 5.46, at(u) - .1, end, end + .041, bronze, 11);
  }
  for (const j of [1.42, 2.94, 4.64, 6.16]) {
    f.box(o.street?.tall ?? s, j - .113, j + .113, 5.239, 5.281, -.85, -.64, lens, 43);
    f.box(s, j - .12, j + .12, 10.92, 11.21, -.17, -.02, limestone, 31);
  }
}

// The equipment bays face Gaien-higashi-dori. The public approaches
// are in the two outer doors. The roller at the middle bay is raised.
function bay(o: HouseOut, f: Plane, a: number, b: number, door: FireDoor | undefined, near: boolean) {
  const s = o.solids, d = -1.9, top = 4.93;
  face(s, f, a, b, top, 5.5, trim);
  apron(s, f, door, a, b, top, d);
  if (near) {
    f.box(o.street?.tall ?? s, a + .8, b - .8, top - .064, top - .01, -.86, -.76, lens, 43);
    f.box(s, a, b, 4.89, 4.98, -.5, .108, slot, 59);
  }
  if (!door) return openBay(o, f, a, b, near);
  const y = door.sill;
  if (!near) return face(s, f, a, b, y, top, slot, d);
  const lower = y + 2.46;
  for (const [p, q] of [[a, door.u - 1.04], [door.u + 1.04, b]]) {
    face(s, f, p, q, y, lower, trim, d);
    for (let row = 1; row < 19; row++) {
      const t = y + row * .13;
      face(s, f, p, q, t - .014, t, steel, d + .02);
    }
  }
  entry(o, f, door, door.u - 1.04, door.u + 1.04, lower, true, true);
  face(s, f, a, b, lower, lower + .58, glass, d);
  face(s, f, a, b, lower + .58, top, trim, d);
  for (let i = 0; i <= 5; i++) {
    const u = a + (b - a) * i / 5;
    f.box(s, u - .046, u + .046, lower, lower + .58, d, d + .095, steel, 11);
  }
  for (let i = 0; i < 12; i++) {
    const h = lower + .58 + i * .131;
    face(s, f, a, b, h - .018, h, steel, d + .02);
  }
  for (const j of [a + .035, b - .035]) f.box(s, j - .035, j + .035, y, top, d + .1, d + .24, bronze);
}

// Short red covers with a curved face and metal end plates. They are
// dark in the reference. No signal index or flashing light is added.
function bayLens(s: Solids, f: Plane, u: number) {
  const t = 4.631, red = paint('#932326', STUFF.glass);
  f.box(s, u - .191, u + .191, t - .117, t + .117, .062, .083, trim);
  for (const x of [u - .173, u + .173]) f.box(s, x - .015, x + .015, t - .094, t + .094, .08, .113, steel);
  const point = (w: number, j: number) => f.p(u + w, t - .087 * Math.cos(Math.PI * j / 7), .081 + .037 * Math.sin(Math.PI * j / 7));
  for (let i = 0; i < 7; i++) s.quad(point(-.159, i), point(.159, i), point(.159, i + 1), point(-.159, i + 1), red);
  face(s, f, u - .07, u + .07, 4.84, 4.98, sill, .074);
}

function ground(o: HouseOut, f: Plane, wall: number, near: boolean) {
  const s = o.solids;
  if (!wall) return museum(o, f, near);
  if (wall === 1) {
    let start = 0;
    for (const [a, b, d] of [
      [1.38, 6.42, DOORS.west], [7.98, 12.86, null], [14.68, 19.62, DOORS.lobby],
      [21.32, 25.98, DOORS.hall], [26.96, 31.98, DOORS.shop],
    ] as const) {
      pier(s, f, start, a, near);
      if (d) entry(o, f, d, a, b, 5.38, near);
      else {
        face(s, f, a, b, -1.2, .85, jamb);
        glazed(o, f, a, b, .85, 5.38, near, 4, 3, 1.24);
      }
      f.box(s, a, b, 5.36, 5.5, -.43, .12, trim, 59);
      if (near) {
        const u = (a + start) / 2;
        f.box(s, u - .265, u + .265, 5.31, 5.48, .024, .191, trim, 59);
        f.box(o.street?.tall ?? s, u - .21, u + .21, 5.324, 5.439, .126, .196, lens, 40);
      }
      start = b;
    }
    pier(s, f, start, f.L, near);
    if (near) {
      museumName(s, f, false);
      // Return the curved metal head of the south entrance into its
      // transom. The short strips pick up the pool of light outside.
      const head = (t: number) => 3.65 + .54 * Math.sin(Math.PI * t);
      for (let i = 0; i < 16; i++) {
        const p = i / 16, q = (i + 1) / 16, a = 28.16 + 2.63 * p, b = 28.16 + 2.63 * q;
        s.quad(f.p(a, 3.57, -1), f.p(b, 3.57, -1), f.p(b, head(q), -1), f.p(a, head(p), -1), sill);
        s.quad(f.p(a, head(p), -1), f.p(b, head(q), -1), f.p(b, head(q), -1.24), f.p(a, head(p), -1.24), steel);
      }
      f.box(s, 26.96, 31.98, 3.45, 3.63, -1.24, -.978, steel, 59);
    }
  } else if (wall === 10) {
    let start = 0;
    for (const [a, b, door] of [[.68, 5.6, DOORS.pump], [6.43, 11.38, undefined],
      [12.21, 17.14, DOORS.yard]] as const) {
      pier(s, f, start, a, near);
      bay(o, f, a, b, door, near);
      start = b;
    }
    pier(s, f, start, f.L, near);
    if (near) for (const u of [.342, 6.015, 11.797, 17.51]) bayLens(s, f, u);
    f.box(s, 0, f.L, 5.19, 5.51, -.08, .156, steel, 59);
    face(s, f, 0, f.L, 5.26, 5.33, trim, .17);
  } else if (wall === 15) {
    entry(o, f, DOORS.stair, .09, f.L - .09, 4.78, near);
    for (const [a, b] of [[0, .09], [f.L - .09, f.L]]) face(s, f, a, b, -1.2, 4.78, trim);
    face(s, f, 0, f.L, 4.78, 5.5, bronze);
  } else clad(s, f, 0, f.L, -1.2, 5.5, near, wall > 10 ? jamb : ash);
  // Shoulder between two surveys. The upper outline differs slightly
  // from the collision ring. Fold over it on both sides to close it.
  f.box(s, 0, f.L, 5.49, 5.59, -.23, .09, wall === 10 ? trim : jamb, 59);
}

function gallery(o: HouseOut, f: Plane, wing: boolean) {
  const s = o.solids;
  clad(s, f, 0, f.L, 5.5, 6.37, true, jamb);
  const n = wing ? 3 : 2;
  const step = f.L / n;
  for (let i = 0; i < n; i++) {
    const left = step * i, a = left + 1.04, b = left + step - 1.04;
    clad(s, f, left, a, 6.37, 9.41, true);
    glazed(o, f, a, b, 6.37, 9.41, true, 4, 3, .19);
    clad(s, f, b, left + step, 6.37, 9.41, true);
  }
  clad(s, f, 0, f.L, 9.41, 10.88, true);
  for (const t of [6.32, 9.41, 10.76]) face(s, f, 0, f.L, t, t + .032, line, .021);
}

function westWing(o: HouseOut, f: Plane) {
  const s = o.solids;
  gallery(o, f, true);
  clad(s, f, 0, f.L, 10.88, 12.17, true);
  const a = 4.07, b = 11.72, j = 15.36;
  clad(s, f, 0, j, 12.17, 14.05, true);
  reveal(s, f, j, f.L, 12.17, 14.05, -1.55, dark);
  face(s, f, j, f.L, 12.17, 14.05, black, -1.55);
  clad(s, f, 0, a, 14.05, 17.58, true);
  clad(s, f, b, j, 14.05, 17.58, true);
  clad(s, f, j, f.L, 14.05, 16.02, true);
  reveal(s, f, j, f.L, 16.02, 17.58, -1.55, dark);
  face(s, f, j, f.L, 16.02, 17.58, black, -1.55);
  reveal(s, f, a, b, 14.05, 17.58, -3.56, dark);
  face(s, f, a, b, 14.05, 17.58, black, -3.56);
  // Curved stair drum visible behind the wide opening.
  const x = (a + b) / 2;
  s.tube(f.x(x, -3.35), f.z(x, -3.35), f.zero + 14.03, f.zero + 17.61, 3.04, 3.04, 34, ash, false);
  clad(s, f, 0, f.L, 17.58, 19.1, true);
  f.box(s, 0, f.L, 18.98, 19.14, -.28, .066, limestone, 59);
}

function engineRoof(o: HouseOut, f: Plane) {
  const s = o.solids;
  clad(s, f, 0, f.L, 5.5, 6.28, true, jamb);
  clad(s, f, 0, 1.21, 6.28, 9.23, true);
  glazed(o, f, 1.21, 9.28, 6.28, 9.23, true, 7, 3, .33, true);
  clad(s, f, 9.28, 11.32, 6.28, 9.23, true);
  reveal(s, f, 11.32, f.L, 6.28, 9.23, -.97, dark);
  face(s, f, 11.32, f.L, 6.28, 9.23, black, -.97);
  for (const u of [12.51, 14.31, 16.11]) f.box(s, u - .14, u + .14, 5.5, 10.83, -.54, .21, steel, 59);
  clad(s, f, 0, f.L, 9.23, 11, true);
  f.box(s, 0, f.L, 10.78, 11.02, -.37, .114, trim, 59);
  // Slim painted frame for the poles, behind the top of the big
  // opening. The three outer uprights sit directly above the bays.
  for (const u of [9.17, 12.64, 16.16]) f.box(s, u - .074, u + .074, 11, 13.13, -.46, -.29, trim, 31);
  f.box(s, 9.1, 16.24, 12.978, 13.147, -.48, -.25, trim, 63);
  for (const u of [10.49, 12.63, 14.73]) {
    s.tube(f.x(u, -.72), f.z(u, -.72), f.zero + 11, f.zero + 13.28, .053, .038, 8, steel);
    f.box(s, u - .055, u + .055, 13.06, 13.125, -.724, -.406, trim);
  }
  // A planted strip set back from the edge.
  f.box(s, .63, 10.82, 10.95, 11.3, -1.72, -.52, jamb, 31);
  f.box(s, .73, 10.72, 11.28, 11.8, -1.62, -.63, paint('#48552b', STUFF.leaf), 31);
  for (let i = 0; i < 14; i++) {
    const u = 1.1 + i * .71, p = paint(i % 3 ? '#486033' : '#5c703c', STUFF.leaf);
    s.tube(f.x(u, -1.11), f.z(u, -1.11), f.zero + 11.28, f.zero + 11.8 + Math.sin(i * 8) * .15, .58, .36, 6, p);
  }
}

// The narrow, dark insets in the lower three rows are half the
// width of the windows on the floors above. They sit in openings
// of the same size, with a second step back in the stonework.
function shaft(o: HouseOut, f: Plane, bottom: number) {
  const s = o.solids, wide = f.L > 11;
  const centres = wide ? [2.12, 4.41, f.L - 4.41, f.L - 2.12] : [1.87, f.L - 1.87];
  let from = bottom;
  for (let j = 0; j < 6; j++) {
    const lo = 11.74 + 3.91 * j, hi = lo + 1.32;
    if (lo < from) continue;
    clad(s, f, 0, f.L, from, lo, true);
    let left = 0;
    for (const u of centres) {
      const a = u - .581, b = u + .581;
      clad(s, f, left, a, lo, hi, true);
      if (j < 3) {
        reveal(s, f, a, b, lo, hi, -.11, dark);
        face(s, f, a, b, lo, hi, jamb, -.11);
        face(s, f, u - .229, u + .229, lo + .32, hi - .32, trim, -.072);
        for (let i = 0; i < 5; i++) {
          const k = lo + .4 + i * .126;
          face(s, f, u - .209, u + .209, k, k + .024, slot, -.05);
        }
      } else glazed(o, f, a, b, lo, hi, true, 1, 1, .148, (j + Math.round(u)) % 3 === 0);
      left = b;
    }
    clad(s, f, left, f.L, lo, hi, true);
    face(s, f, 0, f.L, lo - .48, lo - .45, line, .018);
    from = hi;
  }
  clad(s, f, 0, f.L, from, 33.53, true);
}

// The upper two floors have a curved bay behind a rectangular opening.
// Keep the exposed floor and ceiling visible all the way to the glass.
function bows(o: HouseOut, f: Plane) {
  const s = o.solids, a = 1.03, b = f.L - a, wide = f.L > 11, slices = wide ? 12 : 6;
  let low = 33.53;
  for (const [lo, hi] of [[33.62, 36.23], [37.25, 39.98]]) {
    clad(s, f, 0, f.L, low, lo, true, limestone);
    for (const [start, end] of [[0, a], [b, f.L]]) face(s, f, start, end, lo, hi, limestone);
    const depth = (t: number) => -.22 - (wide ? 1.65 : .68) * (t * 2 - 1) ** 2;
    reveal(s, f, a, b, lo, hi, depth(0), dark);
    for (let i = 0; i < slices; i++) {
      const j = i / slices, k = (i + 1) / slices, p = a + (b - a) * j, q = a + (b - a) * k;
      const u = depth(j), v = depth(k), len = Math.hypot(q - p, v - u);
      const light = new Plane(f.x(q, v), f.z(q, v), f.x(p, u), f.z(p, u), f.zero, len);
      pane(o, light, 0, len, lo, hi, 0, 1, Math.round(lo * 31), true);
      light.box(s, 0, .043, lo, hi, 0, .077, trim, 11);
      for (const t of [lo + .12, lo + 1.01, lo + 1.91]) {
        light.box(s, -.01, len + .01, t - .037, t + .037, 0, .08, steel, 56);
      }
    }
    low = hi;
  }
  clad(s, f, 0, f.L, low, 41.6, true, limestone);
  f.box(s, 0, f.L, 41.45, 41.65, -.32, .072, sill, 59);
}

// The concrete drums behind the projecting fins narrow the silhouette
// at each corner. The front one has three slit windows in every row.
function turret(o: HouseOut, f: Plane, bottom: number, opening: boolean, badge: boolean) {
  const s = o.solids;
  clad(s, f, 0, f.L, bottom, 33.53, true, jamb);
  if (opening) for (const h of [24.62, 28.53, 32.44]) {
    const w = Math.min(.62, f.L - .088), a = (f.L - w) / 2;
    face(s, f, a - .043, f.L - a + .043, h - .71, h + .71, steel, .028);
    face(s, f, a, f.L - a, h - .66, h + .66, glass, .044);
    for (const u of [a, f.L - a]) f.box(s, u - .023, u + .023, h - 3.27, h + .7, 0, .072, steel, 11);
  }
  if (badge) {
    const u = .08;
    // A small gilt disc, without the department's insignia.
    bar(s, f.p(u, 19.94, -.02), f.p(u, 19.94, .14), .4, .38, 12, bronze);
    const p = f.p(u, 19.94, .142);
    for (let k = 0; k < 12; k++) {
      const polar = (t: number) => f.p(u + .38 * Math.cos(t), 19.94 + .38 * Math.sin(t), .139);
      s.tri(p, polar(k * Math.PI / 6), polar((k + 1) * Math.PI / 6), gold);
    }
  }
  face(s, f, 0, f.L, 33.53, 41.6, glass);
  for (const h of [33.53, 34.86, 35.73, 36.35, 36.9, 37.25, 38.31, 39.33, 40, 41.19]) {
    const thick = h === 36.35 || h > 40;
    f.box(s, -.02, f.L + .02, h, h + (thick ? .41 : .066), 0, .077, thick ? trim : steel, 59);
  }
}

function slotWindows(o: HouseOut, f: Plane, base: number) {
  const s = o.solids;
  let from = base;
  for (const h of [11.68, 15.59, 19.5, 23.41, 27.32, 31.23, 34.35, 37.71]) {
    if (h < from) continue;
    clad(s, f, 0, f.L, from, h, true, jamb);
    const a = f.L * .19;
    for (const [p, q] of [[0, a], [f.L - a, f.L]]) face(s, f, p, q, h, h + 2.16, jamb);
    glazed(o, f, a, f.L - a, h, h + 2.16, true, 2, 2, .25);
    from = h + 2.16;
  }
  clad(s, f, 0, f.L, from, 41.6, true, jamb);
}

// The two cores are higher than the adjacent wings. Start each wall
// at the neighbour's roof or at the top of the street frontage. A
// zero skips an internal edge. The little northern penthouse slopes.
const rise = [
  [], [],
  [0, 0, 0, 0, 0, 5.5, 5.5, 5.5, 5.5, 16.9, 16.9, 15.4, 0, 0],
  [0, 0, 0, 5.5], [], [0, 0, 14, 0, 0, 0, 0, 0, 0, 5.5, 0, 0, 0],
  [11, 11, 5.5, 10.9, 10.9, 10.9, 10.9, 10.9, 0, 0, 0, 0, 0, 0, 0, 0, 11, 11, 11],
  [5.5, 11, 11, 0],
  [0, 0, 0, 0, 15.4, 11, 11, 0, 0, 0, 0, 0, 0, 10.9, 5.5, 19.1, 0],
  [0, 0, 5.5, 5.5, 5.5, 5.5, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 19.1, 19.1, 19.1, 19.1, 19.1, 5.5, 15.4, 15.4, 15.4, 15.4, 15.4, 0, 0, 0],
  [0, 5.5, 5.5, 0], [0, 15.4, 15.4, 15.4],
];

function upper(o: HouseOut, f: Plane, r: number, i: number, base: number, h: number) {
  const s = o.solids;
  if (r === 2 && i === 5) return westWing(o, f);
  if (r === 9 && i === 4) return engineRoof(o, f);
  if (r === 6 || r === 8 || r === 10) {
    if (r === 8 && (i === 5 || i === 14) || r === 6 && i === 2 || r === 10 && i === 9) {
      if (base === 5.5) gallery(o, f, false);
      shaft(o, f, Math.max(base, 10.88));
      return bows(o, f);
    }
    if (r === 8 || r === 6 && (i === 1 || i === 3) || r === 10 && (i === 8 || i === 10))
      return slotWindows(o, f, base);
    return turret(o, f, base, r === 6 && i >= 4 && i <= 7 && i !== 5, r === 6 && i === 6);
  }
  clad(s, f, 0, f.L, base, h, true);
  if (f.L > 5 && h - base > 3.1) {
    const count = Math.max(2, Math.round(f.L / 3.2));
    for (let i = 0; i < count; i++) {
      const u = (i + .5) * f.L / count;
      face(s, f, u - .59, u + .59, h - 2.83, h - 1.46, glass, .041);
      f.box(s, u - .64, u + .64, h - 2.87, h - 2.8, 0, .114, steel, 59);
    }
  }
}

// At sheet distance the metal mullions are subpixel. Keep the rows,
// dark recesses and skyline. Draw the same lit bands as the close
// model to avoid cutting off the upper floor lights at a tile change.
function distant(o: HouseOut, f: Plane, r: number, i: number, base: number, h: number) {
  const s = o.solids;
  face(s, f, 0, f.L, base, h, ash);
  const inset = (a: number, b: number, low: number, high: number, c = glass) =>
    face(s, f, a, b, low, high, c, .13);
  if (r === 2 && i === 5) {
    inset(4.07, 11.72, 14.05, 17.58, dark);
    for (const t of [12.17, 16.02]) inset(15.36, f.L, t, t + 1.65, black);
  }
  if (r === 9 && i === 4) inset(1.21, f.L, 6.28, 9.23);
  if (r === 2 && i === 5 || r === 8 && i === 14 || r === 6 && i === 2) {
    const n = r === 2 ? 3 : 2;
    for (let j = 0; j < n; j++) inset(f.L * j / n + 1.04, f.L * (j + 1) / n - 1.04, 6.37, 9.41);
  }
  if (h < 40) return;
  if (f.L < 6) {
    inset(0, f.L, 33.53, 41.1);
    if (f.L > 2.1) inset(.48, f.L - .48, base + .35, 33.51, dark);
    return;
  }
  const centres = f.L > 11 ? [2.12, 4.41, f.L - 4.41, f.L - 2.12] : [1.87, f.L - 1.87];
  for (let j = 0; j < 6; j++) {
    const y = 11.74 + 3.91 * j;
    if (y < base) continue;
    for (const u of centres) inset(u - .58, u + .58, y, y + 1.32, j < 3 ? jamb : glass);
  }
  for (const [lo, hi] of [[33.62, 36.23], [37.25, 39.98]])
    pane(o, f, 1.03, f.L - 1.03, lo, hi, .13, f.L > 11 ? 12 : 6, Math.round(lo * 31), true);
}

export function addFireMuseum(out: HouseOut, b: Building, P: number[], near: boolean) {
  const zero = b.base / 10, s = out.solids;
  for (let wall = 0; wall < b.walls.length; wall++) ground(out, edge(P, wall, zero), wall, near);
  for (const [r, roof] of b.roofs.entries()) {
    const p = roof.ring.map(q => q / 100);
    // The central polygon includes an open cage. Close the tower at
    // its real stone ledge and model the steel above it separately.
    const height = (i: number) => r === 8 ? 41.6 : (roof.y[i] ?? roof.y[0]) / 10;
    const at = (i: number): V3 => [p[i * 2], zero + height(i), p[i * 2 + 1]];
    const triangles = ears(p);
    for (let i = 0; i < triangles.length; i += 3) s.tri(at(triangles[i]), at(triangles[i + 2]), at(triangles[i + 1]), deck);
    for (const [i, base] of rise[r].entries()) {
      if (!base) continue;
      const f = edge(p, i, zero);
      if (r !== 12) (near ? upper : distant)(out, f, r, i, base, height(i));
      else {
        const j = (i + 1) % 4, a = at(j), q = at(i), l = f.p(0, base, 0), t = f.p(f.L, base, 0);
        if (height(i) > base) s.tri(l, t, q, jamb);
        if (height(j) > base) s.tri(l, q, a, jamb);
      }
    }
  }
  const front = edge(P, 1, zero);
  addTruss(s, front, near);
  addExhibit(s, front, near);
}
