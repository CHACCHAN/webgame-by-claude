import { describe, expect, it } from 'vitest';
import { fairRate, Pacer, RATE, rateAt, RELAY_BUDGET, wantedRates, type Placed } from './roamRate';

const at = (x: number, over: Partial<Placed> = {}): Placed => ({ x, z: 0, vx: 20, vz: 0, battle: 0, ...over });

describe('how often a state is sent', () => {
  it('goes by the closest of the others', () => {
    expect([10, 60, 61, 200, 201, 600, 601, Infinity].map(rateAt)).toEqual([30, 30, 12, 12, 4, 4, 1, 1]);
    // three on a road at the same speed: 100 m and 500 m apart
    expect(wantedRates([at(0), at(100), at(600)])).toEqual([12, 12, 4]);
    expect(wantedRates([at(0)])).toEqual([1]);
  });

  it('is up before two who drive at each other meet', () => {
    // 90 m apart, 20 m/s towards each other: within 60 m in less than a second
    expect(wantedRates([at(0), at(90, { vx: -20 })])).toEqual([30, 30]);
    // … away from each other: not
    expect(wantedRates([at(0, { vx: -20 }), at(90, { vx: 20 })])).toEqual([12, 12]);
  });

  it('is full between the racers of a battle, wherever they are, and low for a parked vehicle', () => {
    expect(wantedRates([at(0, { battle: 7 }), at(3000, { battle: 7 }), at(1000, { battle: 8 })])).toEqual([30, 30, 1]);
    expect(wantedRates([at(0, { vx: 0 }), at(20)])).toEqual([RATE.parked, 30]);
    expect(wantedRates([at(0, { vx: 0 }), at(5000)])).toEqual([1, 1]);
    // (on the grid of a battle the engine is heard)
    expect(wantedRates([at(0, { vx: 0, battle: 7 }), at(4, { vx: 0, battle: 7 }), at(20, { vx: 0 })])).toEqual([30, 30, RATE.parked]);
  });

  it('is shared out in a crowd, so that the channel carries it', () => {
    const relayed = (wants: number[]) => {
      const cap = fairRate(wants);
      return wants.reduce((s, w) => s + Math.min(w, cap), 0) * (wants.length - 1);
    };
    // five at 30 a second are no crowd (the rooms' 600 messages)
    expect(fairRate(Array(5).fill(30))).toBe(Infinity);
    expect(fairRate([30])).toBe(Infinity);
    // 24 in one place
    const crowd = Array(24).fill(30);
    expect(fairRate(crowd)).toBeCloseTo(RELAY_BUDGET / 23 / 24, 9);
    expect(relayed(crowd)).toBeCloseTo(RELAY_BUDGET, 6);
    // who wants little keeps it, the others have what is left: 20 × 1 + 4 × 30 = 140 fit into 156
    expect(fairRate([...Array(20).fill(1), 30, 30, 30, 30])).toBe(Infinity);
    const mixed = [...Array(12).fill(4), ...Array(12).fill(30)];
    expect(fairRate(mixed)).toBeCloseTo((RELAY_BUDGET / 23 - 48) / 12, 9);
    expect(relayed(mixed)).toBeCloseTo(RELAY_BUDGET, 6);
    // the same whoever works it out
    expect(fairRate([...mixed].reverse())).toBe(fairRate(mixed));
  });
});

describe('Pacer', () => {
  /** frames of `ms` from `from` to `to`; when it sends, and what it says */
  function frames(p: Pacer, from: number, to: number, ms: number, rate: number) {
    const out: [number, number][] = [];
    for (let t = from; t < to; t += ms) {
      const gap = p.due(t, rate);
      if (gap) out.push([t, gap]);
    }
    return out;
  }

  it('keeps a rate whatever the frame rate is', () => {
    for (const fps of [30, 59.94, 60, 75, 144, 240]) {
      for (const rate of [30, 12, 6.5, 4, 1]) {
        const n = frames(new Pacer(), 0, 20_000, 1000 / fps, rate).length;
        expect(Math.abs(n / 20 - rate)).toBeLessThan(0.12);
      }
    }
  });

  it('never lets the next packet come later than the last one said', () => {
    const p = new Pacer();
    let promised = Infinity, last = -Infinity;
    const rates = [30, 1, 12, 4, 1, 30, 6.5, 1, 4];
    for (let t = 0; t < 27_000; t += 1000 / 60) {
      const gap = p.due(t, rates[Math.floor(t / 3000)]);
      if (!gap) continue;
      expect(t - last).toBeLessThanOrEqual(promised + 1000 / 60 + 1e-6);
      promised = gap;
      last = t;
    }
  });

  it('sends a hit at once, but no faster than the quickest rate', () => {
    const p = new Pacer();
    expect(p.due(0, 1)).toBe(1000);
    expect(p.due(16, 1)).toBe(0);
    expect(p.due(100, 1, true)).toBe(1000);
    expect(p.due(116, 1, true)).toBe(0);
    expect(p.due(134, 1, true)).toBe(1000);
    expect(p.due(1000, 1)).toBe(0);
    expect(p.due(1134, 1)).toBe(1000);
  });
});
