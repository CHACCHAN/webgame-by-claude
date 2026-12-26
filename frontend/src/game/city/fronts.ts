// The kinds of front a building of the free mode's town can have, in numbers: the facade's shader draws windows, frames
// and cladding from them (`facade.ts`), the workers place what stands out from a wall where a window is or is not
// (`homes.ts`). DOM-free.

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
 * the canopy up or from the coping down.
 */
export const HAS = { shop: 1, balcony: 2, blank: 4, lively: 8, lobby: 16, shutter: 32, home: 64, street: 128, skin: 256, washed: 2048 } as const;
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
  [FRONT.school]: [[0.12, 0.12, 0.85, 0.3], [0.14, 0.05, 4, 0.15], [0.12, 0.8, 0.3, 3], [0, 0.3, 0.75, 1]],
  [FRONT.works]: [[0.9, 0.9, 1.3, 0.9], [0.06, 0.05, 2, 0.12], [0.2, 0.7, 0.2, 2], [4, 0, 0.55, 0.5]],
  [FRONT.hotel]: [[0.62, 0.62, 0.72, 0.5], [0.14, 0.05, 1, 0.3], [0.34, 0.1, 0.8, 1], [1, 0, 0.55, 1]],
  [FRONT.store]: [[0.9, 0.9, 1, 1.2], [0.1, 0.05, 2, 0.3], [0.5, 0.6, 0.5, 4], [4, 0.2, 0.45, 0.2]],
  [FRONT.concrete]: [[0.15, 0.15, 1.05, 0.35], [0.45, 0, 1, 0], [0.7, 0.8, 0, 8], [3, 0, 0.85, 1]],
  [FRONT.gallery]: [[1.75, 0.45, 1, 0.55], [0.09, 0.045, 2, 0.1], [0.3, 0.3, 0.85, 1], [1, 0, 0.6, 1]],
  [FRONT.blank]: [[1.1, 1.1, 1.1, 0.7], [0.08, 0.045, 1, 0.12], [0.35, 0.3, 0.6, 1], [7, 0, 0.88, 0.42]],
};
