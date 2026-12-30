import { describe, expect, it, vi } from 'vitest';
import { cityIndex, citySheet, PACK, plantSite, readCity } from '../../../tools/city/plant-survey';
import { buildNear, type NearTile } from '../city/build';
import { doorBeds } from '../city/doorBeds';
import { KIND, decodeRoads, decodeTops } from '../city/format';
import { landmarksOf } from '../city/landmarks';
import { WAY_LEVEL } from '../city/mounds';
import { THING } from '../city/planting';
import { PART, PUT, SCALE } from '../city/relief/parts';
import { boardsOf } from '../city/signs';
import { Spots } from '../city/things/spots';
import { lifeOf } from '../city/towns';

const tops = decodeTops(readCity('tops')), roads = decodeRoads(readCity('roads'));
const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) }, life = cityIndex.towns.map(t => lifeOf(t.name));
const tile = (key: string, k: number, relief = true) => buildNear(citySheet(key), k, i => life[i] ?? .3,
  { tops, key:[-.5,.45,.6], depths:false, finer:relief }, boards, true, true, relief, { roads })!;

const service = [-1536, 256] as const, bank = [-1792, 384] as const;

function check(n: NearTile, corner: readonly [number,number], left: number, right: number) {
  const { f } = doorBeds(corner, undefined)!.kept[0];
  const project = (x: number, z: number) => {
    const a = x - f.bx, b = z - f.bz;
    return [a * f.rx + b * f.rz, a * f.nx + b * f.nz];
  };
  const t = n.things, p = n.ground.attributes.position.array, a = n.ground.attributes.area.array;
  let paving = 0, next = 0;
  for (let q = 0; q < t.length; q += THING) {
    const root = plantSite(t, q, ...corner);
    if (!root) continue;
    const [u,d] = project(root.x,root.z), crown = 0.58 * t[q+6] * t[q+7];
    if (d < 0 || d > 6) continue;
    expect(u + crown < left || u - crown > right).toBe(true);
    if (u > right && u < right + 2) next++;
  }
  for (let q = 0; q < p.length/3; q++) {
    if (a[4*q] !== KIND.tiled) continue;
    const [u,d] = project(p[3*q],p[3*q+2]);
    if (d < 0 || d > 4 || u < left || u > right) continue;
    expect(a[4*q+2]).toBe(q < n.points ? 0 : Math.round(255 * WAY_LEVEL));
    paving++;
  }
  expect(paving).toBeGreaterThan(0);
  return next;
}

describe('the two paved approaches in Shinjuku', () => {
  it('finds both leaves of the service door and keeps the whole step clear at both levels of detail', () => {
    const n = tile('-3_0', 8);
    const a = n.relief!, pos = new Float32Array(a.buffer, a.byteOffset, a.length);
    const { f } = doorBeds(service, undefined)!.kept[0];
    const leaves: number[] = [];
    for (let i = 0; i < a.length; i += PUT) {
      if ((a[i+3] & 255) !== PART.shaft || (a[i+4] >>> 16) !== Math.round(1.02*SCALE)) continue;
      const x = pos[i] - service[0] - f.bx, z = pos[i+2] - service[1] - f.bz;
      if (Math.abs(x*f.nx + z*f.nz) > .001 || Math.hypot(x,z) > 5) continue;
      expect((a[i+4] & 65535) / SCALE * .47).toBeCloseTo(.8, 3);
      leaves.push(x*f.rx + z*f.rz);
    }
    expect(leaves).toHaveLength(2);
    expect(leaves[0]).toBeCloseTo(2.759, 3);
    expect(leaves[1]).toBeCloseTo(3.559, 3);
    check(n, service, leaves[0] - .48, leaves[1] + .48);
    check(tile('-3_0', 8, false), service, leaves[0] - .48, leaves[1] + .48);
  });

  it('follows both actual shop fronts from the sheet to the south, preserving the bed at their uphill end', () => {
    const shops = vi.spyOn(Spots.prototype, 'shop');
    try {
      tile('-4_1', 2);
      const { f } = doorBeds(bank, undefined)!.kept[0];
      const row = shops.mock.results.flatMap(result => result.type === 'return' ? [result.value] : [])
        .filter(s => Math.abs(s.f.bx - f.bx) < .001 && Math.abs(s.f.bz + 128 - f.bz) < .001 && s.u0 > 31);
      expect(row.map(s => s.shut)).toEqual([false,true]);
      expect(row[0].f.ax).toBeCloseTo(f.ax, 3);
      expect(row[0].f.az + 128).toBeCloseTo(f.az, 3);
      expect(row[0].u0).toBeCloseTo(31.3932, 4);
      expect(row[1].u1).toBeCloseTo(42.8104, 4);
      expect(check(tile('-4_0',14,false), bank, row[0].u0, row[1].u1)).toBeGreaterThan(0);
    } finally {
      shops.mockRestore();
    }
  });

  it('keeps loose props and neighbouring tiles on their own front lists', () => {
    const spots = new Spots();
    expect(doorBeds([-1792,512],spots)).toBe(spots);
    expect(doorBeds(service,spots)!.kept).toHaveLength(1);
    expect(doorBeds(bank,spots)!.kept).toHaveLength(1);
    expect(spots.kept).toHaveLength(0);
  });
});
