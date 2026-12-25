import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { RidePose } from '../vehicle/ride';
import { registerCarTemplate } from './CarModel';
import { CarVisual } from './CarVisual';
import { mergeRigidParts } from './mergeParts';
import { identifyOptics, reverseSockets, wireOptics } from './rearOptics';
import { retroOf } from './retroreflect';
import { GhostPlayer, GhostRecorder, encodeGhost } from '../race/Ghost';

const states = [
  ['hayate', 'R..P'], ['s15', 'R..P'], ['shiden', 'RFBP'], ['r34', 'RFBP'], ['supra', 'RFBP'],
  ['raijin', '..BP'], ['su7', 'RF.P'], ['cybertruck', 'RF.P'], ['u9', '...P'],
] as const;

async function fitted(id: string) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
  const path = new URL(`../../../public/models/cars/${id}.glb`, import.meta.url);
  const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(path)).buffer, '');
  mergeRigidParts(scene);
  identifyOptics(id, scene);
  return scene;
}

describe('car atlas optics', () => {
  it.each(states)('%s reads the fitted rear lenses from the shipped GLB', async (id, expected) => {
    const scene = await fitted(id);
    const bulbs = reverseSockets(scene.clone(true));
    const hasReverse = expected[0] === 'R' || id === 'raijin';
    expect(bulbs.length > 0).toBe(hasReverse);
    expect(bulbs.length).toBeLessThanOrEqual(2);
    if (id === 'cybertruck') {
      expect(bulbs).toHaveLength(2);
      for (const [i, lens] of bulbs.entries()) {
        expect(lens.x).toBeCloseTo(i ? 0.24 : -0.24, 1);
        expect(lens.y).toBeCloseTo(0.667, 2);
        expect(lens.z).toBeCloseTo(-2.94, 1);
      }
    }
    for (const p of bulbs) {
      expect(p.z).toBeLessThan(-1.5);
      expect(p.y).toBeGreaterThan(0.2);
      expect(p.y).toBeLessThan(1.3);
      expect(Math.abs(p.x)).toBeLessThan(1);
    }
    const found = [0, 0, 0, 0], state = new THREE.Vector3();
    const lenses = new Set<string>();
    const switched = new Set<string>();
    const point = new THREE.Vector3();
    const edges: number[][] = [];
    let high = -Infinity, low = Infinity;
    scene.traverse((o) => {
      const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      if (!m.isMesh || Array.isArray(m.material)) return;
      if (m.material.map && m.geometry.attributes.uv) lenses.add(m.material.name);
      const mat = wireOptics(m, id, state);
      if (m.material.name === 'plate') expect(retroOf(m.material)?.kind).toBe('sheet');
      const attr = m.geometry.attributes.optics;
      if (mat && !attr) {
        expect(mat.emissiveNode).toBeTruthy();
        expect(m.userData.rearLights).toBe(state);
        switched.add(m.material.name);
      }
      if (!attr) return;
      expect(mat?.isNodeMaterial).toBeTruthy();
      expect(m.userData.rearLights).toBe(state);
      const p = m.geometry.attributes.position;
      let tags = 0;
      for (let i = 0; i < p.count; i++) {
        const a = attr.getX(i), b = attr.getY(i), c = attr.getZ(i);
        const strip = id === 'su7' && m.material.name === 'trim';
        const d = strip ? 0 : attr.getW(i);
        if (strip && attr.getW(i)) {
          point.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
          expect(Math.abs(Math.abs(point.x) - 0.514)).toBeLessThan(0.093);
          expect(Math.abs(point.y - 0.849)).toBeLessThan(0.007);
          expect(point.z).toBeLessThan(-2.39);
          expect(a).toBe(1);
          // (its two edges: one on each side all the way out to the tips)
          edges.push([point.x, point.y, Math.round(attr.getW(i) * 255 - 128)]);
        }
        if (!(a + b + c + d)) continue;
        expect(a + b + c + d).toBe(1);
        point.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        high = Math.max(high, point.z);
        low = Math.min(low, point.y);
        found[0] += a; found[1] += b; found[2] += c; found[3] += d;
        tags++;
      }
      expect(tags).toBeGreaterThan(0);
    });
    for (const [x, y, w] of edges) {
      expect(Math.abs(w)).toBe(32);
      for (const [x2, y2, w2] of edges) if (Math.abs(x - x2) < 0.001 && w > w2) expect(y).toBeGreaterThan(y2);
    }
    if (id === 'su7') for (const tip of [0.4393, 0.5855]) for (const w of [32, -32]) {
      expect(edges.filter(([x, , k]) => k === w && Math.abs(Math.abs(x) - tip) < 0.001), `${tip} ${w}`).toHaveLength(2);
    }
    expect(lenses.has('headlight')).toBe(true);
    expect(lenses.has('taillight')).toBe(true);
    expect(found.map((n, k) => n > 0 ? 'RFBP'[k] : '.').join('')).toBe(expected);
    const ownLens = id === 'u9' ? ['lightstrip'] : ['raijin', 'su7', 'cybertruck'].includes(id) ? ['taillight'] : [];
    expect([...switched]).toEqual(ownLens);
    expect(high).toBeLessThan(-1.5);
    expect(low).toBeGreaterThan(0.1);
  });

  it('keeps the two SU7 reversing strips clear of the flutes inside the red arcs', async () => {
    const scene = await fitted('su7');
    const lenses = reverseSockets(scene);
    expect(lenses).toHaveLength(2);
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
    for (const [i, lens] of lenses.entries()) {
      const side = i ? 1 : -1;
      expect(lens.x).toBeCloseTo(side * 0.514, 2);
      expect(lens.y).toBeCloseTo(0.849, 3);
      expect(lens.z).toBeCloseTo(-2.43, 1);
      // Check the frontmost surface on either side of the 148 x 8–9 mm
      // strip. Both the upper facet and the shoulders must remain dark.
      for (const dx of [-0.082, -0.06, 0, 0.06, 0.082]) {
        for (const dy of [-0.007, -0.002, 0.002, 0.007]) {
          ray.ray.origin.set(side * (0.514 + dx), 0.8492 - 0.009 * dx + dy, -4);
          // (behind the clear cover)
          const hit = ray.intersectObject(scene).find((h) => (h.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.name !== 'lamp_cover')!;
          const optics = (hit.object as THREE.Mesh).geometry.getAttribute('optics');
          const inside = Math.abs(dx) < 0.07 && Math.abs(dy) < 0.004;
          expect(optics?.getX(hit.face!.a) ?? 0).toBe(inside ? 1 : 0);
        }
      }
    }
  });

  it('switches the SU7 reverse sources with the replay pose independently of braking', async () => {
    registerCarTemplate('su7', await fitted('su7'));
    const car = new CarVisual(CAR_SPECS.su7, { headlights: false, shadows: false, rideHeight: 0.4 });
    try {
      const position = new THREE.Vector3(80, 3, -65);
      const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08, 0.4, 0));
      const ride = new RidePose();
      ride.pitch = 0.006;
      ride.roll = -0.017;
      car.setHeadlights(0, true);
      for (const [braking, reversing] of [[false, true], [true, true], [true, false], [false, false]]) {
        car.syncFromPose({ position, quaternion, ride, braking, reversing }, 1 / 60);
        const ground: THREE.Vector3[] = [], wet: THREE.Vector3[] = [];
        car.rearLamps((p, _back, kind) => { if (kind === 'reverse') ground.push(p.clone()); });
        car.tailImages((p, _back, color) => { if (color.g > color.r * 0.5) wet.push(p.clone()); });
        const expected = reversing ? reverseSockets(car.rig.root).map((p) => p.applyMatrix4(car.shell.matrixWorld)) : [];
        expect(ground).toHaveLength(reversing ? 2 : 0);
        expect(ground).toEqual(expected);
        expect(wet).toEqual(expected);
      }
    } finally {
      car.dispose();
    }
  });

  it('keeps stop and reverse switch events in the immediate replay without changing format 1', async () => {
    const recorder = new GhostRecorder();
    const x = new THREE.Vector3(), q = new THREE.Quaternion();
    recorder.sample(0, x, q, 0);
    recorder.sample(0.05, x, q, 0, true, false);
    recorder.sample(0.1, x, q, 0, false, true);
    const g = recorder.data(), player = new GhostPlayer(g);
    expect(player.pose(0.049, x, q)).toMatchObject({ braking: false, reversing: false });
    expect(player.pose(0.051, x, q)).toMatchObject({ braking: true, reversing: false });
    expect(player.pose(0.1, x, q)).toMatchObject({ braking: false, reversing: true });
    const plain = { ...g, frames: g.frames.map(({ x, y, z, qx, qy, qz, qw, steer }) => ({ x, y, z, qx, qy, qz, qw, steer })) };
    expect(await encodeGhost(g)).toEqual(await encodeGhost(plain));
    expect(new GhostPlayer(plain).pose(0.1, x, q)).toMatchObject({ braking: false, reversing: false });
  });
});
