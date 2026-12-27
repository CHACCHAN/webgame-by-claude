// The kinds of front a building of the free mode's town can have, in numbers: the facade's shader draws windows, frames
// and cladding from them (`facade.ts`), the workers place what stands out from a wall where a window is or is not
// (`homes.ts`). DOM-free.

import { hash } from './mesh';

/** the kinds of front the shader knows (rows of `FRONTS`) */
export const FRONT = {
  curtain: 0, ribbon: 1, office: 2, flats: 3, small: 4, mixed: 5, siding: 6, mortar: 7, school: 8, works: 9, hotel: 10, store: 11, concrete: 12, blank: 13,
  /** not walls: a cell of the signs' picture, a shop's glass front (`shops.ts`) */
  board: 14, pane: 15,
  /** the side of a block of flats its doors are on: a door and a kitchen's window to each bay, behind an open gallery */
  gallery: 16,
} as const;
/** a board that is lit by nothing of its own and throws headlights back (in the place of a lit one's strength) */
export const SHEETING = -1;
/**
 * What a wall has (bits of `grid.z`). `home`: windows on the ground floor too. `street`: looks on a street, so its upper
 * floors carry the fire brigade's marks. Over them, from `skin` on, what a blank wall is made of (`SKIN`); `washed`: lamps light it by night, from
 * the canopy up or from the coping down. `trade`: there are shops at its foot,
 * and taverns and schools over them that say so on their windows (`windowFilm.ts`); near the player, where the shops are built, it stands for `shop` over them.
 */
export const HAS = { shop: 1, balcony: 2, blank: 4, lively: 8, lobby: 16, shutter: 32, home: 64, street: 128, skin: 256, washed: 2048, trade: 4096 } as const;
/** a side wall: mortar; panels of light concrete 60 cm wide; concrete with sprayed paint, jointed by storey and bay; cast concrete as it came out of the forms; ribbed sheets */
export const SKIN = { mortar: 0, panels: 1, sprayed: 2, cast: 3, sheets: 4 } as const;

/** a gallery (`FRONT.gallery`): the middle of a bay's door, half its width, its height; its lamp's place along the bay, how far that hangs from the wall and over it (m) */
export const GALLERY = { door: 0.95, half: 0.43, tall: 2, lamp: 1.5, out: 0.6, slab: 0.17 } as const;

/** per kind of front: [margin left, right, sill, head], [recess, frame, panes per bay, mirror], [lit, cool, curtains, bays a room takes], [cladding, floor band, roughness, share of bays with a window] */
export const FRONTS: Record<number, [number[], number[], number[], number[]]> = {
  [FRONT.curtain]: [[0.03, 0.03, 0.72, 0.3], [0.06, 0.05, 1, 0.55], [0.5, 0.85, 0.12, 6], [5, 0, 0.18, 1]],
  [FRONT.ribbon]: [[0.02, 0.02, 0.95, 0.62], [0.12, 0.05, 2, 0.35], [0.5, 0.9, 0.3, 4], [4, 0, 0.5, 1]],
  [FRONT.office]: [[0.34, 0.34, 0.92, 0.58], [0.2, 0.055, 2, 0.3], [0.45, 0.85, 0.35, 3], [1, 0, 0.55, 1]],
  [FRONT.flats]: [[0.18, 0.18, 0.06, 0.5], [0.1, 0.05, 2, 0.12], [0.43, 0.25, 0.75, 1], [1, 0.25, 0.6, 1]],
  [FRONT.small]: [[0.75, 0.75, 0.95, 0.5], [0.16, 0.05, 2, 0.12], [0.43, 0.25, 0.7, 1], [1, 0, 0.6, 0.85]],
  [FRONT.mixed]: [[0.27, 0.27, 0.92, 0.6], [0.16, 0.055, 2, 0.2], [0.6, 0.6, 0.35, 3], [1, 0, 0.6, 1]],
  [FRONT.siding]: [[0.55, 0.55, 0.9, 0.45], [0.05, 0.05, 2, 0.12], [0.43, 0.2, 0.75, 1], [2, 0, 0.75, 0.62]],
  [FRONT.mortar]: [[0.5, 0.5, 0.85, 0.5], [0.05, 0.045, 2, 0.12], [0.4, 0.15, 0.75, 1], [7, 0, 0.9, 0.62]],
  [FRONT.school]: [[0.25, 0.25, 0.85, 0.36], [0.14, 0.05, 4, 0.15], [0.12, 0.8, 0.3, 3], [0, 0.3, 0.75, 1]],
  [FRONT.works]: [[0.9, 0.9, 1.3, 0.9], [0.06, 0.05, 2, 0.12], [0.2, 0.7, 0.2, 2], [4, 0, 0.55, 0.5]],
  [FRONT.hotel]: [[0.62, 0.62, 0.72, 0.5], [0.14, 0.05, 1, 0.3], [0.34, 0.1, 0.8, 1], [1, 0, 0.55, 1]],
  [FRONT.store]: [[0.3, 0.3, 0.2, 0.35], [0.1, 0.05, 2, 0.3], [0.5, 0.6, 0.2, 4], [4, 0, 0.45, 0.24]],
  [FRONT.concrete]: [[0.15, 0.15, 1.05, 0.35], [0.45, 0, 1, 0], [0.7, 0.8, 0, 8], [3, 0, 0.85, 1]],
  [FRONT.gallery]: [[1.75, 0.45, 1, 0.55], [0.09, 0.045, 2, 0.1], [0.3, 0.3, 0.85, 1], [1, 0, 0.6, 1]],
  [FRONT.blank]: [[1.1, 1.1, 1.1, 0.7], [0.08, 0.045, 1, 0.12], [0.35, 0.3, 0.6, 1], [7, 0, 0.88, 0.3]],
};

/**
 * How a kind of front orders its bays (bits, in `KINDS` of the shader from 2 on): `column`: a bay that has a window has it on every storey, for behind it lie the same
 * bathrooms, one over the other; `varied`: some bays are the stairs' or the lifts'; `tower`: from 15 storeys on a floor of machines half-way up and one under the roof;
 * `fanlight`: over its sliding leaves a window has a row of low ones of their own (`FANLIGHT` m), as every classroom has; `screen`: one in twenty of middling size stands
 * behind slats from its first storey to its top (`SCREEN`: that share, bays and storeys from and to).
 */
export const ORDER = { column: 2, varied: 4, tower: 8, fanlight: 16, screen: 32 } as const;
export const SCREEN = { share: 0.05, bays: [3, 10], storeys: [4, 12] } as const;
export const FANLIGHT = 0.52;
const COLUMN: readonly number[] = [FRONT.blank, FRONT.store, FRONT.small, FRONT.works], VARIED: readonly number[] = [FRONT.ribbon, FRONT.office, FRONT.mixed, FRONT.hotel, FRONT.school], SCREENED: readonly number[] = [FRONT.ribbon, FRONT.office, FRONT.mixed], TOWER: readonly number[] = [FRONT.curtain, FRONT.ribbon, FRONT.office, FRONT.hotel];
export const orderOf = (front: number) => (COLUMN.includes(front) ? ORDER.column : 0) + (VARIED.includes(front) ? ORDER.varied : 0) + (TOWER.includes(front) ? ORDER.tower : 0) + (front === FRONT.school ? ORDER.fanlight : 0) + (SCREENED.includes(front) ? ORDER.screen : 0);
const part = (a: number, k: number) => a * k - Math.floor(a * k);
/** what a bay is on a storey: 0 one like the others, 1 closed (the lifts are behind it), 2 the stairs', with a narrow window, 3 louvres: a floor of machines, or a front behind slats. `planOf` (`wallFace.ts`) is the same for the shader */
export function bayKind(front: number, seed: number, bays: number, storeys: number, col: number, row: number): 0 | 1 | 2 | 3 {
  const order = orderOf(front);
  if (!(order & (ORDER.varied | ORDER.tower))) return 0;
  const a = hash(seed, 67), end = part(a, 913.3);
  if (order & ORDER.tower && storeys >= 15 && row > 0 && (row === storeys - 1 || row === Math.floor(storeys * (0.42 + 0.16 * part(a, 3571.3))))) return 3;
  if (order & ORDER.screen && row > 0 && bays >= SCREEN.bays[0] && bays <= SCREEN.bays[1] && storeys >= SCREEN.storeys[0] && storeys <= SCREEN.storeys[1] && part(a, 4211.9) < SCREEN.share) return 3;
  if (!(order & ORDER.varied) || bays < 4 || part(a, 61.7) > 0.6) return 0;
  const at = end < 0.5 ? (end < 0.25 ? 0 : bays - 1) : Math.floor((end - 0.5) * 2 * bays);
  return col === at || (bays >= 14 && col === bays - 1 - at) ? (part(a, 173.1) < 0.55 ? 2 : 1) : 0;
}
/** a window of a block of flats that has no balcony before it: no wider and no lower than one can lean out of (m: half its width at most, its foot, its head at most) */
export const BARE = { half: 0.86, foot: 0.84, head: 2.16 } as const;
/** the stairs' window: half its width, its foot, its top at most (m) */
export const STAIRS = { half: 0.28, foot: 0.95, top: 2.05 } as const;
/** a small window of a side wall (`FRONT.blank`), one size to a column: [half its width, its foot, its top] in a bay `bw` wide and `h` high (none under 0.2 m) */
export function sideWindow(cell: number, bw: number, h: number): [number, number, number] {
  const r = hash(cell, 0, 15);
  return [Math.min(0.25 + 0.36 * r, bw / 2 - 0.35), Math.min(0.95 + 0.5 * part(r, 97.3), h - 1.25), h - 0.7];
}
