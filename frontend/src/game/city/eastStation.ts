// 新宿駅東口: a measured face and the small covered stair on its forecourt.
// No brand artwork. Dimensions inferred from the survey and a photograph
// are documented in SHINJUKU.md. The existing canopy and gates stay put.
import type { HouseOut } from './houses';
import { PANE } from './glazing';
import { paint, STUFF, type V3 } from './mesh';
import { glow, type Plane } from './shops';
import { HALL, signCell, squareUv } from './signs';
import { frame, hanging } from './squares';
import { bar } from './shapes';
import { STATIONS, placeOf } from './stations';

const EAST = STATIONS.find((s) => s.name === 'east')!;
const TILE = paint('#dcd9d0', STUFF.tile), PANEL = paint('#d8d9de', STUFF.paint), GRILLE = paint('#727982', STUFF.metal);
const MULLION = paint('#464e55', STUFF.metal), RECESS = paint('#2e353b', STUFF.paint), GLASS = paint('#516773', STUFF.glass);
const BRIGHT = paint('#a9b3b8', STUFF.metal);
const LIGHT = paint('#f5f5de', STUFF.board), GREEN = paint('#08663b', STUFF.board), EDGE = paint('#053421', STUFF.paint);

// Short straight strokes in a 100-unit square, read from above. No logo.
const NAME = [
  [ // 新
    [25, 9, 25, 17], [7, 18, 42, 18], [14, 20, 19, 36], [37, 20, 31, 36],
    [5, 39, 42, 39], [9, 57, 43, 57], [25, 42, 25, 92],
    [21, 58, 6, 81], [28, 62, 38, 73],
    [57, 17, 89, 9], [57, 18, 57, 54], [57, 53, 54, 73], [54, 73, 47, 90],
    [56, 42, 94, 42], [77, 44, 77, 92],
  ],
  [ // 宿
    [50, 8, 50, 15], [8, 17, 92, 17], [8, 17, 8, 28], [92, 17, 92, 28],
    [26, 31, 16, 47], [16, 47, 6, 56], [19, 46, 19, 92],
    [37, 35, 94, 35], [65, 36, 59, 50],
    [40, 52, 86, 52], [40, 52, 40, 92], [86, 52, 86, 92],
    [41, 70, 85, 70], [41, 87, 85, 87],
  ],
  [ // 駅
    [9, 11, 46, 11], [9, 11, 9, 54], [28, 13, 28, 53],
    [10, 26, 43, 26], [10, 40, 43, 40], [10, 54, 45, 54],
    [45, 55, 42, 83], [42, 83, 38, 90], [38, 91, 28, 91],
    [8, 65, 5, 83, 6], [17, 65, 18, 81, 5.6], [25, 65, 28, 78, 5.6], [33, 63, 35, 72, 5.6],
    [58, 11, 89, 11], [89, 11, 89, 43], [58, 43, 89, 43],
    [58, 11, 58, 56], [58, 56, 57, 76], [57, 76, 52, 91],
    [71, 45, 77, 66], [77, 66, 84, 80], [84, 80, 94, 90],
  ],
];

function stationName({ solids }: HouseOut, f: Plane) {
  const scale = 1.56 / 100;
  NAME.forEach((letter, i) => {
    for (const [ax, ay, bx, by, w = 9.1] of letter) {
      const l = Math.hypot(bx - ax, by - ay);
      const dx = w * (bx - ax) / (2 * l), dy = w * (by - ay) / (2 * l);
      const p = (x: number, y: number, d: number) => f.p(15.68 + (i - 1) * 1.96 + (x - 50) * scale, 8.58 + (50 - y) * scale, d);
      const points = (d: number) => [
        p(ax - dx - dy, ay - dy + dx, d), p(bx + dx - dy, by + dy + dx, d),
        p(bx + dx + dy, by + dy - dx, d), p(ax - dx + dy, ay - dy - dx, d),
      ];
      const a = points(0.26), b = points(0.49);
      solids.quad(b[0], b[1], b[2], b[3], GREEN);
      for (let j = 0; j < 4; j++) {
        const k = (j + 1) % 4;
        solids.quad(a[j], a[k], b[k], b[j], EDGE);
      }
    }
  });
}

/** Test the length, height, bearing and position on the measured wall,
 * not a building index. If the survey changes, fall back to the usual shop. */
export function eastFacade(out: HouseOut, f: Plane, h: number): boolean {
  const corner = out.corner;
  if (!corner || Math.abs(f.L - 36.48) > 0.12 || Math.abs(h - 32.3) > 0.35 ||
    f.rx * EAST.dx + f.rz * EAST.dz < 0.999 || Math.hypot(f.x(13.47) + corner[0] - EAST.x, f.z(13.47) + corner[1] - EAST.z) > 0.24) return false;
  const { solids, walls, low } = out, right = f.L - 0.04;
  // The deep reveal and the strip of windows immediately over the entrance.
  f.box(solids, 0.04, right, 4.57, h - 0.02, 0.012, 0.10, TILE);
  const band = (x: number, y: number, w: number, height: number, n: number) => {
    f.box(solids, x - 0.09, x + w + 0.09, y - 0.086, y + height + 0.086, 0.10, 0.17, MULLION);
    f.box(solids, x, x + w, y, y + height, 0.17, 0.20, GLASS, 8);
    for (let i = 1; i < n; i++) {
      const u = x + w * i / n;
      f.box(solids, u - 0.026, u + 0.026, y, y + height, 0.20, 0.26, GRILLE);
    }
    f.box(solids, x - 0.12, x + w + 0.12, y - 0.10, y - 0.03, 0.18, 0.375, PANEL);
  };
  band(5.82, 4.72, 26.8, 2.63, 16);
  for (let k = 0; k < 4; k++) {
    const x = 5.83 + k * 6.70, y = 4.73, w = 6.68, height = 2.61, p = (u: number, v: number) => f.p(x + u, y + v, 0.211);
    walls.pane(p(0, 0), p(w, 0), p(w, height), p(0, height), [0, 0, w, height], w, height, 993 + k, HALL.stone, PANE.hall, 0.53);
  }
  // Rectangular spandrels, a window set into the top band and its shorter companion.
  f.box(solids, 0.1, right - 0.08, 9.57, 30.57, 0.105, 0.14, paint('#93989a', STUFF.paint));
  for (let k = 0; k < 6; k++) {
    const y = 10.70 + k * 3.35;
    f.box(solids, 0.13, right - 0.14, y, y + 1.75, 0.145, 0.18, RECESS, 8);
  }
  band(24.37, 24.18, 8.03, 2.56, 6);
  band(27.35, 28.12, 5.05, 1.83, 4);
  // Blade ends, top and bottom are visible when passing under the building.
  // Leave the openings clear: do not let a fin show across a window or the poster.
  for (let k = 0; k < 45; k++) {
    const y = 9.49 + 0.475 * k;
    const slat = (a: number, b: number) => f.box(solids, a, b, y - 0.053, y + 0.053, 0.345, 0.661, GRILLE);
    if (y < 21.41) slat(0, 9.26), slat(22.07, right);
    else if (y > 24 && y < 26.95) slat(0, 24.18), slat(32.56, right);
    else if (y > 27.91 && y < 30.13) slat(0, 27.18), slat(32.56, right);
    else slat(0, right);
  }
  for (const u of [0.27, 3.44, 6.41, 9.24, 12.44, 15.67, 18.82, 22.12, 24.17, 27.18, 32.58, 35.98]) {
    const y = u > 9.3 && u < 22.07 ? 21.43 : 9.34;
    f.box(solids, u - 0.049, u + 0.049, y, 30.51, 0.19, 0.348, MULLION);
    if (u === 9.24 || u === 22.12 || u >= 32) f.box(solids, u - 0.043, u + 0.043, y - 0.25, 30.54, 0.653, 0.74, PANEL);
  }

  // The white panels are separate from the fins. Keep the cut lines
  // behind the projecting lettering and the border of the poster.
  f.box(solids, 9.29, 22.02, 7.53, 21.34, 0.16, 0.265, PANEL);
  for (let i = 1; i < 9; i++) {
    const x = 9.29 + i * 12.73 / 9;
    f.box(low, x - 0.009, x + 0.009, 7.55, 21.33, 0.265, 0.271, GRILLE, 8);
  }
  for (let i = 1; i < 11; i++) {
    const y = 7.53 + i * 13.81 / 11;
    f.box(low, 9.29, 22.02, y - 0.009, y + 0.009, 0.265, 0.272, GRILLE, 8);
  }
  stationName(out, f);
  f.box(solids, 10.53, 20.82, 11.15, 21.44, 0.263, 0.533, MULLION);
  const poster = signCell('O', 7);
  f.board(walls, 'O', 7, 10.67, 20.68, 11.29, 21.30, 0.55, poster.lit);
  glow(out.glows, f, 15.675, 5, 16.295, 0.55, poster.mean, 100 * poster.lit, 5, 2.2 * poster.lit);
  for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
    const x = 15.675 + side * 5.73, y = 11.64 + k * 4.37;
    f.box(solids, x - 0.041, x + 0.041, y - 0.05, y + 0.05, 0.25, 0.88, MULLION);
    f.box(solids, x - 0.16, x + 0.16, y - 0.11, y + 0.11, 0.84, 1.03, GRILLE);
    f.box(low, x - 0.12, x + 0.12, y - 0.092, y + 0.092, 0.82, 0.84, LIGHT, 4);
  }
  return true;
}

/**
 * The survey's short rectangular building in the square appears as a
 * solid hut in the generic pass. Keep its entire collision outline and
 * top elevation. Model the head of the stairs as a recessed entrance
 * using the same interior panels as the lobbies, not a driveable hole.
 */
export function eastStair(out: HouseOut, outline: readonly number[], zero: number, height: number): boolean {
  const corner = out.corner;
  if (!corner || outline.length !== 8 || Math.abs(height - 2.8) > 0.08) return false;
  const [cx, cz] = placeOf(EAST, -2.35, 22.525);
  const x = cx - corner[0], z = cz - corner[1], w = 2.97, d = 3.23;
  // Require every measured corner. A nearby kiosk, a new outline or
  // a different station should continue through the ordinary pass.
  const corners = new Set<number>();
  for (let i = 0; i < 8; i += 2) {
    const a = outline[i] - x, b = outline[i + 1] - z;
    const u = a * EAST.dx + b * EAST.dz, v = b * EAST.dx - a * EAST.dz;
    if (Math.abs(Math.abs(u) - w) > 0.065 || Math.abs(Math.abs(v) - d) > 0.065) return false;
    corners.add(Number(u > 0) + 2 * Number(v > 0));
  }
  if (corners.size !== 4) return false;
  for (let i = 0; i < 8; i += 2) out.stops.push(outline[i], outline[i + 1], outline[(i + 2) % 8], outline[(i + 3) % 8], zero - 1.2, zero + height);

  const { solids, low, walls } = out, f = frame(x, zero, z, EAST.dx, EAST.dz);
  const bottom = height - 0.29, hang = hanging(out);
  const enamel = paint('#cec7bc', STUFF.paint), roof = paint('#969593', STUFF.membrane);
  f.box(solids, 0, 0, bottom + 0.12, height - 0.02, 2 * w, 2 * d, roof);
  f.box(solids, 0, 0, bottom, bottom + 0.12, 2 * w, 2 * d, PANEL, 47);
  for (const s of [-1, 1]) {
    const edge = s * (w - 0.13);
    // Low kick wall, steel rail, translucent lower panes and an open
    // slot below the fascia. The cross-quarter view passes between posts.
    f.box(solids, edge, 0, -0.53, 0.62, 0.255, 2 * d, TILE);
    f.box(solids, edge, 0, 0.62, 0.68, 0.26, 2 * d, GRILLE);
    f.box(solids, edge, 0, 0.68, 1.41, 0.026, 2 * d - 0.2, GLASS, 3);
    for (let i = 1; i < 8; i++) {
      const v = d * (i / 4 - 1);
      if (i !== 4) f.box(low, edge, v, 0.68, 1.41, 0.052, 0.033, BRIGHT);
    }
    f.box(solids, edge, 0, 1.41, 1.48, 0.098, 2 * d - 0.16, MULLION);
    for (const v of [-d + 0.13, 0, d - 0.13]) {
      f.box(solids, edge, v, 0.68, bottom, 0.245, 0.255, PANEL, 15);
      f.box(low, edge, v, 1.46, 1.54, 0.26, 0.27, GRILLE, 15);
    }
    f.box(solids, edge, 0, bottom - 0.035, height + 0.03, 0.27, 2 * d + 0.10, PANEL);
    f.box(solids, 0, s * d, bottom - 0.04, height + 0.035, 2 * w + 0.06, 0.15, PANEL);
    f.box(solids, 0, s * d, height + 0.035, height + 0.06, 2 * w + 0.1, 0.17, GRILLE);
    f.box(low, 0, s * (d + 0.08), bottom - 0.006, height + 0.019, 1.28, 0.05, MULLION);
    const sign = (u: number) => f.at(s * u, bottom + 0.009, s * (d + 0.119));
    hang(sign(-0.58), sign(0.58), 0.29, squareUv('east'), 0.77, 61);
    for (const v of [-1.75, 1.75]) {
      f.box(solids, s * 1.34, v, bottom - 0.056, bottom, 1.19, 0.16, MULLION);
      f.box(solids, s * 1.34, v, bottom - 0.067, bottom - 0.056, 1.13, 0.10, LIGHT, 32);
    }
  }
  // Station side: the wayfinding cabinet in the end wall.
  f.box(solids, 0, -d + 0.12, -0.49, bottom, 2 * w - 0.50, 0.19, enamel);
  for (const u of [-1.48, 1.48]) {
    f.box(solids, u, -d + 0.01, 0.69, 2.04, 1.45, 0.14, GRILLE);
    hang(f.at(u + 0.68, 0.74, -d - 0.08), f.at(u - 0.68, 0.74, -d - 0.08), 1.23, squareUv(u < 0 ? 'fares' : 'map'), 0.61, 76);
  }
  // Forecourt side: the returns flank the recessed panes. The two handrails
  // dip into the well. The passage has the same limits as in the survey.
  const a = w - 0.29, h = bottom - 0.15, set = d - 1.24;
  f.box(solids, 0, set - 0.075, -0.4, bottom, 2 * a, 0.10, RECESS);
  for (const s of [-1, 1]) {
    const u = s * a;
    f.box(solids, u, d - 0.6, -0.43, bottom, 0.065, 1.25, enamel);
    const p = (x: number, y: number): V3 => f.at(x, y, set);
    const x = s < 0 ? -a + 0.04 : 0.05, b = x + a - 0.09;
    walls.pane(p(x, 0), p(b, 0), p(b, h), p(x, h), [0, 0, b - x, h], b - x, h, s < 0 ? 632 : 633, HALL.stair, PANE.open, 0.90);
    const rail = (v: number, y: number) => f.at(u - s * 0.12, y, v);
    bar(solids, rail(d - 0.02, 1.08), rail(d - 0.44, 1.08), 0.033, 0.033, 8, BRIGHT);
    bar(solids, rail(d - 0.44, 1.08), rail(set, 0.64), 0.033, 0.033, 8, BRIGHT);
    f.box(solids, u - s * 0.12, d - 0.08, 0.09, 1.08, 0.05, 0.06, MULLION);
  }
  f.box(solids, 0, set + 0.04, -0.30, bottom, 0.12, 0.11, BRIGHT);
  f.box(solids, 0, set + 0.03, h, bottom, 2 * a, 0.14, GRILLE);
  f.box(solids, 0, d - 0.63, -0.29, 0.22, 2 * a, 1.26, RECESS);
  for (let k = 0; k < 4; k++) {
    const v = d - 0.145 - k * 0.30, y = 0.40 - k * 0.054;
    f.box(solids, 0, v, 0.18, y, 2 * a, 0.30, GRILLE);
    f.box(low, 0, v + 0.11, y, y + 0.006, 2 * a, 0.043, k ? PANEL : paint('#d8b24e', STUFF.paint), 16);
  }
  return true;
}
