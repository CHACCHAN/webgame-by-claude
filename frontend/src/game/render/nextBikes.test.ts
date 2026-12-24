import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { BIKE_SPECS } from '../vehicle/bikes';
import { COLORS } from '../vehicle/paints';
import { NEXT_BIKES, prepareBike } from './BikeModel';
import { adoptMaterials, modelAnchors, paintParts, schemePartNames } from './CarModel';

// The remodelled bikes beside the ones the game loads (docs/CAR_REMODEL.md): each keeps what the game reads in a bike.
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

describe.each([...NEXT_BIKES])('the remodelled %s', (id) => {
  const spec = BIKE_SPECS[id];

  it('stays within the budget of a bike with its rider', async () => {
    const next = await scene(`${id}.next`);
    const triangles = meshes(next).reduce((n, m) => n + m.geometry.index!.count / 3, 0);
    expect(triangles).toBeLessThanOrEqual(180_000);
    expect(statSync(url(`${id}.next`)).size).toBeLessThanOrEqual(3_000_000);
  });

  it('hangs its wheels and its bars where the present model has them, the tyres on the ground', async () => {
    const now = await scene(id), next = await scene(`${id}.next`);
    for (const n of ['spin_f', 'spin_r']) expect(at(next, n).distanceTo(at(now, n)), n).toBeLessThan(0.012);
    expect(next.getObjectByName('wheel_f')!.parent).toBe(next.getObjectByName('steer'));
    expect(next.getObjectByName('rider')!.parent).toBe(next.getObjectByName('body'));
    // (the helmet of its own: the rider's own view leaves it out, BikeRig.bare)
    expect(next.getObjectByName('head')!.parent).toBe(next.getObjectByName('rider'));
    // the steering axis, by its direction and where it meets the ground
    const axis = (root: THREE.Object3D) => {
      const steer = root.getObjectByName('steer')!, up = new THREE.Vector3(0, 1, 0).transformDirection(steer.matrixWorld), p = at(root, 'steer');
      return { up, foot: p.z - (up.z / up.y) * p.y };
    };
    const a = axis(now), b = axis(next);
    expect(a.up.angleTo(b.up)).toBeLessThan(0.035);
    expect(Math.abs(a.foot - b.foot)).toBeLessThan(0.03);
    for (const n of ['spin_f', 'spin_r']) {
      const p = new THREE.Vector3();
      let low = Infinity;
      for (const m of meshes(next.getObjectByName(n)!)) {
        if (m.material.name !== 'tire') continue;
        const v = m.geometry.attributes.position;
        for (let i = 0; i < v.count; i++) low = Math.min(low, p.fromBufferAttribute(v, i).applyMatrix4(m.matrixWorld).y);
      }
      expect(Math.abs(low), n).toBeLessThan(0.004);
    }
  });

  it('has its paint in one mesh a node, the seams in colour and clear coat, and normals every pipeline reads alike', async () => {
    const next = await scene(`${id}.next`);
    prepareBike(id, next, true);
    const { paint } = adoptMaterials(next, spec);
    expect(paint.map?.name).toBe('panel_seams');
    expect(paint.clearcoatMap).toBe(paint.map);
    expect(meshes(next).filter((m) => m.material === paint).length).toBeLessThanOrEqual(2);
    for (const m of meshes(next)) expect(m.geometry.attributes.normal.array, m.name).not.toBeInstanceOf(Int16Array);
    // one draw a material and moving node
    const seen = meshes(next).map((m) => {
      let node = m.parent!;
      while (node.parent && !/^(body|rider|head|steer|wheel_[fr]|spin_[fr])$/.test(node.name)) node = node.parent;
      return `${node.name}:${m.material.name}`;
    });
    expect(seen.length, seen.join(' ')).toBeLessThanOrEqual(24);
    // (the screen's two faces stay apart: the far one is drawn first)
    expect(seen.filter((k, i) => seen.indexOf(k) !== i && k !== 'body:glass')).toEqual([]);
  });

  it('has every part the paint schemes colour', async () => {
    const next = await scene(`${id}.next`);
    prepareBike(id, next, true);
    const names = new Set(meshes(next).map((m) => m.material.name));
    for (const n of schemePartNames(spec)) expect(names, n).toContain(n);
    for (const colour of COLORS[id]) paintParts(next, spec, colour);
  });

  it('has its lamps where the present model has them', async () => {
    const anchors = async (file: string, remodelled: boolean) => {
      const root = await scene(file);
      prepareBike(id, root, remodelled);
      return modelAnchors(root, adoptMaterials(root, spec), spec);
    };
    const now = await anchors(id, false), next = await anchors(`${id}.next`, true);
    for (const which of ['headlights', 'taillights'] as const) {
      expect(next[which].length).toBe(now[which].length);
      for (const p of next[which]) expect(Math.min(...now[which].map((q) => q.distanceTo(p))), which).toBeLessThan(0.1);
    }
  });
});
