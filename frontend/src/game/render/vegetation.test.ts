import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Forest, loadVegetation, plantModel, towardsLight, type Planted, type PlantModel } from './vegetation';
import { SPECIES, TREE_SETS } from './vegetationPlanting';
import { forestInstances, IMPOSTOR_STRIDE, STRIDE } from './forestInstances';

const trees = [...new Set([...TREE_SETS.touge, ...TREE_SETS.autobahn])];
const ids = [...trees, 'yabu', 'sasa', 'shida', 'kusa', 'susuki'];
const full = new Map<string, PlantModel>();
const lite = new Map<string, PlantModel>();
const compact = new Map<string, PlantModel>();

beforeAll(async () => {
  // Decode the shipped geometry. Stand in for the browser's WebP decoder
  // with the repeating samplers imported by GLTFLoader.
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
    this.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => {
      const t = new THREE.Texture();
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    } }));
    return this.parseAsync(new Uint8Array(readFileSync(new URL(`../../../public${url}`, import.meta.url))).buffer, '');
  });
  try {
    for (const [tier, set] of [['compact', compact], ['full', full], ['lite', lite]] as const) {
      await loadVegetation(ids, tier);
      for (const id of ids) set.set(id, plantModel(id)!);
    }
  } finally {
    load.mockRestore();
  }
});

function tree(z: number): Planted {
  return { species: 0, variant: 0, x: 0, y: 0, z, scale: 1, girth: 1, tint: 0.5, yaw: Math.PI / 2, seed: 0.5 };
}

const forestOf = (model: PlantModel, plants: Planted[]) => new Forest([{ model, look: {} }], plants, {
  ranges: [28, 80, 190], shadows: 0, prepass: true,
});

it('packs a stable order into disjoint mesh and shadow ranges, leaving far trees in the cards alone', () => {
  const plants: Planted[] = [
    { ...tree(6), order: 2, casts: 'baked' },
    { ...tree(7), order: 1 },
    { ...tree(1), order: 1, casts: false },
    { ...tree(-3), order: 4 },
    { ...tree(10), order: 3, far: true },
  ];
  const species = [{ model: full.get('sugi')!, look: {} }];
  const { chunks, total, totalCast, counts, all } = forestInstances(species, plants, { shadows: 60 });
  const z = (rows: Float32Array, stride: number) => Array.from(rows).filter((_, i) => i % stride === 2);
  expect(plants.map(p => p.z)).toEqual([6, 7, 1, -3, 10]);
  expect([total[0], totalCast[0], counts[0]]).toEqual([4, 2, 5]);
  expect(chunks).toHaveLength(2);
  const near = chunks[0].sets.get(0)!, cast = chunks[0].casters.get(0)!;
  expect(z(near, STRIDE)).toEqual([7, 1, 6]);
  expect(z(cast, STRIDE)).toEqual([7]);
  expect(z(chunks[1].sets.get(0)!, STRIDE)).toEqual([-3]);
  expect(z(all[0], IMPOSTOR_STRIDE)).toEqual([7, 1, 6, 10, -3]);
  expect(near.buffer).toBe(cast.buffer);
  expect(cast.byteOffset).toBeGreaterThanOrEqual(near.byteOffset + near.byteLength);
  expect([chunks[0].z, chunks[0].radius]).toEqual([4, 3]);
  const off = forestInstances(species, plants, { shadows: 0, impostors: false });
  expect(off.chunks.every(c => !c.casters.size)).toBe(true);
  expect(off.all[0]).toHaveLength(0);
});

describe('compact foliage', () => {
  it('keeps each height and atlas row of the medium model with only the shared meshes', () => {
    for (const id of ids) {
      const low = compact.get(id)!, reference = lite.get(id)!;
      expect(low.variants.length, id).toBe(reference.variants.length);
      expect(low.leafN, id).toBeNull();
      expect(low.impN, id).toBeNull();
      for (const [i, v] of low.variants.entries()) {
        const original = reference.variants[i];
        expect(v.impostor, id).toEqual(original.impostor);
        for (const level of [1, 2]) {
          const geo = v.lods[level]!, source = original.lods[level]!;
          geo.computeBoundingBox();
          source.computeBoundingBox();
          expect(geo.boundingBox!.max.y, id).toBeCloseTo(source.boundingBox!.max.y, 4);
          expect(geo.index!.count, id).toBe(reference.variants[0].lods[level]!.index!.count);
        }
      }
    }
  });

  it('draws one cutout per visible level including the distant crowns, with no shadow meshes', () => {
    const model = compact.get('sugi')!;
    const forest = new Forest([{ model, look: {} }], [tree(7), tree(48), tree(300)], {
      ranges: [0, 30, 80], compact: true, shadows: 0, single: [false, true, true, true],
    });
    forest.update(new THREE.Vector3());
    expect(forest.stats().levels.map(l => l.draws)).toEqual([0, 1, 1, 0, 1]);
    expect(forest.group.children.length).toBe(3);
    for (const mesh of forest.group.children) {
      const mat = (mesh as THREE.Mesh).material as THREE.Material & { maskNode?: unknown };
      expect(mat.maskNode).toBeTruthy();
      expect(mat.depthWrite).toBe(true);
    }
  });
});

describe('foliage silhouettes', () => {
  it('keeps a bent pine leaning the same way through both shared levels and the shadow', () => {
    const model = full.get('akamatsu')!;
    for (const v of [0, 1, 2]) {
      const p = { ...tree(0), variant: v + 3 };
      const forest = new Forest([{ model, look: SPECIES.akamatsu.look }], [p], {
        ranges: [28, 80, 190], shadows: 60, single: [false, true, true, true],
      });
      const geometry = (name: string) => (forest.group.getObjectByName(`akamatsu-${name}`) as THREE.Mesh).geometry;
      const yaw = (name: string) => geometry(name).getAttribute('instA').getW(0);
      // Use the actual vertices as a proxy for the crown centre, in metres from the root.
      const centre = (name: string) => {
        const pos = geometry(name).getAttribute('position'), sum = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          sum.x += pos.getX(i);
          sum.z += pos.getZ(i);
        }
        return sum.multiplyScalar(geometry(name).getAttribute('instB').getX(0) / pos.count)
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw(name));
      };
      forest.update(new THREE.Vector3(0, 0, 10));
      expect(yaw(`v${v}-lod0`)).toBeCloseTo(p.yaw);
      expect(yaw('impostors')).toBeCloseTo(p.yaw);
      const near = centre(`v${v}-lod0`), shadow = yaw('v0-shadow');
      for (const [level, distance] of [[1, 40], [2, 110]]) {
        forest.update(new THREE.Vector3(0, 0, distance));
        const name = `v0-lod${level}`;
        expect(yaw(name)).toBe(shadow);
        expect(centre(name).distanceTo(near)).toBeLessThan(0.65);
      }
    }
  });

  it('keeps a broadleaf\'s own outline from level to level where it is asked for, and one shape in the shadow map', () => {
    const plants = [0, 1, 2].map((variant) => ({ ...tree(0), variant })), model = full.get('buna')!;
    const names = (outlines: boolean) => new Forest([{ model, look: SPECIES.buna.look }], plants, { ranges: [24, 72, 180], shadows: 60, single: [false, true, true, true], outlines })
      .group.children.map((m) => m.name).filter((n) => /-(lod[12]|shadow)$/.test(n)).sort();
    expect(names(true)).toEqual(['v0-lod1', 'v0-lod2', 'v0-shadow', 'v1-lod1', 'v1-lod2', 'v2-lod1', 'v2-lod2'].map((n) => `buna-${n}`));
    expect(names(false)).toEqual(['v0-lod1', 'v0-lod2', 'v0-shadow'].map((n) => `buna-${n}`));
  });

  it('keeps the opaque bark band out of the opposite edge on shrinking cards', () => {
    for (const set of [full, lite]) for (const id of ids) {
      const model = set.get(id)!;
      for (const t of [model.leaf, model.leafN, ...(trees.includes(id) ? [model.imp, model.impN] : [])]) {
        expect(t?.wrapT, id).toBe(THREE.ClampToEdgeWrapping);
        expect(t?.wrapS, id).toBe(THREE.ClampToEdgeWrapping);
      }
    }
  });

  it('places each shadow hull in the right row of its own crown atlas at both resolutions', () => {
    for (const id of trees) for (const set of [full, lite]) {
      const model = set.get(id)!;
      expect(model.imp, id).toBeTruthy();
      for (const v of model.variants) {
        const { position, atlas: uv } = v.hull!.attributes;
        const frame = v.impostor!;
        let error = 0;
        for (let i = 0; i < position.count; i++) {
          // (a metre in the picture across, a metre up, the ground's own v, the row's upper edge, for the shader to ask at any height)
          const v = uv.getZ(i) - position.getY(i) * uv.getY(i), h = frame.base + (1 - (v - frame.cell[1]) / frame.cell[3]) * frame.height;
          error = Math.max(error, Math.abs(h - position.getY(i)), Math.abs(uv.getX(i) * frame.half - 0.5), Math.abs(uv.getW(i) - frame.cell[1]));
          // (from the ground to the top never another tree's row)
          expect(uv.getZ(i), id).toBeLessThan(frame.cell[1] + frame.cell[3] + 1e-6);
        }
        expect(error, id).toBeLessThan(0.001);
      }
    }
  });

  it('crops empty sky without cutting into the source crown or rescaling the UVs, also on lite', () => {
    for (const id of trees) for (const set of [full, lite]) {
      const forest = forestOf(set.get(id)!, [tree(300)]);
      const card = forest.group.getObjectByName(`${id}-impostors`) as THREE.Mesh;
      const first = forest.group.getObjectByName(`${id}-impostors-first`) as THREE.Mesh;
      expect(first.geometry).toBe(card.geometry);
      const { position, uv } = card.geometry.attributes;
      const top = position.getY(2);
      expect(top, id).toBeLessThan(1);
      for (let i = 0; i < 4; i++) expect(uv.getY(i)).toBe(position.getY(i));
      for (const v of full.get(id)!.variants) {
        const g = v.lods[0]!, frame = v.impostor!;
        g.computeBoundingBox();
        expect(frame.base + top * frame.height, id).toBeGreaterThan(g.boundingBox!.max.y);
      }
    }
  });

  it('locks only the distant hills to individual atlas views in the original buffer', () => {
    const plants = Array.from({ length: 8 }, (_, i) => ({ ...tree(400), far: true, yaw: i * Math.PI / 4 }));
    const forest = forestOf(full.get('sugi')!, [tree(15), ...plants]);
    forest.update(new THREE.Vector3());
    const card = forest.group.getObjectByName('sugi-impostors') as THREE.Mesh;
    const data = card.geometry.getAttribute('instA') as THREE.InterleavedBufferAttribute;
    expect(data.data.stride).toBe(12);
    expect(data.getW(0)).toBeCloseTo(Math.PI / 2);
    expect(plants.map((_, i) => data.getW(i + 1))).toEqual([8, 15, 14, 13, 12, 11, 10, 9]);
    expect(forest.stats().levels[4]).toMatchObject({ draws: 2, instances: 9 });
  });

  it('reserves the whole camera stride on both sides of the sapling LOD band', () => {
    // At 3.1x the distance, lod2 spans 21.3–61.3 m. Both trees can enter
    // that interval before the viewer has moved the 8 m to the next pick.
    const forest = forestOf(full.get('buna')!, [15, -68].map((z) => ({ ...tree(z), small: 3.1 })));
    forest.update(new THREE.Vector3());
    expect(forest.stats().levels[2].instances).toBe(2);
    forest.update(new THREE.Vector3(0, 0, -7.5));
    expect(forest.stats().levels[2].instances).toBe(2);
    forest.update(new THREE.Vector3(0, 0, -100));
    expect(forest.stats().levels[2].instances).toBe(1);
  });
});

describe('forest frustum', () => {
  it('keeps a tree behind the eye in the shadow map and restores it when the eye turns', () => {
    const cam = new THREE.PerspectiveCamera(60, 1);
    const forest = new Forest([{ model: full.get('sugi')!, look: {} }], [tree(19)], {
      ranges: [28, 80, 190], shadows: 60, prepass: true,
    });
    const check = (visible: boolean) => {
      forest.update(cam.position, cam);
      const { levels } = forest.stats();
      expect(levels[0].draws).toBe(visible ? 2 : 0);
      expect(levels[3]).toMatchObject({ draws: 1, instances: 1 });
      expect(levels[4]).toMatchObject({ draws: 2, instances: 1 });
    };
    check(false);
    cam.rotateY(Math.PI);
    check(true);
    cam.rotateY(Math.PI);
    check(false);
    forest.update(cam.position);
    expect(forest.stats().levels[0].draws).toBe(2);
  });

  it('refreshes the vertical planes on roll alone and accepts a crown with its root outside the picture', () => {
    const cam = new THREE.PerspectiveCamera(40, 3);
    const high = { ...tree(-17), y: 13, scale: 0.1 };
    const forest = forestOf(full.get('sugi')!, [high]);
    forest.update(cam.position, cam);
    expect(forest.stats().levels[0].instances).toBe(0);
    cam.rotateZ(Math.PI / 2);
    forest.update(cam.position, cam);
    expect(forest.stats().levels[0].instances).toBe(1);
    cam.rotateZ(-Math.PI / 2);
    cam.fov = 90;
    cam.updateProjectionMatrix();
    forest.update(cam.position, cam);
    expect(forest.stats().levels[0].instances).toBe(1);
    cam.fov = 40;
    cam.updateProjectionMatrix();
    cam.position.y = 10;
    const low = forestOf(full.get('sugi')!, [tree(-17)]);
    low.update(cam.position, cam);
    expect(low.stats().levels[0].instances).toBe(1);
  });

  it('restores the end of a batch inside a stride without another upload', () => {
    const cam = new THREE.PerspectiveCamera(60, 1);
    const forest = forestOf(full.get('buna')!, [tree(-12), tree(-29)]);
    forest.update(cam.position, cam);
    const mesh = forest.group.getObjectByName('buna-v0-lod0') as THREE.Mesh;
    const data = (mesh.geometry.getAttribute('instA') as THREE.InterleavedBufferAttribute).data;
    const version = data.version;
    expect(forest.stats().levels[0].instances).toBe(1);
    cam.position.z = -1.5;
    forest.update(cam.position, cam);
    expect(forest.stats().levels[0].instances).toBe(2);
    expect(data.version).toBe(version);
  });

  it('preserves selection order even when the buffer fills', () => {
    const cam = new THREE.PerspectiveCamera(60, 1);
    cam.position.z = 15;
    const plants = [tree(30), tree(1)].map(p => ({ ...p, scale: 0.3 }));
    const forest = new Forest([{ model: full.get('sugi')!, look: {} }], plants, {
      ranges: [28, 80, 190], shadows: 0, capacity: [1, 1, 1, 1],
    });
    forest.update(cam.position, cam);
    expect(forest.stats().levels[0].instances).toBe(0);
    cam.rotateY(Math.PI);
    forest.update(cam.position, cam);
    expect(forest.stats().levels[0].instances).toBe(1);
  });
});

describe('the trees in a shadow map', () => {
  it('are drawn from the sun on, each with all of its numbers, and no other row is touched', () => {
    const n = 40, rows = new Float32Array((n + 1) * STRIDE).map((_, i) => (i % STRIDE === 0 ? ((i / STRIDE) * 37) % 101 : i)), sun = new THREE.DirectionalLight();
    sun.position.set(10, 3, 0), sun.target.position.set(4, 3, 0);
    const before = Array.from({ length: n + 1 }, (_, i) => rows.slice(i * STRIDE, (i + 1) * STRIDE).join());
    towardsLight(rows, n, sun);
    const after = Array.from({ length: n + 1 }, (_, i) => rows.slice(i * STRIDE, (i + 1) * STRIDE).join()), x = after.slice(0, n).map((r) => +r.split(',')[0]);
    expect(x).toEqual([...x].sort((a, b) => b - a)), expect(after[n]).toBe(before[n]);
    expect([...after].sort()).toEqual([...before].sort());
  });
});
