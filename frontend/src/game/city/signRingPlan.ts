// 新宿警察署裏, where both 北通り and 東通り bend. Move the four junction
// lamps onto the circle and hang the vehicle signals from it. The people's
// signals still have their own posts. Identical centimetres in all three
// workers, including the two that do not see the mesh.
import { LEVEL, PROP, signalP, type Prop, type Sheet } from './format';

export const RING = {
  x: -1409.85, z: 820.7, radius: 27, width: 0.62, bottom: 43.72, top: 44.5,
  mastTop: 51.91, foot: 0.47, controller: 528,
} as const;

const east = signalP(RING.controller, 1, 4), south = signalP(RING.controller, 0, 5);
// (surveyed x, z, bearing, p) of the poles on either side of the tile
// edge. At a junction lamp the last two numbers are its new foot.
// The new centres are 14 cm outboard of the middle of the box girder.
type Tie = [number, number, number, number] | [number, number, number, number, number, number];
const ties: [number, Tie[]][] = [
  [8, [
    [11637, 7913, 7, south], [11884, 2895, 7, south],
    [10767, 6399, 50, east], [10349, 4140, 200, east],
    [11425, 3524, 24, 4, 10284, 3880], [11364, 6865, 104, 4, 10296, 6680],
  ]],
  [9, [
    [2116, 6857, 50, east], [2637, 5128, 200, east],
    [1383, 3606, 223, 4, 2504, 4903], [1183, 7661, 149, 4, 1307, 7537],
  ]],
];

export function fitSignRing(s: Sheet) {
  if (s.i !== -3 || s.j !== 1) return;
  // Accept the two halves together. A change of pack, even on the
  // opposite kerb, should restore the ordinary junction throughout.
  const moves = new Map<Prop, Tie>();
  for (const [k, row] of ties) {
    const tile = s.tiles[k];
    if (!tile) return;
    for (const tie of row) {
      const [x, z, a, p] = tie, t = tie.length === 4 ? PROP.signal : PROP.lamp;
      const old = tile.props.find((q) => q.t === t && q.level === LEVEL.ground && q.x === x && q.z === z && q.a === a && q.p === p);
      if (!old) return;
      moves.set(old, tie);
    }
    if (tile.props.some((q) => q.t === PROP.signal && q.p >> 4 === RING.controller && !moves.has(q))) return;
  }
  for (const [k] of ties) {
    const tile = s.tiles[k]!, kept: Prop[] = [];
    for (const [slot, q] of tile.props.entries()) {
      const tie = moves.get(q);
      if (!tie) kept.push({ ...q, slot });
      else if (tie.length === 6) kept.push({ ...q, slot, x: tie[4], z: tie[5], ring: true });
    }
    tile.props = kept;
  }
}
