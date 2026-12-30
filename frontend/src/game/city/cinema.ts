// The narrow, illuminated end of the 130 m hotel at the head of
// セントラルロード. The stepped roof is already in the survey. See
// SHINJUKU.md for the two elevations and the measured course spacing.
import { TILE, type Building } from './format';
import type { HouseOut } from './houses';
import { paint, STUFF } from './mesh';
import type { Plane } from './shops';

// Looking along the street, left and right ends of the recessed wall.
// Its two neighbours project forward, flanking the display.
const x0 = -725.26, z0 = 556.65, x1 = -713.84, z1 = 560.09;
const w = Math.hypot(x1 - x0, z1 - z0), nx = (z0 - z1) / w, nz = (x1 - x0) / w;
const X = Math.floor(x0 / TILE) * TILE, Z = Math.floor(z0 / TILE) * TILE;
export const RECESS = { ax: x1 - X, az: z1 - Z, bx: x0 - X, bz: z0 - Z, w };
export const DISPLAY = { x: (x0 + x1) / 2 + nx * 0.32, z: (z0 + z1) / 2 + nz * 0.32, nx, nz, w: w - 0.36, base: 30 };

export function hasDisplay(b: Building, area: number) {
  if (Math.round(area) !== 4045 || b.base !== DISPLAY.base * 10) return false;
  // Only the surveyed edge shared with the 41.6 m terrace qualifies.
  const contains = (y: number, a: number, c: number, d: number, e: number) => b.roofs.some((roof) => {
    if (roof.y.length !== 1 || roof.y[0] !== y) return false;
    const q = roof.ring;
    for (let i = 0; i < q.length; i += 2) {
      const j = (i + 2) % q.length;
      if (Math.abs(q[i] - a * 100) < 1 && Math.abs(q[i + 1] - c * 100) < 1 &&
        Math.abs(q[j] - d * 100) < 1 && Math.abs(q[j + 1] - e * 100) < 1) return true;
    }
    return false;
  });
  const { ax, az, bx, bz } = RECESS;
  return contains(1300, ax, az, bx, bz) && contains(416, bx, bz, ax, az);
}

// Top and bottom of each pale panel, in metres above the foot.
// The dark lines are different widths. Some bright bands are paired,
// others are narrow and quite isolated. The sixth strip is dark in the
// photograph, so only its metal face appears.
export const COURSES: [number, number][] = [
  [129.13, 128.43], [127.88, 127.47], [127.15, 126.87], [125.72, 124.15], [123.09, 122.17], [121.85, 120.98],
  [120.47, 120.29], [119.92, 119.13], [118.21, 117.89], [117.38, 114.76], [114.12, 112.87], [112.37, 111.86],
  [111.54, 111.31], [110.62, 108.54], [107.85, 106.61], [106.33, 105.41], [104.95, 104.68], [104.40, 103.53],
  [102.65, 102.33], [101.87, 100.40], [99.89, 99.43], [99.15, 98.83], [98.19, 96.11], [95.47, 94.18],
  [93.35, 93.03], [92.57, 91.09], [90.82, 89.90], [89.48, 89.16], [88.88, 86.81], [86.21, 84.93],
  [84.05, 83.73], [83.31, 81.79], [81.33, 80.83], [80.55, 80.23], [79.63, 78.71], [78.43, 77.51],
  [77.10, 76.78], [76.50, 75.62], [74.80, 74.43], [74.01, 71.34], [70.70, 69.41], [68.58, 68.26],
  [67.80, 66.32], [65.86, 65.31], [65.08, 64.76], [64.11, 63.24], [62.96, 62.04], [61.58, 61.35],
  [61.03, 58.96], [58.31, 57.02], [56.20, 55.87], [55.41, 53.94], [53.48, 52.97], [52.70, 52.37],
  [51.78, 49.66], [49.06, 47.72], [46.94, 46.57],
];

const RIM = paint('#222630', STUFF.metal), GLASS = paint('#16283a', STUFF.glass);
const SCREEN = paint('#babdc1', STUFF.metal), BAND = paint('#737e84', STUFF.paint);
const PEARL = paint('#e3e5df', STUFF.paint), WING = paint('#414855', STUFF.metal);

/** Near and far share the same backing. The strips are in the city's
 * sign mesh, independent of which of these two is currently drawn. */
export function displayTower({ solids, walls, street }: HouseOut, f: Plane) {
  f.box(solids, 0, w, 41.56, 129.98, -0.02, 0.063, RIM);
  for (const [top, bottom] of COURSES) {
    f.box(solids, 0.075, w - 0.075, bottom, top, 0.059, 0.174, SCREEN, street ? 56 : 8);
    if (top - bottom > 0.93) {
      const y = bottom + (top - bottom) * 0.48;
      f.box(solids, 0.075, w - 0.075, y - 0.058, y + 0.058, 0.174, 0.212, BAND, 8);
    }
  }
  for (const t of [1 / 3, 2 / 3]) {
    const u = w * t;
    f.box(solids, u - 0.031, u + 0.031, 45.58, 129.71, 0.059, 0.231, WING, 8);
  }
  for (const u of [0.02, w - 0.02])
    f.box(solids, u - 0.095, u + 0.095, 41.59, 129.99, -0.044, 0.328, RIM);
  if (street) f.board(walls, 'H', 29, 0.60, w - 0.60, 42.12, 44.79, 0.16, 0.68);
}

/** The stepped glass and stone front below the attic. The survey's
 * street-level shops and the whole collision outline remain in place. */
export function cinemaFront(out: HouseOut, f: Plane) {
  if (Math.abs(f.L - 14.75) > 0.12 || Math.hypot(f.ax + X + 713.22, f.az + Z - 561.29) > 0.10 ||
    f.nx * nx + f.nz * nz < 0.998) return false;
  const { solids, walls } = out;
  f.box(solids, 0.02, f.L - 0.02, 6.2, 41.43, 0, 0.095, WING);
  f.box(solids, 0.02, 7.34, 7.6, 40.96, 0.1, 0.23, BAND);
  f.box(solids, 0.03, f.L - 0.03, 6.75, 21.80, 0.24, 0.36, GLASS);
  for (let i = 0; i < 9; i++) {
    const y = 7.06 + i * 1.804;
    f.box(solids, 0.045, f.L - 0.045, y, y + 0.143, 0.35, 0.49, BAND, 56);
  }
  // The theatre's own vertical bill and the smaller panels use only
  // the game's prints. No commercial lettering or character artwork.
  f.box(solids, 6.67, 13.87, 20.45, 30.55, 0.32, 0.64, RIM);
  f.board(walls, 'Q', 18, 6.88, 13.66, 20.65, 30.34, 0.70, 0.72);
  f.box(solids, 8.35, 12.48, 33.05, 39.23, 0.1, 0.31, RIM);
  f.board(walls, 'Q', 19, 8.51, 12.32, 33.36, 38.90, 0.36, 0.48);
  f.box(solids, 0.08, f.L - 0.08, 5.17, 6.81, 0, 1.14, RIM);
  f.box(solids, 0.05, f.L - 0.05, 5.30, 5.42, 1.13, 1.17, PEARL);
  return true;
}
