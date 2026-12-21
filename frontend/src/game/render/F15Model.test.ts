import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { buildJet, jetModelKey, loadJetModel } from './JetModel';

const eagles = [CAR_SPECS.f15c, CAR_SPECS.f15j].flatMap((spec) =>
  spec.jet!.liveries.map(({ swatch, crew }) => ({ spec, swatch, crew, key: jetModelKey(spec, swatch) })),
);

describe.each(eagles)('the packed $key', ({ spec, swatch, crew, key }) => {
  const build = () => buildJet(spec, { bodyColor: swatch });

  // Use the game's loader and transforms. Only file access and the image decoder need substitutes in Node.
  beforeAll(async () => {
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementationOnce(async function (this: GLTFLoader) {
      this.register((parser) => {
        parser.loadTextureImage = async (index, source) => {
          const airframe = parser.json.materials.find((m: { name: string }) => m.name === 'airframe');
          if (index !== airframe.emissiveTexture.index) return new THREE.Texture();
          const bytes = await parser.getDependency('bufferView', parser.json.images[source].bufferView);
          const { data, info } = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
          return new THREE.DataTexture(new Uint8Array(data), info.width, info.height);
        };
        return { name: 'testImages' };
      });
      const file = new URL(`../../../public/models/jets/${key}.glb`, import.meta.url);
      return this.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
    });
    try {
      await loadJetModel(key);
    } finally {
      load.mockRestore();
    }
    // A missing two-seater can fall back to the single-seater.
    expect(build().root.getObjectByName(key)).toBeDefined();
  });

  it('keeps the thin wing and fin tips after quantisation', () => {
    const tri = new THREE.Triangle();
    build().root.getObjectByName('body')!.traverse((o) => {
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

  it('supports the tip pod on both fins', () => {
    const body = build().root.getObjectByName('body')!;
    const ray = new THREE.Raycaster();
    ray.far = 1; // exclude the other fin
    for (const side of [-1, 1]) {
      ray.ray.direction.set(-side, 0, 0);
      for (const y of [5.47, 5.505, 5.54]) {
        ray.ray.origin.set(side * 2.5, y, -8.46);
        expect(ray.intersectObject(body).length).toBeGreaterThan(0);
      }
    }
  });

  it('puts the formation strip on the outside of each fin', () => {
    const body = build().root.getObjectByName('body')!;
    const ray = new THREE.Raycaster();
    for (const side of [-1, 1]) for (const outside of [true, false]) {
      ray.ray.direction.set(outside ? -side : side, 0, 0);
      // Sample the actual WebP in the middle of the strip. The atlas layout varies between builds.
      let green = 0;
      for (const z of [-7.84, -7.91, -7.98, -8.05, -8.12]) {
        ray.ray.origin.set(side * (outside ? 2.5 : 0.5), 4.83, z);
        const [hit] = ray.intersectObject(body);
        const mat = (hit.object as THREE.Mesh).material as THREE.MeshStandardMaterial;
        const { data, width, height } = (mat.emissiveMap as THREE.DataTexture).image;
        if (!data) throw new Error('Missing airframe emissive map');
        const x = Math.floor(hit.uv!.x * width), y = Math.floor(hit.uv!.y * height);
        green += data[4 * (y * width + x) + 1];
      }
      expect(green / 5 > 60, `fin ${side}, outside=${outside}`).toBe(outside);
    }
  });

  it('keeps one aft formation light per side off the wing pylons', () => {
    const body = build().root.getObjectByName('body')!;
    const ray = new THREE.Raycaster();
    for (const side of [-1, 1]) {
      const green = (x: number, y: number, start: number, direction: number) => {
        ray.ray.direction.set(side * direction, 0, 0);
        let sum = 0;
        for (let i = 0; i < 5; i++) {
          ray.ray.origin.set(side * x, y, start - 0.10 * i);
          const [hit] = ray.intersectObject(body);
          const mat = (hit.object as THREE.Mesh).material as THREE.MeshStandardMaterial;
          const { data, width, height } = (mat.emissiveMap as THREE.DataTexture).image;
          if (!data) throw new Error('Missing airframe emissive map');
          sum += data[4 * (Math.floor(hit.uv!.y * height) * width + Math.floor(hit.uv!.x * width)) + 1];
        }
        return sum / 5;
      };
      expect(green(3.3, 2.03, -3.56, -1)).toBeLessThan(30); // pylon, outboard face
      expect(green(2.5, 2.03, -3.56, 1)).toBeLessThan(30); // pylon, inboard face
      expect(green(2.5, 2.15, -5.90, -1)).toBeGreaterThan(60); // outer shelf
    }
  });

  it('keeps both breaker horns of each seat under the canopy', () => {
    const { root, materials } = build();
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    for (const z of [3.66, 2.63].slice(0, crew)) {
      for (const x of [-0.13, 0.13]) {
        ray.ray.origin.set(x, 5, z);
        const [top] = ray.intersectObject(root);
        expect((top.object as THREE.Mesh).material === materials.glass, `canopy above ${x}, ${z}`).toBe(true);
      }
    }
  });

  it('exposes the lamp lenses ahead of the nose door', () => {
    const { root, materials } = build();
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
    for (const y of [1.19, 1.36]) {
      ray.ray.origin.set(0.013, y, 11);
      const [front] = ray.intersectObject(root);
      expect((front.object as THREE.Mesh).material === materials.headlight, `headlight at ${y}`).toBe(true);
    }
  });

  it('seats all three wheels and folds the legs inside the belly before they disappear', () => {
    const { root, jet } = build();
    const legs = ['gear_nose', 'gear_l', 'gear_r'].map((name) => root.getObjectByName(name)!);
    const box = new THREE.Box3();
    for (const leg of legs) expect(Math.abs(box.setFromObject(leg, true).min.y)).toBeLessThan(0.00015);
    jet.setGear(0.97999);
    root.updateMatrixWorld(true);
    for (const leg of legs) {
      expect(leg.visible).toBe(true);
      box.setFromObject(leg, true);
      expect(box.min.y).toBeGreaterThan(leg === legs[0] ? 1.65 : 1.45);
      expect(box.max.y).toBeLessThan(2.47); // cockpit floor
    }
  });

  it('leaves the diffusers and both exhaust liners open to view', () => {
    const { root, jet } = build();
    const body = root.getObjectByName('body')!, pipes = root.getObjectByName('nozzles')!;
    const ray = new THREE.Raycaster();
    expect(jet.nozzles).toHaveLength(2);
    for (const { pos, radius } of jet.nozzles) {
      // The flame origins come from the bounds of the combined nozzle mesh.
      expect(radius).toBeCloseTo(0.613, 2);
      expect(Math.abs(pos.x)).toBeCloseTo(0.672, 2);
      expect(pos.z).toBeCloseTo(-8.64, 2);
      const side = Math.sign(pos.x);
      ray.ray.set(new THREE.Vector3(side * 1.11, 1.85, 11), new THREE.Vector3(0, 0, -1));
      const [back] = ray.intersectObject(body);
      expect(back.point.z).toBeCloseTo(0.43, 2);
      for (const y of [1.75, 2.05, 2.35]) {
        ray.ray.set(new THREE.Vector3(side * 0.68, y, -12), new THREE.Vector3(0, 0, 1));
        const [first] = ray.intersectObjects([body, pipes]);
        expect(first.object === pipes, `exhaust at ${side}, ${y}`).toBe(true);
        expect(first.point.z).toBeGreaterThan(-7.3);
      }
    }
  });

  it('connects each stabilator at the pin and leaves a gap beside it as it turns', () => {
    const { root, jet } = build();
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 0.6);
    for (const pitch of [0, 0.15, 0.3]) {
      jet.setPitch(pitch);
      root.updateMatrixWorld(true);
      for (const side of [-1, 1]) {
        ray.ray.origin.set(side * 1.966, 2.42, -8.22);
        expect(ray.intersectObject(root).length).toBeGreaterThan(0);
        ray.ray.origin.z = -8.1;
        expect(ray.intersectObject(root)).toHaveLength(0);
      }
    }
  });
});
