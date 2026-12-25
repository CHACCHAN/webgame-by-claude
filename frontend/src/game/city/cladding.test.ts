import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLAD, CLADS, OPENINGS, SURFACES, UNDER, cladOf, coverOf, opening, openingsOf, plainClad, sideOf } from './cladding';
import { USE } from './format';
import { FRONT, FRONTS, HAS, SKIN } from './fronts';
import { Walls, packed, type Face } from './houses';
import { STUFF } from './mesh';

const FRONT_ROWS = Object.keys(FRONTS).map(Number), HEX = /^#[0-9a-f]{6}$/;

describe('what the houses are clad with', () => {
  it('has a surface in the set for every cladding', () => {
    const set = (JSON.parse(readFileSync('public/textures/walls/walls.json', 'utf8')) as { name: string }[]).map((l) => l.name);
    for (const s of SURFACES) expect(set).toContain(s);
    for (const id of Object.values(CLAD)) expect(SURFACES).toContain(CLADS[id].surface);
  });
  it('gives every front a cladding, a colour and a ground floor the shader can hold', () => {
    for (const front of FRONT_ROWS) for (let seed = 0; seed < 400; seed++) {
      const c = cladOf(front, seed % 2 ? USE.house : USE.office, 1 + (seed % 9), seed);
      for (const w of [c, sideOf(seed % 5, c, seed)]) {
        expect(CLADS[w.clad]).toBeDefined(), expect(CLADS[w.under]).toBeDefined(), expect(w.colour).toMatch(HEX);
        expect(w.tone).toBeGreaterThanOrEqual(0), expect(w.tone).toBeLessThanOrEqual(UNDER.length);
      }
    }
    expect(plainClad(FRONT.blank, HAS.blank + SKIN.cast * HAS.skin)).toBe(CLAD.cast);
  });
  it('packs a wall into whole numbers a 32-bit float holds, and the shader can take them apart', () => {
    const f: Face = { front: FRONT.flats, seed: 1, bays: 17, storeys: 41, ground: 3, storey: 3, has: 0, colour: 0, clad: 13, under: 16, tone: 16, gap: 7, corners: 3, age: 7, eaves: true };
    const [z, w] = packed(f);
    expect(z & 511).toBe(17), expect((z >> 9) & 31).toBe(13), expect((z >> 14) & 31).toBe(16);
    expect(w & 127).toBe(41), expect((w >> 7) & 7).toBe(7), expect((w >> 10) & 3).toBe(3), expect((w >> 12) & 7).toBe(7), expect((w >> 15) & 31).toBe(16), expect((w >> 20) & 1).toBe(1);
    expect(Math.fround(z)).toBe(z), expect(Math.fround(w)).toBe(w), expect(Math.max(z, w)).toBeLessThan(2 ** 22);
  });
});

describe('the windows of a home', () => {
  it('stand inside their bay and storey, all under one lintel', () => {
    for (const front of FRONT_ROWS) {
      const kind = openingsOf(front);
      if (kind < 0) continue;
      expect(OPENINGS[kind]).toHaveLength(8);
      for (let k = 0; k < 600; k++) {
        const bw = 1.2 + (k % 23) * 0.1, h = 2.5 + (k % 7) * 0.2, o = opening(kind, k * 7, k % 5, k % 3, bw, h);
        if (!o) continue;
        expect(o.u0).toBeGreaterThanOrEqual(0.149), expect(o.u1).toBeLessThanOrEqual(bw - 0.149), expect(o.u1 - o.u0).toBeGreaterThan(0.3);
        expect(o.y0).toBeGreaterThan(0), expect(o.y1).toBeGreaterThan(o.y0 + 0.4), expect(o.y1).toBe(Math.min(h - 0.35, 2.12));
      }
    }
  });
});

describe('roofs and what ends under them', () => {
  it('covers a home with tiles, slates or sheets, each in a colour of its own kind', () => {
    const seen = new Map<number, number>();
    for (let k = 0; k < 400; k++) {
      const [colour, stuff] = coverOf((k + 0.5) / 400, (k * 0.618) % 1);
      expect(colour).toMatch(HEX), seen.set(stuff, (seen.get(stuff) ?? 0) + 1);
    }
    expect([...seen.keys()].sort()).toEqual([STUFF.roofTile, STUFF.slate, STUFF.seam].sort());
    for (const n of seen.values()) expect(n).toBeGreaterThan(80);
    expect(coverOf(0.99999, 1)[0]).toMatch(HEX);
  });
  it('tells a wall under a sloping roof how high it is at either end', () => {
    const w = new Walls(), f: Face = { front: FRONT.siding, seed: 1, bays: 2, storeys: 2, ground: 3, storey: 3, has: 0, colour: 0 };
    w.add(0, 0, 6, 0, 10, 16, 19, 10, 0, 6, f);
    // (corners: b's foot, a's foot, a's top, b's top: [along, up, length, the top over it])
    const at = (k: number) => [...w.wall.a.slice(4 * k, 4 * k + 4)];
    expect(at(0)).toEqual([0, 0, 6, 9]), expect(at(1)).toEqual([6, 0, 6, 6]), expect(at(2)).toEqual([6, 6, 6, 6]), expect(at(3)).toEqual([0, 9, 6, 9]);
  });
});
