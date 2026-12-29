// The black tower in CH03–06. The glazing repeats on every side, except
// the short ends where the tall openings expose the steel cross braces.
import type { Side } from './chuo';
import type { Face } from './houses';
import { CLAD } from './cladding';
import { FRONT, HAS } from './fronts';
import { paint, STUFF } from './mesh';

export const MITSUI = {
  roof: 205.4, pitch: 3.68, start: 6.24, floors: 54,
  long: 38, wing: 8, span: 20.2, groups: 8, step: 6, transfer: 4,
  girder: 1.04, brace: 1.22, face: 0.66, back: -0.86,
};
const metal = paint('#242733', STUFF.metal);
const steel = paint('#272c36', STUFF.metal);
const shadow = paint('#191c26', STUFF.metal);
const intake = paint('#10131a', STUFF.metal);
const core = paint('#7f858d', STUFF.concrete);
const head = paint('#33363e', STUFF.metal);
export const mitsuiLevel = (row: number) => MITSUI.start + MITSUI.pitch * row;

function pane(s: Side, a: number, b: number, lo: number, hi: number, bays: number, floors: number, seed: number) {
  if (lo >= hi) return;
  const f = s.f, w = b - a;
  // The glass fills between 60% and 72% of the pitch, depending on the
  // shadow of the lintel. Keep the facade's room count and the measured
  // ratio of glass to spandrel independent of the structural pitch.
  const h = floors > 1 ? 3.04 : hi - lo;
  const skin: Face = { front: FRONT.curtain, bays, seed, storeys: floors, ground: h, storey: h,
    colour: s.code('#202430'), clad: CLAD.curtain, gap: 7, age: 1, has: HAS.home };
  s.out.walls.panel([f.p(a, lo, 0), f.p(b, lo, 0), f.p(b, hi, 0), f.p(a, hi, 0)],
    0, 0, w, floors * h, w, floors * h, skin);
}

function glazing(s: Side, a: number, b: number, bays: number, seed: number) {
  const { f, out: { solids } } = s;
  // Break into office groups at the bracing floors. A single 54-storey
  // procedural front would introduce random plant rooms.
  const levels = [0, 4, 16, 28, 40, 52, 54];
  for (let i = 0; i < levels.length - 1; i++) {
    const first = levels[i], last = levels[i + 1];
    pane(s, a, b, mitsuiLevel(first), mitsuiLevel(last), bays, last - first, seed + i * 16);
  }
  const top = mitsuiLevel(MITSUI.floors);
  for (let i = 0; i <= bays; i++) {
    // High up, the spacing of the physical caps seen edge-on drops below
    // a pixel and produced moire arcs across the north end. Keep the
    // filtered procedural mullions there. Only the jambs reach the roof.
    const u = a + (b - a) * i / bays, edge = i === 0 || i === bays;
    if (!edge && !s.near) continue;
    const w = edge ? 0.17 : i % 2 ? 0.054 : 0.074;
    f.box(solids, Math.max(a, u - w), Math.min(b, u + w), MITSUI.start, edge ? top : mitsuiLevel(4),
      0, edge ? 0.175 : 0.114, metal, edge ? 11 : 27);
  }
  f.box(solids, a, b, top, MITSUI.roof, -0.03, 0.22, head);
  f.box(solids, a, b, MITSUI.start - 0.42, MITSUI.start, 0, 0.22, shadow);
}

type Corner = [number, number];
/** A single star-shaped X. Its two strips join into one outline so the
 * middle never has two faces competing in the depth buffer. */
function cross(s: Side, a: number, b: number, lo: number, hi: number) {
  const { f, out: { solids } } = s;
  const { brace, face } = MITSUI, x = (a + b) / 2, y = (lo + hi) / 2;
  const span = b - a, rise = hi - lo, length = Math.hypot(span, rise);
  const u = brace * length / rise, v = brace * length / span;
  const outline: Corner[] = [
    [a, lo], [a + u, lo], [x, y - v / 2], [b - u, lo], [b, lo], [b, lo + v],
    [x + u / 2, y], [b, hi - v], [b, hi], [b - u, hi], [x, y + v / 2],
    [a + u, hi], [a, hi], [a, hi - v], [x - u / 2, y], [a, lo + v],
  ];
  for (let i = 0; i < outline.length; i++) {
    const p = outline[i], q = outline[(i + 1) % outline.length];
    const a0 = f.p(...p, face), b0 = f.p(...q, face);
    solids.tri(a0, b0, f.p(x, y, face), steel);
    if (p[0] !== q[0] && p[1] !== q[1]) {
      solids.quad(a0, f.p(...p, -0.2), f.p(...q, -0.2), b0, shadow);
    }
  }
}

function braces(s: Side, a: number, b: number) {
  const { f, out: { solids } } = s;
  const { transfer, girder, step, groups, back, face, roof } = MITSUI;
  const x = f.L / 2, first = mitsuiLevel(transfer), last = mitsuiLevel(transfer + step * groups);
  // Set the plant core behind the structural plane. The jambs, lowest
  // landing and upper cap return it to the four corners of the survey.
  solids.quad(f.p(a, first, back), f.p(b, first, back), f.p(b, roof, back), f.p(a, roof, back), core);
  pane(s, a, b, MITSUI.start, first, 13, transfer, 2411 + s.side);
  for (const edge of [a, b - girder]) f.box(solids, edge, edge + girder, first - girder / 2, roof, back, face + 0.09, steel);
  for (let i = 0; i <= groups; i++) {
    const lo = mitsuiLevel(transfer + i * step), hi = lo + step * MITSUI.pitch;
    f.box(solids, a + girder, b - girder, lo - girder / 2, lo + girder / 2, back, face + 0.05, metal);
    if (i === groups) break;
    cross(s, a + girder, b - girder, lo + girder / 2, hi - girder / 2);
    if (s.near) for (const c of [-1, 1]) {
      const u = x + c * 1.52;
      f.box(solids, u - 0.67, u + 0.67, lo + 0.58, lo + 3.04, back, back + 0.12, intake);
      f.box(solids, u - 0.74, u + 0.74, hi - 2.56, hi - 1.65, back, back + 0.28, shadow);
    }
  }
  f.box(solids, a + girder, b - girder, last + girder / 2, roof, back, 0, head);
}

export function addMitsuiWall(s: Side) {
  const { f, side } = s, seed = 2053 + side * 64;
  const short = side === 1 || side === 3;
  const { long, wing, span, start } = MITSUI;
  pane(s, 0, f.L, s.start, start, short ? 29 : long, 1, seed);
  if (!short) glazing(s, 0, f.L, long, seed);
  else {
    const a = (f.L - span) / 2, b = f.L - a;
    glazing(s, 0, a, wing, seed);
    glazing(s, b, f.L, wing, seed + 300);
    braces(s, a, b);
  }
}
