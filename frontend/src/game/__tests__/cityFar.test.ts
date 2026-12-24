import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FarView, type FarField } from '../city/far';
import { PER, SHEET, TILE } from '../city/format';

/** level ground two sheets by one, a box in the middle of every tile */
function field(): FarField {
  const step = 32, nx = (2 * SHEET) / step + 1, nz = SHEET / step + 1, n = nx * nz, boxes: number[] = [];
  for (let j = 0; j < PER; j++) for (let i = 0; i < 2 * PER; i++) boxes.push((i + 0.5) * TILE, (j + 0.5) * TILE, 8, 8, 0, 0, 40, 1);
  return { x0: 0, z0: 0, step, nx, nz, y: new Float32Array(n), green: new Float32Array(n), water: new Float32Array(n), street: new Float32Array(n), boxes: Float32Array.from(boxes) };
}
/** the tiles ("i,j") where the view draws ground, and those with a box */
function drawn(v: FarView) {
  const ground = new Set<string>(), boxes = new Set<string>();
  v.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.name === 'terrain-far') {
      const p = m.geometry.getAttribute('position'), q = m.geometry.index!;
      for (let t = 0; t < q.count; t += 3) {
        const [a, b, c] = [q.getX(t), q.getX(t + 1), q.getX(t + 2)];
        if (a !== b) ground.add(`${Math.floor((p.getX(a) + p.getX(b) + p.getX(c)) / 3 / TILE)},${Math.floor((p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3 / TILE)}`);
      }
    }
    if (m.name === 'city-skyline') {
      const g = m.geometry as THREE.InstancedBufferGeometry, at = g.getAttribute('box');
      // (one without a size is not there)
      for (let i = 0; i < g.instanceCount; i++) if (at.getZ(i) > 0 && at.getW(i) > 0) boxes.add(`${Math.floor(at.getX(i) / TILE)},${Math.floor(at.getY(i) / TILE)}`);
    }
  });
  return { ground, boxes };
}

describe('the ground and the houses beyond the sheets (city/far.ts)', () => {
  it('stand wherever no tile of a sheet does, also at the edge of what is built', () => {
    const v = new FarView(field()), all = 2 * PER * PER;
    expect(drawn(v).ground.size).toBe(all), expect(drawn(v).boxes.size).toBe(all);
    // the first sheet is there, but its last column of tiles is not built
    const tiles = Array.from({ length: PER * PER }, (_, k) => k).reduce((m, k) => (k % PER < PER - 1 ? m | (1 << k) : m), 0);
    v.hide([{ name: '0_0', tiles }]);
    for (const set of Object.values(drawn(v))) {
      expect(set.size).toBe(all - PER * (PER - 1));
      for (let j = 0; j < PER; j++) expect(set.has(`${PER - 1},${j}`)).toBe(true), expect(set.has(`0,${j}`)).toBe(false), expect(set.has(`${PER},${j}`)).toBe(true);
    }
    // (and it all comes back when the sheet goes)
    v.hide([]);
    expect(drawn(v).ground.size).toBe(all), expect(drawn(v).boxes.size).toBe(all);
    v.dispose();
  });

  it('the ground is sunk as an object, not by its material: the frame before has it at the same height', () => {
    // (a place moved in the material alone counts as moving in every frame: 1.2 m, 2 px at half a kilometre)
    const m = new FarView(field()).group.getObjectByName('terrain-far') as THREE.Mesh;
    expect((m.material as { positionNode?: unknown }).positionNode).toBeNull();
    expect(m.position.y).toBe(-1.2);
  });
});
