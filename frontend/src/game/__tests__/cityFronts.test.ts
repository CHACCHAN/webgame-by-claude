import { describe, expect, it } from 'vitest';
import { LINES, SHAFT, pole } from '../city/furniture';
import { PANE, glaze, type Front } from '../city/glazing';
import { Walls } from '../city/houses';
import { Dice, STUFF, Solids, Wires, paint } from '../city/mesh';
import { Plane, WARES } from '../city/shops';
import { CASE, FASCIAS, MAKE, SHEETS, SHOP, cellsOf, fascia, signCell, signUv, type Region } from '../city/signs';
import type { StreetOut } from '../city/street';

const street = (): StreetOut => ({ tall: new Solids(), low: new Solids(), faces: new Walls(), wires: new Wires(), lamps: [], posts: [], boards: { guides: [], plates: [] } }) as unknown as StreetOut;

describe('the fronts of the shops', () => {
  it('have one way in, inside the front, and glass beside it from the sill to the lintel', () => {
    const d = new Dice(5), f = new Plane(12, 0, 0, 0, 0, 12), frame = paint('#808080', STUFF.metal);
    for (let k = 0; k < 400; k++) {
      const pane = [PANE.doors, PANE.lattice, PANE.shutter, PANE.hall, PANE.open][k % 5], w = d.range(1.2, 7), u0 = d.range(0, 12 - w), base = d.range(0.05, 0.7);
      const q: Front = { u0, u1: u0 + w, y0: 0.1, head: d.range(2.2, 2.9), pane, base, frame, deep: 0.16, seed: d.int(4096), room: 1, light: 1 };
      const walls = new Walls(), below: [number, number][] = [], door = glaze(walls, new Solids(), new Solids(), f, q, d, (a, b) => below.push([a, b]));
      const { face: { array: F } } = walls.buffers().attributes;
      if (pane === PANE.shutter) {
        expect(door.w).toBe(0), expect(below).toEqual([[q.u0, q.u1]]);
        continue;
      }
      expect(door.w).toBeGreaterThan(0.6);
      expect(door.u - door.w / 2).toBeGreaterThan(q.u0), expect(door.u + door.w / 2).toBeLessThan(q.u1);
      // (the wall under the windows stops at the door)
      for (const [a, b] of below) expect(b <= door.u - door.w / 2 + 1e-6 || a >= door.u + door.w / 2 - 1e-6, `front ${k}`).toBe(true);
      expect(F.length / 16).toBe(below.length + 1);
    }
  });
});

describe('the sheets of the signs', () => {
  it('have two fascias on each of two sheets and two square signs for every kind of shop, and every cell on its sheet', () => {
    for (const kind of Object.values(SHOP)) for (let k = 0; k < 4; k++) expect(signCell(...fascia(kind, k)), `kind ${kind}, ${k}`).toBeDefined();
    for (let kind = 0; kind < SHOP.lobby; kind++) for (const k of [0, 1]) expect(signCell('S', 2 * kind + k).lit).toBeGreaterThan(0);
    // (and the fifty more: every one is some shop's, six names and more for each trade, none twice)
    const all = FASCIAS.slice(0, SHOP.reception).flat();
    expect(all.filter(([r]) => r === 'D')).toHaveLength(cellsOf('D')), expect(new Set(all.map(([r, i]) => signCell(r, i).name)).size).toBe(all.length);
    for (const list of FASCIAS.slice(0, SHOP.reception)) expect(list.length).toBeGreaterThanOrEqual(6), list.forEach(([r, i, s]) => (expect(signCell(r, i)).toBeDefined(), s >= 0 && expect(signCell('S', s)).toBeDefined()));
    expect([cellsOf('P'), cellsOf('B')]).toEqual([4, 32]);
    for (const r of ['H', 'V', 'W', 'K', 'A', 'E', 'T', 'R', 'N', 'D', 'F', 'U', 'Q', 'C', 'J', 'Y', 'X', 'Z', 'S', 'P', 'B'] as Region[]) for (let i = 0; i < cellsOf(r); i++) {
      const [u0, v0, u1, v1] = signUv(r, i), sheet = Math.floor(u0 / 2);
      expect(sheet).toBeLessThan(SHEETS.length);
      expect(u1 - 2 * sheet, `${r} ${i}`).toBeLessThanOrEqual(1), expect(v0).toBeGreaterThanOrEqual(0), expect(v1).toBeLessThanOrEqual(1), expect(u1).toBeGreaterThan(u0);
      expect(signCell(r, i).make).toBeLessThan(8);
    }
    expect(Math.max(...Object.values(CASE)) * 8 + Math.max(...Object.values(MAKE))).toBeLessThan(256);
  });

  it('hang out what the name over the door sells: no ramen under soba, no skewers under sushi', () => {
    const eaten = ['そば', 'うどん', 'らーめん', 'やきとり', '串かつ', '焼肉', 'もつ焼', 'おでん'], sold = (name: string) => (/中華そば|つけ麺|餃子/.test(name) ? 'らーめん' : eaten.find((w) => name.includes(w)));
    for (const kind of [SHOP.ramen, SHOP.izakaya]) for (const [r, i] of FASCIAS[kind]) {
      const name = signCell(r, i).name, own = sold(name), wares = WARES[`${r}${i}`];
      if (own) expect(wares, name).toBeDefined();
      for (const b of wares?.lanterns ?? []) { const word = sold(signCell('B', b).name); if (word) expect(word, name).toBe(own); }
      // (cloth 0 says ramen, cloth 2 soba and udon)
      if (wares?.cloth === 0) expect(own, name).toBe('らーめん');
      if (wares?.cloth === 2) expect(['そば', 'うどん'], name).toContain(own);
      if (kind === SHOP.ramen) expect(wares, name).toBeDefined();
    }
  });
});

describe('the poles', () => {
  it('stand twelve metres high, say how high each corner of their concrete is, and carry the lines where the wires are hung', () => {
    for (let seed = 1; seed < 40; seed++) {
      const o = street();
      pole(o, { x: 4, y: 2, z: 6, a: 0.4, p: seed & 3 } as never, seed, 0.1);
      const { position: { array: P }, look: { array: L } } = o.tall.buffers().attributes;
      let top = 0;
      for (let i = 0; i < P.length / 3; i++) {
        top = Math.max(top, P[3 * i + 1] - 2);
        if (L[4 * i + 3] !== STUFF.pole) continue;
        expect(Object.values(SHAFT)).toContain(L[4 * i + 2]);
        expect(Math.abs((L[4 * i] * 16) / 255 - (P[3 * i + 1] - 2))).toBeLessThan(0.05);
      }
      expect(top).toBeGreaterThan(11.6), expect(top).toBeLessThan(12.7);
      for (const [h] of LINES) expect(h).toBeLessThan(top);
    }
  });
});
