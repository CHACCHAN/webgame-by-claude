// The sheets everything written in the city is on (`tools/city/signs.cjs` draws all but the third, `boards.cjs` that one):
// where their cells lie, what kind of shop each belongs to, how such a sign is built, and what light a lit one throws.
// DOM-free: the workers place the signs.
import drawn from './boards.json';
import { SIGN, type CityIndex } from './format';
import type { Landmarks } from './landmarks';
import big from './bigSigns.json';
import cells from './signs.json';

/** the sheets in the order of the array they are bound as (`pictures.ts`): a place on sheet k has 2k more in u (`boardLook.ts`) */
export const SHEETS = ['signs', 'names', 'boards', 'more', 'print', 'side', 'glass', 'big'] as const;
export const SECOND = 2, THIRD = 4, FOURTH = 6, FIFTH = 8, SIXTH = 10, EIGHTH = 14;
/**
 * x, y, w, h of a region's first cell, how many cells run across (px of 2048, y from the top), and its sheet: fascias, projecting signs,
 * roof boards, the discs over a hydrant and a bus stop, the plate under the hydrant's, a pole's advertisement, a timetable, traffic signs; N: the
 * tenants' plates; F, U: more fascias and projecting signs; D: fifty fascias more, below the plates
 */
const REGION = {
  H: [0, 0, 512, 128, 4, 0], V: [0, 1024, 128, 384, 16, 0], W: [0, 1408, 512, 256, 4, 0], K: [0, 1664, 128, 128, 1, 0], A: [128, 1664, 64, 128, 8, 0], E: [640, 1664, 96, 256, 14, 0], T: [1984, 1664, 64, 128, 1, 0], R: [0, 1920, 128, 128, 16, 0],
  N: [0, 0, 176, 88, 11, SECOND], D: [0, 1056, 384, 96, 5, SECOND], F: [0, 0, 512, 128, 4, FOURTH], U: [0, 1280, 128, 384, 16, FOURTH],
  // (what is stuck and hung on a front: posters, a door's cloths, broad menus and sample cases, stickers and notices, bands of film; the plates on the poles)
  Q: [0, 0, 256, 362, 8, FIFTH], C: [0, 1086, 512, 136, 4, FIFTH], J: [0, 1222, 384, 256, 5, FIFTH], Y: [0, 1478, 128, 128, 16, FIFTH], X: [0, 1734, 1024, 64, 2, FIFTH], Z: [0, 1990, 128, 56, 16, FIFTH],
  // (the face of the box one asks for green with, below it four strips of tape: `bills.ts`)
  I: [1920, 1222, 128, 256, 1, FIFTH],
  // (the square signs that stand out from a front, panels that cover a storey, lanterns and the cloths on lamp posts)
  S: [0, 0, 256, 256, 8, SIXTH], P: [0, 1024, 512, 512, 4, SIXTH], B: [0, 1536, 128, 256, 16, SIXTH],
  // (the avenues' big boards, `bigBoards.ts`: on roofs, as tall as two storeys, along a front, square)
  L: [0, 0, 512, 256, 4, EIGHTH], G: [0, 1024, 256, 512, 8, EIGHTH], M: [0, 1536, 1024, 256, 2, EIGHTH], O: [0, 1792, 256, 256, 8, EIGHTH],
} as const;
export type Region = keyof typeof REGION;
/**
 * How a sign is built (`boardLook.ts` draws it so): a box of acrylic with tubes in it; a painted or printed panel, with lamps on arms before
 * it if it is lit; letters that shine by themselves on a dark ground; tubes of neon; a field of light diodes; vinyl; a plate of
 * enamelled metal; the sheeting of a traffic sign.
 */
export const MAKE = { box: 0, panel: 1, letters: 2, neon: 3, led: 4, vinyl: 5, plate: 6, sheet: 7 } as const;
/** what a sign's case and frame are made of; round vinyl: flat on something (white), a paper lantern (bronze), behind a pane (glass) */
export const CASE = { alu: 0, white: 1, dark: 2, bronze: 3, glass: 4 } as const;
export interface SignCell {
  r: Region;
  i: number;
  name: string;
  /** mean colour (linear), and how brightly it is lit from within (0: a painted plate) */
  mean: [number, number, number];
  lit: number;
  make: number;
  /** N: the floor on it (−1: the first below the ground), and the colour of its ground: what one sees from afar, whatever the lettering makes of the mean */
  floor?: number;
  ground?: string;
}
const byRegion: Record<Region, SignCell[]> = { H: [], V: [], W: [], K: [], A: [], E: [], T: [], R: [], N: [], D: [], F: [], U: [], Q: [], C: [], J: [], Y: [], X: [], Z: [], I: [], S: [], P: [], B: [], L: [], G: [], M: [], O: [] };
/** a white board is lit little brighter than a coloured one is: at one strength for all, the white ones burn out */
const evenly = (mean: readonly number[]) => Math.min(1, 0.4 / Math.max(0.01, 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2])) ** 0.8;
for (const c of [...cells, ...big] as (Omit<SignCell, 'make'> & { make?: keyof typeof MAKE })[])
  byRegion[c.r][c.i] = { ...c, make: MAKE[c.make ?? (c.lit > 0 ? 'box' : 'plate')], lit: c.lit * evenly(c.mean) };
export const cellsOf = (r: Region) => byRegion[r].length;

/**
 * The town has twenty times as many fronts as there are names on the sheets. So a name comes in other colours too: a sign's number has
 * `TINT` × its colouring added to it, and `boardLook.ts` paints the picture so. 0 … 5: the three primaries change places (a red board is
 * a blue one, white and black stay); 6 … 11: light and dark change places as well (red on white: red on black).
 */
export const TINT = 1024;
export const tintIn = (i: number) => Math.floor(i / TINT);
type Rgb = [number, number, number];
const turned = ([r, g, b]: Rgb, t: number): Rgb => {
  const k = t % 6, [x, y, z] = k > 2 ? [g, r, b] : [r, g, b], c: Rgb = k % 3 === 1 ? [z, x, y] : k % 3 === 2 ? [y, z, x] : [x, y, z];
  // (a red that burns is a sign's red; no maker's green or blue is that bright, and his blue has some green in it)
  if (k) { const green = Math.max(0, c[1] - Math.max(c[0], c[2])), blue = Math.max(0, c[2] - Math.max(c[0], c[1])); (c[1] += 0.09 * blue - 0.5 * green), (c[2] += 0.09 * green - 0.4 * blue); }
  const up = t > 5 ? 1 - Math.max(...c) - Math.min(...c) : 0;
  return [c[0] + up, c[1] + up, c[2] + up];
};
/** the colourings a sign may have, its own first: none that nobody would order (violet and turquoise boards, glaring green ones), light for dark only where its ground is nearly white or black and it does not shine by itself */
const colourings = new Map<string, readonly number[]>();
export function tintsOf(r: Region, i: number): readonly number[] {
  const key = r + i, there = colourings.get(key);
  if (there) return there;
  const { mean, make, ground } = byRegion[r][i], own = ground ? inLight(ground) : null, list = [0], seen = [mean], solid = make === MAKE.box || make === MAKE.panel || make === MAKE.plate;
  const wrong = (c: Rgb) => {
    const [x, y, z] = c.map(Math.sqrt), most = Math.max(x, y, z), least = Math.min(x, y, z), s = (most - least) / most, d = most - least || 1;
    const hue = most === x ? ((y - z) / d + 6) % 6 : most === y ? (z - x) / d + 2 : (x - y) / d + 4;
    // (a sign's mean has much lettering in it: what looks violet hardly is one by the numbers; and a pale ground in lilac burns brightest of all)
    return (s > 0.12 && hue > 4.08 && hue < 5.6) || (s > 0.24 && ((hue > 2.5 && hue < 3.35) || (hue > 0.95 && hue < 2.6 && c[1] > 0.24)));
  };
  const grey = Math.max(...mean) - Math.min(...mean) < 0.06, light = 0.3 * mean[0] + 0.59 * mean[1] + 0.11 * mean[2];
  for (const t of grey ? [5, 6, 11] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
    if (t > 5 && !(solid && (light > 0.5 || light < 0.12))) continue;
    const c = turned(mean, t);
    if ((!grey && wrong(c)) || (own && wrong(turned(own, t)))) continue;
    if (!grey && seen.some((o) => Math.hypot(Math.sqrt(c[0]) - Math.sqrt(o[0]), Math.sqrt(c[1]) - Math.sqrt(o[1]), Math.sqrt(c[2]) - Math.sqrt(o[2])) < 0.16)) continue;
    list.push(t), seen.push(c);
  }
  return colourings.set(key, list), list;
}
const coloured = new Map<string, SignCell>();
export function signCell(r: Region, i: number): SignCell {
  if (i < TINT) return byRegion[r][i];
  let c = coloured.get(r + i);
  if (!c) { const own = byRegion[r][i % TINT], mean = turned(own.mean, tintIn(i)); coloured.set(r + i, (c = { ...own, i, mean, lit: (own.lit / evenly(own.mean)) * evenly(mean) })); }
  return c;
}
/** a colour of the drawings (#rrggbb) as the light's three shares */
const inLight = (hex: string) => [1, 3, 5].map((k) => { const v = parseInt(hex.slice(k, k + 2), 16) / 255; return v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as Rgb;
const families = new Map<string, number>();
/** which of six colours a sign has from afar (0 red, 2 green, 4 blue, between them yellow, turquoise and violet), −1: none, it is white, black or grey */
export function familyOf(r: Region, i: number): number {
  const key = r + i, there = families.get(key);
  if (there !== undefined) return there;
  const { ground } = byRegion[r][i % TINT], [x, y, z] = (ground ? turned(inLight(ground), tintIn(i)) : signCell(r, i).mean).map((v) => Math.sqrt(Math.max(0, v))), most = Math.max(x, y, z), d = most - Math.min(x, y, z);
  // (a ground that is nearly black is black)
  const k = d < 0.2 * most || (ground && most < 0.24) ? -1 : Math.round(most === x ? ((y - z) / d + 6) % 6 : most === y ? (z - x) / d + 2 : (x - y) / d + 4) % 6;
  return families.set(key, k), k;
}

/** a cell's corners in the picture: u0, v0 (its foot), u1, v1 (its head); v from the bottom, as textures count */
export function signUv(r: Region, i: number): [number, number, number, number] {
  i %= TINT;
  const [x, y, w, h, n, s] = REGION[r], px = x + (i % n) * w, py = y + Math.floor(i / n) * h;
  return [s + px / 2048, 1 - (py + h) / 2048, s + (px + w) / 2048, 1 - py / 2048];
}

/**
 * How strongly this one of the town's signs burns tonight, from two draws: one in seven is off, one in five has seen better tubes, the
 * others lie between 0.65 and 2.5: a few are so bright that their tubes burn out in the picture, as in any photograph of such a street.
 */
export const burns = (a: number, b: number) => (a < 0.14 ? 0 : a < 0.32 ? 0.22 + 0.3 * b : 0.65 + 1.85 * b * b * b);

type Uv = [number, number, number, number];
const third = (x: number, y: number, w: number, h: number): Uv => [THIRD + x / 2048, 1 - (y + h) / 2048, THIRD + (x + w) / 2048, 1 - y / 2048];
/** a guide sign over the road (`half` 1, 2: the upper or the lower of two boards in one cell), the plate with a junction's name: by their place in the third picture */
export const guideUv = (k: number, half = 0) => third((k % 9) * 227, Math.floor(k / 9) * 148 + (half === 2 ? 74 : 0), 227, half ? 74 : 148);
/** what is on the squares before the stations (`squares.ts`, drawn by `tools/city/signs/station.js`), in the gaps of the second sheet: px */
const SQUARES = {
  baba: [1232, 968, 352, 88], east: [1584, 968, 352, 88], west: [1536, 1920, 384, 96], tickets: [1936, 0, 112, 168], taxi: [1936, 168, 112, 168], stop1: [1936, 336, 112, 48], stop2: [1936, 384, 112, 48], stop3: [1936, 432, 112, 48],
  stop4: [1936, 480, 112, 48], stop5: [1936, 528, 112, 48], gate: [1936, 576, 112, 64], works: [1936, 640, 112, 160], fares: [1936, 800, 112, 100], map: [1936, 900, 112, 112],
  // (what hangs where people live: `notices.ts`)
  head: [1936, 1012, 112, 20], drill: [1936, 1032, 112, 158], feast: [1936, 1190, 112, 158], child: [1936, 1348, 56, 168], nopark: [1992, 1348, 56, 168], own: [1936, 1516, 112, 80], camera: [1936, 1596, 112, 80], dog: [1936, 1676, 112, 80],
  // (a car park's mast: `carParks.ts`)
  mast: [1936, 1756, 112, 160], price: [1936, 1916, 112, 64], room: [1936, 1980, 56, 20], full: [1992, 1980, 56, 20], let: [1936, 2000, 112, 48],
} as const;
export const squareUv = (k: keyof typeof SQUARES): Uv => { const [x, y, w, h] = SQUARES[k], e = 1.5; return [SECOND + (x + e) / 2048, 1 - (y + h - e) / 2048, SECOND + (x + w - e) / 2048, 1 - (y + e) / 2048]; };
export const plateUv = (k: number) => third((k % 12) * 170, 1332 + Math.floor(k / 12) * 42, 170, 42);
/** On 青梅街道ガード. The name and the arrow take 108 × 36 px each in the last row. */
export type OmePlate = keyof typeof drawn.lanes;
export const omePlateUv = (name: OmePlate, lower: boolean) => {
  const k = drawn.lanes[name] + Number(lower);
  return third((k % 12) * 170 + 31, 1332 + Math.floor(k / 12) * 42 + 3, 108, 36);
};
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
/** the halls of houses, further rooms behind a front of glass (they come after the shops' sixteen; `rooms_lobbies.py`) */
export const HALL = { entry: 16, flats: 17, late: 18, clinic: 19, inn: 20, stone: 21, stair: 22, garden: 23 } as const;
/** fascias of a kind of shop: two on the first sheet (H), two on the fourth (F) */
export const fascia = (kind: number, k: number): [Region, number] => (k < 2 ? ['H', 2 * kind + k] : ['F', 2 * kind + k - 2]);
/** D: whose each is, in the order of `tools/city/signs/again.js`, and the square sign (S) that goes with it (−1: none says what they sell) */
const GOES: readonly (readonly [number, readonly number[]])[] = [
  [SHOP.store, [0, -1, -1, 1]], [SHOP.drugs, [3, 2, -1]], [SHOP.ramen, [4, -1, -1, 4, -1]], [SHOP.izakaya, [6, 7, -1, -1, 7, 6]], [SHOP.cafe, [9, 8, 9]], [SHOP.clothes, [-1, -1, -1, 11]], [SHOP.books, [13, -1, 12]],
  [SHOP.salon, [14, 14, -1]], [SHOP.bank, [-1, 17, -1]], [SHOP.flowers, [18, 19, 18]], [SHOP.bakery, [20, 21, -1]], [SHOP.electronics, [-1, -1, 23]], [SHOP.arcade, [24, -1]], [SHOP.parlour, [26, 27]], [SHOP.izakaya, [7, 6]],
];
/** the square sign (S) that goes with each of a kind's first four fascias */
export const SQUARE: readonly (readonly number[])[] = [
  [1, 0, 0, 1], [2, 3, 3, 2], [5, 4, 5, -1], [7, 6, 7, 6], [9, 9, 8, 8], [11, 10, -1, -1], [12, 12, 13, 12], [14, 14, 14, 15],
  [16, 16, 16, 17], [19, 18, 18, -1], [20, -1, 20, 21], [22, -1, -1, 23], [24, 24, 24, 25], [26, 26, 27, 26], [30, 28, 30, -1],
];
/** all fascias of a kind of shop: its cell, its square sign. Neighbours in this list look as different as they can (whoever takes every other one gets no two alike) */
export const FASCIAS: readonly (readonly [Region, number, number])[][] = Object.values(SHOP).map((kind) => {
  const list: [Region, number, number][] = [0, 1, 2, 3].map((k) => [...fascia(kind, k), SQUARE[kind]?.[k] ?? -1]);
  let g = 0;
  for (const [of, squares] of GOES) for (const s of squares) { if (of === kind) list.push(['D', g, s]); g++; }
  return list;
});
/** the fascias of nobody with a front in the street: letting agents, a clinic upstairs, blank ones */
export const UPSTAIRS = Array.from({ length: 8 }, (_, k) => 32 + k);
const blades = (r: Region, ...l: number[]): [Region, number][] => l.map((i) => [r, i]);
/** projecting signs by sheet and index: the evening's, the day's */
export const BLADES = {
  night: [...blades('V', 0, 1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14), ...blades('U', 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 20, 28, 30)],
  day: [...blades('V', 6, 7, 8, 9, 11, 12, 13, 15), ...blades('U', 7, 14, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31)],
};
/** the tenants' plates (N) of the evening and of the day, up to each floor */
const upTo = (from: number) => Array.from({ length: 10 }, (_, top) => byRegion.N.slice(from, from + 64).filter((c) => c.floor! <= top).map((c) => c.i));
export const TENANTS = { night: upTo(0), day: upTo(64) } as const;
