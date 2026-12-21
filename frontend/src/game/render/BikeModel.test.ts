import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader, type GLTF, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Track } from '../track/Track';
import { OBORO_DOWNHILL } from '../track/courseDesign';
import { buildRoadCollider, buildRoadGeometry } from '../track/roadGeometry';
import { BIKE_ORDER, BIKE_SPECS, type BikeId } from '../vehicle/bikes';
import { COLORS } from '../vehicle/paints';
import { buildBike, loadBikeModels } from './BikeModel';
import { bikeTextures } from './bikeTextures';
import { adoptMaterials, modelAnchors, paintFinish, paintParts, schemePartNames } from './CarModel';
import { CarVisual } from './CarVisual';
import { mergeRigidParts } from './mergeParts';
import { throwsShadow } from './shadowHull';
import { measureBox } from './vehicleShade';

const reference = new Map<BikeId, THREE.Object3D>();
const decoded: string[] = [];
type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
function parts(root: THREE.Object3D) {
  const result: Part[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !o.userData.shadowHull) result.push(o as Part); });
  return result;
}

beforeAll(async () => {
  // Use the shipped GLBs and the actual bike loader, replacing just the file fetch and WebP decoder.
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async function (this: GLTFLoader, url: string) {
    this.register((parser) => {
      parser.loadTextureImage = async (_index, source) => {
        const name = parser.json.images[source].name;
        decoded.push(name);
        return Object.assign(new THREE.Texture(), { name });
      };
      return { name: 'testImages' };
    });
    const gltf = await this.parseAsync(new Uint8Array(readFileSync(new URL(`../../../public${url}`, import.meta.url))).buffer, '');
    const old = gltf.scene.clone(true);
    mergeRigidParts(old, { seeThrough: false });
    reference.set(url.split('/').pop()!.replace('.glb', '') as BikeId, old);
    return gltf;
  });
  try { await loadBikeModels(BIKE_ORDER); } finally { load.mockRestore(); }
});

describe('motorcycle templates', () => {
  it('shares the common tyre but decodes each rider’s own colours when loading concurrently', () => {
    expect(decoded.filter((s) => s === 'bike_tyre_base')).toHaveLength(1);
    expect(decoded.filter((s) => s === 'r_suit_base')).toHaveLength(BIKE_ORDER.length);
    const maps = (name: string) => BIKE_ORDER.map((id) => parts(buildBike(BIKE_SPECS[id]).root).find((m) => m.material.name === name)!.material.map);
    expect(new Set(maps('tire')).size).toBe(1);
    expect(new Set(maps('rider_suit')).size).toBe(BIKE_ORDER.length);
  });

  it('checks the actual WebP bytes and recovers if the garage evicts a donor during loading', async () => {
    const reader = (byte: number) => {
      const plugin = bikeTextures({
        json: {
          textures: [{ sampler: 0, extensions: { EXT_texture_webp: { source: 0 } } }],
          images: [{ name: 'bike_tyre_base', bufferView: 0 }],
          samplers: [{ wrapS: 33071 }], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
        },
        associations: new Map(),
        textureLoader: { loadAsync: async () => new THREE.Texture() },
        getDependency: async () => new Uint8Array([byte]).buffer,
        loadTextureImage: async () => new THREE.Texture(),
      } as unknown as GLTFParser);
      return { texture: plugin.loadTexture!(0)!, finish: plugin.afterRoot! };
    };
    const first = reader(1);
    const source = await first.texture;
    expect(await reader(2).texture).not.toBe(source);
    const next = reader(1);
    const copy = await next.texture;
    expect(copy).toBe(source);
    copy.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({ map: copy, emissiveMap: copy });
    const scene = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    source.dispose();
    await next.finish({ scene } as GLTF);
    expect(material.map).not.toBe(source);
    expect(material.map?.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(material.emissiveMap).toBe(material.map);
    // The parser which requested the image first can also be the last one to finish.
    const other = new THREE.MeshStandardMaterial({ map: source });
    const otherScene = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), other));
    await first.finish({ scene: otherScene } as GLTF);
    expect(other.map).toBe(material.map);
    material.map!.dispose();
  });

  it.each(BIKE_ORDER)('%s keeps the faces, shadows, screen order, anchors and shade with fewer draws', (id) => {
    const spec = BIKE_SPECS[id], before = reference.get(id)!.clone(true);
    const mats = adoptMaterials(before, spec);
    const rig = buildBike(spec);
    expect(rig.fromModel).toBe(true);
    expect(rig.anchors).toEqual(modelAnchors(before, mats, spec));
    const a = measureBox(before)!, b = measureBox(rig.lampParent!)!;
    expect([b.center, b.half]).toEqual([a.center, a.half]);
    const old = parts(before), now = parts(rig.root);
    const count = (ms: Part[]) => ms.reduce((n, m) => n + m.geometry.index!.count, 0);
    const casters = (ms: Part[]) => ms.filter((m) => throwsShadow(m, true))
      .map((m) => [m.material.name, m.material.side, m.geometry.index!.count]);
    expect(now.length).toBeLessThan(old.length * 0.75);
    expect(count(now)).toBe(count(old));
    expect(casters(now)).toEqual(casters(old));
    expect(now.filter((m) => m.material === rig.materials.glass).map((m) => m.name)).toEqual(['screen', 'screen_inner']);
    for (const m of now) {
      const { bikeFinish } = m.geometry.attributes;
      if (!bikeFinish) continue;
      const index = m.geometry.index!.array;
      let mixed = 0;
      for (let i = 0; i < index.length; i += 3) {
        const slot = bikeFinish.getW(index[i]);
        if (slot !== bikeFinish.getW(index[i + 1]) || slot !== bikeFinish.getW(index[i + 2])) mixed++;
      }
      expect(mixed).toBe(0);
    }
  });

  it.each(BIKE_ORDER)('%s retains moving nodes and every live paint and lamp on separate garage clones', (id) => {
    const spec = BIKE_SPECS[id], before = reference.get(id)!.clone(true);
    const mats = adoptMaterials(before, spec);
    const visual = new CarVisual(spec, { headlights: true, shadows: true, rideHeight: 0 });
    const { rig } = visual;
    const names = schemePartNames(spec).add('paint');
    const paints = (root: THREE.Object3D) => parts(root).filter((m) => names.has(m.material.name))
      .map(({ material: m }) => [m.name, m.color.toArray(), m.metalness, m.roughness]);
    for (const color of COLORS[id]) {
      visual.setColor(color);
      paintFinish(mats.paint, spec, color);
      paintParts(before, spec, color);
      expect(paints(rig.root)).toEqual(paints(before));
    }
    const anchor = new THREE.Group(), dt = 1 / 60;
    rig.bike!.update(anchor, dt);
    const find = (name: string) => rig.root.getObjectByName(name)!;
    const start = find('steer').quaternion.clone();
    rig.wheels[0].pivot.rotation.y = 0.1;
    rig.wheels[0].spin.rotation.x = 1;
    rig.wheels[2].spin.rotation.x = 2;
    anchor.position.z = 0.5;
    anchor.rotation.y = 0.01;
    rig.bike!.update(anchor, dt, { wheelie: 1, stoppie: 0 });
    expect(find('steer').quaternion.angleTo(start)).toBeCloseTo(0.045);
    expect([find('spin_f').rotation.x, find('spin_r').rotation.x]).toEqual([1, 2]);
    expect(find('rider').parent).toBe(find('body'));
    expect(rig.bike!.lean).toBeGreaterThan(0);
    const second = buildBike(spec);
    const batch = (root: THREE.Object3D) => parts(root).find((o) => o.geometry.attributes.bikeFinish)!;
    expect(batch(second.root).geometry).toBe(batch(rig.root).geometry);
    expect(second.materials.paint).not.toBe(rig.materials.paint);
    visual.setHeadlights(1, true);
    visual.setBrakeLights(true);
    expect(rig.materials.headlight.emissiveIntensity).toBeGreaterThan(second.materials.headlight.emissiveIntensity);
    expect(rig.materials.taillight.emissiveIntensity).toBeGreaterThan(second.materials.taillight.emissiveIntensity);
    visual.dispose();
  });
});

/** Lowest vertex in the actual road normal. Compare the visible tyre and its shadow hull independently. */
function wheelGap(visual: CarVisual, name: 'spin_f' | 'spin_r', n: THREE.Vector3) {
  visual.root.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  let tyre = Infinity, hull = Infinity;
  visual.root.getObjectByName(name)!.traverse((o) => {
    const m = o as Part;
    if (!m.isMesh || (!m.userData.shadowHull && m.material.name !== 'tire')) return;
    const a = m.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const gap = p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).dot(n);
      if (m.userData.shadowHull) hull = Math.min(hull, gap);
      else tyre = Math.min(tyre, gap);
    }
  });
  expect(hull).toBeCloseTo(tyre, 6);
  return tyre;
}

describe('motorcycle road contact', () => {
  it.each(BIKE_ORDER)('%s supports the rolled tread on the interpolated slope and releases it in air', (id) => {
    const spec = BIKE_SPECS[id], rideHeight = 0.61;
    const visual = new CarVisual(spec, { headlights: false, shadows: true, rideHeight });
    const { rig, root } = visual;
    const n = new THREE.Vector3(0, 1, 0.02).normalize();
    const wheels = [1, 1, -1, -1].map((side, i) => {
      const z = side * spec.wheelbase / 2 - 0.32; // ray cast before movement
      return { grounded: true, compression: 0.04, contactNormal: n, contactPoint: new THREE.Vector3(i % 2 ? -0.35 : 0.35, -0.02 * z, z) };
    });
    const live = { wheelie: 0, stoppie: 0, wheels };
    root.position.y = rideHeight + 0.01;
    rig.wheels[0].spin.rotation.x = rig.wheels[2].spin.rotation.x = Math.PI / 4;
    rig.bike!.update(root, 0, live);
    const box = visual.shade[0];
    expect(Math.abs(box.center.y - box.half.y)).toBeLessThan(0.001);
    for (const name of ['spin_f', 'spin_r'] as const) expect(Math.abs(wheelGap(visual, name, n))).toBeLessThan(0.001);
    for (const w of wheels) w.grounded = false;
    rig.bike!.update(root, 0, live);
    expect(wheelGap(visual, 'spin_f', n)).toBeGreaterThan(0.02);
    for (const w of wheels) w.grounded = true;
    for (let i = -90; i <= 0; i++) {
      root.position.z = 0.4 * i;
      root.rotation.y = 0.008 * i;
      rig.bike!.update(root, 1 / 60);
    }
    rig.wheels[0].pivot.rotation.y = 0.055;
    rig.bike!.update(root, 0, live);
    expect(rig.bike!.lean).toBeGreaterThan(0.75);
    for (const name of ['spin_f', 'spin_r'] as const) expect(Math.abs(wheelGap(visual, name, n))).toBeLessThan(0.002);
    visual.dispose();
  });

  it.each(BIKE_ORDER)('%s lifts one axle through load reversal and pitches the shade with the frame', (id) => {
    const visual = new CarVisual(BIKE_SPECS[id], { headlights: true, shadows: true, rideHeight: 0 });
    const up = new THREE.Vector3(0, 1, 0), { root, rig } = visual;
    for (const [wheelie, stoppie] of [[1, 0], [0.38, 0.65], [0, 1]]) {
      rig.bike!.update(root, 2, { wheelie, stoppie });
      const f = wheelGap(visual, 'spin_f', up), r = wheelGap(visual, 'spin_r', up);
      expect(Math.abs(Math.min(f, r))).toBeLessThan(0.0015);
      if (wheelie === 1) expect(f).toBeGreaterThan(0.09);
      if (stoppie === 1) expect(r).toBeGreaterThan(0.045);
      const box = visual.shade[0], half = BIKE_SPECS[id].wheelbase / 2;
      for (const [height, z] of [[f, half], [r, -half]]) {
        const base = new THREE.Vector3(0, box.center.y - box.half.y, z).applyMatrix4(box.node.matrixWorld);
        expect(Math.abs(base.y - height)).toBeLessThan(0.002);
      }
    }
    visual.dispose();
  });
});

it('uses the drawn pass triangles where the two road strips differ through a bank transition', () => {
  const track = new Track(OBORO_DOWNHILL);
  const draw = buildRoadGeometry(track), collider = buildRoadCollider(track);
  const simple = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(collider.vertices, 3));
  simple.setIndex(new THREE.BufferAttribute(collider.indices, 1));
  const material = new THREE.MeshBasicMaterial();
  const surface = new THREE.Mesh(draw, material), collision = new THREE.Mesh(simple, material);
  const down = new THREE.Vector3(0, -1, 0);
  const probe = (mesh: THREE.Mesh, at: THREE.Vector3) =>
    new THREE.Raycaster(at.clone().addScaledVector(down, -2), down, 0, 4).intersectObject(mesh, false)[0];
  const spec = BIKE_SPECS.ninjah2, s = 1578, lateral = 4.4;
  const visual = new CarVisual(spec, { headlights: false, shadows: true, rideHeight: 0 });
  const { root, rig } = visual;
  const up = track.getUp(s, new THREE.Vector3()), fwd = track.getFwd(s, new THREE.Vector3());
  root.position.copy(track.pointAt(s, lateral));
  root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, fwd), up, fwd));
  const wheels = [1, 1, -1, -1].map((end, i) => {
    const hit = probe(collision, track.pointAt(s + end * spec.wheelbase / 2, lateral + (i % 2 ? 0.35 : -0.35)));
    return { grounded: true, compression: 0.05, contactNormal: hit.face!.normal, contactPoint: hit.point };
  });
  rig.bike!.bindRoad(draw, { s });
  rig.bike!.update(root, 0, { wheelie: 0, stoppie: 0, wheels });
  root.updateMatrixWorld(true);
  for (const name of ['spin_f', 'spin_r'] as const) {
    const axle = root.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    const hit = probe(surface, axle), n = hit.face!.normal;
    expect(Math.abs(probe(collision, axle).point.y - hit.point.y)).toBeGreaterThan(0.004);
    expect(Math.abs(wheelGap(visual, name, n) - n.dot(hit.point))).toBeLessThan(0.002);
  }
  visual.dispose();
  material.dispose();
  draw.dispose();
  simple.dispose();
});
