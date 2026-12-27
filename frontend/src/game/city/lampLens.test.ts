import { describe, expect, it } from 'vitest';
import { PROP } from './format';
import { STUFF, Solids, Wires } from './mesh';
import { Walls } from './houses';
import { LAMP, addThing, type StreetOut } from './street';

/** the faces that shine of one thing, and its lamps */
function shining(t: number, p: number, seed: number) {
  const out: StreetOut = { tall: new Solids(), low: new Solids(), wires: new Wires(), faces: new Walls(), boards: { guides: [], plates: [] }, lamps: [], posts: [] };
  addThing(out, { t, x: 12, y: 3, z: 20, a: 0.7 + seed, p }, seed * 7919, 0.4);
  const faces: { at: number[]; up: number }[] = [];
  for (const s of [out.tall, out.low]) {
    const { attributes, index } = s.buffers(), pos = attributes.position.array, look = attributes.look.array;
    for (let i = 0; i < index.length; i += 3) {
      const v = [index[i], index[i + 1], index[i + 2]];
      if (!v.every((k) => look[4 * k + 3] === STUFF.lamp)) continue;
      // (the way round the corners go says which side is drawn, whatever the normals say)
      const [a, b, c] = v.map((k) => [pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]]), n = [0, 1, 2].map((k) => (b[(k + 1) % 3] - a[(k + 1) % 3]) * (c[(k + 2) % 3] - a[(k + 2) % 3]) - (b[(k + 2) % 3] - a[(k + 2) % 3]) * (c[(k + 1) % 3] - a[(k + 1) % 3]));
      faces.push({ at: [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3), up: n[1] / Math.hypot(n[0], n[1], n[2]) });
    }
  }
  return { faces, lamps: out.lamps };
}

describe('the lamps of the town\'s streets', () => {
  it('show their lens to whoever stands under them: only the front of a face is drawn', () => {
    const kinds: [number, number][] = [[PROP.lamp, 0], [PROP.lamp, 1], [PROP.lamp, 2], [PROP.lamp, 4], [PROP.pole, 1], [PROP.pole, 3]];
    for (const [t, p] of kinds) for (let seed = 0; seed < 6; seed++) {
      const { faces, lamps } = shining(t, p, seed);
      expect(lamps.length, `${t} ${p}`).toBeGreaterThan(0);
      for (let l = 0; l < lamps.length; l += LAMP) {
        const mine = faces.filter((f) => Math.hypot(f.at[0] - lamps[l], f.at[2] - lamps[l + 2]) < 0.6 && Math.abs(f.at[1] - lamps[l + 1]) < 0.1);
        expect(mine.length, `${t} ${p}`).toBeGreaterThan(0);
        for (const f of mine) expect(f.up, `${t} ${p}`).toBeLessThan(-0.95);
      }
    }
  });
  it('shine all round where the lamp stands on its post', () => {
    const { faces, lamps } = shining(PROP.lamp, 3, 1);
    expect(lamps).toHaveLength(LAMP);
    expect(faces.length).toBeGreaterThan(8);
  });
});
