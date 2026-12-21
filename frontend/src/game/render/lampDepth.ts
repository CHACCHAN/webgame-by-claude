import { Vector3, type Group } from 'three';
import { LAMP_TILE as TILE, LAMP_ACROSS as ACROSS, FIELD_TABLE } from './lightAtlas';
import { lampAt, fieldLayout, LAMP_REACH, LAMP_LIGHT_DROP, type FieldLamp } from './lampField';
import { lampCasters } from './lampCasters';
import { lampPlants } from './lampPlants';

// One depth map per fixed lamp, looking down. Project the lower half of
// the octahedron onto a square, four octants meeting at the centre. Within
// each octant 1 / (|x| + |y| + |z|) is affine after the projection.
// The 4 channels of each tile hold depths for 4 independent lamps.
const WIDTH = TILE * ACROSS;
const N = TILE * TILE;
const HALF = TILE / 2;
const SUNK = 0.001; // protect the projection singularity, including along the outermost texels
const NEAR = 0.45; // omit the fixture itself
const NORMAL = new Float32Array(N);
for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
  const u = (x + 0.5) / HALF - 1, v = (y + 0.5) / HALF - 1;
  NORMAL[y * TILE + x] = Math.hypot((u - v) / 2, (u + v) / 2, 1 - Math.max(Math.abs(u), Math.abs(v)));
}

function polygon() {
  return Array.from({ length: 8 }, () => new Vector3());
}

// Use fixed property reads for every clipped edge.
function coordinate(v: Vector3, axis: 'x' | 'y' | 'z') {
  return axis === 'x' ? v.x : axis === 'y' ? v.y : v.z;
}

/** Sutherland–Hodgman clipping against one half-space. */
function clip(p: Vector3[], n: number, q: Vector3[], axis: 'x' | 'y' | 'z', sign: number, bias = 0) {
  let m = 0, a = p[n - 1], da = sign * coordinate(a, axis) - bias;
  for (let i = 0; i < n; i++) {
    const b = p[i], db = sign * coordinate(b, axis) - bias;
    if ((da < 0) !== (db < 0)) q[m++].lerpVectors(a, b, da / (da - db));
    if (db >= 0) q[m++].copy(b);
    da = db;
    a = b;
  }
  return m;
}

function raster(a: Vector3, b: Vector3, c: Vector3, depth: Float32Array, start: number) {
  const x0 = Math.ceil(Math.min(a.x, b.x, c.x)), x1 = Math.floor(Math.max(a.x, b.x, c.x));
  if (x1 < x0) return;
  const y0 = Math.ceil(Math.min(a.y, b.y, c.y)), y1 = Math.floor(Math.max(a.y, b.y, c.y));
  if (y1 < y0) return;
  const ax = b.x - a.x, ay = b.y - a.y, bx = c.x - a.x, by = c.y - a.y;
  const det = ax * by - bx * ay;
  if (Math.abs(det) < 1e-8) return;
  const du = by / det, dv = -ay / det, zu = b.z - a.z, zv = c.z - a.z;
  for (let y = y0; y <= y1; y++) {
    let u = ((x0 - a.x) * by - (y - a.y) * bx) / det;
    let v = (ax * (y - a.y) - ay * (x0 - a.x)) / det;
    for (let x = x0, i = start + y * TILE + x; x <= x1; x++, i++, u += du, v += dv) {
      if (u < -1e-7 || v < -1e-7 || u + v > 1.0000001) continue;
      const inv = a.z + zu * u + zv * v;
      // Reject a facet inside the fixture here. Discarding it after
      // rasterisation would also lose any wall behind it on this ray.
      if (inv > depth[i] && inv * NEAR <= NORMAL[i - start]) depth[i] = inv;
    }
  }
}

function project(p: Vector3[], n: number, out: Vector3[], depth: Float32Array, start: number) {
  for (let i = 0; i < n; i++) {
    const { x, y, z } = p[i];
    const w = 1 / (Math.abs(x) - y + Math.abs(z));
    out[i].set((1 + (x + z) * w) * HALF - 0.5, (1 + (z - x) * w) * HALF - 0.5, w);
  }
  for (let i = 2; i < n; i++) raster(out[0], out[i - 1], out[i], depth, start);
}

function stamp(p: Vector3[], n: number, sx: Vector3[], sz: Vector3[], out: Vector3[], depth: Float32Array, start: number) {
  for (let x = -1; x <= 1; x += 2) {
    const m = clip(p, n, sx, 'x', x);
    if (m < 3) continue;
    for (let z = -1; z <= 1; z += 2) {
      const k = clip(sx, m, sz, 'z', z);
      if (k >= 3) project(sz, k, out, depth, start);
    }
  }
}

// Pack one lamp into its channel of a shared tile.
function packTile(data: Uint8Array, depth: Float32Array, i: number) {
  const tile = i >> 2, j0 = ((Math.floor(tile / ACROSS) * WIDTH + tile % ACROSS) * TILE * 4) + (i & 3);
  for (let p = 0; p < N; p++) {
    const inv = depth[i * N + p];
    if (inv <= 0) continue;
    const d = NORMAL[p] / inv;
    if (d >= LAMP_REACH) continue;
    data[j0 + (Math.floor(p / TILE) * WIDTH + p % TILE) * 4] = Math.round(d * 255 / LAMP_REACH);
  }
}

const CELL = 12;
const cell = (x: number, z: number) => x + z * 65536;

/** Use precisely the positions the shader decodes, including table quantisation. */
export function buildLampDepth(lights: readonly FieldLamp[], group: Group) {
  const field = fieldLayout(lights);
  const count = Math.min(FIELD_TABLE - 1, lights.length);
  if (!count) return new Uint8Array();
  const grid = new Map<number, number[]>();
  const sources: Vector3[] = [];
  const reach = LAMP_REACH;
  for (let i = 0; i < count; i++) {
    const at = lampAt(field, i);
    at.y -= LAMP_LIGHT_DROP;
    sources.push(at);
    for (let z = Math.floor((at.z - reach) / CELL); z <= Math.floor((at.z + reach) / CELL); z++) {
      for (let x = Math.floor((at.x - reach) / CELL); x <= Math.floor((at.x + reach) / CELL); x++) {
        const key = cell(x, z);
        let lamps = grid.get(key);
        if (!lamps) grid.set(key, lamps = []);
        lamps.push(i);
      }
    }
  }
  const depth = new Float32Array(count * N);
  const tri = polygon(), down = polygon(), sx = polygon(), sz = polygon(), out = polygon();
  const mark = new Int32Array(count);
  let serial = 0;
  const paint = (a: Vector3, b: Vector3, c: Vector3, i: number) => {
    const src = sources[i];
    const hi = Math.max(a.y, b.y, c.y);
    tri[0].subVectors(a, src);
    tri[1].subVectors(b, src);
    tri[2].subVectors(c, src);
    const at = i * N;
    let n = 3, p = tri;
    if (hi > src.y - SUNK) {
      n = clip(tri, 3, down, 'y', -1, SUNK);
      if (n < 3) return;
      p = down;
    }
    // Clipping to the lamp plane cannot introduce another octant.
    const single = tri[0].x * tri[1].x > 0 && tri[0].x * tri[2].x > 0 &&
      tri[0].z * tri[1].z > 0 && tri[0].z * tri[2].z > 0;
    if (single) project(p, n, out, depth, at);
    else stamp(p, n, sx, sz, out, depth, at);
  };
  const emit = (a: Vector3, b: Vector3, c: Vector3) => {
    const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x);
    const z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z);
    const lo = Math.min(a.y, b.y, c.y), hi = Math.max(a.y, b.y, c.y);
    const stopX = Math.floor(x1 / CELL), stopZ = Math.floor(z1 / CELL);
    serial++;
    for (let z = Math.floor(z0 / CELL); z <= stopZ; z++) for (let x = Math.floor(x0 / CELL); x <= stopX; x++) {
      const list = grid.get(cell(x, z));
      if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        if (mark[i] === serial) continue;
        mark[i] = serial;
        const src = sources[i];
        if (lo >= src.y - SUNK) continue;
        const dx = Math.max(x0 - src.x, src.x - x1, 0), dz = Math.max(z0 - src.z, src.z - z1, 0);
        const dy = Math.max(src.y - hi, 0);
        if (dx * dx + dz * dz + dy * dy >= reach * reach) continue;
        paint(a, b, c, i);
      }
    }
  };
  lampCasters(group, emit, sources);
  lampPlants(group, (x, z) => grid.get(cell(Math.floor(x / CELL), Math.floor(z / CELL))), sources, paint);
  const data = new Uint8Array(Math.ceil(count / (ACROSS * 4)) * TILE * WIDTH * 4).fill(255);
  for (let i = 0; i < count; i++) packTile(data, depth, i);
  return data;
}
