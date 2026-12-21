import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeRigidParts } from './mergeParts';
import { identifyOptics, reverseSockets, wireOptics } from './rearOptics';
import { retroOf } from './retroreflect';
import { GhostPlayer, GhostRecorder, encodeGhost } from '../race/Ghost';

const states = [
  ['hayate', 'R..P'], ['s15', 'R..P'], ['shiden', 'RFBP'], ['r34', 'RFBP'], ['supra', 'RFBP'],
  ['raijin', '..BP'], ['su7', '.F.P'], ['cybertruck', 'RF..'], ['u9', '...P'],
] as const;

describe('car atlas optics', () => {
  it.each(states)('%s reads the fitted rear lenses from the shipped GLB', async (id, expected) => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
    const path = new URL(`../../../public/models/cars/${id}.glb`, import.meta.url);
    const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(path)).buffer, '');
    mergeRigidParts(scene);
    identifyOptics(id, scene);
    const bulbs = reverseSockets(scene.clone(true));
    const hasReverse = expected[0] === 'R' || id === 'raijin';
    expect(bulbs.length > 0).toBe(hasReverse);
    expect(bulbs.length).toBeLessThanOrEqual(2);
    if (id === 'cybertruck') {
      expect(bulbs).toHaveLength(2);
      for (const [i, lens] of bulbs.entries()) {
        expect(lens.x).toBeCloseTo(i ? 0.24 : -0.24, 1);
        expect(lens.y).toBeCloseTo(0.61, 1);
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
        const a = attr.getX(i), b = attr.getY(i), c = attr.getZ(i), d = attr.getW(i);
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
    expect(lenses.has('headlight')).toBe(true);
    expect(lenses.has('taillight')).toBe(true);
    expect(found.map((n, k) => n > 0 ? 'RFBP'[k] : '.').join('')).toBe(expected);
    const ownLens = id === 'u9' ? ['lightstrip'] : ['raijin', 'su7', 'cybertruck'].includes(id) ? ['taillight'] : [];
    expect([...switched]).toEqual(ownLens);
    expect(high).toBeLessThan(-1.5);
    expect(low).toBeGreaterThan(0.1);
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
