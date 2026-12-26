import { describe, expect, it } from 'vitest';
import { BEAM, GROUND_BACK, mainBeam, packDip } from './beamPattern';
import { HEADLIGHT } from './LightRig';
import { LAMP_BEAM, BEAM_SHAPE, LAMP_CANDELA, LAMP_DECAY, LAMP_LIGHT_DROP } from './lampField';
import { CAR_SPECS, VEHICLE_ORDER } from '../vehicle/carSpecs';
import { KIND_TRAITS, LAMP_COLOR, lampColorOf } from '../vehicle/kinds';
import { COURSES } from '../track/courses';

const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);

describe("the headlights' distribution", () => {
  it('is a main beam: a hot spot wider than high, a wide flood under it, little above', () => {
    const peak = mainBeam(0, 0);
    // the hot spot: about ±10° across, ±4° up and down
    expect(mainBeam(tan(10), 0) / peak).toBeGreaterThan(0.2);
    expect(mainBeam(tan(10), 0) / peak).toBeLessThan(0.45);
    expect(mainBeam(0, tan(-4)) / peak).toBeLessThan(0.4);
    expect(mainBeam(0, tan(4)) / peak).toBeLessThan(mainBeam(0, tan(-4)) / peak);
    // the flood: the verges are in it (a third of its middle at ±30°, something of it still at ±45°), above the horizontal only
    // its last, gone at +12°
    expect(mainBeam(tan(20), tan(-2)) / peak).toBeGreaterThan(0.12);
    expect(mainBeam(tan(30), tan(-2)) / peak).toBeGreaterThan(0.08);
    expect(mainBeam(tan(45), tan(-2)) / peak).toBeGreaterThan(0.02);
    expect(mainBeam(tan(45), tan(-2)) / peak).toBeLessThan(0.05);
    expect(mainBeam(0, tan(9)) / peak).toBeLessThan(0.08);
    expect(mainBeam(0, tan(12)) / peak).toBeLessThan(0.02);
    expect(mainBeam(tan(30), tan(12))).toBeCloseTo(BEAM.stray, 6);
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

  it("dips as a passing beam: level on the oncoming side, rising 15° from an elbow on the axis towards the kerb", () => {
    const peak = mainBeam(0, 0);
    // (Japan: traffic keeps left, the kerb is on the vehicle's left, +x)
    const left = { ...BEAM, kerb: 1 }, right = { ...BEAM, kerb: -1 };
    // the cut alone (the share of the lowered pattern that is left), without the hot spot's shift towards the kerb
    const flat = { ...left, dipAside: 0 }, open = { ...flat, dipAbove: 1 };
    const cut = (x: number, y: number, kink = 1) => (mainBeam(x, y, flat, 1, kink) - BEAM.stray) / (mainBeam(x, y, open, 1, kink) - BEAM.stray);
    const mid = (BEAM.dipCut[0] + BEAM.dipCut[1]) / 2;
    const half = 1 - (1 - BEAM.dipAbove) / 2;
    // the oncoming side and the elbow are the level cut, to the bit
    for (const x of [0, -0.01, -tan(3.43), -tan(10), -tan(25)]) for (const y of [-0.05, 0, mid, tan(1), tan(3)]) expect(mainBeam(x, y, flat, 1, 1)).toBe(mainBeam(x, y, flat, 1, 0));
    expect(cut(-tan(5), mid, 1)).toBeCloseTo(half, 6);
    // on the kerb side the cut's middle rises by tan 15° of the way out, up to `kinkTop` over the level part
    expect(BEAM.kinkSlope).toBeCloseTo(tan(15), 9);
    for (const deg of [0.5, 2, 4]) expect(cut(tan(deg), mid + tan(deg) * BEAM.kinkSlope)).toBeCloseTo(half, 6);
    for (const deg of [8, 15, 25]) expect(cut(tan(deg), mid + BEAM.kinkTop)).toBeCloseTo(half, 6);
    // (about a degree over the horizontal from a car's lamps, aimed at the road 40 m ahead: under R112's glare zone III)
    const horizon = Math.atan(0.65 / BEAM.meet);
    const topOver = Math.atan(mid + BEAM.kinkTop) - horizon;
    expect((topOver * 180) / Math.PI).toBeGreaterThan(0.6);
    expect((topOver * 180) / Math.PI).toBeLessThan(1.5);
    // mirrored where traffic keeps right, to the bit; and nothing of it on main beam, for a level kind, or with the kink off
    for (const x of [0.03, 0.1, 0.3]) for (const y of [0, 0.01, 0.02, 0.05]) {
      expect(mainBeam(-x, y, right, 1, 1)).toBe(mainBeam(x, y, left, 1, 1));
      expect(mainBeam(x, y, left, 0, 1)).toBe(mainBeam(x, y, left, 0, 0));
      expect(mainBeam(x, y, { ...left, kink: 0 }, 1, 1)).toBe(mainBeam(x, y, left, 1, 0));
    }
    // the dipped hot spot lies towards the kerb
    const across = (b: typeof BEAM) => {
      let best = -1, at = 0;
      for (let x = -0.1; x <= 0.1; x += 0.0005) {
        const v = mainBeam(x, -BEAM.dipDrop, b, 1, 1);
        if (v > best) [best, at] = [v, x];
      }
      return at;
    };
    expect(across(left)).toBeCloseTo(BEAM.dipAside, 3);
    expect(across(right)).toBeCloseTo(-BEAM.dipAside, 3);
    // From a car's lamps (0.65 m, aimed 40 m ahead), dipped: a delineator 0.9 m high, 4 m out on the kerb side, 40 m
    // ahead is in the light; the same post on the oncoming side, and an oncoming driver's eyes (1.2 m, 3.5 m out,
    // 50 m), stay over the cut (R112's B50L: at most 350 cd against a hot spot of 10 000 and more)
    const aim = 0.65 / BEAM.meet;
    const seen = (out: number, h: number, d: number, kink = 1) => (BEAM.dipLevel * mainBeam(out / d, (h - 0.65) / d + aim, left, 1, kink)) / peak;
    expect(seen(4, 0.9, 40)).toBeGreaterThan(0.15);
    expect(seen(4, 0.9, 40)).toBeGreaterThan(10 * seen(4, 0.9, 40, 0));
    expect(seen(-4, 0.9, 40)).toBeLessThan(0.03);
    expect(seen(-3.5, 1.2, 50)).toBeLessThan(0.03);
    expect(seen(-3.5, 1.2, 50)).toBeLessThan(seen(-3.5, 1.2, 50, 0));
    // (one number for the slots that carry both)
    expect([packDip(0, 0), packDip(1, 0), packDip(0, 1), packDip(0.25, 1)]).toEqual([0, 1, 2, 2.25]);
  });

  it("kinks for the road vehicles, by the course's country", () => {
    expect([KIND_TRAITS.car.kink, KIND_TRAITS.tank.kink, KIND_TRAITS.creature.kink]).toEqual([1, 1, 1]);
    expect([KIND_TRAITS.bike.kink, KIND_TRAITS.train.kink, KIND_TRAITS.jet.kink]).toEqual([0, 0, 0]);
    // (by the country each course lies in: Japan keeps left, Germany and the United States right)
    const keeps = Object.fromEntries(Object.entries(COURSES).map(([id, c]) => [id, c.keeps]));
    expect(keeps).toEqual({ 'oboro-downhill': 'left', 'kirifuri-lakeside': 'left', 'tenrou-skyline': 'left', autobahn: 'right', edwards: 'right', shinjuku: 'left' });
  });

  it("lights the road 15–25 m ahead as a street lamp's pool does, and falls with the square of the distance", () => {
    // what the road returns towards a camera near the lamps: the light square to the beam × (its cosine + the grain's
    // share), from a car's lamps (`near`: `CarVisual`'s NEAR_FIELD)
    const road = (d: number, h = 0.65, near = 15) => {
      const y = (h / BEAM.meet - h / d) / (1 + (h / BEAM.meet) * (h / d));
      // (the hot spot's near field and the flood's own: `BeamLightNode`)
      const hot = mainBeam(0, y, { ...BEAM, flood: 0, stray: 0 }), rest = mainBeam(0, y) - hot, wide = Math.min(near, BEAM.floodNear);
      const e = HEADLIGHT.intensity * (hot / (d * d + near * near) + rest / (d * d + wide * wide));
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
    // and it is there from the bumper on: 3 m before the lamps at least half of what it is at 8 m, brightest between 4 and 12 m
    expect(road(3) / road(8)).toBeGreaterThan(0.4);
    const far = [3, 4, 5, 6, 8, 10, 12, 15, 20, 30], best = far.reduce((a, b) => (road(b) > road(a) ? b : a));
    expect(best).toBeGreaterThanOrEqual(4);
    expect(best).toBeLessThanOrEqual(12);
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
