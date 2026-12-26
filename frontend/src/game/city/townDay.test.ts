import { describe, expect, it } from 'vitest';
import { whiten } from './TownLight';
import { clearance } from './light';
import { burns } from './signs';

describe('the light in the streets', () => {
  it('takes only as much of the sky’s colour out as is too much for a street in the shade', () => {
    const grey = [1.03, 1, 0.95], through = (c: number[]) => {
      const w = whiten(c), y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      return c.map((v, i) => v * (1 - w) + grey[i] * w * y);
    };
    const navy = through([0.3, 0.5, 0.9]), pale = [1, 1.02, 1.08];
    expect(navy[2] / navy[0]).toBeCloseTo(1.12, 5);
    expect(through(pale)).toEqual(pale);
  });

  it('has a few signs that burn out, many that are about alike, and some that are off', () => {
    const n = 200, all = Array.from({ length: n * n }, (_, i) => burns(((i % n) + 0.5) / n, (Math.floor(i / n) + 0.5) / n)), share = (f: (v: number) => boolean) => all.filter(f).length / all.length;
    expect(share((v) => v === 0)).toBeCloseTo(0.14, 2);
    // (the lights went up by a sixth with street's round 2, 0.55 … 2.2 to 0.65 … 2.5: so did these bounds, the shares are the same)
    expect(share((v) => v > 1.75)).toBeGreaterThan(0.05);
    expect(share((v) => v > 1.75)).toBeLessThan(0.12);
    expect(share((v) => v >= 0.65 && v < 0.95)).toBeGreaterThan(0.33);
  });

  it('knows how far every place is from the next house', () => {
    const wide = 40, built = new Uint8Array(wide * wide);
    for (let i = 0; i < 9; i++) built[(i * 577 + 91) % built.length] = 1;
    const d = clearance(built, wide);
    for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) {
      let least = 15;
      for (let c = 0; c < wide; c++) for (let a = 0; a < wide; a++) if (built[c * wide + a]) least = Math.min(least, Math.max(Math.abs(a - i), Math.abs(c - j)));
      expect(d[j * wide + i]).toBe(least);
    }
  });
});
