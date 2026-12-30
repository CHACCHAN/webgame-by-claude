// 西新宿サインリング. The tall mesh already reads the town's signal
// texture. The far mesh only needs the silver circle and its outline.
import type { Tile } from './format';
import { LACK, ZINC, plate, vehicleLamps } from './furniture';
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import { bar, rounded } from './shapes';
import { RING } from './signRingPlan';
import { plateUv } from './signs';
import type { StreetOut } from './street';

const { x: X, z: Z, bottom: B, top: H, radius, mastTop, width, foot, controller } = RING;
const inner = radius - width / 2, outer = radius + width / 2;
const edge = -1408, rad = Math.PI / 180;
const alloy = paint('#bfc3c6', STUFF.metal), bright = paint('#d6d8d7', STUFF.metal);
const silver = paint('#c9cdcc', STUFF.paint), shadow = paint('#444949', STUFF.paint);
const soffit = paint('#999b99', STUFF.worn), glass = paint('#acbcb9', STUFF.glass);
const luminous: Paint = [0.74, 0.73, 0.68, STUFF.lamp];

/** A box girder with a rolled lip. Both radii hit the tile edge at x = −1408,
 * at slightly different bearings. Keep these cross sections in the far mesh. */
function girder(out: Solids, ox: number, oz: number, west: boolean, distant: boolean) {
  const n = (west ? 96 : 84) / (distant ? 2 : 1);
  // Counterclockwise about the plan, upward on the inside, downward
  // on the outside. The two edges have a different finish to the web.
  const section = (i: number) => {
    const at = (r: number, y: number): V3 => {
      const limit = Math.acos((edge - X) / r);
      const a = west ? limit + (Math.PI - limit) * 2 * i / n : limit * (2 * i / n - 1);
      return [X - ox + r * Math.cos(a), y, Z - oz + r * Math.sin(a)];
    };
    return [
      at(inner, B + 0.033), at(inner, H - 0.025), at(inner + 0.025, H),
      at(outer - 0.025, H), at(outer, H - 0.025), at(outer, B + 0.033),
      at(outer - 0.033, B), at(inner + 0.033, B),
    ];
  };
  let left = section(0);
  const finish = [silver, bright, alloy, bright, silver, shadow, soffit, shadow];
  for (let i = 1; i <= n; i++) {
    const right = section(i);
    for (let j = 0; j < left.length; j++) {
      const k = (j + 1) % left.length;
      out.quad(left[j], right[j], right[k], left[k], finish[j]);
    }
    left = right;
  }
}

function mast(out: Solids, x: number, z: number, y: number, distant: boolean) {
  if (distant) {
    out.tube(x, z, y - 0.24, H, 0.35, 0.31, 8, silver, false);
    out.tube(x, z, H - 0.1, mastTop, 0.28, 0.15, 8, alloy);
    return;
  }
  out.tube(x, z, y - 0.12, y + 0.16, foot, foot - 0.02, 24, ZINC);
  out.tube(x, z, y + 0.16, B + 0.15, 0.338, 0.292, 24, silver);
  out.tube(x, z, B - 0.09, H + 0.08, 0.314, 0.314, 24, alloy);
  out.tube(x, z, H + 0.08, mastTop, 0.278, 0.173, 18, glass);
  // Flattened cladding ribs and the dark joints of the translucent sleeves.
  for (let i = 1; i <= 8; i++) {
    const y = H + ((mastTop - H) * i) / 8, r = 0.278 - (0.105 * i) / 8;
    out.tube(x, z, y - 0.042, y, r + 0.021, r + 0.023, 18, shadow, false);
    out.tube(x, z, y, y + 0.038, r + 0.023, r + 0.014, 18, bright);
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * (i * 0.5 + 0.06), c = Math.cos(a), s = Math.sin(a);
    bar(out, [x + c * 0.28, H + 0.04, z + s * 0.28], [x + c * 0.176, mastTop, z + s * 0.176], 0.031, 0.026, 6, alloy);
  }
}

function downlights(o: StreetOut, ox: number, oz: number, over: (x: number, z: number) => number, west: boolean) {
  for (let i = 0; i < 16; i++) {
    const a = (i * 22.5 + 3.5) * rad, s = Math.sin(a), c = Math.cos(a), x = X + c * radius, z = Z + s * radius;
    if ((x < edge) !== west) continue;
    const u = x - ox, v = z - oz;
    o.tall.box(u, v, B - 0.04, B + 0.013, 0.88, 0.482, -s, c, shadow, 47);
    o.tall.box(u, v, B - 0.052, B - 0.039, 0.73, 0.35, -s, c, luminous, 47);
    // The old corner lights were 10.8 m up. A recessed lamp hangs
    // under 5 m high, so the same pool takes about 1/5 the light.
    o.lamps.push(u, B - 0.06, v, 0.61, 0.052, B - 0.06 - over(u, v));
  }
}

// Each far pair picks out the street ahead and its continuation round the
// bend. The nearer head faces traffic approaching the stop line. Each entry
// is [bearing on the circle, heading of the lens, phase, outside]. The
// bearings increase east to south. Headings use the survey's +z convention.
const heads: readonly (readonly [number, number, 0 | 1, boolean])[] = [
  [68, 175.2, 0, false], [109, 156.2, 0, false], [-62.5, 155.9, 0, true], // 東通り, from the north
  [-29.8, -79.1, 1, false], [6.3, -98.6, 1, false], [-175, -79.1, 1, true], // 北通り, from the west
  [-164, 70.3, 1, false], [-128, 52.8, 1, false], [23.5, 70.5, 1, true], // 北通り, from the east
  [-116, 11.1, 0, false], [-82, -6.4, 0, false], [95.5, 10.4, 0, true], // 東通り, from the south
];

function signals(o: StreetOut, ox: number, oz: number, west: boolean) {
  const out = o.tall;
  for (const [bearing, heading, phase, outside] of heads) {
    const a = bearing * rad, r = outside ? outer + 0.43 : inner - 0.5;
    const sx = Math.cos(a), sz = Math.sin(a), x = X + r * sx, z = Z + r * sz;
    if ((x < edge) !== west) continue;
    const s = Math.sin(heading * rad), c = Math.cos(heading * rad), h = B + 0.277;
    const to = (u: number, y: number, d: number): V3 => [x - ox + c * u + s * d, h + y, z - oz - s * u + c * d];
    // The two diagonal brackets reach back to the curved face, including
    // on the signal heads whose faces make an angle with the tangent.
    for (const u of [-0.357, 0.357]) {
      const p: V3 = [X - ox + radius * sx + c * u, h + 0.045, Z - oz + radius * sz - s * u];
      for (const side of [-0.125, 0.125]) bar(out, to(u, side, 0.04), p, 0.034, 0.039, 6, ZINC);
    }
    const [u, , v] = to(0, 0, 0.013);
    rounded(out, u, v, h - 0.207, h + 0.207, 1.18, 0.184, c, -s, 0.07, LACK.box, 0.033);
    out.box(u, v, h - 0.207, h - 0.205, 1.04, 0.11, c, -s, shadow, 32);
    vehicleLamps(out, to, s, c, controller, phase, 0.21, o.fine);
    const name = o.boards.plates[controller] ?? -1;
    if (outside && name >= 0) {
      const centre = -1.475;
      for (const k of [-0.49, 0.49]) {
        const j = centre + k;
        bar(out, to(j, 0, 0.054), [X - ox + (radius - 0.02) * sx + c * j, h, Z - oz + (radius - 0.02) * sz - s * j], 0.03, 0.038, 6, ZINC);
      }
      plate(o, x - ox, h, z - oz, s, c, centre, 0.08, 1.44, 0.356, plateUv(name));
    }
  }
}

/** A tile gets one continuous arc. Keeping the same section at the seam
 * also lets a driver see half of it through a tile which has yet to load. */
export function addSignRing(out: Solids, tile: Tile, ox: number, oz: number, over: (x: number, z: number) => number, street?: StreetOut) {
  if (oz !== 768 || (ox !== -1536 && ox !== edge)) return;
  const feet = tile.props.filter((p) => p.ring);
  if (feet.length !== 2) return;
  const west = ox < edge;
  girder(out, ox, oz, west, !street);
  for (const p of feet) {
    const x = p.x / 100, z = p.z / 100, y = over(x, z);
    mast(out, x, z, y, !street);
    street?.posts.push(x, z, foot, mastTop - y);
  }
  if (street) {
    signals(street, ox, oz, west);
    downlights(street, ox, oz, over, west);
  }
}
