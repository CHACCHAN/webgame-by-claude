import type { Object3D } from 'three';
import type { ForestOptions, ForestSpecies, Planted } from './vegetation';

/** floats per instance: x, y, z, yaw, height scale, girth, tint, seed */
export const STRIDE = 8;
export const IMPOSTOR_STRIDE = 12;

export const MAX_VARIANTS = 8;

// instA.w normally holds a yaw in radians. Trees that never come near enough for
// a mesh use it for a fixed view instead. The instances are sorted by road distance.
export const FIXED_VIEW = 8;

/** a plant's smallness is kept in steps of this (0 … 7 of them: 1 … 3.1), so that the picking and the shaders count the same */
export const SMALL_STEP = 0.3;

/** the ground's slope under a plant (the normal's x and z) and its tint (0…1) in one float: see `instanceNodes` */
function packLook(nx: number, nz: number, tint: number) {
  const q = (v: number) => Math.round((Math.min(1, Math.max(-1, v)) + 1) * 31.5);
  return q(nx) + q(nz) * 64 + Math.min(0.999, Math.max(0, tint));
}

export interface Chunk {
  x: number;
  z: number;
  radius: number;
  /** per species × variant: the instances' data */
  sets: Map<number, Float32Array>;
  /** the same of those that throw shadows */
  casters: Map<number, Float32Array>;
  /** distance to the viewer at the pick under way */
  d: number;
}

// The populated batches, before any viewer-dependent culling. Use the
// same chunk data as the live shadow pass for the fixed lamps' one bake.
export const shadowForests = new WeakMap<Object3D, { species: ForestSpecies[]; chunks: Chunk[] }>();

/** Make the CPU instance lists and the cards for the whole course. A tile
 * and one of its shadow lists are views into a single allocation. Only
 * selected rows are sent to the mesh buffers as the camera moves. */
export function forestInstances(
  species: readonly ForestSpecies[], plants: readonly Planted[],
  opts: Pick<ForestOptions, 'chunk' | 'impostors' | 'shadows'>,
) {
  const chunks: Chunk[] = [];
  let count = 0;
  const size = opts.chunk ?? 32;
  const impostors = opts.impostors !== false;
  // Already ordered for most undergrowth. Never sort our caller's array.
  for (let i = 1; i < plants.length; i++) {
    if ((plants[i].order ?? 0) < (plants[i - 1].order ?? 0)) {
      plants = plants.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      break;
    }
  }
  // Size the final arrays before filling them. Each plant needs only a
  // reference to its bucket here, even if it also has an impostor and shadow.
  interface Bucket { count: number; cast: number; next: number; shadow: number }
  interface Cell { x0: number; x1: number; z0: number; z1: number; sets: Map<number, Bucket> }
  const cells = new Map<number, Cell>();
  const slots = new Array<Bucket>(plants.length);
  const counts = new Uint32Array(species.length);
  const total = new Uint32Array(species.length * MAX_VARIANTS);
  const totalCast = new Uint32Array(total.length);
  let rows = 0;
  for (let i = 0; i < plants.length; i++) {
    const p = plants[i], sp = species[p.species];
    if (!sp) continue;
    count++;
    if (impostors && sp.model.imp) counts[p.species]++;
    if (p.far) continue;
    // Up to 65536 chunks across. The largest course spans fewer than 500.
    const ck = Math.floor(p.x / size) * 65536 + Math.floor(p.z / size);
    let cell = cells.get(ck);
    if (!cell) {
      cell = { x0: p.x, x1: p.x, z0: p.z, z1: p.z, sets: new Map() };
      cells.set(ck, cell);
    } else {
      cell.x0 = Math.min(cell.x0, p.x);
      cell.x1 = Math.max(cell.x1, p.x);
      cell.z0 = Math.min(cell.z0, p.z);
      cell.z1 = Math.max(cell.z1, p.z);
    }
    const k = p.species * MAX_VARIANTS + p.variant % sp.model.variants.length;
    let bucket = cell.sets.get(k);
    if (!bucket) {
      bucket = { count: 0, cast: 0, next: 0, shadow: 0 };
      cell.sets.set(k, bucket);
    }
    slots[i] = bucket;
    bucket.count++;
    total[k]++;
    rows++;
    if (opts.shadows > 0 && p.casts !== false && p.casts !== 'baked') {
      bucket.cast++;
      totalCast[k]++;
      rows++;
    }
  }
  const data = new Float32Array(rows * STRIDE);
  let offset = 0;
  for (const { x0, x1, z0, z1, sets } of cells.values()) {
    const out = new Map<number, Float32Array>(), casters = new Map<number, Float32Array>();
    for (const [k, b] of sets) {
      b.next = offset;
      offset += b.count * STRIDE;
      out.set(k, data.subarray(b.next, offset));
      if (b.cast) {
        b.shadow = offset;
        offset += b.cast * STRIDE;
        casters.set(k, data.subarray(b.shadow, offset));
      }
    }
    chunks.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, radius: Math.hypot(x1 - x0, z1 - z0) / 2, sets: out, casters, d: 0 });
  }

  // Fill all three lists in the original stable order. Small plants and
  // rocks use the same slope, scale and seed packing as the GPU decoder.
  const all = species.map((_, i) => new Float32Array(counts[i] * IMPOSTOR_STRIDE));
  counts.fill(0);
  const row = new Float32Array(STRIDE);
  for (let i = 0; i < plants.length; i++) {
    const p = plants[i], sp = species[p.species];
    if (!sp) continue;
    const small = Math.min(7, Math.max(0, Math.round(((p.small ?? 1) - 1) / SMALL_STEP)));
    const lean = Math.round(Math.min(1, Math.max(0, p.lean ?? 0)) * 7);
    const seed = sp.look.kind === 'rock' ? (p.embed ?? 0) * 0.5 : p.seed;
    row[0] = p.x; row[1] = p.y; row[2] = p.z; row[3] = p.yaw;
    row[4] = p.scale; row[5] = p.girth;
    row[6] = packLook(p.nx ?? 0, p.nz ?? 0, p.tint);
    row[7] = lean + 8 * small + Math.min(0.999, Math.max(0, seed));
    if (impostors && sp.model.imp) {
      const buf = all[p.species], at = counts[p.species]++ * IMPOSTOR_STRIDE;
      buf.set(row, at);
      buf[at + 3] = p.far ? FIXED_VIEW + (Math.round(-p.yaw * 4 / Math.PI) & 7) : p.yaw % (2 * Math.PI);
      const f = sp.model.variants[p.variant % sp.model.variants.length].impostor;
      if (f) {
        buf[at + 8] = f.half;
        buf[at + 9] = f.height;
        buf[at + 10] = f.base;
        buf[at + 11] = f.cell[1];
      }
    }
    const b = slots[i];
    if (!b) continue;
    data.set(row, b.next);
    b.next += STRIDE;
    if (b.cast && p.casts !== false && p.casts !== 'baked') {
      data.set(row, b.shadow);
      b.shadow += STRIDE;
    }
  }
  return { count, chunks, total, totalCast, impostors, counts, all };
}
