import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { CAR_SPECS, type RoadCarId } from '../vehicle/carSpecs';
import { RidePose } from '../vehicle/ride';
import { NEXT_CARS, prepareCar } from './carAssets';
import { adoptMaterials, modelAnchors, registerCarTemplate, rigFromTemplate } from './CarModel';
import { CarVisual } from './CarVisual';
import { reverseSockets, wireOptics } from './rearOptics';
import { joinWheels } from './wheelDraw';

// The remodelled cars beside the ones the game loads (docs/CAR_REMODEL.md): each keeps what the game reads in a car.
const WHEELS = ['fl', 'fr', 'rl', 'rr'];
const url = (id: string) => new URL(`../../../public/models/cars/${id}.glb`, import.meta.url);

async function scene(id: string) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let sizes: number[] = [];
  loader.register((parser) => {
    sizes = (parser.json.images ?? []).map(() => 0);
    parser.loadTextureImage = async (_index, source) => Object.assign(new THREE.Texture(), { name: parser.json.images[source].name });
    return { name: 'testImages' };
  });
  const gltf = await loader.parseAsync(new Uint8Array(readFileSync(url(id))).buffer, '');
  expect(sizes.length).toBeGreaterThan(0);
  gltf.scene.updateMatrixWorld(true);
  return gltf.scene;
}
const meshes = (root: THREE.Object3D) => {
  const list: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>[] = [];
  root.traverse((o) => { if (o instanceof THREE.Mesh) list.push(o as (typeof list)[number]); });
  return list;
};

describe.each([...NEXT_CARS] as RoadCarId[])('the remodelled %s', (id) => {
  it('stays within the budget of a car', async () => {
    const next = await scene(`${id}.next`);
    const triangles = meshes(next).reduce((n, m) => n + m.geometry.index!.count / 3, 0);
    expect(triangles).toBeLessThanOrEqual(200_000);
    expect(statSync(url(`${id}.next`)).size).toBeLessThanOrEqual(3_000_000);
  });

  it('hangs its wheels where the present model has them', async () => {
    const now = await scene(id), next = await scene(`${id}.next`);
    for (const w of WHEELS) {
      const a = now.getObjectByName(`wheel_${w}`)!.getWorldPosition(new THREE.Vector3());
      const pivot = next.getObjectByName(`wheel_${w}`)!, b = pivot.getWorldPosition(new THREE.Vector3());
      expect(b.distanceTo(a), w).toBeLessThan(0.002);
      expect(next.getObjectByName(`spin_${w}`)!.parent).toBe(pivot);
    }
  });

  it('has one paint, its seams in colour and clear coat, and normals every pipeline reads alike', async () => {
    const next = await scene(`${id}.next`);
    prepareCar(id, next, true);
    const { paint } = adoptMaterials(next, CAR_SPECS[id]);
    expect(paint.map?.name).toBe('panel_seams');
    expect(paint.clearcoatMap).toBe(paint.map);
    const lid = (m: THREE.Object3D | null): boolean => !!m && (/^popup_/.test(m.name) || lid(m.parent));     // (a pop-up lamp's lid turns: a mesh of its own)
    expect(meshes(next).filter((m) => m.material === paint && !lid(m))).toHaveLength(1);
    for (const m of meshes(next)) expect(m.geometry.attributes.normal.array, m.name).not.toBeInstanceOf(Int16Array);
  });

  it('puts its lamps on both sides, close to where the present ones are', async () => {
    const anchors = async (file: string, remodelled: boolean) => {
      const root = await scene(file);
      prepareCar(id, root, remodelled);
      return modelAnchors(root, adoptMaterials(root, CAR_SPECS[id]), CAR_SPECS[id]);
    };
    const now = await anchors(id, false), next = await anchors(`${id}.next`, true);
    for (const which of ['headlights', 'taillights'] as const) {
      expect(next[which]).toHaveLength(2);
      const [a, b] = next[which];
      expect(a.x).toBeCloseTo(-b.x, 2);
      expect(a.y).toBeCloseTo(b.y, 2);
      expect(a.z).toBeCloseTo(b.z, 2);
      // (a lamp that turns round the corner as the real one does has its middle further forward: the U9's tail lamps, 23 cm)
      for (const p of next[which]) expect(Math.min(...now[which].map((q) => q.distanceTo(p))), which).toBeLessThan(0.25);
    }
  });

  it('draws its four wheels in two calls', async () => {
    const next = await scene(`${id}.next`);
    prepareCar(id, next, true);
    const rig = rigFromTemplate(next, CAR_SPECS[id]);
    joinWheels(rig);
    const names = meshes(rig.root).filter((m) => m.visible).map((m) => m.name);
    expect(names.filter((n) => n.startsWith('wheels-')).sort()).toEqual(['wheels-rim', 'wheels-tire']);
  });

  it('gives a bare metal body its own roughness and leaves the present one as it is', async () => {
    const spec = CAR_SPECS[id], metal = spec.bareMetal;
    if (!metal?.remodelled) return;
    for (const [name, remodelled, roughness] of [[id, false, metal.roughness], [`${id}.next`, true, metal.remodelled]] as const) {
      const root = await scene(name);
      prepareCar(id, root, remodelled);
      expect((rigFromTemplate(root, spec, { bodyColor: metal.colors[0] }).materials.paint as THREE.MeshPhysicalMaterial).roughness).toBe(roughness);
    }
  });

  it('has the same lamps at the back as the present model', async () => {
    // reversing lamps, fog lamp, high stop lamp, plate light: what `identifyOptics` found, and how many reversing lamps
    const kinds = async (file: string, remodelled: boolean) => {
      const root = await scene(file);
      prepareCar(id, root, remodelled);
      const found = [0, 0, 0, 0], p = new THREE.Vector3();
      let behind = true;
      for (const m of meshes(root)) {
        wireOptics(m, id, new THREE.Vector3());
        const attr = m.geometry.attributes.optics;
        for (let i = 0; i < (attr?.count ?? 0); i++) {
          const tag = [attr.getX(i), attr.getY(i), attr.getZ(i), attr.getW(i)];
          tag.forEach((v, k) => found[k] += v);
          if (tag.some(Boolean)) behind &&= p.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld).z < -1.5;
        }
      }
      expect(behind).toBe(true);
      return [found.map((n, k) => (n > 0 ? 'RFBP'[k] : '.')).join(''), reverseSockets(root).length] as const;
    };
    const [now, lamps] = await kinds(`${id}.next`, true), [then, before] = await kinds(id, false);
    // a plate may be new, with the light over it (the present Cybertruck carries an empty holder)
    expect([now.slice(0, 3), lamps]).toEqual([then.slice(0, 3), before]);
    if (then[3] === 'P') expect(now[3]).toBe('P');
  });

  it('keeps its arches off the tyres when the springs are down', async () => {
    const next = await scene(`${id}.next`);
    prepareCar(id, next, true);
    registerCarTemplate(id, next);
    const car = new CarVisual(CAR_SPECS[id], { headlights: false, shadows: false, rideHeight: 0 });
    try {
      const ride = new RidePose();
      const pose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), steer: 0, ride };
      car.syncFromPose(pose, 0);
      expect(car.rig.body.position.y).toBe(0);
      // the tyre's crown against the lip straight above the hub, both wheels of an axle deep in their arches
      for (const [axle, z] of [[0, 1], [2, -1]] as const) {
        ride.travel.splice(0, 4, 0, 0, 0, 0);
        ride.travel[axle] = ride.travel[axle + 1] = 0.08;
        car.syncFromPose(pose, 0);
        car.root.updateMatrixWorld(true);
        const hub = car.rig.wheels[axle].pivot.getWorldPosition(new THREE.Vector3());
        const ray = new THREE.Raycaster(new THREE.Vector3(2, hub.y + 0.312, hub.z), new THREE.Vector3(-1, 0, 0));
        const hit = ray.intersectObject(car.rig.body).find((h) => (h.object as THREE.Mesh).visible && !(h.object as THREE.Mesh).userData.shadowHull);
        expect(hit === undefined || hit.point.x < hub.x + 0.10 || (hit.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.name !== 'paint', `axle ${z}`).toBe(true);
      }
    } finally {
      car.dispose();
    }
  });
});
