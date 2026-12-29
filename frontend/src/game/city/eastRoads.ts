// A few junctions where the network took a generalised survey line too
// literally. Use the same decimetre coordinates in the map, the traffic and
// pedestrian workers, and the driving tools. Do not renumber nodes or turns.
import type { Roads, Street } from './format';

function matches(s: Street | undefined, a: number, b: number, l: number, r: number, line: number[]): s is Street {
  return !!s && s.a === a && s.b === b && s.l === l && s.r === r && s.level === 0 &&
    s.fwd === 1 && !s.y.length && !s.holds.length && !s.turn.length &&
    s.line.length === line.length && line.every((v, i) => v === s.line[i]);
}

export function fitEastRoads(roads: Roads) {
  // North of Koshu-kaido. The old line ran up the pavement on the
  // retaining wall. Follow the middle of the 3.8 m clear strip across
  // tiles 2/3. Retain the survey width used to admit through traffic.
  const side = roads.streets[14608];
  if (matches(side, 10962, 10965, 23, 23, [-6688, 11410, -6230, 11314, -6143, 11296]) &&
      side.oneway && !side.back && !side.ma && !side.mb) {
    side.line = [-6688, 11410, -6664, 11389, -6636, 11367, -6610, 11352, -6590, 11344,
      -6500, 11325, -6400, 11304, -6320, 11287, -6265, 11276, -6242, 11272, -6220, 11272,
      -6198, 11275, -6175, 11283, -6143, 11296];
    // The open lane begins at the end of the curved kerb, 10 m from
    // node 10962. With no setback the left turn pivoted at the wall.
    side.ma = 100;
  }
  // The bulb-out at the east exit of the station takes 1.4 m from the
  // left of the approach. Ease the lanes half that far to the right.
  const bend = roads.streets[14157];
  if (matches(bend, 10337, 10639, 49, 36,
    [-7655, 9042, -7661, 9066, -7665, 9097, -7666, 9121, -7665, 9141, -7634, 9444, -7623, 9549]) &&
      !bend.oneway && bend.back === 1 && bend.ma === 50 && bend.mb === 40) {
    bend.line = [-7655, 9042, -7666, 9066, -7672, 9097, -7673, 9121, -7671, 9141, -7665, 9172,
      -7659, 9200, -7634, 9444, -7623, 9549];
  }
}
