// What the walls of the town are made of, in numbers: the workers choose a cladding for every wall (`cladOf`, from the
// building's use, frame, height and its own dice), the facade's shader draws it (`facade.ts`, with the surfaces of
// `tools/surfaces/walls.json`). And how big the windows of a home are (`opening`), which the shader and what is built round
// a window (`homes.ts`, `relief/`) have to agree on. DOM-free.
import { USE } from './format';
import { FRONT, HAS, SKIN } from './fronts';
import { STUFF, hash } from './mesh';

/** kinds of cladding (rows of `CLADS`; at most 32) */
export const CLAD = {
  /** painted concrete, smooth */
  paint: 0,
  /** glazed tiles 45 × 95 mm in a square grid */
  mosaic: 1,
  /** boards of fibre cement, a line every 15 cm */
  lap: 2,
  /** concrete as it came out of the forms */
  cast: 3,
  /** flat sheets of metal, jointed */
  panel: 4,
  /** the opaque glass of a curtain wall */
  curtain: 5,
  /** unglazed tiles 60 × 227 mm */
  longs: 6,
  /** mortar with a sprayed coat of grit */
  spray: 7,
  /** the same on panels of light concrete, 60 cm wide */
  alc: 8,
  /** the same on concrete, jointed by storey and bay */
  coat: 9,
  /** a thick coat with its drops pressed flat */
  stucco: 10,
  brick: 11,
  /** slim tiles standing on end */
  border: 12,
  /** folded steel sheet */
  rib: 13,
  /** corrugated iron */
  wave: 14,
  /** dark boards with battens */
  wood: 15,
  granite: 16,
  /** combed slabs 34 cm high */
  slab: 17,
} as const;

/**
 * Per cladding: [surface, share of the photograph's own tones, relief, roughness ×],
 * [a tile's width and height (m; 0: none), its offset row by row, how much tiles differ in tone],
 * [joints: every … m along (0 none, −n every n bays), every … m up (0 none, −1 every storey), their width (m), how dark],
 * [how much dirt it takes, how clearly rain runs over it, how much it rusts, how far it cracks]
 */
export const CLADS: Record<number, { surface: string; look: [number, number, number]; tile: [number, number, number, number]; joint: [number, number, number, number]; age: [number, number, number, number] }> = {
  [CLAD.paint]: { surface: 'plain', look: [0.8, 0.7, 1.05], tile: [0, 0, 0, 0], joint: [0, -1, 0.018, 0.45], age: [0.9, 1, 0.1, 0.7] },
  [CLAD.mosaic]: { surface: 'mosaic', look: [1, 1, 1], tile: [0.1, 0.05, 0, 0.1], joint: [-2, -1, 0.014, 0.4], age: [0.55, 0.8, 0.1, 0] },
  [CLAD.lap]: { surface: 'lap', look: [1, 0.9, 1.1], tile: [0, 0, 0, 0], joint: [3.03, 0, 0.01, 0.5], age: [0.6, 0.75, 0.05, 0] },
  [CLAD.cast]: { surface: 'cast', look: [1, 1, 1.1], tile: [0, 0, 0, 0], joint: [0, -1, 0.02, 0.5], age: [1, 1, 0.12, 0.6] },
  [CLAD.panel]: { surface: 'spray', look: [0.12, 0.05, 0.48], tile: [0, 0, 0, 0], joint: [-1, 0.9, 0.014, 0.6], age: [0.45, 0.7, 0.1, 0] },
  [CLAD.curtain]: { surface: 'spray', look: [0.05, 0, 0.2], tile: [0, 0, 0, 0], joint: [0, 0, 0.01, 0], age: [0.2, 0.2, 0, 0] },
  [CLAD.longs]: { surface: 'longs', look: [1, 1, 1], tile: [0.237, 1.896 / 28, 0.5, 0.2], joint: [-3, -1, 0.018, 0.4], age: [0.5, 0.45, 0.05, 0] },
  [CLAD.spray]: { surface: 'spray', look: [1, 0.8, 1], tile: [0, 0, 0, 0], joint: [0, 0, 0.012, 0.3], age: [1, 1, 0.1, 0.9] },
  [CLAD.alc]: { surface: 'spray', look: [1, 0.75, 1], tile: [0.6, 3, 0, 0.035], joint: [0.6, -1, 0.011, 0.38], age: [0.85, 1, 0.1, 0.2] },
  [CLAD.coat]: { surface: 'spray', look: [1, 0.9, 1], tile: [0, 0, 0, 0], joint: [-2, -1, 0.022, 0.4], age: [1, 1, 0.12, 0.75] },
  [CLAD.stucco]: { surface: 'stucco', look: [0.35, 0.5, 1], tile: [0, 0, 0, 0], joint: [0, -1, 0.022, 0.4], age: [1.05, 0.9, 0.1, 0.8] },
  [CLAD.brick]: { surface: 'brick', look: [0.9, 1, 1], tile: [0, 0, 0, 0], joint: [-3, -1, 0.014, 0.35], age: [0.5, 0.45, 0, 0] },
  [CLAD.border]: { surface: 'border', look: [1, 1, 0.8], tile: [0.05, 2 / 13, 0, 0.12], joint: [-2, -1, 0.014, 0.4], age: [0.5, 0.6, 0.05, 0] },
  [CLAD.rib]: { surface: 'rib', look: [1, 1, 1], tile: [0, 0, 0, 0], joint: [0, 0, 0.012, 0.4], age: [0.5, 0.8, 0.8, 0] },
  [CLAD.wave]: { surface: 'wave', look: [1, 1, 0.8], tile: [0, 0, 0, 0], joint: [0, 1.8, 0.01, 0.35], age: [0.8, 0.9, 1, 0] },
  [CLAD.wood]: { surface: 'wood', look: [1, 1, 1], tile: [0, 0, 0, 0], joint: [0, 0, 0.01, 0.3], age: [0.6, 0.6, 0.05, 0] },
  [CLAD.granite]: { surface: 'granite', look: [0.9, 1, 0.6], tile: [0.6, 0.9, 0, 0.09], joint: [0, 0, 0.008, 0], age: [0.3, 0.4, 0, 0] },
  [CLAD.slab]: { surface: 'slab', look: [1, 1, 0.85], tile: [0, 0, 0, 0], joint: [-2, -1, 0.014, 0.4], age: [0.6, 0.6, 0.05, 0] },
};
/** the layers of `public/textures/walls` the shader reads, in the order it knows them by; the last is the sheet of runs, cracks and clouds */
export const SURFACES = ['mosaic', 'longs', 'spray', 'stucco', 'rib', 'brick', 'border', 'lap', 'wave', 'cast', 'plain', 'wood', 'granite', 'slab', 'grime'] as const;

/** the colours each is made in (as one sees it: the photograph's tone is laid over that) */
const COLOURS: Record<number, readonly string[]> = {
  [CLAD.paint]: ['#c9c5bb', '#b8b4aa', '#d6d2c7', '#a8a59d', '#c4b8a3'],
  [CLAD.mosaic]: ['#d3d1c9', '#d8d6ce', '#cdc3ae', '#bcab90', '#c7b79c', '#a9a9a4', '#8f9190', '#94745b', '#7a5a47', '#5c483d', '#bfa28e', '#d0cabb', '#48494a', '#8d978c', '#dedfdb', '#d9d5ca', '#e2e0d9'],
  [CLAD.lap]: ['#dcd8cd', '#e2dfd6', '#cfc5b2', '#c6b9a2', '#a8a59e', '#8d8c89', '#5d5650', '#d9cfbd', '#6b5b4e', '#48505a', '#ded6c4', '#e4e2da', '#dddfdc', '#d6d2c6'],
  [CLAD.cast]: ['#a19f98', '#96938c', '#aba8a0'],
  [CLAD.panel]: ['#b9bcbc', '#a2a6a7', '#cfd0cc', '#8b8f91', '#777c7f', '#c5beb0', '#5a5e61', '#d8d8d3'],
  [CLAD.curtain]: ['#4d5a62', '#59646a', '#434d52'],
  [CLAD.longs]: ['#7f5c4c', '#8f735e', '#66504a', '#a28c74', '#5f5048', '#80746a', '#ae9f8a', '#704b40', '#beb2a0'],
  [CLAD.spray]: ['#ddd8cb', '#d3cab9', '#e0ddd4', '#cabda6', '#d6cabb', '#c0baad', '#cdc4b6', '#d2c1b4', '#d6ccb1', '#b2aea6', '#e3e0d8', '#e4e1d8', '#dedcd5', '#e6e2d6', '#dfe0dc'],
  [CLAD.alc]: ['#d6d2c7', '#cbc6b9', '#dedbd2', '#bdb8ac', '#c9c0ae', '#b0ada6', '#dfddd5'],
  [CLAD.coat]: ['#d2cabb', '#c4baa8', '#dcd6ca', '#b9ae9b', '#cdb9a6', '#aaa396', '#d8c9b4', '#dfdcd3', '#d9d9d4', '#e2dfd6', '#d0cec7'],
  [CLAD.stucco]: ['#ddd8cb', '#d0c5b0', '#c6ac97', '#cbbfa8', '#e0dcd2', '#b8ab97', '#e4e1d8', '#dfddd6'],
  [CLAD.brick]: ['#805a4b', '#704b3f', '#a18770', '#bdae98', '#84786c', '#624a42', '#8d6655'],
  [CLAD.border]: ['#787871', '#616462', '#aaa08f', '#8d735e', '#c6c0b1', '#4b4846', '#d0ccc1', '#6a5144', '#d9d6cc', '#bcb6a8'],
  [CLAD.rib]: ['#a7abac', '#4b3f38', '#2f3133', '#c3bba9', '#5b6a62', '#8b8f91', '#d3d1ca'],
  [CLAD.wave]: ['#7f8d92', '#8f8a80', '#7d8a7d', '#6f625a', '#9aa0a0'],
  [CLAD.wood]: ['#4a3d34', '#5a4636', '#3a332e', '#6d5a49'],
  [CLAD.granite]: ['#8f8b88', '#6f6c6b', '#a9a39c', '#4a4949', '#a08a80', '#b9b4ac', '#c3beb6'],
  [CLAD.slab]: ['#a9a59b', '#c5c0b4', '#8d8a84', '#d2cec4', '#77736d', '#dad7ce'],
};
/** … and in what a ground floor of its own is made in under other walls (`FACE.under`): 16 of them, the shader's too */
export const UNDER = ['#805a4b', '#624a42', '#7b756d', '#988874', '#5b534c', '#b3a999', '#7b5a4c', '#4d4a47', '#8f8b88', '#6f6c6b', '#4a4949', '#a9a39c', '#a19f98', '#b9ad98', '#787871', '#3f3a36'] as const;
const UNDER_HOME = [0, 1, 2, 3, 4, 5, 6, 7, 13, 15], UNDER_LAP = [2, 4, 5, 7, 11, 13, 15], UNDER_BLOCK = [2, 8, 9, 10, 11, 12, 14];

/** how a wall is made: its cladding and colour; what its ground floor is clad with (the same: no other), and that one's colour (`UNDER`) */
export interface Clad {
  clad: number;
  colour: string;
  under: number;
  tone: number;
}

type Odds = readonly (readonly [number, number])[];
/** [cladding, how often] */
const ODDS: Record<number, Odds> = {
  [FRONT.curtain]: [[CLAD.curtain, 1]],
  [FRONT.ribbon]: [[CLAD.panel, 40], [CLAD.mosaic, 22], [CLAD.border, 10], [CLAD.slab, 12], [CLAD.granite, 16]],
  [FRONT.office]: [[CLAD.mosaic, 36], [CLAD.border, 14], [CLAD.longs, 9], [CLAD.granite, 10], [CLAD.slab, 12], [CLAD.coat, 15], [CLAD.brick, 4]],
  [FRONT.flats]: [[CLAD.mosaic, 50], [CLAD.longs, 12], [CLAD.border, 8], [CLAD.coat, 21], [CLAD.brick, 5], [CLAD.stucco, 4]],
  [FRONT.small]: [[CLAD.mosaic, 30], [CLAD.spray, 18], [CLAD.coat, 18], [CLAD.brick, 9], [CLAD.stucco, 10], [CLAD.alc, 8], [CLAD.longs, 7]],
  [FRONT.mixed]: [[CLAD.mosaic, 34], [CLAD.coat, 18], [CLAD.alc, 10], [CLAD.border, 11], [CLAD.longs, 9], [CLAD.stucco, 6], [CLAD.slab, 5], [CLAD.brick, 4], [CLAD.cast, 3]],
  [FRONT.siding]: [[CLAD.lap, 46], [CLAD.spray, 24], [CLAD.stucco, 10], [CLAD.rib, 8], [CLAD.brick, 6], [CLAD.alc, 6]],
  [FRONT.mortar]: [[CLAD.spray, 52], [CLAD.stucco, 20], [CLAD.lap, 10], [CLAD.wood, 9], [CLAD.wave, 5], [CLAD.paint, 4]],
  [FRONT.school]: [[CLAD.coat, 60], [CLAD.stucco, 16], [CLAD.paint, 24]],
  [FRONT.works]: [[CLAD.rib, 46], [CLAD.wave, 16], [CLAD.alc, 38]],
  [FRONT.hotel]: [[CLAD.mosaic, 40], [CLAD.border, 16], [CLAD.coat, 20], [CLAD.slab, 10], [CLAD.longs, 14]],
  [FRONT.store]: [[CLAD.panel, 45], [CLAD.slab, 20], [CLAD.mosaic, 35]],
  [FRONT.concrete]: [[CLAD.cast, 1]],
};
const pick = (odds: Odds, r: number) => {
  let left = r * odds.reduce((s, [, n]) => s + n, 0);
  for (const [c, n] of odds) if ((left -= n) < 0) return c;
  return odds[0][0];
};
const colourOf = (clad: number, r: number) => COLOURS[clad][Math.min(COLOURS[clad].length - 1, Math.floor(r * COLOURS[clad].length))];

/** a place in `UNDER`, + 1 */
const under = (of: readonly number[], r: number) => of[Math.floor(r * of.length)] + 1;

/** what a building's walls are clad with, by its front, use and dice */
export function cladOf(front: number, use: number, storeys: number, seed: number): Clad {
  const clad = pick(ODDS[front] ?? ODDS[FRONT.mixed], hash(seed, 201)), home = front === FRONT.siding || front === FRONT.mortar || (front === FRONT.small && use === USE.house);
  const colour = colourOf(clad, hash(seed, 202)), r = hash(seed, 203), k = hash(seed, 204);
  // (a newer house often wears brick or dark boards round its ground floor, a block stone or bigger tiles)
  if (home && storeys >= 2 && front === FRONT.siding && r < 0.36) return { clad, colour, under: k < 0.5 ? CLAD.brick : k < 0.75 ? CLAD.lap : CLAD.longs, tone: under(k >= 0.5 && k < 0.75 ? UNDER_LAP : UNDER_HOME, hash(seed, 205)) };
  if (!home && storeys >= 3 && front !== FRONT.curtain && front !== FRONT.concrete && front !== FRONT.works && front !== FRONT.school && r < 0.6) return { clad, colour, under: k < 0.5 ? CLAD.granite : k < 0.75 ? CLAD.longs : CLAD.slab, tone: under(UNDER_BLOCK, hash(seed, 205)) };
  if (front === FRONT.curtain) return { clad, colour, under: CLAD.granite, tone: 10 + Math.floor(k * 2) };
  return { clad, colour, under: clad, tone: 0 };
}
/** the side of a block that looks at the next house: by its `SKIN` */
export function sideOf(skin: number, own: Clad, seed: number): Clad {
  const r = hash(seed, 206), dear = own.clad === CLAD.lap || own.clad === CLAD.spray || own.clad === CLAD.stucco || own.clad === CLAD.brick || own.clad === CLAD.coat || own.clad === CLAD.alc || own.clad === CLAD.rib;
  // (a plain wall goes round the house as it is; tiles end at the corner)
  if (skin === SKIN.mortar) return dear ? { ...own, under: own.clad } : { clad: CLAD.spray, colour: colourOf(CLAD.coat, r), under: CLAD.spray, tone: 0 };
  const clad = skin === SKIN.panels ? CLAD.alc : skin === SKIN.sprayed ? CLAD.coat : skin === SKIN.cast ? CLAD.cast : r < 0.6 ? CLAD.rib : CLAD.wave;
  return { clad, colour: colourOf(clad, hash(seed, 207)), under: clad, tone: 0 };
}
/** the cladding of a face nobody chose one for */
export const plainClad = (front: number, has: number) => (front === FRONT.blank ? [CLAD.spray, CLAD.alc, CLAD.coat, CLAD.cast, CLAD.rib][Math.floor(has / HAS.skin) & 7] ?? CLAD.spray : front === FRONT.curtain ? CLAD.curtain : front === FRONT.siding ? CLAD.lap : front === FRONT.mortar ? CLAD.spray : front === FRONT.concrete ? CLAD.cast : front === FRONT.works || front === FRONT.ribbon || front === FRONT.store ? CLAD.panel : front === FRONT.school ? CLAD.paint : CLAD.mosaic);

// ---- the windows of homes

/**
 * The openings a home's wall has, eight to a kind of wall, one thrown for each bay and storey: [width, height (m), leaves,
 * how likely its glass is frosted]. All of a storey end at one height (`LINTEL`), as they do in reality: a frame house has
 * its lintels in one line.
 */
export const OPENINGS: readonly (readonly (readonly [number, number, number, number])[])[] = [
  // houses
  [[1.65, 1.15, 2, 0], [1.65, 1.1, 2, 0], [1.65, 1.8, 2, 0.1], [1.25, 1.1, 2, 0.1], [1.25, 0.9, 2, 0.2], [0.62, 0.92, 1, 0.5], [0.4, 1.12, 1, 0.3], [0.62, 0.5, 1, 1]],
  // … their sides, and the narrow sides of blocks
  [[0.75, 0.9, 2, 0.6], [0.62, 0.5, 1, 1], [0.62, 0.92, 1, 0.6], [0.92, 0.92, 2, 0.5], [1.25, 1.05, 2, 0.2], [0.4, 1.12, 1, 0.4], [0.75, 0.5, 2, 1], [1.25, 0.9, 2, 0.3]],
  // small blocks
  [[1.68, 1.2, 2, 0], [1.65, 1.1, 2, 0], [1.25, 1.1, 2, 0.1], [1.7, 1.3, 2, 0], [1.25, 1.1, 2, 0.1], [0.75, 1.1, 1, 0.3], [1.65, 1.2, 2, 0], [0.62, 0.62, 1, 1]],
];
/** m over its floor */
export const LINTEL = 2.12;
/** the row of `OPENINGS` a front takes; −1: its windows are the margins of `FRONTS` */
export const openingsOf = (front: number) => (front === FRONT.siding || front === FRONT.mortar ? 0 : front === FRONT.blank ? 1 : front === FRONT.small ? 2 : -1);
/** a window of such a wall in the bay `col` (`bw` m wide) and storey `row` (`h` m high): where it is in them. The shader's sum is the same (`facade.ts`) */
export function opening(kind: number, seed: number, col: number, row: number, bw: number, h: number): { u0: number; u1: number; y0: number; y1: number } | null {
  const cell = seed * 97 + col, [w, tall] = OPENINGS[kind][Math.min(7, Math.floor(hash(cell, row, 12) * 8))], width = Math.min(w, bw - 0.3), y1 = Math.min(h - 0.35, LINTEL);
  if (width < 0.35 || y1 < 1) return null;
  const mid = bw / 2 + (hash(cell, row, 13) - 0.5) * (bw - 0.3 - width);
  return { u0: mid - width / 2, u1: mid + width / 2, y0: Math.max(0.1, y1 - tall), y1 };
}

// ---- the roofs of homes

/** a home's roof, a quarter of them each (colour as it was new and clean; `STUFF`) */
export const COVERS: readonly (readonly [stuff: number, share: number, colours: readonly string[]])[] = [
  [STUFF.slate, 48, ['#66625c', '#56575b', '#5e514b', '#57605a', '#706e69', '#494b50', '#5b524d', '#4f5154']],
  [STUFF.roofTile, 27, ['#6c7074', '#777b7e', '#5f6367', '#6c7074', '#35506b', '#6b5040', '#565a5e']],
  [STUFF.seam, 25, ['#4a5861', '#7f878b', '#6b4a3d', '#48685f', '#3d4145', '#9a9fa1', '#58798c', '#74523f']],
];
export function coverOf(r: number, tone: number): [string, number] {
  let left = r * COVERS.reduce((s, [, n]) => s + n, 0);
  const [stuff, , colours] = COVERS.find(([, n]) => (left -= n) < 0) ?? COVERS[0];
  return [colours[Math.min(colours.length - 1, Math.floor(tone * colours.length))], stuff];
}
