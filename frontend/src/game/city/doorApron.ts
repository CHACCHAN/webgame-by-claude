// 西新宿八丁目. The two shutter sills face a sloping tiled walk.
// The normal dips below BANK.door even where tellYards has left the
// planting strip clear. Keep the paving on the walk to the kerb.
import { KIND } from './format';
import type { GroundMesh } from './ground';
import { WAY_LEVEL } from './mounds';
import { MARK, type Layer } from './paving';
import { slopeShops } from './doorBeds';

export function layNarukoWalk(layer: Layer, g: GroundMesh, corner: readonly [number, number]) {
  const f = slopeShops(corner)?.f;
  if (!f) return;
  // Every connected tiled forecourt has one laying angle and one
  // set of slabs (ground.ts). Take both from the foot of the shutter.
  const x = f.x(40, 1.4), z = f.z(40, 1.4);
  let row = -1, best = 4;
  for (let i = 0; i < g.kind.length; i++) {
    if (g.kind[i] !== KIND.tiled) continue;
    const r = (g.position[3 * i] - x) ** 2 + (g.position[3 * i + 2] - z) ** 2;
    if (r < best) { row = 2 * i; best = r; }
  }
  if (row < 0) return;
  // This is only the skin. Retain the bank beyond the last jamb
  // and clip against the surveyed tiles so the carriageway is clear.
  const point = (u: number, d: number) => [100 * f.x(u, d), 100 * f.z(u, d)];
  const p = [...point(33.2, 0), ...point(43.31, 0), ...point(43.31, 4.25), ...point(33.2, 4.25)];
  const start = layer.pos.length;
  layer.lay(p, [g.way[row], 0, 0, g.way[row + 1], 0, 0], 1 << KIND.tiled, MARK.none, WAY_LEVEL, .35);

  // A painted stripe can take the normal of a single triangle by
  // the kerb. Here it would put a hard edge in an otherwise continuous
  // slab. Sample the original vertex normals where the walk is clipped,
  // including the smooth transition between the bank and the shop.
  const { position, normal, index } = g;
  for (let i = 0; i < g.lying; i += 3) {
    if (g.kind[index[i]] !== KIND.tiled) continue;
    const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2];
    const x = position[a], z = position[a + 2];
    const dx = position[b] - x, dz = position[b + 2] - z;
    const ex = position[c] - x, ez = position[c + 2] - z;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < .0001) continue;
    for (let j = start; j < layer.pos.length; j += 3) {
      const u = layer.pos[j] - x, v = layer.pos[j + 2] - z;
      const s = (u * ez - v * ex) / det, t = (v * dx - u * dz) / det;
      if (s < -.0001 || t < -.0001 || s + t > 1.0001) continue;
      for (let k = 0; k < 3; k++) layer.nor[j + k] = (1 - s - t) * normal[a + k] + s * normal[b + k] + t * normal[c + k];
    }
  }
}
