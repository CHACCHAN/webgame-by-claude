import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadTrafficModels, trafficModel, TRAFFIC_PARTS } from '../../render/trafficModels';
import { TOWN as ALL } from './fleet';

// (those that share one file are looked at in fleetFile.test.ts)
const TOWN = ALL.filter((k) => !k.whole);

const file = (path: string) => readFileSync(new URL(`../../../../../${path}`, import.meta.url));

beforeAll(async () => {
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
    return this.parseAsync(new Uint8Array(file(`frontend/public${url}`)).buffer, '');
  });
  await loadTrafficModels(TOWN.map((k) => k.id));
  load.mockRestore();
});
afterAll(() => { vi.unstubAllGlobals(); });

// (whether the switch `cityfleet` is on or not)
describe("the town's own vehicles", () => {
  it.each(TOWN)('$id is made from the scripts that are there now, light enough to stand in a queue', ({ id }) => {
    const b = file(`frontend/public/models/traffic/${id}.glb`), json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()), stamp = createHash('sha256');
    for (const f of ['traffic_shape', 'traffic_kit', 'traffic_paint', 'traffic_scenes', id]) stamp.update(file(`tools/blender/traffic/${f}.py`));
    expect(json.scenes[0].extras.source, `run BLENDER=<bin> node tools/blender-models.cjs traffic ${id}, then npx tsx tools/traffic-wrap.ts town`).toBe(stamp.digest('hex').slice(0, 16));
    expect(json.images.map((i: { mimeType: string }) => i.mimeType)).toEqual(['image/webp']);
    expect(b.length).toBeLessThan(420_000);
    const m = trafficModel(id)!;
    expect(Object.keys(m.parts).sort()).toEqual([...TRAFFIC_PARTS].sort());
    expect(TRAFFIC_PARTS.reduce((s, p) => s + m.parts[p]!.index!.count / 3, 0)).toBeLessThanOrEqual(9000);
  });

  it.each(TOWN)('$id has the size the traffic reckons with and stands on its four wheels', (k) => {
    const m = trafficModel(k.id)!, { position, color, uv } = m.vertices, box = new THREE.Box3().setFromBufferAttribute(position);
    expect(m.skin).toBeTruthy();
    // (a truck's and a bus' mirrors stand out before their noses)
    expect(Math.abs(box.max.z - box.min.z - k.length)).toBeLessThan(k.heavy ? 0.2 : 0.1);
    // (the mirrors stand out at the sides)
    expect(box.max.x - box.min.x).toBeGreaterThan(k.width - 0.01);
    expect(box.max.x - box.min.x).toBeLessThan(k.width + 0.75);
    expect(Math.abs(box.min.y)).toBeLessThan(0.006);
    // the tyres: where the shader turns them, and nothing of the body among what it turns
    const turned = m.tyres.map(({ foot, halfWidth }) => {
      let n = 0;
      for (let i = 0; i < position.count; i++) if (Math.abs(position.getX(i) - foot.x) < halfWidth + 0.035 && Math.hypot(position.getY(i) - k.wheel!, position.getZ(i) - foot.z) < k.wheel! + 0.006) n++;
      return n;
    });
    expect(turned).toHaveLength(4);
    expect(turned[0]).toBeGreaterThan(120);
    expect(turned[1]).toBe(turned[0]);
    expect(turned[3]).toBe(turned[2]);
    for (const { foot, halfWidth } of m.tyres) expect(Math.abs(foot.x) + halfWidth).toBeLessThan(k.width / 2 + 0.01);
    expect(color.count).toBe(position.count);
    for (let i = 0; i < uv.count; i++) if (!(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1)) throw new Error(`corner ${i} lies beside the texture`);
  });

  it.each(TOWN)('$id has its lamps at its ends, left and right alike, and pictures for all it shows', (k) => {
    const m = trafficModel(k.id)!, sides = (list: THREE.Vector3[]) => list.map((v) => `${Math.sign(v.x)}${Math.sign(v.z)}`);
    expect(sides(m.headlights)).toEqual(['11', '-11']);
    expect(sides(m.taillights)).toEqual(['1-1', '-1-1']);
    expect(sides(m.turns!)).toEqual(['11', '-11', '1-1', '-1-1']);
    // each lies on a lens that lights up as it should: with the position lamp, with the indicator
    const lens = m.parts.lamp!, index = lens.index!.array, tri = new THREE.Triangle(), at = new THREE.Vector3();
    const gap = (v: THREE.Vector3, q: 'getX' | 'getZ') => {
      let best = Infinity;
      for (let i = 0; i < index.length; i += 3) {
        if (lens.attributes.color[q](index[i]) < 0.5) continue;
        tri.setFromAttributeAndIndices(lens.attributes.position, index[i], index[i + 1], index[i + 2]);
        best = Math.min(best, tri.closestPointToPoint(v, at).distanceTo(v));
      }
      return best;
    };
    for (const v of [...m.headlights, ...m.taillights]) expect(gap(v, 'getX')).toBeLessThan(0.08);
    for (const v of m.turns!) expect(gap(v, 'getZ')).toBeLessThan(0.08);
    // what differs from one to the next: the last of its pictures is still in the texture, and something shows it
    const { uv } = m.vertices;
    expect(m.variants.length).toBeGreaterThan(0);
    for (const [u0, v0, u1, v1, du, dv, n, free] of m.variants) {
      expect(u0 >= 0 && v0 >= 0 && u1 + du * (n - 1) <= 1 && v1 + dv * (n - 1) <= 1).toBe(true);
      expect(free ? n : 2).toBe(2);
      let shown = 0;
      for (let i = 0; i < uv.count; i++) if (uv.getX(i) > u0 - 1e-3 && uv.getX(i) < u1 + 1e-3 && uv.getY(i) > v0 - 1e-3 && uv.getY(i) < v1 + 1e-3) shown++;
      expect(shown).toBeGreaterThanOrEqual(4);
    }
  });
});
