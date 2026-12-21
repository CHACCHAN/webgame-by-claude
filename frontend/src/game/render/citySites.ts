import type { TerrainData } from '../track/terrain';
import { RIDGE, type CityDef } from '../track/landforms';
import { noise2, rng } from '../util/math';
import { rootingPoint } from './vegetationPlanting';

/** Distant settlements only. Keep plot selection independent of the colour and count RNG.
 * Both placement calls reuse the same result. Copy the coordinates immediately. */
export function citySites(terrain: TerrainData, city: CityDef) {
  const { near, far } = terrain, water = terrain.landform.waterLevel;
  const x1 = near.x0 + near.cell * (near.nx - 1), z1 = near.z0 + near.cell * (near.nz - 1);
  const gridAt = (x: number, z: number) => x >= near.x0 && x <= x1 && z >= near.z0 && z <= z1 ? near : far;
  const ridge = terrain.landform === RIDGE;
  const rand = rng(city.x + city.z);
  const ca = Math.cos(city.angle), sa = Math.sin(city.angle);
  // Three-metre cells plus a one-cell margin. Leave room for the street bend and the plot search.
  const halfX = Math.ceil((Math.abs(city.rx * ca) + Math.abs(city.rz * sa) + 220) / 3);
  const halfZ = Math.ceil((Math.abs(city.rx * sa) + Math.abs(city.rz * ca) + 220) / 3);
  const stride = 2 * halfX;
  const taken = new Uint32Array(Math.ceil(stride * 2 * halfZ / 32));
  const result = { x: 0, y: 0, z: 0 };
  // Rotate a golden-angle spiral per plot. Stop at the first usable bench within 62.5 m.
  const spiral = Array.from({ length: 26 }, (_, i) => [Math.cos(2.4 * i) * 2.5 * i, Math.sin(2.4 * i) * 2.5 * i]);
  // Sample the mesh itself. A bilinear average can put a window underground in a 24 m cell.
  function place(x: number, z: number, h: number, dx = 0, dz = 0) {
    let best = Infinity, bx = x, by = 0, bz = z, cell = 0;
    const a = rand() * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    for (const [u, v] of spiral) {
      const px = x + dx + u * c - v * s, pz = z + dz + u * s + v * c;
      const key = (halfZ + Math.floor((pz - city.z) / 3)) * stride + halfX + Math.floor((px - city.x) / 3);
      if (taken[key >>> 5] & (1 << (key & 31))) continue;
      const grid = gridAt(px, pz);
      const p = rootingPoint(grid, px, pz);
      if (p.steep >= best || (water !== null && p.y <= water + 1.2) || (grid === near && !(terrain.roadDistAt(px, pz) > 35))) continue;
      best = p.steep;
      bx = px; by = p.y; bz = pz; cell = key;
      if (best <= 0.33) break;
    }
    if (!Number.isFinite(best)) {
      // The original point already passed the road, water and neighbourhood checks.
      by = rootingPoint(gridAt(x, z), x, z).y;
    } else {
      for (let j = cell - stride; j <= cell + stride; j += stride) {
        for (let k = j - 1; k <= j + 1; k++) taken[k >>> 5] |= 1 << (k & 31);
      }
    }
    result.x = bx; result.y = by + h; result.z = bz;
    return result;
  }
  return {
    street(x: number, z: number, u: number, v: number) {
      // Contiguous stretches share a bend. Neighbouring streets have different bends and spacings.
      const du = 135 * noise2(u / 310, v / 215) + 7 * (rand() - 0.5);
      const dv = 75 * noise2(u / 195, v / 270 + 12) + 7 * (rand() - 0.5);
      // Low path lights along the ridge, taller lamps on the bay's avenues.
      const bend = ridge ? 0.5 : 1;
      return place(x, z, (ridge ? 0.95 : 3.9) + 0.55 * rand(), (du * ca - dv * sa) * bend, (du * sa + dv * ca) * bend);
    },
    // Sample a few lit bays on the same storey, with dark floors between them.
    // Work down from the highest window. Keep both its position and the aviation light above it.
    facade(pos: number[], first: number) {
      let floor = 0, bay = 0;
      for (let i = pos.length - 3; i > first; i -= 3) {
        const row = Math.round((pos[first + 1] - pos[i + 1]) / 9.6);
        bay = row === floor ? bay + 1 : Math.floor((pos[i] - pos[first]) * 0.6);
        floor = row;
        pos[i] = pos[first] + bay * 4.2 * ca;
        pos[i + 1] = pos[first + 1] - floor * 9.6;
        pos[i + 2] = pos[first + 2] + bay * 4.2 * sa;
      }
    },
    window(x: number, z: number) {
      const sill = 1.3 + 0.4 * rand(), upstairs = rand() < 0.09 && !ridge;
      return place(x, z, sill + (upstairs ? 3 : 0));
    },
  };
}
