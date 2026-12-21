import { Vector3, type Group, type BufferGeometry } from 'three';
import { MAX_VARIANTS, shadowForests, STRIDE } from './forestInstances';

interface Band { y: number; r: number }

/** Width by height of an existing shadow caster. Use only the dense centre
 * of a crown. A whole silhouette would make a solid wall out of open leaves. */
function profile(geometry: BufferGeometry, tree: boolean) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const h = max.y;
  if (!tree) {
    const r = ((max.x - min.x) + (max.z - min.z)) * 0.16;
    return [{ y: -0.08 * h, r: r * 0.65 }, { y: h * 0.42, r }, { y: h * 0.79, r: r * 0.34 }];
  }
  const p = geometry.getAttribute('position');
  const out: Band[] = [];
  for (let i = 0; i < p.count;) {
    const y = p.getY(i);
    let r = 0, n = 0;
    do {
      r += Math.hypot(p.getX(i), p.getZ(i));
      n++; i++;
    } while (i < p.count && p.getY(i) === y);
    out.push({ y, r: r / n * 0.89 });
  }
  return out;
}

/** Project the local profile towards each lamp. Its contour in the depth
 * atlas needs two triangles per band, regardless of the trunk's tessellation. */
export function lampPlants(group: Group, nearby: (x: number, z: number) => number[] | undefined,
  sources: Vector3[], emit: (a: Vector3, b: Vector3, c: Vector3, source: number) => void) {
  const profiles = new Map<BufferGeometry, Band[]>();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3();
  group.traverse((object) => {
    const forest = shadowForests.get(object);
    if (!forest) return;
    for (const chunk of forest.chunks) for (const [key, list] of chunk.casters) {
      const sp = forest.species[Math.floor(key / MAX_VARIANTS)];
      const v = sp.model.variants[key % MAX_VARIANTS];
      const shape = v.hull ?? v.lods[2] ?? v.lods[1];
      if (!shape) continue;
      let bands = profiles.get(shape);
      if (!bands) profiles.set(shape, bands = profile(shape, !!v.hull));
      for (let j = 0; j < list.length; j += STRIDE) {
        const x = list[j], z = list[j + 2];
        const lamps = nearby(x, z);
        if (!lamps) continue;
        const scale = list[j + 4], width = scale * list[j + 5];
        const y = list[j + 1];
        if (scale * bands[bands.length - 1].y < 0.21) continue;
        for (const i of lamps) {
          const src = sources[i];
          if (src.y <= y) continue;
          const dx = x - src.x, dz = z - src.z;
          const dist2 = dx * dx + dz * dz;
          if (dist2 > 22 * 22 || dist2 < 0.01) continue;
          const s = width / Math.sqrt(dist2);
          for (let k = 0; k < bands.length; k++) {
            const band = bands[k];
            const h = y + band.y * scale, r = band.r * s;
            c.set(x - dz * r, h, z + dx * r);
            d.set(x + dz * r, h, z - dx * r);
            if (k) {
              emit(a, b, c, i);
              emit(c, d, b, i);
            }
            if (h >= src.y) break;
            a.copy(c); b.copy(d);
          }
        }
      }
    }
  });
}
