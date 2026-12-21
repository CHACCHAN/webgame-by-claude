import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { EDWARDS_FIELD, edwardsFrame, edwardsHeight } from '../track/courseDesign';
import { jetBays, parkedTransform } from './airfieldParking';
import { LIFT_SLAB } from './airbasePavement';
import { loadParkedJets, parkedFromModels, PARKED_FILE, PARKED_TYPES } from './parkedJets';

const file = (name: string) => fileURLToPath(new URL(`../../../public/models/jets/${name}`, import.meta.url));

/** the JSON chunk of a GLB */
function gltfJson(bytes: Buffer) {
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
}

// Edwards' parked aircraft are baked from the fighters' models by tools/parked-jets.ts: a model changed without baking
// them again would leave the apron with the old aircraft.
describe('the parked aircraft', () => {
  const json = gltfJson(readFileSync(file(PARKED_FILE)));
  it('are baked from the models as they are now', () => {
    const sources = json.extras?.sources ?? {};
    for (const id of PARKED_TYPES) expect(sources[id], `${id}: run npx tsx tools/parked-jets.ts`).toBe(createHash('sha1').update(readFileSync(file(`${id}.glb`))).digest('hex').slice(0, 8));
  });
  it('hold every type, with its airframe and glass', () => {
    const nodes = (json.nodes ?? []) as { name: string; mesh?: number }[];
    for (const id of PARKED_TYPES) {
      const node = nodes.find((n) => n.name === id);
      expect(node?.mesh, id).toBeTypeOf('number');
      const mats = json.meshes[node!.mesh!].primitives.map((p: { material: number }) => json.materials[p.material].name);
      expect(mats, id).toEqual(['parked-airframe', 'parked-glass']);
    }
  });

  it('keeps one quantised aircraft per world and seats all 27 wheels on the apron grade', async () => {
    vi.stubGlobal('document', {});
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader) {
      this.register((parser) => {
        parser.loadTextureImage = async () => new THREE.DataTexture(new Uint8Array(4), 1, 1);
        return { name: 'noImages' };
      });
      return this.parseAsync(new Uint8Array(readFileSync(file(PARKED_FILE))).buffer, '');
    });
    try {
      await loadParkedJets();
      const spots = jetBays.map((k) => ({
        id: 'f15c',
        matrix: parkedTransform({
          a: EDWARDS_FIELD.apron.a0 + 33 + k * 66, b: EDWARDS_FIELD.lane + 78, yaw: -Math.PI / 2,
        }, LIFT_SLAB),
      }));
      const fleet = parkedFromModels(spots)!;
      expect(parkedFromModels([])).toBeNull();
      expect(fleet.children).toHaveLength(2);
      const body = fleet.getObjectByName('parked-airframe') as THREE.InstancedMesh;
      const glass = fleet.getObjectByName('parked-glass') as THREE.InstancedMesh;
      expect(body.count).toBe(9);
      expect(glass.count).toBe(body.count);
      const points = body.geometry.attributes.position;
      expect(points.array).toBeInstanceOf(Int16Array);
      expect(points.count).toBeLessThan(25000);
      const f = edwardsFrame(), m = new THREE.Matrix4(), local = new THREE.Matrix4(), p = new THREE.Vector3();
      for (let bay = 0; bay < body.count; bay++) {
        body.getMatrixAt(bay, m);
        local.copy(spots[bay].matrix).invert().multiply(m);
        const wheels = [Infinity, Infinity, Infinity];
        for (let i = 0; i < points.count; i++) {
          p.fromBufferAttribute(points, i).applyMatrix4(local);
          if (p.y > 0.4) continue;
          const tyre = p.z > 0 ? 0 : p.x > 0 ? 1 : 2;
          p.fromBufferAttribute(points, i).applyMatrix4(m);
          const [a] = f.of(p.x, p.z);
          wheels[tyre] = Math.min(wheels[tyre], p.y - edwardsHeight(a) - LIFT_SLAB);
        }
        for (const height of wheels) expect(Math.abs(height)).toBeLessThan(0.00015);
      }
      const other = parkedFromModels(spots)!.getObjectByName(body.name) as THREE.InstancedMesh;
      expect(other.geometry.attributes.position).not.toBe(points);
      expect(other.geometry.index).not.toBe(body.geometry.index);
      expect(other.material).not.toBe(body.material);
    } finally {
      load.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
