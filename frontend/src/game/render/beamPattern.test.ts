import { describe, expect, it } from 'vitest';
import { BEAM, GROUND_BACK, mainBeam } from './beamPattern';
import { HEADLIGHT } from './LightRig';
import { LAMP_BEAM, BEAM_SHAPE, LAMP_CANDELA, LAMP_DECAY, LAMP_LIGHT_DROP } from './lampField';
import { CAR_SPECS, VEHICLE_ORDER } from '../vehicle/carSpecs';
import { LAMP_COLOR, lampColorOf } from '../vehicle/kinds';

const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);

describe("the headlights' distribution", () => {
  it('is a main beam: a hot spot wider than high, a wide flood under it, little above', () => {
    const peak = mainBeam(0, 0);
    // the hot spot: about ±10° across, ±4° up and down
    expect(mainBeam(tan(10), 0) / peak).toBeGreaterThan(0.2);
    expect(mainBeam(tan(10), 0) / peak).toBeLessThan(0.45);
    expect(mainBeam(0, tan(-4)) / peak).toBeLessThan(0.4);
    expect(mainBeam(0, tan(4)) / peak).toBeLessThan(mainBeam(0, tan(-4)) / peak);
    // the flood: at ±20° a third of what it is in the middle, its last at ±30°, gone above +8°
    expect(mainBeam(tan(20), tan(-2)) / peak).toBeGreaterThan(0.06);
    expect(mainBeam(tan(30), tan(-2)) / peak).toBeGreaterThan(0.02);
    expect(mainBeam(0, tan(9)) / peak).toBeLessThan(0.02);
    expect(mainBeam(tan(30), tan(9))).toBeCloseTo(BEAM.stray, 6);
    // no cut-off on main beam: half the hot spot is above the axis
    expect(mainBeam(0, tan(1)) / peak).toBeGreaterThan(0.8);
  });

  it('dips: cut off just above the axis, the hot spot lower, weaker lamps', () => {
    const peak = mainBeam(0, 0);
    const dipped = (x: number, y: number) => (BEAM.dipLevel * mainBeam(x, y, BEAM, 1)) / peak;
    // above the cut-off (a car's axis lies 0.9° under the horizontal): what is left for signs, nothing for the car ahead's boot and window
    expect(dipped(0, tan(1))).toBeLessThan(0.05);
    expect(dipped(0, tan(3))).toBeLessThan(0.03);
    // under it the road keeps its light: 40 % of the main beam's and more from 10 to 30 m ahead (1.9°–0.3° under the axis)
    for (const down of [-1.9, -1, -0.3]) {
      expect(dipped(0, tan(down))).toBeGreaterThan(0.4 * (mainBeam(0, tan(down)) / peak));
      expect(dipped(0, tan(down))).toBeLessThan(mainBeam(0, tan(down)) / peak);
    }
    // half-way is between the two, and no dip is the main beam
    const half = mainBeam(0, tan(1), BEAM, 0.5);
    expect(half).toBeLessThan(mainBeam(0, tan(1)));
    expect(half).toBeGreaterThan(mainBeam(0, tan(1), BEAM, 1));
    expect(mainBeam(0.1, -0.02, BEAM, 0)).toBe(mainBeam(0.1, -0.02));
  });

  it("lights the road 15–25 m ahead as a street lamp's pool does, and falls with the square of the distance", () => {
    // what the road returns towards a camera near the lamps: the light square to the beam × (its cosine + the grain's
    // share), from a car's lamps (`near`: `CarVisual`'s NEAR_FIELD)
    const road = (d: number, h = 0.65, near = 15) => {
      const y = (h / BEAM.meet - h / d) / (1 + (h / BEAM.meet) * (h / d));
      const e = (HEADLIGHT.intensity * mainBeam(0, y)) / (d * d + near * near);
      const cos = h / Math.hypot(h, d);
      return e * (cos + GROUND_BACK.asphalt * (1 - cos));
    };
    // a lamp 8 m up, seen from `r` m beside its foot: its pool and its light to all sides (`lampFieldNode.ts`)
    const lamp = (r: number, up = 8) => {
      const d2 = up * up + r * r, cos = up / Math.sqrt(d2);
      const to = Math.hypot(up - LAMP_LIGHT_DROP, r);
      return (LAMP_BEAM * cos * cos * cos * BEAM_SHAPE) / (d2 + 4) + (LAMP_CANDELA / to ** LAMP_DECAY) * ((up - LAMP_LIGHT_DROP) / to);
    };
    expect(HEADLIGHT.decay).toBe(2);
    // (as the pool between 3 m and 10 m from the lamp's foot)
    for (const d of [15, 20, 25]) {
      expect(road(d)).toBeGreaterThan(lamp(10));
      expect(road(d)).toBeLessThan(lamp(3));
    }
    // nearer than that it does not burn out (under the lamp itself the pool is 14–20), and it reaches 100 m
    expect(Math.max(...[3, 5, 8, 10, 12].map((d) => road(d)))).toBeLessThan(lamp(0));
    expect(road(100) / road(50)).toBeGreaterThan(0.2);
    expect(HEADLIGHT.distance).toBeGreaterThanOrEqual(200);
    // a wet road gives less back, the painted lines more than the asphalt, wet or dry
    expect(BEAM.backWet).toBeLessThan(1);
    expect(BEAM.line).toBeGreaterThan(GROUND_BACK.asphalt);
    expect(BEAM.line * BEAM.lineWet).toBeGreaterThan(GROUND_BACK.asphalt * BEAM.backWet);
  });
});

describe('lamp colours', () => {
  it("come from the vehicle's data: filament lamps yellow, xenon the old white, LEDs cold", () => {
    const warmth = (hex: string) => parseInt(hex.slice(1, 3), 16) - parseInt(hex.slice(5, 7), 16);
    expect(warmth(LAMP_COLOR.halogen)).toBeGreaterThan(warmth(LAMP_COLOR.hid));
    expect(warmth(LAMP_COLOR.hid)).toBeGreaterThan(warmth(LAMP_COLOR.led));
    expect(LAMP_COLOR.hid).toBe(HEADLIGHT.color);
    expect(lampColorOf(CAR_SPECS.hayate)).toBe(LAMP_COLOR.halogen);
    expect(lampColorOf(CAR_SPECS.r34)).toBe(LAMP_COLOR.hid);
    for (const id of ['cybertruck', 'u9', 'su7', 'ninjah2', 'e235', 'l0'] as const) expect(lampColorOf(CAR_SPECS[id]), id).toBe(LAMP_COLOR.led);
    for (const id of VEHICLE_ORDER) expect(Object.values(LAMP_COLOR), id).toContain(lampColorOf(CAR_SPECS[id]));
  });
});
