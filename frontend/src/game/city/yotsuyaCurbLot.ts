// The triangular pavement east of the civic centre, the short
// channel across its tip and the refuge under the station sign.
// Tokyo ward cloud 09LD1753. Tile coordinates in centimetres.
// Keep the render and walking workers on the same surveyed kerb.
import { KIND, LEVEL, PROP, RUN, TREE, type Tile } from './format';

// From the south kerb around to the north. Keep the two end points
// of the old paving at the garage and the lamps in the survey.
export const curb = [
  7498, 10971, 7986, 10949, 8560, 10860, 9222, 10741, 9672, 10651,
  9824, 10607, 9891, 10576, 9942, 10537, 9970, 10487, 9986, 10391,
  9982, 10345, 9963, 10303, 9930, 10266, 9879, 10230,
  9789, 10198, 9170, 10026, 8395, 9815, 7515, 9604,
];

// The mast seen in the photograph stands in the path of a bus in
// the game. Keep the route, shift the mast and extend the arm.
export const refuge = {
  left: KIND.road, right: KIND.pavement, closed: true,
  pts: [
    10857, 10456, 10885, 10445, 10938, 10448, 11108, 10483,
    11455, 10563, 11686, 10625, 11720, 10642, 11733, 10665,
    11721, 10687, 11689, 10708, 11431, 10776, 11278, 10802,
    11074, 10792, 10873, 10760, 10847, 10746, 10834, 10719,
    10835, 10666, 10847, 10558,
  ],
};
export const guide = [7478, 9749, 7670, 9861, 8388, 10050, 9131, 10247, 9825, 10431, 9922, 10452];
export const stationPost = [11042, 10537];
// Fit the centres of the nine stripes to the 0.9 m return period.
export const crossing = { x: 10390, z: 10504, w: 768, l: 270, a: 122, zebra: true, level: LEVEL.ground };
// North street trees, backed by a continuous green wall on the slope
// beside the tunnel. Heights are measured relative to the new paving.
export const crowns = [
  { x: 8016, z: 9788, species: TREE.plane, h: 7.05, spread: 1.84 },
  { x: 8612, z: 9944, species: TREE.plane, h: 6.91, spread: 1.77 },
  { x: 9250, z: 10121, species: TREE.plane, h: 6.65, spread: 1.87 },
  { x: 7870, z: 10211, species: TREE.evergreen, h: 4.43, spread: 1.1 },
  { x: 8050, z: 10324, species: TREE.evergreen, h: 5.1, spread: 1.23 },
  { x: 8225, z: 10438, species: TREE.evergreen, h: 5.87, spread: 1.38 },
  { x: 8445, z: 10440, species: TREE.evergreen, h: 6.41, spread: 1.44 },
  { x: 8631, z: 10478, species: TREE.evergreen, h: 5.71, spread: 1.32 },
  { x: 8886, z: 10476, species: TREE.evergreen, h: 4.61, spread: 1.12 },
];
export const wall = [7702, 10851, 7973, 10826, 8547, 10739, 9201, 10620, 9430, 10576];
export const planting = [
  { t: RUN.hedge, p: 8, level: LEVEL.ground, pts: [7904, 9756, 8401, 9884, 9183, 10096, 9516, 10185] },
  { t: RUN.hedge, p: 10, level: LEVEL.ground, pts: [7874, 10242, 8458, 10416, 9079, 10485, 9584, 10533] },
  { t: RUN.guard, p: 1, level: LEVEL.ground, pts: [7747, 10919, 7968, 10907, 8552, 10815, 9216, 10696, 9560, 10627] },
  { t: RUN.guard, p: 0, level: LEVEL.ground, pts: [11114, 10540, 11607, 10643] },
  { t: RUN.guard, p: 0, level: LEVEL.ground, pts: [11114, 10743, 11607, 10685] },
];
export const signposts = [[...stationPost, .145], [9770, 10280, .11]];

const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => b[i] === v);
export function yotsuyaCurb(t: Tile, x: number, z: number): Tile {
  if (x !== 384 || z !== 1280) return t;
  const inside = t.borders[49], north = t.borders[51], south = t.borders[52];
  if (inside?.left !== KIND.road || inside.right !== KIND.tiled ||
    !same(inside.pts, [7749, 9980, 7807, 10029, 8200, 10132, 8163, 10235, 8009, 10275, 7924, 10276,
      7807, 10325, 7596, 10360, 7435, 10426, 7420, 10559, 7429, 10634]) ||
    north?.left !== KIND.pavement || north.right !== KIND.road ||
    !same(north.pts.slice(0, 10), [7749, 9980, 7739, 9885, 7680, 9749, 7609, 9665, 7515, 9604]) ||
    south?.left !== KIND.road || south.right !== KIND.pavement ||
    !same(south.pts.slice(0, 10), [7429, 10634, 7528, 10753, 7568, 10849, 7565, 10908, 7498, 10971]) ||
    [inside, north, south].some((b) => b.closed || b.y)) return t;
  const lane = t.lines[4], edge = t.lines[13], rim = t.lines[14], tail = t.lines[15];
  if ([lane, edge, rim, tail].some((l) => l?.level !== LEVEL.ground || l.width !== 15 || l.on || l.colour) ||
    !same(lane.pts.slice(6), [9334, 11326, 9624, 11253, 9815, 11194, 10002, 11119, 10094, 11074, 10273, 10967,
      10448, 10841, 10868, 10503, 10951, 10444, 11037, 10391, 11126, 10345, 11219, 10307, 11316, 10276, 11526, 10231]) ||
    !same(edge.pts.slice(0, 2), [7656, 9594]) || !same(rim.pts, [11550, 10589, 10806, 10436]) ||
    !same(tail.pts, [10516, 10371, 10275, 10307, 10081, 10249]) ||
    t.bars.some((b) => b.zebra && Math.abs(b.x - crossing.x) < 500 && Math.abs(b.z - crossing.z) < 300) ||
    t.props.some((p) => p.t !== PROP.tree && Math.abs(p.x - stationPost[0]) < 275 && Math.abs(p.z - stationPost[1]) < 215)) return t;

  const borders = t.borders.slice(), lines = t.lines.slice();
  borders[49] = { ...inside, left: KIND.pavement };
  borders[51] = { ...north, pts: [...curb, ...north.pts.slice(10)] };
  borders[52] = { ...south, pts: south.pts.slice(8) };
  borders.push(refuge);
  // Stop the ramp stripe before the zebra. Previously it continued
  // into and past both outside lines of the westbound carriageway.
  lines[4] = { ...lane, pts: [...lane.pts.slice(0, 8), 9624, 11253, 9815, 11194, 10002, 11119, 10094, 11074,
    10273, 10967, 10448, 10841, 10554, 10739, 10594, 10699] };
  lines[13] = { ...edge, pts: [9912, 10189, 9796, 10152, 9182, 9981, 8406, 9770, ...edge.pts] };
  lines[14] = { ...rim, pts: [11550, 10538, 11120, 10438, 10943, 10402, 10865, 10400] };
  lines[15] = { ...tail, pts: [10615, 10327, 10281, 10258, 10088, 10213] };
  return { ...t, borders, lines, bars: [...t.bars, crossing], runs: [...t.runs, ...planting] };
}
