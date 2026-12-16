import type { CarId, CarSpec } from './carSpecs';
import { traitsOf, type Finish } from './kinds';
import { liverySwatch, TRAIN_INFO, TRAIN_ORDER, type TrainId } from './trains';
import { ROACH_INFO } from './roach';
import { BIKE_ORDER, BIKE_SPECS, type BikeId } from './bikes';
import { TANK_ORDER, TANK_SPECS, type TankId } from './tanks';
import { JET_ORDER, JET_SPECS, type JetId } from './jets';

/**
 * Body colours offered for each vehicle (first = default): the car select's swatches. Here, not in the UI, because
 * an online room's paints come from other players' games and the engine draws only what its vehicle offers
 * (`offeredPaint`).
 */
export const COLORS: Record<CarId, string[]> = {
  // trains: one swatch per line it runs on (its paint and displays)
  ...(Object.fromEntries(TRAIN_ORDER.map((id) => [id, TRAIN_INFO[id].liveries.map(liverySwatch)])) as Record<TrainId, string[]>),
  hayate: ['#e8e6e1', '#b3121c', '#1b1d22', '#2f6db5', '#e0b400'],
  raijin: ['#d9dbde', '#1d4fa8', '#0c0c0e', '#8f1218', '#5e6b3a'],
  shiden: ['#f5c400', '#c8102e', '#f2f2f0', '#121214', '#3a7d44'],
  supra: ['#eeeeee', '#d8481c', '#c40d1e', '#121214', '#1f5fb5'],
  r34: ['#2f4fa6', '#e9e9ea', '#121214', '#8a8f96', '#4a2a63'],
  s15: ['#f5cf30', '#e9e9ea', '#121214', '#b3121c', '#2f6db5'],
  // bare stainless, then wraps
  cybertruck: ['#b9bdc0', '#232427', '#e6e6e4', '#4b5a3a', '#7d1d1d'],
  u9: ['#1b1d22', '#e8e9ea', '#1f5bd6', '#c9d400', '#8c1c22'],
  // the nine launch colours (2024): Aqua Blue, Mineral Gray, Verdant Green, Radiant Purple, Basalt Gray, Meteor Blue,
  // Lava Orange, Pearl White, Diamond Black (swatches judged from photos)
  su7: ['#35b6cf', '#c9cbc4', '#8a9072', '#8c7f93', '#4a4d52', '#8fa5c4', '#e8521c', '#eeeeea', '#101114'],
  // motorcycles: one swatch per factory colour
  ...(Object.fromEntries(BIKE_ORDER.map((id) => [id, BIKE_SPECS[id].bike!.liveries.map((l) => l.swatch)])) as Record<BikeId, string[]>),
  // tanks: their own camouflage
  ...(Object.fromEntries(TANK_ORDER.map((id) => [id, [TANK_SPECS[id].colors.body]])) as Record<TankId, string[]>),
  // fighters: one swatch per scheme / two-seat variant
  ...(Object.fromEntries(JET_ORDER.map((id) => [id, JET_SPECS[id].jet!.liveries.map((l) => l.swatch)])) as Record<JetId, string[]>),
  // the cockroach: one swatch per species colouring
  roach: ROACH_INFO.liveries.map((l) => l.swatch),
};

/**
 * A paint as the vehicle offers it (its swatch, as written in `COLORS`), or undefined for one it does not offer: a
 * colour that came from somewhere else (another player's game, an older or newer build, the server's pattern check)
 * is drawn only if it is one of the vehicle's own.
 */
export function offeredPaint(carId: CarId, color: string | null | undefined): string | undefined {
  if (!color) return undefined;
  const want = color.toLowerCase();
  return COLORS[carId]?.find((c) => c.toLowerCase() === want);
}

/** a paint's finish, and for a pearl the colour of its platelets' sheen */
export interface PaintFinish {
  finish: Finish;
  pearl?: string;
}

const pearl = (sheen: string): PaintFinish => ({ finish: 'pearl', pearl: sheen });

/**
 * How each swatch of a vehicle is made (as that vehicle really had it, 12-16), by the real colour it
 * stands for: what the maker calls the colour (メタリック, マイカ, パール; a name without one of them is a solid),
 * else what our own model's script gave its default paint (tools/blender/cars, bikes). Swatches of a colour the car
 * was never sold in, or whose maker's name we could not find, are marked (not confirmed): the plain solid for
 * whites, reds, yellows and blacks of the 80s and 90s, metallic for the rest (the owner's sheet decides).
 * A swatch not listed here (a train's line, a creature's colouring) and a procedural stand-in take the kind's
 * (`KindTraits.finish`); a `CarSpec.bareMetal` swatch is the metal itself.
 */
export const PAINT_FINISH: Partial<Record<CarId, Record<string, Finish | PaintFinish>>> = {
  // AE86 Trueno (late): white and the black of the high-tech two-tone are Toyota solids (the model's paint: no
  // metal); red solid; blue and yellow not confirmed
  hayate: { '#e8e6e1': 'solid', '#b3121c': 'solid', '#1b1d22': 'solid', '#2f6db5': 'metallic', '#e0b400': 'solid' },
  // GDB: Premium Silver Metallic, WR Blue Mica, Obsidian Black Pearl; the red and the olive not confirmed
  raijin: { '#d9dbde': 'metallic', '#1d4fa8': pearl('#6f8fe0'), '#0c0c0e': pearl('#3a4560'), '#8f1218': 'solid', '#5e6b3a': 'metallic' },
  // FD3S (late): Sunburst Yellow (HZ, the late FD's only factory yellow; no マイカ in its name: a solid), Vintage Red,
  // Pure White, Brilliant Black solids; Sparkle Green Metallic
  shiden: { '#f5c400': 'solid', '#c8102e': 'solid', '#f2f2f0': 'solid', '#121214': 'solid', '#3a7d44': 'metallic' },
  // JZA80: Super White II, Super Red, Black 202 solids; Royal Sapphire Pearl (8L5, also listed as Blue Pearl
  // Metallic): a pearl with a bluish sheen; the orange is no factory colour (not confirmed)
  supra: { '#eeeeee': 'solid', '#d8481c': 'solid', '#c40d1e': 'solid', '#121214': 'solid', '#1f5fb5': pearl('#6f8fe0') },
  // BNR34: Bayside Blue (TV2) metallic, White (QM1) solid, Black Pearl (GV1), Sonic / Athlete Silver metallic,
  // Midnight Purple II (LV4) pearl
  r34: { '#2f4fa6': 'metallic', '#e9e9ea': 'solid', '#121214': pearl('#3b4a78'), '#8a8f96': 'metallic', '#4a2a63': pearl('#5d5fb8') },
  // S15: Lightning Yellow (EV1), White, Super Black (KH3), Super Red / Active Red solids; Brilliant Blue (TV3) metallic
  s15: { '#f5cf30': 'solid', '#e9e9ea': 'solid', '#121214': 'solid', '#b3121c': 'solid', '#2f6db5': 'metallic' },
  // the stainless is bare metal (`bareMetal`); the rest are wraps: vinyl film, satin
  cybertruck: { '#232427': 'satin', '#e6e6e4': 'satin', '#4b5a3a': 'satin', '#7d1d1d': 'satin' },
  // U9: names not found (not confirmed): the model's paint is a metallic
  u9: { '#1b1d22': 'metallic', '#e8e9ea': 'metallic', '#1f5bd6': 'metallic', '#c9d400': 'metallic', '#8c1c22': 'metallic' },
  // SU7 launch colours: Basalt Gray metallic and Pearl White pearl (Xiaomi's own words); Mineral Gray and Verdant
  // Green are flat solids; the others metallic (not confirmed)
  su7: {
    '#35b6cf': 'metallic',
    '#c9cbc4': 'solid',
    '#8a9072': 'solid',
    '#8c7f93': 'metallic',
    '#4a4d52': 'metallic',
    '#8fa5c4': 'metallic',
    '#e8521c': 'metallic',
    '#eeeeea': pearl('#f6ecdc'),
    '#101114': 'metallic',
  },
  // NSR250R: the tricolour's white, Fighting Red, black solids (the model's paint: no metal); テラブルー (Terra Blue, on
  // Ross White from 1987: no メタリック in its name) a solid
  nsr250r: { '#e9eaec': 'solid', '#1c4fa0': 'solid', '#c8161d': 'solid', '#141518': 'solid' },
  // Ninja H2: the mirror coat is `bareMetal`; Metallic Spark Black; Lime Green solid
  ninjah2: { '#121316': 'metallic', '#5fb820': 'solid' },
  // Hayabusa: Candy Antares Gold (a tinted clear over metal), Pearl Suzuki Deep Blue, Glass Sparkle Black (glass
  // flake), Pearl Sonic Silver
  hayabusa: { '#b8873a': 'metallic', '#1e2f6b': pearl('#4a68c0'), '#141414': 'metallic', '#b9bcc0': pearl('#e8e4da') },
};

/** The finish a vehicle's paint has in this swatch (`PAINT_FINISH`, else its kind's). */
export function paintFinishOf(spec: CarSpec, color: string): PaintFinish {
  const f = PAINT_FINISH[spec.id]?.[color.toLowerCase()];
  if (!f) return { finish: traitsOf(spec).finish };
  return typeof f === 'string' ? { finish: f } : f;
}
