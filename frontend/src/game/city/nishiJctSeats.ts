// The existing noise walls follow the original survey in Part.pts. The
// concrete below follows the mesh instead, including the revised grades.
// Seat the panels and posts inside it without moving their caps or glass.
import { PART, type Tile } from './format';

type Seat = [part: number, lapDm: number, survey: string];
const seats: Record<'west' | 'east' | 'bend', Seat[]> = {
  west: [
    [43, 3, '0,7629,5670,1980,6105,5669,4867,3943,5659,6351,2774,5658,6474,2699,5659,6633,2557,5660,7967,1543,5667,9948,0,5688'],
    [44, 1, '2520,1645,5748,1780,2206,5733,1231,2656,5724,827,3003,5718,0,3759,5709'],
  ],
  east: [
    [32, 3, '11442,0,5755,10380,805,5702,9666,1392,5664,9375,1600,5650,9303,1679,5645,9137,1810,5636'],
    [33, 2, '9137,1810,5636,7579,3053,5555,5780,4556,5476,3031,6956,5378'],
    [34, 1, '0,12247,5242,2220,10445,5306,3828,9053,5360,6240,7014,5443,7635,5909,5487,9285,4660,5530,10033,4155,5546,10385,3962,5552,10994,3666,5562,11738,3361,5573,12441,3165,5582,12800,3092,5586'],
  ],
  bend: [
    [34, 2, '141,0,5954,1577,2526,5861'],
    [35, 5, '887,1341,5846,698,1006,5842,509,671,5783'],
    [36, 1, '0,1500,5780,756,2882,5785,1511,4264,5782,2303,5623,5771,3094,6982,5751,4071,8802,5717,4507,9517,5702,5307,10767,5674,6652,12800,5622'],
  ],
};

export function seatNishiScreens(tile: Tile, site: keyof typeof seats) {
  for (const [index, dm, survey] of seats[site]) {
    const panel = tile.parts[index];
    if (panel?.t !== PART.screen || panel.p[0] !== 30 || panel.p[1] !== Number(site !== 'west') ||
        panel.pts.join() !== survey) continue;
    panel.p[0] += dm;
    for (let k = 2; k < panel.pts.length; k += 3) panel.pts[k] -= 10 * dm;
  }
}
