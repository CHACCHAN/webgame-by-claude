import { describe, expect, it } from 'vitest';
import { angleOf, arc, askOf, curve, ground, intake, marks, notchName, notchOf, places, segments, valueAt, type Notches, type Scale } from './scale';

const EVEN: Scale = [[0, -120], [180, 120]];
const BENT: Scale = [[0, -123], [3, -86], [10, 123]];

describe('a dial', () => {
  it('needle angle and value are each other’s inverse, on even and uneven scales, whichever way they run', () => {
    for (const s of [EVEN, BENT, [[0, 100], [5, -40]] as Scale]) {
      const [lo, hi] = [s[0][0], s[s.length - 1][0]];
      for (let k = 0; k <= 20; k++) {
        const v = lo + ((hi - lo) * k) / 20;
        expect(valueAt(s, angleOf(s, v))).toBeCloseTo(v, 9);
      }
    }
    expect(angleOf(EVEN, 90)).toBe(0);
    expect(angleOf(BENT, 1.5)).toBeCloseTo(-104.5, 9);
  });

  it('the needle stays at its stop past the end of the scale, a little beyond the last figure', () => {
    expect(angleOf(EVEN, 400)).toBe(120);
    expect(angleOf(EVEN, 400, 6)).toBe(126);
    expect(angleOf(EVEN, 183, 6)).toBeCloseTo(124, 9);
    expect(angleOf(EVEN, -50, 6)).toBe(-126);
    expect(valueAt(EVEN, 200)).toBe(180);
  });

  it('marks stand on whole steps, both ends included, without adding up rounding errors', () => {
    expect(marks(EVEN, 20).map((m) => m.v)).toEqual([0, 20, 40, 60, 80, 100, 120, 140, 160, 180]);
    const fine = marks([[-1, 0], [2, 300]], 0.1);
    expect(fine).toHaveLength(31);
    expect(fine[30]).toEqual({ v: 2, deg: 300 });
    expect(marks(EVEN, 20, 100).map((m) => m.v)).toEqual([100, 120, 140, 160, 180]);
  });

  it('an arc takes the long way round past half a turn', () => {
    expect(arc(0, 0, 10, 0, 90)).toBe('M0,-10 A10,10 0 0 1 10,0');
    expect(arc(0, 0, 10, 0, 270)).toMatch(/ 1 1 -10,0$/);
  });

  it('a boost gauge shows a vacuum on a closed throttle, nothing on an open one, then the turbo', () => {
    expect(intake(0, 0, 1)).toBeCloseTo(-0.62, 9);
    expect(intake(1, 0, 1)).toBeCloseTo(0, 9);
    expect(intake(1, 1, 0.8)).toBeCloseTo(0.8, 9);
    expect(intake(1, 0.5, 0.8)).toBeCloseTo(0.4, 9);
  });
});

describe('a train’s lever', () => {
  const ONE: Notches = { power: 5, brake: 8, service: 0.84 };

  it('every notch asks for something that gives the same notch back', () => {
    for (const k of [ONE, { power: 13, brake: 7, service: 0.77 }, { power: 4, brake: 7, service: 0.9 }])
      for (let n = -k.brake - 1; n <= k.power; n++) {
        const { throttle, brake } = askOf(n, k);
        expect(notchOf(throttle, brake, false, k)).toBe(n);
        expect(throttle * brake).toBe(0);
      }
  });

  it('the keys’ full brake is the emergency notch, a full service brake is less than it', () => {
    expect(notchOf(0, 1, false, ONE)).toBe(-9);
    expect(notchOf(0, 0, true, ONE)).toBe(-9);
    expect(askOf(-8, ONE)).toEqual({ throttle: 0, brake: 0.84 });
    expect(askOf(-9, ONE)).toEqual({ throttle: 0, brake: 1 });
  });

  it('the brake takes the lever out of the power side', () => {
    expect(notchOf(1, 0.1, false, ONE)).toBe(-1);
    expect(notchOf(1, 0, false, ONE)).toBe(5);
    expect(notchOf(0.01, 0.01, false, ONE)).toBe(0);
  });

  it('is named as on its plate', () => {
    expect([-9, -8, -1, 0, 1, 5].map((n) => notchName(n, ONE))).toEqual(['EB', 'B8', 'B1', 'N', 'P1', 'P5']);
  });
});

describe('what goes on with the drive', () => {
  it('a curve takes a value every quarter of a second, stands in the pause and begins anew with a new drive', () => {
    const take = curve(4);
    const run = (from: number, to: number, v: number) => {
      let last: readonly number[] = [];
      for (let t = from; t < to - 1e-9; t += 1 / 60) last = take(t, v) ?? last;
      return [...last];
    };
    expect(run(0, 0.9, 0.5)).toEqual([0.5, 0.5, 0.5, 0.5]);
    // (paused: the drive's clock stands, frames go on)
    for (let i = 0; i < 100; i++) expect(take(0.9, 0.9)).toBeNull();
    expect(run(1.1, 1.6, 1)).toEqual([0.5, 0.5, 1, 1]);
    expect(run(0, 0.1, 0)).toEqual([0]);
  });

  it('the ground runs under the legs while time goes by, not in the pause, nor back at a new start', () => {
    const run = ground();
    for (let t = 0; t <= 1; t += 1 / 60) run(t, 25);
    const there = run(1, 25);
    expect(there).toBeCloseTo(74 * 5, 0);
    for (let i = 0; i < 100; i++) expect(run(1, 25)).toBe(there);
    expect(run(0, 25)).toBe(there);
    expect(run(1 / 60, 25)).toBeGreaterThan(there);
  });
});

describe('figures', () => {
  it('fill their places from the right; a drum shows its noughts', () => {
    expect(places(7, 3)).toEqual([null, null, 7]);
    expect(places(0, 3)).toEqual([null, null, 0]);
    expect(places(105, 3)).toEqual([1, 0, 5]);
    expect(places(7, 4, true)).toEqual([0, 0, 0, 7]);
    expect(places(12345, 3)).toEqual([9, 9, 9]);
  });

  it('light the segments the figure has', () => {
    const count = (ch: string) => (segments(ch, 10, 18, 2).match(/M/g) ?? []).length;
    expect([...'0123456789'].map(count)).toEqual([6, 2, 5, 5, 4, 5, 6, 3, 7, 6]);
    expect(count(' ')).toBe(0);
  });
});
