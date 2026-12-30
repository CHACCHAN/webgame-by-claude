// Five original stroke drawings of the public name 消防博物館.
// Coordinates on a 100-unit square, positive down. No crest or logo.
import { stationLetter } from './eastStation';
import { paint, STUFF, type Solids } from './mesh';
import type { Plane } from './shops';

const words = [
  [[9, 10, 24, 22], [6, 37, 21, 49], [9, 90, 25, 64],
    [34, 12, 46, 25], [62, 6, 62, 34], [88, 10, 77, 25],
    [38, 92, 38, 35, 86, 35, 86, 90, 73, 90], [38, 53, 86, 53], [38, 71, 86, 71]],
  [[9, 93, 9, 10, 34, 10, 23, 37, 32, 51, 33, 64, 27, 70, 19, 70],
    [58, 6, 67, 18], [40, 26, 94, 26], [57, 28, 54, 58, 47, 77, 33, 93],
    [56, 47, 86, 47, 82, 86, 77, 91, 64, 91]],
  [[6, 40, 31, 40], [18, 6, 18, 93], [34, 17, 94, 17], [80, 5, 87, 10, 5],
    [39, 59, 39, 29, 88, 29, 88, 58], [39, 42, 88, 42, 5], [39, 55, 88, 55, 5],
    [63, 5, 63, 59], [33, 68, 95, 68], [45, 76, 54, 86], [78, 60, 78, 92, 65, 92]],
  [[12, 15, 9, 34, 5, 44], [11, 30, 40, 30], [26, 6, 26, 93], [5, 66, 40, 53],
    [57, 6, 50, 25, 40, 40], [51, 24, 93, 24, 90, 67, 85, 88, 79, 92, 67, 92],
    [64, 26, 56, 48, 42, 66], [79, 26, 73, 50, 62, 72, 43, 90]],
  [[5, 27, 23, 6, 40, 22], [24, 22, 24, 32], [12, 90, 12, 33, 36, 33, 36, 60, 12, 60],
    [12, 46, 36, 46, 5], [7, 92, 33, 81], [29, 72, 41, 89],
    [66, 6, 70, 15], [47, 30, 47, 18, 93, 18, 93, 30],
    [54, 93, 54, 34, 84, 34, 84, 52, 54, 52], [54, 66, 89, 66, 89, 93], [54, 88, 89, 88]],
];

const pale = paint('#ece7d8', STUFF.paint), dark = paint('#282421', STUFF.metal);
const edge = paint('#726653', STUFF.metal), plaque = paint('#a4a093', STUFF.stone);

export function museumName(s: Solids, f: Plane, vertical: boolean) {
  const scale = vertical ? .00283 : .00478;
  if (vertical) f.box(s, .125, .595, 1.29, 3.62, .058, .089, plaque);
  else {
    f.box(s, 26.95, 32, 5.51, 6.36, .015, .118, dark);
    for (const u of [28.213, 29.475, 30.737]) f.box(s, u - .012, u + .012, 5.51, 6.36, .118, .133, edge);
  }
  words.forEach((letter, i) => {
    const x = vertical ? .36 : 29.475 + (i - 2) * .678, h = vertical ? 3.284 - .412 * i : 5.956;
    stationLetter(letter, 6.68, (u, v, rear) => f.p(x + (u - 50) * scale, h + (50 - v) * scale,
      vertical ? (rear ? .087 : .115) : (rear ? .116 : .17)), s, s, vertical ? dark : pale, edge);
  });
}
