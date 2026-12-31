// bun tools/city/yotsuya-fit.ts [capture.log ...]
// Readings and their limits in docs/realism/yotsuya.
import { ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeSheet } from '../../src/game/city/format';
import { Plane } from '../../src/game/city/shops';
import { photoPose } from './landmark-camera';

const sh = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/0_2.bin')));
const views = JSON.parse(readFileSync('../docs/realism/views/yotsuya.json', 'utf8'));
const building = sh.tiles[11]!.buildings[16];
ok(building.base === 327 && building.height === 594 && building.storeys === 13);

// Vertex, metres above the surveyed base, column, row. Two points
// at the right edge of the eastern view belong to building 11.
function fit(label: string, w: number, h: number, marks: number[][], seed: number[]) {
  const controls = marks.map(([i, height, u, v, n = 16]) => {
    const b = sh.tiles[11]!.buildings[n];
    return { X: 384 + b.ring[2 * i] / 100, Z: 1280 + b.ring[2 * i + 1] / 100,
      Y: b.base / 10 + height, u, v };
  });
  const eye = label === 'fork' ? 34.61 : label === 'north' ? 34.47 : 36.52;
  // The northwest photo includes the wall of the building across the
  // street. Keep the camera on the pavement in front of that wall.
  const westWall = sh.tiles[10]!.buildings[24].ring;
  const ox = 256 + westWall[4] / 100, oz = 1280 + westWall[5] / 100;
  const dx = (westWall[6] - westWall[4]) / 100, dz = (westWall[7] - westWall[5]) / 100;
  const clear = (x: number, z: number) => (x - ox) * dz - (z - oz) * dx >= 1.2 * Math.hypot(dx, dz);
  return photoPose(label, w, h, controls, seed, eye, views, label === 'west' ? 5.2 : 3.2, label === 'west' ? clear : undefined);
}

const fork = fit('fork', 1200, 900, [
  [11, 59.4, 622, 61], [10, 59.4, 674, 56], [11, 2.9, 618, 697], [10, 2.9, 690, 705],
  [8, 59.4, 734, 92], [8, .43, 759, 754], [0, 59.4, 526, 351], [0, 9, 524, 642],
  [19, 40.8, 1095, 125, 11], [22, 40.8, 1014, 288, 11],
], [550, 1394, -96, 13, 1250]);
const west = fit('west', 960, 1280, [
  [3, 59.4, 466, 295], [3, 1.89, 459, 928], [4, 59.4, 419, 354], [7, 59.4, 367, 425],
  [7, 1.47, 315, 917], [8, 59.4, 272, 545], [8, .43, 219, 911], [0, 59.4, 691, 458], [0, 2.13, 776, 909],
], [355, 1332, 48, 21, 570]);
const north = fit('north', 960, 1280, [
  [10, 59.4, 327, 218], [10, 6.6, 70, 821], [8, 59.4, 462, 273], [9, 59.4, 435, 310],
  [8, .43, 422, 987], [9, .58, 352, 989], [4, 59.4, 718, 541], [3, 59.4, 744, 565], [3, 1.89, 851, 954],
], [468, 1356, -49, 25, 530]);

function wall(a: number, b = (a + 1) % 12) {
  const q = building.ring;
  const x = 384 + q[2 * a] / 100, z = 1280 + q[2 * a + 1] / 100;
  const X = 384 + q[2 * b] / 100, Z = 1280 + q[2 * b + 1] / 100;
  return new Plane(x, z, X, Z, building.base / 10, Math.hypot(x - X, z - Z));
}

// These pixels are separate from the camera controls. Perspective
// compression makes a metre on the far side of the fork only a few
// pixels wide, so round to sensible precision in the design notes.
const south = wall(11), facade = wall(7), stairs = wall(9), front = wall(0, 3);
const window = [[565, 331], [583, 288], [565, 463], [583, 413]].map(([x, y]) => fork(south, x, y));
const slot = [[566, 558], [553, 439], [619, 515], [627, 587]].map(([x, y]) => north(facade, x, y));
const bridge = [[517, 450], [512, 502], [656, 581]].map(([x, y]) => west(front, x, y));
const bottom = north(stairs, 178, 827);
const lobby = [west(front, 547, 915), west(front, 634, 918)];
console.log({ window, slot, bridge, lobby, bottom });
ok(window[0][0] > 46 && window[1][0] < 63 && Math.abs(window[1][1] - window[0][1]) < .2);
ok(window[2][1] > 30 && window[3][1] < 34 && window[0][1] > 47);
ok(slot[0][0] > 14 && slot[3][0] < 26 && slot[0][1] > 31 && slot[1][1] < 49);
ok(bridge[0][1] > 42 && bridge[1][1] < 36 && bridge[2][0] > 23.8);
ok(Math.abs(bottom[1] - 6.25) < .2 && Math.abs(lobby[1][0] - lobby[0][0] - 8.3) < .1);
