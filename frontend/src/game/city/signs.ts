// The two pictures everything written in the city is on (`tools/city/signs.cjs` draws them): where their cells lie, what
// kind of shop each belongs to, and what light a lit one throws. DOM-free: the workers place the signs.
import cells from './signs.json';

/** x, y, w, h of a region's first cell and how many cells run across (px of 2048, y from the top); N fills the second picture */
const REGION = { H: [0, 0, 512, 128, 4], V: [0, 1024, 128, 384, 16], W: [0, 1408, 512, 256, 4], Q: [0, 1664, 128, 128, 16], R: [0, 1920, 128, 128, 16], N: [0, 0, 256, 128, 8] } as const;
/** a place in the second picture has this much more in u (`facade.ts`) */
export const SECOND = 2;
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
const byRegion: Record<Region, SignCell[]> = { H: [], V: [], W: [], Q: [], R: [], N: [] };
// (a white board is lit no brighter than a coloured one is: at one strength for all, the white ones burn out)
for (const c of cells as SignCell[]) byRegion[c.r][c.i] = { ...c, lit: c.lit * Math.min(1, 0.34 / Math.max(0.01, 0.2126 * c.mean[0] + 0.7152 * c.mean[1] + 0.0722 * c.mean[2])) };
export const signCell = (r: Region, i: number) => byRegion[r][i];

/** a cell's corners in the picture: u0, v0 (its foot), u1, v1 (its head); v from the bottom, as textures count */
export function signUv(r: Region, i: number): [number, number, number, number] {
  const [x, y, w, h, n] = REGION[r], px = x + (i % n) * w, py = y + Math.floor(i / n) * h, s = r === 'N' ? SECOND : 0;
  return [s + px / 2048, 1 - (py + h) / 2048, s + (px + w) / 2048, 1 - py / 2048];
}

/** the kinds of shop, in the order of the rooms' picture (`rooms.json`); fascias 2k and 2k + 1 are kind k's */
export const SHOP = {
  store: 0, drugs: 1, ramen: 2, izakaya: 3, cafe: 4, clothes: 5, books: 6, salon: 7, bank: 8, flowers: 9, bakery: 10, electronics: 11, arcade: 12, parlour: 13, reception: 14, lobby: 15,
} as const;
/** projecting signs (V) by index: the evening's, the day's */
export const BLADES = { night: [0, 1, 2, 3, 4, 5, 10, 14, 0, 2, 12, 13], day: [6, 7, 8, 9, 11, 12, 13, 15, 8, 7] } as const;
/** the tenants' plates (N) of the evening and of the day, up to each floor */
const upTo = (from: number) => Array.from({ length: 10 }, (_, top) => byRegion.N.slice(from, from + 64).filter((c) => c.floor! <= top).map((c) => c.i));
export const TENANTS = { night: upTo(0), day: upTo(64) } as const;
