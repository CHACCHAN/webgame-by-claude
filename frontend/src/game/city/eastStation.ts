// 新宿駅東口: a measured face and the small covered stair on its forecourt.
// No brand artwork. Dimensions inferred from the survey and a photograph
// are documented in SHINJUKU.md. The existing canopy and gates stay put.
import type { HouseOut } from './houses';
import { PANE } from './glazing';
import { paint, STUFF, type V3, type Paint, type Solids } from './mesh';
import { glow, type Plane } from './shops';
import { HALL, plateUv, signCell, signUv, squareUv, SUBWAY } from './signs';
import { EAST, openWell } from './eastSquare';
import { frame, hanging } from './squares';
import { bar } from './shapes';
import { placeOf } from './stations';

const TILE = paint('#dcd9d0', STUFF.tile), PANEL = paint('#d8d9de', STUFF.paint), GRILLE = paint('#727982', STUFF.metal);
const MULLION = paint('#464e55', STUFF.metal), RECESS = paint('#2e353b', STUFF.paint), GLASS = paint('#516773', STUFF.glass);
const BRIGHT = paint('#a9b3b8', STUFF.metal);
const LIGHT = paint('#f5f5de', STUFF.board), GREEN = paint('#08663b', STUFF.board), EDGE = paint('#053421', STUFF.paint);

// Each stroke is one path in a 100-unit square, read from above. A
// trailing odd value is a thinner stroke width. No brand lettering.
export const STATION_NAME = [
  [ // 新
    [25, 9, 25, 17], [7, 18, 42, 18], [14, 20, 19, 36], [37, 20, 31, 36],
    [5, 39, 42, 39], [9, 57, 43, 57], [25, 42, 25, 92],
    [21, 58, 6, 81], [28, 62, 38, 73],
    [89, 9, 57, 17, 57, 53, 54, 73, 47, 90], [56, 42, 94, 42], [77, 44, 77, 92],
  ],
  [ // 宿
    [50, 8, 50, 15], [8, 28, 8, 17, 92, 17, 92, 28],
    [26, 31, 16, 47, 6, 56], [19, 46, 19, 92],
    [37, 35, 94, 35], [65, 36, 59, 50], [40, 92, 40, 52, 86, 52, 86, 92],
    [41, 70, 85, 70], [41, 87, 85, 87],
  ],
  [ // 駅
    [46, 11, 9, 11, 9, 54, 45, 54, 42, 83, 38, 90, 28, 91], [28, 13, 28, 53],
    [10, 26, 43, 26], [10, 40, 43, 40],
    [8, 65, 5, 83, 6], [17, 65, 18, 81, 5.6], [25, 65, 28, 78, 5.6], [33, 63, 35, 72, 5.6],
    [52, 91, 57, 76, 58, 56, 58, 11, 89, 11, 89, 43, 58, 43],
    [71, 45, 77, 66, 84, 80, 94, 90],
  ],
];

const BLUE = paint('#34559e', STUFF.paint), BLUE_EDGE = paint('#1b2c56', STUFF.metal);

// The made-up upper sign sits on two rails in front of the fins.
const E = [[59, 0, 0, 0, 0, 96, 59, 96], [0, 46, 49, 46]];
const A = [[0, 96, 32, 0], [32, 0, 64, 96], [12, 61, 52, 61]];
const S = [[60, 10, 46, 0, 17, 0, 2, 13, 2, 30, 14, 41, 49, 52, 61, 64, 61, 82, 47, 96, 15, 96, 0, 85]];
const T = [[0, 0, 64, 0], [32, 0, 32, 96]];
const H = [[0, 0, 0, 96], [0, 46, 60, 46], [60, 0, 60, 96]];
const L = [[0, 0, 0, 96, 58, 96]];
const UPPER = [E, A, S, T, H, A, L, L];

/** Raised strokes. At a bend the two sections meet on the bisector
 * and share one edge. Cap only the exposed ends of the path. */
export function stationLetter(letter: number[][], thick: number, p: (u: number, v: number, back: boolean) => V3,
  front: Solids, solids: Solids, ink: Paint, edge: Paint) {
  for (const path of letter) {
    const end = path.length - path.length % 2 - 2;
    const r = (path.length % 2 ? path[end + 2] : thick) / 2;
    const direction = (i: number) => {
      const dx = path[i + 2] - path[i], dy = path[i + 3] - path[i + 1], l = Math.hypot(dx, dy);
      return [dx / l, dy / l];
    };
    let [dx, dy] = direction(0);
    let previous: V3[] | undefined;
    for (let i = 0; i <= end; i += 2) {
      const [tx, ty] = i < end ? direction(i) : [dx, dy];
      const d = r / (1 + dx * tx + dy * ty), cap = i === 0 ? -r : i === end ? r : 0;
      const u = path[i] + dx * cap, v = path[i + 1] + dy * cap;
      const ux = -(ty + dy) * d, uy = (tx + dx) * d;
      const q = [p(u + ux, v + uy, false), p(u - ux, v - uy, false), p(u - ux, v - uy, true), p(u + ux, v + uy, true)];
      if (previous) {
        const a = previous;
        front.quad(a[0], q[0], q[1], a[1], ink);
        solids.quad(a[3], q[3], q[0], a[0], edge);
        solids.quad(q[2], a[2], a[1], q[1], edge);
      } else solids.quad(q[2], q[3], q[0], q[1], edge);
      if (i === end) solids.quad(q[3], q[2], q[1], q[0], edge);
      previous = q;
      dx = tx;
      dy = ty;
    }
  }
}

function stationName({ solids, street }: HouseOut, f: Plane) {
  const write = (letter: number[][], x: number, y: number, upper: boolean) => {
    // Only the green face belongs with the lamps. The upper sign is unlit.
    const scale = upper ? 0.0196 : 0.0156, front = upper ? solids : street?.tall ?? solids;
    const ink = upper ? BLUE : GREEN, edge = upper ? BLUE_EDGE : EDGE;
    const p = (u: number, v: number, back: boolean) =>
      f.p(x + u * scale, y - v * scale, upper ? (back ? 0.78 : 0.945) : (back ? 0.26 : 0.49));
    stationLetter(letter, upper ? 7.2 : 9.1, p, front, solids, ink, edge);
  };
  STATION_NAME.forEach((letter, i) => write(letter, 14.9 + (i - 1) * 1.96, 9.84, false));
  for (const y of [28.55, 30.05]) f.box(solids, 2.99, 16.9, y - 0.04, y + 0.04, 0.64, 0.78, MULLION);
  UPPER.forEach((letter, i) => write(letter, 3.17 + 0.0196 * (84 * i + (i >= 4 ? 37 : 0)), 30.44, true));
}

// One room behind the continuous slats. Its brightest strip is visible only through the gaps in the metal.
function upperWindows({ solids, street }: HouseOut, f: Plane) {
  const panes = street?.tall ?? solids;
  const tints = ['#cbcdca', '#efe9da', '#fff9ef', '#adbcbd', '#7f898f', '#828e96'];
  for (let i = 0; i < tints.length; i++) {
    const u = 9.51 + 1.64 * i;
    f.box(solids, u, u + 1.64, 25.52, 28.14, 0.18, 0.214, GLASS, 8);
    f.box(panes, u + 0.046, u + 1.594, 26.51, 27.83, 0.215, 0.225, paint(tints[i], STUFF.board), 8);
  }
}

// The raised front of the surveyed roof is about 0.85 m deep. Its
// equipment stands behind its coping, not on the louvres in front.
function stationRoof({ solids, street, relief }: HouseOut, f: Plane, h: number) {
  f.box(solids, 0.01, f.L - 0.01, h - 0.106, h + 0.022, -0.14, 0.157, BRIGHT, 59);
  // At street level a 64 mm rail here is about one pixel wide at 720p.
  // The wire batch covers fractions of a pixel as the eye moves. Where
  // relief is enabled keep the square metal sections and their shading.
  const rails = !relief && street?.wires;
  const railing = (x: number, end: number, height: number, spans: number) => {
    for (let i = 0; i <= spans; i++) {
      const u = x + (end - x) * i / spans;
      if (rails) rails.line([f.p(u, h - 0.49, -0.418), f.p(u, h + height, -0.418)], 0.036);
      else f.box(solids, u - 0.036, u + 0.036, h - 0.49, h + height, -0.456, -0.38, BRIGHT, 15);
    }
    for (const y of height > 0.6 ? [height / 2, height] : [height]) {
      if (rails) rails.line([f.p(x - 0.04, h + y, -0.418), f.p(end + 0.04, h + y, -0.418)], 0.032);
      else f.box(solids, x - 0.04, end + 0.04, h + y - 0.032, h + y + 0.032, -0.46, -0.376, GRILLE, 63);
    }
  };
  railing(2.44, 6.81, 0.44, 2);
  railing(15.34, 19.60, 1.18, 3);
  railing(32.80, 36.40, 1.12, 2);
  for (const [x, height] of [[4.12, 3.64], [16.55, 3.37], [22.69, 3.22]]) {
    f.box(solids, x - 0.054, x + 0.054, h - 0.5, h + height, -0.64, -0.53, MULLION, 31);
    f.box(solids, x - 0.091, x + 0.091, h + height - 0.82, h + height + 0.03, -0.665, -0.495, BRIGHT, 63);
  }
}

/** Test the length, height, bearing and position on the measured wall,
 * not a building index. If the survey changes, fall back to the usual shop. */
export function eastFacade(out: HouseOut, f: Plane, roof: number): boolean {
  const corner = out.corner;
  if (!corner || Math.abs(f.L - 36.48) > 0.12 || Math.abs(roof - 33.6) > 0.12 ||
    f.rx * EAST.dx + f.rz * EAST.dz < 0.999 || Math.hypot(f.x(13.47) + corner[0] - EAST.x, f.z(13.47) + corner[1] - EAST.z) > 0.24) return false;
  // pieces() adds 0.50 m above this roof to the visible face.
  const { solids, walls, low } = out, right = f.L - 0.04, h = roof + 0.50;
  stationRoof(out, f, h);
  // The metalwork and tiles share a draw. Build from the square inwards
  // so the slats and poster frame hide the wall before it is shaded.
  stationName(out, f);
  f.box(solids, 10.53, 20.82, 11.79, 22.58, 0.263, 0.533, MULLION);
  const poster = signCell('O', 7);
  f.board(walls, 'O', 7, 10.67, 20.68, 12.19, 22.20, 0.55, poster.lit);
  glow(out.glows, f, 15.675, 5, 17.195, 0.55, poster.mean, 100 * poster.lit, 5, 2.2 * poster.lit);
  for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
    const x = 15.675 + side * 5.73, y = 12.29 + k * 4.61;
    f.box(solids, x - 0.041, x + 0.041, y - 0.05, y + 0.05, 0.25, 0.88, MULLION);
    f.box(solids, x - 0.16, x + 0.16, y - 0.11, y + 0.11, 0.84, 1.03, GRILLE);
    f.box(low, x - 0.12, x + 0.12, y - 0.092, y + 0.092, 0.82, 0.84, LIGHT, 4);
  }

  // The white panels are separate from the fins. Keep the cut lines
  // behind the projecting lettering and the border of the poster.
  f.box(solids, 9.29, 22.02, 7.95, 22.56, 0.16, 0.265, PANEL);
  for (let i = 1; i < 9; i++) {
    const x = 9.29 + i * 12.73 / 9;
    f.box(low, x - 0.009, x + 0.009, 7.97, 22.55, 0.265, 0.271, GRILLE, 8);
  }
  for (let i = 1; i < 11; i++) {
    const y = 7.95 + i * 14.61 / 11;
    f.box(low, 9.29, 22.02, y - 0.009, y + 0.009, 0.265, 0.272, GRILLE, 8);
  }
  // At either end of the building the blades have exposed ends. On
  // either side of a window or the poster they slot into deep channels.
  const openings = [9.24, 22.12, 24.17, 27.18, 32.58];
  for (let k = 0; k < 45; k++) {
    const y = 10.05 + 0.50 * k;
    const slat = (a: number, b: number) => {
      const faces = 56 | (a === 0 ? 2 : 0) | (b === right ? 1 : 0);
      f.box(solids, a, b, y - 0.053, y + 0.053, 0.345, 0.661, GRILLE, faces);
    };
    if (y < 22.66) slat(0, openings[0]), slat(openings[1], right);
    else if (y > 25.34 && y < 28.45) slat(0, openings[2]), slat(openings[4], right);
    else if (y > 29.47 && y < 31.88) slat(0, openings[3]), slat(openings[4], right);
    else slat(0, right);
  }
  for (const u of [0.27, 3.44, 6.41, 12.44, 15.67, 18.82, 35.98, ...openings]) {
    const y = u > 9.3 && u < 22.07 ? 22.62 : 9.86;
    f.box(solids, u - 0.049, u + 0.049, y, 32.23, 0.19, openings.includes(u) ? 0.68 : 0.348, MULLION);
    if (u === 9.24 || u === 22.12 || u >= 32) f.box(solids, u - 0.043, u + 0.043, y - 0.25, 32.26, 0.653, 0.74, PANEL);
  }

  const band = (x: number, y: number, w: number, height: number, n: number) => {
    // Window bars run into both rails, so only their three long faces show.
    for (let i = 1; i < n; i++) {
      const u = x + w * i / n;
      f.box(solids, u - 0.026, u + 0.026, y, y + height, 0.20, 0.26, GRILLE, 11);
    }
    f.box(solids, x - 0.1, x + w + 0.1, y + height, y + height + 0.065, 0.18, 0.28, MULLION);
    f.box(solids, x - 0.12, x + w + 0.12, y - 0.10, y, 0.18, 0.375, PANEL);
    f.box(solids, x, x + w, y, y + height, 0.17, 0.20, GLASS, 8);
    f.box(solids, x - 0.09, x + w + 0.09, y - 0.086, y + height + 0.086, 0.10, 0.17, MULLION);
  };
  band(5.82, 4.98, 26.8, 2.78, 16);
  for (let k = 0; k < 4; k++) {
    const x = 5.83 + k * 6.70, y = 4.99, w = 6.68, height = 2.76, p = (u: number, v: number) => f.p(x + u, y + v, 0.211);
    walls.pane(p(0, 0), p(w, 0), p(w, height), p(0, height), [0, 0, w, height], w, height, 993 + k, HALL.stone, PANE.hall, 0.53);
  }
  upperWindows(out, f);
  band(24.37, 25.53, 8.03, 2.70, 6);
  band(27.35, 29.69, 5.05, 1.93, 4);
  // Dark recesses, then the spandrels behind them and the tiled backing.
  for (let k = 0; k < 6; k++) {
    const y = 11.30 + k * 3.54;
    f.box(solids, 0.13, right - 0.14, y, y + 1.75, 0.145, 0.18, RECESS, 8);
  }
  f.box(solids, 0.1, right - 0.08, 10.1, 32.29, 0.105, 0.14, paint('#93989a', STUFF.paint));
  f.box(solids, 0.02, right, 4.57, h - 0.053, 0.012, 0.10, TILE);
  return true;
}

/**
 * The survey's short rectangular building in the square appears as a
 * solid hut in the generic pass. Keep its entire collision outline and
 * top elevation. The rendering shows one descending flight.
 */
export function eastStair(out: HouseOut, outline: readonly number[], zero: number, height: number, walk?: (x: number, z: number) => number): boolean {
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

  const { solids, low } = out, f = frame(x, zero, z, EAST.dx, EAST.dz);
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
      f.box(out.street?.tall ?? solids, s * 1.34, v, bottom - 0.067, bottom - 0.056, 1.13, 0.10, LIGHT, 32);
    }
  }
  // Station side: the wayfinding cabinet in the end wall.
  f.box(solids, 0, -d + 0.12, -0.49, bottom, 2 * w - 0.50, 0.19, enamel);
  for (const u of [-1.48, 1.48]) {
    f.box(solids, u, -d + 0.01, 0.69, 2.04, 1.45, 0.14, GRILLE);
    hang(f.at(u + 0.68, 0.74, -d - 0.08), f.at(u - 0.68, 0.74, -d - 0.08), 1.23, squareUv(u < 0 ? 'fares' : 'map'), 0.61, 76);
  }
  // The back of the roof faces the station. The flight faces the square.
  // Its entire mouth stays inside the surveyed footprint. The first
  // landing meets the high side of the paving, which slopes across it.
  const a = w - 0.20, back = -d + 0.20, first = d - 0.77;
  const lip = 0.025 + Math.max(...[-a, 0, a].map((u) => {
    const [px, , pz] = f.at(u, 0, d);
    return (walk?.(px, pz) ?? zero) - zero;
  }));
  const count = 16, pace = 0.305, rise = 0.158, lower = lip - count * rise;
  const warning = paint('#dfb246', STUFF.tile), step = paint('#858789', STUFF.stone);
  const liner = paint('#c8c4ba', STUFF.tile), stripe = paint('#5b6a79', STUFF.tile);
  const lit = out.street?.tall ?? solids;
  out.well = (ground) => openWell(ground, x, z, zero, EAST.dx, EAST.dz, 2 * a, back, first + 0.12);
  // Side walls and the return beneath the panel at the foot.
  for (const s of [-1, 1]) {
    f.box(solids, s * (a - 0.026), 0, lower - 0.11, 0.52, 0.105, 2 * d - 0.09, liner);
    f.box(low, s * (a - 0.085), -0.54, -0.39, -0.28, 0.018, 5.23, stripe, 3);
  }
  f.box(solids, 0, back, lower - 0.18, bottom, 2 * a, 0.14, enamel);
  // A pink directory seen down the stairs. Use the town's invented
  // tenants, four columns, one storey to a row, in descending order.
  // Separate metal rim, enamel and faces, like the boxes outside.
  const tenants = [[96, 88, 103, 84], [98, 105, 102, 108], [101, 97, 107, 104], [112, 115, 109, 125]];
  f.box(solids, 0, back + 0.116, -0.12, 2.21, 4.95, 0.09, MULLION);
  f.box(solids, 0, back + 0.174, -0.082, 2.172, 4.88, 0.054, paint('#c05d86', STUFF.paint));
  for (const [i, row] of tenants.entries()) for (const [j, cell] of row.entries()) {
    const u = (j - 1.5) * 1.165, y = 1.57 - i * 0.523;
    hang(f.at(u - 0.545, y, back + 0.216), f.at(u + 0.545, y, back + 0.216), 0.466, signUv('N', cell), 0.16, 641 + 4 * i + j, 0.08);
  }
  f.box(solids, 0, back + 0.092, -0.71, -0.126, 2 * a, 0.065, stripe, 8);
  hang(f.at(-0.84, -0.63, back + 0.14), f.at(0.84, -0.63, back + 0.14), 0.416, plateUv(SUBWAY), 0.61, 637);
  // Granite treads and contrasting nosings. The landing's warning
  // strip stops at the newels, with small ribs at the steps' edges.
  f.box(solids, 0, (d + first) / 2, lip - 0.38, lip, 2 * a, d - first, step, 31);
  f.box(low, 0, first + 0.36, lip, lip + 0.009, 2 * a - 0.28, 0.30, warning, 16);
  for (let n = 0; n < count; n++) {
    const v = first - (n + 0.5) * pace, y = lip - (n + 1) * rise;
    f.box(solids, 0, v, y - rise - 0.006, y, 2 * a, pace, step, 20);
    f.box(low, 0, v - 0.11, y, y + 0.005, 2 * a - 0.14, 0.042, PANEL, 16);
  }
  const end = first - count * pace;
  f.box(solids, 0, (back + end) / 2, lower - 0.12, lower, 2 * a, end - back, step, 16);
  // A central balustrade separates the two directions, with paired
  // handrails and a lit end marker. The sides keep their own grab rails.
  for (let i = 0; i <= count; i += 4) {
    const v = first - i * pace, y = lip - i * rise;
    f.box(solids, 0, v + 0.033, y - 0.17, y + 0.95, 0.085, 0.064, MULLION, 31);
  }
  f.box(solids, 0, first + 0.34, lip, lip + 0.94, 0.12, 0.14, BRIGHT);
  f.box(lit, 0, first + 0.34, lip + 0.94, lip + 1.01, 0.12, 0.14, LIGHT, 31);
  for (const u of [-a + 0.18, -0.096, 0.096, a - 0.18]) {
    const top = f.at(u, lip + 0.92, first), foot = f.at(u, lower + 0.92, end);
    const grasp = f.at(u, lip + 0.92, first + 0.49);
    bar(solids, top, foot, 0.027, 0.027, 8, BRIGHT);
    bar(solids, top, grasp, 0.027, 0.027, 8, BRIGHT);
    bar(solids, grasp, f.at(u, lip + 0.67, first + 0.49), 0.027, 0.027, 8, BRIGHT);
    bar(solids, foot, f.at(u, lower + 0.92, back + 0.051), 0.027, 0.027, 8, BRIGHT);
    if (Math.abs(u) > 1) for (const i of [0, 5, 10, 15]) {
      const v = first - i * pace, h = lip - i * rise + 0.92;
      bar(low, f.at(u, h, v), f.at(Math.sign(u) * a, h - 0.085, v), 0.015, 0.015, 6, MULLION);
    }
  }
  return true;
}
