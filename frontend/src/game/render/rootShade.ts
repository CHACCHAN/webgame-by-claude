import * as THREE from 'three';
import { cameraPosition, float, mix, positionWorld, smoothstep, texture, uniform, varying, vec4 } from 'three/tsl';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { MAX_VARIANTS, STRIDE, shadowForests, type Chunk } from './forestInstances';
import { clearing } from './instancing';
import type { Float, Vec4 } from './tslNoise';

/** The ambient occlusion image cannot see the hidden side of a leaf. A soft
 * contact term under a plant or a rock keeps it rooted even at a distance
 * or under an overcast sky. Stamp nearby root positions into a single R8
 * texture. Its world grid is fixed. Only the covered area follows the eye. */
const EXTENT = 128, RESOLUTION = 4, SIZE = EXTENT * RESOLUTION;
const STRIP = 16, LIMIT = 4;
interface Foot { radius: number; strength: number }

function plantFeet(group: THREE.Group) {
  const chunks: Chunk[] = [], offsets = [0];
  const sets: Float32Array[] = [], feet: Foot[] = [];
  group.traverse((obj) => {
    const forest = shadowForests.get(obj);
    if (!forest) return;
    const shapes: Foot[] = [];
    forest.species.forEach(({ model }, i) => {
      model.variants.forEach((v, j) => {
        const g = v.lods[2] ?? v.lods[1];
        if (!g) return;
        if (!g.boundingBox) g.computeBoundingBox();
        const box = g.boundingBox!;
        const r = (box.max.x - box.min.x + box.max.z - box.min.z) * 0.25;
        const shrub = model.id === 'sasa' || model.id === 'yabu';
        const rock = model.id === 'iwa';
        const radius = r * (v.impostor ? 0.72 : rock ? 1.14 : shrub ? 1.04 : 0.81);
        const strength = v.impostor ? 0.62 : rock ? 0.83 : shrub ? 0.8 : 0.51;
        shapes[i * MAX_VARIANTS + j] = { radius, strength };
      });
    });
    // Keep the original chunk bounds, instance arrays and one footprint per
    // variant. Each chunk takes the same contiguous range in both flat lists.
    for (const chunk of forest.chunks) {
      const start = sets.length;
      for (const [k, rows] of chunk.sets) {
        const shape = shapes[k];
        if (!shape) continue;
        sets.push(rows);
        feet.push(shape);
      }
      if (sets.length === start) continue;
      chunks.push(chunk);
      offsets.push(sets.length);
    }
  });
  return { chunks, offsets, sets, feet };
}

/** Texel centres are on half coordinates. Accumulate overlapping crowns
 * in transmittance, so none can make a black circle on bare ground. */
function foot(left: number, top: number, right: number, bottom: number, data: Uint8Array, x: number, z: number, radius: number, strength: number) {
  const r = Math.max(1.4, radius * RESOLUTION), inv = 1 / (r * r);
  const x0 = Math.max(left, Math.ceil(x - r)), x1 = Math.min(right - 1, Math.floor(x + r));
  const z0 = Math.max(top, Math.ceil(z - r)), z1 = Math.min(bottom - 1, Math.floor(z + r));
  for (let j = z0; j <= z1; j++) {
    const height = 1 - (z - j) * (z - j) * inv;
    for (let i = x0, k = x0 + j * SIZE; i <= x1; i++, k++) {
      const a = height - (x - i) * (x - i) * inv;
      if (a > 0) data[k] += (237 - data[k]) * (strength * a * a);
    }
  }
}

export function rootShade(group: THREE.Group, mat: THREE.Material) {
  if (!(mat instanceof MeshStandardNodeMaterial) || !mat.colorNode) return;
  const { chunks, offsets, sets, feet } = plantFeet(group);
  if (!chunks.length) return;
  const data = new Uint8Array(SIZE * SIZE);
  const map = new THREE.DataTexture(data, SIZE, SIZE, THREE.RedFormat);
  map.name = 'root-occlusion';
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  // A material-owned texture, included in course accounting and disposal.
  Object.assign(mat, { rootMap: map });
  const corner = uniform(new THREE.Vector2(1e6, 1e6));
  const sample = texture(map, positionWorld.xz.sub(corner).div(EXTENT));
  // The grid always covers at least 52 m from the camera. Let the
  // shortest plants fade into the soil before their last LOD ends.
  // Hide the same clearing as the garage's vegetation.
  const range = positionWorld.sub(cameraPosition).length();
  const open = smoothstep(clearing.z.sub(3), clearing.z, positionWorld.xz.sub(clearing.xy).length());
  const fade = varying(smoothstep(24, 46, range).oneMinus().mul(open));
  const dark = (sample.r.mul(fade) as Float).toVar();
  const base = mat.colorNode as unknown as Vec4;
  mat.colorNode = vec4(base.rgb.mul(float(1).sub(dark.mul(0.78))), base.a);
  if (mat instanceof MeshPhysicalNodeMaterial && mat.specularIntensityNode) {
    const spec = mat.specularIntensityNode as Float;
    mat.specularIntensityNode = spec.mul(mix(1, 0.12, dark));
  }

  function stamp(x: number, z: number, left: number, top: number, right: number, bottom: number) {
    const lo = left / RESOLUTION - LIMIT, hi = right / RESOLUTION + LIMIT;
    const low = top / RESOLUTION - LIMIT, high = bottom / RESOLUTION + LIMIT;
    for (let j = top; j < bottom; j++) data.fill(0, j * SIZE + left, j * SIZE + right);
    for (let c = 0; c < chunks.length; c++) {
      const chunk = chunks[c];
      const rx = chunk.x - x, rz = chunk.z - z;
      if (rx + chunk.radius < lo || rx - chunk.radius > hi || rz + chunk.radius < low || rz - chunk.radius > high) continue;
      for (let g = offsets[c]; g < offsets[c + 1]; g++) {
        const rows = sets[g], { radius, strength } = feet[g];
        for (let i = 0; i < rows.length; i += STRIDE) {
          const dx = rows[i] - x, dz = rows[i + 2] - z;
          if (dx < lo || dx > hi || dz < low || dz > high) continue;
          const r = Math.min(LIMIT, radius * rows[i + 4] * rows[i + 5]);
          if (r < 0.12) continue;
          foot(left, top, right, bottom, data, dx * RESOLUTION - 0.5, dz * RESOLUTION - 0.5, r, strength);
        }
      }
    }
  }

  // 4 m of hysteresis on each side of a tile edge. A parked camera
  // that rocks across the edge never has to restamp the same strip.
  const axis = (p: number, last: number) => Math.abs(p - last - EXTENT / 2) < STRIP * 0.75
    ? last : Math.round(p / STRIP) * STRIP - EXTENT / 2;
  return (eye: THREE.Vector3) => {
    const x = axis(eye.x, corner.value.x), z = axis(eye.z, corner.value.y);
    const dx = (x - corner.value.x) * RESOLUTION, dz = (z - corner.value.y) * RESOLUTION;
    if (!dx && !dz) return;
    corner.value.set(x, z);
    if (Math.abs(dx) >= SIZE || Math.abs(dz) >= SIZE) stamp(x, z, 0, 0, SIZE, SIZE);
    else {
      // One contiguous move retains all valid texels. Rebuild the two
      // entering strips, including what wrapped around the row ends.
      const delta = dx + dz * SIZE;
      data.copyWithin(Math.max(0, -delta), Math.max(0, delta));
      if (dz > 0) stamp(x, z, 0, SIZE - dz, SIZE, SIZE);
      if (dz < 0) stamp(x, z, 0, 0, SIZE, -dz);
      const start = Math.max(0, -dz), end = SIZE - Math.max(0, dz);
      if (dx > 0) stamp(x, z, SIZE - dx, start, SIZE, end);
      if (dx < 0) stamp(x, z, 0, start, -dx, end);
    }
    map.needsUpdate = true;
  };
}
