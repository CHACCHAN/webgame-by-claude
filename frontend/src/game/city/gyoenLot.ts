// 新宿御苑 新宿門. Shared by the people, the collision surfaces and the mesh.
// Local metres in the visitor centre's tile. See docs/realism/gyoen.
import { KIND, LEVEL, RUN, type Building, type Run, type Sheet, type Tile } from './format';
import type { Way } from './parks';

const footprint = [6581, 11688, 6433, 11951, 7062, 12306, 6232, 13776, 3244, 12090,
  3327, 11943, 2969, 11741, 3265, 11218, 3089, 11119, 3326, 10700, 3522, 10811,
  3808, 10304, 4619, 10761, 4696, 10625];
export function gyoenCentre(corner: readonly number[] | undefined, b: Building) {
  return corner?.[0] === -256 && corner[1] === 1152 && b.base === 355 && b.height === 41
    && b.ring.length === footprint.length && footprint.every((v, i) => b.ring[i] === v);
}

export function gyoenTile(x: number, z: number, tile: Tile) {
  return x === -256 && z === 1152 && tile.buildings.some((b) => gyoenCentre([x, z], b));
}

// Measured against edge 8. Two camera distances give the height and
// setback of the ridge; see tools/city/gyoen-fit.ts for the uncertainty.
export const centreFront = {
  threshold: .42, width: 4.2, head: 3.51, canopy: 6.04, spring: 4.51,
  radius: 1.60, lip: 6.70, ridge: 9.59, highArch: 8.33, setback: 9.44,
} as const;

// Keep the mapped 4.60 m path straight through the 4.70 m opening.
// The measured gate is registered to the path at the nearest point.
const dx = 8.93, dz = 17.89, len = Math.sqrt(dx * dx + dz * dz), nx = dx / len, nz = dz / len;
const t = (1.86 * dx + 10.29 * dz) / (len * len);
export const gateAt = (u: number, d: number): [number, number] =>
  [6.06 + dx * t - nz * u - nx * d, 101.63 + dz * t + nx * u - nz * d];

// Coordinates in metres along the frontage and out towards the avenue.
// Leaves stand folded in, even at night, so a route never changes under a vehicle.
type Part = { kind: 'pier' | 'leaf' | 'wing'; u: number; d: number; width: number; depth: number; high: number };
const gate: Part[] = [];
for (const side of [-1, 1]) {
  for (const spacing of [2.85, 5.1]) gate.push({ kind: 'pier', u: side * spacing, d: 0, width: 1, depth: 1, high: 2.75 });
  for (const [offset, depth] of [[2.42, 2.3], [4.53, 1.2]]) {
    gate.push({ kind: 'leaf', u: side * offset, d: -depth / 2 - .5, width: .1, depth, high: 2.05 });
  }
  // Meet the surveyed wall to the west at the tile edge (0,115.51).
  const width = side < 0 ? 4.8 : 6.06;
  gate.push({ kind: 'wing', u: side * (5.6 + width / 2), d: 0, width, depth: .42, high: 2.4 });
}
export function gateParts(x: number, z: number, tile: Tile) {
  if (gyoenTile(x, z, tile)) return gate;
}

export function gateCorners({ u, d, width, depth }: Part) {
  const a = u - width / 2, b = u + width / 2, c = d - depth / 2, e = d + depth / 2;
  return [gateAt(a, c), gateAt(b, c), gateAt(b, e), gateAt(a, e)];
}

// The clipped hedge folds back in front of the centre. Use a normal
// hedge run, so the bushes, collision posts and the walking worker agree.
const hedge: Run = {
  t: RUN.fence, p: 2, level: LEVEL.ground,
  pts: [1521, 10696, 1932, 10491, 2169, 10557, 2533, 10920],
};
export function gyoenRuns(x: number, z: number, tile: Tile) {
  return gyoenTile(x, z, tile) ? [...tile.runs, hedge] : tile.runs;
}

// The forecourt is paved from the avenue to the gate and across to the
// information centre. Let the existing park tools clip it to the lawns,
// split at the tile boundary, place trees around it and mark the raster.
// The small granite setts in the photographed floor table share a row
// with red brick on the plain floor. Use the plain grey slabs there.
const granite = { angle: Math.atan2(dx, dz), row: 7.5 / 8, plain: .5 / 8 };
const apron: Way[] = [
  { kind: KIND.tiled, wide: 1440, pts: [-25470, 123467, -25132, 124588, -24690, 125955], paving: { ...granite, lift: .86 } },
  { kind: KIND.tiled, wide: 1360, pts: [-25132, 124588, -22480, 126060], paving: { ...granite, lift: .93 } },
];
export function gyoenWays(sheet: Sheet, ways: Way[]) {
  const tile = sheet.tiles[6];
  return sheet.i === -1 && sheet.j === 2 && tile && gyoenTile(-256, 1152, tile) ? [...ways, ...apron] : ways;
}

// Procedural saplings can land well inside a large footprint: the
// distance to its nearest wall alone won't keep the ridge clear.
export function clearCentre(x: number, z: number) {
  // Also keep trees clear of the ironwork if the park paths are unavailable.
  const [gx, gz] = gateAt(0, 0);
  if (Math.abs((x - gx) * nz - (z - gz) * nx) < 11 && Math.abs((x - gx) * nx + (z - gz) * nz) < 3.3) return true;
  const dx = x - 32.44, dz = z - 120.9;
  const u = .8709 * dx + .4914 * dz, d = -.4914 * dx + .8709 * dz;
  return u >= -6.3 && u <= 34.5 && d >= -20.1 && d <= .2;
}
