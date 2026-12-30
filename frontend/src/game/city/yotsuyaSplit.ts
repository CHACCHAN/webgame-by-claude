// The warning light and the collars and sign on the post at Yotsuya.
// The three controlled aspects themselves belong to the ordinary
// vehicle head, in yotsuyaSplitLot.ts. No additional light source.
import { STUFF, paint, type Paint, type V3 } from './mesh';
import { bar, disc, rounded } from './shapes';
import type { StreetOut } from './street';
import { footing, markerAt, signalAt, splitAxis, splitGrade, splitRail } from './yotsuyaSplitLot';

const zinc = paint('#9c9c98', STUFF.galv), iron = paint('#46484a', STUFF.metal);
const dark = paint('#332d27', STUFF.paint), yellow = paint('#e5a636', STUFF.worn);
const red = paint('#b0241f', STUFF.paint), blue = paint('#2f5273', STUFF.paint);
const white = paint('#ecece3', STUFF.paint), grey = paint('#807f77', STUFF.concrete);
// Keep the lower lens readable in daylight, with the same steady
// material the tunnel uses at both times. The upper lens stays dark.
const amber = paint('#ff921d', STUFF.tube, .31), maroon = paint('#661c0f', STUFF.glass);

// The collision data are read in individual tiles by people/closed.
// Register the first span across the seam in the portal tile and
// the other three in the crossing tile. Use the same height for both.
export function splitStops(stops: number[], over: (x: number, z: number) => number, portal: boolean) {
  const deck = splitGrade(over), p = splitRail.pts, origin = portal ? 128 : 0;
  for (let i = 0; i < p.length - 2; i += 2) {
    if ((i === 0) !== portal) continue;
    const x = p[i] / 100, z = p[i + 1] / 100, b = p[i + 2] / 100, c = p[i + 3] / 100;
    const a = deck(x, z), d = deck(b, c);
    stops.push(x, z - origin, b, c - origin, Math.min(a, d) + .2, Math.max(a, d) + .74);
  }
}

export function yotsuyaBollard(o: StreetOut, over: (x: number, z: number) => number, stops: number[]) {
  // Join to the top and width of the tunnel divider, leaving a
  // narrow construction joint at the start of the raised kerb.
  const deck = splitGrade(over);
  const pad = (i: number, h = 0): V3 => {
    const [x, z] = footing[i];
    return [x, deck(x, z) + h, z];
  };
  o.low.quad(pad(0), pad(1), pad(2), pad(3), grey);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    o.low.quad(pad(i, -.48), pad(j, -.48), pad(j), pad(i), grey);
  }
  splitStops(stops, over, false);

  const g = o.low, n = o.fine ? 18 : 12, f = splitAxis, s = -.25 * f;
  const x = markerAt[0] / 100, z = markerAt[1] / 100, floor = over(x, z);
  const lens = (depth: number, h: number, r: number, colour: Paint) =>
    disc(g, x + f * depth, floor + h, z + s * depth, f, s, r, n, colour);
  g.box(x, z, floor - .045, floor + .084, .36, .31, s, -f, grey);
  rounded(g, x, z, floor + .08, floor + 1.093, .312, .25, s, -f, .032, yellow, .028);
  for (const h of [.526, .84]) {
    bar(g, [x + f * .119, floor + h, z + s * .119], [x + f * .151, floor + h, z + s * .151],
      .122, .115, n, dark);
    lens(.151, h, .115, dark);
    lens(.154, h, .094, h > .7 ? maroon : amber);
  }
  o.posts.push(x, z, .192, 1.1);
  if (o.fine) {
    for (const side of [-1, 1]) {
      for (const h of [.175, .346]) {
        g.box(x + side * s * .156, z - side * f * .156, floor + h, floor + h + .075, .005, .163, s, -f, white);
      }
      for (const h of [.093, .283]) {
        const r = side * .113;
        disc(g, x + r * s + .128 * f, floor + h + .06, z - r * f + .128 * s, f, s, .012, 6, zinc);
      }
    }
    g.box(x - f * .127, z - s * .127, floor + .26, floor + .893, .204, .009, s, -f, iron);
    g.box(x - f * .131, z - s * .131, floor + .27, floor + .88, .189, .007, s, -f, yellow);
  }

  // The U-turn plate is in front of the pole, with a narrow backing
  // panel. An original stroke drawing, in metres from the plate centre.
  const a = signalAt[0] / 100, b = signalAt[1] / 100, y = over(a, b), centre = y + 3.8;
  const point = (u: number, v: number, depth: number): V3 =>
    [a + s * u + f * depth, centre + v, b - f * u + s * depth];
  for (const h of [3.37, 3.79]) {
    g.tube(a, b, y + h - .042, y + h + .042, .098, .098, 10, zinc);
    g.box(a + .105 * f, b + .105 * s, y + h - .036, y + h + .036, .265, .114, s, -f, iron, 63);
  }
  g.box(a + .17 * f, b + .17 * s, centre - .546, centre - .309, .604, .032, s, -f, white, 63);
  const rim = o.fine ? 32 : 20;
  bar(g, point(0, 0, .151), point(0, 0, .187), .30, .30, rim, zinc);
  disc(g, ...point(0, 0, .151), -f, -s, .30, rim, zinc);
  disc(g, ...point(0, 0, .187), f, s, .30, rim, white);
  disc(g, ...point(0, 0, .190), f, s, .289, rim, red);
  disc(g, ...point(0, 0, .194), f, s, .231, rim, white);
  const stroke = (u: number, v: number, k: number, h: number, width: number, d: number, colour: Paint) => {
    const m = width / (2 * Math.hypot(k - u, h - v)), l = (v - h) * m, t = (k - u) * m;
    g.quad(point(u - l, v - t, d), point(k - l, h - t, d), point(k + l, h + t, d), point(u + l, v + t, d), colour);
  };
  stroke(-.096, -.155, -.096, .052, .05, .197, blue);
  stroke(.096, .052, .096, -.056, .05, .197, blue);
  const m = o.fine ? 10 : 6;
  const arc = (t: number, r: number) => point(r * Math.cos(t), .052 + r * Math.sin(t), .197);
  for (let i = 0; i < m; i++) {
    const t = i * Math.PI / m, w = (i + 1) * Math.PI / m;
    g.quad(arc(t, .121), arc(w, .121), arc(w, .071), arc(t, .071), blue);
  }
  g.tri(point(.023, -.055, .2), point(.096, -.155, .2), point(.169, -.055, .2), blue);
  stroke(-.183, .183, .183, -.183, .05, .204, red);
  if (o.fine) {
    // ここまで, four hand-drawn 10 cm letters below the disk.
    const pen = (offset: number, ...p: number[]) => {
      for (let i = 2; i < p.length; i += 2)
        stroke(offset + p[i - 2] * .01, -.427 + p[i - 1] * .01,
          offset + p[i] * .01, -.427 + p[i + 1] * .01, .012, .189, dark);
    };
    for (const u of [-.21, -.074]) {
      pen(u, -4, 4, 4, 4, 1, 2);
      pen(u, -3, -.5, -4, -2.5, -3, -4, 2, -4.6, 5, -4);
    }
    pen(.06, -5, 3.5, 5, 4);
    pen(.06, -4, 1, 4, 1.5);
    pen(.06, 1, 6, 1, -4, -1, -5.5, -4, -5, -4, -3, -2, -2, 1, -2.5, 5, -5);
    pen(.201, -5, 3, 5, 4.5, 1, 3, -2, 0, -2, -3, 0, -4.5, 4, -5.3);
    pen(.201, 2, 1.5, 3.2, -.6);
    pen(.201, 4, 2.3, 5.2, .2);
  }
  // A cable cover above the arm and a small cap on the extension.
  g.tube(a, b, y + 6.26, y + 7.07, .049, .038, 10, zinc);
  g.tube(a, b, y + 7.04, y + 7.14, .045, .04, 10, iron);
}
