import type { CarSpec } from './carSpecs';
import type { TrainRunning } from '../audio/running';
import {
  E231_KINKOU_HITACHI,
  E231_MITSUBISHI,
  E231_MUSASHINO_MITSUBISHI,
  E233_MITSUBISHI,
  E235_MITSUBISHI_SIC,
  E5_ESTIMATE,
  JR209_BOSO_IGBT,
  JR209_MITSUBISHI_GTO,
  KEIKYU_N1000_GTO,
  TOBU30000_HITACHI,
  TOBU50000_HITACHI,
  TOBU80000_SIC,
  TOBU90000_SIC,
  type TrainVvvf,
} from './vvvf';

/**
 * Joke entries: three-car trains driven on the pass. The performance is the real train's (starting acceleration,
 * design top speed, emergency brake rate, gear ratio, wheel size); only the front bogie is simulated (a short heavy
 * vehicle), the three cars follow its path like rails (render/TrainModel.ts).
 */
export type TrainId = 'jr209' | 'e231' | 'e233' | 'e235' | 'keikyu1000' | 'tobu30000' | 'tobu50000' | 'tobu80000' | 'tobu90000' | 'e5' | 'l0';

/** Sound of the traction equipment (audio/TrainSound.ts). */
export type MotorKind = 'sic' | 'igbt3' | 'igbt' | 'gto' | 'chopper' | 'resistor' | 'lsm';

/**
 * One paint scheme, usually a line the train runs on: its colours, the model variant painted and signed for that line,
 * and what differs on that line's cars. The swatch in the car select is `swatch` or else `band`; it identifies the
 * livery everywhere (chosen colour, races, ghosts).
 */
export interface Livery {
  name: string;
  /** painted steel body; stainless / aluminium bodies stay bare */
  body?: string;
  band: string;
  band2?: string;
  /** swatch when two liveries share a band colour (same paint, another line) */
  swatch?: string;
  /** model variant for this line (public/models/trains/<id>-<variant>.glb: its paint and displays); default the base model */
  variant?: string;
  /** series and control equipment as fitted for this line (default: the train's) */
  series?: string;
  control?: string;
  /** the inverter on this line's cars (default: the train's) */
  vvvf?: TrainVvvf;
  /** lights of this line's model when its cab differs (another sub-series; default: the train's `lamps`) */
  lamps?: TrainLamps;
}

export const liverySwatch = (l: Livery) => l.swatch ?? l.band;

/** The livery a chosen colour stands for (the first one for any other colour). */
export const trainLivery = (t: Pick<TrainInfo, 'liveries'>, color?: string) => t.liveries.find((l) => liverySwatch(l) === color) ?? t.liveries[0];

/** File of the model drawn for a livery: public/models/trains/<key>.glb. */
export const trainModelKey = (id: string, l?: Livery) => (l?.variant ? `${id}-${l.variant}` : id);

/** Face of the procedural stand-in body (used when the model is missing). */
export type FrontStyle = 'e235' | 'e231' | 'tobu50000' | 'tobu60000' | 'tobu8000' | 'tobu10000' | 'tobu30000' | 'jnr103';

/** A pair of lamps on a cab face (mirrored across the centre line): centre and size in metres; round = ellipse. */
export interface LampPair {
  x: number;
  y: number;
  w: number;
  h: number;
  round?: boolean;
  /** lamps per side (default 1): the next ones `gap` m further out (the E5's row of four) */
  n?: number;
  gap?: number;
}

export interface TrainLamps {
  head: LampPair;
  tail: LampPair;
  windows: [number, number];
  windowLum?: number;
}

export interface TrainInfo {
  series: string;
  operator: string;
  /** km/h/s */
  accel: number;
  /** design top speed, km/h */
  vmax: number;
  /** service and emergency brake rates, km/h/s */
  brake: [number, number];
  /** three cars, tonnes */
  mass: number;
  /** the mass is derived (no per-car figure published): shown as an estimate */
  massEstimated?: boolean;
  motor: string;
  control: string;
  sound: MotorKind;
  gearRatio: number;
  /** wheel diameter (m) */
  wheel: number;
  body: 'stainless' | 'aluminium' | 'painted';
  /** body width (m) */
  width: number;
  /** end of the constant-torque and of the constant-power region (km/h; commuter trains 40 / 80) */
  traction?: [number, number];
  /** aerodynamic drag of the simulated vehicle (default 0.2; a streamlined Shinkansen far less) */
  drag?: number;
  /** body damping of the simulated vehicle (default 0.002) */
  damping?: number;
  /** car length (m, coupler to coupler) and distance between its bogie centres */
  carLength: number;
  bogies: number;
  /** cars of unequal length (a Shinkansen's long-nosed end cars), in running order: see `trainCars` */
  consist?: TrainCar[];
  front: FrontStyle;
  /** what the head lamps burn when not a filament in a sealed beam (the light's colour: `kinds.ts` `LampKind`) */
  lamp?: CarSpec['lamp'];
  liveries: Livery[];
  /**
   * Lights of the model (car-local, measured on head-on renders): head lamps on the leading cab, tail lamps on the
   * trailing cab (put on the surface by a ray from ahead), and the height band of the side windows lit at night
   * with the brightness (linear luminance) up to which a texel there counts as window (default 0.1).
   */
  lamps?: TrainLamps;
  /**
   * Running noise (wheels, rail joints, wind, rumble; synthesised by audio/running.ts): the track and body. Optional,
   * the defaults suit a commuter train on jointed track.
   */
  running?: TrainRunning;
  /** VVVF inverter: VVVF-Simulator's calculation on a control pattern */
  vvvf?: TrainVvvf;
  /**
   * Superconducting maglev (no motors on board: the guideway's coils pull it, `sound: 'lsm'`): on rubber tyres up to
   * `lift` km/h, then floating `height` m higher (the model rises, the tyre roar and the brakes' grind stop, the
   * guideway's field hums; audio/running.ts, render/TrainModel.ts).
   */
  maglev?: { lift: number; height: number };
}

/**
 * One car of the three, in running order: its length (coupler to coupler; an end car's from the nose tip), the
 * distance between its bogie centres, and how far its leading bogie sits behind its leading end (the trailing car
 * runs turned round: its leading end is its coupler end).
 */
export interface TrainCar {
  length: number;
  bogies: number;
  front: number;
}

/** The three cars of a train (equal cars with centred bogies unless `consist` says otherwise). */
export function trainCars(t: Pick<TrainInfo, 'carLength' | 'bogies' | 'consist'>): TrainCar[] {
  return t.consist ?? [0, 1, 2].map(() => ({ length: t.carLength, bogies: t.bogies, front: (t.carLength - t.bogies) / 2 }));
}

/**
 * Tobu's 80000 and 90000: end cars of 20.47 m, the raked face standing 0.47 m further ahead of the leading bogie than
 * the coupler end does (middle car 20 m, bogies 13.8 m apart).
 */
const LONG_FACED: TrainCar[] = [
  { length: 20.47, bogies: 13.8, front: 3.57 }, { length: 20, bogies: 13.8, front: 3.1 }, { length: 20.47, bogies: 13.8, front: 3.1 },
];

/**
 * Where each car runs, as distances back along the driven path from the leading bogie (the simulated vehicle): its
 * leading and trailing bogie. Cars meet at their couplers.
 */
export function trainBogiePath(t: Pick<TrainInfo, 'carLength' | 'bogies' | 'consist'>): [number, number][] {
  let s = 0;
  return trainCars(t).map((c, k, cars) => {
    if (k > 0) s += cars[k - 1].length - cars[k - 1].front + c.front;
    return [s, s + c.bogies];
  });
}

/** The leading car's nose ahead of its origin (the midpoint between its bogies), m. */
export const trainNoseZ = (t: Pick<TrainInfo, 'carLength' | 'bogies' | 'consist'>) => {
  const c = trainCars(t)[0];
  return c.bogies / 2 + c.front;
};

/** The trailing car's tail behind its origin, m. */
export const trainTailZ = (t: Pick<TrainInfo, 'carLength' | 'bogies' | 'consist'>) => {
  const c = trainCars(t)[2];
  return c.length - c.front - c.bogies / 2;
};

/**
 * The trains with a 3D model (public/models/trains/<id>.glb: our own, built in Blender by tools/blender-models.cjs from
 * tools/blender/<id>.py, `model.own`). Figures from Japanese Wikipedia (2026-11-03): starting acceleration, design top
 * speed, brake rates, motors, control, gear ratio, car length; masses as marked.
 */
export const TRAIN_INFO: Record<TrainId, TrainInfo & { name: string; tagline: string; description: string; model: { title: string; author: string; url: string; license: string; own?: boolean } }> = {
  jr209: {
    name: '209系', series: '209系2100番台（房総各線）', operator: 'JR東日本', tagline: '房総各線と南武線で活躍するJR新系列電車の原点',
    description: 'JR東日本・新系列通勤電車の原点となった軽量ステンレス車体と白いFRP前面。カラーで房総各線の2100番台（IGBT機器更新車）と、「墜落インバータ」で知られる三菱3レベルGTO-VVVF搭載の南武線2200番台を選べる。',
    accel: 2.5, vmax: 110, brake: [4.2, 4.5],
    // クハ209 24.4 t + モハ209 27.7 t + クハ208 24.4 t (ja.wikipedia JR東日本209系電車)
    mass: 76.5, motor: 'MT68 95kW×4（かご形三相誘導電動機）', control: 'IGBT-VVVFインバータ（2レベル・三菱電機 SC89・機器更新車）', sound: 'igbt',
    gearRatio: 7.07, wheel: 0.86, body: 'stainless', width: 2.8, carLength: 20, bogies: 13.8, front: 'e231',
    liveries: [
      { name: '房総色（2100番台）', band: '#ffd400', band2: '#0067c0', swatch: '#0067c0' },
      { name: '南武線（2200番台）', band: '#ffd400', band2: '#f26622', swatch: '#f26622', variant: 'nambu', series: '209系2200番台（南武線）', control: 'GTO-VVVFインバータ（3レベル・三菱電機 SC41A・1C4M）', vvvf: JR209_MITSUBISHI_GTO },
    ],
    lamps: { head: { x: 0.67, y: 1.45, w: 0.19, h: 0.13 }, tail: { x: 0.91, y: 1.45, w: 0.161, h: 0.126 }, windows: [1.92, 2.86], windowLum: 0.06 },
    vvvf: JR209_BOSO_IGBT,
    model: { title: 'JR東日本209系', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
  e231: {
    name: 'E231系', series: 'E231系0番台（武蔵野線）', operator: 'JR東日本', tagline: '武蔵野線・総武線・常磐線・東西線直通・上野東京ライン',
    description: 'JR東日本の通勤形の標準になったE231系。武蔵野線の車は機器更新でVVVFが三菱の2レベルIGBTに。カラーで武蔵野線・総武線各駅停車・常磐線快速、車体の細い800番台（地下鉄東西線直通）、湘南色の近郊タイプ（上野東京ライン）を選べる。',
    accel: 2.5, vmax: 120, brake: [4.2, 4.5], mass: 79.8, motor: 'MT73 95kW×4', control: 'IGBT-VVVFインバータ（2レベル・三菱電機、機器更新車）', sound: 'igbt',
    gearRatio: 7.07, wheel: 0.86, body: 'stainless', width: 2.95, carLength: 20, bogies: 13.8, front: 'e231',
    // the lines it runs on: Wikipedia (E231, 武蔵野線) orange #f15a22 + brown #3c060f (the cab front: orange only); the
    // Chuo-Sobu local's 黄1号, with the cars' original equipment (renewed only on the move to the Musashino Line)
    liveries: [
      { name: '武蔵野線', band: '#f15a22', band2: '#3c060f' },
      { name: '総武線各駅停車', band: '#ffd400', variant: 'sobu', series: 'E231系0番台（中央・総武緩行線）', control: 'IGBT-VVVFインバータ（3レベル・三菱電機）', vvvf: E231_MITSUBISHI },
      // Joban rapid / Narita Line (Matsudo sets): emerald over a yellow-green line, the cab face white FRP
      { name: '常磐線', band: '#339999', band2: '#99cc00', variant: 'joban', series: 'E231系0番台（常磐線快速）', control: 'IGBT-VVVFインバータ（3レベル・三菱電機）', vvvf: E231_MITSUBISHI },
      // E231-800 (Chuo-Sobu local through to the Tozai Line): its own 2.8 m body and asymmetric cab (the emergency door
      // on one side), sky blue under a dark blue line; lamps measured on its own model
      {
        name: '地下鉄東西線直通', band: '#00b2e5', band2: '#1d2f8c', variant: 'tozai', series: 'E231系800番台（地下鉄東西線直通）', control: 'IGBT-VVVFインバータ（三菱電機）', vvvf: E231_MITSUBISHI,
        lamps: { head: { x: 0.8, y: 1.439, w: 0.205, h: 0.175 }, tail: { x: 1.085, y: 1.439, w: 0.205, h: 0.175 }, windows: [1.95, 2.86], windowLum: 0.06 },
      },
      // the suburban type (1000番台) in Shōnan colours on the Ueno-Tokyo Line: its own high cab, the head lamps (LED since
      // 2025) up by the line display, the tail lamps in the units under the bands; Hitachi 2-level IGBT
      {
        name: '上野東京ライン', band: '#f68b1e', band2: '#009900', swatch: '#009900', variant: 'kinkou', series: 'E231系1000番台（近郊タイプ・上野東京ライン）', control: 'IGBT-VVVFインバータ（2レベル・日立製作所）', vvvf: E231_KINKOU_HITACHI,
        lamps: { head: { x: 0.92, y: 3.325, w: 0.08, h: 0.08, round: true }, tail: { x: 0.92, y: 1.335, w: 0.2, h: 0.115 }, windows: [1.95, 2.9], windowLum: 0.06 },
      },
    ],
    lamps: { head: { x: 0.79, y: 1.367, w: 0.2, h: 0.16 }, tail: { x: 1.05, y: 1.367, w: 0.19, h: 0.15 }, windows: [1.93, 2.86], windowLum: 0.06 },
    // the in-train sound calculated from the inverter's control pattern (vehicle/vvvf.ts, audio/vvvf)
    vvvf: E231_MUSASHINO_MITSUBISHI,
    model: { title: 'E231系0番台', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
  e233: {
    name: 'E233系', series: 'E233系0番台（中央線快速）', operator: 'JR東日本', tagline: '中央線快速・京浜東北線・京葉線・埼京線の主力通勤車',
    lamp: 'hid',
    description: '2006年に中央線快速から投入されたJR東日本・首都圏の主力通勤電車。拡幅ステンレス車体に上部配置のHID前照灯・LED尾灯と三菱2レベルIGBT-VVVFを備える。カラーで中央線快速（0番台）、京浜東北線（1000番台）、京葉線（5000番台）、埼京線（7000番台）を選べる。',
    accel: 3.0, vmax: 120, brake: [4.2, 5.0],
    // クハE233 28.9 t + モハE233 33.7 t + クハE232 28.9 t (ja.wikipedia JR東日本E233系電車)
    mass: 91.5, massEstimated: true, motor: 'MT75 140kW×4（かご形三相誘導電動機）', control: 'IGBT-VVVFインバータ（2レベル・三菱電機 SC85・1C4M）', sound: 'igbt',
    gearRatio: 7.07, wheel: 0.86, body: 'stainless', width: 2.95, carLength: 20, bogies: 13.8, front: 'e231',
    liveries: [
      { name: '中央線快速（0番台）', band: '#eb5c01' },
      { name: '京浜東北線（1000番台）', band: '#00b2e5', variant: 'keihin', series: 'E233系1000番台（京浜東北線）' },
      { name: '京葉線（5000番台）', band: '#d81c42', variant: 'keiyo', series: 'E233系5000番台（京葉線）' },
      { name: '埼京線（7000番台）', band: '#009944', variant: 'saikyo', series: 'E233系7000番台（埼京線）' },
    ],
    lamps: { head: { x: 0.94, y: 3.32, w: 0.13, h: 0.13, round: true }, tail: { x: 0.697, y: 3.325, w: 0.1, h: 0.138 }, windows: [1.93, 2.86], windowLum: 0.06 },
    vvvf: E233_MITSUBISHI,
    model: { title: 'JR東日本E233系', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
  e235: {
    name: 'E235系', series: 'E235系0番台（山手線）', operator: 'JR東日本', tagline: '山手線・横須賀・総武快速線・総武線各駅停車',
    lamp: 'led',
    description: '山手線の現役車両。SiC素子のVVVFで高速域も1パルスにせず27パルスで走る。カラーでウグイス色の山手線、スカ色の横須賀・総武快速線（1000番台）、2026年に移った黄色の総武線各駅停車を選べる。',
    // accel 3.0, design top 120, service brake 4.2; emergency 4.5 estimated (as E231 / E233)
    accel: 3.0, vmax: 120, brake: [4.2, 4.5],
    // クハE235 33.3 t + モハE235 31.7 t + クハE234 33.4 t
    mass: 98.4, motor: 'MT79 140kW×4（かご形三相誘導電動機）', control: 'フルSiC-VVVFインバータ（2レベル・三菱電機 SC104・1C4M）', sound: 'sic',
    // gear 7.07 (99:14); wheel and bogie centres estimated (JR East 20 m standard)
    gearRatio: 7.07, wheel: 0.86, body: 'stainless', width: 2.95, carLength: 20, bogies: 13.8, front: 'e235',
    // the lines: 山手線 (ウグイス色 #9acd32, black cab front) and the 1000番台 of the 横須賀・総武快速線 (スカ色: blue
    // #0067c0, the line colour, and cream)
    liveries: [
      { name: '山手線', band: '#9acd32', band2: '#1a1a1a' },
      { name: '横須賀・総武快速線', band: '#0067c0', band2: '#e8dcb0', variant: 'sobu', series: 'E235系1000番台（横須賀・総武快速線）' },
      // sets moved from the Yamanote Line in 2026, repainted canary yellow (no photo yet: the Yamanote layout recoloured)
      { name: '総武線各駅停車', band: '#ffd400', band2: '#1a1a1a', variant: 'chuosobu', series: 'E235系0番台（中央・総武緩行線）' },
    ],
    // our own model (tools/blender/e235.py): head lamps high at the outer ends of the black panel, the tail lamps beside
    // the front LED display; side windows (glass far darker than the stainless around it)
    lamps: { head: { x: 0.914, y: 3.37, w: 0.135, h: 0.12 }, tail: { x: 0.62, y: 3.35, w: 0.1, h: 0.16 }, windows: [1.915, 2.865], windowLum: 0.06 },
    vvvf: E235_MITSUBISHI_SIC,
    model: { title: 'E235系', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
  keikyu1000: {
    name: '京急新1000形', series: '新1000形 1次車（2002年）', operator: '京浜急行電鉄', tagline: '発車で音階を奏でる「ドレミファインバータ」',
    description: '赤い車体に白い窓まわりの京急の主力。1・2次車はシーメンス製GTOのVVVFインバータで、発車のたびに「ファソラシドレミファソ～」と音階を奏でた。起動加速度3.5km/h/sの俊足で峠を下る。',
    accel: 3.5, vmax: 130, brake: [4.0, 4.5],
    // 4-car set of the 1st batch: Muc 33.0 t + Tpu 26.5 t + Msc 33.0 t (the formation's cars, one trailer left out)
    mass: 92.5, motor: 'シーメンス 1TB2010 190kW×4（かご形三相誘導電動機）', control: 'GTO-VVVFインバータ（シーメンス SIBAS32・1C4M）', sound: 'gto',
    // gear 83:14; wheel and bogie centres are our estimates (not published)
    gearRatio: 5.93, wheel: 0.86, body: 'painted', width: 2.83, carLength: 18, bogies: 12, front: 'tobu50000',
    liveries: [{ name: '京急レッド＋窓まわり白', body: '#d2192b', band: '#d2192b', band2: '#efeee8' }],
    // our own model (tools/blender/keikyu1000.py, parts/cab_n1000.py): one square head lamp a side high in the windscreen,
    // the tail lamp the inner half of each unit low on the nose (the amber passing lamp outside), side windows
    lamps: { head: { x: 1.1, y: 3.201, w: 0.166, h: 0.113 }, tail: { x: 0.833, y: 1.354, w: 0.17, h: 0.12 }, windows: [1.944, 2.86], windowLum: 0.06 },
    // the in-train sound calculated from the inverter's control pattern (vehicle/vvvf.ts, audio/vvvf): the scale is the
    // asynchronous carrier stepping through F G A B♭ C D E♭ F at the start
    vvvf: KEIKYU_N1000_GTO,
    model: { title: '京急新1000形 1次車', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
  tobu30000: {
    name: '東武30000系', series: '30000系', operator: '東武鉄道', tagline: '半蔵門線直通のために生まれた',
    lamp: 'led',
    description: '半蔵門線への直通用に1996年に登場したステンレス車で、日立の3レベルIGBTインバータ。伊勢崎線から直通運転をこなし、今は東上線を走る。カラーでどちらも選べる。',
    // accel 3.3 (2.5 coupled with the 10000s), design top 120, service 3.5, emergency 4.5
    accel: 3.3, vmax: 120, brake: [3.5, 4.5],
    // only 29.0–37.5 t per car published: クハ31600 ~30.0 + モハ32600 (pantographs, VVVF, compressor) ~37.5 + クハ36600 ~30.0
    mass: 97.5, massEstimated: true, motor: 'TM-95 190kW×4（かご形三相誘導電動機）', control: 'IGBT-VVVFインバータ（3レベル・日立製作所 VFI-HR1420B・1C4M）', sound: 'igbt3',
    // gear 99:14; wheel and bogie centres estimated; 車体基準幅 2,770
    gearRatio: 7.07, wheel: 0.86, body: 'stainless', width: 2.77, carLength: 20, bogies: 13.8, front: 'tobu30000',
    // ロイヤルマルーン: the film sampled in sunlight on photos (#c0184a…#b31946; the model's colour). The same paint on
    // both lines it has run on: 東上線 (since 2011) and 伊勢崎線 (1996–2011, through to the Hanzomon Line); the
    // swatches differ by a hair so they stay apart
    liveries: [
      { name: '東上線', band: '#b91848' },
      {
        name: '伊勢崎線', band: '#b91848', swatch: '#b9184a', variant: 'isesaki',
        lamps: { head: { x: 0.824, y: 1.455, w: 0.089, h: 0.089, round: true }, tail: { x: 1.055, y: 1.455, w: 0.13, h: 0.087 }, windows: [1.949, 2.94], windowLum: 0.06 },
      },
    ],
    // our own model (tools/blender/tobu30000.py): one chrome-framed unit per side in the red band, the LED head lamp
    // inside (a round one on the Isesaki Line's cars), the tail lamp outside; side windows
    lamps: { head: { x: 0.824, y: 1.455, w: 0.12, h: 0.095 }, tail: { x: 1.055, y: 1.455, w: 0.13, h: 0.087 }, windows: [1.949, 2.94], windowLum: 0.06 },
    vvvf: TOBU30000_HITACHI,
    model: { title: '東武30000系', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
  tobu50000: {
    name: '東武50000系', series: '50000型（東上線）', operator: '東武鉄道', tagline: 'シャトルオレンジが映える日立A-trainアルミ車',
    lamp: 'hid',
    description: '2005年に東上線へ登場した東武初のアルミダブルスキン車体（日立A-train）。鮮やかなシャトルオレンジの前面と軽快な日立2レベルIGBTインバータが特徴。カラーで50000型（東上線）、50050型（伊勢崎線・半蔵門線直通）、青い帯の50090型（TJライナー）を選べる。',
    accel: 3.3, vmax: 120, brake: [3.5, 4.5],
    // クハ51000 ~28.5 t + モハ52000 ~34.5 t + クハ50000 ~28.5 t (estimated from 10-car weight)
    mass: 91.5, massEstimated: true, motor: 'TM-03 165kW×4（かご形三相誘導電動機）', control: 'IGBT-VVVFインバータ（2レベル・日立製作所 VFI-HR1420F・1C4M）', sound: 'igbt',
    gearRatio: 6.53, wheel: 0.86, body: 'aluminium', width: 2.77, carLength: 20, bogies: 13.8, front: 'tobu50000',
    liveries: [
      { name: '50000型（東上線）', band: '#f26522' },
      { name: '50050型（伊勢崎線）', band: '#f26522', swatch: '#e85a1c', variant: 'isesaki', series: '50050型（伊勢崎線・半蔵門線直通）' },
      { name: '50090型（TJライナー）', band: '#f26522', band2: '#1c47a3', swatch: '#1c47a3', variant: 'tj', series: '50090型（東上線 TJライナー）' },
    ],
    lamps: { head: { x: 0.846, y: 1.331, w: 0.095, h: 0.095, round: true }, tail: { x: 1.066, y: 1.331, w: 0.128, h: 0.071 }, windows: [1.931, 2.889], windowLum: 0.06 },
    vvvf: TOBU50000_HITACHI,
    model: { title: '東武50000系', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
  tobu80000: {
    name: '東武80000系', series: '80000系（東武アーバンパークライン）', operator: '東武鉄道', tagline: '2025年デビュー・SynTRACS＋フルSiC搭載のアーバンパークライン新型',
    lamp: 'led',
    description: '2025年3月に東武アーバンパークラインで営業運転を開始した近畿車輛製の新型通勤車。フューチャーブルーとブライトグリーンの立体的な先頭形状に上部配置のLED前照灯・尾灯、三菱フルSiC-VVVFと同期リラクタンスモータ（SynTRACS）を組み合わせる。',
    accel: 2.23, vmax: 120, brake: [3.7, 4.5],
    mass: 88.5, massEstimated: true, motor: 'TM24 250kW×4（三相同期リラクタンスモータ SynTRACS）', control: 'フルSiC-VVVFインバータ（2レベル・三菱電機 MAP-204-15V369・1C1M）', sound: 'sic',
    gearRatio: 6.53, wheel: 0.86, body: 'aluminium', width: 2.77, carLength: 20, bogies: 13.8, front: 'tobu60000',
    consist: LONG_FACED,
    liveries: [{ name: '東武アーバンパークライン', band: '#0063d9', band2: '#6ec421' }],
    lamps: { head: { x: 1.035, y: 3.321, w: 0.09, h: 0.09, round: true }, tail: { x: 0.83, y: 3.321, w: 0.163, h: 0.064 }, windows: [1.944, 2.944], windowLum: 0.06 },
    vvvf: TOBU80000_SIC,
    model: { title: '東武80000系', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
  tobu90000: {
    name: '東武90000系', series: '90000系（東上線・わたし舟）', operator: '東武鉄道', tagline: '高瀬舟モチーフの逆スラント前面・2026年東上線新型',
    lamp: 'led',
    description: '2026年9月に東上線でデビューした日立製作所製の新型車両。川越・新河岸川の舟運「高瀬舟」をモチーフにしたパールホワイト枠＋深いロイヤルブルーの逆スラント前面、上部多灯LED前照灯、白い船首スカートと日立フルSiC-VVVFを備える。',
    accel: 3.3, vmax: 120, brake: [3.7, 4.5],
    mass: 90.0, massEstimated: true, motor: 'TM-25 215kW×4（全閉外扇式かご形三相誘導電動機）', control: 'フルSiC-VVVFインバータ（2レベル・日立製作所 VFI-HR4420G）', sound: 'sic',
    gearRatio: 6.53, wheel: 0.86, body: 'aluminium', width: 2.77, carLength: 20, bogies: 13.8, front: 'tobu50000',
    consist: LONG_FACED,
    liveries: [{ name: '東上線（わたし舟）', band: '#0c187a', band2: '#eaedf0' }],
    // rows of small round LEDs along the brow: the inner four a side white, the outer four red
    lamps: { head: { x: 0.122, y: 3.353, w: 0.038, h: 0.038, round: true, n: 4, gap: 0.055 }, tail: { x: 0.852, y: 3.353, w: 0.037, h: 0.037, round: true, n: 4, gap: 0.056 }, windows: [1.716, 2.944], windowLum: 0.06 },
    vvvf: TOBU90000_SIC,
    model: { title: '東武90000系', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
  e5: {
    name: '新幹線E5系', series: 'E5系（はやぶさ）', operator: 'JR東日本', tagline: '最高速度320km/h・東北／北海道新幹線',
    lamp: 'hid',
    description: '東北新幹線の主力。15mの長いノーズで営業最高速度320km/h。常盤グリーンと飛雲ホワイトの車体にはやてピンクの帯（北海道新幹線のH5系は彩香パープル）。下り坂の峠ではブレーキの効きが心配。',
    // max 320 (balancing speed 360 on +3 ‰); accel 1.71. The rated 9,600 kW over 453.5 t at 1.71 km/h/s puts the end
    // of constant torque near 140–150 km/h (estimated)
    traction: [140, 320], drag: 0.03, damping: 0.0004,
    // no brake rates published: estimated like the N700's
    accel: 1.71, vmax: 320, brake: [2.7, 3.6],
    // E523 41.9 t + E525 (pantograph, converter-inverter) 46.0 t + E514 42.7 t
    mass: 130.6, motor: 'MT207 300kW×4（かご形三相誘導電動機）', control: '3レベルPWMコンバータ＋IGBT-VVVFインバータ（CI18・三菱電機／東芝／日立）', sound: 'igbt3',
    // gear 82:31 (2.645), wheel 860 mm, aluminium double skin (painted), width 3,350; end cars 26.5 m, middle 25 m,
    // bogie centres 17.5 m (estimated)
    gearRatio: 2.645, wheel: 0.86, body: 'painted', width: 3.35, carLength: 25, bogies: 17.5, front: 'e231',
    // the end cars' nose: 26.5 m cars with the leading bogie 5.25 m behind the nose tip (the coupler ends as the middle car's)
    consist: [{ length: 26.5, bogies: 17.5, front: 5.25 }, { length: 25, bogies: 17.5, front: 3.75 }, { length: 26.5, bogies: 17.5, front: 3.75 }],
    // upper 常盤グリーン #489a83, lower 飛雲ホワイト #d6dad9, band はやてピンク #df3687
    // the H5 (JR Hokkaido): the same car with a 彩香パープル band; its swatch is the band, the paint being the same
    liveries: [
      { name: '東北新幹線', body: '#d6dad9', band: '#489a83', band2: '#df3687' },
      { name: '北海道新幹線', body: '#d6dad9', band: '#489a83', band2: '#7a5aa6', swatch: '#7a5aa6', variant: 'h5', series: 'H5系（北海道新幹線・JR北海道）' },
    ],
    // four round units in a row along the canopy's top edge (inner x ±0.08, outer ±0.24; Ø0.104 lenses), each head
    // and tail lamp in one; side windows 2.17–2.62 (measured on the Blender model, tools/blender/e5.py)
    lamps: { head: { x: 0.08, y: 2.84, w: 0.104, h: 0.104, round: true, n: 2, gap: 0.16 }, tail: { x: 0.08, y: 2.84, w: 0.06, h: 0.06, round: true, n: 2, gap: 0.16 }, windows: [2.17, 2.62], windowLum: 0.06 },
    // our estimate of the inverter (none published; vehicle/vvvf.ts)
    vvvf: E5_ESTIMATE,
    // welded rail on slab track, 2.5 m bogies, pressure-tight body; the long nose and covered pantograph cut the wind
    // noise (audio/running.ts)
    running: { rail: 'welded', axle: 2.5, sealed: true, wind: 0.8 },
    model: { title: '新幹線E5系', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
  l0: {
    name: 'L0系', series: 'L0系（超電導リニア）', operator: 'JR東海', tagline: '超電導リニア・営業最高速度500km/h',
    lamp: 'led',
    description: 'リニア中央新幹線のためのJR東海の超電導リニア。時速150kmを超えると車輪をしまって約10cm浮き上がり、地上のコイルに引っ張られて時速500kmで走る（2015年に有人走行で時速603kmの世界記録）。浮いてしまえば音は風だけ。峠の下りで500km/hから止まれるかは別の話。',
    // 500 km/h (commercial; the 2015 record 603); the published run-up is 0 → 500 km/h in about 13.4 km (an average of
    // ~2.6 km/h/s): the guideway's LSM pulls with a near-constant thrust, the drag (∝ v²) takes a little off at the top
    traction: [480, 510], drag: 0.02, damping: 0.0002,
    // no brake rates published (it brakes with the LSM, then disc brakes on the tyres and aerodynamic brakes): estimated
    accel: 2.82, vmax: 500, brake: [3.0, 4.0],
    // no car masses published: three cars of about 25 t (estimated)
    mass: 75, massEstimated: true, motor: '地上一次・リニア同期モーター（LSM）＋超電導磁石', control: '地上変電所の電力変換器（き電区間ごとの周波数制御）', sound: 'lsm',
    // no gears: the "wheel" is the rubber support tyre (diameter estimated)
    gearRatio: 1, wheel: 0.9, body: 'painted', width: 2.9, carLength: 24.3, bogies: 24.3, front: 'e231',
    // articulated: the end cars 28 m (a 15 m nose; the leading bogie estimated 13.5 m behind the tip), the middle car
    // 24.3 m, the bogies under the joints shared by two cars
    consist: [{ length: 28, bogies: 14.5, front: 13.5 }, { length: 24.3, bogies: 24.3, front: 0 }, { length: 28, bogies: 14.5, front: 0 }],
    liveries: [{ name: 'JR東海', body: '#f3f4f5', band: '#1f4fa3' }],
    // two round units per side low on the nose (Ø0.072 lenses at x ±0.407 and ±0.543), the tail lamp in the inner one;
    // the small side windows 1.75–2.10 (measured on head-on renders of the Blender model, tools/blender/l0.py)
    lamps: { head: { x: 0.407, y: 0.8, w: 0.072, h: 0.072, round: true, n: 2, gap: 0.136 }, tail: { x: 0.407, y: 0.8, w: 0.072, h: 0.072, round: true }, windows: [1.75, 2.1], windowLum: 0.03 },
    // the guideway: no rail joints (the tyres roll on concrete), a pressure-tight body; the wind is all there is to hear
    // above the lift-off
    running: { rail: 'welded', sealed: true, wind: 0.4 },
    maglev: { lift: 150, height: 0.1 },
    model: { title: 'L0系', author: 'TOUGE NOCTURNE', url: '', license: '自作', own: true },
  },
};

export const TRAIN_ORDER: TrainId[] = ['jr209', 'e231', 'e233', 'e235', 'keikyu1000', 'tobu30000', 'tobu50000', 'tobu80000', 'tobu90000', 'e5', 'l0'];

/** Simulated mass of the front bogie vehicle (kg): forces are scaled to give the real accelerations. */
const PHYS_MASS = 4200;
/** rolling resistance of steel wheels (share of the load; the sim's default 1.5 % is for tyres) */
const ROLLING = 0.002;

/**
 * Motor torque curve that reproduces the train's acceleration: constant up to the base speed, then constant power,
 * then the characteristic region (∝ 1/v²), as electric traction does (`TrainInfo.traction`).
 */
function tractionCurve(t: TrainInfo) {
  const r = t.wheel / 2;
  const f0 = PHYS_MASS * (t.accel / 3.6 + ROLLING * 9.81);
  const [vb, vp] = (t.traction ?? [40, 80]).map((k) => k / 3.6);
  const toRpm = (v: number) => ((v / r) * t.gearRatio * 60) / (2 * Math.PI);
  const force = (v: number) => (v <= vb ? f0 : v <= vp ? (f0 * vb) / v : (f0 * vb * vp) / (v * v));
  const top = (t.vmax / 3.6) * 1.05;
  const speeds = [0, vb, (vb + vp) / 2, vp, (vp + top) / 2, top];
  return speeds.map((v) => [Math.round(toRpm(v)), Math.round((force(v) * r) / (t.gearRatio * 0.86))] as [number, number]);
}

const liveried = new Map<string, CarSpec>();

/**
 * The vehicle as fitted for a livery (a train's line: its series, control equipment and inverter sound); the same
 * object for the same livery, any other spec as it is.
 */
export function specForLivery(spec: CarSpec, color?: string): CarSpec {
  const t = spec.train;
  if (!t) return spec;
  const l = trainLivery(t, color);
  if (!l.series && !l.control && !l.vvvf) return spec;
  const key = `${spec.id}|${liverySwatch(l)}`;
  let s = liveried.get(key);
  if (!s) {
    const train = { ...t, series: l.series ?? t.series, control: l.control ?? t.control, vvvf: l.vvvf ?? t.vvvf };
    s = { ...spec, engineName: train.control, train };
    liveried.set(key, s);
  }
  return s;
}

export function trainSpec(id: TrainId): CarSpec {
  const t = TRAIN_INFO[id];
  const r = t.wheel / 2;
  const redline = Math.round((((t.vmax / 3.6) / r) * t.gearRatio * 60) / (2 * Math.PI));
  const power = Math.round(2 + (t.accel - 2) * 4);
  return {
    id,
    name: t.name,
    tagline: t.tagline,
    description: t.description,
    engineName: t.control,
    drive: 'AWD',
    frontTorqueSplit: 0.5,
    mass: PHYS_MASS,
    // the simulated front bogie: a short, wide, low vehicle (the cars behind follow its path)
    size: { width: t.width, height: 0.7, length: 5 },
    wheelbase: 3.4,
    track: 2.0,
    comForward: 0,
    comHeight: 0.5,
    wheelRadius: r,
    suspension: { rest: 0.32, stiffness: 150000, damping: 13000, antiRoll: 40000 },
    engine: { idleRpm: 0, redline, torque: tractionCurve(t), cylinders: 0, turbo: false, electric: true },
    gears: [1],
    finalDrive: t.gearRatio,
    gripFront: 1.0,
    gripRear: 1.0,
    maxSteerDeg: 38,
    // full brake = the emergency rate (km/h/s → m/s²)
    brakeForce: Math.round(PHYS_MASS * (t.brake[1] / 3.6)),
    dragCoef: t.drag ?? 0.2,
    downforce: 0,
    // the cars' body damping would cap a train near 70 km/h
    damping: t.damping ?? 0.002,
    rolling: ROLLING,
    driftiness: 0.05,
    stats: { power: Math.min(10, Math.max(1, power)), grip: 4, drift: 0, weight: 1 },
    colors: { body: t.liveries[0].band, accent: '#2a2d33' },
    // a train's tail lamps are its only red light at night: brighter than a car's position lamps
    tailLampGain: 1.6,
    model: t.model,
    ...(t.lamp ? { lamp: t.lamp } : {}),
    train: t,
  };
}
