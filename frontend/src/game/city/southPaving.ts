// 甲州街道 in front of the gates. The two sides of the bridge are on
// one floor. Apply these details only on the measured span, never at
// street level, on the tracks underneath, or on the approach ramps.
import { FLOOR, KIND, LEVEL, type Line } from './format';
import { LANE_RED, MARK, type Layer } from './paving';

export const southDeck = (corner: readonly [number, number] | undefined, floor: number, id: number) =>
  floor === FLOOR.street && id === 38 && corner?.[0] === -896 && corner[1] === 1152;

// Each packed solid white edge line is ordered with the traffic. The
// kerb lane runs to its right. The dashed line is 3.20–3.54 m away.
// Leave both lines visible, including at the bends. The colour does
// not imply a restriction, stop line or crossing in the traffic graph.
export function busLanes(layer: Layer, lines: readonly Line[]) {
  for (const { level, pts, colour, width, on } of lines) {
    if (level !== LEVEL.deck || colour || width !== 15 || on || pts.length < 4) continue;
    const x = pts[0], z = pts[1], end = pts[pts.length - 2];
    const east = x === 0 && Math.abs(z - 5534) < 20 && end === 12800;
    const west = x === 12800 && Math.abs(z - 4788) < 20 && end < 100;
    if (east || west) layer.strip(pts, false, -303, -16, 1 << KIND.road, MARK.colour, LANE_RED, 0.295);
  }
}
