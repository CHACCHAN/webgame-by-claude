import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PICTURES, bendTo } from './skyPhoto';

describe('the photographed skies', () => {
  it('are there', () => {
    for (const { file } of Object.values(PICTURES)) expect(existsSync(`public${file}`), file).toBe(true);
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
});
