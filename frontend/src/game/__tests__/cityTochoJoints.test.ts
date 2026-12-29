import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TOWN } from '../city/traffic/fleet';
import { BACK, SPOT } from '../city/traffic/schedule';
import { Traffic, type Ground } from '../city/traffic/Traffic';

// A 9 m/s vehicle has its front axle on a bridge joint the instant it
// appears. The centre's ground raster is still that of the street below.
// Traffic measures the front before it sees the road under the rear axle.
const build = { nose: 2, front: 1.15, rear: -1.25, track: .735, radius: .32, height: 1.8 };
function arrive(y0: number, y1: number, under = 0, deck = true, approaching = false) {
  const ground: Ground = {
    kindAt: () => 0,
    heightAt: () => 33,
    surface: (_x, _z, from) => deck && from >= 40 ? 40 : 33,
  };
  const t = new Traffic(ground, [TOWN[0]], [build], []);
  const born = new Float64Array(1 + BACK * SPOT).fill(NaN);
  born[0] = 1;
  born.set([7, 0, -8, 0, 1, 9, y0, under], 1 + (BACK - 1) * SPOT);
  const cars = Float64Array.of(1, 0, approaching ? 14 : 16, 9, 0, approaching ? -1 : 1, 0, 1, 9, y1, under, 0);
  t.feed({ t: 1, epoch: 0, cars, born, lines: new Float64Array() });
  if (approaching) t.feed({ t: 2, epoch: 0, cars: Float64Array.of(1, 0, 23, 9, 0, 8, 0, 1, 9, 40, 0, 0), born: new Float64Array(), lines: new Float64Array() });
  t.update(approaching ? 1 + 2 / 9 : 1, 1 / 60, new Vector3(0, 42, -8), []);
  expect(t.shown).toHaveLength(1);
  return t.shown[0];
}

describe('traffic first seen on a bridge joint', () => {
  it('starts on the upper road when the previous place is on the bridge', () => {
    const c = arrive(40, NaN);
    expect(c.y).toBeCloseTo(40, 5);
    expect(c.pitch).toBeCloseTo(0, 5);
  });
  it('uses the next place on the same line in the other direction', () => {
    expect(arrive(NaN, NaN, 0, true, true).y).toBeCloseTo(40, 5);
  });
  it('stays beneath the same bridge on an ordinary street', () => {
    expect(arrive(NaN, NaN).y).toBeCloseTo(33, 5);
  });
  it('uses the hint only to look for a deck, never to invent a missing one', () => {
    expect(arrive(40, NaN, 0, false).y).toBeCloseTo(33, 5);
  });
  it('does not use a tunnel as a bridge hint', () => {
    expect(arrive(40, NaN, 1).y).toBeCloseTo(33, 5);
  });
});
