import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { addShadowHulls, CAR_MOVED, CASTER_LAYER, namedModel, throwsShadow, weld } from './shadowHull';
import { markChanged } from '../fx/SpritePool';

const mat = (name: string, extra: THREE.MeshStandardMaterialParameters = {}) => Object.assign(new THREE.MeshStandardMaterial(extra), { name });
/** one part, one material, no groups (as a GLB's primitives arrive) */
const part = (geo: THREE.BufferGeometry, material: THREE.Material) => {
  geo.clearGroups();
  return new THREE.Mesh(geo, material);
};

/** a small car model as our GLBs have it: body with shell, trim, cabin and glass; one wheel pivot, turned, with its spinning tyre and rim */
function model() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'body';
  body.position.set(0, 0.3, 0);
  root.add(body);
  const shell = part(new THREE.BoxGeometry(1.8, 1, 4), mat('paint'));
  const trim = part(new THREE.BoxGeometry(1.9, 0.1, 0.2).translate(0, -0.4, 2), mat('trim'));
  trim.scale.set(1, -1, 1); // (a mirrored part: its triangles turn round in the hull)
  const cabin = part(new THREE.BoxGeometry(1.5, 0.6, 1.5), mat('interior'));
  const glass = part(new THREE.BoxGeometry(1.6, 0.5, 1.2).translate(0, 0.6, 0), mat('glass', { transparent: true, opacity: 0.5 }));
  body.add(shell, trim, cabin, glass);
  const pivot = new THREE.Group();
  pivot.name = 'wheel_fl';
  pivot.position.set(0.8, 0.3, 1.3);
  pivot.rotation.y = 0.3;
  const spin = new THREE.Group();
  spin.name = 'spin_fl';
  pivot.add(spin);
  const tyre = part(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 12).rotateZ(Math.PI / 2), mat('tire'));
  const rim = part(new THREE.CylinderGeometry(0.2, 0.2, 0.21, 12).rotateZ(Math.PI / 2), mat('rim', { side: THREE.DoubleSide }));
  const rim2 = part(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 8).rotateZ(Math.PI / 2), mat('rim', { side: THREE.DoubleSide }));
  spin.add(tyre, rim, rim2);
  root.add(pivot);
  return root;
}

/** as `CarVisual` decides who throws a shadow */
function casters(root: THREE.Object3D) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => void ((o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh)));
  const sorted = namedModel(meshes);
  for (const m of meshes) m.castShadow = throwsShadow(m, sorted);
  return meshes;
}

/** every triangle of the parts drawn into a shadow map (not what closes a car's one-sided shell, the last ones of its hull), in world space, each turned to start at its smallest corner (winding kept), sorted */
function shadowTriangles(root: THREE.Object3D, side: THREE.Side) {
  root.updateMatrixWorld(true);
  const out: string[] = [];
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.castShadow || (m.material as THREE.Material).side !== side) return;
    const pos = m.geometry.attributes.position;
    const index = m.geometry.index;
    const n = (index ? index.count : pos.count) - ((m.geometry.userData.lid as number | undefined) ?? 0);
    const flip = m.matrixWorld.determinant() < 0;
    for (let i = 0; i < n; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(m.matrixWorld);
      const keys = v.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`);
      if (flip) [keys[1], keys[2]] = [keys[2], keys[1]];
      const first = keys.indexOf([...keys].sort()[0]);
      out.push([0, 1, 2].map((k) => keys[(first + k) % 3]).join(' '));
    }
  });
  return out.sort();
}

describe('shadow hulls', () => {
  it('throw the same triangles as the parts they stand for, under the nodes that move', () => {
    const template = model();
    const before = model();
    casters(before);
    const clone = template.clone(true);
    casters(clone);
    const saved = addShadowHulls({ template, clone, moved: CAR_MOVED });
    // body: shell + trim (cabin throws none, the glass its own); the spinning wheel: tyre (FrontSide) alone, the two rims (DoubleSide)
    expect(saved).toBe(1 + 1);
    const hulls: THREE.Mesh[] = [];
    clone.traverse((o) => void (o.userData.shadowHull && hulls.push(o as THREE.Mesh)));
    expect(hulls.map((h) => h.parent!.name).sort()).toEqual(['body', 'spin_fl']);
    for (const h of hulls) {
      expect(h.layers.mask).toBe(1 << CASTER_LAYER);
      expect(h.castShadow).toBe(true);
    }
    const byName = (n: string) => {
      let m: THREE.Mesh | undefined;
      clone.traverse((o) => void ((o as THREE.Mesh).isMesh && !o.userData.shadowHull && ((o as THREE.Mesh).material as THREE.Material).name === n && (m ??= o as THREE.Mesh)));
      return m!;
    };
    expect(byName('paint').castShadow).toBe(false);
    expect(byName('trim').castShadow).toBe(false);
    expect(byName('glass').castShadow).toBe(true);
    expect(byName('tire').castShadow).toBe(true);
    expect(byName('interior').castShadow).toBe(false);
    for (const side of [THREE.FrontSide, THREE.DoubleSide]) expect(shadowTriangles(clone, side)).toEqual(shadowTriangles(before, side));
    // the wheel turns: the hull turns with it
    const spin = clone.getObjectByName('spin_fl')!;
    const spinBefore = before.getObjectByName('spin_fl')!;
    spin.rotation.x = spinBefore.rotation.x = 1.1;
    for (const side of [THREE.FrontSide, THREE.DoubleSide]) expect(shadowTriangles(clone, side)).toEqual(shadowTriangles(before, side));
    // a box over the vehicle stays the parts' own
    expect(new THREE.Box3().setFromObject(clone).equals(new THREE.Box3().setFromObject(before))).toBe(true);
    // each corner kept once (a box's 24 vertices are its 8 corners)
    const body = hulls.find((h) => h.parent!.name === 'body')!;
    const pos = body.geometry.attributes.position;
    const corners = new Set(Array.from({ length: pos.count }, (_, i) => `${pos.getX(i)},${pos.getY(i)},${pos.getZ(i)}`));
    expect(corners.size).toBe(pos.count);
    expect(pos.count).toBe(16);
  });

  it('weld only positions that are the same to the bit, and keep every triangle', () => {
    const geo = new THREE.BufferGeometry();
    // two triangles sharing an edge, given as six vertices; a seventh a hair off a shared one; -0 against 0
    const p = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 1 + 1e-6, 1, 0, -0, 0, 0, 0, 0, 0]);
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geo.setIndex([0, 1, 2, 3, 5, 4, 6, 8, 7]);
    const w = weld(geo);
    expect(w.attributes.position.count).toBe(6);
    const tri = (g: THREE.BufferGeometry) => Array.from(g.index!.array, (i) => Array.from(g.attributes.position.array.slice(3 * i, 3 * i + 3)).join(',')).join(' ');
    expect(tri(w)).toBe(tri(geo));
  });

  it('take nothing from a part that throws no shadow, and are made once per model', () => {
    const template = model();
    const a = template.clone(true);
    const b = template.clone(true);
    casters(a);
    casters(b);
    let shell: THREE.Mesh | undefined;
    b.traverse((o) => void (((o as THREE.Mesh).material as THREE.Material | undefined)?.name === 'paint' && (shell = o as THREE.Mesh)));
    shell!.castShadow = false;
    addShadowHulls({ template, clone: a, moved: CAR_MOVED });
    addShadowHulls({ template, clone: b, moved: CAR_MOVED });
    const hulls = (root: THREE.Object3D) => {
      const out: THREE.Mesh[] = [];
      root.traverse((o) => void (o.userData.shadowHull && out.push(o as THREE.Mesh)));
      return out;
    };
    expect(hulls(a).length).toBe(2);
    // (b's shell throws none: its body keeps its parts as they were)
    expect(hulls(b).map((h) => h.parent!.name)).toEqual(['spin_fl']);
    expect(hulls(b)[0].geometry).toBe(hulls(a).find((h) => h.parent!.name === 'spin_fl')!.geometry);
  });

  it('follow the clone’s own materials: a part made one-sided or see-through by the rig', () => {
    const template = model();
    // (the model's paint and glass two-sided and opaque, as a GLB's come; the rig gives the clone its own)
    template.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m?.name === 'paint' || m?.name === 'trim') m.side = THREE.DoubleSide;
      if (m?.name === 'glass') Object.assign(m, { transparent: false, opacity: 1 });
    });
    const before = template.clone(true);
    const clone = template.clone(true);
    for (const root of [before, clone])
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const own = (m.material as THREE.Material).clone();
        if (own.name === 'paint') own.side = THREE.FrontSide;
        if (own.name === 'glass') Object.assign(own, { transparent: true, opacity: 0.5 });
        m.material = own;
      });
    casters(before);
    casters(clone);
    addShadowHulls({ template, clone, moved: CAR_MOVED });
    const hulls: THREE.Mesh[] = [];
    clone.traverse((o) => void (o.userData.shadowHull && hulls.push(o as THREE.Mesh)));
    // (the body: paint alone is one-sided now and throws its own, trim two-sided: its hull is there for what closes the paint to the sun; the glass
    // throws its own)
    expect(hulls.map((h) => [h.parent!.name, h.geometry.userData.lid / 3])).toEqual([['body', 12], ['spin_fl', 0]]);
    for (const side of [THREE.FrontSide, THREE.DoubleSide]) expect(shadowTriangles(clone, side)).toEqual(shadowTriangles(before, side));
    // (and a clone that keeps the model's materials gets hulls of its own, not this one's)
    const plain = template.clone(true);
    casters(plain);
    addShadowHulls({ template, clone: plain, moved: CAR_MOVED });
    const plainHulls: THREE.Mesh[] = [];
    plain.traverse((o) => void (o.userData.shadowHull && plainHulls.push(o as THREE.Mesh)));
    expect(plainHulls.map((h) => h.parent!.name).sort()).toEqual(['body', 'spin_fl']);
  });

  it('leave a part the rig has moved under its node, or hidden, to throw its own', () => {
    const template = model();
    const clone = template.clone(true);
    casters(clone);
    let trim: THREE.Mesh | undefined;
    clone.traverse((o) => void (((o as THREE.Mesh).material as THREE.Material | undefined)?.name === 'trim' && (trim = o as THREE.Mesh)));
    trim!.position.y += 0.05;
    let rim: THREE.Mesh | undefined;
    clone.traverse((o) => void (((o as THREE.Mesh).material as THREE.Material | undefined)?.name === 'rim' && (rim ??= o as THREE.Mesh)));
    rim!.visible = false;
    expect(addShadowHulls({ template, clone, moved: CAR_MOVED })).toBe(0);
    expect(trim!.castShadow).toBe(true);
  });
});

describe('marked uploads', () => {
  it('run on where they meet and fold into one range when scattered', () => {
    const a = new THREE.BufferAttribute(new Float32Array(300), 3);
    const v = a.version;
    markChanged(a, 9, 3);
    markChanged(a, 12, 3);
    markChanged(a, 15, 3);
    expect(a.updateRanges).toEqual([{ start: 9, count: 9 }]);
    expect(a.version).toBeGreaterThan(v);
    markChanged(a, 60, 3);
    expect(a.updateRanges).toEqual([{ start: 9, count: 9 }, { start: 60, count: 3 }]);
    for (let i = 0; i < 40; i++) markChanged(a, 90 + 6 * i, 3);
    expect(a.updateRanges.length).toBeLessThanOrEqual(24);
    const covered = (i: number) => a.updateRanges.some((r) => i >= r.start && i < r.start + r.count);
    for (const i of [9, 17, 60, 62, 90, 90 + 6 * 39 + 2]) expect(covered(i)).toBe(true);
  });
});
