import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { SLOTS, WIDE, readFigures, type Sex } from './figures';
import { Gait, repertoire, type Person } from './gait';
import { LOOKS, WORN, lookOf, makeLook, wardrobe } from './looks';
import { KIND, MODE } from './told';

const f = readFigures(gunzipSync(readFileSync(new URL('../../../../public/models/people/people.bin', import.meta.url))));
const half = (h: number) => {
  const e = (h >> 10) & 31, m = h & 1023, s = h & 32768 ? -1 : 1;
  return s * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024));
};
/** a bone's matrix in a frame of a clip: twelve numbers, row by row */
const bone = (column: number, frame: number) => Array.from({ length: 12 }, (_, k) => half(f.clips[4 * (frame * f.columns + column + (k >> 2)) + (k & 3)]));
/** the places of one shape's vertices of a level in a frame of a clip (only what hangs on the body's own bones) */
function bent(level: number, slot: (typeof SLOTS)[number], shape: string, clip: number, frame: number, side = 1) {
  const { vertices } = f.levels[level], no = SLOTS.indexOf(slot), s = f.shape(slot, shape), out: [number, number, number][] = [], M = new Map<number, number[]>();
  for (let i = 0; i < vertices.length; i += 8) {
    if (vertices[i + 2] !== no || vertices[i + 3] !== side) continue;
    const o = 8 * (vertices[i] + s * vertices[i + 1]), p = [f.places[o] * side, f.places[o + 1], f.places[o + 2]], word = f.places[o + 3], bones = [word & 31, (word >> 5) & 31, (word >> 10) & 31], w = [f.places[o + 6], f.places[o + 7]], q: [number, number, number] = [0, 0, 0];
    expect(word).toBeLessThan(32768);
    [...w, 1 - w[0] - w[1]].forEach((share, k) => {
      let b = bones[k];
      if (share < 0.004) return;
      if (side < 0 && b >= 3 && b <= 6) b += 4;
      if (!M.has(b)) M.set(b, bone(clip + 3 * b, frame));
      const m = M.get(b)!;
      for (let r = 0; r < 3; r++) q[r] += share * (m[4 * r] * p[0] + m[4 * r + 1] * p[1] + m[4 * r + 2] * p[2] + m[4 * r + 3]);
    });
    out.push(q);
  }
  return out;
}

describe('the people\'s figures', () => {
  it('share two pictures that fit the texture budget and the coordinates in the figure pack', async () => {
    for (const name of ['cloth', 'dye']) {
      const { width, height } = await sharp(readFileSync(new URL(`../../../../public/models/people/${name}.webp`, import.meta.url))).metadata();
      expect([width, height], name).toEqual(f.atlas);
      expect(width * height, name).toBeLessThanOrEqual(2048 * 2048);
    }
  });
  it('have every shape a look asks for, on whole numbers', () => {
    const looks = Array.from({ length: LOOKS }, (_, i) => makeLook(i)), table = wardrobe(looks, f);
    expect(table.length).toBe(4 * WORN * LOOKS);
    for (let i = 0; i < LOOKS; i++) {
      const worn = (slot: (typeof SLOTS)[number]) => table[4 * (WORN * i + 3 * SLOTS.indexOf(slot)) + 3];
      for (const slot of ['head', 'hair', 'top', 'hand_l', 'hand_r', 'bottom', 'shoes'] as const) expect(worn(slot), `look ${i}: ${slot}`).toBeGreaterThan(0);
      expect(looks[i].scale).toBeGreaterThan(0.88);
      expect(looks[i].scale).toBeLessThan(1.12);
    }
    expect(f.places.length).toBe(4 * WIDE * f.rows);
  });
  it('find a look of their own kind for everybody', () => {
    for (const kind of Object.values(KIND)) for (let id = 1; id < 400; id += 7) {
      const l = lookOf(id * 7919, kind);
      expect(l).toBeGreaterThanOrEqual(0);
      expect(l).toBeLessThan(LOOKS);
    }
  });
  it('do not walk beside their own double', () => {
    let pairs = 0, twins = 0;
    for (const kind of [KIND.casual, KIND.office, KIND.student, KIND.older]) for (let id = 4; id < 4000; id += 4) {
      const [a, b] = [0, 1].map((h) => makeLook(lookOf(id + h, kind))), same = (s: (typeof SLOTS)[number]) => a.wear[s]?.shape === b.wear[s]?.shape && a.wear[s]?.a === b.wear[s]?.a;
      pairs++;
      if (a.sex === b.sex && same('top') && same('bottom')) twins++;
    }
    expect(twins / pairs).toBeLessThan(0.002);
  });
  it('get coarser from level to level', () => {
    const n = f.levels.map((l) => l.index.length / 3);
    for (let l = 1; l < n.length; l++) expect(n[l]).toBeLessThan(n[l - 1] * 0.62);
    expect(n[3]).toBeLessThan(400);
  });
});

describe('the people\'s walk', () => {
  const soles = (sex: Sex, name: string, side: number) => {
    const c = f.clip(sex, name), shoes = sex === 'm' ? 'm:leather' : 'w:pump', F = f.frames - 1;
    return { c, F, at: Array.from({ length: F + 1 }, (_, k) => bent(1, 'shoes', shoes, c.at, k, side)) };
  };
  for (const sex of ['m', 'w'] as const) for (const name of ['stroll', 'walk', 'brisk', 'own', 'run', 'old']) it(`${sex} ${name}: the foot on the ground stands still, and never under it`, () => {
    for (const side of [1, -1]) {
      const { c, F, at } = soles(sex, name, side);
      let down = 0, slid = 0, low = Infinity;
      for (let k = 0; k < F; k++) {
        const a = at[k], b = at[k + 1];
        low = Math.min(low, ...a.map((p) => p[1]));
        // (what touches the ground in both frames goes back under the body exactly as fast as that goes on)
        const on = a.map((p, i) => [p, b[i]] as const).filter(([p, q]) => p[1] < 0.006 && q[1] < 0.006);
        if (on.length < 4) continue;
        down++;
        slid = Math.max(slid, ...on.map(([p, q]) => Math.abs(q[2] - p[2] + c.stride / F)));
      }
      expect(low).toBeGreaterThan(-0.012);
      expect(down / F).toBeGreaterThan(name === 'run' ? 0.12 : 0.4);
      expect(slid, 'm between two frames').toBeLessThan(name === 'run' ? 0.03 : 0.012);
    }
  });
  it('is as fast as the strides are long', () => {
    for (const sex of ['m', 'w'] as const) {
      const g = ['stroll', 'walk', 'brisk', 'run'].map((n) => f.clip(sex, n));
      for (let k = 1; k < g.length; k++) (expect(g[k].stride).toBeGreaterThan(g[k - 1].stride), expect(g[k].speed).toBeGreaterThan(g[k - 1].speed));
      // (steps a minute of adults: 100 … 135 walking, 150 … 190 running)
      for (const c of g.slice(0, 3)) (expect((120 * c.speed) / c.stride).toBeGreaterThan(88), expect((120 * c.speed) / c.stride).toBeLessThan(140));
    }
  });
  it('goes on with the ground, whatever the speed, and changes over without a jump', () => {
    const all = repertoire(f), looks = Array.from({ length: LOOKS }, (_, i) => makeLook(i));
    const who = { id: 4242, kind: KIND.casual, look: lookOf(4242, KIND.casual), x: 0, y: 0, z: 0, heading: 0, speed: 1.3, mode: MODE.walk, head: 0, there: 1, far: 5, drawn: null } as Person;
    const l = looks[who.look], g = new Gait(who, l, all), size = l.scale * l.girth, dt = 1 / 60;
    let now = 100;
    for (const v of [1.3, 0.9, 1.7, 0, 0.5, 2.8, 1.3]) {
      const from = who.speed;
      for (let k = 0; k < 150; k++, now += dt) {
        who.speed = from + (v - from) * Math.min(1, k / 40);
        who.mode = who.speed < 0.05 ? MODE.wait : MODE.walk;
        g.update(dt, now, 0);
        expect(g.mix).toBeGreaterThanOrEqual(0);
        expect(g.mix).toBeLessThanOrEqual(1);
        if (k < 100 || who.speed === 0) continue;
        // on by as much of the cycle as the ground is of the stride (of the two that are mixed)
        const of = (at: number) => [...all[l.sex].gaits, all[l.sex].own, all[l.sex].old].find((c) => c.at === at)?.stride ?? 0, long = (of(g.a) * (1 - g.mix) + of(g.b) * g.mix) * size;
        expect(g.da || g.db).toBeCloseTo((who.speed * dt) / long, 5);
      }
    }
  });
  it('has people wait each in his own way, and none of them in the same way for long', () => {
    const all = repertoire(f), looks = Array.from({ length: LOOKS }, (_, i) => makeLook(i)), dt = 1 / 30;
    const crowd = Array.from({ length: 240 }, (_, i) => {
      const id = 4 * (7000 + 13 * i), look = lookOf(id, KIND.casual), who = { id, kind: KIND.casual, look, x: 0, y: 0, z: 0, heading: 0, speed: 0, mode: MODE.wait, head: 0, there: 1, far: 5, drawn: null } as Person;
      return new Gait(who, looks[look], all);
    });
    const how = (g: Gait) => `${g.a} ${g.left} ${g.right} ${g.head}`;
    for (let now = 5000; now < 5004; now += dt) for (const g of crowd) g.update(dt, now, 0);
    const first = crowd.map(how), legs = new Map<number, number>(), poses = new Map<string, number>();
    crowd.forEach((g, i) => (legs.set(g.a, (legs.get(g.a) ?? 0) + 1), poses.set(first[i], (poses.get(first[i]) ?? 0) + 1)));
    // a man's and a woman's six ways to stand, no pose in more than one of eight, some a little turned
    expect(legs.size).toBeGreaterThanOrEqual(10);
    expect(Math.max(...poses.values())).toBeLessThan(crowd.length / 8);
    expect(crowd.filter((g) => Math.abs(g.turn) > 0.1).length).toBeGreaterThan(40);
    const last = crowd.map((g) => g.turn);
    for (let now = 5004; now < 5044; now += dt) for (const g of crowd) g.update(dt, now, 0);
    expect(crowd.filter((g, i) => how(g) !== first[i]).length).toBeGreaterThan(crowd.length / 2);
    // (nobody turns on the spot while he only waits)
    crowd.forEach((g, i) => expect(g.turn).toBeCloseTo(last[i], 5));
  });
});
