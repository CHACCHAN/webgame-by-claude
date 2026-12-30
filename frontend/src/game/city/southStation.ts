// 新宿駅南口, either side of the elevated 甲州街道. The surveyed buildings
// start on the floor below the road. Retain that storey, the roofs, and
// every stop. All the dimensions below are absolute elevations in metres.
// Camera fits, measurements and reference credits: docs/realism/koshu/.
import { STATION_NAME, stationLetter } from './eastStation';
import { PANE } from './glazing';
import type { Face, HouseOut, Walls } from './houses';
import { paint, STUFF, type Paint, type Solids } from './mesh';
import { glow, Plane } from './shops';
import { bar } from './shapes';
import { hanging } from './squares';
import { HALL, SHOP, signCell, squareUv } from './signs';

const PORCELAIN = paint('#deddd6', STUFF.tile), STONE = paint('#bdb7ad', STUFF.stone);
const FRAME = paint('#b5bcb8', STUFF.metal), BRONZE = paint('#564d42', STUFF.metal);
const DEEP = paint('#192129', STUFF.paint), SHADE = paint('#3a4649', STUFF.metal);
const REVEAL = paint('#727a7e', STUFF.paint), COPING = paint('#709582', STUFF.paint);
const WINDOW = paint('#526977', STUFF.glass), SEA = paint('#456864', STUFF.glass);
const LIGHT = paint('#f7f2d8', STUFF.board), WARM = paint('#ffe7bd', STUFF.board);
const RED = paint('#d95739', STUFF.board), FLAP = paint('#bb664e', STUFF.paint);
const GREEN = paint('#108742', STUFF.board), CUT = paint('#053e28', STUFF.paint);

// On the near mesh, in a recess or ceiling. The street's lit boards
// share one batch with the existing lamps.
const lit = (out: HouseOut) => out.street?.tall ?? out.solids;
const front = (s: Solids, f: Plane, left: number, right: number, bottom: number, top: number, d: number, c: Paint) =>
  s.quad(f.p(left, bottom, d), f.p(right, bottom, d), f.p(right, top, d), f.p(left, top, d), c);

// Inclined fascia between the two stations of a flight, or at a gable.
function rake(s: Solids, f: Plane, a: number, b: number, y: number, end: number, h: number, back: number, d: number, c: Paint) {
  const p = f.p(a, y, d), q = f.p(b, end, d), r = f.p(b, end + h, d), t = f.p(a, y + h, d);
  s.quad(p, q, r, t, c);
  s.quad(f.p(a, y, back), f.p(b, end, back), q, p, c);
  s.quad(t, r, f.p(b, end + h, back), f.p(a, y + h, back), c);
}

// Two suspended signs and a pair of labels. These strokes use the same
// 100-unit coordinates as the east entrance, with no operator's mark.
const SOUTH = [
  [[9, 22, 91, 22], [50, 8, 50, 39], [13, 92, 13, 39, 87, 39, 87, 91, 77, 91],
    [36, 43, 41, 56], [64, 43, 58, 56], [29, 57, 70, 57], [29, 73, 71, 73], [50, 58, 50, 90]],
  [[14, 91, 14, 17, 86, 17, 86, 91], [14, 84, 86, 84]],
];
const EXPRESS = [
  [[49, 8, 49, 16], [8, 17, 92, 17], [29, 30, 71, 30, 71, 43, 29, 43, 29, 30],
    [11, 92, 11, 55, 89, 55, 89, 91, 78, 91], [33, 67, 67, 67, 67, 81, 33, 81, 33, 67]],
  [[10, 14, 23, 25], [7, 45, 21, 45, 21, 76, 35, 86, 57, 89, 93, 89], [21, 76, 7, 89],
    [33, 19, 91, 19], [62, 8, 62, 77], [38, 34, 85, 34, 85, 49, 38, 49, 38, 34],
    [56, 50, 44, 63, 32, 71], [68, 50, 79, 63, 92, 71]],
  [[32, 28, 26, 52, 19, 67, 9, 83], [61, 26, 75, 54, 84, 82], [75, 14, 81, 25, 7], [87, 10, 93, 21, 7]],
  [[17, 20, 78, 20, 68, 42, 51, 64, 34, 78, 12, 89], [60, 55, 88, 87]],
];
function letters(out: HouseOut, f: Plane, text: number[][][], centre: number, y: number, size: number, step: number, back: number, d: number, ink: Paint) {
  text.forEach((glyph, i) => {
    const x = centre + (i - (text.length - 1) / 2) * step;
    stationLetter(glyph, ink === GREEN ? 10.5 : 8.6,
      (u, v, rear) => f.p(x + (u - 50) * size / 100, y + (50 - v) * size / 100, rear ? back : d),
      lit(out), out.solids, ink, ink === GREEN ? CUT : SHADE);
  });
}

// An opening in the concourse. Feed one room at a time to the city's
// parallax glass. In front of the recess, the door guides and the glazed
// transom have real depth, so they mask different parts at a shallow angle.
function room(out: HouseOut, f: Plane, a: number, b: number, y: number, top: number, d: number, cell: number, seed: number, level: number, open = false) {
  const p = (x: number, h: number) => f.p(x, h, d), w = b - a, h = top - y;
  out.walls.pane(p(a, y), p(b, y), p(b, top), p(a, top), [0, 0, w, h], w, h, seed, cell,
    open ? PANE.open : PANE.hall, level, open ? [w / 2, w - 0.3, 1] : [0, 0, 0]);
}

// Only the visible wall is opened. Its UV origin, the entire lower
// storey and the collision outline stay in their surveyed positions.
const HALL_A = 11.10, HALL_B = HALL_A + (55.82 - HALL_A) * 4 / 7;
const FOOT = 44.53, CEILING = 48.13;
export function southOpening(walls: Walls, f: Plane, low: number, high: number, face: Face) {
  const panel = (a: number, b: number, y: number, top: number) =>
    walls.add(f.x(b), f.z(b), f.x(a), f.z(a), y, top, top, f.zero, a, f.L, face);
  panel(0, f.L, low, FOOT - 0.08);
  panel(0, f.L, CEILING + 0.03, high);
  for (const [a, b] of [[0, HALL_A], [HALL_B, f.L]]) panel(a, b, FOOT - 0.08, CEILING + 0.03);
}

// Looking across the street one sees through four bays into one hall.
// The surface under the station stays closed. The platforms behind this
// point are suggested by signs, service rooms and two converging rows
// of light, all contained by the first 13 m of the measured building.
function concourse(out: HouseOut, f: Plane) {
  const { solids, low } = out, lamps = lit(out), hang = hanging(out), far = -12.6;
  const width = HALL_B - HALL_A, bay = width / 4, deck = paint('#857762', STUFF.board);
  const concrete = paint('#796f61', STUFF.board), dim = paint('#625446', STUFF.board);
  f.box(lamps, HALL_A, HALL_B, FOOT - 0.49, FOOT, far - 0.04, 1.50, deck, 27);
  f.box(lamps, HALL_A, HALL_B, CEILING, CEILING + 0.18, far - 0.04, 0.38, concrete, 40);
  f.box(solids, HALL_A - 0.22, HALL_A, FOOT, CEILING, far - 0.02, 0.38, PORCELAIN, 1);
  f.box(solids, HALL_B, HALL_B + 0.22, FOOT, CEILING, far - 0.02, 0.38, PORCELAIN, 2);
  front(lamps, f, HALL_A, HALL_B, FOOT, CEILING, far - 0.03, dim);
  // The lintel behind the entrance, ticket gates then a second beam.
  for (const z of [-1.18, -6.10, -11.02]) {
    f.box(lamps, HALL_A, HALL_B, CEILING - 0.34, CEILING, z - 0.41, z, concrete, 44);
    f.box(lamps, HALL_A, HALL_B, CEILING - 0.385, CEILING - 0.34, z - 0.24, z - 0.03, WARM, 40);
    for (let j = 1; j < 4; j++) {
      const x = HALL_A + bay * j;
      f.box(lamps, x - 0.32, x + 0.32, FOOT, CEILING - 0.32, z - 0.57, z + 0.13, dim, 15);
      f.box(solids, x - 0.34, x + 0.34, FOOT, FOOT + 0.34, z - 0.59, z + 0.15, SHADE, 31);
      if (z < -10) continue;
      f.box(lamps, x - 0.33, x + 0.33, FOOT + 1.94, FOOT + 2.08, z - 0.58, z + 0.14, GREEN, 15);
      hang(f.p(x - 0.27, FOOT + 0.84, z + 0.15), f.p(x + 0.27, FOOT + 0.84, z + 0.15), 0.82, squareUv('map'), 0.82, 772 + j);
    }
  }
  for (let i = 0; i < 4; i++) {
    const x = HALL_A + bay * (i + 0.5), right = x + bay / 2, left = x - bay / 2;
    const behind = [SHOP.bank, SHOP.reception, HALL.stair, SHOP.store][i];
    room(out, f, left, right, FOOT + 0.05, CEILING - 0.15, far, behind, 797 + i, 0.86, true);
    // Signs, counter window and illuminated route chart at the rear.
    f.box(solids, left + 0.48, right - 0.48, FOOT + 2.28, FOOT + 3.04, -10.40, -10.13, DEEP);
    for (const u of [x - 1.54, x, x + 1.54]) {
      const k = i * 3 + Math.round(u - x) + 2;
      hang(f.p(u - 0.66, FOOT + 2.37, -10.10), f.p(u + 0.66, FOOT + 2.37, -10.10), 0.57,
        squareUv(i % 2 ? 'fares' : 'map'), 0.86, 1112 + k);
      f.box(lamps, u - 0.71, u + 0.71, CEILING - 0.086, CEILING - 0.04, -5.36, -5.10, LIGHT, 40);
    }
    for (const u of [x - 1.2, x + 1.2]) {
      f.box(low, u - 0.038, u + 0.038, FOOT + 3.02, CEILING, -10.31, -10.23, FRAME, 15);
    }
    f.box(lamps, left + 0.32, right - 0.32, FOOT, FOOT + 1.05, -11.91, -11.16, dim, 27);
    f.box(lamps, left + 0.25, right - 0.25, FOOT + 1.05, FOOT + 1.13, -11.96, -11.09, concrete, 27);
    // The gates are behind the first line of columns. The lit green
    // readers and orange flaps remain visible obliquely through the gaps.
    gates(out, f, x, bay - 0.76, FOOT, CEILING, true, i);
    for (let j = 0; j < 3; j++) {
      const u = x + (j - 1) * 1.75;
      for (const z of [-4.57, -9.68]) {
        f.box(lamps, u - 0.076, u + 0.076, CEILING - 0.07, CEILING, z, z + 2.48, WARM, 43);
      }
    }
  }
}

// Shallow platforms behind the survey's deck edge. Each bank of gates
// sits behind the curb line, with indicator bars, flaps, readers and
// overhead wayfinding in front of the deep parallax hall.
function gates(out: HouseOut, f: Plane, x: number, w: number, bottom: number, head: number, station: boolean, i: number) {
  const { low, solids } = out, hang = hanging(out), lamps = lit(out);
  const d = station ? -2.61 : 0.29, reach = station ? 1.61 : 0.14;
  const n = station ? 5 : 6, step = (w - 0.53) / n;
  for (let j = 0; j <= n; j++) {
    const u = x + (j - n / 2) * step;
    f.box(low, u - 0.126, u + 0.126, bottom - 0.02, bottom + 0.98, d - reach, d, FRAME, 27);
    f.box(low, u - 0.118, u + 0.118, bottom + 0.16, bottom + 0.90, d - reach, d + 0.01, SHADE, 11);
    const stop = (j + i) % 5 === 0;
    front(lamps, f, u - 0.09, u + 0.09, bottom + 0.60, bottom + 0.68, d + 0.025, stop ? RED : GREEN);
    if (j < n) {
      front(low, f, u + 0.12, u + 0.28, bottom + 0.41, bottom + 0.75, d - reach / 2, FLAP);
      front(low, f, u + step - 0.28, u + step - 0.12, bottom + 0.41, bottom + 0.75, d - reach / 2, FLAP);
    }
    hang(f.p(u - 0.091, bottom + 0.79, d + 0.03), f.p(u + 0.091, bottom + 0.79, d + 0.03), 0.105, squareUv('gate'), 0.3, j);
  }
  for (const side of [-1, 1]) {
    const u = x + side * w * 0.27;
    const plaque = squareUv(side > 0 ? 'fares' : 'map');
    for (const h of [u - 0.42, u + 0.42]) {
      f.box(low, h - 0.027, h + 0.027, head - 0.27, head, d + 0.04, d + 0.09, FRAME, 15);
    }
    f.box(solids, u - 0.64, u + 0.64, head - 1.04, head - 0.27, d + 0.01, d + 0.12, DEEP, 59);
    hang(f.p(u - 0.57, head - 0.96, d + 0.14), f.p(u + 0.57, head - 0.96, d + 0.14), 0.61, plaque, 0.68, 563 + i);
  }
}

function halls(out: HouseOut, f: Plane, start: number, end: number, n: number, station: boolean) {
  const { solids, low } = out, lamps = lit(out), span = (end - start) / n;
  const head = station ? 48.28 : 48.65, d = station ? 0.34 : 0.116, pier = station ? 1.11 : 0.28;
  for (let i = 0; i <= n; i++) {
    const axis = start + i * span, half = station ? 0.37 : 0.52;
    f.box(solids, axis - half, axis + half, 43.52, head, 0, pier, STONE, 11);
    f.box(low, axis - half - 0.04, axis + half + 0.04, 43.6, 45.27, 0.04, pier + 0.04, SHADE, 27);
    f.box(low, axis - half + 0.04, axis + half - 0.04, head - 0.66, head - 0.60, pier, pier + 0.04, FRAME, 8);
    if (i === n) break;
    const a = axis + half, b = axis + span - half, x = (a + b) / 2;
    const door = station ? i < 4 : i === 3 || i === 4;
    const bottom = station ? (door ? FOOT : 44.22 + i * 0.104) : 44.89 - Math.abs(i - 3) * 0.096;
    const roomId = door ? (i === 3 ? SHOP.reception : HALL.stair)
      : [HALL.stone, SHOP.cafe, HALL.late, SHOP.clothes, HALL.garden][i % 5];
    if (!(station && door)) room(out, f, a, b, bottom, head - 0.16, d, roomId, 3167 + i, door ? 1.16 : 0.78, door);
    front(solids, f, a, b, 43.52, bottom, d, REVEAL);
    // At the top: the ribbed ceiling over the entrance and the line
    // of lights just behind its front edge.
    const lip = station ? 1.65 : 1.41;
    f.box(solids, a, b, head - 0.16, head, d - 0.02, lip, REVEAL, 43);
    f.box(lamps, a + 0.23, b - 0.23, head - 0.185, head - 0.16, lip - 0.42, lip - 0.29, WARM, 40);
    if (door) {
      f.box(solids, a, b, head - 0.94, head - 0.32, d + 0.05, d + 0.27, DEEP);
      front(lamps, f, a, b, head - 0.95, head - 0.84, d + 0.29, GREEN);
      for (const col of [-1, 1]) {
        const u = x + col * (b - a) * 0.4;
        f.box(low, u - 0.034, u + 0.034, head - 0.32, head - 0.16, d + 0.12, d + 0.19, FRAME, 15);
        front(lamps, f, u - 0.28, u + 0.28, head - 0.74, head - 0.40, d + 0.29, col > 0 ? WARM : LIGHT);
      }
      if (!station) gates(out, f, x, b - a, bottom, head, false, i);
    } else {
      for (const at of [0.25, 0.5, 0.75]) {
        const u = a + at * (b - a);
        f.box(solids, u - 0.034, u + 0.034, bottom, head - 0.16, d, d + 0.074, SHADE, 11);
      }
      f.box(solids, a, b, head - 1.21, head - 1.12, d, d + 0.081, SHADE, 56);
      f.box(low, a, b, bottom + 0.88, bottom + 0.93, d, d + 0.083, FRAME, 56);
    }
    // Only the directional field has the elevated deck. Do not bake
    // concourse light on the ground floor, under the railway bridge.
    glow(out.glows, f, x, (b - a) / 2, bottom + 1.49, d, [1, 0.77, 0.52], 0, 1.38, door ? 1.12 : 0.55, 0);
  }
}

// A pitched opening at each end of the lower station building. The
// diagonal of the stair passes behind the painted steel mullions.
function gable(out: HouseOut, f: Plane, left: number, right: number) {
  const { solids, low } = out, x = (left + right) / 2, a = x - 3.65, b = x + 3.65;
  const shoulder = 56.04, peak = 57.79, tint = paint('#b78856', STUFF.board);
  f.box(solids, left, right, 43.34, 58.44, -0.17, 0.29, STONE);
  f.box(solids, left, right, 58.44, 58.61, -0.13, 0.38, FRAME);
  for (const [u, v, y, z] of [[a, x, shoulder, peak], [x, b, peak, shoulder]]) {
    rake(solids, f, u, v, y - 0.1, z - 0.1, 0.28, 0.29, 0.99, BRONZE);
  }
  for (const u of [a, b]) f.box(solids, u - 0.12, u + 0.12, 46.68, shoulder, 0.29, 0.99, BRONZE, 11);
  f.box(solids, a - 0.13, b + 0.13, 46.37, 46.86, 0.29, 1.04, FRAME);
  // Windows on three levels, with a darker landing and a lit gable.
  for (const [i, y] of [46.86, 49.89, 52.99].entries()) {
    room(out, f, a, b, y, y + 3.06, 0.37, [HALL.stone, HALL.stair, SHOP.lobby][i], 3323 + i, [0.45, 0.59, 0.36][i]);
    f.box(solids, a, b, y - 0.04, y + 0.14, 0.31, 0.85, BRONZE, 56);
    f.box(lit(out), a + 0.09, b - 0.09, y + 0.16, y + 0.22, 0.36, 0.52, WARM, 40);
  }
  lit(out).tri(f.p(a, shoulder, 0.37), f.p(b, shoulder, 0.37), f.p(x, peak, 0.37), tint);
  rake(solids, f, a, b, 49.93, 53.27, 0.44, 0.38, 0.57, SHADE);
  rake(low, f, a, b, 50.88, 54.22, 0.068, 0.38, 0.58, BRONZE);
  f.box(solids, a, b, shoulder - 0.1, shoulder, 0.32, 0.83, BRONZE, 56);
  for (let i = 1; i < 6; i++) {
    const u = a + i * (b - a) / 6, top = peak - Math.abs(i - 3) * (peak - shoulder) / 3;
    f.box(solids, u - 0.054, u + 0.054, 46.82, top, 0.58, 0.91, BRONZE, 11);
  }
  for (let i = 1; i < 4; i++) {
    const u = a + i * (b - a) / 4;
    f.box(low, u - 0.88, u + 0.88, 44.72, 46.22, 0.29, 0.34, BRONZE);
    hanging(out)(f.p(u - 0.74, 44.81, 0.37), f.p(u + 0.74, 44.81, 0.37),
      1.31, squareUv(i === 2 ? 'map' : 'fares'), 0.48, 673 + i);
  }
}

// The high return on the east side has a clock in a square band of
// windows. The existing survey gives the stepped parts behind the tower.
function returnWall(out: HouseOut, f: Plane) {
  const { solids, low } = out, a = 91.02, b = 121.26, centre = 101.8;
  f.box(solids, a, b, 43.49, 77.78, -0.16, 0.16, PORCELAIN);
  for (const h of [48.39, 65.03, 70.23, 74.14]) {
    f.box(solids, a, b, h - 0.36, h, 0.16, 0.45, FRAME, 56);
    front(solids, f, a, b, h, h + 0.21, 0.21, COPING);
  }
  for (const [left, right] of [[a, 109.12], [114.7, b]]) {
    for (const [y, end] of [[44.26, 48.03], [65.41, 69.81]]) {
      const n = right - left > 7 ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const x = left + (right - left) * i / n;
        room(out, f, x, x + (right - left) / n, y, end, 0.22, HALL.stone, 988 + i, 0.64);
      }
      for (let i = 1; i < n * 3; i++) {
        const x = left + (right - left) * i / (3 * n);
        f.box(solids, x - 0.066, x + 0.066, y, end, 0.22, 0.34, FRAME, 11);
      }
    }
    for (let i = 1; i < 8; i++) {
      const x = left + (right - left) * i / 8;
      front(low, f, x - 0.016, x + 0.016, 48.61, 64.66, 0.18, REVEAL);
    }
    for (let i = 1; i < 6; i++) front(low, f, left, right, 48.6 + 2.7 * i, 48.63 + 2.7 * i, 0.19, REVEAL);
  }
  f.box(solids, 109.12, 114.70, 44.11, 77.37, 0.16, 0.59, STONE);
  f.box(solids, 109.56, 114.26, 45.39, 73.42, 0.59, 0.68, COPING, 11);
  f.box(solids, 109.84, 113.98, 45.72, 73.47, 0.68, 0.78, PORCELAIN, 11);
  rake(solids, f, 109.56, 111.91, 73.36, 74.46, 0.25, 0.59, 0.84, COPING);
  rake(solids, f, 111.91, 114.26, 74.46, 73.36, 0.25, 0.59, 0.84, COPING);
  for (const x of [109.88, 113.94]) front(lit(out), f, x - 0.055, x + 0.055, 48.38, 73.32, 0.81, WARM);
  f.box(solids, centre - 1.77, centre + 1.77, 65.83, 69.37, 0.18, 0.39, SHADE);
  const at = (i: number, r: number) => f.p(centre + Math.sin(i * Math.PI / 6) * r, 67.6 + Math.cos(i * Math.PI / 6) * r, 0.425);
  for (let i = 0; i < 12; i++) {
    bar(low, at(i, 1.37), at(i, 1.56), 0.052, 0.052, 4, FRAME);
    bar(low, at(i, 1.58), at(i + 1, 1.58), 0.043, 0.043, 4, FRAME);
  }
  for (const i of [10.28, 3.42]) bar(lit(out), at(i, -0.11), at(i, i > 6 ? 0.92 : 1.29), 0.068, 0.049, 5, LIGHT);
}

function station(out: HouseOut, f: Plane) {
  const { solids, low, walls } = out, lamps = lit(out);
  const west = 10.66, east = 77.17;
  // Granular seams run to either side of the posters, not across them.
  gable(out, f, 0.06, west);
  gable(out, f, east, 91);
  halls(out, f, HALL_A, 55.82, 7, true);
  concourse(out, f);
  f.box(solids, 11.10, 77.15, 43.43, 44.11, 0, 1.52, REVEAL, 27);
  f.box(solids, 56.19, east, 43.38, 48.28, -0.1, 0.41, STONE, 11);
  for (let i = 0; i < 4; i++) {
    const a = 56.51 + i * 5.12, b = a + 4.72;
    room(out, f, a, b, 45.23, 48.03, 0.46, i === 1 ? HALL.stair : HALL.late, 837 + i, 0.82);
    for (let j = 1; j < 4; j++) {
      const u = a + (b - a) * j / 4;
      f.box(low, u - 0.04, u + 0.04, 45.23, 48.03, 0.46, 0.55, FRAME, 11);
    }
  }
  // The west bearing wall steps up over the opening. The sill, soffit
  // lighting and cornice each return into it.
  f.box(solids, west, east, 48.28, 56.09, -0.16, 0.47, PORCELAIN);
  f.box(solids, west, east, 48.20, 48.49, 0.43, 1.76, FRAME);
  f.box(solids, west, east, 48.49, 48.58, 0.46, 1.79, BRONZE);
  f.box(solids, west, east, 49.64, 49.92, 0.47, 0.54, COPING, 56);
  f.box(solids, west, east, 53.27, 54.20, 0.47, 0.53, DEEP, 8);
  f.box(solids, west, east, 54.17, 55.88, 0.47, 0.79, PORCELAIN, 56);
  f.box(solids, west, east, 55.88, 56.17, 0.43, 0.84, COPING, 56);
  for (let i = 1; i < 34; i++) {
    const u = west + (east - west) * i / 34;
    f.box(solids, u - 0.043, u + 0.043, 53.27, 54.17, 0.53, 0.73, FRAME, 11);
    front(low, f, u - 0.026, u + 0.026, 54.17, 55.88, 0.804, STONE);
    front(low, f, u - 0.026, u + 0.026, 48.58, 49.64, 0.49, STONE);
    front(low, f, u - 0.026, u + 0.026, 49.92, 53.27, 0.49, STONE);
  }

  // Station name in front of its own steel gantry. Each channel falls
  // behind the strokes. The pale rails can be seen through the lettering.
  const wires = !out.relief && out.street?.wires;
  for (let i = 0; i <= 24; i++) {
    const x = west + (east - west) * i / 24;
    if (wires) wires.line([f.p(x, 55.94, -0.28), f.p(x, 57.14, -0.28)], 0.031);
    else f.box(low, x - 0.031, x + 0.031, 55.94, 57.14, -0.313, -0.247, FRAME, 15);
  }
  for (const y of [56.65, 57.14]) {
    if (wires) wires.line([f.p(west, y, -0.28), f.p(east, y, -0.28)], 0.029);
    else f.box(low, west, east, y - 0.029, y + 0.029, -0.31, -0.25, FRAME, 63);
  }
  for (const x of [19.1, 23.3, 27.55, 31.65]) {
    f.box(solids, x - 0.071, x + 0.071, 55.89, 59.18, 0.05, 0.20, SHADE, 31);
    rake(solids, f, x - 0.54, x + 0.54, 56.07, 57.41, 0.074, 0.19, 0.27, REVEAL);
  }
  for (const y of [56.43, 57.42, 58.32, 59.06]) f.box(solids, 18.68, 32.01, y - 0.045, y + 0.045, 0.2, 0.31, FRAME, 63);
  letters(out, f, STATION_NAME, 25.36, 57.72, 3.56, 4.19, 0.30, 0.85, GREEN);
  f.box(solids, 28.37, 32.17, 47.31, 48.07, 0.45, 1.38, CUT);
  letters(out, f, SOUTH, 30.27, 47.71, 0.63, 0.83, 1.38, 1.445, LIGHT);
  for (const x of [28.61, 31.94]) f.box(low, x - 0.031, x + 0.031, 48.07, 48.21, 1.14, 1.22, FRAME, 15);

  // Tourism posters already drawn for this game's sign atlas. Leave
  // several of the measured lamp positions clear of the printing.
  for (const [a, b, i] of [[19.36, 31.46, 6], [36.16, 47.38, 14]]) {
    const poster = signCell('L', i);
    f.box(solids, a - 0.10, b + 0.10, 49.08, 53.36, 0.47, 0.63, BRONZE);
    f.board(walls, 'L', i, a, b, 49.15, 53.29, 0.65, poster.lit * 0.76);
    glow(out.glows, f, (a + b) / 2, (b - a) / 2, 51.22, 0.65, poster.mean, 0, 2.07, poster.lit * 0.76);
  }
  const uplight = paint('#ebd075', STUFF.board);
  for (const x of [11.86, 15.7, 19.91, 23.96, 28.61, 33.06, 37.71, 41.79, 46.12, 50.28, 54.85, 59.55, 63.84, 71.8, 76.38]) {
    const top = (x > 19 && x < 32) || (x > 36 && x < 48) ? 48.98 : 50.45;
    f.box(solids, x - 0.16, x + 0.16, top - 0.32, top - 0.09, 0.46, 0.88, REVEAL, 59);
    f.box(lamps, x - 0.125, x + 0.125, top - 0.09, top, 0.73, 0.88, uplight, 27);
  }
  for (const x of [20.44, 23.78, 27.12, 30.45, 37.29, 40.34, 43.39, 46.44]) {
    bar(solids, f.p(x, 56.02, 0.74), f.p(x, 54.47, 2.28), 0.058, 0.058, 5, FRAME);
    f.box(solids, x - 0.29, x + 0.29, 54.38, 54.57, 2.11, 2.58, FRAME, 31);
    f.box(lamps, x - 0.28, x + 0.28, 54.36, 54.38, 2.12, 2.57, LIGHT, 32);
  }
}

// The fritted glass on the bus side is brightest at the foot of each
// pane. Vary the vertices of a single quad rather than stacking strips.
function frit(s: Solids, f: Plane, a: number, b: number, y: number, high: number, d: number, bottom: Paint, top: Paint) {
  const point = (u: number, v: number, ink: Paint) =>
    s.vertex(f.x(u, d), v, f.z(u, d), f.nx, 0, f.nz, ink);
  const p = point(a, y, bottom), q = point(b, y, bottom), r = point(b, high, top), t = point(a, high, top);
  s.index.push3(p, q, r);
  s.index.push3(r, t, p);
}

// Horizontal strips either side of the central expansion joint. The two
// screens stop at the stair, where the glass continues to the ceiling.
function ribbon(out: HouseOut, f: Plane, a: number, b: number, panes: number) {
  const { solids, low } = out, lamps = lit(out), width = (b - a) / panes;
  f.box(solids, a, b, 48.65, 62.3, 0.03, 0.17, SEA, 59);
  const feet = ['#bcac85', '#cec099', '#b4a581', '#c4b28e'].map((s) => paint(s, STUFF.board));
  const tint = ['#414941', '#494d43', '#34403b', '#4a4e45'].map((s) => paint(s, STUFF.board));
  for (const [y, sill] of [[48.92, 51.48], [54.98, 57.97]]) {
    f.box(solids, a, b, y - 0.26, y, 0.17, 0.69, SHADE, 56);
    f.box(solids, a, b, sill, sill + 0.09, 0.17, 0.61, FRAME, 56);
    front(solids, f, a, b, sill + 0.09, y + 5.89, 0.19, WINDOW);
    for (let i = 0; i < panes; i++) {
      const u = a + i * width, v = u + width;
      const seed = (i * 7 + Math.floor(y) + (i % 5 < 2 ? 1 : 0)) % 4;
      frit(lamps, f, u, v, y, sill, 0.43, feet[seed], tint[seed]);
      if (i % 4 === 0) {
        room(out, f, u, Math.min(b, u + 4 * width), sill + 0.12, y + 5.71, 0.215, HALL.late, 553 + i, i % 3 ? 0.31 : 0.56);
      }
      if (i) {
        f.box(low, u - 0.041, u + 0.041, y + 0.18, y + 0.33, 0.56, 0.62, SHADE, 8);
        f.box(low, u - 0.041, u + 0.041, sill - 0.33, sill - 0.18, 0.56, 0.62, SHADE, 8);
        f.box(solids, u - 0.036, u + 0.036, y, sill, 0.43, 0.57, FRAME, 11);
        f.box(low, u - 0.042, u + 0.042, sill + 0.08, y + 5.85, 0.2, 0.33, SHADE, 11);
      }
    }
    const h = (sill - y) / 2;
    glow(out.glows, f, (a + b) / 2, (b - a) / 2, y + h, 0.43, [0.42, 0.34, 0.26], 0, h, 0.86);
    // White support behind the lip, then the continuous slot of the
    // air intake with deeper shadows than the occupied floors.
    front(solids, f, a, b, y + 4.62, y + 5.85, 0.35, DEEP);
    f.box(solids, a, b, y + 4.56, y + 4.71, 0.31, 0.61, FRAME, 56);
    for (let i = 1; i < panes; i += 2) {
      const u = a + i * width;
      f.box(solids, u - 0.10, u + 0.10, y + 4.65, y + 5.85, 0.32, 0.58, FRAME, 11);
    }
  }
  f.box(solids, a, b, 60.79, 62.43, 0.16, 0.58, PORCELAIN, 56);
  f.box(solids, a, b, 62.43, 62.57, 0.03, 0.70, FRAME);
}

// A pair of parallel escalators, glimpsed below the transfer level.
// The upper flight changes direction behind the vertical glazing bars.
// Treads belong to the near mesh only. Their pitch follows the handrail.
function flight(out: HouseOut, f: Plane, a: number, b: number, y: number, end: number, d: number, n: number) {
  const { solids, low } = out, w = (b - a) / n, rise = (end - y) / n;
  rake(solids, f, a, b, y - 0.53, end - 0.53, 0.77, d - 0.08, d, SHADE);
  rake(solids, f, a, b, y + 0.24, end + 0.24, 0.76, d - 0.06, d, WINDOW);
  for (let i = 0; i < n; i++) {
    const x = a + i * w, high = y + (i + 0.5) * rise;
    f.box(low, x, x + w, high - Math.abs(rise), high, d, d + 0.042, REVEAL, 27);
    front(low, f, x, x + w, high - 0.032, high, d + 0.046, FRAME);
  }
  for (const h of [0.28, 1.02]) {
    rake(solids, f, a, b, y + h, end + h, 0.104, d - 0.04, d + 0.075, FRAME);
    rake(lit(out), f, a, b, y + h - 0.05, end + h - 0.05, 0.05, d + 0.01, d + 0.07, LIGHT);
  }
}

// The same 2.74 m spacing sets the ceiling lights and the pattern on
// the wall under the escalator. Each pool widens towards the floor.
// Interpolate on the existing sign material so the lamps switch off
// with the night, without any overlaid films or separate draw calls.
const FIRST = 38.4, INTERVAL = 2.74;
function tiledWall(s: Solids, f: Plane, a: number, b: number) {
  const colours = [
    ['#534f48', '#575147', '#595349'],
    ['#574f47', '#786f64', '#867a6a'],
    ['#403a34', '#61574b', '#a9987a'],
    ['#37312b', '#443c34', '#b1a084'],
    ['#36302c', '#39332f', '#665848'],
  ].map((row) => row.map((c) => paint(c, STUFF.board)));
  const heights = [44.31, 46.03, 47.35, 48.04, 48.52], rows = heights.length;
  let last = -1;
  const line = (x: number, k: number) => {
    const start = s.count;
    for (let i = 0; i < rows; i++) {
      s.vertex(f.x(x, 0.176), heights[i], f.z(x, 0.176), f.nx, 0, f.nz, colours[i][k]);
      if (last < 0 || !i) continue;
      s.index.push3(last + i - 1, start + i - 1, start + i);
      s.index.push3(start + i, last + i, last + i - 1);
    }
    last = start;
  };
  line(a, 1);
  for (let n = 33; n <= 40; n++) {
    const x = FIRST + n * INTERVAL;
    for (const j of [-1, 0, 1, 2]) {
      const u = x + j * INTERVAL / 4;
      if (u > a && u < b) line(u, 2 - Math.abs(j));
    }
  }
  line(b, 0);
}

function stair(out: HouseOut, f: Plane) {
  const { solids, low, walls } = out, lamps = lit(out);
  const a = 128.68, b = 157.84, d = (b - a) / 13;
  f.box(solids, a, b, 43.34, 48.8, 0.02, 0.15, PORCELAIN);
  // Washer lights fall on square tiles behind the map and the two
  // ticket machines. The same wall continues under the lower flight.
  const hang = hanging({ walls });
  tiledWall(lamps, f, a, 150.26);
  for (let i = 0; i < 3; i++) {
    const x = a + 1.44 + i * 3.11;
    if (i < 2) {
      f.box(solids, x, x + 1.76, 44.71, 47.91, 0.15, 0.23, FRAME, 27);
      for (const u of [x + 0.11, x + 0.93]) {
        hang(f.p(u, 45.47, 0.251), f.p(u + 0.72, 45.47, 0.251), 1.09, squareUv('tickets'), 0.61, 317 + i);
      }
      f.box(low, x, x + 1.76, 45.36, 45.42, 0.23, 0.38, SHADE);
      hang(f.p(x + 0.24, 46.68, 0.251), f.p(x + 1.52, 46.68, 0.251), 1.13, squareUv('fares'), 0.75, 347 + i);
    } else {
      f.box(solids, x, x + 2.18, 45.29, 47.46, 0.15, 0.23, SHADE);
      hang(f.p(x + 0.06, 45.35, 0.251), f.p(x + 2.12, 45.35, 0.251), 2.05, squareUv('map'), 0.72, 349);
    }
  }
  room(out, f, 150.26, 157.71, 44.31, 48.8, 0.18, HALL.stair, 477, 0.67);
  flight(out, f, 141.48, 148.67, 48.75, 44.93, 0.27, 23);
  for (const x of [149.21, 154.53, 156.39]) {
    f.box(solids, x - 0.39, x + 0.39, 43.54, 48.84, 0.18, 0.44, STONE, 11);
    f.box(low, x - 0.395, x + 0.395, 44.01, 45.11, 0.20, 0.45, SHADE, 11);
  }
  for (const x of [150.06, 151.68, 153.30]) {
    f.box(solids, x, x + 0.10, 44.3, 48.82, 0.18, 0.36, SHADE, 11);
    f.box(low, x + 0.1, x + 1.62, 46.78, 46.84, 0.20, 0.34, SHADE, 56);
  }

  // Clear curtain wall: the recessed rooms are broken up by two dark
  // balustrades and a continuous spandrel under the lower landing.
  f.box(solids, a, b, 48.79, 62.37, 0.01, 0.21, SEA);
  for (const [i, base] of [51.31, 57.69].entries()) {
    const top = i ? 61.95 : 57.69;
    for (let j = 0; j < 5; j++) {
      const x = a + j * 2.6 * d;
      room(out, f, x, x + 2.6 * d, base, top, 0.24, [SHOP.reception, HALL.stone, HALL.stair, HALL.late, HALL.garden][i ? j : 4 - j],
        500 + 5 * i + j, [0.51, 0.36, 0.68, 0.42, 0.33][(i * 3 + j) % 5]);
    }
    for (let j = 0; j < 10; j++) {
      const x = a + (j + 0.5) * 1.3 * d;
      front(lamps, f, x - 0.29, x + 0.29, top - 0.67, top - 0.59, 0.26, LIGHT);
    }
  }
  flight(out, f, 135.52, 146.62, 51.41, 57.44, 0.37, 33);
  for (const [x, end, y, high] of [[a, b, 48.97, 51.48], [a, a + 3 * d, 54.94, 57.86], [a + 8 * d, a + 11 * d, 54.94, 57.86]]) {
    f.box(solids, x, end, y, high, 0.21, 0.53, SEA);
    f.box(solids, x, end, high - 0.062, high + 0.022, 0.48, 0.59, FRAME, 56);
  }
  // Individual suspended fins at the glass corner, with narrower spacing.
  for (let j = 0; j <= 17; j++) {
    const x = a + (j < 11 ? j : 11 + (j - 11) / 3) * d;
    f.box(solids, x - 0.045, x + 0.045, 48.87, 62.08, 0.49, j < 11 ? 0.635 : 0.88, FRAME, 11);
    if (j > 0 && j < 11) {
      for (const h of [51.61, 54.83, 58.06, 61.88]) {
        f.box(low, x - 0.112, x + 0.112, h - 0.078, h + 0.078, 0.62, 0.68, SHADE, 11);
      }
    }
  }
  for (const h of [48.84, 51.53, 54.88, 57.97, 61.93]) {
    f.box(solids, a, b, h - 0.027, h + 0.031, 0.49, 0.61, FRAME, 56);
  }
  f.box(solids, a, b, 62.02, 62.55, 0.08, 0.86, FRAME);
  f.box(solids, 139.07, 146.41, 51.82, 51.93, 0.56, 0.78, SHADE);
  f.box(solids, 139.07, 146.41, 52.64, 52.75, 0.56, 0.78, SHADE);
  letters(out, f, EXPRESS, 142.74, 52.29, 1.35, 1.78, 0.75, 0.93, LIGHT);
  glow(out.glows, f, 142.74, 3.61, 52.29, 0.94, [1, 0.96, 0.87], 0, 0.63, 0.73);
}

function terminal(out: HouseOut, f: Plane) {
  const { solids, low } = out, lamps = lit(out);
  halls(out, f, 38.11, 128.11, 11, false);
  ribbon(out, f, 37.02, 82.42, 28);
  ribbon(out, f, 82.42, 128.68, 28);
  stair(out, f);
  // A recessed intake, the high opaque eastern bay and its fan cover.
  f.box(solids, 37.02, 82.42, 62.57, 65.44, -0.09, 0.26, PORCELAIN);
  f.box(solids, 37.12, 82.32, 62.63, 63.2, 0.26, 0.30, SHADE, 8);
  for (let i = 0; i < 3; i++) {
    const y = 62.69 + 0.18 * i;
    f.box(low, 37.12, 82.32, y, y + 0.069, 0.30, 0.45, FRAME, 56);
  }
  f.box(solids, 82.11, 82.74, 48.78, 62.56, 0.18, 0.83, FRAME);
  f.box(solids, 37.04, 37.85, 43.62, 62.44, 0, 0.47, PORCELAIN, 11);
  f.box(solids, 37.04, 37.85, 48.74, 62.44, 0.45, 0.72, PORCELAIN, 11);
  // Painted soffit with a return at the deep end. At night the gaps
  // between the lights show the real depth of the eave.
  f.box(solids, 37.06, 157.88, 48.53, 48.85, 0.11, 1.85, SHADE);
  f.box(solids, 37.06, 157.88, 48.85, 48.96, 0.67, 1.91, FRAME);
  for (let i = 0; i < 44; i++) {
    const x = FIRST + i * INTERVAL;
    f.box(low, x - 0.41, x + 0.41, 48.47, 48.53, 0.41, 1.72, REVEAL, 43);
    f.box(lamps, x - 0.18, x + 0.18, 48.441, 48.47, 0.58, 1.62, WARM, 40);
  }
  f.box(solids, 99.48, 110.81, 49.17, 50.86, 0.52, 0.78, SHADE);
  letters(out, f, STATION_NAME, 105.14, 50.04, 1.42, 1.84, 0.78, 0.91, LIGHT);
  f.box(solids, 43.02, 48.26, 49.15, 53.99, 0.21, 0.75, FRAME);
  f.board(out.walls, 'O', 7, 43.12, 48.16, 49.25, 53.89, 0.78, 0.82);
}

// Look for the surveyed wall, not the building's ordinal in a tile.
// A new survey must still have the two ends, floor and roof to match.
export function southFacade(out: HouseOut, source: Plane, roof: number): boolean {
  const c = out.corner;
  if (!c) return false;
  const match = (ax: number, az: number, bx: number, bz: number, base: number, top: number) =>
    Math.abs(roof - top) < 0.12 && Math.abs(source.zero - base) < 0.12 &&
    Math.hypot(source.ax + c[0] - ax, source.az + c[1] - az) < 0.14 &&
    Math.hypot(source.bx + c[0] - bx, source.bz + c[1] - bz) < 0.14;
  const gate = source.rx > 0 && match(-783.21, 1168.8, -902.22, 1192.32, 36.9, 55.7);
  if (!gate && !match(-889.30, 1242.68, -734.47, 1211.54, 35.5, 62)) return false;
  const f = new Plane(source.ax, source.az, source.bx, source.bz, 0, source.L);
  if (gate) {
    station(out, f);
    returnWall(out, f);
  } else terminal(out, f);
  return true;
}
