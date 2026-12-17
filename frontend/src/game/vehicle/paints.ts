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
  // Every car swatch is a colour its maker offered for that model and generation (owner 12-17: 実在の色のもののみで):
  // names, codes and sources in `PAINT_NAME` and `PAINT_FINISH` below; the first is the car's most typical colour and
  // equals its `CarSpec.colors.body`
  // AE86 Trueno GT-APEX (late): its three two-tones, by the upper colour (the model draws the lower body itself)
  hayate: ['#e8e6e1', '#b3121c', '#1b1d22'],
  // GDB-C (Subaru's catalogue of 2002-11 – 2003-09; the model is the tear-drop face): its four colours
  raijin: ['#1d4fa8', '#efefec', '#d9dbde', '#16130f'],
  // FD3S late (1999-01 – 2002-08; the list spans both late catalogues and the limited colours: `PAINT_FINISH`)
  shiden: ['#f5c400', '#c8102e', '#f2f2f0', '#121214', '#1c3f91', '#bcbfc2'],
  // JZA80 RZ late (Japan, 1997-08 – 2002-07)
  supra: ['#eeeeee', '#c40d1e', '#121214', '#9ea2a6', '#1f5fb5', '#f2c514'],
  // BNR34 (1999 – 2002)
  r34: ['#2f4fa6', '#e9e9ea', '#121214', '#8a8f96', '#4a2a63'],
  // S15 spec-R (1999 – 2002)
  s15: ['#f5cf30', '#efede6', '#121214', '#b3121c', '#2f6db5', '#b6babf'],
  // bare stainless, then Tesla's own colour wraps for it (paint protection film, Tesla Shop 2024)
  cybertruck: ['#b9bdc0', '#232427', '#e6e6e4', '#4b5a3a', '#7d1d1d'],
  // the U9's catalogue colours, on the model's U9 Xtreme body (the Xtreme's own paint was bespoke per car: below)
  u9: ['#9e1a2a', '#c6c8ca', '#8a8cad', '#0e5a3a'],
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

/** a part of a model that a paint scheme colours besides the body: its colour, and its finish if it is a paint */
export interface PartPaint {
  color: string;
  finish?: Finish;
}

/** a paint's finish, and for a pearl the colour of its platelets' sheen */
export interface PaintFinish {
  finish: Finish;
  pearl?: string;
  /**
   * the body's colour when the swatch only marks the scheme (a motorcycle's livery named after its stripes: the body
   * stays white): drawn instead of the swatch
   */
  base?: string;
  /**
   * the model's other parts in this scheme, by material name (`paintParts`, render/CarModel.ts): a two-tone's lower
   * body (`accent`), a livery's stripes, the wheels; a part not named keeps the model's own colour
   */
  parts?: Record<string, string | PartPaint>;
}

const pearl = (sheen: string, more: Omit<PaintFinish, 'finish' | 'pearl'> = {}): PaintFinish => ({ finish: 'pearl', pearl: sheen, ...more });

/**
 * How each swatch of a car or motorcycle is made, by the real colour it stands for (owner 12-17: only colours the
 * maker offered for that model and generation; 12-16: the finish as the car really had it): what the maker calls
 * the colour decides (メタリック / マイカ / パール, 金属漆 / 珠光; a name without one of them is a solid), or the maker's
 * own description of the paint where the name says nothing; marked (not confirmed) where neither could be found.
 * The real names, codes and sources: `PAINT_NAME` and the comments here. A swatch not listed (a train's line, a
 * creature's colouring, a tank's or fighter's scheme) and a procedural stand-in take the kind's (`KindTraits.finish`);
 * a `CarSpec.bareMetal` swatch is the metal itself.
 */
export const PAINT_FINISH: Partial<Record<CarId, Record<string, Finish | PaintFinish>>> = {
  // AE86 Sprinter Trueno GT-APEX (late, 1985-05 –): its catalogue's three two-tones (Toyota codes, aeu86.org's
  // tables): ハイテックツートン 2T7 = White 041 over Black 202, ハイフラッシュツートン 2T6 = Red 3E6 over Black 202,
  // ハイソニックトーニング 2X1 = Black Metallic 204 over Medium Grey Metallic (159: aeu86's reading, not confirmed by
  // Toyota); the model's lower body is `accent` (the spec's black)
  hayate: { '#e8e6e1': 'solid', '#b3121c': 'solid', '#1b1d22': { finish: 'metallic', parts: { accent: { color: '#6b6e72', finish: 'metallic' } } } },
  // GDB-C WRX STI (the 2002-11 – 2003-09 catalogue; the D's list was not found, the E's black is Obsidian Black
  // Pearl): WR Blue Mica 02C, Pure White 51E (solid), Premium Silver Metallic 01G, Black Topaz Mica 18L (a black with
  // a warm mica)
  raijin: { '#1d4fa8': pearl('#6f8fe0'), '#efefec': 'solid', '#d9dbde': 'metallic', '#16130f': pearl('#7a6446') },
  // FD3S late, over both its catalogues (1999-01 – 2000-10 and 2000-10 – 2002-08) and their limited colours:
  // Sunburst Yellow HZ (no マイカ in its name: a solid; the 2001 Type R Bathurst R's limited colour), Vintage Red NU
  // (1999-01 – 2000-10), Pure White A3D (2000-10 –; Chaste White PT before), Brilliant Black A3F solids; Innocent
  // Blue Mica 20P; Highlight Silver Metallic 18G (1999-01 – 2000-10; Sunlight Silver Metallic 22V after)
  shiden: { '#f5c400': 'solid', '#c8102e': 'solid', '#f2f2f0': 'solid', '#121214': 'solid', '#1c3f91': pearl('#5c7ad8'), '#bcbfc2': 'metallic' },
  // JZA80 RZ (Toyota's catalogue, 1997-08 – 2002-07): Super White II 040, Super Red IV 3L2 (V 3P0 from 2001-09),
  // Black 202, Super Bright Yellow solids; Silver Metallic Graphite (1B9) metallic; Blue Mica Metallic (8L5, sold
  // abroad as Royal Sapphire Pearl: the code not confirmed) a mica with a bluish sheen
  supra: { '#eeeeee': 'solid', '#c40d1e': 'solid', '#121214': 'solid', '#9ea2a6': 'metallic', '#1f5fb5': pearl('#6f8fe0'), '#f2c514': 'solid' },
  // BNR34: Bayside Blue (TV2) metallic, White (QM1) solid, Black Pearl (GV1), Athlete Silver (KV2) metallic, Midnight
  // Purple II (LV4) pearl
  r34: { '#2f4fa6': 'metallic', '#e9e9ea': 'solid', '#121214': pearl('#3b4a78'), '#8a8f96': 'metallic', '#4a2a63': pearl('#5d5fb8') },
  // S15 spec-R (codes: ant-llc's S15 table): Lightning Yellow (EV1) solid, Pearl White 3-coat (WK0; QX1 is the
  // R34's), Super Black (KH3), Super Red (526; Active Red AR2 from 2000-10) solids; Brilliant Blue Titanium Pearl
  // Metallic (TV3); Sparkling Silver Metallic (WV2)
  s15: { '#f5cf30': 'solid', '#efede6': pearl('#f4ecdc'), '#121214': 'solid', '#b3121c': 'solid', '#2f6db5': pearl('#7fa6e6'), '#b6babf': 'metallic' },
  // the stainless is bare metal (`bareMetal`); the rest are Tesla's coloured paint-protection films for it: Satin
  // Stealth Black, Satin Ceramic White, Tactical Green (its finish not named: satin as the others), Satin Crimson Red
  cybertruck: { '#232427': 'satin', '#e6e6e4': 'satin', '#4b5a3a': 'satin', '#7d1d1d': 'satin' },
  // U9: the U9's catalogue colours on the Xtreme's body (the model is the U9 with the Xtreme's track wing). The
  // Xtreme's own paint was made per car (30 cars, a scheme each): its launch car's red with the black kit is taken
  // as 赤霞丹朱 (not confirmed); the production Xtreme's black with matte gold is not offered. 赤霞丹朱 (Crimson
  // Clouds and Vermilion), 月曜银, 阿盖尔紫 (Yangwang's three, 2024 –) metallic (not confirmed: the names say nothing,
  // the photos show flakes); 极境森林 (2025-12, the U9's colour in honour of the Xtreme's Nürburgring record) a mica
  // pearl in four coats, deep green to emerald
  u9: { '#9e1a2a': 'metallic', '#c6c8ca': 'metallic', '#8a8cad': 'metallic', '#0e5a3a': pearl('#3fbf7a') },
  // SU7 launch colours, as Xiaomi names and describes them (2024): 橄榄绿 Verdant Green, 熔岩橙 Lava Orange, 寒武岩灰
  // Basalt Gray, 霞光紫 Radiant Purple, 钻石黑 Diamond Black are 金属漆 (metallic; the green with a green pearl);
  // 雅灰 Mineral Gray is made with aluminium flakes (Xiaomi's paint note) though its name says nothing: metallic;
  // 流星蓝 Meteor Blue is pearl mica flakes of four sizes; 珍珠白 Pearl White a pearl; 海湾蓝 Aqua Blue a pigment
  // without flakes: solid
  su7: {
    '#35b6cf': 'solid',
    '#c9cbc4': 'metallic',
    '#8a9072': 'metallic',
    '#8c7f93': 'metallic',
    '#4a4d52': 'metallic',
    '#8fa5c4': pearl('#d6e2f4'),
    '#e8521c': 'metallic',
    '#eeeeea': pearl('#f6ecdc'),
    '#101114': 'metallic',
  },
  // NSR250R (MC21, 1990; Honda's catalogue as webオートバイ shows it): ロスホワイト×ファイティングレッド (white wheels),
  // ロスホワイト×テラブルー (the same graphics in blue, the panel by the NSR mark yellow, white wheels; the swatch is
  // its blue, the body white), パッションレッド×ブラック (from 1990-04: red with the graphics in black, red wheels);
  // the model's graphics are `livery_red` and `accent2`, its wheels `rim` (red as modelled)
  nsr250r: {
    '#e9eaec': { finish: 'solid', parts: { rim: '#e4e5e3' } },
    '#1c4fa0': { finish: 'solid', base: '#e9eaec', parts: { livery_red: '#1c4fa0', accent2: '#f2a71a', rim: '#e4e5e3' } },
    '#c8161d': { finish: 'solid', parts: { livery_red: '#141518', accent2: '#3a3c40' } },
  },
  // Ninja H2: the mirror coat is `bareMetal` (Mirror Coated Spark Black, its only colour, 2016 –)
  // Hayabusa (first, 1999 –; the upper colour over the model's lower `livery_silver`, modelled as the blue scheme's
  // Metallic Sonic Silver, and its 隼 `logo2` in that scheme's blue): Metallic Light Copper Brown / Metallic Ecru
  // Silver (1999: a warm silver, and the 隼 in a dark maroon, as photographs of it show), Candy Antares Red / Candy
  // Saturn Black (1999), Candy Saturn Black / Metallic Light Charcoal (1999-2000), Pearl Suzuki Deep Blue / Metallic
  // Sonic Silver (2000-03); candy = a tinted clear over metal. The 隼's colour on the red and the black schemes was
  // not found: the model's own
  hayabusa: {
    '#b9845f': { finish: 'metallic', parts: { livery_silver: '#c8c3ba', logo2: '#5e2c30' } },
    '#8e0f1a': { finish: 'metallic', parts: { livery_silver: '#151518' } },
    '#141417': { finish: 'metallic', parts: { livery_silver: '#55585d' } },
    '#1e2f6b': pearl('#4a68c0'),
  },
};

/**
 * What each car swatch is called by its maker (in the car select, as a motorcycle's livery: `BikeInfo.liveries`),
 * with its paint code where one was found.
 */
export const PAINT_NAME: Partial<Record<CarId, Record<string, string>>> = {
  hayate: { '#e8e6e1': 'ハイテックツートン（2T7）', '#b3121c': 'ハイフラッシュツートン（2T6）', '#1b1d22': 'ハイソニックトーニング（2X1）' },
  raijin: { '#1d4fa8': 'WRブルー・マイカ（02C）', '#efefec': 'ピュアホワイト（51E）', '#d9dbde': 'プレミアムシルバー・メタリック（01G）', '#16130f': 'ブラックトパーズ・マイカ（18L）' },
  shiden: {
    '#f5c400': 'サンバーストイエロー（HZ）',
    '#c8102e': 'ヴィンテージレッド（NU）',
    '#f2f2f0': 'ピュアホワイト（A3D）',
    '#121214': 'ブリリアントブラック（A3F）',
    '#1c3f91': 'イノセントブルーマイカ（20P）',
    '#bcbfc2': 'ハイライトシルバーメタリック（18G）',
  },
  supra: {
    '#eeeeee': 'スーパーホワイトⅡ（040）',
    '#c40d1e': 'スーパーレッドⅣ（3L2）',
    '#121214': 'ブラック（202）',
    '#9ea2a6': 'シルバーメタリックグラファイト',
    '#1f5fb5': 'ブルーマイカメタリック',
    '#f2c514': 'スーパーブライトイエロー',
  },
  r34: { '#2f4fa6': 'ベイサイドブルー（TV2）', '#e9e9ea': 'ホワイト（QM1）', '#121214': 'ブラックパール（GV1）', '#8a8f96': 'アスリートシルバー（KV2）', '#4a2a63': 'ミッドナイトパープルⅡ（LV4）' },
  s15: {
    '#f5cf30': 'ライトニングイエロー（EV1）',
    '#efede6': 'パールホワイト（WK0）',
    '#121214': 'スーパーブラック（KH3）',
    '#b3121c': 'スーパーレッド（526）',
    '#2f6db5': 'ブリリアントブルーチタンパールメタリック（TV3）',
    '#b6babf': 'スパークリングシルバーメタリック（WV2）',
  },
  cybertruck: { '#b9bdc0': 'ステンレス無塗装', '#232427': 'Satin Stealth Black（ラップ）', '#e6e6e4': 'Satin Ceramic White（ラップ）', '#4b5a3a': 'Tactical Green（ラップ）', '#7d1d1d': 'Satin Crimson Red（ラップ）' },
  u9: { '#9e1a2a': '赤霞丹朱', '#c6c8ca': '月曜银', '#8a8cad': '阿盖尔紫', '#0e5a3a': '极境森林' },
  su7: {
    '#35b6cf': '海湾蓝（Aqua Blue）',
    '#c9cbc4': '雅灰（Mineral Gray）',
    '#8a9072': '橄榄绿（Verdant Green）',
    '#8c7f93': '霞光紫（Radiant Purple）',
    '#4a4d52': '寒武岩灰（Basalt Gray）',
    '#8fa5c4': '流星蓝（Meteor Blue）',
    '#e8521c': '熔岩橙（Lava Orange）',
    '#eeeeea': '珍珠白（Pearl White）',
    '#101114': '钻石黑（Diamond Black）',
  },
};

/**
 * The paints the autobahn's traffic gives one of the game's cars (render/autobahnTraffic.ts): its own swatches, the
 * colourless ones (white, black, silver, grey: most of a real motorway's cars) twice, the default first. Not a
 * scheme that colours more than the body (`PaintFinish.parts` / `base`): the traffic's copy of a car has one colour
 * per instance over the model's own parts, so the AE86's 2X1 would be black over black.
 */
export function trafficPaints(spec: CarSpec): string[] {
  const out: string[] = [];
  for (const c of COLORS[spec.id] ?? [spec.colors.body]) {
    const f = paintFinishOf(spec, c);
    if (f.parts || f.base) continue;
    out.push(c);
    if (chroma(c) < 0.12) out.push(c);
  }
  return out.length ? out : [spec.colors.body];
}

/** the spread of a #rrggbb colour's channels (0 = a grey) */
function chroma(hex: string) {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return Math.max(...v) - Math.min(...v);
}

/** The finish a vehicle's paint has in this swatch (`PAINT_FINISH`, else its kind's). */
export function paintFinishOf(spec: CarSpec, color: string): PaintFinish {
  const f = PAINT_FINISH[spec.id]?.[color.toLowerCase()];
  if (!f) return { finish: traitsOf(spec).finish };
  return typeof f === 'string' ? { finish: f } : f;
}
