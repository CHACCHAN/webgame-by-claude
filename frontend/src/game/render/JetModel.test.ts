import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { buildJet, loadJetModel } from './JetModel';
import { jetLightSources } from './jetGround';

const su47 = CAR_SPECS.su47;

describe('the packed Su-47', () => {
  // Exercise the game loader and the moving rig, substituting only the file read and image decoding.
  beforeAll(async () => {
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementationOnce(async function (this: GLTFLoader) {
      this.register((parser) => {
        parser.loadTextureImage = async (_index, source) =>
          Object.assign(new THREE.Texture(), { name: parser.json.images[source].name });
        return { name: 'testImages' };
      });
      const file = new URL('../../../public/models/jets/su47.glb', import.meta.url);
      return this.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
    });
    try {
      await loadJetModel('su47');
    } finally {
      load.mockRestore();
    }
    expect(buildJet(su47).fromModel).toBe(true);
  });

  it('retains the small faces at the tips after position quantisation', () => {
    const tri = new THREE.Triangle();
    const body = buildJet(su47).root.getObjectByName('body')!;
    body.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const { index, attributes } = o.geometry;
      let collapsed = 0;
      for (let i = 0; i < index.count; i += 3) {
        tri.a.fromBufferAttribute(attributes.position, index.getX(i));
        tri.b.fromBufferAttribute(attributes.position, index.getX(i + 1));
        tri.c.fromBufferAttribute(attributes.position, index.getX(i + 2));
        if (!tri.getArea()) collapsed++;
      }
      expect(collapsed, o.name).toBe(0);
    });
  });

  it('keeps the seat head box and both telescopic tubes under the glass', () => {
    const rig = buildJet(su47);
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    for (const x of [-0.19, 0, 0.19]) {
      for (const z of [1.76, 1.8, 1.84]) {
        ray.ray.origin.set(x, 5, z);
        const [top] = ray.intersectObject(rig.root);
        expect((top.object as THREE.Mesh).material).toBe(rig.materials.glass);
      }
    }
  });

  it('carries the numerals on the skin with no second plate above it', () => {
    const { root } = buildJet(su47);
    for (const side of [-1, 1]) {
      for (const y of [2.2, 2.3, 2.5]) {
        const origin = new THREE.Vector3(side, y, 3.25);
        const ray = new THREE.Raycaster(origin, new THREE.Vector3(-side, 0, 0), 0, 0.4);
        expect(ray.intersectObject(root)).toHaveLength(1);
      }
    }
  });

  it('keeps the deck bulkhead behind the liners of both exhausts', () => {
    const { root, jet } = buildJet(su47);
    const body = root.getObjectByName('body')!;
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
    expect(jet.nozzles).toHaveLength(2);
    for (const { pos, radius } of jet.nozzles) {
      expect(radius).toBeCloseTo(0.745, 2);
      expect(pos.z).toBeCloseTo(-11.7, 2);
      for (const dy of [-0.4, 0, 0.4]) {
        ray.ray.origin.set(pos.x, pos.y + dy, pos.z - 1);
        const [first] = ray.intersectObject(body);
        expect(first.object.name).toBe(pos.x > 0 ? 'nozzle_l' : 'nozzle_r');
      }
    }
  });

  it('carries a highlight smoothly across both wing roots', () => {
    const body = buildJet(su47).root.getObjectByName('body')!;
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const normal = (x: number, z: number) => {
      ray.ray.origin.set(x, 4, z);
      const [hit] = ray.intersectObject(body);
      return hit.normal!.transformDirection(hit.object.matrixWorld);
    };
    for (const side of [-1, 1]) {
      for (const z of [-3.4, -4.4, -5.4, -6.2]) {
        const a = normal(1.99 * side, z), b = normal(2.01 * side, z);
        expect(THREE.MathUtils.radToDeg(a.angleTo(b))).toBeLessThan(4);
      }
    }
  });

  it('bridges each moving root at its pitch axis and leaves room to turn beside it', () => {
    const { root, jet } = buildJet(su47);
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 0.24);
    for (const pitch of [0, 0.15, 0.3]) {
      jet.setPitch(pitch);
      root.updateMatrixWorld(true);
      for (const side of [-1, 1]) {
        for (const [x, y, z] of [[2.02, 2.69, -0.65], [2.68, 2.52, -10.8]]) {
          ray.ray.origin.set((x - 0.003) * side, y + 0.12, z);
          expect(ray.intersectObject(root).length).toBeGreaterThan(0);
          ray.ray.origin.z += 0.25;
          expect(ray.intersectObject(root)).toHaveLength(0);
        }
      }
    }
  });

  it('puts a closed volume on each lip with separate throttle state and one shader', () => {
    const { root, jet } = buildJet(su47);
    root.updateMatrixWorld(true);
    const jets = root.children.filter(o => o.userData.flame) as THREE.Mesh<THREE.BufferGeometry, MeshBasicNodeMaterial>[];
    expect(jets).toHaveLength(2);
    expect(jets[0].userData.flame).not.toBe(jets[1].userData.flame);
    expect(jets[0].material.colorNode).toBe(jets[1].material.colorNode);
    expect(jets[0].material).toMatchObject({ depthWrite: false, blending: THREE.AdditiveBlending });
    for (const { pos, radius, flame } of jet.nozzles) {
      const mesh = jets.find(o => o.userData.flame === flame)!;
      expect(mesh.position.equals(pos)).toBe(true);
      const ray = new THREE.Raycaster(pos.clone().add(new THREE.Vector3(0.04, 0.02, -12 * radius)), new THREE.Vector3(0, 0, 1));
      // The former open tube had no visible surface directly behind the engine.
      const hits = ray.intersectObject(mesh);
      expect(hits).toHaveLength(1);
      expect(hits[0].distance).toBeCloseTo(3 * radius, 4);
    }
    jet.update(root, 2, { spool: 1, afterburner: 0 });
    expect(jet.nozzles[0].flame.mil).toBeCloseTo(1, 3);
    jet.update(root, 2, { spool: 1, afterburner: 1 });
    expect(jet.nozzles[0].flame.ab).toBeGreaterThan(0.79);
    expect(jet.nozzles[0].flame.time).not.toEqual(jet.nozzles[1].flame.time);
  });

  it('drops dark, hidden and distant sources, and caps the shared pool', () => {
    const rig = buildJet(su47);
    const car = { rig, root: rig.root };
    const eye = new THREE.Vector3(0, 3, -15);
    expect(jetLightSources([car], eye)).toBe(0);
    rig.jet.update(rig.root, 2, { spool: 1, afterburner: 1 });
    expect(jetLightSources([car], eye)).toBe(2);
    expect(jetLightSources(Array(4).fill(car), eye)).toBe(6);
    rig.root.visible = false;
    expect(jetLightSources([car], eye)).toBe(0);
    rig.root.visible = true;
    rig.root.position.z += 200;
    expect(jetLightSources([car], eye)).toBe(0);
    expect(jetLightSources([], eye)).toBe(0);
  });

  it('keeps the fixed spray guard clear of the twin tyres through the steering range', () => {
    const { root, wheels, jet } = buildJet(su47);
    const steer = root.getObjectByName('steer_nose')!;
    const leg = root.getObjectByName('nose_leg_1') as THREE.Mesh;
    const p = new THREE.Vector3();
    const vertices = leg.geometry.getAttribute('position');
    for (const lock of [-1, -0.5, 0, 0.5, 1]) {
      wheels[0].pivot.rotation.y = THREE.MathUtils.degToRad(su47.maxSteerDeg * lock);
      jet.update(root, 0);
      root.updateMatrixWorld(true);
      const local = steer.matrixWorld.clone().invert().multiply(leg.matrixWorld);
      // In the axle frame each tyre fits inside a cylinder 240 mm wide, regardless of spin.
      let nearest = Infinity;
      for (let i = 0; i < vertices.count; i++) {
        p.fromBufferAttribute(vertices, i).applyMatrix4(local);
        if (Math.abs(Math.abs(p.x) - su47.frontTrack! / 2) < 0.12) nearest = Math.min(nearest, Math.hypot(p.y, p.z));
      }
      expect(nearest).toBeGreaterThan(su47.frontWheelRadius!);
      expect(nearest).toBeLessThan(su47.frontWheelRadius! + 0.1);
    }
  });
});
