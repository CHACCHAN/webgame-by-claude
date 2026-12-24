import { describe, expect, it } from 'vitest';
import { FRAMES, cutOf, fileName, stops, unit } from './frame';

describe('a photograph\'s frame', () => {
  it('is the largest of its shape in the middle of the picture', () => {
    expect(cutOf(1920, 1080, null)).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
    expect(cutOf(1920, 1080, 1)).toEqual({ x: 420, y: 0, w: 1080, h: 1080 });
    expect(cutOf(1920, 1080, 2.39)).toEqual({ x: 0, y: 138, w: 1920, h: 803 });
    for (const [w, h] of [[1920, 1080], [2532, 1170], [1040, 480], [3440, 1440], [1200, 1600]]) for (const { ratio } of FRAMES) {
      const c = cutOf(w, h, ratio);
      expect(c.x >= 0 && c.y >= 0 && c.x + c.w <= w && c.y + c.h <= h).toBe(true);
      // (it touches two opposite sides of the picture)
      expect(c.w === w || c.h === h).toBe(true);
      if (ratio) expect(Math.abs(c.w / c.h / ratio - 1)).toBeLessThan(0.003);
    }
  });

  it('has lettering that fits a narrow one', () => {
    expect(unit({ w: 1920, h: 1080 })).toBeCloseTo(10.8);
    expect(unit({ w: 864, h: 1080 })).toBeCloseTo(6.48);
  });

  it('is named by when it was taken', () => {
    expect(fileName(new Date(2026, 11, 4, 7, 5, 9))).toBe('touge-nocturne-20261204-070509.jpg');
  });

  it('gives the exposure as a camera does', () => {
    expect([-5, -1, 0, 1, 2, 3].map((k) => stops(k / 3))).toEqual(['−1.7', '−0.3', '0', '+0.3', '+0.7', '+1.0']);
  });
});
