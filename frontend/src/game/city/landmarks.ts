// The town's great signs, which no survey has: the screens of light on the houses round the stations, and the gates over
// the streets into 歌舞伎町. Where they are is measured on the packed town (`cityLandmarks.test.ts` holds the screens to
// their walls and the gates' posts off the carriageway); what they show is our own (`tools/city/visions.cjs`). The
// workers build the steel and the light on the street (`addLandmarks`), `Visions.ts` draws the pictures. DOM-free.
import type { StreetOut } from './street';
import { STUFF, paint, type Paint } from './mesh';
import { entrance } from './entrances';
import { EAST_SCREENS, SCREEN_OUT, isBent, onBend, skin, type Screen } from './visionScreens';
import { screenFrame } from './visionScreenFrame';
export { SCREEN_OUT, type Screen } from './visionScreens';

/** a gate over a street: the middle between its posts, the ground there, half the way between the posts, the way it looks */
export interface Gate {
  name: string;
  x: number;
  y: number;
  z: number;
  half: number;
  nx: number;
  nz: number;
  style: 'ichiban' | 'sakura' | 'central' | 'azuma';
}
export interface Landmarks {
  screens: Screen[];
  gates: Gate[];
  cinema?: boolean;
}

const SHINJUKU: Landmarks = {
  cinema: true,
  screens: [
    ...EAST_SCREENS,
    { name: '新宿通り', x: -571.4, y: 57, z: 967.6, w: 14.8, h: 8.3, nx: 0.487, nz: -0.874, film: 1 },
    { name: '大ガード西', x: -1022.225, y: 57.5, z: 685.455, w: 17.2, h: 9.7, nx: 0.04885, nz: 0.998806, film: 3, mount: { kind: 'bridge' } },
    { name: '高田馬場駅前', x: -506.4, y: 39.5, z: -1432.7, w: 13, h: 7.3, nx: 0.335, nz: -0.942, film: 5 },
  ],
  gates: [
    { name: '歌舞伎町一番街', x: -813.4, y: 32.87, z: 679.8, half: 5.25, nx: -0.289, nz: 0.957, style: 'ichiban' },
    { name: 'さくら通り', x: -694, y: 32.94, z: 714.9, half: 4.75, nx: -0.363, nz: 0.932, style: 'sakura' },
    { name: '東通り', x: -648.7, y: 32.97, z: 727.8, half: 3.75, nx: -0.363, nz: 0.932, style: 'azuma' },
    { name: 'セントラルロード', x: -766.9, y: 32.72, z: 690, half: 3.95, nx: -0.291, nz: 0.957, style: 'central' },
  ],
};
const NONE: Landmarks = { screens: [], gates: [] };
export const landmarksOf = (base: string): Landmarks => (/\/shinjuku\/?$/.test(base) ? SHINJUKU : NONE);

/** the picture (2048 × 1024 px): 3 × 2 films of 682 × 384, under them 3 × 2 signs of 682 × 128 */
export const FILMS = 6;
/** Phase difference between successive programmes, in fractions of a slot. */
export const FILM_PHASE = 0.31;
export const FILM_CELL = { w: 682 / 2048, h: 384 / 1024 }, SIGN_CELL = { w: 682 / 2048, h: 128 / 1024, top: 768 / 1024 };
/** the mean light of the films (linear), for what falls on the street */
const MEAN = [0.24, 0.16, 0.12];

/** The clear height over the carriageway. */
export const GATE = { clear: 5.25 } as const;

const STEEL = paint('#4b5054', STUFF.metal), DARK = paint('#15171a', STUFF.paint);

/** Into the tile whose corner is at (x0, z0): its steel, its posts and its light. */
export function addLandmarks(out: StreetOut, glows: number[], marks: Landmarks, x0: number, z0: number, size: number, over: (x: number, z: number) => number) {
  const here = (m: { x: number; z: number }) => m.x >= x0 && m.x < x0 + size && m.z >= z0 && m.z < z0 + size;
  for (const s of marks.screens) {
    if (!here(s)) continue;
    // (along the wall, seen from before it to the right)
    const x = s.x - x0, z = s.z - z0, rx = s.nz, rz = -s.nx, at = (u: number, o: number): [number, number] => [x + rx * u + s.nx * o, z + rz * u + s.nz * o];
    if (s.mount) screenFrame(out.tall, s, x0, z0, out.faces);
    else {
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
    }
    const edge = isBent(s) ? skin(s, s.w / 2) : null, lit = s.w * s.h * 1.6;
    const [gx, gz] = edge ? [edge.x - x0, edge.z - z0] : at(0, SCREEN_OUT);
    glows.push(gx, gz, s.nx, s.nz, s.w / 2, Math.max(4, s.y - over(x + s.nx * 6, z + s.nz * 6)), MEAN[0] * lit, MEAN[1] * lit, MEAN[2] * lit, s.y, s.h / 2, MEAN[0] * 2.4, MEAN[1] * 2.4, MEAN[2] * 2.4, 1);
  }
  for (const g of marks.gates) if (here(g)) entrance(g, out, glows, x0, z0, over);
}

/** does a screen hang on this wall (a line in the tile's metres with its way out)? Nothing else is hung there then. */
export function screened(marks: Landmarks, x0: number, z0: number, f: { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; L: number }) {
  return marks.screens.some((s) => {
    if (isBent(s)) return onBend(s, x0 + f.bx, z0 + f.bz, f.nx, f.nz, f.L);
    const x = s.x - x0 - f.bx, z = s.z - z0 - f.bz, u = (x * (f.ax - f.bx) + z * (f.az - f.bz)) / f.L;
    return s.nx * f.nx + s.nz * f.nz > 0.9 && Math.abs(x * f.nx + z * f.nz) < 1.2 && u > -s.w / 2 && u < f.L + s.w / 2;
  });
}
