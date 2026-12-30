// Route 4 outbound, west of the ramps. The old shoulders and centre
// stripes run through the middle of the two new lanes. Keep the paint
// on the deck, separate from the survey used to drive the cars.
import { KIND, LEVEL, type Line } from './format';
import { MARK, paintRoad, type Layer } from './paving';

// [width cm, dash dm, phase dm, points in cm from (-2176,2048)].
// One set for both tiles so dashes and mitres run through the seam.
// Fitted to the wall returns, the guide marks at the two ends, and the
// four paths on #17205, with their final 17.2 m taper into #17190.
const west: [number, number, number, number[]][] = [
  // Outer edges. Leave room for both lanes until the scheduled merge.
  [20, 0, 0, [
    9863,0, 7401,1897, 6203,2813, 4587,3997, 3453,4820, 1919,5934, 472,7004, -246,7535, -623,7821,
    -925,8059, -1251,8303, -1694,8605, -2235,8916, -2756,9217, -3864,9895, -4968,10581, -6220,11475,
    -6785,11887, -7512,12425, -8026,12800,
  ]],
  [20, 0, 0, [
    7447,50, 7002,398, 5986,1209, 5364,1692, 4256,2538, 3384,3208, 2514,3881, 1488,4685, 209,5652,
    -669,6314, -1152,6696, -1474,6995, -1831,7388, -2214,7792, -2874,8296, -3859,8980, -4846,9669,
    -5758,10295, -6746,11032, -7179,11370, -7899,11903, -9129,12800,
  ]],
  // 6 m on, 9 m off. Last marks before the taper. Neither line continues through the receiving lane.
  [15, 60, 32, [
    9336,0, 7030,1745, 6071,2470, 4377,3712, 3086,4658, 1715,5662, 675,6440, -443,7280, -754,7527,
  ]],
  [15, 60, 122, [
    7648,305, 6809,966, 5558,1952, 4055,3107, 2944,3959, 1916,4761, 1278,5244, 316,5965, -807,6809,
    -1129,7065,
  ]],
  // The two inner shoulders as the decks come level.
  [20, 0, 0, [
    8804,0, 7160,1258, 5963,2159, 4990,2858, 4257,3382, 3774,3738,
  ]],
  [20, 0, 0, [
    7849,561, 7084,1159, 5910,2089, 4963,2822, 4249,3371, 3774,3738,
  ]],
  // One broad broken line between ramp and main traffic.
  [45, 30, 0, [
    3774,3738, 2896,4399, 1616,5362, 336,6322, -465,6922, -1020,7364, -1396,7704, -1917,8155, -2475,8545,
    -3483,9197, -4406,9796,
  ]],
  // Back to a regular dash. Reach phase 70 dm at the tile to the south.
  [15, 60, 6, [
    -4406,9796, -5245,10340, -6393,11160, -6982,11629, -7705,12164, -8577,12800,
  ]],
];

export function westbound(layer: Layer, x: number) {
  const shift = (-2176 - x) * 100;
  const lines: Line[] = west.map(([width, on, phase, pts]) => ({
    colour: 0, width, on, off: on === 60 ? 90 : on, phase, level: LEVEL.deck,
    pts: shift ? pts.map((v, i) => i % 2 ? v : v + shift) : pts,
  }));
  paintRoad(layer, { lines, bars: [], glyphs: [] }, LEVEL.deck);
  if (shift) return;

  // Diagonal bars on the narrow island where Route 4 reaches the
  // same deck. Stop before the inner shoulders have met.
  for (const bar of [
    [7545,938,7554,817], [7306,1120,7316,1003], [7068,1302,7077,1191],
    [6828,1483,6837,1382], [6588,1663,6596,1573], [6349,1843,6356,1762],
    [6110,2023,6117,1952], [5870,2202,5876,2141], [5627,2375,5632,2331],
    [5384,2550,5388,2519],
  ]) layer.strip(bar, false, -17, 17, 1 << KIND.road, MARK.white, .3, .38, 0, false);
}

// Earlier, at the meeting of the two bends on -4_3/12. Local metres
// from the end of the painted V towards the blunt nose of the wall.
export function atNose(s: number, d = 0) {
  return [51.66 + .771815 * s + .635847 * d, 61.27 - .635847 * s + .771815 * d];
}

export function rampHatches(layer: Layer) {
  // The bright returns across the two arms meet every two metres
  // between 4 and 12 m back from the point. End inside both outlines.
  for (const [s, centre, reach] of [[4.15,.11,.12], [6.15,.08,.38], [8.15,.06,.68], [10.15,.04,1.05], [12.15,0,1.45]]) {
    const at = (d: number) => atNose(s - .9 * Math.abs(d), d + centre).map(x => x * 100);
    layer.strip([...at(-reach), ...at(0), ...at(reach)], false, -20, 20, 1 << KIND.road, MARK.white, .36, .38, 0, false);
  }
}
