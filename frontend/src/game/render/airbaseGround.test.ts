import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { EDWARDS } from '../track/courseDesign';
import { MOJAVE } from '../track/landforms';
import { buildTerrain } from '../track/terrain';
import { Track } from '../track/Track';
import ranges from './edwardsRanges.json';

it('the worn ranges were made from the land as it is (else run tools/edwards-ranges.ts again)', () => {
  const { far } = buildTerrain(new Track(EDWARDS), MOJAVE), h = far.heights;
  expect(createHash('sha256').update(Buffer.from(h.buffer, h.byteOffset, h.byteLength)).digest('hex').slice(0, 12)).toBe(ranges.heights);
  expect([ranges.x0, ranges.z0, ranges.w, ranges.d]).toEqual([far.x0, far.z0, (far.nx - 1) * far.cell, (far.nz - 1) * far.cell]);
  for (const name of ['desert_ranges', 'desert_ground']) expect(existsSync(new URL(`../../../public/textures/terrain/${name}.webp`, import.meta.url))).toBe(true);
});
