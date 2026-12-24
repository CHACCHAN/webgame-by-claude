import { describe, expect, it } from 'vitest';
import { eased, grab, notched, quadrant, steps } from './levers';

describe('a pedal under a finger', () => {
  it('is all the way down where it was pressed, and eases off as the finger slides up', () => {
    expect(eased(0, 200)).toBe(1);
    // (a thumb’s wandering, and a slide down, mean nothing)
    expect(eased(28, 200)).toBe(1);
    expect(eased(-80, 200)).toBe(1);
    expect(eased(78, 200)).toBeCloseTo(0.5, 9);
    // still held: never quite nothing
    expect(eased(500, 200)).toBe(0.1);
    // the same share of any pedal
    expect(eased(28 + 25, 100)).toBeCloseTo(eased(28 + 50, 200), 9);
  });
});

describe('a lever under a finger', () => {
  const K = { power: 5, brake: 8, service: 0.84 };

  it('stands in every notch of the controller, each found again at its own place', () => {
    const all = steps(K), way = notched(all, (n) => (n + 9) / 14);
    expect(all).toEqual([-9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]);
    for (const n of all) {
      expect(way.read(way.place(n))).toBe(n);
      expect(way.read(way.place(n) + 0.03)).toBe(n);
    }
    expect(way.read(-3)).toBe(-9);
    expect(way.read(4)).toBe(5);
  });

  it('a fighter’s throttle holds at the stop at military power until it is pushed past it', () => {
    // (pushed forward = up: idle at the foot of the drawing)
    const way = quadrant(0.8, 0.3, 0.1, 0.85);
    expect(way.read(0.8)).toBe(0);
    expect(way.read(1)).toBe(0);
    expect(way.read(0.1)).toBe(1);
    expect(way.read(0)).toBe(1);
    for (const u of [0.33, 0.3, 0.27]) expect(way.read(u)).toBeCloseTo(0.85, 9);
    expect(way.read(0.345)).toBeLessThan(0.85);
    expect(way.read(0.255)).toBeGreaterThan(0.85);
    expect(way.place(0)).toBeCloseTo(0.8, 9);
    expect(way.place(0.85)).toBeCloseTo(0.3, 9);
    expect(way.place(1)).toBeCloseTo(0.1, 9);
    // rising all the way
    let was = -1;
    for (let u = 0.82; u > 0.08; u -= 0.01) {
      expect(way.read(u)).toBeGreaterThanOrEqual(was);
      was = way.read(u);
    }
  });

  it('is taken along by its grip without a jump, and comes to a finger put beside it', () => {
    const way = notched(steps(K), (n) => (n + 9) / 14);
    const at = way.place(0);
    // on the grip, off its middle: the finger’s distance is kept
    const off = grab(way, 0, at + 0.06);
    expect(way.read(at + 0.06 - off)).toBe(0);
    expect(way.read(way.place(3) + 0.06 - off)).toBe(3);
    // far from it: the notch under the finger
    expect(grab(way, 0, way.place(-6))).toBe(0);
    // a grip drawn to one side of the place
    expect(grab(way, 0, at - 0.2, [-0.3, -0.1])).toBeCloseTo(-0.2, 9);
    expect(grab(way, 0, at + 0.05, [-0.3, -0.1])).toBe(0);
  });
});
