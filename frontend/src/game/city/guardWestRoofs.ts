// Cabinets over the five southern terraces, the curves at the north
// corner and their fixings. No new atlas or material. The existing sign
// cells are used at their own scale on the smaller fasciae.
import type { West } from './guardWest';
import { letters } from './guardWestType';
import type { HouseOut, Look, Walls } from './houses';
import { STUFF, paint, type Solids } from './mesh';
import { bar } from './shapes';
import { signCell, signUv, type Region } from './signs';
import type { Plane } from './shops';

const METAL = paint('#acb2b5', STUFF.metal), EDGE = paint('#69777e', STUFF.metal);
const SILVER = paint('#d0d2d0', STUFF.paint), DARK = paint('#29343c', STUFF.paint);
const WHITE = paint('#e6e8e4', STUFF.board), INK = paint('#14376e', STUFF.board);
const GOLD = paint('#facf21', STUFF.board), BLUE = paint('#136eab', STUFF.board);
const RED = paint('#c22730', STUFF.board), LENS = paint('#e1ddd5', STUFF.tube);
type Edge = (i: number) => Plane;

// A closed back and four lips. Leave the front entirely to the drawing.
function cabinet(s: Solids, f: Plane, a: number, b: number, low: number, high: number, d: number, back: number, rim = 0.085) {
  f.box(s, a, b, low, high, back, d - 0.035, DARK, 55);
  for (const u of [a, b]) f.box(s, u - rim, u + rim, low + rim, high - rim, d - 0.16, d + 0.065, EDGE, 15);
  for (const y of [low, high]) f.box(s, a - rim, b + rim, y - rim, y + rim, d - 0.18, d + 0.08, METAL, 63);
}

function notice(s: Solids, w: Walls, f: Plane, region: Region, cell: number, a: number, b: number, low: number, high: number, d: number, brightness = 1) {
  cabinet(s, f, a, b, low, high, d, d - 0.24, 0.042);
  f.board(w, region, cell, a, b, low, high, d, brightness * signCell(region, cell).lit);
}

// Sloping stays, top rail and downward lamps. Their small bright lenses
// use the existing light-box shader. They do not put lamps in the street.
function floods(s: Solids, f: Plane, a: number, b: number, y: number, d: number, count: number) {
  f.box(s, a, b, y + 0.46, y + 0.52, d + 0.52, d + 0.6, EDGE, 63);
  for (let i = 0; i < count; i++) {
    const u = a + (i + 0.5) * (b - a) / count;
    bar(s, f.p(u, y, d - 0.05), f.p(u, y + 0.49, d + 0.57), 0.05, 0.038, 4, METAL);
    f.box(s, u - 0.04, u + 0.04, y + 0.47, y + 0.55, d + 0.48, d + 1.55, METAL, 63);
    f.box(s, u - 0.18, u + 0.18, y + 0.25, y + 0.49, d + 1.35, d + 1.70, EDGE, 31);
    f.box(s, u - 0.17, u + 0.17, y + 0.235, y + 0.26, d + 1.365, d + 1.685, LENS, 32);
  }
}

// Rear trestles of signs standing free on a terrace. Each pair of
// uprights is joined by diagonal bracing right down to the plinth.
function rack(s: Solids, f: Plane, a: number, b: number, base: number | readonly number[], top: number, depth: number, panels: number) {
  const w = (b - a) / panels;
  const level = (i: number) => typeof base === 'number' ? base : base[i];
  for (let i = 0; i <= panels; i++) {
    const u = a + i * w, foot = level(i);
    f.box(s, u - 0.21, u + 0.21, foot - 0.24, foot + 0.19, -depth - 0.22, -depth + 0.22, DARK, 31);
    f.box(s, u - 0.085, u + 0.085, foot + 0.15, top, -depth - 0.08, -depth + 0.08, EDGE, 31);
    for (const y of [top - 0.19, (foot + top) * 0.5]) {
      f.box(s, u - 0.064, u + 0.064, y - 0.06, y + 0.06, -depth + 0.04, 0.11, METAL, 59);
      bar(s, f.p(u, y - 1.4, -depth), f.p(u, y, 0.09), 0.055, 0.055, 4, EDGE);
    }
    if (i < panels) for (const d of [-1, 1]) {
      const y0 = foot + 0.15, y1 = top - 0.18;
      bar(s, f.p(u, d > 0 ? y0 : y1, -depth + d * 0.05),
        f.p(u + w, d < 0 ? level(i + 1) + 0.15 : y1, -depth + d * 0.05), 0.045, 0.045, 4, EDGE);
    }
  }
  const sill = typeof base === 'number' ? base : Math.max(...base);
  for (const y of [sill + 0.35, top - 0.12]) f.box(s, a - 0.18, b + 0.18, y - 0.07, y + 0.07, -depth - 0.17, -depth - 0.04, METAL, 63);
}

function song(s: Solids, w: Walls, f: Plane) {
  const a = -0.10, b = f.L + 0.13;
  cabinet(s, f, a, b, 63.95, 79.73, 0.55, -0.025);
  f.box(s, a, b, 67.66, 79.73, 0.47, 0.55, WHITE, 8);
  f.box(s, a, b, 63.95, 67.66, 0.47, 0.55, RED, 8);
  letters(s, f, 'カラオケ', 0.27, b - 0.28, 75.07, 79.12, 0.62, INK);
  letters(s, f, '七色', 0.32, b - 0.3, 68.09, 73.96, 0.62, INK);
  letters(s, f, '24H', 0.36, 5.2, 64.54, 67.01, 0.62, WHITE);
  letters(s, f, '7F', 5.65, b - 0.26, 64.54, 67.01, 0.62, WHITE);
  const rainbow = ['#cd2431', '#fc7320', '#f4b510', '#00935e', '#137cbe', '#3b478f', '#973494'];
  for (let i = 0; i < rainbow.length; i++) {
    const x = 0.6 + i * (b - 1.17) / 7;
    f.box(s, x, x + (b - 1.17) / 7, 74.26, 74.69, 0.53, 0.61, paint(rainbow[i], STUFF.board), 8);
  }
  floods(s, f, a, b, 79.73, 0.55, 5);
  // The shallow service walk and its guard wire, just above the glass.
  f.box(s, a - 0.14, b + 0.14, 63.48, 63.66, -0.035, 1.1, EDGE);
  f.box(s, a, b, 64.29, 64.35, 1.01, 1.07, METAL, 63);
  for (let i = 0; i <= 6; i++) {
    const u = a + (b - a) * i / 6;
    f.box(s, u - 0.03, u + 0.03, 63.58, 64.30, 1, 1.08, EDGE, 15);
  }
  notice(s, w, f, 'F', 28, 0.45, b - 0.48, 46.6, 48.55, 0.23, 0.83);
}

function wedge(s: Solids, w: Walls, f: Plane) {
  const b = f.L;
  cabinet(s, f, 0.77, b - 0.77, 66.71, 75.15, 0.34, 0.03);
  f.board(w, 'L', 11, 0.77, b - 0.77, 66.71, 75.15, 0.34);
  rack(s, f, 1.33, b - 1.33, 66.21, 76.03, 0.98, 4);
  floods(s, f, 0.93, b - 0.93, 75.15, 0.34, 7);
  // Stainless round cladding at the two ends. Separate courses at the
  // crown catch the light as the player approaches the intersection.
  for (const u of [0.47, b - 0.47]) {
    const x = f.x(u, 0.29), z = f.z(u, 0.29);
    f.box(s, u - 0.72, u + 0.72, 38.26, 38.50, -0.35, 1.04, EDGE);
    s.tube(x, z, 38.44, 38.77, 0.75, 0.75, 14, SILVER);
    s.tube(x, z, 38.72, 76.96, 0.69, 0.69, 14, METAL);
    s.tube(x, z, 76.93, 77.17, 0.76, 0.73, 14, SILVER);
    for (let k = 0; k <= 11; k++) {
      const y = k < 5 ? 40.5 + k * 5.6 : 66.58 + (k - 5) * 1.54;
      s.tube(x, z, y, y + 0.10, 0.71, 0.715, 14, EDGE, false);
    }
  }
  for (let i = 1; i < 10; i++) {
    const u = b * i / 10;
    f.box(s, u - 0.041, u + 0.041, 38.60, 66.81, -0.11, 0.145, METAL, 11);
  }
  f.box(s, 0.33, b - 0.33, 66.04, 66.84, -0.05, 0.41, DARK);
  notice(s, w, f, 'N', 21, 5.12, 10.08, 51.38, 53.86, 0.27, 0.86);
  notice(s, w, f, 'M', 1, 3.03, 12.44, 43.58, 45.91, 0.26);
}

// The ends of two neighbouring cabinets meet on the angle bisector,
// not at the unoffset corner of the building.
function mitre(f: Plane, next: Plane, d: number) {
  return d * (f.rx * next.nx + f.rz * next.nz) / (1 + f.nx * next.nx + f.nz * next.nz);
}

function tracks(s: Solids, w: Walls, e: Edge) {
  const f = e(5), turn = e(4), d = 0.39, join = mitre(f, turn, d);
  // The thin high terrace and the deep low one are different levels in
  // the city pack. The east face overhangs the low terrace on trestles.
  cabinet(s, f, -1.40, f.L + join, 46.94, 53.14, d, -0.03);
  f.board(w, 'L', 4, -1.40, f.L + join, 46.94, 53.14, d, signCell('L', 4).lit, { wear: 0.09 });
  rack(s, f, 0.26, f.L - 1.62, 47.6, 53.01, 1.41, 3);
  // Cantilever the last bay over the railway side of the low level.
  for (const y of [49.08, 52.82]) {
    f.box(s, -1.25, 0.32, y - 0.08, y + 0.08, -0.23, 0.01, METAL, 63);
    bar(s, f.p(-1.22, y, -0.16), f.p(0.28, y - 1.28, -1.41), 0.075, 0.075, 4, EDGE);
  }
  floods(s, f, -1.36, f.L - 0.23, 53.14, d, 5);
  cabinet(s, turn, -join, turn.L - 0.08, 46.88, 55.32, d, -0.03);
  turn.box(s, -join, turn.L - 0.08, 46.88, 55.32, 0.34, d, WHITE, 8);
  // Stack the two legends on the squarer return around an original
  // car pictogram. The source rectangle in L4 is 512 by 256 pixels.
  const [u, v] = signUv('L', 4), cell = signCell('L', 4);
  const mid = (turn.L - 0.08 - join) * 0.5;
  const legend = (half: number, y0: number, y1: number, x0: number, x1: number) => {
    const a = mid - half, b = mid + half;
    w.board(turn.p(a, y0, d + 0.05), turn.p(b, y0, d + 0.05), turn.p(b, y1, d + 0.05), turn.p(a, y1, d + 0.05),
      [u + x0 / 2048, v + 4 / 2048, u + x1 / 2048, v + 96 / 2048], cell.lit, { make: cell.make, wear: 0.07 });
  };
  legend(3.10, 48.84, 51.82, 11, 210);
  legend(3.37, 47.03, 48.76, 210, 503);
  const teal = paint('#008352', STUFF.board);
  turn.box(s, -join, turn.L - 0.08, 51.96, 55.32, d + 0.02, d + 0.055, teal, 8);
  const p = (x: number, y: number) => turn.p(mid + x, y, d + 0.108);
  turn.box(s, mid - 2.14, mid + 2.14, 52.99, 53.65, d + 0.08, d + 0.108, WHITE, 8);
  s.quad(p(-1.78, 53.65), p(1.56, 53.65), p(0.87, 54.55), p(-1.34, 54.55), WHITE);
  for (const x of [-1.3, 1.3]) {
    turn.box(s, mid + x - 0.35, mid + x + 0.35, 52.5, 52.99, d + 0.08, d + 0.108, WHITE, 8);
  }
  for (const [a, b] of [[-1.27, -0.23], [-0.06, 1.03]]) {
    turn.box(s, mid + a, mid + b, 53.73, 54.21, d + 0.11, d + 0.16, teal, 8);
  }
  floods(s, turn, 0.68, turn.L - 0.4, 55.32, d, 3);
}

function yellow(s: Solids, w: Walls, e: Edge) {
  const f = e(0), turn = e(9), d = 0.36, join = mitre(f, turn, d);
  function panel(f: Plane, a: number, b: number, count: number) {
    cabinet(s, f, a, b, 67.40, 77.68, d, -0.045);
    f.box(s, a, b, 69.37, 77.68, 0.30, d, GOLD, 8);
    f.box(s, a, b, 67.4, 69.37, 0.30, d, BLUE, 8);
    const mid = (a + b) / 2;
    // Two stacked pairs on each face. The narrower return has less
    // tracking, keeping both parts legible from the railway.
    const half = Math.min(4.83, 0.46 * (b - a));
    letters(s, f, 'ヒカ', mid - half, mid + half, 73.51, 77.38, 0.43, INK);
    letters(s, f, 'リ堂', mid - half, mid + half, 69.55, 73.42, 0.43, INK);
    letters(s, f, '24H', mid - 1.82, mid + 1.82, 67.60, 69.08, 0.43, WHITE);
    floods(s, f, a + 0.03, b - 0.03, 77.68, d, count);
  }
  panel(f, 0.04, f.L + join, 6);
  panel(turn, -join, 6.15, 4);
  // Rear truss along the return between roof steps.
  const a = 6.35, b = turn.L - 1.14;
  rack(s, turn, a, b, [71.4, 70.8, 70.8, 66.8, 66.8], 77.27, 0.58, 4);
  for (let i = 0; i <= 6; i++) {
    const y = 68.27 + i * 1.46;
    turn.box(s, i < 2 ? a + (b - a) * 0.75 : 6.1, b, y, y + 0.067, -0.53, -0.45, METAL, 63);
  }
  // The front cleats sit on a continuous sill above the office windows.
  f.box(s, 0, f.L, 65.06, 67.39, -0.02, 0.135, DARK);
  f.box(s, -0.054, f.L + 0.054, 64.97, 65.29, -0.08, 0.33, METAL);
  for (const u of [0.1, 2.72, 5.34, 7.96, 10.58, f.L - 0.1]) f.box(s, u - 0.09, u + 0.09, 65.21, 67.42, -0.05, 0.28, METAL, 11);
  notice(s, w, f, 'H', 16, 1.46, 10.95, 54.2, 56.48, 0.18, 0.70);
}

function moving(s: Solids, w: Walls, f: Plane) {
  rack(s, f, 0.75, f.L - 0.72, 66.5, 82.11, 2.52, 3);
  cabinet(s, f, -0.25, f.L - 0.34, 69.7, 82.4, 0.18, -0.16);
  f.box(s, -0.25, f.L - 0.34, 69.7, 82.4, 0.13, 0.18, WHITE, 8);
  // Stack the two parts of the game's moving-company drawing in portrait format.
  const [u, v, q, r] = signUv('L', 10);
  const mark = (a: number, b: number, low: number, high: number, left: number, right: number) =>
    w.board(f.p(a, low, 0.26), f.p(b, low, 0.26), f.p(b, high, 0.26), f.p(a, high, 0.26),
      [left, v + 0.001, right, r - 0.001], signCell('L', 10).lit);
  mark(2.46, 7.24, 75.47, 81.95, u + 0.002, u + 187 / 2048);
  mark(0.62, 9.02, 69.97, 75.12, u + 194 / 2048, q - 0.002);
  floods(s, f, 0.14, f.L - 0.48, 82.4, 0.18, 5);
  for (let i = 0; i <= 3; i++) {
    const u = 0.75 + (f.L - 1.47) * i / 3;
    f.box(s, u - 0.12, u + 0.12, 66.42, 69.74, -0.21, 0.04, EDGE, 63);
  }
}

// Narrow curved returns on each side of the crosswalk. The two survey
// walls stop short of their taller neighbours. A dark crown closes the
// open part, and the mullions continue right up to the parapet.
function glazed(s: Solids, w: Walls, e: Edge, l: Look, east: boolean) {
  const ids = east ? [13, 14, 0, 1, 2] : [2, 3, 4, 5];
  const front = e(east ? 3 : 6), foot = east ? 32.5 : 33.1;
  const low = foot + l.ground + 0.51, cap = east ? 82.14 : 82.77, head = east ? 66.48 : 79.54;
  const f = east ? front : e(1);
  const beams = (f: Plane, top: number, steps: number, from = 0, to = f.L) => {
    for (let i = 0; i < steps; i++) {
      const u = from + i * (to - from) / steps;
      f.box(s, u - 0.036, u + 0.036, low + 0.035, top, -0.024, 0.185, EDGE);
    }
  };
  // On the north side the high curtain stops just under six metres
  // before the edge. Its last return follows the lower terrace.
  const end = east ? f.L : 19.18;
  beams(f, cap - 1.9, east ? 11 : 15, 0, end);
  f.box(s, 0, end, cap - 1.9, cap, -0.12, 0.22, DARK);
  if (!east) {
    beams(f, 77.71, 4, end, f.L);
    f.box(s, end, f.L, 77.71, 79.64, -0.12, 0.22, DARK);
    // The lower screen is at d=0.63. Keep the mullions behind it.
    beams(front, cap - 1.92, 19);
    front.box(s, 0, front.L, cap - 1.92, cap + 0.02, -0.08, 0.21, DARK);
    notice(s, w, front, 'H', 12, 2.13, 14.42, 41.34, 44.26, 0.29);
    notice(s, w, front, 'V', 8, 22.19, 24.56, 63.41, 71.32, 0.31, 0.72);
  }
  const arc = ids.map(e), total = arc.reduce((v, a) => v + a.L, 0);
  let seen = 0;
  for (const a of arc) {
    beams(a, cap - 0.47, east ? 1 : 2);
    a.box(s, -0.07, a.L + 0.07, head, cap - 0.52, -0.65, 0.045, DARK, 63);
    a.box(s, -0.09, a.L + 0.09, cap - 0.52, cap + 0.043, -0.43, 0.23, METAL, 63);
    const start = total - seen - a.L;
    for (let i = 0; i < l.storeys - 1; i++) {
      const y = low + l.storey * i;
      if (y > cap - 1.35) break;
      a.box(s, -0.05, a.L + 0.05, y - 0.29, y + 0.15, -0.026, 0.111, SILVER, 8);
      if (!east || i < 1 || i > 7 || i % 2 === 0) continue;
      // One tenant wraps the whole arc on each of these floors.
      const cell = [64, 69, 65, 68][(i - 1) / 2];
      const [u, v, q, r] = signUv('N', cell), span = q - u - 0.002;
      const left = u + 0.001 + start / total * span, right = left + a.L / total * span;
      const bottom = y + 0.72, top = y + 3.28;
      w.board(a.p(0, bottom, 0.122), a.p(a.L, bottom, 0.122), a.p(a.L, top, 0.122), a.p(0, top, 0.122),
        [left, v + 0.001, right, r - 0.001], 0.48, { x0: start, W: total, wear: 0.09 });
    }
    seen += a.L;
  }
  if (east) {
    // Broad pearl-grey service wall alongside the railway. Silver
    // uprights only turn the first few metres of the corner.
    const side = e(12);
    side.box(s, 0.55, side.L - 1.95, low, cap - 0.15, -0.09, 0.175, SILVER);
    for (let i = 0; i < 12; i++) {
      const u = 0.69 + 0.53 * i;
      side.box(s, u - 0.09, u + 0.09, low, cap - 0.18, 0.14, 0.44, METAL, 11);
    }
    for (let y = low + 0.26; y < cap - 2.9; y += l.storey) {
      side.box(s, 6.86, side.L - 2, y, y + 0.073, 0.145, 0.203, EDGE, 8);
      for (const u of [8.1, 23.15, 45.9]) side.box(s, u - 0.34, u + 0.34, y + 0.61, y + 2.54, 0.16, 0.239, DARK, 8);
    }
    // Recessed directory on the left pier, clear of the corner glazing.
    front.box(s, 0.02, 2.75, low, cap - 2.4, -0.055, 0.247, SILVER);
    for (const [i, cell] of [115, 70, 65, 71, 68, 94, 92, 124, 109].entries()) {
      const y = low + i * 4.14;
      notice(s, w, front, 'N', cell, 0.24, 2.54, y + 0.32, y + 2.06, 0.29, 0.64);
    }
  }
}

function school(s: Solids, w: Walls, e: Edge) {
  // Two signs facing either side of the bend. One public listing gives
  // 7.7 by 5.3 m for an advertising face at this corner.
  const f = e(4), turn = e(5), d = 0.25, joint = mitre(turn, f, d);
  const a = -joint, b = a + 7.7, c = turn.L + joint;
  rack(s, f, 0.53, 7.17, [49, 49, 46.6, 46.6], 56.42, 0.72, 3);
  rack(s, turn, 7.65, 14.59, 49, 56.42, 0.75, 3);
  cabinet(s, f, a, b, 51.25, 56.55, d, -0.09);
  f.board(w, 'L', 8, a, b, 51.25, 56.55, d);
  floods(s, f, a + 0.31, b - 0.31, 56.55, d, 5);
  cabinet(s, turn, c - 7.7, c, 51.22, 56.52, d, -0.09);
  // F38 advertises the same language school without quoting another floor.
  for (const [i, cell] of [36, 38, 37].entries()) {
    const y = 51.22 + i * 5.30 / 3;
    turn.board(w, 'F', cell, c - 7.7, c, y, y + 5.30 / 3, d, 0.79);
  }
  floods(s, turn, c - 7.44, c - 0.3, 56.52, d, 5);
  notice(s, w, f, 'E', 6, 0.44, 2.32, 39.91, 45.93, 0.28, 0.78);
}

export function westRoofs(kind: West, out: HouseOut, e: Edge, l: Look): readonly number[] | undefined {
  const s = out.street?.tall ?? out.solids, w = out.walls;
  switch (kind) {
    case 'song': song(s, w, e(0)); return [0, 1, 3];
    case 'wedge': wedge(s, w, e(2)); return [1, 2];
    case 'tracks': tracks(s, w, e); return [4, 5];
    case 'yellow': yellow(s, w, e); return [0, 9];
    case 'moving': moving(s, w, e(1)); return [0, 1];
    case 'arc': glazed(s, w, e, l, true); return [0, 1, 2, 3, 12, 13, 14];
    case 'sweep': glazed(s, w, e, l, false); return [1, 2, 3, 4, 5, 6];
    case 'school': school(s, w, e); return [3, 4, 5];
  }
}
