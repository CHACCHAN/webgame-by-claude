// The worker's part of the station screens. One tile mesh, no objects or
// lights of their own. A rail or a speaker grille belongs under the active
// area, not across it. u in metres from a film's left edge, v from mid-height,
// d out of the cabinet with the luminous surface at 0.
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { RIBBON, extent, sections, type Edge, type Screen } from './visionScreens';

const STEEL = paint('#747b82', STUFF.metal), EDGE = paint('#acafb0', STUFF.metal);
const CLOTH = paint('#17191e', STUFF.paint), CAP = paint('#30343a', STUFF.paint), GAP = paint('#0c0f15', STUFF.paint);
const LIGHT = paint('#cfcec6', STUFF.siding), GREY = paint('#9b9fa1', STUFF.metal);
const GLAZE = [paint('#364148', STUFF.glass), paint('#48525a', STUFF.glass), paint('#52606a', STUFF.glass)];

// Masks refer to the whole bent span, never to the internal chord ends.
const END = 1, START = 2, REAR = 4, FACE = 8, TOP = 16, BASE = 32;
const SIDES = END | START, SKIN = FACE | BASE | TOP, CLOSED = SKIN | REAR | SIDES;

export function screenFrame(tall: Solids, s: Screen, x0: number, z0: number) {
  const mount = s.mount!;
  const point = (e: Edge, v: number, d: number): V3 => [e.x - x0 + e.nx * d, s.y + v, e.z - z0 + e.nz * d];
  function strip(l: number, r: number, low: number, high: number, back: number, front: number, colour: Paint, faces = CLOSED) {
    sections(s, l, r, (a, b, u, v) => {
      const A = point(a, low, front), B = point(b, low, front), C = point(b, high, front), D = point(a, high, front);
      if (faces & FACE) tall.quad(A, B, C, D, colour);
      if (faces === FACE) return;
      const E = point(a, low, back), F = point(b, low, back), G = point(b, high, back), H = point(a, high, back);
      if (faces & REAR) tall.quad(F, E, H, G, colour);
      if (faces & BASE) tall.quad(E, F, B, A, colour);
      if (faces & TOP) tall.quad(D, C, G, H, colour);
      if (faces & START && u === l) tall.quad(E, A, D, H, colour);
      if (faces & END && v === r) tall.quad(B, F, G, C, colour);
    });
  }
  const W = s.w, H = s.h / 2;
  // The outer step at the glass and the rubber seal. End the long members
  // at the outer jamb, the jambs between them, so faces never coincide.
  function surround(w: number, low: number, high: number, rim: number, back: number, front: number, colour: Paint) {
    const a = (W - w) / 2, b = W - a;
    for (const bottom of [low - rim, high]) strip(a - rim, b + rim, bottom, bottom + rim, back, front, colour, SKIN | SIDES);
    for (const left of [a - rim, b]) strip(left, left + rim, low, high, back, front, colour, FACE | SIDES);
  }
  function glazing(l: number, r: number, base: number, top: number, bars: number, rows: number, colour: Paint) {
    for (let j = 0; j < rows; j++) {
      const floor = base + (top - base) * j / rows;
      strip(l, r, floor, floor + (top - base) / rows, 0, -0.225, GLAZE[(j + 1) % 3], FACE);
      strip(l, r, floor - 0.035, floor + 0.035, -0.23, -0.154, colour, SKIN);
    }
    for (let i = mount.kind === 'avenue' && mount.slot > 0 ? 1 : 0; i <= bars; i++) {
      const u = l + (r - l) * i / bars;
      strip(u - 0.032, u + 0.032, base, top, -0.23, -0.11, colour, FACE | SIDES);
    }
  }

  if (mount.kind === 'avenue') {
    const [l, r] = extent(s), left = mount.slot === 0, right = mount.slot === 2;
    const ends = (left ? START : 0) | (right ? END : 0);
    const a = l - (left ? 0.64 : 0), b = r + (right ? 0.64 : 0);
    // The top and bottom turn without a break. Black porcelain above the
    // three screens, a deep silver drum with three joints, then a dark cap.
    strip(a, b, -17.05, 25.14, -1.28, -0.38, GAP, SKIN | REAR | ends);
    strip(a, b, -5.83, 7.13, -0.43, -0.094, CLOTH, SKIN | ends);
    strip(a, b, 7.27, 19.17, -0.44, -0.16, LIGHT, SKIN | ends);
    for (const h of [10.27, 13.27, 16.27]) strip(a, b, h, h + 0.035, 0, -0.12, GREY, FACE);
    strip(a, b, 19.46, 24.94, -0.44, -0.17, CAP, SKIN | ends);
    for (const h of [-5.92, 7.17, 19.29, 25.02]) strip(a, b, h, h + 0.065, -0.42, -0.04, STEEL, SKIN | ends);
    for (const h of [19.38, 25.10]) strip(a, b, h, h + 0.068, -0.47, 0.015, EDGE, SKIN | ends);
    // No mullion twice at a panel boundary.
    glazing(l, r, -16.87, -5.98, 23, 6, GREY);
    if (left || right) {
      const outer = left ? a : r;
      strip(outer, outer + 0.64, -17.12, 25.22, -1.32, 0.048, CAP, SKIN | SIDES);
    }
    strip(-0.12, W + 0.12, -H - 0.1, H + 0.1, -0.125, -0.046, GAP, SKIN | SIDES);
    surround(W, -H, H, 0.08, -0.055, 0.024, CAP);
    for (const h of [-RIBBON.drop - RIBBON.height / 2, -RIBBON.drop + RIBBON.height / 2]) {
      strip(l, r, h - 0.034, h + 0.034, -0.11, 0.035, STEEL, SKIN | ends);
    }
    // Shallow horizontal recesses in the dark piers between the screens.
    for (const x of [-0.95, W + 0.3]) for (const y of [-2.32, -0.4, 1.52]) {
      strip(x, x + 0.65, y, y + 0.036, 0, -0.056, STEEL, FACE);
    }
    return;
  }

  if (mount.kind === 'corner') {
    // The back crosses the parapet of this low building. Close the rear
    // above the roof and the underside seen from the crossing.
    strip(-0.12, W + 0.12, -H - 0.29, H + 0.19, -1.25, -0.06, CLOTH);
    surround(W, -H, H, 0.092, -0.07, 0.036, CAP);
    strip(-0.14, W + 0.14, H + 0.19, H + 0.25, -1.29, -0.01, STEEL, FACE | TOP | SIDES | REAR);
    strip(-0.06, W + 0.06, -13.79, -H - 0.31, -1.12, -0.36, GAP, SKIN | SIDES);
    glazing(0, W, -13.76, -H - 0.36, 17, 2, CAP);
    for (const y of [-13.6, -9.15, -4.76]) strip(-0.04, W + 0.04, y, y + 0.28, -0.36, -0.065, CLOTH, SKIN | SIDES);
    return;
  }

  if (mount.kind === 'square') {
    // A white surround inside a much deeper black reveal. The wall above
    // it has horizontal joints, a narrow head flashing and inspection ports.
    const a = W / 2 - 10.31, b = W - a, inner = W / 2 - 8.6;
    strip(a, b, -11.43, 15.26, -0.99, -0.44, LIGHT, SKIN | SIDES);
    strip(inner, W - inner, -11.23, 6.35, -0.46, -0.32, CLOTH, SKIN | SIDES);
    glazing(inner + 0.22, W - inner - 0.22, -11.09, -5.36, 12, 2, STEEL);
    strip(-0.81, W + 0.81, -5.32, 5.22, -0.37, -0.076, LIGHT, SKIN | SIDES);
    surround(W, -H, H, 0.081, -0.088, 0.032, STEEL);
    for (let i = 0; i < 10; i++) {
      const y = 6.71 + i * 0.88;
      strip(a, b, y, y + 0.025, 0, -0.407, GREY, FACE);
    }
    for (const u of [-1.19, W + 1.19]) for (let i = 0; i < 3; i++) {
      const y = 7.28 + 2.28 * i;
      strip(u - 0.49, u + 0.49, y, y + 0.63, -0.47, -0.38, GREY, SKIN | SIDES);
      strip(u - 0.4, u + 0.4, y, y + 0.54, 0, -0.34, LIGHT, FACE);
    }
    for (const y of [15.29, -5.35]) strip(a, b, y, y + 0.16, -0.8, 0.036, EDGE, SKIN | SIDES);
    return;
  }

  // West of the railway: an outdoor service platform. The top rail and
  // every post finish well below the film, even from the near pavement.
  strip(-0.21, W + 0.21, -H - 0.26, H + 0.21, -0.92, -0.08, CLOTH, SKIN | SIDES);
  surround(W, -H, H, 0.16, -0.1, 0.035, STEEL);
  strip(-0.26, W + 0.26, -H - 1.64, -H - 1.49, -0.86, 0.38, STEEL);
  for (const y of [-1.04, -0.57]) strip(-0.24, W + 0.24, y - H, y - H + 0.048, 0.34, 0.39, EDGE);
  const n = Math.ceil(W / 1.76);
  for (let i = 0; i <= n; i++) {
    const x = -0.19 + (W + 0.38) * i / n;
    strip(x - 0.033, x + 0.033, -H - 1.49, -H - 0.53, 0.27, 0.35, STEEL, FACE | SIDES | REAR);
    strip(x - 0.052, x + 0.052, -H - 1.87, -H - 1.64, -0.89, 0.28, CAP, FACE | BASE | SIDES);
  }
}
