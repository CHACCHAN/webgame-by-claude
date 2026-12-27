import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { CAR_ORDER, CAR_SPECS, type RoadCarId } from '../vehicle/carSpecs';
import { RidePose } from '../vehicle/ride';
import { prepareCar } from './carAssets';
import { adoptMaterials, modelAnchors, registerCarTemplate, rigFromTemplate } from './CarModel';
import { CarVisual } from './CarVisual';
import { reverseSockets, wireOptics } from './rearOptics';
import { ARCH } from './rideClearance';
import { joinWheels } from './wheelDraw';

// What the game reads in a car's model (docs/CAR_REMODEL.md). The places are those of the first models (before 12-25),
// which the simulation, the beams and the records were made with: a new model keeps them.
type Places = { front: number[]; rear: number[]; head: number[]; tail: number[]; optics: string; reversing: number };
const PLACES: Record<RoadCarId, Places> = {
  // hubs and lamps of the left side [x, y, z]; the lamps found at the back (Reversing, Fog, high Brake, Plate) and the reversing lamps' number
  r34: { front: [0.74, 0.33, 1.3325], rear: [0.745, 0.33, -1.3325], head: [0.6798, 0.711, 2.0951], tail: [0.594, 0.7949, -2.1674], optics: 'RFBP', reversing: 1 },
  s15: { front: [0.74, 0.31, 1.2625], rear: [0.735, 0.31, -1.2625], head: [0.6046, 0.6283, 1.9939], tail: [0.6193, 0.761, -2.0999], optics: 'R..P', reversing: 2 },
  supra: { front: [0.76, 0.318, 1.275], rear: [0.7625, 0.318, -1.275], head: [0.5395, 0.607, 1.9727], tail: [0.4259, 0.7749, -2.1841], optics: 'RFBP', reversing: 2 },
  hayate: { front: [0.6775, 0.3, 1.2], rear: [0.6725, 0.3, -1.2], head: [0.5546, 0.6973, 1.9408], tail: [0.4341, 0.6702, -2.1041], optics: 'R..P', reversing: 2 },
  raijin: { front: [0.7425, 0.32, 1.2625], rear: [0.74, 0.32, -1.2625], head: [0.6127, 0.6688, 1.9761], tail: [0.6711, 0.7921, -2.047], optics: '..BP', reversing: 2 },
  u9: { front: [0.865, 0.358, 1.45], rear: [0.85, 0.358, -1.45], head: [0.7752, 0.6325, 2.1893], tail: [0.5385, 0.8185, -2.3757], optics: '...P', reversing: 0 },
  shiden: { front: [0.73, 0.31, 1.2125], rear: [0.73, 0.31, -1.2125], head: [0.5401, 0.7298, 1.8064], tail: [0.5774, 0.739, -2.002], optics: 'RFBP', reversing: 2 },
  su7: { front: [0.8465, 0.352, 1.5], rear: [0.8495, 0.352, -1.5], head: [0.7546, 0.666, 2.2154], tail: [0.5577, 0.8396, -2.4106], optics: 'RF.P', reversing: 2 },
  cybertruck: { front: [0.8773, 0.4234, 1.8175], rear: [0.8773, 0.4234, -1.8175], head: [0.4481, 0.9623, 2.5138], tail: [0.6463, 1.2925, -2.9862], optics: 'RF.P', reversing: 2 },
};
const leftOf = ([x, y, z]: number[]) => new THREE.Vector3(x, y, z), rightOf = ([x, y, z]: number[]) => new THREE.Vector3(-x, y, z);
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

/**
 * m² of level ground that lie behind the vehicle as the sun sees it and yet get light, because three.js draws a part of one side into
 * the map with its back only (counted on squares of 1 cm).
 */
function leaks(root: THREE.Object3D, sun: THREE.Vector3) {
  const wide = 1000, hidden = new Uint8Array(wide * wide), drawn = new Uint8Array(wide * wide);
  const wheel = new THREE.Matrix4(), t = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e = new THREE.Vector3(), f = new THREE.Vector3();
  for (const m of meshes(root)) {
    if (!m.castShadow) continue;
    const { position, wheelPart } = m.geometry.attributes, ix = m.geometry.index!, { side, shadowSide } = m.material;
    for (let i = 0; i < ix.count; i += 3) {
      t.forEach((v, j) => {
        const k = ix.getX(i + j);
        v.fromBufferAttribute(position, k);
        if (wheelPart) v.applyMatrix4(wheel.fromArray(m.userData.wheelMatrices, wheelPart.getX(k) * 16));
        v.applyMatrix4(m.matrixWorld);
      });
      const lit = e.subVectors(t[1], t[0]).cross(f.subVectors(t[2], t[0])).dot(sun) > 0;
      const shown = shadowSide === null ? side === THREE.DoubleSide || lit === (side === THREE.BackSide) : shadowSide === THREE.DoubleSide || lit === (shadowSide === THREE.FrontSide);
      const [ax, ay, bx, by, cx, cy] = t.flatMap((v) => [(v.x - (v.y * sun.x) / sun.y) * 100 + wide / 2, (v.z - (v.y * sun.z) / sun.y) * 100 + wide / 2]);
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!area) continue;
      for (let y = Math.floor(Math.min(ay, by, cy)); y <= Math.max(ay, by, cy); y++) for (let x = Math.floor(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
        const a = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area, b = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
        if (a < 0 || b < 0 || a + b > 1) continue;
        hidden[y * wide + x] = 1;
        if (shown) drawn[y * wide + x] = 1;
      }
    }
  }
  return hidden.reduce((n, h, i) => n + Number(h && !drawn[i]), 0) / 1e4;
}

describe.each(CAR_ORDER as RoadCarId[])('the model of the %s', (id) => {
  it('stays within the budget of a car', async () => {
    const car = await scene(id);
    const triangles = meshes(car).reduce((n, m) => n + m.geometry.index!.count / 3, 0);
    expect(triangles).toBeLessThanOrEqual(200_000);
    expect(statSync(url(id)).size).toBeLessThanOrEqual(3_000_000);
  });

  it('hangs its wheels in their places', async () => {
    const car = await scene(id), { front, rear } = PLACES[id];
    for (const [w, place] of Object.entries({ fl: leftOf(front), fr: rightOf(front), rl: leftOf(rear), rr: rightOf(rear) })) {
      const pivot = car.getObjectByName(`wheel_${w}`)!;
      expect(pivot.getWorldPosition(new THREE.Vector3()).distanceTo(place), w).toBeLessThan(0.002);
      expect(car.getObjectByName(`spin_${w}`)!.parent).toBe(pivot);
    }
  });

  it('has one paint, its seams in colour and clear coat, and normals every pipeline reads alike', async () => {
    const car = await scene(id);
    prepareCar(id, car);
    const { paint } = adoptMaterials(car, CAR_SPECS[id]);
    expect(paint.map?.name).toBe('panel_seams');
    expect(paint.clearcoatMap).toBe(paint.map);
    const lid = (m: THREE.Object3D | null): boolean => !!m && (/^popup_/.test(m.name) || lid(m.parent));     // (a pop-up lamp's lid turns: a mesh of its own)
    expect(meshes(car).filter((m) => m.material === paint && !lid(m))).toHaveLength(1);
    for (const m of meshes(car)) expect(m.geometry.attributes.normal.array, m.name).not.toBeInstanceOf(Int16Array);
  });

  it('puts its lamps on both sides, close to their places', async () => {
    const car = await scene(id), { head, tail } = PLACES[id];
    prepareCar(id, car);
    const anchors = modelAnchors(car, adoptMaterials(car, CAR_SPECS[id]), CAR_SPECS[id]);
    for (const [which, place] of [['headlights', head], ['taillights', tail]] as const) {
      expect(anchors[which]).toHaveLength(2);
      const [a, b] = anchors[which];
      expect(a.x).toBeCloseTo(-b.x, 2);
      expect(a.y).toBeCloseTo(b.y, 2);
      expect(a.z).toBeCloseTo(b.z, 2);
      // (a lamp that turns round the corner as the real one does has its middle further forward: the U9's tail lamps, 23 cm)
      for (const p of anchors[which]) expect(p.distanceTo(p.x > 0 ? leftOf(place) : rightOf(place)), which).toBeLessThan(0.25);
    }
  });

  it('draws its four wheels in two calls', async () => {
    const car = await scene(id);
    prepareCar(id, car);
    const rig = rigFromTemplate(car, CAR_SPECS[id]);
    joinWheels(rig);
    const names = meshes(rig.root).filter((m) => m.visible).map((m) => m.name);
    expect(names.filter((n) => n.startsWith('wheels-')).sort()).toEqual(['wheels-rim', 'wheels-tire']);
  });

  it('seats a driver under its roof, on the road only', async () => {
    const car = await scene(id), all = new THREE.Box3().setFromObject(car), driver = car.getObjectByName('driver')!, sits = new THREE.Box3().setFromObject(driver);
    expect(all.containsBox(sits)).toBe(true);
    expect(sits.max.y - sits.min.y).toBeGreaterThan(0.6);
    expect(Math.abs(sits.getCenter(new THREE.Vector3()).x)).toBeGreaterThan(0.2);
    prepareCar(id, car);
    registerCarTemplate(id, car);
    const seat = (driven: boolean) => new CarVisual(CAR_SPECS[id], { headlights: false, shadows: false, driven, rideHeight: 0 }).rig.driver?.visible;
    expect([seat(true), seat(false)]).toEqual([true, false]);
  });

  it('gives a bare metal body its own roughness', async () => {
    const spec = CAR_SPECS[id], metal = spec.bareMetal;
    if (!metal) return;
    // (flat panels under a low sun bloom into a ball below 0.45)
    expect(metal.roughness).toBeGreaterThanOrEqual(0.45);
    const car = await scene(id);
    prepareCar(id, car);
    expect((rigFromTemplate(car, spec, { bodyColor: metal.colors[0] }).materials.paint as THREE.MeshPhysicalMaterial).roughness).toBe(metal.roughness);
  });

  it('has its lamps at the back', async () => {
    // reversing lamps, fog lamp, high stop lamp, plate light: what `identifyOptics` found, and how many reversing lamps
    const car = await scene(id);
    prepareCar(id, car);
    const found = [0, 0, 0, 0], p = new THREE.Vector3();
    let behind = true;
    for (const m of meshes(car)) {
      wireOptics(m, id, new THREE.Vector3());
      const attr = m.geometry.attributes.optics;
      for (let i = 0; i < (attr?.count ?? 0); i++) {
        const tag = [attr.getX(i), attr.getY(i), attr.getZ(i), attr.getW(i)];
        tag.forEach((v, k) => found[k] += v);
        if (tag.some(Boolean)) behind &&= p.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld).z < -1.5;
      }
    }
    expect(behind).toBe(true);
    expect([found.map((n, k) => (n > 0 ? 'RFBP'[k] : '.')).join(''), reverseSockets(car).length]).toEqual([PLACES[id].optics, PLACES[id].reversing]);
  });

  it('keeps its cabin out of the wheels\' way', async () => {
    // Before 12-25 floors, bulkheads and trims ran through the rear wheels of eight cars and one stood between the spokes.
    // The way: every height between a hanging wheel and the bump stop, the front wheels from lock to lock.
    const car = await scene(id), cabin = meshes(car).filter((m) => /^cabin/.test(m.name));
    expect(cabin.length).toBeGreaterThan(0);
    const DROOP = 0.1, FINE = 0.02, corner = new THREE.Vector3();
    const reaches: Record<string, number> = {};
    for (const [w, turned] of Object.entries({ fl: true, fr: true, rl: false, rr: false })) {
      const hub = car.getObjectByName(`wheel_${w}`)!.getWorldPosition(new THREE.Vector3()), spin = car.getObjectByName(`spin_${w}`)!;
      let r = 0, half = 0;
      for (const m of meshes(spin)) if (m.material.name === 'tire') {
        for (let i = 0; i < m.geometry.attributes.position.count; i++) {
          m.localToWorld(corner.fromBufferAttribute(m.geometry.attributes.position, i)).sub(hub);
          r = Math.max(r, Math.hypot(corner.y, corner.z));
          half = Math.max(half, Math.abs(corner.x));
        }
      }
      expect(r).toBeGreaterThan(0.29);
      const lock = turned ? (CAR_SPECS[id].maxSteerDeg * Math.PI) / 180 : 0, up = ARCH[id]![turned ? 0 : 1], reach = r + half;
      let deep = -1;
      const at = (p: THREE.Vector3) => {
        const x = p.x - hub.x, y = p.y - hub.y, z = p.z - hub.z, v = y - Math.min(Math.max(y, -DROOP), up);
        for (let k = -7; k <= 7; k++) {
          const a = (lock * k) / 7;
          deep = Math.max(deep, Math.min(half - Math.abs(Math.cos(a) * x - Math.sin(a) * z), r - Math.hypot(v, Math.sin(a) * x + Math.cos(a) * z)));
          if (!lock) return;
        }
      };
      const box = new THREE.Box3(new THREE.Vector3(hub.x - reach, hub.y - DROOP - r, hub.z - reach), new THREE.Vector3(hub.x + reach, hub.y + up + r, hub.z + reach));
      const around = new THREE.Box3();
      for (const m of cabin) {
        const p = m.geometry.attributes.position, index = m.geometry.index!;
        for (let t = 0; t < index.count; t += 3) {
          const todo = [[0, 1, 2].map((k) => m.localToWorld(new THREE.Vector3().fromBufferAttribute(p, index.getX(t + k))))];
          while (todo.length) {
            const q = todo.pop()!;
            if (!around.setFromPoints(q).intersectsBox(box)) continue;
            const edges = q.map((c, k) => c.distanceTo(q[(k + 1) % 3])), k = edges.indexOf(Math.max(...edges));
            if (edges[k] <= FINE) q.forEach(at);
            else {
              const [a, b, c] = [q[k], q[(k + 1) % 3], q[(k + 2) % 3]], mid = a.clone().add(b).multiplyScalar(0.5);
              todo.push([a, mid, c], [mid, b, c]);
            }
          }
        }
      }
      if (deep > 0.002) reaches[w] = Math.round(deep * 1000);
    }
    expect(reaches).toEqual({});
  });

  it('keeps its arches off the tyres when the springs are down', async () => {
    const car = await scene(id);
    prepareCar(id, car);
    registerCarTemplate(id, car);
    const visual = new CarVisual(CAR_SPECS[id], { headlights: false, shadows: false, rideHeight: 0 });
    try {
      const ride = new RidePose();
      const pose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), steer: 0, ride };
      visual.syncFromPose(pose, 0);
      expect(visual.rig.body.position.y).toBe(0);
      // the tyre's crown against the lip straight above the hub, both wheels of an axle deep in their arches
      for (const [axle, z] of [[0, 1], [2, -1]] as const) {
        ride.travel.splice(0, 4, 0, 0, 0, 0);
        ride.travel[axle] = ride.travel[axle + 1] = 0.08;
        visual.syncFromPose(pose, 0);
        visual.root.updateMatrixWorld(true);
        const hub = visual.rig.wheels[axle].pivot.getWorldPosition(new THREE.Vector3());
        const ray = new THREE.Raycaster(new THREE.Vector3(2, hub.y + 0.312, hub.z), new THREE.Vector3(-1, 0, 0));
        const hit = ray.intersectObject(visual.rig.body).find((h) => (h.object as THREE.Mesh).visible && !(h.object as THREE.Mesh).userData.shadowHull);
        expect(hit === undefined || hit.point.x < hub.x + 0.10 || (hit.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.name !== 'paint', `axle ${z}`).toBe(true);
      }
    } finally {
      visual.dispose();
    }
  });

  it('lets no sun through: not in at the near side of a bumper and out under its lip, nor out where a lamp sits', async () => {
    const car = await scene(id);
    prepareCar(id, car);
    registerCarTemplate(id, car);
    const visual = new CarVisual(CAR_SPECS[id], { headlights: false, shadows: true, rideHeight: 0 });
    try {
      visual.syncFromPose({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), steer: 0, ride: new RidePose() }, 0);
      visual.root.updateMatrixWorld(true);
      // (low from ahead, and a morning's from either side: over the boot lid, in through the far side of it and out at a lamp)
      for (const [x, y, z] of [[0.69, 0.3, 0.66], [0.8, 0.52, -0.25], [-0.8, 0.52, 0.25]]) expect(leaks(visual.root, new THREE.Vector3(x, y, z).normalize()), `sun ${x}`).toBeLessThan(0.03);
    } finally {
      visual.dispose();
    }
  });
});
