import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Track } from '../track/Track';
import { tiles } from './autobahnScenery';
import { cullPassGround, cullRoad, cullStructure, cullTerrain } from './groundCull';
import { clearRoadbed } from './roadside';

function grid(w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, h, w, h).rotateX(-Math.PI / 2).translate(w / 2, 0, h / 2);
  g.setIndex(new THREE.Uint32BufferAttribute(g.index!.array, 1));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial());
}

function above(x: number, z: number, width: number, depth: number) {
  const c = new THREE.OrthographicCamera(-width / 2, width / 2, depth / 2, -depth / 2, 0.1, 50);
  c.position.set(x, 10, z);
  c.up.set(0, 0, -1);
  c.lookAt(x, 0, z);
  return c;
}

function prepare(m: THREE.Mesh, camera: THREE.Camera) {
  m.updateMatrixWorld();
  camera.updateMatrixWorld();
  const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const visible = m.intersectsFrustum(new THREE.Frustum().setFromProjectionMatrix(vp, camera.coordinateSystem, camera.reversedDepth));
  expect(visible).toBe(m.geometry.drawRange.count > 0);
}

// The renderer only receives the marked ranges, and only on a version change. Hidden slots may be stale.
function buffer(m: THREE.Mesh) {
  const g = m.geometry, index = g.index!, data = index.array, copy = data.slice();
  let version = index.version;
  return (camera: THREE.Camera) => {
    prepare(m, camera);
    expect(g.index).toBe(index);
    expect(index.array).toBe(data);
    const { start, count } = g.drawRange;
    expect(start % 3 + count % 3).toBe(0);
    expect(start + count).toBeLessThanOrEqual(index.count);
    const ranges = index.updateRanges;
    expect(ranges.length).toBeLessThanOrEqual(12);
    if (index.version !== version) {
      expect(ranges.length).toBeGreaterThan(0);
      for (const r of ranges) copy.set(data.subarray(r.start, r.start + r.count), r.start);
      version = index.version;
      index.clearUpdateRanges();
    }
    const shown = copy.subarray(start, start + count);
    expect(shown.every((v, i) => v === data[start + i])).toBe(true);
    return shown;
  };
}

describe('one draw per visible ground mesh', () => {
  it('keeps both named terrain groups and their original buffers on the open courses', () => {
    for (const [name, tx, tz] of [
      ['terrain-near', 16, 2], ['terrain-far', 8, 4],
      ['terrain-near', 12, 12], ['terrain-far', 6, 6],
    ] as const) {
      const { geometry, material } = grid(48, 48);
      const group = tiles(geometry, 49, 49, tx, tz, material, name);
      expect(group.name).toBe(name);
      expect(group.children).toHaveLength(1);
      const mesh = group.children[0] as THREE.Mesh;
      expect(mesh.name).toBe(name);
      expect(mesh.geometry).toBe(geometry);
      expect(mesh.material).toBe(material);
      const draw = buffer(mesh);
      expect(draw(above(36, 36, 20, 20))).toHaveLength(24 * 24 * 6);
      expect(draw(above(24, 24, 50, 50))).toHaveLength(48 * 48 * 6);
    }
  });

  it('swaps across the active boundary and restores stale slots on growth, including after zero', () => {
    const m = grid(16, 2), ix = m.geometry.index!;
    cullTerrain(m, 17, 3, 2);
    const draw = buffer(m);
    const view = (a: number, b: number) => above(a + b, 1, 2 * (b - a) - 1, 1);
    const check = (a: number, b: number) => {
      const camera = view(a, b), shown = draw(camera), slots = [];
      for (let i = 0; i < shown.length; i += 24) slots.push(shown[i] / 2);
      expect(slots.sort()).toEqual(Array.from({ length: b - a }, (_, i) => a + i));
      const version = ix.version, order = shown.slice();
      expect(draw(camera)).toEqual(order);
      expect(ix.version).toBe(version);
      expect(ix.updateRanges).toHaveLength(0);
    };
    check(0, 8);
    check(0, 4);
    expect(ix.version).toBe(0); // shrink without moving any visible slot
    check(4, 8);
    expect(ix.version).toBeGreaterThan(0);
    check(6, 8);
    check(0, 8); // no swaps needed, but the back half of the buffer is stale
    expect(draw(view(10, 11))).toHaveLength(0);
    check(2, 6);
    prepare(m, view(0, 2)); // two changes before a pending upload is consumed
    check(5, 8);
    check(0, 8);
  });

  it('bounds fragmented writes and can hide a grid smaller than a single block', () => {
    const m = grid(64, 64);
    cullTerrain(m, 65, 65, 2);
    const draw = buffer(m);
    const half = above(48, 32, 31, 65);
    prepare(m, half);
    expect(m.geometry.index!.updateRanges).toEqual([{ start: 0, count: 32 * 64 * 6 }]);
    expect(draw(half)).toHaveLength(32 * 64 * 6);
    expect(draw(above(32, 32, 65, 65))).toHaveLength(64 * 64 * 6);
    const small = grid(3, 1);
    cullTerrain(small, 4, 2);
    const smallDraw = buffer(small);
    expect(smallDraw(half)).toHaveLength(0);
    expect(smallDraw(above(1, 0.5, 4, 2))).toHaveLength(18);
    expect(small.geometry.index!.version).toBe(0);
  });

  for (const system of [THREE.WebGPUCoordinateSystem, THREE.WebGLCoordinateSystem]) {
    it(`keeps a separate range for each draw of one static shadow caster (${system})`, () => {
      const m = grid(1, 32), g = m.geometry;
      const initial = { ...g.drawRange };
      m.position.set(7, 2, 9);
      m.rotateY(Math.PI / 2);
      m.updateMatrixWorld();
      cullStructure(m, 12);
      const view = above(12, 8.5, 1, 1), shadow = above(34, 8.5, 1, 1);
      for (const camera of [view, shadow]) {
        camera.coordinateSystem = system;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        expect(m.intersectsFrustum(new THREE.Frustum().setFromProjectionMatrix(vp, system))).toBe(true);
        expect(g.drawRange).toEqual(initial);
      }
      const draw = (camera: THREE.Camera) => {
        const args = [null, null, camera, g, m.material, null] as unknown as Parameters<typeof m.onBeforeRender>;
        m.onBeforeRender(...args);
        const range = { ...g.drawRange };
        m.onAfterRender(...args);
        expect(g.drawRange).toEqual(initial);
        expect(g.index!.version).toBe(0);
        return range;
      };
      expect(draw(shadow)).toEqual({ start: 26 * 6, count: 12 });
      expect(draw(view)).toEqual({ start: 4 * 6, count: 12 });
      expect(draw(new THREE.ArrayCamera([new THREE.PerspectiveCamera()]))).toEqual(initial);
      m.frustumCulled = false;
      expect(draw(view)).toEqual(initial);
    });

    it(`trims road ends at the actual near and far planes without changing strip order (${system})`, () => {
      const g = new THREE.BufferGeometry(), points: number[] = [];
      for (const d of [1, 1, 2.1, 2.2, 30, 30, 13, 13, 15]) {
        points.push(-0.2, 0, -d, 0.2, 0, -d, 0, 0.2, -d);
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      g.setIndex(Array.from({ length: points.length / 3 }, (_, i) => i));
      const m = new THREE.Mesh(g), c = new THREE.PerspectiveCamera(60, 1, 2, 14);
      m.position.x = c.position.x = 10;
      c.coordinateSystem = system;
      c.updateProjectionMatrix();
      cullRoad(m, 6);
      const draw = buffer(m), original = g.index!.array.slice();
      expect(draw(c)).toEqual(original.slice(6, 24)); // the gap in the middle stays
      c.rotateY(Math.PI);
      expect(draw(c)).toHaveLength(0);
      c.rotateY(Math.PI);
      c.far = 16;
      c.updateProjectionMatrix();
      expect(draw(c)).toEqual(original.slice(6)); // short last block
      expect(g.index!.array).toEqual(original);
      expect(g.index!.version).toBe(0);
    });

    it.each(['swaps', 'columns', 'bearing'])(`keeps cut cells, roadbed returns and uneven edges through a turn (%s, ${system})`, (layout) => {
      const w = 27, h = 19, nx = w + 1, nz = h + 1;
      const track = new Track({ id: 'test', start: { x: 13, y: 0, z: 0, heading: 0 }, baseWidth: 6,
        sectors: 1, startS: 1, runoff: 1, segs: [{ len: h, g: 0 }] });
      const heights = new Float32Array(nx * nz), roadDist = heights.map((_, i) => Math.abs(i % nx - 13));
      const m = grid(w, h), g = m.geometry;
      clearRoadbed(track, { x0: 0, z0: 0, cell: 1, nx, nz, heights, roadDist, edgeDist: roadDist.map((d) => d - 3.6) }, g);
      const p = g.attributes.position, positions = p.array.slice();
      let a = g.index!.array;
      expect(a.length).toBeGreaterThan(w * h * 6);
      const faces = () => Array.from({ length: a.length / 3 }, (_, i) => a.subarray(3 * i, 3 * i + 3).join(',')).sort();
      const original = faces();
      if (layout === 'swaps') cullTerrain(m, nx, nz, 4);
      else cullPassGround(m, nx, nz, layout === 'bearing' ? track.pos : undefined);
      a = g.index!.array;
      const packed = a.slice();
      let trimmedStart = false, trimmedEnd = false;
      const draw = buffer(m), c = new THREE.PerspectiveCamera(65, 1.7, 0.25, 18);
      c.coordinateSystem = system;
      c.position.set(13, 1, 9);
      const v = new THREE.Vector4(), clip = new THREE.Matrix4(), codes = new Uint8Array(p.count);
      for (let j = 0; j <= 48; j++) {
        c.rotation.set(-0.18, j * Math.PI / 24, 0, 'YXZ');
        c.updateProjectionMatrix();
        c.projectionMatrix.elements[8] += (j % 3 - 1) / 960;
        const shown = draw(c);
        expect(shown.length).toBeGreaterThan(0);
        const { start, count } = g.drawRange;
        trimmedStart ||= start > 0;
        trimmedEnd ||= start + count < a.length;
        // Independent homogeneous clip test. Every omitted triangle must lie beyond one common plane.
        clip.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
        for (let i = 0; i < p.count; i++) {
          const { x, y, z, w } = v.set(p.getX(i), p.getY(i), p.getZ(i), 1).applyMatrix4(clip);
          const near = system === THREE.WebGPUCoordinateSystem ? 0 : -w;
          codes[i] = (x < -w ? 1 : 0) | (x > w ? 2 : 0) | (y < -w ? 4 : 0) | (y > w ? 8 : 0) |
            (z < near ? 16 : 0) | (z > w ? 32 : 0);
        }
        for (let i = 0; i < a.length; i += 3) {
          if (i >= start && i < start + count) continue;
          if (!(codes[a[i]] & codes[a[i + 1]] & codes[a[i + 2]])) throw new Error(`missing face at turn ${j}, index ${i}`);
        }
      }
      expect(trimmedEnd).toBe(true);
      if (layout !== 'swaps') {
        expect(trimmedStart).toBe(true);
        expect(g.index!.version).toBe(0);
        expect(g.index!.array).toEqual(packed);
        expect(draw(above(-50, -50, 2, 2))).toHaveLength(0);
        expect(draw(above(13, 9, 30, 24))).toHaveLength(a.length);
      }
      expect(faces()).toEqual(original);
      expect(p.array).toEqual(positions);
    });
  }
});
