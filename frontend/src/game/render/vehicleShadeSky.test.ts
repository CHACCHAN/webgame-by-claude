import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SKY_LEAST, skyShade } from './vehicleShade';

describe('continuous ground shade from the sky', () => {
  const h = new Vector3(0.89, 0.41, 2.30);
  it('meets the underside at half occlusion all around a rounded corner', () => {
    for (const r of [0.1, 0.3, 0.7]) for (let i = 0; i <= 24; i++) {
      const a = i * Math.PI / 48;
      for (const d of [-1e-7, 1e-7]) {
        const p = new Vector3(h.x - r + (r + d) * Math.cos(a), -h.y, h.z - r + (r + d) * Math.sin(a));
        expect(skyShade(p, h, r)).toBeCloseTo(0.5, 5);
      }
    }
  });

  it('blends the long and short walls across the diagonal and fades before culling', () => {
    for (const distance of [0.25, 0.6, 1.5, 2.9]) {
      const p = new Vector3(h.x + distance - 1e-6, -h.y, h.z + distance);
      const a = skyShade(p, h);
      p.x += 2e-6;
      expect(skyShade(p, h)).toBeCloseTo(a, 5);
    }
    expect(skyShade(new Vector3(h.x + 3.5 - 1e-5, -h.y, 0), h)).toBeLessThan(1e-7);
    expect(skyShade(new Vector3(0, -h.y - 1.5 + 1e-5, 0), h)).toBeLessThan(1e-7);
    expect(skyShade(new Vector3(0, -h.y, 0), h)).toBeCloseTo(1 - SKY_LEAST, 5);
    // (half a metre in under a sill that stands 15 cm over the road: next to nothing of the sky; under a motorcycle there is some)
    expect(skyShade(new Vector3(h.x - 0.5, -h.y - 0.15, 0), h)).toBeGreaterThan(0.95);
    expect(skyShade(new Vector3(0, -h.y - 0.15, 0), new Vector3(0.36, 0.5, 1))).toBeCloseTo(0.6, 5);
    expect(skyShade(new Vector3(h.x + 0.5, -h.y, 0), h, 0)).toBeGreaterThan(0.1);
  });
});
