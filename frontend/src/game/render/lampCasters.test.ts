import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { streetLights } from './fixedProps';
import { lampCasters } from './lampCasters';
import { SHADOW_LAYER } from './viewLayers';

function faces(group: THREE.Group, sources?: readonly THREE.Vector3[]) {
  group.updateMatrixWorld(true);
  const out: THREE.Vector3[][] = [];
  lampCasters(group, (a, b, c) => out.push([a.clone(), b.clone(), c.clone()]), sources);
  return out;
}

function panel(name: string, w = 1, h = 1) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial());
  mesh.name = name;
  return mesh;
}

describe('lampCasters', () => {
  it('reads the same wall from float triples, normalised bytes and interleaved attributes', () => {
    const wall = panel('utility-poles', 2, 2);
    const root = new THREE.Group().add(wall);
    const expected = faces(root);
    expect(expected).toHaveLength(2);
    const g = wall.geometry;
    const xyz = Array.from(g.attributes.position.array);
    g.setAttribute('position', new THREE.Int8BufferAttribute(xyz.map((v) => v * 127), 3, true));
    expect(faces(root)).toEqual(expected);
    const stride = xyz.flatMap((v, i) => i % 3 ? [v] : [42, v]);
    const interleaved = new THREE.InterleavedBuffer(new Float32Array(stride), 4);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(interleaved, 3, 1));
    expect(faces(root)).toEqual(expected);
  });

  it('reads interleaved signed shorts exactly on the parked wing inside lamp range', () => {
    const data = new THREE.InterleavedBuffer(new Int16Array([
      9, -32768, 127, -12000, 1,
      8,  32767, 127,   4567, 2,
      7, -12345, 127,  20000, 3,
    ]), 5);
    const p = new THREE.InterleavedBufferAttribute(data, 3, 1, true);
    const g = new THREE.BufferGeometry().setAttribute('position', p).setIndex([2, 0, 1]);
    const fleet = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(), 2);
    fleet.name = 'parked-airframe';
    fleet.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1000, 0, 0));
    fleet.setMatrixAt(1, new THREE.Matrix4().makeRotationY(0.37).setPosition(-2, 1, 3));
    const world = new THREE.Matrix4();
    fleet.getMatrixAt(1, world);
    const expected = [2, 0, 1].map(i => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(world));
    expect(faces(new THREE.Group().add(fleet), [new THREE.Vector3(0, 7, 0)])).toEqual([expected]);
  });

  it('uses world positions and the live instance count, index and draw range', () => {
    const root = new THREE.Group(), group = new THREE.Group();
    root.add(group);
    root.position.set(92, 3, 60);
    group.name = 'utility-poles';
    group.rotation.y = Math.PI / 2;
    const g = new THREE.PlaneGeometry(1, 2);
    g.setDrawRange(3, 3);
    const inst = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial(), 3);
    inst.position.set(1, 2, 3);
    inst.count = 2;
    inst.setMatrixAt(0, new THREE.Matrix4().makeTranslation(4, 5, 6));
    inst.setMatrixAt(1, new THREE.Matrix4().makeRotationY(0.4).setPosition(-2, 1, 0));
    group.add(inst);
    const triangles = faces(root);
    expect(triangles).toHaveLength(2);
    for (const [i, tri] of triangles.entries()) {
      const m = new THREE.Matrix4();
      inst.getMatrixAt(i, m);
      for (const [j, p] of tri.entries()) {
        const v = new THREE.Vector3().fromBufferAttribute(g.attributes.position, g.index!.getX(j + 3));
        expect(p.distanceTo(v.applyMatrix4(m).applyMatrix4(inst.matrixWorld))).toBeLessThan(1e-6);
      }
    }
    expect(faces(root)).toEqual(triangles);
  });

  it('takes only the continuous far rail even while the near LOD is visible', () => {
    const far = panel('roadside-steel-far-12');
    far.visible = false;
    far.position.x = 20;
    const near = panel('roadside-steel-12');
    const group = new THREE.Group().add(near, far);
    const before = faces(group);
    expect(before).toHaveLength(2);
    expect(before.flat().every(p => p.x >= 19.5)).toBe(true);
    near.visible = false;
    far.visible = true;
    expect(faces(group)).toEqual(before);
  });

  it('omits dynamic, masked, transmissive and auxiliary draws even on known batches', () => {
    const g = new THREE.Group();
    for (const name of ['road', 'terrain-near', 'trees', 'town-parked-raijin', 'turbines', 'guardrails']) g.add(panel(name));
    for (const flags of [
      { maskNode: {} }, { positionNode: {} }, { opacityNode: {} }, { alphaTest: 0.5 }, { alphaHash: true },
      { alphaMap: new THREE.Texture() }, { transparent: true }, { transmission: 1 }, { opacity: 0.8 },
    ]) {
      const m = panel('town-house');
      Object.assign(m.material, flags);
      g.add(m);
    }
    const copy = panel('town-house');
    copy.layers.set(SHADOW_LAYER);
    g.add(copy);
    expect(faces(g)).toEqual([]);
  });

  it('leaves the shed and finish lighting clear while retaining piers, small signs and low walls', () => {
    const roof = panel('town-hotel', 18, 14);
    roof.rotation.x = Math.PI / 2;
    const g = new THREE.Group().add(roof, panel('roadside-formed', 12, 0.5), panel('gantries', 14, 1),
      panel('touge-structures-metal', 12, 0.4), panel('touge-structures-signs', 11.4, 1.78));
    expect(faces(g)).toEqual([]);
    g.add(panel('roadside-formed', 0.45, 5), panel('touge-structures-signs', 4.2, 1.32));
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.44).toNonIndexed(), new THREE.MeshBasicMaterial());
    wall.name = 'town-concrete';
    g.add(wall);
    expect(faces(g)).toHaveLength(6);
  });

  it('uses one open shaft per street light across all material pieces and three view lists', () => {
    const piece = { material: new THREE.MeshStandardMaterial(), geometry: new THREE.BoxGeometry(), moving: false };
    const model = { size: new THREE.Vector3(), pivot: null, pieces: [piece, piece] };
    const places = [-10, 10].map(x => ({
      matrix: new THREE.Matrix4().makeRotationY(0.63).setPosition(x, 3, 2), light: new THREE.Color(),
    }));
    const lights = streetLights(model, places, []);
    lights.position.y = -4;
    const triangles = faces(lights);
    expect(triangles).toHaveLength(24);
    for (const x of [-10, 10]) {
      const post = triangles.filter(([a]) => Math.abs(a.x - x) < 0.1);
      expect(post).toHaveLength(12);
      for (const tri of post) {
        expect(tri.every(p => Math.hypot(p.x - x, p.z - 2) < 0.1)).toBe(true);
        expect(Math.min(...tri.map(p => p.y))).toBeCloseTo(-1);
        expect(Math.max(...tri.map(p => p.y))).toBeCloseTo(5.26);
      }
    }
  });
});
