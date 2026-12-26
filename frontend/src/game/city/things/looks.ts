// What each look of a thing is made of: the parts of the model file it is put together from (`tools/blender/things/`),
// the colour that is its own, and the cells of the shared picture its own pictures come from. `strew.ts` picks a look by
// its number, `ThingsView.ts` draws it. DOM-free: a test holds this list against the model file and the picture.
import atlas from './atlas.json';
import { THING, type ThingName } from './kinds';
import stands from './stands.json';

/** a cell of the shared picture: x, y (from the top), width, height in px of 2048 */
export type Cell = keyof typeof atlas;
export const CELL = atlas as unknown as Record<Cell, readonly [number, number, number, number]>;

export interface Look {
  parts: readonly string[];
  /** its own colour (sRGB): of a frame, a crate, a pot's glaze; what the picture gives a weight to takes it on */
  colour: string;
  /** what shows cell `from` in the model shows `to` */
  swap?: readonly [from: Cell, to: Cell];
}

const PLAIN = '#ffffff';
/** a city bicycle: silver metalwork and a basket of wire, or black and one of plastic */
const cycle = (colour: string, dark: boolean, front: 'basket' | 'hamper' | null): Look => ({ parts: front ? ['bicycle', front] : ['bicycle'], colour, swap: dark ? ['steel', 'black'] : undefined });
const mama = (colour: string, dark = true): Look => ({ parts: ['bicycle', 'hamper', 'child', 'guard'], colour, swap: dark ? ['steel', 'black'] : undefined });
const pot = (pot_: string, plant: string, leaf: Cell, colour = PLAIN): Look => ({ parts: [pot_, plant], colour, swap: ['leaf0', leaf] });
const board = (part: string, n: number) => Array.from({ length: n }, (_, i): Look => ({ parts: [part], colour: PLAIN, swap: ['board0', `board${i}` as Cell] }));

/** by kind, then by look */
const LOOKS: Record<ThingName, readonly Look[]> = {
  // (silver, black and wine red are what stands about most)
  bicycle: [cycle('#b4b8bc', false, 'basket'), cycle('#1b1c1f', true, 'hamper'), cycle('#5c1620', false, 'basket'), cycle('#1f3052', false, 'basket'), cycle('#cfc5a8', false, 'hamper'), cycle('#27402f', false, 'basket'), cycle('#d8dad8', true, 'basket'), cycle('#56636f', true, null)],
  mama: [mama('#1c1d20'), mama('#c9cbc8'), mama('#571a20'), mama('#24334d'), mama('#4b3a2a'), mama('#5b5f45'), mama('#a9adb0', false), mama('#3c4147')],
  // (two for each kind of shop, and two more for bars)
  board: board('board', 18),
  poster: board('poster', 16),
  lit: stands.map((_, i) => ({ parts: ['lit'], colour: PLAIN, swap: ['lit0', `lit${i}` as Cell] })),
  flag: Array.from({ length: 11 }, (_, i) => ({ parts: ['flag', 'cloth'], colour: PLAIN, swap: ['flag0', `flag${i}` as Cell] })),
  pot: [pot('clay', 'low', 'leaf0'), pot('clay', 'low', 'leaf1'), pot('glazed', 'low', 'leaf2', '#23395c'), pot('square', 'low', 'leaf0', '#cfcdc4'), pot('glazed', 'low', 'leaf5', '#31463a'), pot('square', 'low', 'leaf6', '#5a3a28'), pot('clay', 'ivy', 'leaf7'), pot('glazed', 'low', 'leaf4', '#b9b4a4')],
  tall: [pot('tub', 'shrub', 'leaf4', '#8e8b84'), pot('tub', 'shrub', 'leaf3', '#4a3426'), pot('tub', 'shrub', 'leaf5', '#2b2c2d')],
  planter: [pot('trough', 'row', 'leaf6', '#8a4a30'), pot('trough', 'row', 'leaf1', '#c8c6bc'), pot('trough', 'row', 'leaf0', '#4d3626'), pot('trough', 'row', 'leaf6', '#5d6b5a')],
  // (yellow with red letters, cream with a red plate, red with white ones: what stands before Tokyo's bars; two are empty)
  crate: [['#e0a80c', 'crate0', true], ['#d8caa4', 'crate2', true], ['#b0241a', 'crate1', true], ['#e0a80c', 'crate0', false], ['#d8caa4', 'crate2', false]].map(([colour, to, full]) => ({ parts: full ? ['crate', 'bottles'] : ['crate'], colour: colour as string, swap: ['crate0', to as Cell] })),
  keg: [{ parts: ['keg'], colour: PLAIN }],
  bucket: ['#2a5fa6', '#8d959b', '#4c7f6c'].map((colour) => ({ parts: ['bucket'], colour })),
  sack: [['sack0', 'bag0'], ['sack1', 'bag0'], ['sack0', 'bag1'], ['sack1', 'bag1']].map(([part, to]) => ({ parts: [part], colour: PLAIN, swap: ['bag0', to as Cell] })),
  // (the last two: the same as they lie once a vehicle has been through them, `Shoves.ts`)
  net: ['net', 'fallen'].flatMap((part) => ['#2c62b0', '#3c8f5c'].map((colour) => ({ parts: [part], colour }))),
  box: [{ parts: ['foam'], colour: PLAIN }],
  // (with the white bands at every site; before a private gate also the plain ones)
  cone: [{ parts: ['cone'], colour: PLAIN }, ...['#c2200c', '#e2a80e'].map((colour): Look => ({ parts: ['cone'], colour, swap: ['cone', 'cone1'] }))],
  bar: [{ parts: ['bar'], colour: PLAIN }],
  post: [{ parts: ['post'], colour: PLAIN }],
  umbrellas: ['#26304a', '#5a2328', '#4a4d50'].map((colour) => ({ parts: ['rack', 'umbrellas'], colour })),
  // (two makers' of one kind: for glass, tins and plastic bottles both)
  bin: [undefined, ['bin', 'bin1'] as const].map((swap) => ({ parts: ['bin'], colour: '#bccbd8', swap })),
  carton: [{ parts: ['carton'], colour: PLAIN }],
  // (six as one buys them, then two firms' with their boxes: one in its own red, one white)
  scooter: [...['#c9ccce', '#1d1e21', '#7a1d1e', '#26354f', '#d9d2bf', '#5d6a5a'].map((colour) => ({ parts: ['scooter'], colour })), { parts: ['scooter', 'chest'], colour: '#b81c14' }, { parts: ['scooter', 'chest'], colour: '#dcdcd6', swap: ['box0', 'box1'] }],
  case: Array.from({ length: 4 }, (_, i): Look => ({ parts: ['case'], colour: PLAIN, swap: ['case0', `case${i}` as Cell] })),
  // (empty; the last three with greens in them)
  tray: [...['#1f5f9c', '#c9851a', '#8d9296', '#2f7a4d'].map((colour) => ({ parts: ['tray'], colour })), ...['#1f5f9c', '#c9851a', '#a63a26'].map((colour) => ({ parts: ['tray', 'greens'], colour }))],
  dolly: ['#234a86', '#3a3d41', '#2f6b4a'].map((colour) => ({ parts: ['dolly'], colour })),
  cage: [{ parts: ['cage', 'load'], colour: PLAIN }, { parts: ['cage'], colour: PLAIN }],
  mop: ['#2f7a55', '#b53a2a', '#2a5fa6'].map((colour) => ({ parts: ['mop'], colour })),
  pail: ['#2a5fa6', '#b8bdc0', '#c2402f', '#e2c23a'].map((colour) => ({ parts: ['pail'], colour })),
  hose: ['#2f8a4a', '#2a5fa6'].map((colour) => ({ parts: ['hose'], colour })),
  stool: ['#a5261c', '#1c1d1f', '#5a3a26', '#d2cdbf'].map((colour) => ({ parts: ['stool'], colour })),
  table: ['#8a6a48', '#d6d2c6', '#3a2c24'].map((colour) => ({ parts: ['table'], colour })),
  gas: [{ parts: ['gas'], colour: '#a9aca8' }],
  gacha: Array.from({ length: 3 }, (_, i): Look => ({ parts: ['gacha'], colour: PLAIN, swap: ['gacha0', `gacha${i}` as Cell] })),
  // (packets, loaves, greens, books: each with a skirt of the colour such a shop has)
  wagon: [['#b3241c', 'goods0'], ['#8a5a34', 'goods1'], ['#2c6a42', 'goods2'], ['#26334d', 'goods3'], ['#d8b41c', 'goods0']].map(([colour, to]): Look => ({ parts: ['wagon'], colour, swap: ['goods0', to as Cell] })),
  rail: [{ parts: ['rail'], colour: PLAIN }],
  menu: [0, 1].map((i): Look => ({ parts: ['menu'], colour: PLAIN, swap: ['menu0', `menu${i}` as Cell] })),
  ash: [{ parts: ['ash'], colour: PLAIN }],
  horse: [{ parts: ['horse'], colour: PLAIN }],
  litter: ['litter0', 'litter1'].map((part) => ({ parts: [part], colour: PLAIN })),
};

/** by a kind's number */
export const LOOKS_OF: readonly (readonly Look[])[] = (Object.keys(THING) as ThingName[]).map((k) => LOOKS[k]);
export const lookOf = (kind: number, look: number): Look => LOOKS_OF[kind][look % LOOKS_OF[kind].length];
/** every part some look is made of */
export const PARTS: readonly string[] = [...new Set(LOOKS_OF.flatMap((l) => l.flatMap((q) => q.parts)))];
