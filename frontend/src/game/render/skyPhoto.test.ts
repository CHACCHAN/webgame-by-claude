import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SKY, photoAir } from './sky';
import { PICTURES, bendTo, skyFile } from './skyPhoto';

describe('the photographed skies', () => {
  it('are there', () => {
    for (const { file } of Object.values(PICTURES)) expect(existsSync(`public${skyFile(file)}`), file).toBe(true);
  });

  it('have their sun where the course has its own', () => {
    for (const [name, { sun }] of Object.entries(PICTURES)) for (const up of name.startsWith('moonlit') ? [27, 30, 33] : [8.6, 9.2, 26]) {
      const power = bendTo(sun, Math.sin((up * Math.PI) / 180));
      // (tools/sky-photo.py puts the elevation e into the row (e / 90) ^ 0.7)
      expect((up / 90) ** power).toBeCloseTo((sun / 90) ** 0.7, 6);
      expect(power).toBeGreaterThan(0.3);
      expect(power).toBeLessThan(1.6);
    }
  });

  it('give the haze over the land their own colour, by day only', () => {
    const { air } = PICTURES.fleece;
    photoAir(air);
    expect(SKY.airy.value).toBe(1);
    expect(SKY.horizonAway.value.toArray()).toEqual([...air.away]);
    // (blue away from the sun; towards it golden under a low sun, white under the fleece's high one, and always far less blue)
    for (const p of [PICTURES.cumulus, PICTURES.fleece, PICTURES.cirrus]) {
      expect(p.air.away[2]).toBeGreaterThan(p.air.away[0]);
      expect(p.air.toward[0] / p.air.toward[2]).toBeGreaterThan((1.4 * p.air.away[0]) / p.air.away[2]);
      if (p.sun < 10) expect(p.air.toward[0]).toBeGreaterThan(p.air.toward[2]);
    }
    for (const p of [PICTURES.moonlitCumulus, PICTURES.moonlitFleece]) expect(p).not.toHaveProperty('air');
    photoAir(null);
    expect(SKY.airy.value).toBe(0);
  });
});
