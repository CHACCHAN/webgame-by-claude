import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLOCK, BLOCK_METRES, BLOCK_TILE, blockOf } from './blockWall';

const PY = readFileSync(new URL('../../../../tools/textures/block_wall.py', import.meta.url), 'utf8');

describe('the wall of concrete blocks', () => {
  it('is laid in the material as in its picture', () => {
    const [, wide, long] = PY.match(/^W, L, JOINT = ([\d.]+), ([\d.]+)/m)!, [, across, courses] = PY.match(/^ACROSS, COURSES = (\d+), (\d+)/m)!;
    expect([+wide, +long, +across, +courses]).toEqual([BLOCK.wide, BLOCK.long, BLOCK_TILE.across, BLOCK_TILE.courses]);
  });

  it('has a block everywhere, and nowhere two', () => {
    const area = new Map<string, number>(), step = 0.004, n = [Math.round(BLOCK_METRES[0] / step), Math.round(BLOCK_METRES[1] / step)];
    for (let i = 0; i < n[0]; i++)
      for (let j = 0; j < n[1]; j++) {
        const x = (i + 0.413) / n[0] * BLOCK_METRES[0], y = (j + 0.271) / n[1] * BLOCK_METRES[1], b = blockOf(x, y);
        expect(b.along >= 0 && b.along <= BLOCK.long && b.across >= 0 && b.across <= BLOCK.wide).toBe(true);
        // (what leaves the tile on one side comes in on the other)
        const key = `${b.left} ${((b.place % BLOCK_TILE.across) + BLOCK_TILE.across) % BLOCK_TILE.across} ${((b.pair % BLOCK_TILE.courses) + BLOCK_TILE.courses) % BLOCK_TILE.courses}`;
        area.set(key, (area.get(key) ?? 0) + 1);
      }
    expect(area.size).toBe(2 * BLOCK_TILE.across * BLOCK_TILE.courses);
    const one = BLOCK.wide * BLOCK.long, texel = (BLOCK_METRES[0] / n[0]) * (BLOCK_METRES[1] / n[1]);
    for (const a of area.values()) expect(Math.abs((a * texel) / one - 1)).toBeLessThan(0.02);
  });

  it('comes back after a tile, whole blocks on along the wall and whole pairs of courses up', () => {
    for (const [x, y] of [[0.31, 0.07], [1.2, 2.9], [-3.3, 0.9], [17.77, 4.1]]) {
      const a = blockOf(x, y), right = blockOf(x + BLOCK.wide * Math.SQRT2, y), up = blockOf(x, y + BLOCK.long * Math.SQRT2);
      for (const b of [right, up]) expect([b.left, b.along.toFixed(6), b.across.toFixed(6)]).toEqual([a.left, a.along.toFixed(6), a.across.toFixed(6)]);
      expect([right.place - a.place, right.pair - a.pair, up.place - a.place, up.pair - a.pair]).toEqual([1, 0, 0, 1]);
    }
  });
});
