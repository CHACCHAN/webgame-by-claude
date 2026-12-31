// The same surveyed corner and footprints for the town and walking
// workers. Keep this independent of the display meshes and materials.
import type { Building, Tile } from './format';

export const southeastEdges = [1, 2, 3];
export function southeastFaces(corner: readonly number[] | undefined, b: Building): readonly number[] | undefined {
  const p = b.ring;
  if (corner?.[0] === -512 && corner[1] === 1024 && b.base === 362 && b.height === 316 &&
    p.length === 22 && p[2] === 3604 && p[3] === 2935 && p[4] === 4475 && p[5] === 1346 &&
    p[6] === 5945 && p[7] === 941 && p[8] === 7351 && p[9] === 1745) return southeastEdges;
}

export const oiwakeMarkers = [
  { name: 'plate', x: 51, z: 3.326, r: .512, h: 0 },
  { name: 'stone', x: 50.424, z: 3.014, r: .078, h: .717 },
  { name: 'mast', x: 50.125, z: 3.13, r: .063, h: 2.699 },
] as const;
const raised = oiwakeMarkers.filter((p) => p.h);

export function oiwakePosts(x: number, z: number, tile: Tile) {
  if (x === -512 && z === 1024 && tile.buildings.some((b) => southeastFaces([x, z], b))) return raised;
}

export function markerLevel(x: number, z: number) {
  const [disk] = oiwakeMarkers;
  return 36.76975 - .0099 * (x - disk.x) - .00842 * (z - disk.z);
}
