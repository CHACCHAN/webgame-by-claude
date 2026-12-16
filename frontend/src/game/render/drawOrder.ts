import type * as THREE from 'three';

/**
 * The order in which the scene's opaque things are drawn (`renderOrder`; three.js sorts by it first, then by the
 * distance of each object's centre, nearest first). The GPU's depth test throws away a fragment that lies behind what
 * is already drawn before shading it, so whatever stands in front and covers much is drawn first. Before 12-16 only
 * the sky and the forest had a place; the road, the land and the vehicles shared 0 and went by their centres, and a
 * course-long mesh's centre is far away: the land under the road and the road under the car were often shaded first
 * and then painted over. (The sky, at -10 without a depth test until 12-16, is drawn after all of these on the far
 * plane, `renderOrder` 1, where the depth holds nothing: `Environment.skyMaterial`.)
 *
 *  -9.6         vehicles: in a race the nearest of all (the road under the car, the trees behind it)
 *  -9.5 … -9.3  the forest's first passes (`vegetation.ts`: cut-out, depth, the sky's light)
 *  -9.2         the impostors' first pass (the far forest stands in front of the land: 14–21 % of a frame at
 *               Kirifuri, whose ground under it was shaded first while the land came before them, 12-16)
 *  -9           the road and the roadside (walls, rails, verges): in front of the land they are cut into
 *  -8.9 / -8.8  the land near / far (the far grid lies sunk under the near one)
 *  -8 … -5      the forest lit at equal depth, the impostors: only what is still seen of them
 *   0           the rest (props, structures, lamps, water)
 *   1           the sky (where nothing opaque stands); then what is seen through, back to front
 *
 * Opaque things only: a see-through one keeps its place among the see-through. The picture is the same in any order
 * (opaque, depth-tested); only the work under it changes.
 */
export const DRAW_ORDER = { vehicle: -9.6, impostorsFirst: -9.2, road: -9, terrainNear: -8.9, terrainFar: -8.8 } as const;

/** the forest's nearest level, lit (`vegetation.ts` counts its passes from here) */
export const FOREST = -8;

function placeOf(name: string): number | null {
  if (name === 'road' || name.startsWith('roadside-')) return DRAW_ORDER.road;
  if (name === 'terrain-near') return DRAW_ORDER.terrainNear;
  if (name === 'terrain-far') return DRAW_ORDER.terrainFar;
  return null;
}

/**
 * Gives a course's road, roadside and land (by their names, or their group's: the names the scenery builders give,
 * `TrackScenery.ts`, `autobahnScenery.ts`, `roadside.ts`, also read by `Game`'s `NOT_OCCLUDING`) their places; a
 * place already set stays. Returns how many meshes took each kind of place: a builder that names its road or land
 * otherwise leaves them at 0 without a word (the picture stays right, the work under it does not), so `Game` warns
 * on the console when a course's road or land took none, and `gpu-errors.cjs` counts that warning.
 */
export function orderScenery(group: THREE.Object3D) {
  const placed = { road: 0, land: 0 };
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.renderOrder !== 0 || ([] as THREE.Material[]).concat(m.material).some((x) => x.transparent)) return;
    let place: number | null = null;
    for (let x: THREE.Object3D | null = m; x && place === null; x = x === group ? null : x.parent) place = placeOf(x.name);
    if (place === null) return;
    m.renderOrder = place;
    if (place === DRAW_ORDER.road) placed.road++;
    else placed.land++;
  });
  return placed;
}
