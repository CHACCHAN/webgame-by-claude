// The town's great signs, which no survey has: the screens of light on the houses round the stations, and the gates over
// the streets into 歌舞伎町. Where they are is measured on the packed town (`cityLandmarks.test.ts` holds the screens to
// their walls and the gates' posts off the carriageway); what they show is our own (`tools/city/visions.cjs`). The
// workers build the steel and the light on the street (`addLandmarks`), `Visions.ts` draws the pictures. DOM-free.
import type { StreetOut } from './street';
import { STUFF, paint, type Paint, type V3 } from './mesh';

/** a screen on a wall: its middle on the wall's face (m, heights as surveyed), its size, the way it looks */
export interface Screen {
  name: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  nx: number;
  nz: number;
  /** which film it begins with */
  film: number;
}
/** a gate over a street: the middle between its posts, the ground there, half the way between the posts, the way it looks */
export interface Gate {
  name: string;
  x: number;
  y: number;
  z: number;
  half: number;
  nx: number;
  nz: number;
  /** its cells in the picture (`SIGN_CELLS`): the name over the street, the boxes on the posts */
  sign: number;
  post: number;
  steel: string;
  light: string;
}
export interface Landmarks {
  screens: Screen[];
  gates: Gate[];
}

const SHINJUKU: Landmarks = {
  screens: [
    // (the station's east side: over the square, over the tracks; 靖国通り's corner by 西武新宿駅, round two walls)
    { name: '東口', x: -801, y: 56.2, z: 828, w: 15.4, h: 8.7, nx: -0.254, nz: 0.967, film: 0 },
    { name: '東口駅前', x: -849.5, y: 55, z: 796.9, w: 17.4, h: 9.8, nx: -0.938, nz: 0.346, film: 2 },
    { name: '西武新宿駅前', x: -842.5, y: 52.4, z: 652.8, w: 14.6, h: 7.8, nx: -0.955, nz: -0.296, film: 4 },
    { name: '西武新宿駅前の角', x: -842.6, y: 52.4, z: 667, w: 8.3, h: 7.8, nx: -0.676, nz: 0.737, film: 4 },
    { name: '新宿通り', x: -571.4, y: 57, z: 967.6, w: 14.8, h: 8.3, nx: 0.487, nz: -0.874, film: 1 },
    { name: '大ガード西', x: -1022.2, y: 57.5, z: 685.5, w: 17.2, h: 9.7, nx: 0.049, nz: 0.999, film: 3 },
    { name: '高田馬場駅前', x: -506.4, y: 39.5, z: -1432.7, w: 13, h: 7.3, nx: 0.335, nz: -0.942, film: 5 },
  ],
  gates: [
    { name: '歌舞伎町一番街', x: -813.4, y: 32.87, z: 679.8, half: 5.25, nx: -0.289, nz: 0.957, sign: 0, post: 4, steel: '#7e1417', light: '#ffb43c' },
    { name: 'さくら通り', x: -694, y: 32.94, z: 714.9, half: 4.75, nx: -0.363, nz: 0.932, sign: 1, post: 5, steel: '#c9b8bd', light: '#ff6fa8' },
    { name: '東通り', x: -648.7, y: 32.97, z: 727.8, half: 3.75, nx: -0.363, nz: 0.932, sign: 2, post: 5, steel: '#24473a', light: '#7dffb0' },
    { name: 'セントラルロード', x: -766.9, y: 32.72, z: 690, half: 3.95, nx: -0.291, nz: 0.957, sign: 3, post: 4, steel: '#20304e', light: '#68b4ff' },
  ],
};
const NONE: Landmarks = { screens: [], gates: [] };
export const landmarksOf = (base: string): Landmarks => (/\/shinjuku\/?$/.test(base) ? SHINJUKU : NONE);

/** the picture (2048 × 1024 px): 3 × 2 films of 682 × 384, under them 3 × 2 signs of 682 × 128 */
export const FILMS = 6;
export const FILM_CELL = { w: 682 / 2048, h: 384 / 1024 }, SIGN_CELL = { w: 682 / 2048, h: 128 / 1024, top: 768 / 1024 };
/** the mean light of the films (linear), for what falls on the street */
const MEAN = [0.35, 0.28, 0.23];

/** how far a screen's face stands before its wall; a gate's: the free height under it, its sign, its posts */
export const SCREEN_OUT = 0.66;
export const GATE = { clear: 5.3, sign: 1.55, deep: 0.36, post: 0.42, box: { w: 0.4, h: 2.13, foot: 2.35 } } as const;

const STEEL = paint('#4b5054', STUFF.metal), DARK = paint('#15171a', STUFF.paint), PLINTH = paint('#8d8a83', STUFF.stone);

/** Into the tile whose corner is at (x0, z0): its steel, its posts and its light. */
export function addLandmarks(out: StreetOut, glows: number[], marks: Landmarks, x0: number, z0: number, size: number, over: (x: number, z: number) => number) {
  const here = (m: { x: number; z: number }) => m.x >= x0 && m.x < x0 + size && m.z >= z0 && m.z < z0 + size;
  for (const s of marks.screens) {
    if (!here(s)) continue;
    // (along the wall, seen from before it to the right)
    const x = s.x - x0, z = s.z - z0, rx = s.nz, rz = -s.nx, at = (u: number, o: number): [number, number] => [x + rx * u + s.nx * o, z + rz * u + s.nz * o];
    const box = (u: number, o0: number, o1: number, y0: number, y1: number, w: number, c: Paint, faces = 63) => {
      const [a, b] = at(u, (o0 + o1) / 2);
      out.tall.box(a, b, y0, y1, w, o1 - o0, rx, rz, c, faces);
    };
    const y0 = s.y - s.h / 2, y1 = s.y + s.h / 2, rim = 0.22;
    // the cabinets on their frame, the rim, a gangway under them
    box(0, -0.3, SCREEN_OUT - 0.02, y0 - rim, y1 + rim, s.w + 2 * rim, DARK);
    box(0, SCREEN_OUT - 0.02, SCREEN_OUT + 0.05, y0 - rim, y0, s.w + 2 * rim, STEEL), box(0, SCREEN_OUT - 0.02, SCREEN_OUT + 0.05, y1, y1 + rim, s.w + 2 * rim, STEEL);
    for (const e of [-1, 1]) box(e * (s.w / 2 + rim / 2), SCREEN_OUT - 0.02, SCREEN_OUT + 0.05, y0, y1, rim, STEEL);
    box(0, -0.2, 1.05, y0 - rim - 0.12, y0 - rim - 0.05, s.w + 0.5, STEEL);
    for (const h of [0.5, 1]) box(0, 1, 1.04, y0 - rim - 0.05 + h - 0.03, y0 - rim - 0.05 + h, s.w + 0.5, STEEL);
    for (let k = 0, n = Math.ceil(s.w / 1.8); k <= n; k++) box((k / n - 0.5) * (s.w + 0.4), 1, 1.04, y0 - rim - 0.05, y0 - rim + 0.95, 0.04, STEEL);
    const [gx, gz] = at(0, SCREEN_OUT), lit = s.w * s.h * 1.6;
    glows.push(gx, gz, s.nx, s.nz, s.w / 2, Math.max(4, s.y - over(x + s.nx * 6, z + s.nz * 6)), MEAN[0] * lit, MEAN[1] * lit, MEAN[2] * lit, s.y, s.h / 2, MEAN[0] * 2.4, MEAN[1] * 2.4, MEAN[2] * 2.4, 1);
  }
  for (const g of marks.gates) {
    if (!here(g)) continue;
    const x = g.x - x0, z = g.z - z0, rx = g.nz, rz = -g.nx, steel = paint(g.steel, STUFF.paint), light = paint(g.light, STUFF.board, 0.85), white: Paint = [1, 0.9, 0.7, STUFF.board];
    const box = (u: number, o: number, y0: number, y1: number, w: number, d: number, c: Paint, faces = 63) => out.tall.box(x + rx * u + g.nx * o, z + rz * u + g.nz * o, y0, y1, w, d, rx, rz, c, faces);
    const p = (u: number, y: number, o: number): V3 => [x + rx * u + g.nx * o, y, z + rz * u + g.nz * o];
    const foot = g.y + GATE.clear, head = foot + GATE.sign, wide = g.half - GATE.post / 2 - 0.1;
    for (const e of [-1, 1]) {
      const u = e * g.half, px = x + rx * u, pz = z + rz * u, y = over(px, pz);
      box(u, 0, y - 0.3, y + 0.42, GATE.post + 0.24, GATE.post + 0.24, PLINTH, 31), box(u, 0, y + 0.42, head + 0.35, GATE.post, GATE.post, steel, 31);
      // a ball of light on top; the box with a name on both faces of the post
      out.tall.tube(px, pz, head + 0.35, head + 0.5, 0.16, 0.16, 10, steel), out.tall.tube(px, pz, head + 0.5, head + 0.92, 0.2, 0.2, 12, white);
      for (const o of [-1, 1]) box(u, o * (GATE.post / 2 + 0.07), g.y + GATE.box.foot, g.y + GATE.box.foot + GATE.box.h, GATE.box.w + 0.06, 0.14, DARK);
      out.posts.push(px, pz, 0.36, head + 0.9 - y);
    }
    // the beam: two chords with the sign between them, and over it a bow of tubes
    for (const y of [foot - 0.16, head]) box(0, 0, y, y + 0.16, 2 * g.half, 0.24, steel);
    box(0, 0, foot, head, 2 * wide, GATE.deep - 0.02, DARK, 15);
    for (const o of [-1, 1]) {
      const f = o * (GATE.deep / 2 + 0.05);
      for (const y of [foot - 0.1, head + 0.05]) box(0, o * 0.15, y, y + 0.05, 2 * g.half - 0.5, 0.05, light);
      // bulbs along the sign's foot and head
      for (let k = 0, n = Math.round(wide / 0.24); k <= n; k++) for (const y of [foot + 0.03, head - 0.09]) box((k / n - 0.5) * 2 * (wide - 0.06), f, y, y + 0.06, 0.06, 0.05, white, o > 0 ? 8 + 16 : 4 + 16);
    }
    const rise = 0.95, N = 14, bow = (t: number) => head + 0.16 + rise * (1 - (2 * t - 1) ** 2);
    for (let k = 0; k < N; k++) {
      const a = k / N, b = (k + 1) / N, ua = (a - 0.5) * 2 * (g.half - 0.2), ub = (b - 0.5) * 2 * (g.half - 0.2), ya = bow(a), yb = bow(b);
      for (const [y, t, c] of [[0, 0.12, steel], [0.12, 0.055, light]] as [number, number, Paint][]) for (const o of [-1, 1]) {
        const q = o * (c === steel ? 0.12 : 0.05), l = [p(ua, ya + y, q), p(ub, yb + y, q), p(ub, yb + y + t, q), p(ua, ya + y + t, q)];
        o > 0 ? out.tall.quad(l[0], l[1], l[2], l[3], c) : out.tall.quad(l[1], l[0], l[3], l[2], c);
      }
      out.tall.quad(p(ua, ya + 0.175, 0.12), p(ub, yb + 0.175, 0.12), p(ub, yb + 0.175, -0.12), p(ua, ya + 0.175, -0.12), light), out.tall.quad(p(ub, yb, 0.12), p(ua, ya, 0.12), p(ua, ya, -0.12), p(ub, yb, -0.12), steel);
      if (k) box(ua, 0, head + 0.16, ya + 0.02, 0.07, 0.1, steel, 15);
    }
    const c = light, lit = wide * GATE.sign * 0.9;
    for (const o of [-1, 1]) glows.push(x + g.nx * o * 0.3, z + g.nz * o * 0.3, g.nx * o, g.nz * o, wide, GATE.clear + 0.8, (c[0] * 0.6 + 0.25) * lit, (c[1] * 0.6 + 0.25) * lit, (c[2] * 0.6 + 0.25) * lit, foot + GATE.sign / 2, GATE.sign / 2, c[0] * 1.3 + 0.55, c[1] * 1.3 + 0.55, c[2] * 1.3 + 0.55, 1);
  }
}

/** does a screen hang on this wall (a line in the tile's metres with its way out)? Nothing else is hung there then. */
export function screened(marks: Landmarks, x0: number, z0: number, f: { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; L: number }) {
  return marks.screens.some((s) => {
    const x = s.x - x0 - f.bx, z = s.z - z0 - f.bz, u = (x * (f.ax - f.bx) + z * (f.az - f.bz)) / f.L;
    return s.nx * f.nx + s.nz * f.nz > 0.9 && Math.abs(x * f.nx + z * f.nz) < 1.2 && u > -s.w / 2 && u < f.L + s.w / 2;
  });
}
