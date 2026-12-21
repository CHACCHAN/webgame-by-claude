import { describe, expect, it } from 'vitest';
import { PRESETS } from './Environment';
import { airDensity, airProfile, transmission } from './atmosphere';

describe('aerial perspective', () => {
  it('keeps the road ahead readable and separates ridges in the valley from higher ones', () => {
    for (const p of Object.values(PRESETS)) {
      const a = airProfile(p, 320);
      expect(transmission(0, 320, a)).toBe(1);
      expect(transmission(100, 320, a)).toBeGreaterThan(0.94);
      expect(transmission(350, 320, a)).toBeLessThan(transmission(100, 320, a));
      expect(transmission(700, 500, a)).toBeGreaterThan(transmission(700, 100, a));
      expect(airDensity(320, a)).toBe(1);
      expect(airDensity(10000, a)).toBeGreaterThan(0.5);
      expect(airDensity(-10000, a)).toBeLessThan(1.5);
    }
  });
  it('closes the view in rain, including distant additive lights', () => {
    const a = airProfile(PRESETS.rain, 0);
    expect(transmission(500, 0, a)).toBeGreaterThan(0.2);
    expect(transmission(500, 0, a)).toBeLessThan(0.35);
    expect(transmission(1000, 0, a)).toBeLessThan(0.02);
    expect(transmission(2500, 0, a)).toBeLessThan(1e-10);
  });
});
