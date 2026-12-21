import * as THREE from 'three';
import { refineBounds } from './sceneryBounds';
import { PICTURE_LAYER } from './viewLayers';

const identity = new THREE.Matrix4();

/** Only opaque, non-casting meshes in a single view. Use the actual render
 * frustum, including projection jitter. Reject an empty range before three
 * enqueues a draw. The course normally lives at the world origin. */
function onView(mesh: THREE.Mesh, update: (view: Pick<THREE.Frustum, 'intersectsBox'>) => void) {
  const temp = new THREE.Box3();
  // three prepares render lists even for geometry skipped later by the shadow
  // callback. A shadow camera must never change this view's index buffer.
  mesh.layers.set(PICTURE_LAYER);
  mesh.intersectsFrustum = (frustum) => {
    if (mesh.matrixWorld.equals(identity)) update(frustum);
    else update({ intersectsBox: b => frustum.intersectsBox(temp.copy(b).applyMatrix4(mesh.matrixWorld)) });
    return mesh.geometry.drawRange.count > 0;
  };
}

/** Bounds of referenced vertices, including clipped cells and every triangle added during clearRoadbed. */
function blockBounds(geo: THREE.BufferGeometry, i: number, end: number) {
  const p = geo.attributes.position.array, index = geo.index!.array;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let j = i; j < end; j++) {
    const k = 3 * index[j], x = p[k], y = p[k + 1], z = p[k + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)).expandByScalar(0.25);
}

function bounds(geo: THREE.BufferGeometry, first: number, size: number) {
  const n = geo.index!.count, boxes: THREE.Box3[] = [];
  for (let i = first; i < n; i += size) boxes.push(blockBounds(geo, i, Math.min(n, i + size)));
  return boxes;
}

function trim(geo: THREE.BufferGeometry, size: number, boxes: THREE.Box3[], view: Pick<THREE.Frustum, 'intersectsBox'>) {
  let lo = 0, hi = boxes.length;
  while (lo < hi && !view.intersectsBox(boxes[lo])) lo++;
  while (hi > lo && !view.intersectsBox(boxes[hi - 1])) hi--;
  const n = geo.index!.count, start = Math.min(n, lo * size);
  geo.setDrawRange(start, Math.min(n, hi * size) - start);
}

/** Strip indices already run along the road. Trim both ends, leaving the order and GPU buffers untouched. */
export function cullRoad(mesh: THREE.Mesh, size = 384) {
  const geo = mesh.geometry, boxes = bounds(geo, 0, size);
  onView(mesh, view => trim(geo, size, boxes, view));
}

/** Static indexed batches, in site order. The three shadow views and the picture can all
 * enqueue the same object before it is drawn. Trim only during the actual draw, using
 * that camera's projection in mesh space. Keep the complete geometry for baking and rays. */
export function cullStructure(mesh: THREE.Mesh, size = 384) {
  const geo = mesh.geometry, boxes = bounds(geo, 0, size);
  if (boxes.length < 2) return;
  refineBounds(mesh, boxes);
  const clip = new THREE.Matrix4(), view = new THREE.Frustum();
  mesh.onBeforeRender = function (_, _scene, camera) {
    if (!this.frustumCulled || (camera as THREE.ArrayCamera).isArrayCamera) return;
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.matrixWorld);
    view.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth);
    trim(geo, size, boxes, view);
  };
  mesh.onAfterRender = () => geo.setDrawRange(0, Infinity);
}

/** Convert grid rows to full square blocks, followed by the right edge, bottom edge and roadbed triangles.
 * The short remainder stays at the front, outside the swaps. No second copy survives construction. */
function pack(data: Uint32Array, nx: number, nz: number, edge: number) {
  const w = nx - 1, h = nz - 1, width = w - w % edge, height = h - h % edge;
  const packed = new Uint32Array(data.length);
  let out = 0;
  const rect = (x: number, z: number, cols: number, rows: number) => {
    for (let j = z; j < z + rows; j++) {
      const i = (j * w + x) * 6;
      packed.set(data.subarray(i, i + cols * 6), out);
      out += cols * 6;
    }
  };
  for (let z = 0; z < height; z += edge) {
    for (let x = 0; x < width; x += edge) rect(x, z, edge, edge);
  }
  if (width < w) rect(width, 0, w - width, height);
  if (height < h) for (let x = 0; x < w; x += edge) rect(x, height, Math.min(w - x, edge), h - height);
  packed.set(data.subarray(h * w * 6), out);
  const first = data.length % (edge * edge * 6);
  data.set(packed.subarray(0, data.length - first), first);
  data.set(packed.subarray(data.length - first), 0);
  return first;
}

/** The front of the one index buffer holds all blocks intersecting the view. Swap whole blocks only when
 * visibility changes. GPU copies of inactive blocks can be stale, so always upload any growing tail. */
export function cullTerrain(mesh: THREE.Mesh, nx: number, nz: number, edge = 24) {
  const geo = mesh.geometry, index = geo.index!, data = index.array;
  if (!(data instanceof Uint32Array) || data.length < (nx - 1) * (nz - 1) * 6) return;
  const first = pack(data, nx, nz, edge), size = edge * edge * 6;
  const boxes = bounds(geo, first, size), scratch = new Uint32Array(size);
  const remainder = first ? blockBounds(geo, 0, first) : null;
  let active = boxes.length;
  onView(mesh, (view) => {
    let lo = 0, hi = boxes.length;
    const ranges = index.updateRanges;
    const before = ranges.length;
    while (lo < hi) {
      if (view.intersectsBox(boxes[lo])) { lo++; continue; }
      do { hi--; } while (hi > lo && !view.intersectsBox(boxes[hi]));
      if (hi === lo) break;
      const a = first + lo * size, b = first + hi * size;
      const box = boxes[lo]; boxes[lo] = boxes[hi]; boxes[hi] = box;
      scratch.set(data.subarray(a, a + size));
      data.copyWithin(a, b, b + size);
      data.set(scratch, b);
      if (lo < active) {
        const last = ranges[ranges.length - 1];
        if (ranges.length > before && last.start + last.count === a) last.count += size;
        else index.addUpdateRange(a, size);
      }
      lo++;
    }
    if (lo > active) index.addUpdateRange(first + active * size, (lo - active) * size);
    if (ranges.length > before) {
      if (ranges.length > 12) {
        index.clearUpdateRanges();
        index.addUpdateRange(0, first + lo * size);
      }
      index.needsUpdate = true;
    }
    active = lo;
    const empty = active === 0 && remainder && !view.intersectsBox(remainder);
    geo.setDrawRange(0, empty ? 0 : first + active * size);
  });
}

/** Mountain passes only. Order the near grid in columns and the far grid by bearing towards the finish.
 * Keep a single contiguous interval, including any holes between visible tiles. No updates to the index. */
export function cullPassGround(mesh: THREE.Mesh, nx: number, nz: number, farRoute?: Float32Array) {
  const geo = mesh.geometry, index = geo.index!, src = index.array, p = geo.attributes.position.array;
  const n = 8, w = nx - 1, h = nz - 1, base = w * h * 6;
  if (!(src instanceof Uint32Array) || src.length < base || w < n || h < n) return;
  const dx = farRoute ? farRoute[farRoute.length - 3] - farRoute[0] : 0;
  const dz = farRoute ? farRoute[farRoute.length - 1] - farRoute[2] : 0;
  // The eye travels across the near grid but stays near the middle of the far one.
  // Put the wrap of the far bearings a quarter of the grid back from the centre.
  const back = Math.hypot(dx, dz) / 4, tiles = [];
  for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) {
    const u = (x + 0.5) / n - 0.5, v = (z + 0.5) / n - 0.5;
    tiles.push({ x, z, key: farRoute ? Math.atan2(v * dx - u * dz, u * dx + v * dz + back) : x * n - z });
  }
  tiles.sort((a, b) => a.key - b.key);

  // A cut cell stays within its original x/z interval. Include even the lowest added vertex in the y extent.
  let low = Infinity, high = -Infinity;
  for (let i = 1; i < p.length; i += 3) {
    if (p[i] < low) low = p[i];
    if (p[i] > high) high = p[i];
  }
  const ordered = new Uint32Array(src.length), boxes: THREE.Box3[] = [], offsets = [0];
  let at = 0;
  for (const { x, z } of tiles) {
    // Keep the extra roadbed triangles together in the middle, so they don't pin either end.
    if (boxes.length === n * n / 2 && src.length > base) {
      boxes.push(blockBounds(geo, base, src.length));
      ordered.set(src.subarray(base), at);
      at += src.length - base;
      offsets.push(at);
    }
    const a = Math.floor(x * w / n), b = Math.floor((x + 1) * w / n);
    const c = Math.floor(z * h / n), d = Math.floor((z + 1) * h / n);
    boxes.push(new THREE.Box3(
      new THREE.Vector3(p[a * 3], low, p[c * nx * 3 + 2]),
      new THREE.Vector3(p[b * 3], high, p[d * nx * 3 + 2]),
    ).expandByScalar(0.25));
    for (let j = c; j < d; j++) {
      ordered.set(src.subarray((j * w + a) * 6, (j * w + b) * 6), at);
      at += (b - a) * 6;
    }
    offsets.push(at);
  }
  index.array = ordered;
  onView(mesh, (view) => {
    let lo = 0, hi = boxes.length;
    while (lo < hi && !view.intersectsBox(boxes[lo])) lo++;
    while (hi > lo && !view.intersectsBox(boxes[hi - 1])) hi--;
    geo.setDrawRange(offsets[lo], offsets[hi] - offsets[lo]);
  });
}
