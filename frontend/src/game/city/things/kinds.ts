// The kinds of small loose things that stand in Shinjuku's streets (`strew.ts` sets them down, `ThingsView.ts` draws
// them, `Shoves.ts` lets vehicles knock them over): how big each really is, what it weighs, what it is made of and how
// many looks it has. DOM-free: the tiles' workers, the page and the tests read the same list.
//
// Where the figures come from (what is only estimated says so):
//   bicycle   a 普通自転車 is at most 190 × 60 cm (道路交通法施行規則 9条の2の2); a 26-inch city bicycle as sold: 1870 mm long,
//             saddle from 765 mm, 16.0 kg with its basket; with a battery and a child's seat 34.3 kg (makers' and shops' sheets)
//   board     folding blackboards for restaurants come as 450 × 600, 450 × 900 and 600 × 900 mm; poster stands for an A1
//             sheet (594 × 841 mm) stand 1.1–1.2 m high; weights estimated from the wood and the aluminium in them
//   lit       a lit stand for a pavement: 610 × 1400 mm is a usual shop size, narrower ones 420 mm; weight estimated
//   flag      のぼり: cloth 600 × 1800 mm on a telescopic pole of up to 3 m, ⌀ 22 mm, 0.65 kg; its foot 390 × 390 × 300 mm,
//             filled with 16 l of water
//   pot       clay and plastic pots of 8 and 10 go (⌀ 24 and 30 cm), a planter of 65 cm; weights with wet soil, estimated
//   crate     the crate for 20 large bottles of beer, 448 × 365 × 314 mm, 2 kg, with 20 empties (0.6 kg each) 14 kg: from
//             memory, no maker's sheet found
//   keg       a steel keg ⌀ 22.5 × 47 cm, 18.5 kg full (a brewery's sheet); the empties that wait outside weigh 4–5 kg
//   bucket    the ward lends eateries lidded tubs of 90, 75 and 45 l; the 75 l one is about ⌀ 0.5 × 0.6 m (estimated)
//   sack      bags of up to 45 l, clear or half clear, out by 8 in the morning of the day they are fetched, under a net
//             against the crows which the ward lends (新宿区 資源・ごみの分け方・出し方; 防鳥ネット); a full one 4–6 kg
//   box       boxes for fish of foamed polystyrene, 560 × 360 × 200 mm, 0.3 kg
//   cone      700 mm high on a foot of 380 mm, 0.7 kg, with a ring of 2 kg over it; the bar between two: ⌀ 34 mm, 2 m
//   post      車線分離標: ⌀ 80 mm, 650 or 800 mm high on a foot of ⌀ 200 mm, bolted to the road, 3.8–4.1 kg; it bends and
//             comes up again by itself
//   umbrellas a stand for 24 umbrellas: 523 × 366 × 500 mm, 7.6 kg (two makers' sheets)
//   bin       the box for empty bottles beside a drinks machine: about 0.38 × 0.38 × 1.05 m (estimated)
//   scooter   原付: 1.65–1.70 m long, 0.67 m wide, 1.03 m high at the bars, 75–85 kg (makers' sheets); mirrors come over that; the
//             box of a delivery firm behind its seat reaches 0.1 m over its tail
//   case      a box of cardboard, 0.40 × 0.32 × 0.30 m (a common size, 100 of girth and length), 6 kg with what is in it (estimated)
//   tray      a folding crate of 50 l: 530 × 366 × 325 mm, 2.4 kg empty (makers' sheets)
//   dolly     a hand trolley with a folding handle: a plate of 740 × 480 mm, its handle 870 mm high, 9–11 kg
//   cage      カゴ台車: 800 × 1100 × 1700 mm, 50 kg, here with some 80 kg on it (estimated)
//   stool     ⌀ 300 × 460 mm, 1.7 kg; table: ⌀ 550 × 700 mm, 6 kg
//   gas       a bottle of 50 kg of gas: ⌀ 366 × 1270 mm, 40 kg empty
//   gacha     two capsule machines on each other: 300 × 380 × 1150 mm, 30 kg
//   wagon     a table of goods on castors, 900 × 600 mm; rail: clothes on 1.2 m; menu: a menu in a lit frame on a foot; ash: a
//             standing ashtray; mop, pail, hose: what one cleans with (all by eye)
//   horse     a barricade of 1200 × 800 mm, 4 kg
//   litter    what lies at a kerb in the morning: nobody goes round it, and no vehicle feels it

/** what a thing is made of, for its sound and its friction */
export const MADE = { plastic: 0, steel: 1, wood: 2, sack: 3, cycle: 4, clay: 5, foam: 6, rubber: 7, sheet: 8 } as const;

export interface Kind {
  id: string;
  /** m: its width (across), height and length (ahead) as it stands, at size 1 */
  size: readonly [number, number, number];
  /** how high over its foot its weight lies (a share of its height) */
  heart: number;
  kg: number;
  made: number;
  /** m: drawn up to here (what is small goes first), at quality ultra */
  far: number;
  /** its wheels carry it: along its length the ground may slope, across it stands upright */
  rolls?: boolean;
  /** bolted down: nothing carries it off */
  fixed?: boolean;
  /** it lies flat on the ground: walked and driven over, in nobody's way */
  flat?: boolean;
}

/** the kinds, in the order of their numbers */
export const THING = {
  bicycle: 0, mama: 1, board: 2, poster: 3, lit: 4, flag: 5, pot: 6, tall: 7, planter: 8, crate: 9, keg: 10, bucket: 11, sack: 12, net: 13, box: 14, cone: 15, bar: 16, post: 17, umbrellas: 18, bin: 19, carton: 20,
  scooter: 21, case: 22, tray: 23, dolly: 24, cage: 25, mop: 26, pail: 27, hose: 28, stool: 29, table: 30, gas: 31, gacha: 32, wagon: 33, rail: 34, menu: 35, ash: 36, horse: 37, litter: 38,
} as const;
export type ThingName = keyof typeof THING;

export const KINDS: readonly Kind[] = [
  { id: 'bicycle', size: [0.56, 1.06, 1.8], heart: 0.5, kg: 18, made: MADE.cycle, far: 95, rolls: true },
  // with a child's seat over its rear wheel
  { id: 'mama', size: [0.56, 1.12, 1.82], heart: 0.52, kg: 27, made: MADE.cycle, far: 95, rolls: true },
  { id: 'board', size: [0.45, 0.9, 0.5], heart: 0.45, kg: 5.5, made: MADE.wood, far: 75 },
  { id: 'poster', size: [0.64, 1.16, 0.56], heart: 0.45, kg: 8, made: MADE.sheet, far: 85 },
  { id: 'lit', size: [0.44, 1.38, 0.3], heart: 0.4, kg: 16, made: MADE.sheet, far: 110 },
  { id: 'flag', size: [0.39, 2.4, 0.39], heart: 0.09, kg: 18, made: MADE.plastic, far: 110 },
  { id: 'pot', size: [0.36, 0.62, 0.36], heart: 0.28, kg: 8, made: MADE.clay, far: 60 },
  { id: 'tall', size: [0.42, 1.45, 0.42], heart: 0.2, kg: 19, made: MADE.clay, far: 85 },
  { id: 'planter', size: [0.65, 0.42, 0.24], heart: 0.3, kg: 14, made: MADE.plastic, far: 60 },
  { id: 'crate', size: [0.448, 0.314, 0.365], heart: 0.4, kg: 14, made: MADE.plastic, far: 60 },
  { id: 'keg', size: [0.24, 0.47, 0.24], heart: 0.48, kg: 5, made: MADE.steel, far: 60 },
  { id: 'bucket', size: [0.52, 0.64, 0.52], heart: 0.42, kg: 12, made: MADE.plastic, far: 70 },
  { id: 'sack', size: [0.5, 0.42, 0.44], heart: 0.38, kg: 5, made: MADE.sack, far: 70 },
  { id: 'net', size: [2.1, 0.62, 1.05], heart: 0.4, kg: 2, made: MADE.sack, far: 70 },
  { id: 'box', size: [0.56, 0.2, 0.36], heart: 0.45, kg: 0.6, made: MADE.foam, far: 50 },
  { id: 'cone', size: [0.38, 0.7, 0.38], heart: 0.16, kg: 2.7, made: MADE.plastic, far: 80 },
  { id: 'bar', size: [1.98, 0.075, 0.075], heart: 0.5, kg: 0.6, made: MADE.plastic, far: 60 },
  { id: 'post', size: [0.2, 0.8, 0.2], heart: 0.3, kg: 4, made: MADE.rubber, far: 110, fixed: true },
  { id: 'umbrellas', size: [0.52, 0.86, 0.37], heart: 0.4, kg: 9, made: MADE.steel, far: 45 },
  { id: 'bin', size: [0.38, 1.05, 0.38], heart: 0.45, kg: 9, made: MADE.plastic, far: 70 },
  { id: 'carton', size: [0.62, 0.2, 0.46], heart: 0.5, kg: 5, made: MADE.foam, far: 55 },
  { id: 'scooter', size: [0.67, 1.16, 1.8], heart: 0.36, kg: 82, made: MADE.steel, far: 95, rolls: true },
  { id: 'case', size: [0.4, 0.3, 0.32], heart: 0.45, kg: 6, made: MADE.foam, far: 60 },
  { id: 'tray', size: [0.54, 0.32, 0.38], heart: 0.4, kg: 4, made: MADE.plastic, far: 60 },
  { id: 'dolly', size: [0.48, 0.87, 0.78], heart: 0.2, kg: 11, made: MADE.steel, far: 60 },
  { id: 'cage', size: [0.8, 1.7, 1.1], heart: 0.42, kg: 130, made: MADE.steel, far: 90 },
  { id: 'mop', size: [0.66, 1.24, 0.42], heart: 0.3, kg: 2, made: MADE.wood, far: 45 },
  { id: 'pail', size: [0.29, 0.26, 0.29], heart: 0.4, kg: 1, made: MADE.plastic, far: 40 },
  { id: 'hose', size: [0.72, 0.09, 0.5], heart: 0.4, kg: 2, made: MADE.rubber, far: 32 },
  { id: 'stool', size: [0.32, 0.464, 0.32], heart: 0.6, kg: 1.7, made: MADE.steel, far: 50 },
  { id: 'table', size: [0.554, 0.985, 0.554], heart: 0.4, kg: 6, made: MADE.wood, far: 60 },
  { id: 'gas', size: [0.37, 1.265, 0.37], heart: 0.42, kg: 60, made: MADE.steel, far: 70 },
  { id: 'gacha', size: [0.3, 1.15, 0.39], heart: 0.45, kg: 30, made: MADE.plastic, far: 65 },
  { id: 'wagon', size: [0.92, 0.95, 0.62], heart: 0.7, kg: 28, made: MADE.steel, far: 75 },
  { id: 'rail', size: [1.22, 1.6, 0.48], heart: 0.6, kg: 16, made: MADE.steel, far: 75 },
  { id: 'menu', size: [0.45, 1.35, 0.4], heart: 0.4, kg: 9, made: MADE.sheet, far: 75 },
  { id: 'ash', size: [0.24, 0.68, 0.24], heart: 0.35, kg: 6, made: MADE.steel, far: 45 },
  { id: 'horse', size: [1.2, 0.82, 0.5], heart: 0.5, kg: 4, made: MADE.steel, far: 75 },
  { id: 'litter', size: [0.72, 0.08, 0.5], heart: 0.5, kg: 0.2, made: MADE.foam, far: 26, flat: true },
];

/** how high the bar lies over the ground on its two cones: its rings hang over their tips */
export const BAR_UP = 0.555;

/** when a thing stands there: one bit per time of day the game has */
export const WHEN = { dawn: 1, night: 2, rain: 4, dry: 3, dark: 6, always: 7 } as const;
/** the bit of a `TimeOfDay` (any day of its own the game may get counts as morning) */
export const whenOf = (time: string): number => (time === 'night' ? WHEN.night : time === 'rain' ? WHEN.rain : WHEN.dawn);

/** numbers a thing in `NearTile.loose` */
export const PUT = 12;
export const AT = {
  kind: 0,
  /** which of its looks: the colour of a frame, the picture on a board */
  look: 1,
  /** m from the tile's corner; y: its foot, on the ground or on what it stands on */
  x: 2, y: 3, z: 4,
  /** the way it faces (rad, 0 = +z, a quarter turn = +x) */
  turn: 5,
  /** how the ground rises under it, ahead and to its left, +x (m a metre) */
  pitch: 6, roll: 7,
  /** `WHEN` bits */
  when: 8,
  /** 0 … 1: a quality that shows a share of the things shows those under it */
  share: 9,
  /** its size against `KINDS` */
  scale: 10,
  /** m over the ground: what stands on another */
  lift: 11,
} as const;
