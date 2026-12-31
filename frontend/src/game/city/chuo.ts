// Two surveyed elevations on either side of Higashi-dori. Only the
// perimeter surfaces are replaced here. Roof steps, signs, street
// fronts, ground and collision still come from the same survey.
import { addMitsuiWall } from './chuoMitsui';
import type { Building } from './format';
import type { Face, HouseOut, pack565 } from './houses';
import type { Plane } from './shops';
import { FRONT, HAS } from './fronts';
import { CLAD } from './cladding';
import { paint, STUFF } from './mesh';

const center = [12018, -284, 12540, 3747, 12411, 3912, 6308, 4755, 6117, 4606, 5540, 623, 5702, 387, 11801, -460];

const mitsui = [11128, 14390, 5303, 15530, 4428, 11060, 10254, 9920];

function surveyed(b: Building, ring: number[], height: number) {
  // Side numbers and shop cut-outs assume these edges, in this order.
  return b.ring.length === ring.length && b.ring.every((v, i) => v === ring[i]) &&
    Math.max(...b.roofs.flatMap(r => r.y)) === height;
}

export function chuoTower(b: Building) {
  if (b.base === 398 && b.height === 1869 && b.storeys === 54 && b.roofs.length === 8 && surveyed(b, center, 2155)) return 'center';
  if (b.base === 393 && b.height === 2039 && b.storeys === 55 && b.roofs.length === 5 && surveyed(b, mitsui, 2049)) return 'mitsui';
  return null;
}

export interface Side {
  out: HouseOut;
  f: Plane;
  side: number;
  start: number;
  near: boolean;
  code: typeof pack565;
}

const glass = (s: Side, seed: number, bays: number, storeys: number, h: number, shade = '#252930'): Face => ({
  front: FRONT.curtain, seed, bays, storeys, ground: h, storey: h, has: HAS.home,
  colour: s.code(shade), clad: CLAD.curtain, gap: 7, age: 1,
});

/** A strip from the street's left to right, in the local frame of this side. */
function strip(s: Side, a: number, b: number, lo: number, hi: number, face: Face, da = 0, db = da) {
  const { f, out } = s;
  if (hi <= lo) return;
  out.walls.panel([f.p(a, lo, da), f.p(b, lo, db), f.p(b, hi, db), f.p(a, hi, da)], 0, 0, b - a, hi - lo, b - a, hi - lo, face);
}

// Three metres from arris to arris. The sill and lintel touch the two
// inclined faces and turn the window back to the inward fold between them.
// The storey centres and clear sizes are fitted in tools/city/chuo-fit.py.
export const CENTER = {
  bay: 3, pitch: 3.65, first: 7.73, transfer: 6.17,
  width: 1.57, height: 2.16, fold: 0.54, shoulder: 5.9, top: 216,
};
const shade = paint('#483d39', STUFF.metal);
const cap = paint('#887d73', STUFF.concrete);
const shaft = paint('#252328', STUFF.metal);
const stone = paint('#7a7169', STUFF.concrete);
const grout = paint('#72655e', STUFF.concrete);
const metal = paint('#29262a', STUFF.metal);

export function centerLevel(row: number) {
  const { first, pitch, transfer } = CENTER;
  return first + row * pitch + (Math.floor(row / 13) + (row % 13 === 12 ? 0.5 : 0)) * (transfer - pitch);
}

/** One rectangular light, or the vent at the centre of the trough. */
function opening(s: Side, u: number, y: number, w: number, h: number, face?: Face, row = 0) {
  const { f, out: { solids, walls } } = s, { bay, fold } = CENTER;
  const a = u - w / 2, b = u + w / 2, lo = y - h / 2, hi = y + h / 2, d = fold * w / bay;
  const p = f.p(a, lo, d), q = f.p(b, lo, d), r = f.p(b, hi, d), t = f.p(a, hi, d);
  if (face || !s.near) {
    // Retain the whole storey's height in room coordinates, clipping out
    // the opaque parts above and below the curtain-wall glass.
    if (face) {
      const v = row * face.storey;
      walls.panel([p, q, r, t], 0, v + 0.67, w, v + face.storey - 0.25, w, face.storey * 12, face);
    } else solids.quad(p, q, r, t, shaft);
    // (sills and lintels are smaller than a pixel where the far level begins)
    if (s.near) {
      solids.tri(p, f.p(u, lo, 0), q, shade);
      solids.tri(t, r, f.p(u, hi, 0), cap);
    }
  } else {
    // The openings for ventilation follow the crease behind the windows.
    // Keep their centre just in front of the continuous skin.
    const e = f.p(u, lo, 0.075), g = f.p(u, hi, 0.075);
    solids.quad(p, e, g, t, shaft), solids.quad(e, q, r, g, shaft);
    solids.tri(p, f.p(u, lo, 0), e, shade), solids.tri(e, f.p(u, lo, 0), q, shade);
    solids.tri(t, g, f.p(u, hi, 0), cap), solids.tri(g, r, f.p(u, hi, 0), cap);
  }
}

function centerWall(s: Side) {
  const { f, side, code, near, out: { solids, walls } } = s;
  const { shoulder, top, bay, fold, width, height, pitch } = CENTER;
  const seed = 1110 + side * 32;
  // The survey has a glass chamfer at each corner. Carry its column of
  // panes through the long truss floors at the same height as the others.
  const short = f.L < 50, corner = f.L < 5;
  const first = Math.max(shoulder, s.start);
  strip(s, 0, f.L, s.start, first, glass(s, seed, Math.max(1, Math.round(f.L / 1.56)), 1, first));
  if (corner) {
    if (side === 1) {
      // The survey omits only this 2 m chamfer from the roof ring.
      // Bridge it to the recessed roof, including the inward step.
      const a = f.p(0, 215.5, 0), b = f.p(f.L, 215.5, 0), y = f.zero + 215.5;
      solids.quad(a, b, [123.72, y, 37.01], [123.24, y, 37.62], cap);
      solids.quad([123.72, y - 3.1, 37.01], [123.24, y - 3.1, 37.62], [123.24, y, 37.62], [123.72, y, 37.01], stone);
    }
    // A narrow recessed strip of continuous glass between black reveals.
    // The existing deep, low-reflection opening lets the office ceilings
    // show through on the corner facing the northern junction.
    const jamb = 0.18, recess = -0.12;
    const panel = (lo: number, hi: number, levels: number, key: number) => {
      const face = glass(s, key, 1, levels, (hi - lo) / levels, '#222329');
      face.front = FRONT.concrete;
      strip(s, jamb, f.L - jamb, lo, hi, face, recess);
    };
    for (const u of [0, f.L - jamb]) {
      const a = u ? recess : 0, b = u ? 0 : recess;
      solids.quad(f.p(u, first, a), f.p(u + jamb, first, b), f.p(u + jamb, top, b), f.p(u, top, a), metal);
    }
    for (const y of [first, top]) {
      const a = f.p(0, y, 0), b = f.p(f.L, y, 0), c = f.p(f.L - jamb, y, recess), d = f.p(jamb, y, recess);
      if (y === top) solids.quad(a, d, c, b, shade);
      else solids.quad(a, b, c, d, cap);
    }
    let base = first;
    for (let i = 0; i < 4; i++) {
      const end = centerLevel(i * 13 + 11) + pitch / 2;
      panel(base, end, 12, seed + i);
      base = centerLevel(i * 13 + 13) - pitch / 2;
      panel(end, base, 1, seed + i);
    }
    panel(base, top, 3, seed);
    return;
  }
  const n = short ? 12 : 19, margin = (f.L - n * bay) / 2;
  const pc: Face = { front: FRONT.office, seed, bays: 1, storeys: 0, ground: pitch, storey: pitch, has: 0,
    colour: code('#8c8077'), clad: CLAD.slab, gap: 7, age: 2 };
  strip(s, 0, margin, first, top, pc, 0, fold);
  strip(s, f.L - margin, f.L, first, top, pc, fold, 0);
  // The outer arrises project over the lobby. A triangular soffit at
  // each return closes the skin to the exact old footprint.
  const edge = (a: number, b: number, ridge: number) => {
    solids.tri(f.p(a, first, 0), f.p(b, first, 0), f.p(ridge, first, fold), shade);
    solids.tri(f.p(a, top, 0), f.p(ridge, top, fold), f.p(b, top, 0), cap);
  };
  edge(0, margin, margin), edge(f.L - margin, f.L, f.L - margin);
  solids.quad(f.p(f.L, top - 0.5, 0), f.p(0, top - 0.5, 0), f.p(0, top, 0), f.p(f.L, top, 0), stone);
  for (let i = 0; i < n; i++) {
    const a = margin + i * bay, b = a + bay, u = a + bay / 2, H = top - first;
    const p = f.p(a, first, fold), q = f.p(u, first, 0), r = f.p(b, first, fold);
    const l = f.p(a, top, fold), m = f.p(u, top, 0), t = f.p(b, top, fold);
    pc.seed = seed + i;
    // Butt joints down the arrises. Split the skin at the seal so there
    // is never a second surface in the same plane, even in a distant tile.
    const seal = 0.045, depth = fold * (1 - 2 * seal / bay);
    const a0 = f.p(a + seal, first, depth), b0 = f.p(b - seal, first, depth);
    const a1 = f.p(a + seal, top, depth), b1 = f.p(b - seal, top, depth);
    solids.quad(p, a0, a1, l, grout);
    walls.panel([a0, q, m, a1], seal, 0, bay / 2, H, bay, H, pc);
    walls.panel([q, b0, b1, m], bay / 2, 0, bay - seal, H, bay, H, pc);
    solids.quad(b0, r, t, b1, grout);
    edge(a, u, a), edge(u, b, b);
    // Four unpierced bays between the two risers on the ends. The
    // corresponding riser on each long face is three bays from the east.
    if (short && i >= 4 && i <= 7) continue;
    const vent = short ? i === 3 || i === 8 : i === (side === 2 ? n - 4 : 3);
    const pane = glass(s, seed + i + 480, 1, 12, height + 0.92, '#282830');
    for (let row = 0; row < 54; row++) {
      const belt = row % 13 === 12, y = centerLevel(row);
      if (belt || vent) opening(s, u, y, vent ? 1.52 : 0.62, belt ? 3.96 : height);
      else {
        pane.seed = seed + i + 480 + Math.floor(row / 13) * 272;
        opening(s, u, y, width, height, pane, row % 13);
      }
    }
  }
  if (near && first - 0.28 > s.start) {
    // The skirt and its joints are over the existing lobby or shop front.
    f.box(solids, 0, f.L, first - 0.28, first, 0, 0.12, stone);
    for (let i = 0; i <= n; i += 2) {
      const u = margin + bay * i;
      f.box(solids, u - 0.12, u + 0.12, Math.max(s.start, -0.6), first - 0.28, 0, 0.1, cap);
    }
  }
}

export function addChuoWall(kind: NonNullable<ReturnType<typeof chuoTower>>, s: Side) {
  if (kind === 'center') centerWall(s);
  else addMitsuiWall(s);
}
