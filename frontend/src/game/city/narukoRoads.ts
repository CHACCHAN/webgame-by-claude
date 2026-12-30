// 西新宿八丁目. The network simplifies the lanes to a few long segments.
// Follow the visible strip in decimetres without moving either junction.
import type { Roads, Tile } from './format';

export function fitNarukoRoads({ streets }: Roads) {
  const lane = streets[12336];
  if (lane?.a === 9301 && lane.b === 9042 && !lane.level && lane.l === 10 && lane.r === 15 &&
      lane.line.join() === '-15408,3871,-15221,3166,-15199,3089') {
    // Past the two poles, then across the pavement onto 税務署通り.
    lane.line = [
      -15408,3871, -15396,3812, -15369,3726, -15344,3639, -15325,3572, -15309,3525,
      -15292,3467, -15263,3361, -15253,3322, -15247,3293, -15245,3262, -15243,3232,
      -15242,3201, -15236,3172, -15229,3147, -15220,3124, -15210,3106, -15199,3089,
    ];
  }
  const hill = streets[12337];
  if (hill?.a === 9302 && hill.b === 9303 && !hill.level && hill.l === 29 && hill.r === 31 &&
      hill.line.join() === '-16416,4345,-16748,5108,-16831,5215,-16931,5455,-16962,5527') {
    // The shop-side kerb runs along a drop protected by a railing.
    hill.line = [
      -16416,4345, -16691,4978, -16718,5042, -16733,5080, -16740,5098, -16748,5118,
      -16771,5151, -16795,5183, -16814,5206, -16825,5220, -16834,5238, -16851,5274,
      -16872,5320, -16892,5365, -16917,5420, -16932,5457, -16962,5527,
    ];
  }
}

// -3_0/8. The pavement crosses the narrow lane between two kerbs, both
// unbroken in the survey. Match their surveyed ends, in cm from the tile.
export function narukoMouth({ borders }: Pick<Tile, 'borders'>) {
  const inner = borders[62]?.pts, outer = borders[42]?.pts;
  if (inner?.[0] !== 1339 || inner[1] !== 6342 || inner[2] !== 1083 || inner[3] !== 6375 ||
      outer?.[6] !== 7065 || outer[7] !== 4989 || outer[8] !== 0 || outer[9] !== 6005) return;
  // Centre of the 2.58 m opening to the gap between the tree and lamp.
  const d = Math.hypot(113, 541), cx = 113 / d, cz = -541 / d;
  return { x: 1264, z: 6086, cx, cz, ax: -cz, az: cx, half: 149, far: 365 };
}
