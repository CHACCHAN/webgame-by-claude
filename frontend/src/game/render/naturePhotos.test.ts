import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COURSES, type CourseId } from '../track/courses';
import { NATURE_LAYERS, natureLayersOf, type NatureLayer } from './naturePhotos';
import type { GameRenderer } from './RenderHost';
import { SurfaceArray } from './surfaceArray';
import { OVERHANG_SETS, SPECIES, TREE_SETS } from './vegetationPlanting';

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
    // (what a course shows of them)
    const of = (id: CourseId) => size(natureLayersOf(COURSES[id]));
    expect(of('oboro-downhill')).toBeLessThan(18e6);
    expect(of('autobahn')).toBeLessThan(9.5e6);
  });

  it('credits every source, all of them free (CC0)', () => {
    const ledger = readFileSync(at('../docs/ASSETS.md'), 'utf8');
    for (const { from } of recipe) {
      const [kind, id] = from.split(':');
      // (our own: the wood from above, made of the game's trees by `tools/surfaces/canopy`)
      if (kind === 'own') continue;
      expect(['polyhaven', 'ambientcg']).toContain(kind);
      expect(ledger, from).toContain(`[${id}](`);
    }
  });

  it('knows the bark each species asks for', () => {
    for (const [id, s] of Object.entries(SPECIES)) if (s.look.bark) expect(NATURE_LAYERS.land, id).toContain(s.look.bark.layer);
    for (const c of Object.values(COURSES)) {
      for (const id of [...TREE_SETS[c.style], ...OVERHANG_SETS[c.style]]) {
        const bark = SPECIES[id].look.bark;
        if (bark) expect(natureLayersOf(c), `${id} on ${c.id}`).toContain(bark.layer);
      }
    }
  });

  it('has the pictures of the walls on every pass, or the rock that stands in for one', () => {
    const text = readFileSync(at('src/game/render/weatheredConcrete.ts'), 'utf8');
    const walls = [...text.matchAll(/layerOf\('(\w+)'\)/g)].map((m) => [m[1]]), rocks = [...text.matchAll(/rockOf\('(\w+)', '(\w+)'\)/g)].map((m) => [m[1], m[2]]);
    expect(walls.length).toBeGreaterThan(1);
    expect(rocks.length).toBeGreaterThan(1);
    for (const c of Object.values(COURSES)) if (c.style === 'touge') for (const names of [...walls, ...rocks]) expect(names.some((n) => natureLayersOf(c).includes(n as NatureLayer)), `${names} on ${c.id}`).toBe(true);
  });
});

describe('an array of surfaces', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('takes the pictures it was not given at first when they are asked for, each to its own place', async () => {
    const files: string[] = [], copied: number[] = [], closed: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => ({
      ok: true, json: async () => ['a', 'b', 'c'].map((name) => ({ name, metres: 1, mean: [1, 1, 1], rough: 1 })),
      blob: async () => (files.push(url.split('/').pop()!.split('?')[0]), url),
    }));
    vi.stubGlobal('createImageBitmap', async (from: string) => ({ from, close: () => closed.push(from) }));
    const backend = {
      isWebGPUBackend: true, get: () => ({ texture: {} }), generateMipmaps() {},
      device: { queue: { copyExternalImageToTexture: (_: unknown, to: { origin: { z: number } }) => copied.push(to.origin.z) } },
    };
    const renderer = { backend, initTexture: (t: { onUpdate: (t: unknown) => void }) => t.onUpdate(t) } as unknown as GameRenderer;
    const set = await SurfaceArray.load(renderer, 'x', 4, ['a', 'b', 'c'], undefined, ['b']);
    set.upload();
    expect(files.splice(0).sort()).toEqual(['b_c.webp', 'b_s.avif']);
    expect(copied.splice(0)).toEqual([1, 1]);
    expect([set.has('a'), set.has('b'), set.at('c'), set.layers.length]).toEqual([false, true, 2, 3]);
    await set.more(['b', 'c']);
    expect(files.splice(0).sort()).toEqual(['c_c.webp', 'c_s.avif']);
    expect(copied.splice(0)).toEqual([2, 2]);
    expect(set.has('c')).toBe(true);
    await set.more(['b', 'c']);
    expect(files).toEqual([]);
    expect(closed).toHaveLength(4);
  });
});
