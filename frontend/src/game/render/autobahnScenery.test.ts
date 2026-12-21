import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { AUTOBAHN } from '../track/courseDesign';
import { PLATEAU } from '../track/landforms';
import { SHOULDER } from '../track/roadGeometry';
import { buildTerrain } from '../track/terrain';
import { Track } from '../track/Track';
import { buildAutobahnScenery } from './autobahnScenery';
import { ATLAS_W, LAYOUT, MOTORWAY_LANES, makeAutobahnRoadTexture } from './autobahnTextures';
import { rootingPoint } from './vegetationPlanting';

afterEach(() => { vi.unstubAllGlobals(); });

it('bakes soft tyre wear only on plain asphalt and keeps the lane markings identical', () => {
  const render = (tracks: boolean) => {
    const paint: number[][] = [];
    let pixels!: Uint8ClampedArray;
    const ctx = {
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(4 * w * h) }),
      putImageData: ({ data }: ImageData) => { pixels = data; },
      getImageData: () => ({ data: pixels }),
      fillRect: (...rect: number[]) => paint.push(rect),
      beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    makeAutobahnRoadTexture(0.5, tracks).dispose();
    return { pixels, paint };
  };
  const plain = render(true), layered = render(false);
  expect(plain.paint).toEqual(layered.paint);
  expect(plain.paint.every(([, , w]) => w * ATLAS_W / 1024 <= 0.31)).toBe(true);
  const difference = (x: number) => {
    let sum = 0;
    for (let i = 4 * Math.floor(x * 1024 / ATLAS_W); i < plain.pixels.length; i += 4096) {
      sum += plain.pixels[i] - layered.pixels[i];
    }
    return sum / 512;
  };
  for (const base of [LAYOUT.main, LAYOUT.exit]) for (const lane of MOTORWAY_LANES) {
    const x = base + lane;
    expect(difference(x)).toBeLessThan(-1);
    for (const side of [-1, 1]) {
      const centre = difference(x + side * 0.78), edge = difference(x + side * 1.08);
      expect(centre).toBeGreaterThan(3);
      expect(edge).toBeGreaterThan(0.5);
      expect(edge).toBeLessThan(centre * 0.65);
    }
  }
  expect(difference(LAYOUT.slip + 3)).toBe(0);
});

it('supports the slip road, wildlife fence and opposing viaduct posts on the actual faces', () => {
  const gradient = () => ({ addColorStop() {} });
  const pixels = (w: number, h: number) => ({ data: new Uint8ClampedArray(4 * w * h) });
  const ctx = new Proxy({
    measureText: (s: string) => ({ width: s.length * 16 }),
    createLinearGradient: gradient, createRadialGradient: gradient, createImageData: pixels,
    getImageData: (_x: number, _y: number, w: number, h: number) => pixels(w, h),
  }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const track = new Track(AUTOBAHN), terrain = buildTerrain(track, PLATEAU);
  const survey = terrain.near.heights.slice();
  const { group } = buildAutobahnScenery(track, terrain, { photoTextures: true, shadows: false, treeDensity: 0, treeLod: 380 });
  const mesh = (name: string) => group.getObjectByName(name) as THREE.Mesh;
  const bank = mesh('embankments'), deck = mesh('structures');
  const edge = track.width[0] / 2 + SHOULDER;
  // A column across the diagonals of the original survey had teeth over
  // a metre high. Check the triangles actually used for the grass.
  expect(terrain.near.heights.every((y, i) => y === survey[i])).toBe(true);
  const ground = mesh('terrain-near').children[0] as THREE.Mesh;
  const heights = survey.map((_, i) => ground.geometry.attributes.position.getY(i));
  const grid = { ...terrain.near, heights };
  const cut = (s: number) => {
    const p = track.pointAt(s, edge + 24);
    return rootingPoint(grid, p.x, p.z).y;
  };
  for (let s = 3540; s <= 3640; s += 2) {
    expect(Math.abs(cut(s) - (cut(s - 6) + cut(s + 6)) / 2)).toBeLessThan(0.15);
  }
  const ray = new THREE.Raycaster(undefined, new THREE.Vector3(0, -1, 0));
  const surface = (p: THREE.Vector3, support: THREE.Mesh) => {
    ray.ray.origin.copy(p).y += 2;
    return ray.intersectObject(support, false)[0]?.point.y ?? -Infinity;
  };
  // Follow the inner asphalt skirt of the ramp as it climbs off the plateau.
  const { uv, position } = mesh('road').geometry.attributes;
  const p = new THREE.Vector3();
  let skirts = 0;
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(uv.getX(i) * ATLAS_W - (LAYOUT.slip - 0.3)) > 0.001 || uv.getY(i) < 260 || uv.getY(i) > 380) continue;
    p.fromBufferAttribute(position, i);
    const depth = surface(p, bank) - p.y;
    expect(depth).toBeGreaterThan(1.2);
    expect(depth).toBeLessThan(1.4);
    skirts++;
  }
  expect(skirts).toBeGreaterThan(50);
  const { road } = mesh('road').geometry.attributes;
  // Trace the left edge of the actual strip, starting at the gore. A clamp
  // against survey heights left a 24 cm step here and a 42% grade 206 m on.
  const gore = track.zoneRanges('interchange')[0][0] + 300;
  const join = track.pointAt(gore, edge);
  let previous = track.pointAt(gore - 2, edge);
  let grade = (join.y - previous.y) / 2, samples = 0;
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(road.getY(i) - 4) > 0.001 || uv.getY(i) < 110) continue;
    const u = uv.getX(i) * ATLAS_W - LAYOUT.slip;
    if (Math.min(Math.abs(u), Math.abs(u - 8)) > 0.001) continue;
    p.fromBufferAttribute(position, i);
    expect(p.y - rootingPoint(grid, p.x, p.z).y).toBeGreaterThan(0.1);
    if (u > 4) continue;
    if (samples === 0) expect(p.distanceTo(join)).toBeLessThan(0.001);
    const next = (p.y - previous.y) / Math.hypot(p.x - previous.x, p.z - previous.z);
    expect(Math.abs(next)).toBeLessThan(0.062);
    expect(Math.abs(next - grade)).toBeLessThan(0.002);
    grade = next;
    previous = p.clone();
    samples++;
  }
  expect(samples).toBe(261);
  // Check both lips, including the narrow gap at the start of the exit.
  // The right skirt of the main exit shares the slip's left atlas coordinate.
  let lips = 0;
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(road.getY(i) - 4) > 0.001) continue;
    const u = uv.getX(i) * ATLAS_W - LAYOUT.slip;
    if (Math.min(Math.abs(u), Math.abs(u - 8)) > 0.001 || uv.getY(i) < 130 || uv.getY(i) % 10) continue;
    p.fromBufferAttribute(position, i);
    const drop = p.y - surface(p, bank);
    expect(drop).toBeGreaterThan(0.01);
    expect(drop).toBeLessThan(0.04);
    lips++;
  }
  expect(lips).toBeGreaterThanOrEqual(100);
  const [[a, b]] = track.zoneRanges('bridge');
  const nearEnd = (s: number) => Math.min(Math.abs(s - a), Math.abs(s - b)) < 16;
  const feet = (name: string, check: (s: number, lat: number) => void) => {
    const m = new THREE.Matrix4();
    for (const obj of group.getObjectByName(name)!.children) {
      const posts = obj as THREE.InstancedMesh;
      posts.geometry.computeBoundingBox();
      for (let i = 0; i < posts.count; i++) {
        posts.getMatrixAt(i, m);
        p.set(0, posts.geometry.boundingBox!.min.y, 0).applyMatrix4(m);
        const { s, lateral } = track.project(p.x, p.y, p.z);
        check(s, lateral);
      }
    }
  };
  let bridgePosts = 0, rampPosts = 0, stakes = 0;
  feet('delineators-tall', (s, lat) => {
    if (s > a && s < b && lat < -3 * edge) {
      expect(surface(p, deck) - p.y).toBeGreaterThan(0.1);
      bridgePosts++;
    }
    if (s > 3470 && s < 3540 && lat > 20) {
      expect(surface(p, bank) - p.y).toBeGreaterThan(0.2);
      rampPosts++;
    }
  });
  expect(bridgePosts).toBe(10);
  expect(rampPosts).toBe(4);
  // The approach must support the wing walls as well as the verge.
  // Under each box girder allow space for the bearing and the valley.
  for (const [end, toward] of [[a - 2, 1], [b + 2, -1]]) {
    for (const [centre, side] of [[0, 1], [-2 * edge - 2.6, -1]]) {
      for (let d = 1.65; d < 30; d += 0.75) {
        for (let x = -5; x <= 5; x++) {
          track.pointAt(end + toward * d, centre + x, p);
          expect(p.y - rootingPoint(grid, p.x, p.z).y).toBeGreaterThan(3.3 + 1);
        }
      }
      for (let d = 0.25; d < 9; d++) {
        track.pointAt(end - toward * d, centre + side * (edge + 3.48), p);
        const support = surface(p, deck);
        expect(p.y - support).toBeGreaterThan(0.5);
        expect(p.y - support).toBeLessThan(0.65);
      }
    }
  }
  const grounded = () => expect(p.y).toBeLessThan(Math.max(rootingPoint(grid, p.x, p.z).y, surface(p, bank)));
  feet('fence-posts', (s) => {
    if (!nearEnd(s)) return;
    grounded();
    stakes++;
  });
  expect(stakes).toBeGreaterThanOrEqual(6);
  // The wire between grounded posts can still span an open hollow.
  const fence = mesh('fence').geometry.attributes.position;
  for (let i = 0; i + 2 < fence.count; i += 2) {
    const u = new THREE.Vector3().fromBufferAttribute(fence, i);
    if (!nearEnd(track.project(u.x, u.y, u.z).s)) continue;
    const v = new THREE.Vector3().fromBufferAttribute(fence, i + 2);
    if (u.distanceTo(v) > 8) continue;
    for (let j = 0; j <= 8; j++) {
      p.lerpVectors(u, v, j / 8);
      grounded();
    }
  }
}, 20000);
