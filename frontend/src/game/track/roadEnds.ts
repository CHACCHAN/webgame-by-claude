// The road goes on where a course ends. A pass road stopped dead at its first and its last metre: in the garage a bank stood across the lanes behind the
// car, and past the finish one drove at a hillside. Each end now runs on for `LONG` metres round a bend, out of sight, on the same bed cut into the same
// hillside. Nobody gets there (`PhysicsWorld` closes the road at both ends), so it is land and asphalt only: `terrain.ts` lays its bed as it does the
// course's own, `roadGeometry` is continued by `runOn`, and whatever is planted asks `keepClear`.
import { BufferAttribute, type BufferGeometry, Vector3 } from 'three';
import { DS, type Track } from './Track';
import { SHOULDER } from './roadGeometry';
import { clamp, smoothstep } from '../util/math';

/** how the road leaves the course: seen on the way out, `turn` 1 = a left-hand bend of radius `r` (m), `g` = the grade the road takes on */
export interface RoadEnd { turn: 1 | -1; r: number; g: number }

/** m the road runs on */
const LONG = 130;

/** The centreline beyond one end, a point a metre, the first one metre out. `right` is the course's right, as everywhere along the track. */
export interface Beyond {
  /** the track's last sample on this side, and the way out from it (−1: back from the start) */
  from: number; way: 1 | -1;
  count: number;
  pos: Float32Array; right: Float32Array; up: Float32Array; bank: Float32Array;
  /** how sharply the road bends to the left along the course there (1/m), as `Track.curvature` */
  bend: Float32Array;
}

const done = new WeakMap<Track, Beyond[]>();

/** both ends, where the landform says how they go on (`Landform.ends`: before the start, past the finish) */
export function roadBeyond(track: Track, ends?: readonly [RoadEnd, RoadEnd]): Beyond[] {
  if (!ends) return [];
  let out = done.get(track);
  if (!out) done.set(track, (out = [lay(track, ends[0], -1), lay(track, ends[1], 1)]));
  return out;
}

function lay(track: Track, end: RoadEnd, way: 1 | -1): Beyond {
  const from = way < 0 ? 0 : track.count - 1, o = from * 3, n = Math.round(LONG / DS);
  const pos = new Float32Array(n * 3), right = new Float32Array(n * 3), up = new Float32Array(n * 3), bank = new Float32Array(n), bend = new Float32Array(n);
  let x = track.pos[o], y = track.pos[o + 1], z = track.pos[o + 2], h = track.heading[from] + (way < 0 ? Math.PI : 0);
  const g0 = way * track.fwd[o + 1], f = new Vector3(), r = new Vector3(), u = new Vector3();
  for (let i = 0; i < n; i++) {
    // (the bend begins a few metres out and tightens over thirty: the road's edges have no corner at the seam)
    const k = (end.turn / end.r) * smoothstep(4, 34, i), g = g0 + (end.g - g0) * smoothstep(0, 40, i);
    h += (k * DS) / 2;
    x += Math.sin(h) * DS;
    z += Math.cos(h) * DS;
    y += g * DS;
    h += (k * DS) / 2;
    pos.set([x, y, z], i * 3);
    // as `Track` does it, along the course: the outer edge of a bend stands higher
    f.set(Math.sin(h), g, Math.cos(h)).multiplyScalar(way).normalize();
    r.set(-f.z, 0, f.x).normalize();
    bank[i] = track.bank[from] * smoothstep(20, 0, i) + clamp(k * way * 3.2, -0.08, 0.08);
    bend[i] = track.curvature[from] * smoothstep(20, 0, i) + k * way;
    r.applyAxisAngle(f, -bank[i]);
    u.crossVectors(r, f).normalize();
    r.toArray(right, i * 3);
    u.toArray(up, i * 3);
  }
  return { from, way, count: n, pos, right, up, bank, bend };
}

/** The road's mesh carried on: rows of `buildRoadGeometry`'s own section, behind its own (`BikeModel` finds a row by its number), s running on below 0 and
 * past the track's length. */
export function runOn(geometry: BufferGeometry, track: Track, beyond: readonly Beyond[], step = 2): BufferGeometry {
  if (!beyond.length) return geometry;
  const uv0 = geometry.getAttribute('uv');
  let cols = 1;
  while (cols < uv0.count && uv0.getY(cols) === uv0.getY(0)) cols++;
  const base = uv0.count, index = [...geometry.index!.array], added = { position: [] as number[], normal: [] as number[], uv: [] as number[], road: [] as number[] };
  let at = base;
  for (const b of beyond) {
    const rows = Math.floor(b.count / step) + 1, hw = track.width[b.from] / 2 + SHOULDER, last = Math.floor(b.from / step) * cols;
    for (let q = 0; q < rows; q++) {
      const i = q * step - 1, s = b.from + b.way * q * step;
      for (let c = 0; c < cols; c++) {
        const skirt = c === 0 || c === cols - 1, lat = c === 0 ? -hw - 0.6 : c === cols - 1 ? hw + 0.6 : -hw + ((c - 1) / (cols - 3)) * hw * 2;
        if (q === 0) {
          // the seam: the course's own last row
          const v = last + c;
          for (const [name, list] of Object.entries(added)) {
            const a = geometry.getAttribute(name);
            for (let k = 0; k < a.itemSize; k++) list.push(a.array[v * a.itemSize + k]);
          }
          continue;
        }
        const o = i * 3, drop = skirt ? 0.9 : 0;
        added.position.push(b.pos[o] + b.right[o] * lat - b.up[o] * drop, b.pos[o + 1] + b.right[o + 1] * lat - b.up[o + 1] * drop, b.pos[o + 2] + b.right[o + 2] * lat - b.up[o + 2] * drop);
        added.normal.push(b.up[o], b.up[o + 1], b.up[o + 2]);
        added.uv.push(c === 0 ? -0.04 : c === cols - 1 ? 1.04 : (c - 1) / (cols - 3), s);
        added.road.push(lat, hw, -b.bend[i]);
      }
    }
    // (columns run left → right; rows run along the course, or against it before the start)
    for (let q = 0; q < rows - 1; q++) for (let c = 0; c < cols - 1; c++) {
      const near = at + q * cols + c, far = near + cols, [a, d] = b.way > 0 ? [near, far] : [far, near];
      index.push(a, a + 1, d, a + 1, d + 1, d);
    }
    at += rows * cols;
  }
  for (const [name, list] of Object.entries(added)) {
    const a = geometry.getAttribute(name), all = new Float32Array(a.array.length + list.length);
    all.set(a.array);
    all.set(list, a.array.length);
    geometry.setAttribute(name, new BufferAttribute(all, a.itemSize));
  }
  geometry.setIndex(index);
  return geometry;
}

/** circles nothing may take root in */
export const keepClear = (track: Track, beyond: readonly Beyond[]) => beyond.flatMap((b) => {
  const r = track.width[b.from] / 2 + SHOULDER + 1.6, out: { x: number; z: number; r: number }[] = [];
  for (let i = 2; i < b.count; i += 4) out.push({ x: b.pos[i * 3], z: b.pos[i * 3 + 2], r });
  return out;
});
