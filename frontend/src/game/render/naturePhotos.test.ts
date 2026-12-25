import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NATURE_LAYERS, type NatureLayer } from './naturePhotos';
import { SPECIES } from './vegetationPlanting';

const at = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const json = <T>(path: string) => JSON.parse(readFileSync(at(path), 'utf8')) as T;
const list = json<{ name: NatureLayer; metres: number; mean: number[]; rough: number }[]>('public/textures/nature/nature.json');
const recipe = json<{ name: string; from: string }[]>('tools/surfaces/nature.json');

describe('the photographed grounds', () => {
  it('has every picture a course asks for, and none nobody asks for', () => {
    const asked = new Set([...NATURE_LAYERS.land, ...NATURE_LAYERS.field]);
    expect([...asked].sort()).toEqual(list.map((l) => l.name).sort());
    expect(recipe.map((r) => r.name).sort()).toEqual(list.map((l) => l.name).sort());
    for (const l of list) {
      expect(l.metres).toBeGreaterThan(0.5);
      // (a colour is divided by its picture's mean)
      for (const v of l.mean) expect(v).toBeGreaterThan(0.01);
    }
  });

  it('weighs what a course may weigh', () => {
    const size = (names: readonly NatureLayer[]) => names.reduce((sum, n) => sum + statSync(at(`public/textures/nature/1024/${n}_c.webp`)).size + statSync(at(`public/textures/nature/1024/${n}_s.avif`)).size, 0);
    expect(size(NATURE_LAYERS.land)).toBeLessThan(25e6);
    expect(size(NATURE_LAYERS.field)).toBeLessThan(5e6);
  });

  it('credits every source, all of them free (CC0)', () => {
    const ledger = readFileSync(at('../docs/ASSETS.md'), 'utf8');
    for (const { from } of recipe) {
      const [kind, id] = from.split(':');
      expect(['polyhaven', 'ambientcg']).toContain(kind);
      expect(ledger, from).toContain(`[${id}](`);
    }
  });

  it('knows the bark each species asks for', () => {
    for (const [id, s] of Object.entries(SPECIES)) if (s.look.bark) expect(NATURE_LAYERS.land, id).toContain(s.look.bark.layer);
  });
});
