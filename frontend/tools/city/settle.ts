// The heights the network carries along bridges, viaducts, cuts and tunnels (`Street.y`: whoever is put back on the road
// with R, and the gates of a sprint, stand on them) begin as the street's own, from the survey. The floor it lies on is
// laid out from all the streets on it (`floors.ts`): where two come together at heights of their own it lies between
// them, up to 40 cm from either. When both are there (`pack.ts`), the network takes the floor's word: what the wheels
// find there, but not the top of an island the line runs over.
import { TILE, type Street } from '../../src/game/city/format';
import { floorAt, type FloorCells, type FloorRelief } from '../../src/game/city/floors';
import { AREA } from './area';

/** m: a floor further from the street's own height is not the one it lies on */
const NEAR = 0.6;
/** m: so much over its floor's heights stands a kerb */
const KERB = [0.05, 0.3];

/** a floor of a tile: its heights, and where it is */
export interface Lying {
  h: Pick<FloorRelief, 'at'>;
  cells: FloorCells;
}

/** The height (cm) at a place of a tile (m from its corner) of the floor nearest to `y` (cm) there; `y` itself where none is near. */
export function onFloor(floors: Lying[], x: number, z: number, y: number): number {
  let best = y, near = NEAR;
  for (const { h, cells } of floors) {
    const now = floorAt(cells, x, z);
    if (now === null) continue;
    const road = h.at(x * 100, z * 100) / 100, at = now - road > KERB[0] && now - road < KERB[1] ? road : now;
    if (Math.abs(at - y / 100) < near) (near = Math.abs(at - y / 100)), (best = Math.round(at * 100));
  }
  return best;
}

/** A street's heights (cm, evenly along its line) as the floors under it have them; `at` gives the floors of a tile. */
export function settle({ line, y }: Pick<Street, 'line' | 'y'>, at: (i: number, j: number) => Lying[]): number[] {
  if (y.length < 2) return y;
  const run = [0];
  for (let i = 2; i < line.length; i += 2) run.push(run[run.length - 1] + Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]) / 10);
  const all = run[run.length - 1];
  let q = 0;
  return y.map((h, k) => {
    const s = (all * k) / (y.length - 1);
    while (q < run.length - 2 && run[q + 1] < s) q++;
    const f = run[q + 1] > run[q] ? Math.min(1, (s - run[q]) / (run[q + 1] - run[q])) : 0, x = (line[2 * q] + (line[2 * q + 2] - line[2 * q]) * f) / 10 - AREA.x0, z = (line[2 * q + 1] + (line[2 * q + 3] - line[2 * q + 1]) * f) / 10 - AREA.z0, i = Math.floor(x / TILE), j = Math.floor(z / TILE);
    return onFloor(at(i, j), x - i * TILE, z - j * TILE, h);
  });
}
