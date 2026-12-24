// The three pictures everything written in the city is on (`tools/city/signs.cjs` draws the first two, `boards.cjs` the
// third): where their cells lie, what kind of shop each belongs to, and what light a lit one throws. DOM-free: the
// workers place the signs.
import drawn from './boards.json';
import { SIGN, type CityIndex } from './format';
import type { Landmarks } from './landmarks';
import cells from './signs.json';

/**
 * x, y, w, h of a region's first cell and how many cells run across (px of 2048, y from the top): fascias, projecting signs,
 * roof boards, the discs over a hydrant and a bus stop, the plate under the hydrant's, a pole's advertisement, a timetable, traffic signs; N (tenants) fills the second picture
 */
const REGION = { H: [0, 0, 512, 128, 4], V: [0, 1024, 128, 384, 16], W: [0, 1408, 512, 256, 4], K: [0, 1664, 128, 128, 1], A: [128, 1664, 64, 128, 8], E: [640, 1664, 96, 256, 14], T: [1984, 1664, 64, 128, 1], R: [0, 1920, 128, 128, 16], N: [0, 0, 256, 128, 8] } as const;
/** a place in the second picture has this much more in u, one in the third that much (`facade.ts`) */
export const SECOND = 2, THIRD = 4;
export type Region = keyof typeof REGION;
export interface SignCell {
  r: Region;
  i: number;
  name: string;
  /** mean colour (linear), and how brightly it is lit from within (0: a painted plate) */
  mean: [number, number, number];
  lit: number;
  /** N: the floor on it (−1: the first below the ground) */
  floor?: number;
}
const byRegion: Record<Region, SignCell[]> = { H: [], V: [], W: [], K: [], A: [], E: [], T: [], R: [], N: [] };
// (a white board is lit no brighter than a coloured one is: at one strength for all, the white ones burn out)
for (const c of cells as SignCell[]) byRegion[c.r][c.i] = { ...c, lit: c.lit * Math.min(1, 0.34 / Math.max(0.01, 0.2126 * c.mean[0] + 0.7152 * c.mean[1] + 0.0722 * c.mean[2])) };
export const signCell = (r: Region, i: number) => byRegion[r][i];

/** a cell's corners in the picture: u0, v0 (its foot), u1, v1 (its head); v from the bottom, as textures count */
export function signUv(r: Region, i: number): [number, number, number, number] {
  const [x, y, w, h, n] = REGION[r], px = x + (i % n) * w, py = y + Math.floor(i / n) * h, s = r === 'N' ? SECOND : 0;
  return [s + px / 2048, 1 - (py + h) / 2048, s + (px + w) / 2048, 1 - py / 2048];
}

type Uv = [number, number, number, number];
const third = (x: number, y: number, w: number, h: number): Uv => [THIRD + x / 2048, 1 - (y + h) / 2048, THIRD + (x + w) / 2048, 1 - y / 2048];
/** a guide sign over the road (`half` 1, 2: the upper or the lower of two boards in one cell), the plate with a junction's name: by their place in the third picture */
export const guideUv = (k: number, half = 0) => third((k % 9) * 227, Math.floor(k / 9) * 148 + (half === 2 ? 74 : 0), 227, half ? 74 : 148);
export const plateUv = (k: number) => third((k % 12) * 170, 1332 + Math.floor(k / 12) * 42, 170, 42);
/** the last plate: the board over the stairs to the underground */
export const SUBWAY = 203;
/** what the third picture shows for this city: per guide sign of its index, and per controller the junction's plate (−1: none) */
export interface Boards {
  guides: number[];
  plates: number[];
  /** the screens of light and the gates (`landmarks.ts`) */
  marks?: Landmarks;
}
export function boardsOf({ guides, crossings }: Pick<CityIndex, 'guides' | 'crossings'>): Boards {
  const plates: number[] = [], says = (g: CityIndex['guides'][number]) => [g.ahead, g.left, g.right, g.route, g.fast && `fast ${g.fast.join()}`].join('/'), there = (drawn.guides as CityIndex['guides']).map(says);
  for (const [name, controllers] of Object.entries(crossings ?? {})) for (const c of controllers) plates[c] = drawn.crossings.indexOf(name);
  for (let c = 0; c < plates.length; c++) plates[c] ??= -1;
  return { guides: guides.map((g) => there.indexOf(says(g))), plates };
}

/** the outlines traffic signs are cut to, in their cell (0 … 1, y up, counter-clockwise from the front) */
const corner = (pts: readonly (readonly [number, number])[], r: number) => pts.flatMap(([x, y], i) => {
  // (each corner taken off by three short edges)
  const [a, b] = [pts.at(i - 1)!, pts[(i + 1) % pts.length]], to = ([p, q]: readonly [number, number]) => { const l = Math.hypot(p - x, q - y); return [x + ((p - x) / l) * r, y + ((q - y) / l) * r] as const; };
  const p = to(a), q = to(b), m = [(p[0] + q[0]) / 4 + x / 2, (p[1] + q[1]) / 4 + y / 2] as const;
  return [p, m, q];
});
export const DISC = Array.from({ length: 18 }, (_, i) => [0.5 + 0.5 * Math.cos((i / 18) * 2 * Math.PI), 0.5 + 0.5 * Math.sin((i / 18) * 2 * Math.PI)] as const);
export interface SignForm {
  /** its cell in region R, mirrored or not; the cell's width and height on the plate (m) */
  cell: number;
  flip: boolean;
  w: number;
  h: number;
  outline: readonly (readonly [number, number])[];
}
const form = (cell: number, w = 0.6, h = w, outline: SignForm['outline'] = DISC, flip = false): SignForm => ({ cell, flip, w, h, outline });
const RECT = corner([[0, 0], [1, 0], [1, 1], [0, 1]], 0.04);
/** the traffic signs (`SIGN`) at their real sizes: discs of 60 cm, a triangle of 80 cm, a diamond of 45 cm */
export const SIGNS: Record<number, SignForm> = {
  [SIGN.stop]: form(0, 0.8, 0.8, corner([[0.5, 0.095], [1, 0.96], [0, 0.96]], 0.06)),
  [SIGN.limit20]: form(1), [SIGN.limit30]: form(2), [SIGN.limit40]: form(3), [SIGN.limit50]: form(4), [SIGN.limit60]: form(5), [SIGN.noParking]: form(6), [SIGN.noEntry]: form(7),
  [SIGN.oneWay]: form(8, 0.6, 0.3, RECT), [SIGN.oneWayRight]: form(8, 0.6, 0.3, RECT, true),
  [SIGN.crossing]: form(9, 0.6, 0.6, corner([[0, 0], [1, 0], [1, 0.64], [0.5, 1], [0, 0.64]], 0.04)),
  [SIGN.noVehicles]: form(10), [SIGN.bicycle]: form(11), [SIGN.noRight]: form(12), [SIGN.noLeft]: form(13), [SIGN.aheadOnly]: form(14),
  [SIGN.school]: form(15, 0.636, 0.636, corner([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], 0.06)),
};

/** the kinds of shop, in the order of the rooms' picture (`rooms.json`); fascias 2k and 2k + 1 are kind k's */
export const SHOP = {
  store: 0, drugs: 1, ramen: 2, izakaya: 3, cafe: 4, clothes: 5, books: 6, salon: 7, bank: 8, flowers: 9, bakery: 10, electronics: 11, arcade: 12, parlour: 13, reception: 14, lobby: 15,
} as const;
/** projecting signs (V) by index: the evening's, the day's */
export const BLADES = { night: [0, 1, 2, 3, 4, 5, 10, 14, 0, 2, 12, 13], day: [6, 7, 8, 9, 11, 12, 13, 15, 8, 7] } as const;
/** the tenants' plates (N) of the evening and of the day, up to each floor */
const upTo = (from: number) => Array.from({ length: 10 }, (_, top) => byRegion.N.slice(from, from + 64).filter((c) => c.floor! <= top).map((c) => c.i));
export const TENANTS = { night: upTo(0), day: upTo(64) } as const;
