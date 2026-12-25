import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { BIKE_ORDER, BIKE_SPECS, type BikeId } from '../vehicle/bikes';
import { COLORS } from '../vehicle/paints';
import { prepareBike } from './BikeModel';
import { adoptMaterials, modelAnchors, paintParts, schemePartNames } from './CarModel';

// What the game reads in a bike's model (docs/CAR_REMODEL.md). The places are those of the first models (before 12-25),
// which the simulation, the camera and the records were made with: a new model keeps them.
type Places = { front: number[]; rear: number[]; axis: number[]; foot: number; head: number[]; tail: number[] };
const PLACES: Record<BikeId, Places> = {
  // hubs [height, z]; the steering axis' direction [y, z] and where it meets the ground (z); lamps [height, z]
  hayabusa: { front: [0.3, 0.7425], rear: [0.311, -0.7425], axis: [0.9121, -0.4099], foot: 0.8405, head: [0.8898, 0.8557], tail: [0.833, -1.0373] },
  ninjah2: { front: [0.3, 0.7275], rear: [0.326, -0.7275], axis: [0.907, -0.421], foot: 0.8305, head: [0.6894, 0.8379], tail: [0.973, -0.8015] },
  nsr250r: { front: [0.293, 0.6725], rear: [0.306, -0.6725], axis: [0.9188, -0.3947], foot: 0.7595, head: [0.7411, 0.7709], tail: [0.871, -0.95] },
};
const middle = ([y, z]: number[]) => new THREE.Vector3(0, y, z);
const url = (id: string) => new URL(`../../../public/models/bikes/${id}.glb`, import.meta.url);

async function scene(id: string) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register((parser) => {
    parser.loadTextureImage = async (_index, source) => Object.assign(new THREE.Texture(), { name: parser.json.images[source].name });
    return { name: 'testImages' };
  });
  const gltf = await loader.parseAsync(new Uint8Array(readFileSync(url(id))).buffer, '');
  gltf.scene.updateMatrixWorld(true);
  return gltf.scene;
}
const meshes = (root: THREE.Object3D) => {
  const list: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>[] = [];
  root.traverse((o) => { if (o instanceof THREE.Mesh) list.push(o as (typeof list)[number]); });
  return list;
};
const at = (root: THREE.Object3D, name: string) => root.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());

describe.each(BIKE_ORDER)('the model of the %s', (id) => {
  const spec = BIKE_SPECS[id];

  it('stays within the budget of a bike with its rider', async () => {
    const bike = await scene(id);
    const triangles = meshes(bike).reduce((n, m) => n + m.geometry.index!.count / 3, 0);
    expect(triangles).toBeLessThanOrEqual(180_000);
    expect(statSync(url(id)).size).toBeLessThanOrEqual(3_000_000);
  });

  it('hangs its wheels and its bars in their places, the tyres on the ground', async () => {
    const bike = await scene(id), places = PLACES[id];
    expect(at(bike, 'spin_f').distanceTo(middle(places.front))).toBeLessThan(0.012);
    expect(at(bike, 'spin_r').distanceTo(middle(places.rear))).toBeLessThan(0.012);
    expect(bike.getObjectByName('wheel_f')!.parent).toBe(bike.getObjectByName('steer'));
    expect(bike.getObjectByName('rider')!.parent).toBe(bike.getObjectByName('body'));
    // (the helmet of its own: the rider's own view leaves it out, BikeRig.bare)
    expect(bike.getObjectByName('head')!.parent).toBe(bike.getObjectByName('rider'));
    // the steering axis, by its direction and where it meets the ground
    const up = new THREE.Vector3(0, 1, 0).transformDirection(bike.getObjectByName('steer')!.matrixWorld), p = at(bike, 'steer');
    expect(up.angleTo(middle(places.axis))).toBeLessThan(0.035);
    expect(Math.abs(p.z - (up.z / up.y) * p.y - places.foot)).toBeLessThan(0.03);
    for (const n of ['spin_f', 'spin_r']) {
      const v = new THREE.Vector3();
      let low = Infinity;
      for (const m of meshes(bike.getObjectByName(n)!)) {
        if (m.material.name !== 'tire') continue;
        const a = m.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) low = Math.min(low, v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).y);
      }
      expect(Math.abs(low), n).toBeLessThan(0.004);
    }
  });

  it('has its paint in one mesh a node, the seams in colour and clear coat, and normals every pipeline reads alike', async () => {
    const bike = await scene(id);
    prepareBike(bike);
    const { paint } = adoptMaterials(bike, spec);
    expect(paint.map?.name).toBe('panel_seams');
    expect(paint.clearcoatMap).toBe(paint.map);
    expect(meshes(bike).filter((m) => m.material === paint).length).toBeLessThanOrEqual(2);
    for (const m of meshes(bike)) expect(m.geometry.attributes.normal.array, m.name).not.toBeInstanceOf(Int16Array);
    // one draw a material and moving node
    const seen = meshes(bike).map((m) => {
      let node = m.parent!;
      while (node.parent && !/^(body|rider|head|steer|wheel_[fr]|spin_[fr])$/.test(node.name)) node = node.parent;
      return `${node.name}:${m.material.name}`;
    });
    expect(seen.length, seen.join(' ')).toBeLessThanOrEqual(24);
    // (the screen's two faces stay apart: the far one is drawn first)
    expect(seen.filter((k, i) => seen.indexOf(k) !== i && k !== 'body:glass')).toEqual([]);
  });

  it('has every part the paint schemes colour', async () => {
    const bike = await scene(id);
    prepareBike(bike);
    const names = new Set(meshes(bike).map((m) => m.material.name));
    for (const n of schemePartNames(spec)) expect(names, n).toContain(n);
    for (const colour of COLORS[id]) paintParts(bike, spec, colour);
  });

  it('has its lamps in their places', async () => {
    const bike = await scene(id);
    prepareBike(bike);
    const { headlights, taillights } = modelAnchors(bike, adoptMaterials(bike, spec), spec);
    expect([headlights.length, taillights.length]).toEqual([1, 1]);
    expect(headlights[0].distanceTo(middle(PLACES[id].head))).toBeLessThan(0.1);
    expect(taillights[0].distanceTo(middle(PLACES[id].tail))).toBeLessThan(0.1);
  });
});
