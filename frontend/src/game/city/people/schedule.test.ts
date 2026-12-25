import { describe, expect, it } from 'vitest';
import { SHEET, type Roads } from '../format';
import type { Places } from './places';
import { Cast, Teller, needless } from './schedule';
import { AHEAD, TICKS, type Tick } from './told';

// In what order things are worked out, and what is kept: over open country (no sheet has anybody), where a region costs
// nothing. `built`: the regions in the order they were worked out.
const bare = { streets: [], junctions: [], controllers: [], levels: [] } as unknown as Roads, START = 1798100180;
const country = (ready: (i: number, j: number) => boolean = () => true) => {
  const built: string[] = [], cast = new Cast(bare, null as unknown as Places, (i, j) => (built.push(`${i}_${j}`), null));
  return { built, cast, teller: new Teller(cast, ready) };
};
/** what there is to do at a second, until nothing is left */
const all = (teller: Teller, now: number) => {
  const did: (Tick | true)[] = [];
  for (let some = teller.step(now); some; some = teller.step(now)) did.push(some);
  return did;
};
/** the regions whose people can be near a place */
const wanted = (x: number, z: number) => Cast.round(x, z, 215).map(([i, j]) => `${i}_${j}`);

describe('the order in which the people are worked out', () => {
  it('is silent as long as the first sheets are on their way: no word is not “nobody”', () => {
    let here = false;
    const { teller } = country(() => here);
    teller.at(100, 100, START, 0, 'night');
    expect(teller.step(START)).toBe(null);
    here = true;
    expect(teller.step(START)).toBe(true);
    expect(teller.step(START)).toMatchObject({ t: TICKS * START });
  });

  it('tells all the seconds to come with those there are before it works out the next region', () => {
    const { teller } = country();
    // (a corner of four sheets)
    teller.at(SHEET, SHEET, START, 0, 'night');
    const did = all(teller, START), next = did.indexOf(true, 1);
    expect(did[0]).toBe(true);
    expect(next).toBe(AHEAD * TICKS + 2);
    expect(did.slice(1, next).map((q) => (q as Tick).t - TICKS * START)).toEqual(Array.from({ length: AHEAD * TICKS + 1 }, (_, k) => k));
    // (and once more with everybody)
    expect(did.filter((q) => q !== true).length).toBe(2 * (AHEAD * TICKS + 1));
  });

  it('drops no region that is still wanted, on the way there and back', () => {
    const { teller, built } = country(), v = 25, since = new Map<string, number>(), again: string[] = [];
    // (out along a row of corners for two minutes, back again, and round once more)
    for (let t = 0; t < 480; t += 0.5) {
      const u = t % 240, x = v * (u < 120 ? u : 240 - u), z = SHEET + 40, n = built.length;
      teller.at(x, z, START + t, 0, 'night');
      all(teller, START + t);
      for (const k of built.slice(n)) if (t - (since.get(k) ?? -1e9) < 5) again.push(`${k} at ${t} s`);
      for (const k of wanted(x, z)) since.set(k, t);
    }
    expect(built.length).toBeGreaterThan(12);
    expect(again).toEqual([]);
  });

  it('keeps the sheets it will want again: each is fetched once on a drive', () => {
    for (const v of [0, 20, 60, 95]) {
      const held = new Set<string>(), fetched = new Map<string, number>();
      let place = [0, 0];
      const { teller } = country((i, j) => {
        for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
          const name = `${i + p}_${j + q}`;
          if (held.has(name)) continue;
          held.add(name), fetched.set(name, (fetched.get(name) ?? 0) + 1);
          for (const k of needless(held, place[0], place[1])) held.delete(k);
        }
        return true;
      });
      for (let t = 0; t < 60; t += 0.25) {
        place = [SHEET - 30 + v * t, SHEET + 30 + 0.3 * v * t];
        teller.at(place[0], place[1], START + t, 0, 'night');
        all(teller, START + t);
      }
      expect(Math.max(...fetched.values()), `at ${v} m/s`).toBe(1);
      // (and it does not hoard them)
      expect(held.size).toBeLessThan(50);
    }
  });
});
