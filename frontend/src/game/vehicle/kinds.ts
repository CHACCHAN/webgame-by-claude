import type { CarSpec } from './carSpecs';

/**
 * Kinds of vehicle. Every vehicle shares the base `CarSpec` (physics, dimensions, drivetrain, credit); a kind adds its
 * own data (`spec.train`, `spec.creature`, `spec.bike`) and its own modules: the model (render/), the sound (audio/),
 * the camera profile and the spec sheet. What differs between kinds in shared code is read from `KIND_TRAITS` here or
 * dispatched on `kindOf(spec)`, so a new kind is one entry plus its modules, not a branch at every call site.
 */
export type VehicleKind = 'car' | 'bike' | 'tank' | 'jet' | 'train' | 'creature';

type KindKeys = Pick<CarSpec, 'train' | 'creature' | 'bike' | 'tank' | 'jet'>;

/**
 * What a vehicle's headlamps burn, which gives their light its colour: a tungsten filament in halogen (and a
 * train's or a tank's sealed beams), a xenon arc (HID), or white LEDs. A vehicle says its own (`CarSpec.lamp`),
 * else it has its kind's (`KindTraits.lamp`).
 */
export type LampKind = 'halogen' | 'hid' | 'led';
/**
 * The light's colour as the night's picture shows it (its white lies near a xenon lamp's 4300 K, as it did when
 * every vehicle had that one colour): halogen 3200 K is yellow against it, an LED's 5700–6000 K a cold white.
 */
export const LAMP_COLOR: Record<LampKind, string> = { halogen: '#ffd2a0', hid: '#fff1dc', led: '#eaf0ff' };

/**
 * How a body's paint is made (`render/CarModel.ts` `FINISH` has each one's recipe; `vehicle/paints.ts` `PAINT_FINISH`
 * says which a vehicle's swatch is):
 *  - `solid`: a pigment under a clear coat; the coat alone carries the mirror image.
 *  - `metallic`: aluminium flakes in the colour coat under the clear: the colour itself reflects, brighter towards
 *    the light, darker side on.
 *  - `pearl`: mica (interference) platelets in it: a sheen of their own colour over the pigment's (`pearl`).
 *  - `satin`: no clear coat, a soft sheen (a vinyl wrap, a fighter's low-gloss paint).
 *  - `matte`: no clear coat, flat (an army's camouflage paint).
 * A bare metal body is `CarSpec.bareMetal`, not a finish.
 */
export type Finish = 'solid' | 'metallic' | 'pearl' | 'satin' | 'matte';

export const kindOf = (spec: KindKeys): VehicleKind =>
  spec.train ? 'train' : spec.creature ? 'creature' : spec.bike ? 'bike' : spec.tank ? 'tank' : spec.jet ? 'jet' : 'car';

export interface KindTraits {
  /** the kind's tab on the car select */
  label: string;
  /** badge on the car select (the joke entries) */
  badge: string | null;
  /** what the single-ratio note calls it ("…は変速なし") */
  noun: string;
  /**
   * How fast it goes backwards (m/s), where the gearing alone does not say so: an electric motor or the cockroach's one
   * ratio would push it as fast astern as ahead. A motorcycle has no reverse, its rider's feet push it. A train runs
   * alike both ways, a tank's gearbox has its own reverse (`reverseRatio`), a fighter none.
   */
  astern: number;
  /** tailpipe puffs and backfires (an electric car has none either: see `hasExhaust`) */
  exhaust: boolean;
  /** height of the headlamp spotlight above the body origin (m) */
  lampHeight: number;
  /** the headlamps of a vehicle of this kind that does not say its own */
  lamp: LampKind;
  /** the paint of a vehicle of this kind whose swatch is not in `PAINT_FINISH` (and of its procedural stand-in) */
  finish: Finish;
  /**
   * Whether its dipped beam is a road vehicle's passing beam, whose cut-off rises towards the kerb of the course's
   * country (1), or cut level (0): `render/beamPattern.ts`, per light as `BeamLight.kink`.
   */
  kink: 0 | 1;
  /**
   * garage: model scale of the view, yaw off the road (rad), focus behind the root (m), key light height and power,
   * and for a view that puts the vehicle at a given place on the screen (the car select): the height of what is to
   * be seen's middle above the road (m; a bike's with its rider) and the width the picture has to take in (m; a
   * train's is its leading car)
   */
  garage: { scale: number; yaw: number; focusBack: number; lightHeight: number; light: number; middle: number; span: number };
}

export const KIND_TRAITS: Record<VehicleKind, KindTraits> = {
  car: { label: '車', badge: null, noun: 'この車', astern: 16, exhaust: true, lampHeight: 0.75, lamp: 'halogen', finish: 'metallic', kink: 1, garage: { scale: 1, yaw: 0.35, focusBack: 0, lightHeight: 7, light: 70, middle: 0.65, span: 5.2 } },
  // a bike is framed closer (a third of a car's length) and lit lower; its dipped beam is cut level: our choice of
  // 12-17, not the rule (bikes may carry R113's symmetrical passing beam, but also asymmetrical ones, UN R72's HS1
  // lamps or R112's under R53, with the 15° kerb side; a kink leans into the oncoming lane as the bike does): the owner's
  bike: { label: 'バイク', badge: null, noun: 'このバイク', astern: 1.6, exhaust: true, lampHeight: 0.45, lamp: 'halogen', finish: 'solid', kink: 0, garage: { scale: 0.62, yaw: 0.55, focusBack: 0, lightHeight: 5, light: 45, middle: 0.95, span: 3.2 } },
  // a train stands straight along the road and is framed on its leading car (the root is its front bogie); the light
  // sits higher (right above its roof it burnt a white patch into it); railway lamps dim level, they have no kerb side
  train: { label: '電車', badge: 'TRAIN ・ ネタ枠', noun: '電車', astern: Infinity, exhaust: false, lampHeight: 1.1, lamp: 'halogen', finish: 'solid', kink: 0, garage: { scale: 2.6, yaw: 0, focusBack: 7, lightHeight: 16, light: 120, middle: 1.9, span: 22 } },
  // a tank sits higher and wider than a car; its lamps are small convoy lamps on the hull front, dipped as a road
  // vehicle's on the course's roads
  tank: { label: '戦車', badge: 'TANK ・ ネタ枠', noun: 'この戦車', astern: Infinity, exhaust: false, lampHeight: 1.4, lamp: 'halogen', finish: 'matte', kink: 1, garage: { scale: 1.6, yaw: 0.45, focusBack: 0, lightHeight: 10, light: 110, middle: 1.2, span: 8.3 } },
  // a fighter is framed whole (19–23 m long, 13–17 m span); the taxi lamp sits on the nose gear (no road rule: its
  // dipped light is the level cut)
  jet: { label: '戦闘機', badge: 'FIGHTER ・ エドワーズ限定', noun: 'この機体', astern: 0, exhaust: false, lampHeight: 1.6, lamp: 'halogen', finish: 'satin', kink: 0, garage: { scale: 3.8, yaw: 0.6, focusBack: 2, lightHeight: 18, light: 190, middle: 2.6, span: 24 } },
  // (the cockroach: its eyes are a car's lamps in all else, and dip as a car's)
  creature: { label: 'その他', badge: 'CREATURE ・ ネタ枠', noun: 'この乗り物', astern: 6, exhaust: false, lampHeight: 0.75, lamp: 'hid', finish: 'solid', kink: 1, garage: { scale: 1, yaw: 0.35, focusBack: 0, lightHeight: 7, light: 70, middle: 0.4, span: 5.2 } },
};

/** the kinds in the order of the car select's tabs (a tab shows only when the list has a vehicle of its kind) */
export const KIND_ORDER: VehicleKind[] = ['car', 'bike', 'tank', 'jet', 'train', 'creature'];

export const traitsOf = (spec: KindKeys) => KIND_TRAITS[kindOf(spec)];

/** the colour of a vehicle's headlights */
export const lampColorOf = (spec: KindKeys & Pick<CarSpec, 'lamp'>) => LAMP_COLOR[spec.lamp ?? traitsOf(spec).lamp];

/** Puffs, backfires and pops from a tailpipe: engines only (not trains, the cockroach or electric cars). */
export const hasExhaust = (spec: CarSpec) => traitsOf(spec).exhaust && !spec.engine.electric;
