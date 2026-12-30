// Hand-drawn route and regulatory plates at the Yotsuya split.
// Strokes and fills share the existing street mesh and material.
import { destination, latin, roadPanel } from './gyoenDisplayGlyphs';
import type { DisplayLot } from './gyoenDisplayLot';
import { paint, STUFF, type Paint, type Solids } from './mesh';
import { bar, disc } from './shapes';
import type { StreetOut } from './street';

const blue = paint('#145088', STUFF.paint), white = paint('#f5f4e8', STUFF.paint);
const red = paint('#bd2421', STUFF.paint), ink = paint('#262834', STUFF.paint);
const zinc = paint('#9f9d98', STUFF.galv), iron = paint('#483e38', STUFF.worn);
const back = paint('#8d6e54', STUFF.worn);
type Board = ReturnType<typeof roadPanel>;

const strokes: Record<string, number[][]> = {
  日: [[20, 93, 20, 10, 80, 10, 80, 93], [20, 47, 80, 47], [20, 86, 80, 86]],
  本: [[6, 27, 94, 27], [50, 4, 50, 95], [48, 27, 29, 56, 4, 76], [52, 27, 70, 55, 96, 76], [26, 72, 74, 72]],
  橋: [[4, 27, 28, 27], [17, 5, 17, 95], [16, 27, 3, 64], [17, 36, 29, 53],
    [85, 6, 37, 11], [31, 21, 95, 21], [62, 9, 53, 22, 31, 37], [73, 21, 96, 36],
    [47, 33, 78, 33, 78, 48, 47, 48, 47, 33, 6], [34, 95, 34, 58, 91, 58, 91, 93, 82, 93],
    [49, 68, 76, 68, 76, 83, 49, 83, 49, 68, 6]],
  半: [[50, 4, 50, 96], [14, 11, 29, 31], [85, 10, 70, 31], [12, 40, 88, 40], [5, 64, 95, 64]],
  蔵: [[5, 14, 95, 14], [31, 4, 31, 24], [68, 4, 68, 24], [94, 36, 18, 36, 17, 76, 7, 94],
    [62, 25, 68, 63, 79, 87, 90, 94, 95, 81], [80, 24, 87, 32, 6], [87, 45, 77, 72, 58, 92],
    [57, 45, 30, 45, 30, 86, 58, 86, 6], [31, 58, 55, 58, 55, 72, 31, 72, 6],
    [44, 46, 44, 58, 6], [44, 73, 44, 87, 6]],
  門: [[12, 95, 12, 9, 41, 9, 41, 45, 12, 45], [12, 26, 41, 26],
    [88, 45, 59, 45, 59, 9, 88, 9, 88, 91, 71, 91], [59, 26, 88, 26]],
  西: [[5, 11, 95, 11], [13, 94, 13, 35, 87, 35, 87, 94], [13, 86, 87, 86],
    [39, 10, 39, 42, 33, 61, 19, 73], [61, 10, 61, 61, 66, 66, 83, 66]],
  麻: [[51, 4, 51, 15], [95, 16, 16, 16, 16, 60, 12, 80, 4, 94],
    [24, 40, 55, 40], [40, 23, 40, 93], [40, 43, 19, 79], [42, 49, 54, 65, 6],
    [59, 40, 94, 40], [75, 23, 75, 94], [75, 44, 54, 84], [77, 43, 97, 81]],
  布: [[5, 25, 95, 25], [44, 4, 34, 32, 19, 53, 5, 65],
    [27, 86, 27, 50, 86, 50, 86, 86, 75, 86], [56, 33, 56, 96]],
  原: [[94, 10, 17, 10, 17, 58, 6, 91], [54, 10, 49, 26], [34, 27, 84, 27, 84, 60, 34, 60, 34, 27],
    [34, 43, 84, 43], [59, 60, 59, 92, 47, 92], [40, 69, 23, 86], [74, 69, 93, 87]],
  付: [[32, 4, 22, 28, 5, 51], [21, 32, 21, 96], [36, 31, 96, 31],
    [78, 5, 78, 92, 62, 92], [43, 44, 57, 67]],
  通: [[8, 9, 20, 23], [4, 42, 20, 42, 20, 75], [20, 74, 6, 92], [15, 79, 31, 91, 97, 91], [40, 8, 86, 8, 64, 22],
    [40, 78, 40, 28, 88, 28, 88, 76], [40, 44, 88, 44], [40, 60, 88, 60], [63, 28, 63, 78]],
  行: [[33, 5, 8, 29], [37, 27, 5, 62], [24, 46, 24, 95], [49, 14, 93, 14], [43, 40, 97, 40], [75, 40, 75, 92, 59, 92]],
  止: [[51, 6, 51, 88], [51, 42, 90, 42], [21, 34, 21, 88], [4, 90, 96, 90]],
};
const letters: Record<string, number[][]> = {
  ...latin,
  N: [[0, 0, 0, 8, 5, 0, 5, 8]],
  H: [[0, 0, 0, 8], [5, 0, 5, 8], [0, 4, 5, 4]],
  b: [[0, 0, 0, 8], [0, 4, 2, 5, 4, 5, 5, 4, 5, 1, 4, 0, 2, 0, 0, 1]],
  m: [[0, 0, 0, 5], [0, 4, 1, 5, 2.5, 4, 2.5, 0], [2.5, 4, 4, 5, 5, 4, 5, 0]],
  o: [[1, 0, 0, 1, 0, 4, 1, 5, 4, 5, 5, 4, 5, 1, 4, 0, 1, 0]],
  s: [[5, 4, 4, 5, 1, 5, 0, 4, 1, 3, 4, 2, 5, 1, 4, 0, 0, 0]],
  z: [[0, 5, 5, 5, 0, 0, 5, 0]],
  '1': [[0, 6, 3, 8, 3, 0], [0, 0, 5, 0]],
};

function kanji(b: Board, text: string, u: number, v: number, w: number, h: number, col: Paint, d = .064) {
  const symbols = text === '新宿駅東口' ? destination : [...text].map((c) => strokes[c]);
  const step = w / symbols.length;
  for (const [i, paths] of symbols.entries()) for (const path of paths) {
    const left = u - w / 2 + i * step;
    const weight = Math.min(step, h) * (path.length % 2 ? path.at(-1)! : 9.4) / 100;
    for (let j = 2; j + 1 < path.length; j += 2)
      b.stroke(left + step * path[j - 2] / 100, v + h * (.5 - path[j - 1] / 100),
        left + step * path[j] / 100, v + h * (.5 - path[j + 1] / 100), weight, d, col);
  }
}

function small(b: Board, text: string, u: number, v: number, w: number, h: number, col: Paint) {
  const step = w / text.length;
  for (const [i, c] of [...text].entries()) if (c !== ' ') for (const path of letters[c]) {
    const a = u - w / 2 + (i + .14) * step;
    for (let j = 2; j < path.length; j += 2)
      b.stroke(a + path[j - 2] * .144 * step, v + path[j - 1] * h / 8,
        a + path[j] * .144 * step, v + path[j + 1] * h / 8,
        Math.min(.219 * step, .148 * h), .066, col);
  }
}

// u increases from the station name towards Nishiazabu. The frame
// is moved under the measured panels where its southern leg meets
// the short island. Each pair of stand-offs reaches the actual tube.
const along = 1 / Math.hypot(1, .242), south = .242 * along;
function plate(g: Solids, u: number, width: number, arrow: boolean) {
  const x = 91.334 + south * u - along * .54, z = 114 + along * u + south * .54;
  const h = arrow ? 38.506 : 39.624, r = width / 2, half = arrow ? .487 : .496;
  const b = roadPanel(g, x, z, h, -along, south);
  b.box(0, 0, 0, width, 2 * half, .07, back);
  for (const t of [-1, 1]) {
    b.box(0, t * .362, -.053, width - .037, .041, .042, iron);
    const x = t * (r - (arrow ? .139 : .306));
    b.box(x, 0, -.093, .059, 2 * half - .039, .083, iron);
    const y = 39.085 - h;
    b.box(x, y * .492, -.15, .058, Math.abs(y) + .11, .06, zinc);
    b.box(x, y, -.308, .082, .119, .422, iron);
  }
  b.rect(-r + .006, -half + .006, r - .006, half - .006, .039, blue);
  b.rect(-r + .035, -half + .035, r - .035, half - .035, .043, white);
  b.rect(-r + .057, -half + .057, r - .057, half - .057, .047, blue);
  return b;
}

function shield(b: Board, x: number, y: number, w: number, national: boolean) {
  const pts = national ? [[-.38, .36], [.38, .36], [.45, .26], [.34, -.14], [0, -.47], [-.34, -.14], [-.45, .26]]
    : [[-.30, .39], [.30, .39], [.5, 0], [.3, -.39], [-.3, -.39], [-.50, 0]];
  for (const [i, [u, v]] of pts.entries()) {
    const [a, c] = pts[(i + 1) % pts.length];
    b.stroke(x + u * w, y + v * w, x + a * w, y + c * w, .021, .057, white);
  }
  small(b, national ? '20' : '418', x, y - .09, w * .66, .189, white);
}

function station(g: Solids) {
  const b = plate(g, -3.49, 3.084, false);
  b.rect(-.714, -.388, 1.394, .391, .052, white);
  b.rect(-.656, -.244, -.255, .245, .055, blue);
  // Train seen head on with rails, windows and a destination strip.
  b.rect(-.585, -.092, -.325, .131, .058, white);
  b.rect(-.554, .144, -.353, .165, .058, white);
  for (const x of [-.519, -.394]) {
    b.rect(x - .05, .009, x + .05, .105, .062, blue);
    b.stroke(x, -.088, x + (x < -.45 ? -.071 : .071), -.181, .025, .059, white);
  }
  b.rect(-.567, -.156, -.348, -.129, .063, white);
  kanji(b, '新宿駅東口', .549, .152, 1.48, .303, blue);
  small(b, 'Shinjuku Sta.-E.', .565, -.277, 1.556, .196, blue);
  b.rect(-1.065, -.33, -.966, .111, .057, white);
  g.tri(b.p(-1.153, .101, .058), b.p(-.873, .101, .058), b.p(-1.013, .346, .058), white);
  b.stroke(-1.038, .046, -1.286, -.119, .088, .058, white);
  g.tri(b.p(-1.437, -.231, .058), b.p(-1.185, -.192, .058), b.p(-1.322, -.017, .058), white);
}

function laneArrow(g: Solids, b: Board, i: number) {
  if (i === 1 || i === 2) {
    b.rect(-.055, -.362, .055, .156, .055, white);
    g.tri(b.p(-.182, .121, .055), b.p(.182, .121, .055), b.p(0, .384, .055), white);
  } else if (!i) {
    b.rect(.142, -.367, .251, .095, .055, white);
    for (let k = 0; k < 9; k++) {
      const t = (j: number, r: number) => b.p(r * Math.cos(j * Math.PI / 9), .084 + r * Math.sin(j * Math.PI / 9), .056);
      g.quad(t(k, .252), t(k + 1, .252), t(k + 1, .143), t(k, .143), white);
    }
    b.rect(-.252, -.052, -.143, .095, .055, white);
    g.tri(b.p(-.198, -.298, .056), b.p(-.023, -.049, .056), b.p(-.367, -.049, .056), white);
  } else {
    b.rect(-.269, -.36, -.16, .044, .055, white);
    b.stroke(-.224, .027, -.073, .18, .109, .056, white);
    b.rect(-.093, .123, .132, .233, .055, white);
    g.tri(b.p(.108, .004, .056), b.p(.382, .176, .056), b.p(.108, .351, .056), white);
  }
}

export function guideSigns(g: Solids) {
  station(g);
  const centre = plate(g, 1.924, 4.063, false);
  kanji(centre, '日本橋', -1.108, .127, 1.519, .474, white);
  kanji(centre, '半蔵門', 1.108, .127, 1.519, .474, white);
  small(centre, 'Nihonbashi', -1.108, -.316, 1.459, .197, white);
  small(centre, 'Hanzomon', 1.108, -.316, 1.459, .197, white);
  shield(centre, 0, .04, .715, true);
  const right = plate(g, 6.711, 2.697, false);
  kanji(right, '西麻布', -.455, .137, 1.443, .444, white);
  small(right, 'Nishiazabu', -.466, -.316, 1.433, .197, white);
  shield(right, .62, .035, .653, false);
  g.tri(right.p(.96, -.155, .056), right.p(1.235, .053, .056), right.p(.96, .262, .056), white);
  for (const [i, u] of [-2.994, .178, 3.215, 6.558].entries()) laneArrow(g, plate(g, u, .985, true), i);
}

const f = .9701425001453319, s = -f / 4;
function noEntry(g: Solids, x: number, z: number, height: number, r: number, i: number) {
  const b = roadPanel(g, x, z, height, f, s);
  const { p, rect, stroke, box } = b;
  const at = (a: number, h: number, d = .055) => p(a * r, h * r, d);
  const line = (a: number, h: number, c: number, v: number, w: number) =>
    stroke(a * r, h * r, c * r, v * r, r * w, .056, blue);
  for (const k of [-.48, .48]) {
    box(0, r * k, -.043, r * 1.38, .037, .043, zinc);
    box(0, r * k, -.081, .081, .06, .067, iron);
  }
  // The places of all parts are read off the ministry's drawings (道路標識一覧, 307, 309 and 331), in shares of the plate's half width.
  // The bar never crosses the figure: it stops short of it on both sides.
  const cut = (a: number, h: number, c: number, v: number, w: number) => stroke(a * r, h * r, c * r, v * r, w * r, .036, red);
  if (i < 2) {
    const n = g.sides(32);
    bar(g, p(0, 0, -.025), p(0, 0, .025), r, r, 32, zinc);
    disc(g, ...p(0, 0, -.025), -f, -s, r, n, zinc);
    disc(g, ...p(0, 0, .025), f, s, r, n, white);
    disc(g, ...p(0, 0, .03), f, s, r * .931, n, red);
    disc(g, ...p(0, 0, .035), f, s, r * .662, n, white);
    const wheel = (u: number, h: number, big: number, hole: number) => {
      disc(g, ...at(u, h, .046), f, s, r * big, g.sides(16), blue);
      disc(g, ...at(u, h, .051), f, s, r * hole, g.sides(16), white);
    };
    if (!i) {
      cut(-.56, .54, -.21, .216, .19);
      cut(.44, -.405, .56, -.516, .19);
      wheel(-.366, -.255, .152, .1);
      wheel(.324, -.255, .152, .1);
      line(-.434, -.035, -.17, -.06, .08);
      line(-.4, -.225, .06, -.225, .11);
      line(-.3, -.12, .1, -.12, .15);
      line(-.16, -.02, .2, -.02, .11);
      line(.186, .03, .324, -.255, .04);
      line(.125, .062, .215, .062, .035);
      disc(g, ...at(.297, .02), f, s, r * .036, 8, blue);
      // The rider: back, thigh, arm, helmet.
      line(-.05, .245, -.15, -.02, .15);
      line(-.02, .2, .1, .072, .06);
      line(-.1, -.03, -.03, -.18, .08);
      disc(g, ...at(-.042, .33), f, s, r * .066, 12, blue);
    } else {
      cut(-.56, .52, -.355, .33, .19);
      cut(.47, -.43, .57, -.523, .19);
      wheel(-.38, -.083, .234, .192);
      wheel(.38, -.083, .234, .192);
      line(-.17, .28, -.034, -.09, .045);
      line(-.38, -.083, -.034, -.09, .045);
      line(-.38, -.083, -.14, .2, .045);
      line(-.14, .22, .23, .22, .045);
      line(-.034, -.09, .24, .17, .045);
      line(.186, .31, .39, -.1, .045);
      line(.035, .4, .186, .4, .035);
      line(.17, .4, .2, .3, .035);
      line(-.29, .29, -.1, .29, .05);
    }
  } else {
    box(0, 0, 0, 2 * r, 2 * r, .05, zinc);
    rect(-r, -r, r, r, .027, white);
    rect(-r * .951, -r * .951, r * .951, r * .951, .031, red);
    rect(-r * .684, -r * .684, r * .684, r * .684, .035, white);
    cut(-.69, .69, -.265, .265, .142);
    cut(.285, -.285, .69, -.69, .142);
    // Hat, back, arms, legs and shoes.
    disc(g, ...at(-.03, .535), f, s, r * .066, 12, blue);
    line(-.127, .568, .062, .568, .035);
    line(-.02, .47, .022, .05, .19);
    line(-.07, .36, -.235, .155, .075);
    line(.07, .4, .2, .25, .08);
    line(.2, .27, .195, .1, .07);
    line(.005, .07, -.18, -.32, .11);
    line(-.26, -.305, -.13, -.33, .05);
    line(.03, .07, .2, -.31, .11);
    line(.13, -.335, .25, -.28, .05);
    kanji(b, '通行止', -.235 * r, -.52 * r, .724 * r, .227 * r, blue, .056);
  }
  if (!i) {
    box(0, -r * 1.37, 0, r * 1.82, r * .62, .045, zinc);
    box(0, -r * 1.37, -.056, r * .48, .057, .078, iron);
    rect(-.88 * r, -1.65 * r, .88 * r, -1.09 * r, .028, white);
    kanji(b, '原付', 0, -1.365 * r, 1.124 * r, .481 * r, ink, .035);
  }
}

export function restrictions(o: StreetOut, lot: DisplayLot) {
  const heights = lot.bank ? [38.31, 37.16, 36.226] : [37.17, 36.206, 35.44];
  for (const [x, z] of lot.masts.slice(lot.bank ? 1 : 4)) {
    for (const [i, h] of heights.entries())
      noEntry(o.tall, x + .122 * f, z + .122 * s, h, lot.bank ? .404 : .321, i);
  }
}
