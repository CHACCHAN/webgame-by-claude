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

// A few seconds of the same straight line, with the slope and bridge
// varied independently of the timetable and wheel geometry.
function straight(ground: Ground, z: number, v: number) {
  const t = new Traffic(ground, [TOWN[0]], [build], []);
  const born = new Float64Array(1 + BACK * SPOT).fill(NaN);
  born[0] = 1;
  born.set([9, 0, z - v, 0, 1, v, NaN, 0], 1 + (BACK - 1) * SPOT);
  for (let i = 0; i <= 3; i++) {
    const cars = Float64Array.of(1, 0, 9 + (i + 1) * v, v, 0, z + i * v, 0, 1, v, NaN, 0, 0);
    t.feed({ t: i + 1, epoch: 0, cars, born: i ? new Float64Array() : born, lines: new Float64Array() });
  }
  return t;
}

describe('traffic crossing a bridge joint or passing underneath', () => {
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
  it('keeps looking under the deck when the street beyond it climbs', () => {
    // The steep end of a ramp is visible 15 m ahead. Re-reading the
    // four wheels next frame must start down here, under the crossing.
    const rise = (z: number) => 33 + .15 * Math.max(0, z - 1.5);
    const ground: Ground = {
      kindAt: () => 0,
      heightAt: (_, z) => rise(z),
      surface: (_, z, from) => z >= -6 && z <= 1.5 && from >= 36.5 ? 36.5 : rise(z),
    };
    const t = straight(ground, 0, 9);
    const eye = new Vector3(0, 35, -8);
    for (let i = 0; i <= 16; i++) {
      t.update(1 + i / 120, 1 / 120, eye, []);
      const c = t.shown[0];
      expect(c.y).toBeCloseTo(33, 4);
      expect(c.pitch).toBeCloseTo(0, 4);
      expect(c.lay[4]).toBeCloseTo(rise(15 + 9 * i / 120), 4);
    }
  });
  it('starts under a crossing after missing a second on the descent', () => {
    const drop = (z: number) => 33 + .15 * Math.max(0, -4.5 - z);
    const ground: Ground = {
      kindAt: () => 0,
      heightAt: (_, z) => drop(z),
      surface: (_, z, from) => z >= -4.5 && z <= 4.5 && from >= 36.5 ? 36.5 : drop(z),
    };
    const t = straight(ground, -16, 16);
    const eye = new Vector3(0, 35, -8);
    t.update(1, .05, eye, []);
    expect(t.shown[0].y).toBeCloseTo(drop(-18), 4);
    t.update(2, .05, eye, []);
    expect(t.shown[0].y).toBeCloseTo(33, 4);
    expect(t.shown[0].pitch).toBeCloseTo(0, 4);
  });
});
