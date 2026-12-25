import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHEETS } from '../city/signs';
import { FILM, filmOf } from '../city/windowFilm';

describe('the print on the windows upstairs', () => {
  it('has its sheet among the pictures, in both sizes', () => {
    expect(SHEETS).toContain('glass');
    for (const k of ['', '-1k']) {
      const file = `public/textures/city/glass${k}.webp`;
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeLessThan(700_000);
    }
  });
  it('is a share of the windows, more where a street lives', () => {
    expect(FILM.quiet).toBeLessThan(FILM.lively);
    expect(FILM.lively).toBeLessThan(1);
    expect(typeof filmOf).toBe('function');
  });
});
