import type { TerrainData } from '../track/terrain';
import { f1Point, inKirifuriTown, KIRIFURI_TOWN as town, type TownPoint } from '../track/kirifuriTown';
import { noise2, rng, smoothstep } from '../util/math';
import type { Planted } from './vegetation';
import { rootingPoint, SPECIES, UNDER_EYE } from './vegetationPlanting';

/** The plots have their own paving now. Keep gravel around the house foundations,
 * and let the ground layers return under the hedges and between the houses. Only
 * the land's existing vertex weights change. No detail branch in the shader. */
export function gardenGravel(x: number, z: number, urban: number, beyond: number) {
  if (urban <= 0 || !inKirifuriTown(x, z, 3)) return urban;
  return gravel(x, z, urban, beyond) * (1 - 0.9 * wild(x, z) * smoothstep(1.2, 3.4, beyond));
}

function gravel(x: number, z: number, urban: number, beyond: number) {
  let foundation = 0;
  if (x < 0) for (const house of town.houses) {
    const d = Math.max(Math.abs(x - house.x) - 4.6, Math.abs(z - house.z) - 3.7);
    foundation = Math.max(foundation, smoothstep(2.8, -0.4, d));
  }
  const bare = smoothstep(-0.14, 0.46, noise2(x * 0.11, z * 0.11) + 0.45 * noise2(x * 0.3, z * 0.3));

  // Carry the shoulder gravel over the join with the narrow roadside strip.
  // Feather it on the 4 m grid. The layer heights pick out individual stones.
  const grain = noise2(x * 0.145 + 2, z * 0.13);
  const shoulder = smoothstep(4.4, 1.1, beyond + grain);
  const [, , [bend, north], [end, south]] = town.lane;
  if (x < town.hotel.x - 24 || x > end + 8 || z < town.hotel.z) {
    return urban * Math.max(0.08 + 0.86 * Math.max(foundation, bare), 0.9 * shoulder);
  }

  // Wear along the back of the footway and from the last rear gate
  // towards the side street. Both ends are in world metres.
  const side = Math.abs(z - north - Math.max(0, x - bend) * (south - north) / (end - bend));
  const rim = smoothstep(3.9, 0.5, Math.abs(side - 4.65));
  const gate = Math.min(Math.hypot(x + 26.8, z - 1019.1), Math.hypot(x + 31.6, z - 1024));
  const worn = 0.33 + 0.31 * bare + 0.25 * grain + 0.18 * rim;
  return urban * Math.max(0.94 * foundation, Math.min(0.8, worn), 0.65 * smoothstep(3.6, 1.6, gate), 0.31 + 0.59 * shoulder);
}

/** Garden trees and hedges planted in the same batches as their wild counterparts.
 * The gaps are the entries off townStreets, including the steps to each front door.
 * No separate model, shadow pass or draw. The road's view line also applies in town. */
export function gardens(terrain: TerrainData, ids: string[], views?: (x: number, z: number) => number) {
  const plants: Planted[] = [];
  const random = rng(1829);
  function put(id: string, [x, z]: TownPoint, size: number, width: number) {
    const species = ids.indexOf(id);
    if (species < 0) return;
    const { y, nx, nz } = rootingPoint(terrain.near, x, z);
    const tall = SPECIES[id].tall!;
    // Use plantCover's limit for low shrubs. The earthwork can already stand above
    // the slope of a view to the water. In those places keep ground cover only.
    const limit = views ? Math.max(id === 'yabu' ? UNDER_EYE * 0.8 : 0, views(x, z) - y) / tall : 1;
    const scale = Math.min(size * (0.92 + 0.16 * random()), limit);
    if (scale < size * 0.4) return;
    plants.push({
      species, variant: Math.floor(random() * 8), x, z, y: y - 0.12, nx, nz,
      seed: random(), yaw: random() * 2 * Math.PI, scale, girth: width * (0.88 + random() * 0.26),
      tint: random(), small: Math.min(3.1, 1 / scale), casts: true,
    });
  }
  // Trees between plots, the hotel wings and the caldera wall. Keep the lake side open.
  for (const [x, z] of [[-133, 1017], [-113, 1013], [-91.65, 1018], [-74, 1013], [-60, 1012], [-18, 1009], [-130, 995], [-56, 990], [-21, 992]]) {
    put('buna', [x, z], 0.34, 0.91);
  }
  for (const [x, z] of [[-147.4, 996], [-113, 1030], [-110, 1032], [-92.55, 1034], [-77, 1037], [-72, 1036], [-65, 1035], [-16, 1010]]) {
    put('hinoki', [x, z], 0.53, 0.83);
  }
  // Small groups of pines in the planted strips between the quay paths and on the
  // side of the last house. Leave the footway, cables and the drops to the houses free.
  for (const [x, z] of [[-135, 983], [-132, 985], [-63, 988], [-48, 992], [-29, 988], [-25, 989], [-3, 991], [0, 990],
    [-12, 1008], [-14, 1007], [-19, 1016], [-106, 1020], [-137, 1013], [-135, 1014]]) {
    put('akamatsu', [x, z], 0.27 + random() * 0.16, 0.86);
  }
  for (const dir of [-1, 1]) {
    for (const [x, z] of [[27, 1], [29, -3], [30, 4], [26, -8]]) put('akamatsu', f1Point(x * dir, z), 0.43, 0.92);
    for (let i = 0; i < 11; i++) put('yabu', f1Point((25.4 + random() * 4.9) * dir, -6 + i), 0.67, 1.08);
  }
  // Short banks of shrubs along the paths rather than a continuous wall across entrances.
  for (const [x, z, count, spacing = 1.05] of [[-148.65, 1011, 2], [-134.88, 1010.5, 5, 0.8], [-123, 1010, 4], [-112.5, 1012, 5],
    [-100.25, 1011, 2, 0.52], [-91.88, 1011, 3, 0.86], [-82.21, 1011, 2, 0.64], [-67.15, 1010, 5], [-59, 1009, 6],
    [-137, 996, 10], [-65, 992, 10], [-51, 994, 5], [-36, 992, 7], [-17, 990, 11]]) {
    for (let k = 0; k < count; k++) put('yabu', [x + k * spacing, z + random() * 0.42], 0.46, 1.2);
  }
  // Narrow groups fit between plot walls. The last house has a wider
  // stand beside its back gate. Keep the long view across the shoulder.
  for (const [x, z, across = 0.8, along = 0.576] of [
    [-134, 983], [-62, 988], [-48, 992], [-29, 989], [-24, 990], [-6, 990], [-0.35, 991.15, 0.58, 0.49],
    [-11.2, 1008.7, 1.03, 0.72], [-16.35, 1014, 0.75, 1.15], [-22.35, 1021.05, 1.08, 0.4],
    [-91.15, 1017, 0.37, 1.02], [-112, 1020], [-133.4, 1014.6, 0.62, 0.88]]) {
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4, d = Math.sqrt(k);
      put('yabu', [x + Math.cos(a) * d * across, z + Math.sin(a) * d * along], 0.28 + random() * 0.26, 1.18);
    }
  }
  return plants;
}

/** How well what nobody mows has closed over the corner between the last house, the lane and the road: 0 paved, a plot's or bare … 1 */
function wild(x: number, z: number) {
  if (x < -18 || x > 30 || z < 996 || z > 1020 || !inKirifuriTown(x, z, 0)) return 0;
  const last = town.houses[town.houses.length - 1], [, , [bend, north], [end, south]] = town.lane;
  // clear of the lane and its footways, of the house's plot, and of the paving by the road
  const lane = z - north - Math.max(0, Math.min(1, (x - bend) / (end - bend))) * (south - north) - 6.4;
  const plot = Math.max(Math.abs(x - last.x) - 8.6, Math.abs(z - last.z) - 8);
  if (lane < 0 || plot < 0) return 0;
  return smoothstep(-0.62, -0.05, noise2(x / 6, z / 6) + 0.4 * noise2(x / 1.7, z / 1.7));
}

/** Nobody mows that corner: grass to the knee, stands of pampas grass where the footway ends (quality ultra and high; in the
 * undergrowth's own batches). */
export function gardenGrass(terrain: TerrainData, ids: string[], views?: (x: number, z: number) => number) {
  const plants: Planted[] = [], random = rng(733);
  for (let k = 0; k < 4600; k++) {
    const x = -18 + random() * 48, z = 996 + random() * 24, roll = random(), yaw = random() * 2 * Math.PI, seed = random(), tint = random(), size = random();
    // (thick and thin by the pace, each stand of its own height: tufts of one size a step apart are a nursery)
    const grown = wild(x, z), stand = noise2(x / 3.1 + 40, z / 3.1);
    if (grown <= 0 || roll > grown * (0.42 + 0.5 * smoothstep(-0.3, 0.35, stand))) continue;
    const id = seed < 0.05 && stand > 0.1 ? 'susuki' : 'kusa', species = ids.indexOf(id);
    if (species < 0) continue;
    const { y, nx, nz } = rootingPoint(terrain.near, x, z), scale = (id === 'kusa' ? 0.72 : 0.62) * (0.5 + 0.5 * size + 0.45 * smoothstep(-0.2, 0.5, stand));
    if (views && y + (SPECIES[id].tall ?? 0.5) * scale > Math.max(views(x, z), y + UNDER_EYE)) continue;
    plants.push({ species, variant: Math.floor(seed * 8), x, z, y: y - 0.03, nx, nz, seed, yaw, scale, girth: 0.9 + 0.4 * size, tint, small: 1, casts: false });
  }
  return plants;
}

/** … and the turf between them (quality ultra: `nearGrass.ts`' blades, its first shape) */
export function gardenTurf(terrain: TerrainData) {
  const plants: Planted[] = [], random = rng(2741);
  for (let k = 0; k < 48 * 24 * 5; k++) {
    const x = -18 + random() * 48, z = 996 + random() * 24, roll = random(), size = random(), yaw = random() * 2 * Math.PI, seed = random(), tint = random();
    const grown = wild(x, z);
    if (roll > grown) continue;
    const { y, nx, nz } = rootingPoint(terrain.near, x, z);
    plants.push({ species: 0, variant: 0, x, z, y: y - 0.012, nx, nz, seed, yaw, scale: 0.6 + 0.5 * grown + 0.35 * size, girth: 0.9 + 0.35 * size, tint: Math.min(1, 0.25 + 0.55 * tint + 0.2 * (1 - grown)), casts: false });
  }
  return plants;
}
