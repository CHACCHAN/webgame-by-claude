// The southwest corner of 新宿三丁目. The seven continuous ribbons of
// windows face the police box, the star lights face the department store.
// Survey positions, elevations and lighting grid: docs/realism/marue.
import type { Building } from './format';
import { frontRoom, PANE } from './glazing';
import type { HouseOut } from './houses';
import { paint, STUFF, type Paint, type Solids } from './mesh';
import { Plane, glow } from './shops';
import { HALL, SHOP } from './signs';
import { raisedLabel } from './yasukuni';

interface Lot {
  type: 'bank' | 'store';
  faces: readonly number[];
}

function entrances(o: HouseOut, f: Plane) {
  const s = o.solids, hue = paint('#504f4a', STUFF.metal);
  const doors = (x: number, width: number, high: number, open: number) => {
    const a = x - width / 2, b = x + width / 2;
    room(o, f, a, b, .034, high, .078, SHOP.lobby, .783, open);
    for (const u of [a, x - open / 2, x, x + open / 2, b]) {
      f.box(s, u - .031, u + .031, -.06, high, .039, .134, steel, 43);
    }
    f.box(s, a, b, 2.49, 2.63, .036, .166, alloy, 59);
    for (const dx of [-.208, .208]) {
      f.box(s, x + dx - .021, x + dx + .021, .814, 1.625, .115, .171, alloy);
    }
    f.box(s, a, b, -.81, .043, -.13, .137, zinc);
    // Recess the white strip in the soffit. Its visible side faces down,
    // separated from the underside of the metal cornice.
    const y = high - .14;
    lit(o).quad(f.p(a + .23, y, .168), f.p(b - .23, y, .168),
      f.p(b - .23, y, .389), f.p(a + .23, y, .389), white);
    for (const u of [x - open * .28, x + open * .28]) {
      flat(lit(o), f, u - .078, u + .078, 1.492, 1.589, .105, dim);
    }
  };
  const reveal = (a: number, b: number, lo: number, hi: number, d: number) => {
    // The pale surrounds end at the actual skin. Only the deep
    // horizontal lintel steps out in front of the upper glazing.
    s.quad(f.p(a, lo, .29), f.p(a, lo, .015), f.p(a, hi, .015), f.p(a, hi, .29), returnShade);
    s.quad(f.p(b, lo, .015), f.p(b, lo, .29), f.p(b, hi, .29), f.p(b, hi, .015), returnShade);
    s.quad(f.p(a, hi, .015), f.p(b, hi, .015), f.p(b, hi, d), f.p(a, hi, d), steel);
    f.box(s, a, b, hi - .102, hi + .026, .165, d, zinc);
  };
  // Glazing is behind the flat wall and cladding. Keep the narrow
  // mullions and the handles out of the walking line.
  const cases = (a: number, b: number, lo: number, hi: number, count: number, type: number, power: number) => {
    const width = (b - a) / count;
    const foot = lo < 1;
    for (let i = 0; i < count; i++) {
      const x = a + width * i;
      room(o, f, x, x + width, lo, hi, foot ? .034 : .071, type, power * (i % 2 ? .81 : 1));
      flat(s, f, x + width / 2 - .019, x + width / 2 + .019, lo, hi, foot ? .052 : .129, zinc);
      if (i) f.box(s, x - .051, x + .051, lo, hi, .022, foot ? .078 : .183, hue);
    }
  };
  // Service recess at the corner with the bank.
  flat(s, f, 0, 4.42, -1.2, 5.05, .028, slate);
  f.box(s, .634, 3.92, -.36, 2.92, .036, .121, steel);
  flat(s, f, .736, 3.8, -.31, 2.797, .143, shadow);
  flat(lit(o), f, 1.31, 3.16, 2.446, 2.548, .162, dim);
  reveal(0, 4.42, -1.15, 5.05, .375);
  // A recessed strip of windows frames the long white fascia.
  flat(s, f, 4.42, 39.78, -1.2, 9.77, .015, charcoal);
  reveal(4.42, 39.78, -1.15, 9.77, .399);
  cases(4.42, 39.78, 6.61, 9.69, 11, SHOP.clothes, .543);
  // In front of the store the house props have their own reserved
  // slots. Open into the free spans, measured on all four tiles.
  cases(4.42, 10.99, .35, 4.52, 2, SHOP.clothes, .888);
  doors(13.31, 4.5, 4.52, 3.45);
  cases(15.72, 23.82, .35, 4.52, 2, SHOP.clothes, .912);
  cases(23.92, 26.92, .213, 6.58, 1, HALL.stair, .783);
  doors(28.17, 2.38, 4.52, 1.94);
  cases(29.58, 39.78, .35, 4.52, 2, SHOP.clothes, .683);
  for (const x of [11.032, 15.638, 23.845, 26.946, 29.469]) f.box(s, x - .083, x + .083, -.35, 4.512, .019, .064, stone);
  f.box(s, 4.42, 6.29, 4.52, 6.608, .021, .198, alloy);
  f.box(s, 6.29, 23.91, 4.52, 6.608, .022, .256, chalk);
  f.box(s, 26.94, 39.78, 4.52, 6.608, .013, .256, chalk);
  // A rounded shoulder above the tall shop window between the two doors.
  const u = 25.425, base = 4.78, radius = 1.515;
  for (let k = 0; k < 16; k++) {
    const edge = (i: number) => f.p(u - radius * Math.cos(Math.PI * i / 16), base + radius * Math.sin(Math.PI * i / 16), .253);
    const a = edge(k), b = edge(k + 1);
    s.quad(a, b, [b[0], f.zero + 6.608, b[2]], [a[0], f.zero + 6.608, a[2]], chalk);
    s.quad(f.p(u - radius * Math.cos(Math.PI * k / 16), a[1] - f.zero, .078),
      f.p(u - radius * Math.cos(Math.PI * (k + 1) / 16), b[1] - f.zero, .078), b, a, steel);
  }
  f.box(s, 6.29, 23.91, 4.436, 4.52, .058, .473, zinc);
  f.box(s, 26.94, 39.78, 4.436, 4.52, .058, .473, zinc);
  raisedLabel(o, f, 'ELM', 9.419, 3.24, 5.49, 1.101, .266, sign, .467, .7);

  // A second, taller entrance, towards the station.
  flat(s, f, 48.65, 58.71, -1.2, 14.36, .017, shadow);
  reveal(48.65, 58.71, -1.15, 14.36, .408);
  cases(48.65, 58.71, 6.64, 14.27, 4, HALL.stone, .474);
  flat(s, f, 48.65, 58.71, 10.11, 10.237, .199, alloy);
  f.box(s, 48.65, 58.71, 4.357, 6.64, .04, .243, chalk);
  for (const x of [48.65, 58.71]) f.box(s, x - .16, x + .16, -1.1, 14.32, .026, .346, stone);
  cases(48.65, 52.612, .076, 4.367, 1, SHOP.clothes, .712);
  doors(53.78, 2.24, 4.367, 1.47);
  cases(54.947, 58.71, .076, 4.367, 1, SHOP.clothes, .832);
  f.box(s, 48.65, 58.71, 4.256, 4.357, .058, .476, zinc);
  raisedLabel(o, f, 'ELM', 53.68, 3.386, 5.519, 1.17, .246, sign, .5, .7);
}

// Every pair gives one column and row in the facade grid. From the
// reference measured in docs/realism/marue. The 33 lights beyond
// the tall entrance are smaller and their positions approximate.
const large = [
  12, 32, 12, 27, 13, 20, 15, 35, 15, 23, 16, 29, 16, 17, 18, 35,
  18, 21, 19, 26, 19, 14, 21, 38, 21, 32, 21, 20, 22, 27, 22, 17,
  24, 29, 24, 17, 25, 35, 25, 26, 25, 23, 30, 33, 30, 23, 30, 17,
  31, 38, 31, 29, 31, 21, 31, 15, 36, 32, 36, 27, 36, 21, 37, 35,
  39, 23, 39, 17, 40, 33, 42, 39, 42, 26, 42, 20, 43, 35, 43, 29,
  48, 32, 48, 21, 49, 38, 49, 23, 51, 35, 52, 29, 54, 41, 54, 26,
  55, 39, 55, 33, 60, 44, 60, 35, 61, 41,
];
const small = [
  67, 41, 69, 35, 70, 38, 70, 29, 72, 32, 72, 23, 74, 35, 74, 23,
  75, 26, 77, 35, 78, 21, 78, 17, 79, 41, 79, 29, 81, 39, 81, 33,
  82, 21, 83, 29, 85, 41, 85, 35, 86, 27, 87, 38, 87, 25, 88, 33,
  90, 32, 90, 23, 92, 32, 92, 26, 87, 21, 81, 21, 76, 19, 80, 17,
  91, 35,
];

const milk = paint('#d9d8c4', STUFF.board), gold = paint('#e7c596', STUFF.board);
const snow = paint('#b1c5da', STUFF.board), flame = paint('#d99467', STUFF.board);
const crease = paint('#b2b3ad', STUFF.plaster), edge = paint('#737e81', STUFF.metal);
const castWall = paint('#e7e6df', STUFF.concrete);
const returnShade = paint('#737677', STUFF.paint);
const sign = paint('#636568', STUFF.metal);

// Slight changes in plane break a continuous reflection across the
// cast panels. This skin stays behind the individual aperture reveals.
function cladding(s: Solids, f: Plane, a: number, b: number, lo: number, hi: number) {
  const nx = Math.ceil((b - a) / 1.44), ny = Math.ceil((hi - lo) / 3.88);
  for (let j = 0; j <= ny; j++) {
    const y = lo + (hi - lo) * j / ny;
    for (let i = 0; i <= nx; i++) {
      const u = a + (b - a) * i / nx;
      const border = !i || i === nx || !j || j === ny;
      const wave = Math.sin(i * 31.98 + j * 5.346) * Math.sin(i * 11.38 - j * 14.1);
      const rise = border ? 0 : .017 * wave;
      const tilt = border ? 0 : .054 * Math.sin(9.24 * i + .48 * j);
      const k = s.vertex(...f.p(u, y, .272 + rise), f.nx - f.rx * tilt, 1.52 * rise, f.nz - f.rz * tilt, castWall);
      if (i && j) {
        const prev = k - nx - 1;
        s.index.push3(prev - 1, prev, k);
        s.index.push3(prev - 1, k, k - 1);
      }
    }
  }
  // A shallow, regular joint reads better on the approach than
  // breaking the skin up into hundreds of boxes.
  for (let x = 4.41; x < b - .01; x += 4.43) {
    if (x >= a + .01) flat(s, f, x - .019, x + .019, lo, hi, .304, crease);
  }
  for (let y = 5.02; y < hi - .01; y += 4.74) {
    if (y >= lo + .01) flat(s, f, a, b, y - .019, y + .019, .309, crease);
  }
}

// Four splayed reveals catch the light from the street, even when
// the LED is dim. No point lights, extra textures or per-frame state.
function opening(o: HouseOut, f: Plane, x: number, y: number, w: number, h: number,
  depth: number, c: Paint, near: boolean) {
  const half = w / 2, high = h / 2;
  if (!near) {
    flat(o.solids, f, x - half, x + half, y - high, y + high, .32, c);
    return;
  }
  const rim = Math.min(.105, .168 * w);
  const pane = c === blue ? o.solids : lit(o);
  flat(pane, f, x - half, x + half, y - high, y + high, .318, c);
  const a = x - half, b = x + half, lo = y - high, hi = y + high;
  const s = o.solids, d = depth, t = .316;
  f.box(s, a - rim, b + rim, lo - rim, hi + rim, .244, d, returnShade, 51);
  s.quad(f.p(a - rim, lo - rim, d), f.p(b + rim, lo - rim, d), f.p(b, lo, t), f.p(a, lo, t), alloy);
  s.quad(f.p(b + rim, lo - rim, d), f.p(b + rim, hi + rim, d), f.p(b, hi, t), f.p(b, lo, t), steel);
  s.quad(f.p(b + rim, hi + rim, d), f.p(a - rim, hi + rim, d), f.p(a, hi, t), f.p(b, hi, t), shadow);
  s.quad(f.p(a - rim, hi + rim, d), f.p(a - rim, lo - rim, d), f.p(a, lo, t), f.p(a, hi, t), edge);
}

function addStore(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, w = f.L;
  const body = (a: number, b: number, lo: number, hi: number) => {
    if (near) cladding(s, f, a, b, lo, hi);
    else flat(s, f, a, b, lo, hi, .272, castWall);
  };
  body(0, 4.42, 5.05, 14.36);
  body(4.42, 39.78, 9.77, 14.36);
  // Above the display cases the relief panels sit proud of the pale
  // skirting. Keep the foot of the wall behind the street fixtures.
  for (const [a, b] of [[39.78, 48.65], [58.71, w]]) {
    body(a, b, 2.57, 14.36);
    flat(s, f, a, b, -1.2, 2.57, .012, stone);
    f.box(s, a, b, 2.473, 2.57, .008, .296, steel, 43);
  }
  body(0, w, 14.36, 39.42);
  f.box(s, 0, w, 39.42, 39.55, -.22, .398, alloy, 59);
  // Narrow pale reveals on the sides facing the much lower bank
  // and the lane at the far end of the building.
  s.quad(f.p(0, 5.05, -.06), f.p(0, 5.05, .272), f.p(0, 39.42, .272), f.p(0, 39.42, -.06), stone);
  s.quad(f.p(w, -1.2, .272), f.p(w, -1.2, -.06), f.p(w, 39.42, -.06), f.p(w, 39.42, .272), stone);
  for (const y of [17.1, 21.75, 26.49, 30.97]) opening(o, f, 5.56, y, 1.21, 1.285, .495, blue, near);
  for (let i = 0; i < 9; i++) opening(o, f, 18.45 + 2.263 * i, 35.84, 1.06, 1.238, .476, blue, near);
  for (let i = 0; i < 4; i++) opening(o, f, 62.89 + 1.187 * i, 37.03, .832, 2.125, .46, blue, near);
  const lights = (cells: number[], size: number) => {
    for (let i = 0; i < cells.length; i += 2) {
      const row = cells[i + 1], column = cells[i], x = .48 + .738 * column, y = .52 + .79 * row;
      const k = (row * 13 + column * 7) % 11;
      const tone = k === 0 ? flame : k === 3 ? snow : k === 1 || k === 5 ? gold : milk;
      opening(o, f, x, y, size, size, size > .32 ? .397 : .367, tone, near);
    }
  };
  lights(large, .432);
  lights(small, .258);

  if (!near) {
    flat(s, f, 0, 4.42, -1.2, 5.05, .22, steel);
    flat(s, f, 4.42, 39.78, -1.2, 9.77, .22, middleGlass);
    flat(s, f, 48.65, 58.71, -1.2, 14.36, .22, middleGlass);
    return;
  }
  raisedLabel(o, f, 'ELM', 9.32, 6.94, 35.72, 2.43, .311, sign, .87, .618);
  entrances(o, f);
}

// Office lights span a tenancy, usually several panes at once. Each row
// is a floor from 3F to 9F, each place a pane, from the street's left.
// c and w indicate cooler or warmer strips. On the short return
// the glass catches the reflections of the lamps in the street.
const workrooms = [
  ['...ww....cc.......', 'cccccccc....wwwwww', '.www..............', '..................',
    '.......ccc.....ww.', '..................', '.cccc......www....'],
  ['....ww.....', 'cccc...www.', '.........ww', '...........', '..cccc.....', '...........', '......www..'],
];

// Alternating wide posts and narrow mullions. A few cooled, oblique
// strips of ceiling lights can be seen through the longer lit offices.
function office(o: HouseOut, f: Plane, a: number, b: number, side: number) {
  const s = o.solids;
  for (let floor = 2; floor <= 9; floor++) {
    const lo = sill(floor), hi = lo + height(floor);
    const n = floor === 2 ? [9, 6, 1][side] : [18, 11, 1][side], pitch = (b - a) / n;
    for (let j = 0; j <= n; j++) {
      const x = a + j * pitch;
      const post = j % 2 === 0 || floor === 2;
      const half = post ? .052 : .021;
      flat(s, f, x - half, x + half, lo, hi, .396, post ? alloy : zinc);
      if (j === n) continue;
      const ceilingLight = workrooms[side]?.[floor - 3]?.[j];
      if (ceilingLight === 'w' || ceilingLight === 'c') {
        const c = floor === 5 || floor === 3 ? dim : ceiling;
        // A ceiling inside lit rooms, behind the mullions. Preserve
        // a dark band under the sill and gaps on the way to the corners.
        const y = hi - .362 - .108 * ((floor + side) % 3);
        const light = ceilingLight === 'c' ? cool : warm;
        flat(lit(o), f, x + .042, x + pitch - .042, lo + .426, hi - .07, .368, light);
        flat(s, f, x + .068, x + pitch - .09, lo + .482, lo + .575, .389, blinds);
        lit(o).quad(f.p(x + .14, y - .146, .392), f.p(x + .74, y + .046, .392),
          f.p(x + .74, y + .118, .392), f.p(x + .14, y - .074, .392), c);
      } else if ((floor === 8 && j % 3 !== 0) || (floor + 3 * j + side) % 13 === 0) {
        flat(s, f, x + .069, x + pitch - .069, lo + .14, hi - .05, .354, blinds);
      }
    }
    if (floor === 2) {
      flat(s, f, a, b, lo + .45, lo + .59, .414, alloy);
      if (side !== 1) continue;
      for (const j of [0, 2]) {
        const u = a + (j + .5) * pitch;
        flat(s, f, u - .88, u + .88, lo + .06, hi - .08, .369, slate);
        flat(lit(o), f, u - .86, u + .86, lo + .71, hi - .18, .395, white);
        flat(lit(o), f, u - .86, u + .86, hi - .27, hi - .18, .408, red);
        for (let k = 0; k < 6; k++) {
          const y = lo + 1.05 + k * .154;
          flat(s, f, u - .67, u + (k === 0 ? .13 : .64), y, y + .038, .432, steel);
        }
      }
    }
  }
}

function counter(o: HouseOut, f: Plane, a: number, b: number, side: number) {
  const s = o.solids;
  flat(s, f, a, b, -1.2, 3.255, .047, slate);
  for (const u of [a, b]) {
    f.box(s, u - .049, u + .049, -1.2, 3.255, -.02, .356, steel);
  }
  if (b - a < 1) return;
  const left = a + .049, right = b - .049;
  const glass = (start: number, end: number, entrance: boolean) => {
    const mid = (start + end) / 2;
    if (!entrance) {
      flat(s, f, start, end, -1.18, .605, .21, zinc);
      f.box(s, start, end, .565, .619, .049, .25, alloy);
    }
    if (side !== 1) room(o, f, start, end, .605, 3.131, .14, SHOP.bank, .483);
    f.box(s, start - .069, start + .069, -1.1, 3.255, .045, .245, steel);
    f.box(s, end - .069, end + .069, -1.1, 3.255, .045, .245, steel);
    flat(lit(o), f, start, end, 3.053, 3.22, .276, red);
    if (entrance) {
      for (const x of [mid - 1.137, mid + 1.137]) f.box(s, x - .042, x + .042, 0, 2.565, .124, .207, alloy);
      f.box(s, start, end, -.23, .097, .035, .184, alloy);
      flat(s, f, mid - .019, mid + .019, .075, 2.326, .177, steel);
      for (const x of [mid - .136, mid + .136]) {
        f.box(s, x - .017, x + .017, .862, 1.35, .148, .209, alloy);
      }
      f.box(s, start, end, 2.259, 2.682, .126, .253, steel);
      flat(lit(o), f, start + .09, end - .09, 2.344, 2.637, .281, red);
      raisedLabel(o, f, 'ATM', mid, .779, 2.49, .21, .282, white, .062);
      f.box(s, mid - .199, mid + .199, 2.281, 2.322, .197, .293, shadow);
    } else {
      const n = Math.max(1, Math.round((end - start) / 2.16));
      for (let k = 1; k < n; k++) {
        const x = start + (end - start) * k / n;
        flat(s, f, x - .034, x + .034, .59, 3.053, .181, zinc);
      }
      flat(s, f, start, end, 1.03, 1.586, .189, zinc);
      f.box(s, start, end, 2.174, 2.36, .113, .204, alloy, 59);
      // Notice cases set into the frosted strip, clear of the handles.
      if (side === 1) for (let j = 0; j < n; j++) {
        const x = start + (end - start) * (j + .5) / n;
        f.box(s, x - .568, x + .568, .98, 1.664, .116, .217, steel);
        flat(lit(o), f, x - .534, x + .534, 1.024, 1.621, .224, j % 2 ? dim : red);
        for (const y of [1.208, 1.333, 1.463]) flat(s, f, x - .415, x + .09, y, y + .045, .243, chalk);
      }
    }
  };
  if (side === 1) {
    // All three sections share one room record so the sill, queue
    // rail, rear signage and ceiling do not jump at the automatic doors.
    room(o, f, left, right, .088, 3.131, .14, SHOP.bank, .48, 2.19, 9.021);
    for (const u of [7.237, 10.802]) f.box(s, u - .154, u + .154, -.86, 3.255, .041, .196, slate);
    glass(left, 7.07, false);
    glass(7.405, 10.637, true);
    glass(10.967, right, false);
  } else {
    // Separate office lobby on Meiji-dori. The side glazing is frosted.
    glass(left, 4.706, false);
    const door = 5.036;
    room(o, f, door, door + 2.89, .03, 2.813, .109, HALL.stair, .721, 1.4);
    for (const x of [door, door + 2.89]) f.box(s, x - .155, x + .155, -1.1, 3.255, .018, .266, stone);
    f.box(s, door, door + 2.89, 2.813, 3.18, .041, .212, alloy);
    for (const x of [door + .15, door + 2.095]) flat(s, f, x, x + .63, .084, 2.74, .156, silver);
    glass(door + 3.23, 13.96, false);
    glass(14.32, right, false);
  }
}

// Tangent points are shared by every sill, pane and course of metal.
// Construct returns from the actual angles of the measured outline.
// They differ slightly at the two ends of the central strip.
interface Station {
  x: number;
  z: number;
  nx: number;
  nz: number;
}
interface Span {
  f: Plane;
  a: number;
  b: number;
}
const radius = 3.08;
const point = (f: Plane, u: number): Station => ({ x: f.x(u), z: f.z(u), nx: f.nx, nz: f.nz });

function outline(planes: Plane[], steps: number) {
  const spans: Span[] = planes.map((f) => ({ f, a: 0, b: f.L }));
  const line: Station[] = [point(planes[0], 0)];
  const returns: Station[][] = [];
  for (let i = 0; i < planes.length - 1; i++) {
    const f = planes[i], next = planes[i + 1];
    const angle = Math.acos(f.nx * next.nx + f.nz * next.nz), inset = radius * Math.tan(angle / 2);
    const a = f.L - inset, x = f.x(a, -radius), z = f.z(a, -radius);
    spans[i].b = a;
    spans[i + 1].a = inset;
    const arc: Station[] = [point(f, a)];
    const start = Math.atan2(f.nz, f.nx);
    for (let j = 1; j < steps; j++) {
      const nx = Math.cos(start - angle * j / steps), nz = Math.sin(start - angle * j / steps);
      arc.push({ x: x + radius * nx, z: z + radius * nz, nx, nz });
    }
    arc.push(point(next, inset));
    returns.push(arc);
    line.push(...arc);
  }
  line.push(point(planes[2], planes[2].L));
  return { spans, line, returns };
}

// One continuous band. At the folds the two horizontal faces have
// separate normals, while the normals along a round corner are shared.
function ribbon(s: Solids, path: Station[], y0: number, y1: number, d0: number, d1: number, c: Paint) {
  const span = Math.hypot(y1 - y0, d1 - d0), horizontal = (y1 - y0) / span, up = (d0 - d1) / span;
  const first = s.count;
  for (const { x, z, nx, nz } of path) {
    const k = s.vertex(x + nx * d0, y0, z + nz * d0, nx * horizontal, up, nz * horizontal, c);
    s.vertex(x + nx * d1, y1, z + nz * d1, nx * horizontal, up, nz * horizontal, c);
    if (k !== first) {
      s.index.push3(k - 2, k, k + 1);
      s.index.push3(k - 2, k + 1, k - 1);
    }
  }
}

const sill = (floor: number) => floor === 2 ? 4.28 : 8.19 + 3.304 * (floor - 3);
const height = (floor: number) => floor === 2 ? 2.47 : 1.766;
const middleGlass = paint('#414c55', STUFF.glass);
const fascia = paint('#aeb6bf', STUFF.paint);
const cool = paint('#1f2528', STUFF.board), warm = paint('#262522', STUFF.board);
const ceiling = paint('#c9d1c9', STUFF.board);
const dim = paint('#716e64', STUFF.board);
const blinds = paint('#4d5962', STUFF.metal);

// The plate glass is a little proud of the surveyed corners, including
// at the middle of the arcs. The street collision outline stays as read.
function addBank(o: HouseOut, planes: Plane[], near: boolean) {
  const s = o.solids, zero = planes[0].zero;
  const { spans, line, returns } = outline(planes, near ? 6 : 4);
  const band = (lo: number, hi: number, d: number, col: Paint, top = d) =>
    ribbon(s, line, zero + lo, zero + hi, d, top, col);
  let previous = 3.255;
  for (let floor = 2; floor <= 9; floor++) {
    const lo = sill(floor), hi = lo + height(floor), glass = floor === 2 ? middleGlass : blue;
    band(previous, lo, .425, floor === 2 ? slate : fascia);
    if (near) {
      band(lo, lo, .425, alloy, .342);
      band(hi, hi, .342, steel, .425);
      band(lo - .077, lo, .438, zinc);
    }
    band(lo, hi, near ? .342 : .425, glass);
    previous = hi;
  }
  band(previous, 32.03, .425, fascia);
  if (near) {
    band(31.92, 32.06, .44, zinc);
    band(32.06, 32.06, .44, steel, -.28);
    // The base of the office cantilevers over the red line of the entrance.
    band(3.255, 3.255, .015, steel, .425);
    for (const arc of returns) {
      ribbon(s, arc, zero - 1.2, zero + .54, .342, .342, steel);
      ribbon(s, arc, zero + .54, zero + 3.255, .342, .342, middleGlass);
      ribbon(lit(o), arc, zero + 3.053, zero + 3.22, .36, .36, red);
      for (const k of [2, 4]) {
        const a = arc[k], dx = a.nz * .026, dz = -a.nx * .026;
        const r = [{ ...a, x: a.x - dx, z: a.z - dz }, { ...a, x: a.x + dx, z: a.z + dz }];
        ribbon(s, r, zero + .54, zero + 3.04, .357, .357, steel);
        for (let floor = 2; floor <= 9; floor++) {
          const lo = zero + sill(floor);
          ribbon(s, r, lo, lo + height(floor), .37, .37, alloy);
        }
      }
    }
  } else band(-1.2, 3.255, .425, middleGlass);

  for (const [i, { f, a, b }] of spans.entries()) {
    const start = i === 0 ? 2.76 : a, end = i === 2 ? a + .78 : b;
    if (a < start) flat(s, f, a, start, -.98, 31.92, .455, silver);
    if (end < b) flat(s, f, end, b, -.98, 31.92, .455, silver);
    if (near) {
      office(o, f, start, end, i);
      counter(o, f, start, end, i);
    }
    // Returns over the two hidden side walls. The cap on the top edge
    // is above the survey coping, including at the curved parts.
    if (i === 0) s.quad(f.p(0, -1.15, -.06), f.p(0, -1.15, .46), f.p(0, 32.03, .46), f.p(0, 32.03, -.06), silver);
    if (i === 2) s.quad(f.p(b, -1.15, .46), f.p(b, -1.15, -.06), f.p(b, 32.03, -.06), f.p(b, 32.03, .46), silver);
  }
  const side = planes[2], x = 2.84;
  side.box(s, x - .48, x + .48, 4.65, 13.09, .43, .78, steel);
  flat(lit(o), side, x - .43, x + .43, 4.7, 11.01, .798, red);
  flat(s, side, x - .43, x + .43, 11.01, 13.035, .798, chalk);
  if (near) {
    for (let i = 0; i < 3; i++) raisedLabel(o, side, 'ATM'[i], x, .52, 9.09 - .94 * i, .65, .799, white, .2);
    // Dark chevrons contrast with the unlit enamel cap.
    for (const y of [11.64, 12.1]) {
      for (const sign of [-1, 1]) {
        const u = x + sign * .285;
        const dx = sign < 0 ? u : x, ex = sign < 0 ? x : u;
        const dy = sign < 0 ? y : y + .236, ey = sign < 0 ? y + .236 : y;
        s.quad(side.p(dx, dy, .822), side.p(ex, ey, .822), side.p(ex, ey + .13, .822), side.p(dx, dy + .13, .822), slate);
      }
    }
  }
}
const bank: Lot = { type: 'bank', faces: [0, 1, 2] }, store: Lot = { type: 'store', faces: [1] };

export function marueLot(corner: HouseOut['corner'], b: Building): Lot | undefined {
  const p = b.ring;
  if (corner?.[0] === -512 && corner[1] === 1024 && b.base === 364 && b.height === 314 &&
    p.length === 10 && p[0] === 1381 && p[1] === -1405 && p[2] === 2044 && p[3] === -1048 &&
    p[4] === 2430 && p[5] === 346 && p[6] === 1258 && p[7] === 2436) return bank;
  if (corner?.[0] === -640 && corner[1] === 896 && b.base === 365 && b.height === 395 &&
    p.length === 8 && p[2] === 7938 && p[3] === 7985 && p[4] === 14056 && p[5] === 11361) return store;
}

const lit = (o: HouseOut) => o.street?.tall ?? o.solids;
const flat = (s: Solids, f: Plane, a: number, b: number, lo: number, hi: number, d: number, c: Paint) =>
  s.quad(f.p(a, lo, d), f.p(b, lo, d), f.p(b, hi, d), f.p(a, hi, d), c);
const stone = paint('#c4c3c1', STUFF.paint), chalk = paint('#e0dfd8', STUFF.paint);
const alloy = paint('#c5c9cd', STUFF.metal), zinc = paint('#87898e', STUFF.metal);
const steel = paint('#5f666b', STUFF.metal), charcoal = paint('#343639', STUFF.paint);
const silver = paint('#b8c3cb', STUFF.paint), blue = paint('#303e4c', STUFF.glass);
const shadow = paint('#192024', STUFF.paint), slate = paint('#4a494e', STUFF.paint);
const red = paint('#c51733', STUFF.board), white = paint('#ede9da', STUFF.board);

export function addMarue(o: HouseOut, lot: Lot, ring: readonly number[], base: number, near: boolean) {
  const face = (i: number) => {
    const [ax, az, bx, bz] = ring.slice(i * 2, i * 2 + 4);
    return new Plane(ax, az, bx, bz, base, Math.hypot(ax - bx, az - bz));
  };
  if (lot.type === 'bank') addBank(o, [face(2), face(1), face(0)], near);
  else addStore(o, face(1), near);
}

// The shop interior and its light use the same streams as the shops
// across the road. Door and window widths are local to this facade.
function room(o: HouseOut, f: Plane, a: number, b: number, lo: number, hi: number, depth: number,
  style: number, power: number, open = 0, door = (a + b) / 2) {
  const mid = (a + b) / 2, w = b - a, h = hi - lo, seed = Math.round(283 + a * 38 + lo * 203);
  o.walls.pane(f.p(a, lo, depth), f.p(b, lo, depth), f.p(b, hi, depth), f.p(a, hi, depth),
    [0, 0, w, h], w, h, seed, style, PANE.hall, power, [door - a, open, 0]);
  frontRoom(o.walls, f, a, lo, depth, w, h, seed, style, power, open ? { u: door, w: open } : undefined);
  const color: [number, number, number] = style === SHOP.bank ? [.81, .89, 1] : [1, .76, .48];
  glow(o.glows, f, mid, w / 2, (lo + hi) / 2, depth + .035, color, .22 * w * h * power, h / 2, power, 0);
}
