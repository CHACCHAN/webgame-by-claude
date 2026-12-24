import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HUES, seatClass, seatHue, seatShape } from '../marks';
import { about, metres } from '../units';

describe('the marks of a town of 24', () => {
  it('are all different, and each is drawn', () => {
    const seats = Array.from({ length: 24 }, (_, k) => seatClass(k));
    expect(new Set(seats).size).toBe(24);
    const css = readFileSync(new URL('../../theme/roam.css', import.meta.url), 'utf8'), tokens = readFileSync(new URL('../../theme/tokens.css', import.meta.url), 'utf8');
    for (let k = 0; k < HUES; k++) expect(tokens, `--c-seat-${k}`).toContain(`--c-seat-${k}:`);
    for (const s of new Set(Array.from({ length: 24 }, (_, k) => seatShape(k)))) expect(css, s).toMatch(new RegExp(`\\.seat\\.${s}|\\.${s}\\b`));
  });

  it('take any number for a seat', () => {
    expect(seatHue(-1)).toBeGreaterThanOrEqual(0);
    expect(seatClass(31)).toMatch(/^seat h\d (lozenge|disc|wedge)$/);
  });
});

describe('lengths and times', () => {
  it('are as exact as one can use them while driving', () => {
    expect([-3, 42, 98, 104, 847, 994, 995, 2449, 9949, 12_340].map(metres)).toEqual(['0 m', '40 m', '100 m', '100 m', '850 m', '990 m', '1.0 km', '2.4 km', '9.9 km', '12 km']);
  });
  it('are said roughly', () => {
    expect([3, 34, 54, 60, 170].map(about)).toEqual(['約10秒', '約30秒', '約50秒', '約1分', '約3分']);
  });
});
