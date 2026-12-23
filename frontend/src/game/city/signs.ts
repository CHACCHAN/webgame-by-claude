// The picture everything written in the city is on (`tools/city/signs.cjs` draws it): where its cells lie, what kind of
// shop each belongs to, and what light a lit one throws. DOM-free: the workers place the signs.
import cells from './signs.json';

/** x, y, w, h of a region's first cell and how many cells run across (px of 2048, y from the top) */
const REGION = { H: [0, 0, 512, 128, 4], V: [0, 1024, 128, 384, 16], W: [0, 1408, 512, 256, 4], Q: [0, 1664, 128, 128, 16], R: [0, 1920, 128, 128, 16] } as const;
export type Region = keyof typeof REGION;
export interface SignCell {
  r: Region;
  i: number;
  name: string;
  /** mean colour (linear), and how brightly it is lit from within (0: a painted plate) */
  mean: [number, number, number];
  lit: number;
}
const byRegion: Record<Region, SignCell[]> = { H: [], V: [], W: [], Q: [], R: [] };
for (const c of cells as SignCell[]) byRegion[c.r][c.i] = c;
export const signCell = (r: Region, i: number) => byRegion[r][i];

/** a cell's corners in the picture: u0, v0 (its foot), u1, v1 (its head); v from the bottom, as textures count */
export function signUv(r: Region, i: number): [number, number, number, number] {
  const [x, y, w, h, n] = REGION[r], px = x + (i % n) * w, py = y + Math.floor(i / n) * h;
  return [px / 2048, 1 - (py + h) / 2048, (px + w) / 2048, 1 - py / 2048];
}

/** the kinds of shop, in the order of the rooms' picture (`rooms.json`); fascias 2k and 2k + 1 are kind k's */
export const SHOP = {
  store: 0, drugs: 1, ramen: 2, izakaya: 3, cafe: 4, clothes: 5, books: 6, salon: 7, bank: 8, flowers: 9, bakery: 10, electronics: 11, arcade: 12, parlour: 13, reception: 14, lobby: 15,
} as const;
/** projecting signs (V) and plates (Q) that go with a trade, by index */
export const BLADES = { night: [0, 1, 2, 3, 4, 5, 10, 14, 0, 2, 12, 13], day: [6, 7, 8, 9, 11, 12, 13, 15, 8, 7] } as const;
export const PLATES = { night: [0, 7, 11, 12, 13, 14, 26, 27, 29, 9, 15, 16, 17, 18], day: [1, 2, 3, 4, 5, 6, 8, 9, 10, 20, 21, 22, 23, 24, 25, 19] } as const;
