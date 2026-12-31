// The wedge of Shinjuku between the two branches of the Yotsuya fork.
// Readings, estimates and camera checks in docs/realism/yotsuya.
import { FRONT, HAS } from './fronts';
import { frontRoom, PANE } from './glazing';
import { pack565, type HouseOut } from './houses';
import { ears, paint, STUFF, type Paint, type Solids } from './mesh';
import { bar } from './shapes';
import { Plane, glow } from './shops';
import { HALL } from './signs';
import { YOTSUYA, type YotsuyaDoor } from './yotsuyaLot';

const panel = paint('#ccccc8', STUFF.metal), seam = paint('#878888', STUFF.metal);
const pearl = paint('#d7d7d3', STUFF.metal), rail = paint('#a8a9a6', STUFF.galv);
const truss = paint('#474b4b', STUFF.metal), coal = paint('#252a2e', STUFF.paint);
const vent = paint('#626464', STUFF.metal), brass = paint('#71634e', STUFF.metal);
const stone = paint('#b0afa7', STUFF.concrete), grey = paint('#92928e', STUFF.concrete);
const tile = paint('#b3b0a9', STUFF.tile), rubber = paint('#757775', STUFF.membrane);
const smoke = paint('#30414b', STUFF.glass), low = paint('#475d66', STUFF.glass);
const lamp = paint('#d7e4ec', STUFF.tube), olive = paint('#475a29', STUFF.leaf), tip = paint('#5a7134', STUFF.leaf);
// Cool secondary light on the landings. Keep the rear wall below
// the level of a lit lobby, and the tubes clear of their surroundings.
const reflected = paint('#242e34', STUFF.board), litCeiling = paint('#343c43', STUFF.board);
const reflectedWall = paint('#151c20', STUFF.board);
const H = 59.4, footing = -1.2;
const bulbs = (out: HouseOut) => out.street?.tall ?? out.solids;

function face(s: Solids, f: Plane, a: number, b: number, y: number, h: number, c: Paint, d = 0) {
  s.quad(f.p(a, y, d), f.p(b, y, d), f.p(b, h, d), f.p(a, h, d), c);
}

// Joints between the silver panels line up around the concrete cores.
function clad(s: Solids, f: Plane, a: number, b: number, y: number, h: number, near: boolean) {
  face(s, f, a, b, y, h, panel);
  if (!near) return;
  for (let k = 1; k < 54; k++) {
    const q = H * k / 54;
    if (q > y && q < h) face(s, f, a, b, q - .019, q + .019, seam, .032);
  }
  const n = Math.round((b - a) / 4.6);
  for (let k = 1; k < n; k++) {
    const q = a + (b - a) * k / n;
    face(s, f, q - .017, q + .017, y, h, seam, .026);
  }
}

function reveal(s: Solids, f: Plane, a: number, b: number, y: number, h: number, d: number, c: Paint) {
  s.quad(f.p(a, y, 0), f.p(a, y, d), f.p(a, h, d), f.p(a, h, 0), c);
  s.quad(f.p(b, y, d), f.p(b, y, 0), f.p(b, h, 0), f.p(b, h, d), c);
  s.quad(f.p(a, y, 0), f.p(b, y, 0), f.p(b, y, d), f.p(a, y, d), c);
  s.quad(f.p(a, h, d), f.p(b, h, d), f.p(b, h, 0), f.p(a, h, 0), c);
}

// Keep glass in the same reflection and room system as the rest of
// the street. The low and high limits crop out unwanted spandrels.
function stripe(o: HouseOut, f: Plane, a: number, b: number, y: number, h: number,
  d: number, bays: number, near: boolean, dark = false) {
  const seed = Math.round(1482 + a * 67 + f.L * 31 + y * 116) & 4095, ground = 3.4;
  o.walls.add(f.x(b, d), f.z(b, d), f.x(a, d), f.z(a, d), f.zero + y, f.zero + h, f.zero + h,
    f.zero + y - .63 - ground, 0, b - a, { front: FRONT.curtain, seed, bays, storeys: 2, ground,
      storey: h - y + 1.15, has: dark ? 0 : HAS.lively, colour: pack565(dark ? '#283944' : '#65818c'), age: 1 });
  if (!near) return;
  for (let i = 1; i < bays; i++) {
    const u = a + (b - a) * i / bays;
    face(o.solids, f, u - .026, u + .026, y, h, rail, d + .047);
  }
  const q = y + .64 * (h - y);
  f.box(o.solids, a, b, q - .03, q + .03, d, d + .071, rail, 56);
}

function storeys(o: HouseOut, f: Plane, a: number, b: number, y: number, h: number,
  count: number, bays: number, near: boolean) {
  const step = (h - y) / count, d = near ? -.48 : -.15;
  for (let i = 0; i < count; i++) {
    const lo = y + i * step, hi = lo + step;
    const lip = lo + step * .36;
    face(o.solids, f, a, b, lo, lip, panel);
    reveal(o.solids, f, a, b, lip, hi, d, grey);
    stripe(o, f, a, b, lip, hi, d, bays, near);
    if (near) f.box(o.solids, a, b, lip - .068, lip + .013, d + .018, .08, rail, 56);
  }
}

// The surveyed edge is still the limit for cars. Recess the glass and
// its handles behind that line. The worker draws the last metre of each
// walk normal to the pane, including the deeper western portico.
function door(o: HouseOut, f: Plane, p: YotsuyaDoor, a: number, b: number, h: number,
  near: boolean, office = false, common = false) {
  const s = o.solids, { u, sill: y, width: w } = p, d = -p.depth;
  if (!common) {
    face(s, f, a, b, footing, y, grey);
    reveal(s, f, a, b, y, h, d, stone);
  }
  if (!near) return face(s, f, a, b, y, h, low, d);
  const seed = Math.round(900 + 27 * u + 113 * f.L);
  const use = p === YOTSUYA.westSide ? HALL.garden : p === YOTSUYA.garage ? HALL.stone : office ? HALL.entry : HALL.stair;
  const light = office ? .72 : .22;
  o.walls.pane(f.p(a, y, d), f.p(b, y, d), f.p(b, h, d), f.p(a, h, d), [0, 0, b - a, h - y],
    b - a, h - y, seed, use, PANE.hall, light, [u - a, w, 0]);
  frontRoom(o.walls, f, a, y, d, b - a, h - y, seed, use, light, { u, w });
  glow(o.glows, f, (a + b) / 2, (b - a) / 2, (y + h) / 2, d + .04, [.94, .974, 1],
    (h - y) * (b - a) * .17 * light, (h - y) / 2, light, 0);
  for (const r of [a + .035, u - w / 2, u + w / 2, b - .035])
    f.box(s, r - .035, r + .035, y, h, d, d + .073, rail, 11);
  for (const q of [y, y + 2.21, h - .074])
    f.box(s, a, b, q, q + .074, d, d + .08, truss, 56);
  for (const v of [u - .1, u + .1]) {
    f.box(o.low, v - .018, v + .018, y + .82, y + 1.5, d + .043, d + .086, rail, 63);
  }
  f.box(bulbs(o), u - w * .43, u + w * .43, h - .053, h - .016, d * .52 - .057, d * .52, lamp, 40);
}

// Low stone beds at the northwest corner and by the north entrance.
// Most of the planting is set into the base, behind the line surveyed
// for the pavement. The stems and stones never block a doorway.
function bed(s: Solids, f: Plane, a: number, b: number, kerb: number, near: boolean) {
  const top = kerb + .84;
  if (!near) {
    face(s, f, a, b, footing, top, panel);
    return top;
  }
  face(s, f, a, b, kerb, top, grey, -.63);
  reveal(s, f, a, b, kerb, top, -.63, stone);
  f.box(s, a, b, footing, kerb, -.63, .103, stone, 27);
  const n = Math.round((b - a) / 1.04);
  const h = (i: number) => kerb + .52 + .023 * ((i * 3) % 5);
  for (let j = 0; j < n; j++) {
    const u = a + (b - a) * j / n, v = a + (b - a) * (j + 1) / n;
    const l = h(j), r = h(j + 1);
    s.quad(f.p(u, kerb, .018), f.p(v, kerb, .018), f.p(v, r, .018), f.p(u, l, .018), olive);
    s.quad(f.p(u, l, .018), f.p(v, r, .018), f.p(v, r, -.63), f.p(u, l, -.63), tip);
    if (j && j % 2 === 0) face(s, f, u - .015, u + .015, footing, kerb, seam, .119);
  }
  return top;
}

// Two tall blades flank the north windows. The middle of the upper
// storeys is open to the park through to the broad southern wall.
function north(o: HouseOut, sides: Plane[], near: boolean) {
  const s = o.solids, f = sides[7], a = 13.56, b = 26.71;
  for (const k of [4, 6, 8]) clad(s, sides[k], 0, sides[k].L, footing, H, near);
  const nw = sides[3];
  clad(s, nw, 0, nw.L, bed(s, nw, 0, nw.L, 2.49, near), H, near);
  const slot = sides[5];
  face(s, slot, 0, slot.L, footing, YOTSUYA.court.sill, grey);
  reveal(s, slot, 0, slot.L, YOTSUYA.court.sill, 31.9, -1.34, stone);
  door(o, slot, YOTSUYA.court, 0, slot.L, 5.1, near, true, true);
  for (let i = 0; i < 6; i++) {
    const step = (31.9 - 5.1) / 6, y = 5.1 + i * step;
    stripe(o, slot, 0, slot.L, y, y + step, -1.34, 6, near);
    if (i >= 3) slot.box(s, 0, slot.L, y - .45, y + .14, -1.34, -.24, stone, 56);
  }
  storeys(o, slot, 0, slot.L, 31.9, 58.1, 6, 6, near);
  face(s, slot, 0, slot.L, 58.1, H, panel);

  clad(s, f, 0, 2.18, footing, 3.54, near);
  door(o, f, YOTSUYA.east, 2.18, 4.64, 3.54, near);
  clad(s, f, 4.64, a, bed(s, f, 4.64, a, 1.14, near), 3.54, near);
  clad(s, f, 0, a, 3.54, H, near);
  for (let j = 0; j < 12; j++) {
    const y = 5.54 + 4.4 * j, w = j === 8 || j === 11 ? 5.48 : 3.55;
    face(s, f, 9.88 - w, 9.88, y, y + .99, vent, .028);
    if (near) for (const k of [.25, .5, .75])
      face(s, f, 9.88 - w, 9.88, y + k, y + k + .054, truss, .047);
  }
  door(o, f, YOTSUYA.north, a, 18.26, 5.72, near);
  door(o, f, YOTSUYA.northSide, 18.26, b, 5.72, near, true);
  for (const u of [a, 18.26, b]) f.box(s, u - .18, u + .18, footing, 5.78, -.8, .063, stone);
  storeys(o, f, a, b, 5.72, 32.6, 6, 6, near);
  storeys(o, f, a, b, 46.8, 58.1, 3, 6, near);
  face(s, f, a, b, 58.1, H, panel);
  clad(s, f, b, 30.13, footing, 4.78, near);
  door(o, f, YOTSUYA.service, 30.13, 32.51, 4.78, near);
  clad(s, f, 32.51, 36.82, footing, 4.78, near);
  door(o, f, YOTSUYA.goods, 36.82, 40.04, 4.78, near);
  clad(s, f, 40.04, f.L, footing, 4.78, near);
  clad(s, f, b, f.L, 4.78, H, near);
}

// The western fire escape and the projecting white box sit behind a
// continuous line of guard screens, except where that box cuts them.
function west(o: HouseOut, sides: Plane[], near: boolean) {
  const s = o.solids, [south, hall, corner] = sides;
  const f = new Plane(south.ax, south.az, corner.bx, corner.bz, south.zero,
    Math.hypot(south.ax - corner.bx, south.az - corner.bz));
  const roof = 12.32;
  // The survey follows three gentle bends in the ground floor. The
  // gallery above is straight. The soffit covers the joint.
  const top = bed(s, corner, 0, corner.L, 2.49, near);
  clad(s, corner, 0, corner.L, top, roof, near);
  s.tri(corner.p(1.78, top, .048), corner.p(corner.L, top, .048), corner.p(corner.L, roof, .048), stone);
  if (near) {
    corner.box(s, 6.68, 7.58, 3.52, 4.19, .046, .098, truss);
    for (const u of [7.99, 8.17]) face(s, corner, u - .034, u + .034, top, 11.48, rail, .076);
  }
  face(s, hall, 0, hall.L, footing, 2.19, grey);
  reveal(s, hall, 0, hall.L, 2.19, roof - .02, -2.48, stone);
  door(o, hall, YOTSUYA.westSide, 0, 2.69, 5.29, near, true, true);
  door(o, hall, YOTSUYA.west, 2.69, 6.84, 5.29, near, true, true);
  face(s, hall, 6.84, hall.L, 2.19, 5.29, stone, -2.48);
  hall.box(s, .025, .44, footing, roof, -1.34, -.41, stone, 15);
  for (const u of [7.43, 13.52]) hall.box(s, u - .41, u + .41, footing, roof, -1.34, -.41, stone, 15);
  for (let i = 0; i < 2; i++) stripe(o, hall, 0, hall.L, 5.29 + i * 3.515, 8.805 + i * 3.515, -2.48, 7, near);
  if (near) {
    // Lights in the soffit, fluted frames, paving and the first
    // two visible landings on the southern side of the atrium.
    for (let i = 0; i < 6; i++) for (const d of [-1.85, -.62])
      hall.box(bulbs(o), 1.22 + 2.25 * i, 1.41 + 2.25 * i, roof - .058, roof, d - .092, d + .092, lamp, 43);
    for (let i = 1; i < 6; i++) {
      const y = 5.29 + i * 7.03 / 6;
      hall.box(s, 0, hall.L, y - .04, y + .04, -2.47, -2.32, rail, 56);
    }
    for (let i = 1; i < 14; i++) face(s, hall, i - .018, i + .018, 5.29, roof, rail, -2.4);
    for (const y of [5.33, 8.85]) {
      hall.box(s, 8.51, hall.L, y - .48, y, -2.47, -1.23, stone, 59);
      hall.box(s, 8.51, hall.L, y, y + .25, -1.38, -1.3, rail, 27);
      hall.box(s, 8.51, hall.L, y + 1.09, y + 1.16, -1.38, -1.3, rail, 59);
      for (let i = 0; i < 16; i++) {
        const u = 8.55 + .34 * i;
        face(s, hall, u - .019, u + .019, y + .25, y + 1.09, rail, -1.34);
      }
      hall.box(bulbs(o), 9.47, 12.29, y - .57, y - .49, -1.78, -1.67, lamp, 40);
      for (const u of [8.59, 11.21, 13.44]) hall.box(s, u - .085, u + .085, y - .7, y - .48, -2.49, -1.24, truss, 43);
    }
    // Recessed directory case, letter boxes and contrasting stone at
    // the foot of the stairs. Keep them clear of the two sliding doors.
    hall.box(s, 7.68, 13.19, 2.19, 2.41, -2.47, -2.31, seam);
    hall.box(s, 8.24, 9.94, 2.89, 4.44, -2.49, -2.31, truss);
    for (const u of [8.33, 9.11]) {
      face(s, hall, u, u + .72, 2.98, 4.35, pearl, -2.29);
      face(s, hall, u, u + .72, 4.18, 4.35, low, -2.27);
      for (let j = 0; j < 4; j++) {
        const y = 3.24 + .22 * j;
        face(s, hall, u + .08, u + .47 + .05 * (j % 3), y, y + .036, vent, -2.26);
      }
    }
    hall.box(s, 10.48, 12.69, 2.19, 3.45, -2.51, -2.07, rail);
    for (let i = 0; i < 4; i++) {
      const u = 10.57 + .52 * i;
      face(s, hall, u, u + .42, 3.23, 3.29, truss, -2.05);
    }
    hall.box(s, 0, .55, 2.19, 4.01, -.55, -.12, grey, 27);
    face(s, hall, .05, .5, 2.59, 3.91, brass, -.106);
  }
  clad(s, south, 0, 2.44, footing, roof, near);
  door(o, south, YOTSUYA.delivery, 2.44, 6.22, 5.04, near);
  clad(s, south, 2.44, 6.22, 5.04, roof, near);
  face(s, south, 6.22, south.L, footing, roof, grey);
  if (near) for (let i = 0; i < 7; i++) face(s, south, 6.22, south.L, 2.49 + i * 1.43, 3.83 + i * 1.43, seam, .033);

  clad(s, f, 0, 5.26, roof, H, near);
  reveal(s, f, 5.26, f.L, roof, H, -2.8, stone);
  face(s, f, 5.26, 23.63, roof, H, grey, -2.8);
  face(s, f, 23.63, f.L, roof, H, coal, -2.8);
  f.box(s, 5.37, 14.73, 35.15, 42.72, -2.81, .78, panel, 59);
  f.box(s, 14.73, 23.71, 35.15, 42.72, -2.81, .29, pearl, 59);
  if (near) for (const u of [8.49, 11.61, 17.75, 20.75])
    face(s, f, u - .025, u + .025, 35.15, 42.72, seam, u < 14 ? .81 : .32);
  for (const u of [5.38, 14.68, 23.72, 33.38, f.L - .23]) f.box(s, u - .16, u + .16, roof, H, -1.98, -.48, truss, 15);
  for (let i = 0; i < 12; i++) {
    const y = roof + i * 4.14, h = Math.min(H, y + 1.91);
    const spans = i === 6 || i === 7 ? [[23.77, f.L]] : i === 5 || i === 8 ? [[5.26, 14.74], [23.77, f.L]] : [[5.26, f.L]];
    for (const [a, b] of spans) {
      if (!near) {
        face(s, f, a, b, y, h, panel);
        continue;
      }
      f.box(s, a, b, y, y + .26, -2.82, -.13, truss, 59);
      f.box(s, a, b, y, h, -.12, .058, rail, 59);
      face(s, f, a, b, y + .92, y + .975, truss, .082);
      for (let v = a; v < b - 1; v += 4.62) {
        const end = Math.min(b, v + 4.62);
        face(s, f, end - .03, end, y, h, vent, .089);
        // Diagonal bracing under the suspended gallery.
        s.quad(f.p(v, y - .67, -.34), f.p(end, y - .08, -.34), f.p(end, y + .04, -.34), f.p(v, y - .55, -.34), truss);
      }
    }
    if (near && i < 11) {
      const a = 25.44, b = 33.5, d = -.73;
      const p = i % 2 ? b : a, q = i % 2 ? a : b;
      bar(s, f.p(p, y + .3, d), f.p(q, y + 4.14, d), .22, .22, 4, truss);
      bar(s, f.p(p, y + 1.32, d), f.p(q, y + 5.16, d), .056, .056, 4, rail);
    }
  }
}

// A view right through the building, trimmed by a bridge at the
// back. Its reveals join the two non-parallel elevations directly.
function court(o: HouseOut, n: Plane, s: Plane, near: boolean) {
  const q = o.solids, a = 13.56, b = 26.71, l = 46.79, r = 62.18;
  const lo = 32.6, hi = 46.8;
  q.quad(n.p(a, lo, 0), s.p(r, lo, 0), s.p(r, hi, 0), n.p(a, hi, 0), stone);
  q.quad(s.p(l, lo, 0), n.p(b, lo, 0), n.p(b, hi, 0), s.p(l, hi, 0), stone);
  q.quad(n.p(a, lo, 0), n.p(b, lo, 0), s.p(l, lo, 0), s.p(r, lo, 0), tile);
  q.quad(s.p(r, hi, 0), s.p(l, hi, 0), n.p(b, hi, 0), n.p(a, hi, 0), grey);
  n.box(q, a - 1, b + 3, 38.84, 40.06, -6.7, -4.3, panel, 60);
  if (!near) return;
  n.box(q, a - 1, b + 3, 40.06, 41.13, -4.49, -4.41, rail, 28);
  n.box(q, a - 1, b + 3, 40.06, 41.13, -6.64, -6.56, rail, 28);
  for (const u of [l, r]) s.box(q, u - .23, u + .23, lo - .16, hi + .16, -.34, .16, pearl);
  for (const y of [lo, hi]) s.box(q, l, r, y - .13, y + .13, -.35, .15, pearl);
  for (let i = 0; i < 6; i++) {
    const u = l + 1.82 + i * 1.72;
    s.box(q, u - .79, u + .79, lo, lo + .56, -1.41, -.6, grey, 31);
    s.box(q, u - .73, u + .74, lo + .56, lo + 1.16 + .13 * (i % 3), -1.35, -.66, olive, 31);
  }
  s.box(q, l, r, lo + 1.28, lo + 1.37, -.36, -.29, rail, 63);
  for (let i = 0; i < 9; i++) {
    const u = l + .14 + i * (r - l - .28) / 8;
    s.box(q, u - .035, u + .035, lo, lo + 1.28, -.36, -.29, rail, 15);
  }
}

function south(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, a = 6.42, b = 76.81, corner = 26.39;
  // In the southwestern corner the galleries turn onto the rear.
  face(s, f, 0, a, footing, H, truss);
  face(s, f, a, corner, footing, 23.74, smoke);
  for (let i = 0; i < 12; i++) {
    const y = 7.49 + i * 4.58;
    const to = i < 4 ? corner : a;
    if (near) f.box(s, 0, to, y, Math.min(H, y + 1.88), -.03, .16, rail, 59);
    else face(s, f, 0, to, y, Math.min(H, y + 1.88), rail, .025);
  }
  face(s, f, corner, b, footing, 3.47, grey);
  for (let i = 0; i < 6; i++) {
    const step = (23.74 - 3.47) / 6, y = 3.47 + i * step;
    stripe(o, f, corner, b, y, y + step, 0, 18, near, i < 4);
  }
  // The spandrels in the hall level form a continuous dark belt,
  // interrupted by the large opening and the smaller rooms beside it.
  for (const [x, z] of [[a, 46.79], [62.18, b]]) {
    face(s, f, x, z, 32.6, 46.8, smoke);
    if (near) for (let i = 0; i <= 9; i++) {
      const y = 32.6 + i * 14.2 / 9;
      f.box(s, x, z, y - .048, y + .048, 0, .16, rail, 56);
    }
  }
  if (near) {
    f.box(s, 62.51, b, 36.45, 37.91, 0, .14, panel);
    f.box(s, 62.51, b, 32.6, 36.46, 0, .071, low);
  }
  for (const [y, h, count] of [[23.74, 32.6, 2], [46.8, H, 3]]) {
    const step = (h - y) / count;
    for (let i = 0; i < count; i++) stripe(o, f, a, b, y + i * step, y + (i + 1) * step, 0, 22, near);
  }
  face(s, f, 34.2, 46.47, 51.63, 53.01, coal, .09);
  if (near) {
    for (const y of [51.63, 53.01]) f.box(s, 34.14, 46.53, y - .12, y + .12, .09, .26, pearl, 56);
    for (const u of [34.18, 38.23, 42.34, 46.47]) f.box(s, u - .08, u + .08, 51.62, 53.01, .09, .19, panel, 11);
    for (const u of [a, b]) f.box(s, u - .18, u + .18, 6.41, H, 0, .26, pearl);
  }
  for (let i = 1; i <= 26; i++) {
    const y = i * 2.2;
    if (y > 32.6 && y < 46.8) continue;
    const x = i < 11 ? corner : a;
    // Below a lorry's roof keep the sill and the lower rail behind
    // the same clearance line as the kerbs on the street elevations.
    if (near) f.box(s, x, b, y - .069, y + .069, 0, i <= 2 ? .11 : .31, i < 11 ? rail : pearl, 56);
    else face(s, f, x, b, y - .11, y + .11, panel, .055);
  }
}

// Two return flights per storey. On the two lowest flights a driver
// can see individual treads between the landing and the next screen.
function flight(o: HouseOut, f: Plane, a: number, b: number, y: number, h: number, d: number, steps: boolean) {
  const s = o.solids, sign = Math.sign(b - a), sides = steps ? 4 : 3;
  const p = (u: number, z: number, side: number) => f.p(u, z, d + sign * side);
  const n = steps ? 12 : 1;
  for (let k = 0; k < n; k++) {
    const u = a + (b - a) * k / n, v = a + (b - a) * (k + 1) / n;
    const lo = y + (h - y) * k / n, hi = y + (h - y) * (k + 1) / n;
    const q = steps ? hi : lo;
    s.quad(p(u, q, .64), p(v, hi, .64), p(v, hi, -.64), p(u, q, -.64), rail);
    if (steps) s.quad(p(u, lo, -.64), p(u, lo, .64), p(u, hi, .64), p(u, hi, -.64), truss);
  }
  bulbs(o).quad(p(a, y - .09, -.64), p(b, h - .09, -.64), p(b, h - .09, .64), p(a, y - .09, .64), reflected);
  for (const side of [-.64, .64]) {
    bar(s, p(a, y, side), p(b, h, side), .115, .115, sides, truss);
    bar(s, p(a, y + 1, side), p(b, h + 1, side), .039, .039, sides, rail);
    if (!steps) {
      // Up high only the outer face of each rail is legible.
      const half = .028 * Math.sign(sign * side);
      for (const t of [.08, .92]) {
        const u = a + (b - a) * t, v = y + (h - y) * t;
        face(s, f, u - half, u + half, v, v + 1, rail, d + sign * side);
      }
      continue;
    }
    for (let k = 1; k < n; k += 2) {
      const x = a + (b - a) * k / n, z = y + (h - y) * k / n;
      bar(s, p(x, z, side), p(x, z + 1, side), .024, .024, 3, rail);
    }
  }
}

// Cross sections in the garage plane. The first 1.22 m follow
// the pavement up by 9 cm, clearing the ridge under the building.
// The far end slopes gently down to the shutter.
export const RAMP = Array.from({ length: 8 }, (_, i) => {
  const t = i / 7;
  return { shift: Math.max(0, t - .25) ** 2 * 2.7, d: -4.28 * t,
    y: .588 + .045 * Math.min(i, 2) - .034 * Math.max(0, i - 5) };
});

// The ramp curves to the right beneath the bottom flight. Keep the
// bend inside the surveyed wall. A closed grille ends the view at
// its far jamb. Its public edge remains a vehicle stop.
function garage(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, a = 6.09, b = 10.38, y = RAMP[0].y, h = 3.57, n = RAMP.length - 1, d = RAMP[n].d;
  door(o, f, YOTSUYA.stair, 4.12, a, h - .02, near);
  door(o, f, YOTSUYA.garage, b, 12.54, h - .02, near);
  face(s, f, 12.54, f.L, footing, h, stone);
  face(s, f, a, b, footing, y, grey);
  // Leave the first section straight so the bend clears the two
  // recessed doors. The lane marks follow the same cross-sections.
  const p = (u: number, q: number, i: number) => f.p(u + RAMP[i].shift, q === h ? h : RAMP[i].y + q - y, RAMP[i].d);
  for (let t = 0; t < n; t++) {
    const v = t + 1;
    s.quad(p(a, y, t), p(a, y, v), p(a, h, v), p(a, h, t), grey);
    s.quad(p(b, y, v), p(b, y, t), p(b, h, t), p(b, h, v), stone);
    s.quad(p(a, y, t), p(b, y, t), p(b, y, v), p(a, y, v), tile);
    if (!near) continue;
    for (const u of [a + .48, b - .48]) {
      const q = y + .016;
      o.low.quad(p(u - .044, q, t), p(u + .044, q, t), p(u + .044, q, v), p(u - .044, q, v), panel);
    }
    o.low.quad(p(a + .04, y, t), p(a + .04, y, v), p(a + .04, y + .23, v), p(a + .04, y + .23, t), truss);
  }
  s.quad(p(a, y, n), p(b, y, n), p(b, h, n), p(a, h, n), coal);
  f.box(s, 4.12, f.L, h, h + .17, d, 0, grey, 43);
  face(s, f, 4.12, f.L, h, 6.23, grey, d);
  reveal(s, f, 4.12, f.L, h + .17, 6.21, d, grey);
  if (!near) return;
  for (let i = 0; i < 14; i++) {
    const z = .68 + i * .195;
    face(o.low, f, a + 1.54, b + 1.49, z, z + .14, vent, d + .04);
  }
  f.box(s, a + 1.49, b + 1.53, 3.28, h, d + .01, d + .53, truss, 59);
  f.box(bulbs(o), a + .98, b - .98, h - .1, h - .03, -1.02, -.91, lamp, 40);
  f.box(bulbs(o), a + 1.73, b - .23, h - .1, h - .03, -3.24, -3.13, lamp, 40);
  glow(o.glows, f, 8.26, 1.15, h - .1, -.91, [.75, .91, 1], 1.34);
  f.box(s, a, a + .48, 2.91, h, -2.11, -2.04, truss, 15);
  f.box(s, a + .2, a + 1.18, 2.79, 3.04, -2.05, -1.97, paint('#d4ac52', STUFF.paint));
  f.box(s, a + .2, a + .55, 3.06, 3.53, -2.05, -1.98, truss);
  face(bulbs(o), f, a + .31, a + .44, 3.28, 3.41, paint('#76d8c5', STUFF.tube), -1.959);
  for (const u of [a, b]) f.box(s, u - .083, u + .083, y, h, -1.18, -.046, stone, 11);
  flight(o, f, 4.7, 10.65, h + .17, 6.38, -1.82, true);
  f.box(s, 10.65, 12.51, 6.14, 6.38, -2.57, -.44, truss, 63);
  for (const u of [4.63, 7.77, 11.21])
    f.box(s, u - .1, u + .1, 5.88, 6.23, d, -.15, truss, 43);
}

// The service gate and the long stone marker stand between the
// ramp and the planted east corner. No inscription or borrowed art.
function marker(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, d = -1.58;
  face(s, f, 0, 4.12, footing, 1.03, stone);
  face(s, f, 0, 4.12, 1.03, 6.23, grey, d);
  reveal(s, f, 0, 4.12, 1.03, 6.19, d, grey);
  if (!near) return;
  for (const u of [.45, 3.59]) bar(s, f.p(u, 1.03, -.87), f.p(u, 6.23, -.87), .16, .16, 8, truss);
  f.box(s, .44, 3.91, 1.03, 2.87, -1.37, -1.21, panel);
  for (let i = 0; i < 10; i++) {
    const u = .44 + .38 * i;
    face(o.low, f, u, u + .027, 1.03, 3.41, rail, -1.17);
  }
  f.box(s, 2.02, 4.08, footing, 1.09, -.66, .05, tile);
  f.box(s, 2.26, 3.69, 1.09, 4.48, -.62, -.11, grey, 15);
  s.quad(f.p(2.26, 4.48, -.11), f.p(3.69, 4.48, -.11), f.p(3.47, 5.17, -.16), f.p(2.59, 4.91, -.16), grey);
  s.quad(f.p(3.69, 4.48, -.11), f.p(3.69, 4.48, -.62), f.p(3.47, 5.17, -.53), f.p(3.47, 5.17, -.16), grey);
  s.quad(f.p(3.69, 4.48, -.62), f.p(2.26, 4.48, -.62), f.p(2.59, 4.91, -.53), f.p(3.47, 5.17, -.53), grey);
  s.quad(f.p(2.26, 4.48, -.62), f.p(2.26, 4.48, -.11), f.p(2.59, 4.91, -.16), f.p(2.59, 4.91, -.53), grey);
  s.quad(f.p(2.59, 4.91, -.16), f.p(3.47, 5.17, -.16), f.p(3.47, 5.17, -.53), f.p(2.59, 4.91, -.53), grey);
  face(s, f, 2.58, 3.38, 3.46, 4.37, seam, -.093);
  face(s, f, 2.62, 3.34, 3.5, 4.33, grey, -.077);
  for (const u of [2.11, 3.99]) f.box(o.low, u - .025, u + .025, 1.09, 1.71, .055, .098, rail, 11);
  f.box(o.low, 2.08, 4.02, 1.69, 1.74, .055, .098, rail);
  f.box(s, .04, 1.98, 1.03, 1.58, -.59, .049, olive);
  for (const u of [.41, 1.44]) f.box(o.low, u - .035, u + .035, 1.58, 2.48, -.5, -.43, rail, 11);
  f.box(s, .15, 1.69, 1.87, 2.86, -.43, -.35, rail);
  face(s, f, .19, 1.65, 1.91, 2.82, coal, -.333);
  for (const u of [.38, .67, .92, 1.11, 1.31])
    face(o.low, f, u, u + .045, 2.05 + u * .24, 2.71, brass, -.316);
}

function stairBase(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, l = .1, r = f.L - .13;
  face(s, f, 0, f.L, footing, .94, stone);
  face(s, f, 0, l, .94, 6.23, truss);
  face(s, f, r, f.L, .94, 6.23, truss);
  reveal(s, f, l, r, .94, 6.17, -1.35, stone);
  face(s, f, l, r, .94, 6.23, truss, -1.35);
  if (!near) return;
  for (const u of [.32, 2.31, 4.25]) bar(s, f.p(u, .94, -.64), f.p(u, 6.23, -.64), .16, .16, 8, truss);
  f.box(s, .23, 4.41, 5.94, 6.23, -1.25, -.24, truss, 59);
  f.box(bulbs(o), 1.37, 3.26, 5.81, 5.9, -1.02, -.89, lamp, 40);
  glow(o.glows, f, 2.32, .92, 5.86, -.89, [.76, .87, 1], .99);
  for (let i = 0; i < 4; i++) {
    const u = .15 + i * 1.08;
    f.box(s, u, u + 1.06, .94, 1.63 + .42 * (i % 3), -.55, .034, olive, 27);
  }
  for (const u of [.57, 2.55]) {
    face(bulbs(o), f, u, u + 1.46, 1.32, 5.84, reflected, -1.33);
    for (let j = 0; j < 4; j++) {
      const y = 1.91 + .95 * j;
      face(s, f, u, u + 1.46, y, y + .081, truss, -1.21);
    }
  }
}

function east(o: HouseOut, sides: Plane[], near: boolean) {
  const s = o.solids, a = sides[9], end = sides[10], b = sides[11];
  garage(o, a, near);
  marker(o, a, near);
  stairBase(o, end, near);
  face(s, b, 76.81, b.L, footing, 6.23, grey);
  const x = b.x(76.81), z = b.z(76.81);
  const inner = new Plane(a.ax, a.az, x, z, a.zero, Math.hypot(a.ax - x, a.az - z));
  face(bulbs(o), inner, 0, inner.L, 6.23, H, reflectedWall);
  const rise = (H - 6.23) / 12;
  for (const [f, l, r, left] of [[a, 0, a.L, true], [b, 76.81, b.L, false]] as const) {
    const start = left ? l + 3.03 : l, stop = left ? r : r - 3.03;
    clad(s, f, left ? l : stop, left ? start : r, 6.23, H, near);
    // (their backs: one looks through the open stair from the other street)
    face(s, f, left ? start : r, left ? l : stop, 6.23, H, vent, -.03);
    for (let j = 0; j < 12; j++) {
      const y = 6.23 + j * rise, h = y + (j === 7 ? rise : 2.26);
      if (!near) {
        face(s, f, start, stop, y, h, rail);
        face(s, f, stop, start, y, h, vent, -.18);
        continue;
      }
      f.box(s, start, stop, y, h, -.19, .034, rail, 63);
      face(s, f, start, stop, y + 1.09, y + 1.17, vent, .053);
      for (let k = 1; k < 4; k++) {
        const u = start + (stop - start) * k / 4;
        face(s, f, u - .019, u + .019, y, h, seam, .064);
      }
      f.box(s, start, stop, y, y + .19, -1.01, -.19, truss, 55);
      const u = (start + stop) * .5;
      f.box(bulbs(o), u - .86, u + .86, y - .14, y - .06, -.96, -.81, lamp, 47);
    }
    for (const u of [start + .23, stop - .22]) f.box(s, u - .126, u + .126, 6.23, H, -.59, -.29, truss, 15);
  }
  for (const q of [.035, 1.53, 3.07, end.L - .035]) end.box(s, q - .076, q + .076, 6.23, H, -.22, .031, truss, 31);
  for (let j = 0; j < 12; j++) {
    const y = 6.23 + j * rise, mid = y + .5 * rise;
    if (!near) {
      face(s, end, 0, end.L, y, y + .32, truss);
      face(s, end, 0, end.L, mid, mid + .32, truss);
      continue;
    }
    // The cool underside and the tube below each landing can be
    // seen through the bracing, even from the head of the fork.
    for (const [l, r, q, h, d, v] of [[0, end.L - .11, y, .26, -2.71, .038], [.59, end.L - .41, mid, .22, -1.57, -.26]]) {
      end.box(s, l, r, q, q + h, d, v, truss, 31);
      end.box(bulbs(o), l, r, q, q + h, d, v, litCeiling, 32);
      if (j || q === mid) end.box(bulbs(o), 1.38, 3.25, q - .14, q - .05, v - .49, v - .34, lamp, 40);
    }
    for (const q of [y, mid]) {
      bar(s, end.p(0, q + .21, -.15), end.p(end.L, q + 1.96, -.15), .057, .057, 3, rail);
      end.box(s, 0, end.L, q + 1.05, q + 1.12, -.17, -.077, rail, 60);
    }
    a.box(s, 9.26, 12.51, mid, mid + .26, -4, -.34, truss, 31);
    a.box(bulbs(o), 9.26, 12.51, mid, mid + .26, -4, -.34, litCeiling, 32);
    flight(o, a, 2.49, 9.28, y + .26, mid + .26, -1.72, j === 0);
    flight(o, a, 9.28, 2.49, mid + .26, Math.min(H - 1.16, y + rise + .26), -3.17, j === 0);
  }
  if (near) for (let i = 0; i < 4; i++) {
    const u = 3.62 + 2.62 * i;
    a.box(s, u - .11, u + .11, 6.23, H, -4.26, -4.04, truss, 15);
  }
}

function roof(o: HouseOut, sides: Plane[], points: number[], near: boolean) {
  // Do not cap the open eastern stair. Join the top of the inner
  // return to the concrete core on the northern face.
  const f = sides[11], s = o.solids;
  const outline = [...points.slice(0, 20), f.x(76.81), f.z(76.81)];
  const triangles = ears(outline), first = s.count;
  for (let i = 0; i < outline.length; i += 2) s.vertex(outline[i], f.zero + H, outline[i + 1], 0, 1, 0, rubber);
  for (let i = 0; i < triangles.length; i += 3) {
    s.index.push3(first + triangles[i], first + triangles[i + 2], first + triangles[i + 1]);
  }
  if (near) {
    for (const [i, q] of sides.entries()) {
      if (i === 9 || i === 10) continue;
      q.box(s, 0, i === 11 ? 76.81 : q.L, H - .2, H + .035, -.31, .081, pearl, 59);
    }
    // The small roof brackets above the western and north-west cores.
    for (const i of [3, 7]) {
      const w = sides[i];
      for (const u of [1.33, w.L - 1.27]) {
        bar(s, w.p(u, H, -.14), w.p(u, H + 1.48, -.57), .045, .045, 5, rail);
        bar(s, w.p(u, H + 1.48, -.57), w.p(u, H, -2.24), .045, .045, 5, rail);
      }
    }
  }
}

export function addYotsuya(o: HouseOut, points: number[], zero: number, near: boolean) {
  const sides: Plane[] = [];
  for (let i = 0; i < points.length; i += 2) {
    const j = (i + 2) % points.length;
    const ax = points[i], az = points[i + 1], bx = points[j], bz = points[j + 1];
    sides.push(new Plane(ax, az, bx, bz, zero, Math.hypot(ax - bx, az - bz)));
  }
  north(o, sides, near);
  west(o, sides, near);
  south(o, sides[11], near);
  court(o, sides[7], sides[11], near);
  east(o, sides, near);
  roof(o, sides, points, near);
}
