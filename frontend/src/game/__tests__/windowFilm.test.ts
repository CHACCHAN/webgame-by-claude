import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import ROOMS from '../city/rooms.json';
import { SHEETS, SHOP } from '../city/signs';
import { DINERS, FILM, filmOf } from '../city/windowFilm';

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
  it('shows places to eat behind the panes: they are where the shops lie in the picture of the rooms', () => {
    expect(ROOMS.slice(0, 16).every((r) => r.kind === 'shop')).toBe(true);
    expect(DINERS.map((k) => ROOMS[k].name)).toEqual(['izakaya', 'cafe', 'izakaya', 'ramen']);
    expect(DINERS).toContain(SHOP.izakaya);
    expect(FILM.few).toBeLessThan(FILM.tables);
  });
});
