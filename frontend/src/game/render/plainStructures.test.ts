import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { Track } from '../track/Track';
import { COURSES } from '../track/courses';
import { SHOULDER } from '../track/roadGeometry';
import { roofSpans } from './roadside';
import { buildRockshed, plainRailSpans, plainRoadside } from './TrackScenery';
import { plainConcrete } from './textures';
import { WallClearance } from './wallClearance';

afterEach(() => { vi.unstubAllGlobals(); });

function sides(track: Track) {
  return { left: { valley: new Uint8Array(track.count) }, right: { valley: new Uint8Array(track.count).fill(1) } };
}

it('fits a cross beam under the actual bank at the wide end of the Kirifuri shed', () => {
  const track = new Track(COURSES['kirifuri-lakeside'].design), group = new THREE.Group();
  const [a] = roofSpans(track)[0], s = a + 7;
  buildRockshed(track, sides(track), group, new THREE.MeshStandardMaterial(), [], [], [], undefined, true);
  expect(group.children).toHaveLength(2);
  const under = (i: number, lateral: number) => {
    const eye = track.pointAt(i, lateral);
    return new THREE.Raycaster(eye, new THREE.Vector3(0, 1, 0), 4, 6).intersectObject(group)[0]?.distance;
  };
  for (const lateral of [-4, 0, 4]) expect(under(s, lateral)).toBeCloseTo(5.2, 2);
  expect(under(a + 6, 0)).toBeCloseTo(5.6, 2); // the ceiling light is one metre clear
  const foot = track.pointAt(s, track.width[s] / 2 + SHOULDER + 0.45);
  foot.y -= 2;
  expect(new THREE.Raycaster(foot, new THREE.Vector3(0, 1, 0)).intersectObject(group)[0]?.distance).toBeCloseTo(0.4, 3);
});

it('keeps the folded beam behind the road edge and under the bridge plate', () => {
  const track = new Track(COURSES['oboro-downhill'].design), bridges = track.zoneRanges('bridge');
  const [a, b] = bridges[0];
  for (const side of [-1, 1]) {
    const [start, end] = plainRailSpans(track, a - 10, b + 10, side, bridges, true);
    for (const [piece, s, atEnd] of [[start, a, true], [end, b, false]] as const) {
      const pos = piece.attributes.position;
      const edge = track.pointAt(s, side * (track.width[s] / 2 + SHOULDER));
      for (let i = 0; i < 6; i++) {
        const delta = new THREE.Vector3().fromBufferAttribute(pos, (atEnd ? pos.count - 6 : 0) + i).sub(edge);
        expect(delta.y).toBeLessThan(0.73);
        expect(delta.dot(track.getRight(s)) * side).toBeGreaterThan(0.07);
      }
    }
  }
});

it('keeps two cached tiles, five draws and backed reflectors on a pass with both kinds of verge', () => {
  const ctx = { createImageData: () => ({ data: new Uint8ClampedArray(256 * 256 * 4) }), putImageData() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const track = new Track({
    id: 'sample', start: { x: 0, y: 0, z: 0, heading: 0 }, baseWidth: 9, sectors: 1,
    segs: [{ len: 144, g: 0 }], startS: 5, runoff: 5,
  });
  const grid = { nx: 2, nz: 2, cell: 200, x0: -10, z0: 0, heights: new Float32Array(4) };
  const terrain = { near: grid, far: grid, landform: COURSES['oboro-downhill'].landform, heightAt: () => 2.25, roadDistAt: Math.abs };
  const group = new THREE.Group();
  plainRoadside(track, terrain, sides(track), group, { treeDensity: 0, shadows: false, treeLod: 0, photoTextures: false, surfaceDetail: 0 },
    () => null, () => null, [], [], [], new WallClearance());
  const meshes = group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
  expect(meshes).toHaveLength(5);
  const maps = meshes.map(m => m.material.map).filter(Boolean);
  expect(maps).toHaveLength(2);
  for (const frame of [true, false]) {
    const fresh = plainConcrete(frame);
    const match = maps.find(t => t?.image === fresh.image);
    expect(match).toBeDefined();
    expect(match).not.toBe(fresh);
    expect(fresh.image).toMatchObject({ width: 256, height: 256 });
  }
  const post = meshes.find(m => m instanceof THREE.InstancedMesh)!;
  const { position, normal } = meshes.find(m => m.name === 'roadside-reflector')!.geometry.attributes;
  const eye = new THREE.Vector3().fromBufferAttribute(position, 0);
  const back = new THREE.Vector3().fromBufferAttribute(normal, 0).negate();
  expect(new THREE.Raycaster(eye, back, 0, 0.003).intersectObject(post)).not.toHaveLength(0);
});
