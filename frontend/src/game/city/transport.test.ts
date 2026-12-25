import { describe, expect, it } from 'vitest';
import { LEVEL, shineOf } from './lampLevel';
import { GLOW } from './shops';
import { CELLS, HEIGHTS, LEVELS, RECT, SKY_HIGH, SKY_WIDE, STEP, nearRange, nearShare, packLight, packRect, shared, transport, type LightFacts, type TransportAsk } from './transport';
import { facing, lightAt, rectLight, unpackLight, unpackRect } from './transportRead';

const n = CELLS * CELLS, NONE = -32768;
/** a tile of level ground, with walls where `house` says how high (m) */
function tile(house: (x: number, z: number) => number = () => 0, rects: number[] = []): LightFacts {
  const f: LightFacts = { roof: new Int16Array(n).fill(NONE), ground: new Int16Array(n), deck: new Int16Array(n).fill(NONE), skin: new Uint8Array(4 * n), floor: new Uint8Array(n).fill(51), rects: Float32Array.from(rects), lamps: new Float32Array(0), shine: shineOf([]) };
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    const h = house((i + 0.5) * STEP, (j + 0.5) * STEP), o = j * CELLS + i;
    if (h > 0) f.roof[o] = h * 100;
    for (let c = 0; c < 3; c++) f.skin[4 * o + c] = 100;
  }
  return f;
}
const dark = new Float32Array(SKY_WIDE * SKY_HIGH * 3), even = new Float32Array(SKY_WIDE * SKY_HIGH * 3).fill(1);
const ask = (facts: (LightFacts | null)[], more: Partial<TransportAsk> = {}): TransportAsk => ({ facts, shade: facts.map(() => null), sky: dark, key: [0, 1, 0], sun: [0, 0, 0], burn: { glass: 1, sign: 1, rooms: 0, lamps: 0 }, ...more });
const alone = (t: LightFacts) => Array.from({ length: 9 }, (_, i) => (i === 4 ? t : tile()));
const UP = [0, 1, 0];

describe('the light of a tile', () => {
  it('keeps a light in four words', () => {
    const a = [0.8, 0.2, 0.05, 0.3, -0.1, 0.01, -0.6, 0.15, 0, 0.1, 0.05, -0.04], w = new Uint32Array(4);
    packLight(w, 0, a, 0, 0.4);
    const b = unpackLight(w, 0);
    a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 2));
    expect(b[12]).toBeCloseTo(0.4, 1);
    // (what is dark is dark, what is very bright does not run over)
    expect(shared(0, 0, 0)).toBe(0);
    packLight(w, 0, [300, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0, 1);
    expect(unpackLight(w, 0)[0]).toBeCloseTo(300, -1);
  });

  it('gives an open place all of an even sky: level ground π, a wall the sky’s half and what the ground sends back', () => {
    const t = transport(ask(alone(tile()), { sky: even })), ground = lightAt(t, 64, 0, 0.3, 64, UP)[0], wall = lightAt(t, 64, 0, 1.5, 64, [1, 0, 0])[0];
    expect(ground).toBeGreaterThan(Math.PI * 0.92);
    expect(ground).toBeLessThan(Math.PI * 1.12);
    // (the ground sends back a fifth)
    expect(wall / (Math.PI * (0.5 + 0.5 * 0.2))).toBeGreaterThan(0.85);
    expect(wall / (Math.PI * (0.5 + 0.5 * 0.2))).toBeLessThan(1.15);
    expect(unpackLight(t.volume, 4 * (32 * CELLS + 32))[12]).toBeGreaterThan(0.95);
  });

  it('gives a place by night more of the sky where nothing shines, and says the same of how open it is', () => {
    const shop = Array.from({ length: 40 }, (_, i) => Object.assign(new Array<number>(GLOW).fill(0), { 0: 44 + i, 1: 64, 3: 1, 4: 2.5, 10: 1.2, 11: 1, 12: 1, 13: 1 })).flat(), night = { glass: 0, sign: 0, rooms: 0, lamps: 1 };
    const at = (f: LightFacts, burn = night) => unpackLight(transport(ask(alone(f), { sky: even, burn })).volume, 4 * (32 * CELLS + 32)), quiet = at(tile()), busy = at({ ...tile(), shine: shineOf(shop) }), day = at(tile(), { ...night, lamps: 0 });
    expect(quiet[0] / day[0]).toBeCloseTo(LEVEL.sky, 1);
    expect(busy[0] / day[0]).toBeLessThan(1.3);
    expect([quiet[12], busy[12]]).toEqual([day[12], day[12]]);
  });

  it('knows the light in every open place, up to the tile’s edges', () => {
    // (blocks of 40 m with streets of 12 m, over all nine tiles)
    const block = (x: number, z: number) => (x % 52 < 40 && z % 52 < 40 ? 8 + ((x + z) % 5) * 3 : 0), t = transport(ask(Array.from({ length: 9 }, () => tile(block)), { sky: even }));
    let least = 9;
    for (let c = 0; c < LEVELS * n; c++) if (!block(((c % CELLS) + 0.5) * STEP, ((Math.floor(c / CELLS) % CELLS) + 0.5) * STEP)) least = Math.min(least, unpackLight(t.volume, 4 * c)[1]);
    expect(least).toBeGreaterThan(0.05);
  });

  it('lets less sky into a lane than over its roofs, and more light on the wall that sees the sun’s', () => {
    // a lane 6 m wide along z between houses of 15 m, over all nine tiles
    const lane = (x: number) => (Math.abs(x - 64) < 3 ? 0 : 15), all = Array.from({ length: 9 }, () => tile(lane));
    const t = transport(ask(all, { sky: even })), low = lightAt(t, 64, 0, 0.3, 64, UP)[0], high = lightAt(t, 64, 0, 14, 64, UP)[0];
    expect(low).toBeLessThan(high * 0.6);
    expect(low).toBeGreaterThan(0.1);
    // the sun from +x, over the roofs onto the upper part of the wall at −x: its light comes back from there
    const sun = transport({ ...ask(all, { key: [0.6, 0.8, 0], sun: [4, 4, 4] }), shade: all.map(() => new Uint8Array(1024).fill(6)) });
    expect(lightAt(sun, 64, 0, 9, 64, [-1, 0, 0])[0]).toBeGreaterThan(1.5 * lightAt(sun, 64, 0, 9, 64, [1, 0, 0])[0]);
  });

  it('gives the ground and the walls of a street what its strip of sky gives them, each colour by itself', () => {
    // 12 m wide along z between black houses of 15 m; a sky that is blue low down and red above
    const black = () => {
      const f = tile((x) => (x > 58 && x < 70 ? 0 : 15));
      return f.skin.fill(0), f.floor.fill(0), f;
    };
    const sky = new Float32Array(SKY_WIDE * SKY_HIGH * 3);
    for (let v = 0; v < SKY_HIGH; v++) for (let u = 0; u < SKY_WIDE; u++) sky.set([v / SKY_HIGH, 1, 1 - v / SKY_HIGH], 3 * (v * SKY_WIDE + u));
    const t = transport(ask(Array.from({ length: 9 }, black), { sky }));
    // the same summed over the half sphere, way by way
    const sum = (x: number, y: number, n: number[]) => {
      const out = [0, 0, 0], U = 360, V = 200;
      for (let v = 0; v < V; v++) for (let u = 0; u < U; u++) {
        const up = (v + 0.5) / V, flat = Math.sqrt(1 - up * up), a = ((u + 0.5) / U) * 2 * Math.PI, w = [flat * Math.cos(a), up, flat * Math.sin(a)], far = w[0] > 0 ? (70 - x) / w[0] : (x - 58) / -w[0], c = w[0] * n[0] + w[1] * n[1] + w[2] * n[2];
        if (c > 0 && y + far * up > 15) for (let e = 0; e < 3; e++) out[e] += ((c * 2 * Math.PI) / (U * V)) * [up, 1, 1 - up][e];
      }
      return out;
    };
    for (const [x, y, n] of [[64, 0, UP], [60, 0, UP], [58, 3, [1, 0, 0]], [58, 9, [1, 0, 0]], [70, 5, [-1, 0, 0]]] as const) {
      const got = lightAt(t, x + 1.4 * n[0], 0, y, 64, n), wanted = sum(x + 0.01 * n[0], y, [...n]);
      for (let e = 0; e < 3; e++) {
        expect(got[e] / wanted[e], `colour ${e} at ${x}, ${y}`).toBeGreaterThan(0.75);
        expect(got[e] / wanted[e], `colour ${e} at ${x}, ${y}`).toBeLessThan(1.3);
      }
    }
  });

  it('gives the ground before a lit front what a rectangle of that size gives it, and none behind its house', () => {
    // a front 6 m wide and 2.4 m high at z = 60, facing +z; behind it a house
    const front = [64, 1.4, 60, 0, 1, 3, 1.2, 1, 0.9, 0.7, 0], home = tile((_, z) => (z < 60 && z > 40 ? 12 : 0), front), t = transport(ask(alone(home)));
    expect(front.length).toBe(RECT);
    for (const d of [1.2, 2.5, 4, 8]) {
      const got = lightAt(t, 64, 0, 0, 60 + d, UP), straight = Math.PI * rectLight([0, -1.4, d], [0, 1], [3, 1.2], UP);
      expect(got[0] / straight, `${d} m before it`).toBeGreaterThan(0.75);
      expect(got[0] / straight, `${d} m before it`).toBeLessThan(1.6);
      expect(got[2] / got[0]).toBeCloseTo(0.7, 1);
    }
    expect(lightAt(t, 64, 0, 0.3, 36, UP)[0]).toBeLessThan(0.02 * lightAt(t, 64, 0, 0.3, 62, UP)[0]);
    // whoever stands there has a bright side and a dark one
    expect(lightAt(t, 64, 0, 1.3, 63, [0, 0, -1])[0]).toBeGreaterThan(8 * lightAt(t, 64, 0, 1.3, 63, [0, 0, 1])[0]);
  });

  it('hands over from the pixel’s share of a front to the cells’ without a step', () => {
    const r = nearRange(6);
    expect(nearShare(0, r)).toBe(1);
    expect(nearShare(r * r, r)).toBe(0);
    const front = [64, 1.4, 60, 0, 1, 3, 1.2, 1, 1, 1, 0], t = transport(ask(alone(tile(undefined, front))));
    let last = Infinity;
    for (let d = 2; d < 14; d += 0.5) {
      const v = lightAt(t, 64, 0, 0, 60 + d, UP)[0];
      expect(v, `${d} m`).toBeLessThan(last * 1.08);
      last = v;
    }
  });

  it('agrees with its neighbour at the edge between them', () => {
    const front = (x: number) => [x, 1.4, 60, 0, 1, 3, 1.2, 1, 1, 1, 0], a = tile(undefined, front(126)), b = tile();
    const row = [tile(), tile(), tile(), tile(), a, b, tile(), tile(), tile()], next = [tile(), tile(), tile(), a, b, tile(), tile(), tile(), tile()];
    const one = transport(ask(row)), two = transport(ask(next));
    for (const z of [62, 65, 70]) {
      const l = lightAt(one, 127.9, 0, 0, z, UP)[0], r = lightAt(two, 0.1, 0, 0, z, UP)[0];
      expect(r / l, `z ${z}`).toBeGreaterThan(0.8);
      expect(r / l, `z ${z}`).toBeLessThan(1.25);
    }
  });

  it('puts a rectangle into one texel', () => {
    const t = new Uint32Array(8);
    for (const [x, y, z, a, range] of [[-14.9, -3.2, 142.8, 0.001, 3.25], [64.37, 41.26, 0.02, 3.1, 7.5], [127.9, 289.4, 90.111, 6.2829, 15]]) {
      packRect(t, 4, [x, y, z, Math.cos(a), Math.sin(a), 3.21, 0.4, 0.031, 2.4, 0.7, range]);
      const r = unpackRect(t, 4);
      for (const [c, v] of [x, y, z].entries()) expect(Math.abs(r.at[c] - v)).toBeLessThan(0.011);
      expect(r.way[0] * Math.cos(a) + r.way[1] * Math.sin(a)).toBeGreaterThan(0.999999);
      expect(r.range).toBe(range);
      for (const [got, was] of [[r.size[0], 3.21], [r.size[1], 0.4], [r.colour[1], 2.4], [r.colour[2], 0.7]]) expect(got / was).toBeCloseTo(1, 2);
      expect(r.colour[0]).toBeCloseTo(0.031, 2);
    }
    expect([...t.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
  });

  it('never makes light darker than none', () => {
    for (const d of [-1, -0.5, 0, 0.5, 1]) expect(facing(1, 0.9, 0, 0, [d, Math.sqrt(1 - d * d), 0])).toBeGreaterThanOrEqual(0);
    expect(HEIGHTS[0]).toBeCloseTo(0.3);
  });
});
