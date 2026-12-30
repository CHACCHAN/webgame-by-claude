// The road on the left of the top fork reaches the Central Circular
// Route across two tile sides. The old edge of the upper deck followed
// the lower one for part of that run. Tokyo 2024 ward survey, measured
// in nishi-fork-fit.py. Tile-local centimetres, from the north to the fork.
import { FLOOR, KIND, type Floor, type Sheet } from './format';

const north = [
  7996,0, 8540,693, 8612,698, 8647,684, 8932,463, 8990,486, 11256,3370, 12800,5248,
];
const bend = [
  0,5248, 1756,7469, 2659,8517, 3390,9335, 4115,10212, 4170,10261, 4241,10283, 4594,10732,
  5040,11386, 5436,12091, 5636,12546, 5707,12800,
];
const fork = [
  5707,0, 5839,490, 5886,741, 5934,1175, 5891,1665, 5742,2462, 5591,2913, 5507,3090,
  5500,3167, 5585,3250, 6176,3244, 6666,3306, 7110,3414, 7453,3518, 7919,3703, 8308,3916,
  8723,4202, 9052,4473, 9683,5092, 9945,5379, 10142,5634, 10636,6341, 11139,7136, 11337,7494,
  11745,8289, 11762,8409, 12041,8987, 12187,9338, 12490,10136, 12741,10886, 12800,11119,
];

// Two butt joints at (128,60.62) and (54.62,128), on the same height
// grids as before. Leave the last stretch of the southern wall alone.
const descent = [
  7996,0, 8577,758, 9179,1558, 9789,2352, 10404,3142, 11027,3927, 11659,4706, 12299,5479,
  12800,6062,
];
const curve = [
  0,6062, 810,7004, 1473,7761, 2155,8505, 2841,9247, 3341,9751, 3772,10183, 4126,10546,
  4515,11006, 4817,11405, 5078,11833, 5255,12197, 5402,12582, 5462,12800,
];
const rear = [
  5462,0, 5515,190, 5593,622, 5625,1087, 5617,1336, 5597,1593, 5550,1869, 5493,2152,
  5421,2433, 5990,3225, 6084,3263, 6323,3279, 6655,3293, 6949,3333, 7202,3401, 7452,3471,
  7672,3562, 7890,3654, 8128,3769,
  ...fork.slice(30),
];

// Right parapet of the same deck. The last two points before the
// widened shoulder, and the arc towards the south, stay in place.
// The new joint on x = -2048 is at z = 1920 + 75.95 on both tiles.
const approach = [
  12800,8055, 11217,9293, 9448,10634, 9367,10649, 8933,10601, 8853,10617, 6028,12800,
];
const outer = [
  0,8055, 1335,7010, 1534,6858, 1572,6850, 1928,6553, 2587,6062, 3534,5458, 4546,4916,
  4898,4768, 5197,4667, 5432,4605, 5825,4547, 6615,4563, 7161,4662, 7455,4765, 7718,4904,
  8000,5125, 8541,5684, 8990,6185, 9390,6735, 10533,8493, 10663,8762, 10743,8884, 10885,9194,
  11237,10089, 11537,10939, 11739,11589, 11843,11988, 12010,12800,
];
const climb = [
  12800,7595, 11263,8784, 9270,10297,
  ...approach.slice(-4),
];
const turn = [
  0,7595, 444,7253, 1312,6574, 1790,6211, 2278,5861, 2692,5581, 3253,5233, 3429,5135,
  3512,5113, 3716,4988, 3793,4922, 4081,4777, 4371,4669, 4669,4572, 4982,4497, 5270,4439,
  5523,4400, 5753,4381, 5992,4374, 6236,4375, 6503,4409, 6776,4452, 6933,4504, 7100,4572,
  ...outer.slice(28),
];

function matches(f: Floor, i: number, points: number[], right = false) {
  const b = f.borders[i];
  return f.id === 8 && f.t === FLOOR.viaduct && b?.left === (right ? KIND.road : KIND.air) &&
    b.right === (right ? KIND.air : KIND.road) &&
    !b.closed && !b.y && b.pts.length === points.length && points.every((v,j) => b.pts[j] === v);
}

export function hasNishiFork(corner: readonly [number, number] | undefined, f: Floor) {
  return corner?.[0] === -2048 && corner[1] === 1920 && matches(f,0,rear);
}

export function fitNishiFork(s: Sheet) {
  if (s.j !== 3) return;
  if (s.i === -5) {
    const a = s.tiles[11]?.floors.find(f => matches(f,1,north));
    const d = s.tiles[15]?.floors.find(f => matches(f,1,approach));
    if (!a || !d) return;
    a.borders[1].pts = descent.slice();
    d.borders[1].pts = climb.slice();
  }
  if (s.i === -4) {
    const b = s.tiles[8]?.floors.find(f => matches(f,0,bend));
    const c = s.tiles[12]?.floors.find(f => matches(f,0,fork));
    if (!b || !c || !matches(c,2,outer,true)) return;
    b.borders[0].pts = curve.slice();
    c.borders[0].pts = rear.slice();
    c.borders[2].pts = turn.slice();
  }
}
