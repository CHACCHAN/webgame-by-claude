// The north side of 靖国通り just east of the railway. The long, red
// rooftop box is a building in the roof survey. The others are not.
// Measurements and viewing positions: docs/realism/yasukuni/README.md.
import type { Building } from './format';
import { FRONT, HAS } from './fronts';
import { pack565, type HouseOut } from './houses';
import { paint, STUFF, type Paint, type V3 } from './mesh';
import { Plane, glow } from './shops';
import { signCell, type Region } from './signs';

type Front = 'arcade' | 'lift' | 'club' | 'live' | 'song' | 'exchange';
interface Lot { front: Front; x: number; z: number; height: number; faces: readonly number[] }
const SHOPS: Lot[] = [
  { front: 'arcade', x: -84598, z: 66393, height: 404, faces: [0, 3, 4, 5] },
  { front: 'lift', x: -82137, z: 65962, height: 408, faces: [1] },
  { front: 'club', x: -81813, z: 67773, height: 376, faces: [0] },
  { front: 'live', x: -80109, z: 68206, height: 319, faces: [0, 1] },
  { front: 'song', x: -79989, z: 68242, height: 306, faces: [3] },
  { front: 'exchange', x: -75556, z: 69541, height: 349, faces: [0, 1, 2, 7, 8] },
];

/** Match the survey in cm. A different map or footprint gets the ordinary signs. */
export function yasukuniLot(corner: HouseOut['corner'], b: Building) {
  if (!corner || corner[1] !== 640 || (corner[0] !== -896 && corner[0] !== -768)) return;
  const x = 100 * corner[0] + b.ring[0], z = 100 * corner[1] + b.ring[1];
  return SHOPS.find((a) => x === a.x && z === a.z && b.height === a.height && a.faces.every((i) => i < b.walls.length)
    && (a.front !== 'arcade' || b.roofs.some((r) => r.y.length === 1 && r.y[0] === 530)));
}

/** Display the arcade roof as a steel sign with open air below. Neither
 * the survey used for collisions nor its roof data is mutated. */
export function arcadeDeck(b: Building): Building {
  return { ...b, roofs: b.roofs.map((r) => r.y.length === 1 && r.y[0] === 530 ? { ...r, y: [316] } : r) };
}

const STEEL = paint('#58646f', STUFF.metal), DARK = paint('#25343f', STUFF.paint);
const BRIGHT = paint('#bac4c4', STUFF.metal), SHADE = paint('#162331', STUFF.paint);
const SNOW = paint('#f7f4db', STUFF.board), WHITE = paint('#fcfcfc', STUFF.board);
const SCARLET = paint('#b00208', STUFF.board), YELLOW = paint('#f8c31f', STUFF.board);
const LIME = paint('#1a8708', STUFF.board), WINE = paint('#960634', STUFF.board);
const SEAM = paint('#941317', STUFF.board);
const lamps = (o: HouseOut) => o.street?.tall ?? o.solids;
const flat = (f: Plane) => new Plane(f.ax, f.az, f.bx, f.bz, 0, f.L);
const face = (x: number, z: number, a: number, c: number) => new Plane(a, c, x, z, 0, Math.hypot(a - x, c - z));

/** Slender openwork uses the town's camera-facing ribbons. Round bolts
 * are too small here. The thicker posts use solid metal. */
function truss(o: HouseOut, f: Plane, lo: number, hi: number, n: number, back: number) {
  const depth = -.21, width = f.L - .46;
  for (const middle of [depth, back]) {
    for (let i = 0; i <= n; i++) {
      const u = .23 + width * i / n;
      f.box(o.solids, u - .073, u + .073, lo, hi, middle - .075, middle + .075, STEEL, 15);
      if (i === n) continue;
      const v = u + width / n;
      o.street?.wires.line([f.p(u, lo, middle), f.p(v, hi, middle)], .043);
      o.street?.wires.line([f.p(v, lo, middle), f.p(u, hi, middle)], .043);
    }
    f.box(o.solids, .06, f.L - .06, hi - .18, hi, middle - .14, middle + .14, STEEL, 47);
  }
}

function lampsOver(o: HouseOut, f: Plane, a: number, b: number, top: number, depth: number) {
  const n = Math.max(2, Math.round((b - a) / 1.43));
  for (let i = 0; i < n; i++) {
    const x = a + (i + .5) * (b - a) / n;
    f.box(o.solids, x - .038, x + .038, top + .05, top + .116, depth - .29, depth + .64, DARK, 63);
    f.box(o.solids, x - .045, x + .045, top - .14, top + .05, depth - .29, depth - .2, STEEL, 15);
    f.box(o.solids, x - .195, x + .195, top + .022, top + .173, depth + .52, depth + .8, STEEL, 31);
    f.box(lamps(o), x - .165, x + .165, top - .049, top + .022, depth + .54, depth + .78, WHITE, 47);
  }
}

/** Front-lit prints on metal cassettes. Light is stored for the existing
 * street reflection, with zero extra power on the distant road. */
function poster(o: HouseOut, f: Plane, group: Region, cell: number, a: number, b: number,
  lo: number, hi: number, depth: number, light: number, lamps = false) {
  const ad = signCell(group, cell);
  f.box(o.solids, a, b, lo, hi, depth - .34, depth - .06, STEEL, 63);
  f.board(o.walls, group, cell, a + .068, b - .068, lo + .068, hi - .068, depth, light,
    { seed: 516 + 97 * cell, wear: .19 });
  glow(o.glows, f, (a + b) / 2, (b - a) / 2, (lo + hi) / 2, depth, ad.mean, 0, (hi - lo) / 2, 1.8 * light);
  if (lamps) lampsOver(o, f, a, b, hi, depth - .1);
}

// Point sequences in a square with its origin at the bottom left.
// Give the returns their own shadow. No extra atlas or typeface.
type Letter = readonly (readonly number[])[];
const words: Record<string, Letter> = {
  G: [[85, 79, 74, 91, 26, 91, 12, 77, 12, 23, 26, 9, 84, 9, 84, 46, 52, 46]],
  A: [[9, 6, 43, 91, 57, 91, 91, 6], [27, 34, 73, 34]],
  M: [[11, 4, 11, 89, 18, 89, 50, 41, 82, 89, 89, 89, 89, 4]],
  E: [[89, 91, 16, 91, 16, 9, 89, 9], [17, 51, 76, 51]],
  L: [[17, 97, 17, 10, 89, 10]],
  I: [[50, 91, 50, 9], [16, 91, 84, 91], [16, 9, 84, 9]],
  T: [[8, 91, 92, 91], [50, 91, 50, 7]],
  V: [[10, 95, 43, 10, 57, 10, 90, 95]],
  '質': [[9, 57, 17, 73, 18, 90, 44, 94], [18, 77, 45, 77], [34, 77, 34, 59], [53, 57, 61, 73, 62, 90, 90, 94], [62, 77, 94, 77], [80, 77, 80, 59],
    [20, 22, 20, 51, 81, 51, 81, 22, 20, 22], [20, 32, 81, 32], [20, 42, 81, 42], [8, 4, 39, 16], [61, 16, 92, 4]],
  'ギ': [[11, 64, 78, 70], [7, 31, 92, 39], [37, 92, 55, 4], [69, 95, 74, 83], [86, 97, 91, 85]],
  'ン': [[14, 85, 43, 65], [13, 13, 45, 23, 68, 40, 87, 73]],
  'ガ': [[10, 65, 82, 65, 77, 20, 72, 12, 53, 14], [46, 91, 40, 54, 31, 31, 12, 13], [67, 95, 72, 82], [85, 97, 90, 84]],
  '2': [[12, 73, 26, 91, 71, 91, 87, 77, 87, 62, 15, 22, 15, 9, 89, 9]],
  '4': [[68, 6, 68, 92, 59, 92, 9, 38, 9, 30, 93, 30]],
  h: [[19, 96, 19, 3], [22, 54, 43, 66, 65, 66, 81, 56, 81, 3]],
};
// Also used at the 新宿三丁目 junction.
export { label as raisedLabel };
function label(o: HouseOut, f: Plane, text: string, centre: number, width: number, mid: number, height: number,
  depth: number, colour: Paint, depthScale = 1, weight = 1) {
  const bay = width / text.length, wire = Math.min(height * .097, bay * .095) * (text === '質' ? .4 : weight);
  for (let i = 0; i < text.length; i++) {
    const x0 = centre + bay * (i - text.length / 2);
    const letter = words[text[i]];
    for (const [j, path] of letter.entries()) {
      const w = path.length === 4 && Math.abs(path[1] - path[3]) < 15 && Math.abs(path[0] - path[2]) < 10 ? wire * .56 : wire;
      const rise = depth + depthScale * .175 + depthScale * .025 * j;
      for (let k = 2; k < path.length; k += 2) {
        const x = x0 + bay * path[k - 2] / 100, y = mid + height * (path[k - 1] - 50) / 100;
        const dx = (path[k] - path[k - 2]) * bay / 100, dy = (path[k + 1] - path[k - 1]) * height / 100;
        const length = Math.hypot(dx, dy), nx = -w * dy / length, ny = w * dx / length;
        // Successive straight lengths meet at a mitre in the face of the letter.
        const join = (at: number): [number, number] => {
          if (at < 0 || at + 3 >= path.length) return [nx, ny];
          const a = (path[at + 2] - path[at]) * bay, b = (path[at + 3] - path[at + 1]) * height;
          const u = Math.hypot(a, b);
          const scale = 1 / Math.max(.48, 1 + (a * dx + b * dy) / (u * length));
          return [(nx - b * w / u) * scale, (ny + a * w / u) * scale];
        };
        const [sx, sy] = join(k - 4), [ex, ey] = join(k);
        const corners = [[x - sx, y - sy], [x + dx - ex, y + dy - ey], [x + dx + ex, y + dy + ey], [x + sx, y + sy]];
        const top = corners.map(([u, v]) => f.p(u, v, rise));
        lamps(o).quad(top[0], top[1], top[2], top[3], colour);
        if (!o.street) continue;
        for (const m of [0, 1, 2, 3]) {
          if ((m === 3 && k !== 2) || (m === 1 && k !== path.length - 2)) continue;
          const n = (m + 1) % 4;
          o.solids.quad(top[n], top[m], f.p(corners[m][0], corners[m][1], depth), f.p(corners[n][0], corners[n][1], depth), DARK);
        }
      }
    }
  }
}

/** Secondary glazing supported by a frame just clear of the existing
 * wall. The standard curtain-wall shader supplies the occupied floors. */
function glazing(o: HouseOut, f: Plane, a: number, b: number, lo: number, hi: number,
  d: number, n: number, floors: number, tone: string) {
  f.box(o.solids, a, b, lo, hi, -.41, d - .06, DARK);
  o.walls.add(f.x(b, d), f.z(b, d), f.x(a, d), f.z(a, d), lo, hi, hi, lo - 3.4, 0, b - a,
    { front: FRONT.curtain, seed: 541 + floors * 12 + n, bays: n, storeys: floors + 1, ground: 3.4,
      storey: (hi - lo) / floors, has: HAS.lively, colour: pack565(tone), age: 2 });
  for (let i = 0; i <= n; i++) {
    const u = a + i * (b - a) / n;
    f.box(o.solids, u - .06, u + .06, lo, hi, d - .067, d + .16, STEEL, 11);
  }
  for (let i = 0; i <= floors; i++) {
    const y = lo + i * (hi - lo) / floors;
    f.box(o.solids, a - .07, b + .07, y - .09, y + .09, d - .025, d + .081, DARK, 56);
  }
}

function rim(o: HouseOut, f: Plane, lo: number, hi: number, d: number) {
  for (const x of [.065, f.L - .065]) f.box(lamps(o), x - .065, x + .065, lo, hi, d, d + .093, SNOW, 11);
  for (const y of [lo + .06, hi - .06]) f.box(lamps(o), .13, f.L - .13, y - .06, y + .06, d, d + .09, SNOW, 56);
}

/** The sign stands on a short trestle. Its frame goes round all four
 * sides and lamps project over the two faces seen from the railway. */
function cube(o: HouseOut, f: Plane, top: number, lo: number, hi: number, deep: number, inset: number) {
  const width = f.L - 2 * inset;
  const edge = (u: number, d: number): [number, number] => [f.x(inset + u, d - inset), f.z(inset + u, d - inset)];
  const a = edge(0, 0), b = edge(width, 0), c = edge(0, -deep), d = edge(width, -deep);
  const front = face(...a, ...b), west = face(...c, ...a), east = face(...b, ...d), back = face(...d, ...c);
  if (o.street) truss(o, front, top - .04, lo, Math.round(width / 2), .22 - deep);
  else front.box(o.solids, .15, width - .15, top, lo, .22 - deep, -.22, DARK, 15);
  front.box(o.solids, 0, width, lo, hi, -deep, 0, STEEL, 63);
  if (o.street) for (const side of [front, west, east, back]) {
    for (const y of [lo, hi]) side.box(o.solids, 0, side.L, y - .113, y + .113, -.14, .24, BRIGHT, 59);
  }
  return { front, west, east, back };
}

/** The western long side faces the railway. At its southern end the
 * survey chamfers the base, but the illuminated face spans the corner. */
function arcade(o: HouseOut, planes?: Plane[]) {
  // Corners from the 85.4 m roof polygon, local to tile (-896,640).
  const a = [55.43, 28.89] as const, b = [60.93, 11.17] as const;
  const c = [68.24, 13.44] as const, d = [62.04, 33.43] as const;
  const west = face(...b, ...a), south = face(...a, ...d), east = face(...d, ...c), north = face(...c, ...b);
  const lo = 67.12, hi = 85.4;
  if (planes) truss(o, west, 63.98, lo, 6, -6.94);
  else for (const u of [.23, west.L - .23]) west.box(o.solids, u - .12, u + .12, 64, lo, -6.99, -.17, STEEL, 15);
  for (const f of [west, south, east, north]) {
    f.box(o.solids, 0, f.L, lo, hi, -.235, 0, STEEL, 15);
    if (planes) for (const y of [lo + .16, 73, 79.4, hi - .18]) {
      f.box(o.solids, .02, f.L - .02, y - .1, y + .1, -.44, -.22, DARK, 52);
    }
    if (f === west || f === south) {
      const width = f.L;
      f.box(lamps(o), 0, width, lo, hi, -.05, .047, SCARLET, 56);
      // The red lacquer is broken into vertical strips, the lights
      // along the return sit ahead of those seams.
      const count = Math.round(width / 1.18);
      if (planes) for (let k = 1; k < count; k++) {
        const u = k * width / count;
        f.box(lamps(o), u - .024, u + .024, lo + .13, hi - .13, .046, .113, SEAM, 8);
      }
      if (planes) rim(o, f, lo, hi, .05);
      label(o, f, 'GAME', width / 2, width * .91, 81.12, 3.45, .09, YELLOW);
      label(o, f, 'ギンガ', width / 2, width * .91, 76.45, 4.18, .09, WHITE);
      label(o, f, '24h', width / 2, width * .63, 70.48, 2.41, .09, SNOW);
      glow(o.glows, f, width / 2, width / 2, (lo + hi) / 2, .08, [.89, .16, .11], 0, (hi - lo) / 2, 1.1);
    } else if (planes) {
      // From the east, the back carries the arcade's rocket and name.
      poster(o, f, f === east ? 'O' : 'G', f === east ? 0 : 4, .18, f.L - .18, lo + .22, hi - .19, .23, .76);
    }
  }
  const p = (xz: readonly number[], y: number): V3 => [xz[0], y, xz[1]];
  o.solids.quad(p(a, hi), p(d, hi), p(c, hi), p(b, hi), STEEL);
  o.solids.quad(p(a, lo), p(b, lo), p(c, lo), p(d, lo), DARK);

  if (!planes) return;
  // Two rows of illustrated panels on both sides of the diagonal bay.
  const side = planes[0], front = planes[5], stair = planes[3];
  const ledge = paint('#a8b8bd', STUFF.metal);
  for (const f of [side, front]) {
    f.box(o.solids, .01, f.L - .01, 37.31, 64.3, -.18, .25, SHADE);
    for (const y of [37.49, 47.18, 64.32]) {
      f.box(o.solids, -.02, f.L + .06, y - .14, y + .11, .06, 1.01, ledge);
    }
    const n = Math.round(f.L / 3.2);
    for (let i = 0; i <= n; i++) {
      const u = i * (f.L - .22) / n + .11;
      f.box(o.solids, u - .056, u + .056, 37.6, 64.2, .22, .69, STEEL, 11);
    }
  }
  poster(o, front, 'G', 4, .11, front.L - .07, 47.53, 63.98, .93, .39, true);
  poster(o, front, 'O', 7, .11, front.L - .07, 37.73, 46.86, .85, 1.02);
  poster(o, side, 'L', 14, .24, 14.66, 47.53, 63.98, .93, .95, true);
  poster(o, side, 'G', 1, 14.82, side.L - .12, 47.53, 63.98, .94, .85, true);
  poster(o, side, 'L', 6, .23, side.L - .12, 37.73, 46.86, .85, .79);
  glazing(o, stair, .13, stair.L - .12, 37.46, 64.14, .49, 4, 8, '#395e78');
  // A narrow blade separates the glazing from the next building.
  stair.box(lamps(o), stair.L - 1.18, stair.L - .04, 37.41, 63.93, .58, 1.09, SCARLET);
  for (const [i, text] of ['ギンガ', 'GAME', 'ギンガ', 'GAME'].entries()) {
    const y = 62.13 - 6.39 * i;
    for (const [j, letter] of [...text].entries()) {
      label(o, stair, letter, stair.L - .61, .91, y - j * 1.53, 1.24, 1.08, i % 2 ? YELLOW : SNOW);
    }
  }
}

function lift(o: HouseOut, f: Plane) {
  // The blue-grey pilasters return onto the front at the top storey.
  const stone = paint('#98b3c1', STUFF.paint), blue = paint('#327192', STUFF.metal);
  glazing(o, f, .11, f.L - .11, 37.45, 73.11, .37, 4, 11, '#2d5369');
  // The external shaft has translucent spandrels and a narrow shaft
  // to the left. The office strip beside it stays open on each storey.
  const cyan = paint('#1a405f', STUFF.board), darkBlue = paint('#071d34', STUFF.board);
  for (let i = 0; i < 11; i++) {
    const y = 37.45 + i * (73.11 - 37.45) / 11;
    f.box(lamps(o), .61, 2.43, y + .1, y + 3.21, .38, .423, i === 0 || i === 8 ? cyan : darkBlue, 8);
    f.box(lamps(o), 2.47, f.L - .62, y + .1, y + 1.71, .38, .423, darkBlue, 8);
    f.box(lamps(o), 2.47, f.L - .62, y + 2.9, y + 3.21, .38, .423, darkBlue, 8);
  }
  for (const right of [false, true]) {
    const x = (u: number) => right ? f.L - u : u;
    const a = Math.min(x(0), x(.62)), b = Math.max(x(0), x(.62));
    f.box(o.solids, a, b, 37.45, 69.88, -.22, .72, stone);
    f.box(lamps(o), a + .02, b - .02, 37.45, 69.88, .71, .76, cyan, 8);
    f.box(o.solids, a + .26, b - .26, 37.45, 69.88, .71, .83, blue);
    const c = [f.p(x(0), 69.86, .72), f.p(x(.62), 69.86, .72), f.p(x(1.49), 72.82, .72), f.p(x(.66), 72.82, .72)];
    if (right) c.reverse();
    o.solids.quad(c[0], c[1], c[2], c[3], stone);
  }
  f.box(o.solids, .62, f.L - .62, 72.71, 73.3, -.15, .74, stone);
  f.box(o.solids, 2.36, 2.68, 37.48, 72.81, .37, .62, stone);
  f.box(lamps(o), 2.4, 2.64, 37.48, 72.81, .59, .68, cyan, 8);

  // Behind the arcade, a tall bare hoarding. Sky shows through the
  // rails on all four sides. No painted surface or source of light.
  const lo = 73.13, hi = 82.87, deep = 6.32;
  const front = face(f.x(.21, -.2), f.z(.21, -.2), f.x(f.L - .21, -.2), f.z(f.L - .21, -.2));
  front.box(o.solids, .12, .35, 70.35, lo, -.34, -.11, STEEL, 15);
  truss(o, front, lo, hi, 3, -deep);
  for (let i = 0; i <= 11; i++) {
    const y = lo + .19 + i * (hi - lo - .24) / 11;
    for (const d of [-.21, -deep]) {
      front.box(o.solids, .14, front.L - .14, y - .044, y + .044, d - .102, d + .102, STEEL, 15);
    }
    for (const u of [.21, front.L - .21]) {
      front.box(o.solids, u - .095, u + .095, y - .048, y + .048, -deep, -.21, DARK, 51);
      if (i % 3 !== 0) continue;
      const high = Math.min(hi, y + 2.59);
      o.street?.wires.line([front.p(u, y, -.21), front.p(u, high, -deep)], .042);
      o.street?.wires.line([front.p(u, y, -deep), front.p(u, high, -.21)], .042);
    }
  }
}

function club(o: HouseOut, f: Plane) {
  const lo = 37.45, hi = 70.62;
  glazing(o, f, .11, f.L - .11, lo, hi, .36, 5, 9, '#253542');
  for (let i = 0; i <= 5; i++) {
    const u = .11 + i * (f.L - .22) / 5;
    f.box(o.solids, u - .066, u + .066, lo, hi + 1.32, .5, .8, SHADE, 59);
  }
  f.box(o.solids, 0, f.L, hi - .13, hi + .08, -.46, .82, DARK);
  for (let i = 0; i <= 2; i++) {
    const y = hi + .38 + .44 * i;
    f.box(o.solids, .14, f.L - .14, y, y + .051, .44, .57, STEEL, 60);
  }
  // A different use on each letting. Set the illuminated strips just
  // below the window heads so the uprights pass in front of the glass.
  const tubes = [paint('#d2a260', STUFF.board), paint('#4982a7', STUFF.board), paint('#8351ba', STUFF.board)];
  for (const i of [1, 2, 4, 5, 8]) {
    const y = lo + (i + .9) * (hi - lo) / 9;
    f.box(lamps(o), .2, f.L - .23, y - .05, y + .05, .37, .42, tubes[i % 3], 8);
  }
  poster(o, f, 'L', 3, .26, f.L - .26, 40.6, 43.38, .99, .78);
  poster(o, f, 'L', 7, .26, f.L - .26, 51.9, 53.24, .99, .85);
}

function liveSign(o: HouseOut, f: Plane) {
  const { front, west, east } = cube(o, f, 62, 63.52, 75.84, 10.24, .19);
  for (const p of [front, west]) {
    p.box(lamps(o), 0, p.L, 63.66, 75.71, -.05, .077, LIME);
    p.box(lamps(o), .09, p.L - .09, 63.76, 65.27, .07, .147, WHITE);
    if (o.street) rim(o, p, 63.67, 75.78, .12);
    if (p === west) {
      label(o, p, 'LIVE', p.L / 2, p.L - .93, 71.97, 4.65, .12, WHITE);
      label(o, p, '24h', p.L / 2, p.L * .63, 67.54, 2.48, .12, SNOW);
    } else {
      label(o, p, 'LI', p.L / 2, p.L - .82, 72.87, 3.93, .12, WHITE);
      label(o, p, 'VE', p.L / 2, p.L - .82, 68.02, 3.93, .12, WHITE);
    }
    if (o.street) lampsOver(o, p, .19, p.L - .16, 75.94, .11);
    glow(o.glows, p, p.L / 2, p.L / 2, 69.69, .22, [.29, .73, .15], 0, 6.02, 1.1);
  }
  if (o.street) poster(o, east, 'L', 2, .28, east.L - .28, 64.03, 75.22, .29, .78);
}

/** By the first lantern gate the wall turns from a stack of notices to
 * an amber screen: the curved bands are painted over narrow flutes. */
function live(o: HouseOut, planes: Plane[]) {
  const f = planes[0], side = planes[1];
  liveSign(o, f);
  glazing(o, f, .17, f.L - .17, 37.42, 62.06, .32, 5, 6, '#375254');
  poster(o, f, 'L', 11, .35, f.L - .35, 38.18, 41.66, .73, .84);
  poster(o, f, 'L', 5, .35, f.L - .35, 46.76, 49.79, .73, .85);
  poster(o, f, 'L', 8, .35, f.L - .35, 57.91, 60.76, .73, .7);
  poster(o, f, 'G', 6, .22, 1.21, 41.85, 46.54, 1.07, .96);
  poster(o, f, 'G', 2, 5.09, 6.16, 50.07, 56.67, 1.08, .83);
  for (const p of [f, side]) for (const y of [60.91, 61.88]) {
    p.box(o.solids, p === side ? 6.87 : 0, p.L + .26, y - .08, y + .19, -.24, .72, BRIGHT);
  }
  const a = 7.12, b = side.L + .23;
  glazing(o, side, a, side.L - .12, 37.27, 61.83, .24, 9, 6, '#474238');
  const amber = ['#54200a', '#702909', '#783009', '#643015'].map((tone) => paint(tone, STUFF.board));
  for (let i = 0; i < 18; i++) {
    const u = a + i * (b - a) / 18, v = a + (i + 1) * (b - a) / 18;
    side.box(lamps(o), u, v - .049, 37.23, 58.65, .31, .46, amber[i % 4], 11);
    if (i % 2 === 0) side.box(o.solids, u - .055, u + .055, 37.16, 60.89, .41, .57, SHADE, 11);
    // As the ribs reach the corner they sweep down and become the
    // horizontal shadow at each landing.
    for (let k = 0; k < 9; k++) {
      const y = (x: number) => 38.2 + k * 1.96 + 4.77 * Math.exp(-(x - a) / 3.87);
      o.solids.quad(side.p(u, y(u), .534), side.p(v, y(v), .534),
        side.p(v, y(v) + .175, .534), side.p(u, y(u) + .175, .534), SHADE);
    }
  }
  poster(o, side, 'G', 0, b - 1.19, b - .19, 44.62, 54.59, .93, .79);
}

function song(o: HouseOut, f: Plane) {
  const { west, front, east } = cube(o, f, 62.5, 63.78, 75.48, 5.31, .24);
  front.box(lamps(o), .11, front.L - .11, 63.93, 75.33, -.09, .093, WINE);
  front.box(lamps(o), .11, front.L - .11, 71.86, 75.33, .08, .17, SNOW);
  // Three staggered bars for the song list.
  for (let i = 0; i < 3; i++) {
    const c = front.L / 2 + (i - 1) * 1.16;
    front.box(lamps(o), c - .39, c + .39, 72.28, 73.21 + .72 * i, .16, .32, WINE);
  }
  poster(o, front, 'L', 2, .28, front.L - .28, 67.46, 71.75, .32, .9);
  label(o, front, '24h', front.L / 2, 4.32, 65.68, 1.85, .13, WHITE);
  for (const p of [west, east]) poster(o, p, 'G', 0, .18, p.L - .18, 64.19, 75.14, .23, .72);
  lampsOver(o, front, .16, front.L - .16, 75.57, .11);
  glazing(o, f, .14, f.L - .14, 37.42, 62.43, .39, 4, 7, '#352940');
  for (const [i, id] of [3, 9, 4, 10].entries()) {
    const y = 38.07 + i * 6.92;
    poster(o, f, 'L', id, .32, f.L - .32, y, y + 2.34, .87, .8 + .15 * (i % 2));
  }
}

function exchange(o: HouseOut, planes: Plane[]) {
  const f = planes[7], side = planes[2];
  const { front, west, east, back } = cube(o, f, 65.9, 67.15, 79.08, 7.24, .25);
  poster(o, front, 'L', 1, .09, front.L - .09, 70.13, 78.85, .32, 1, true);
  poster(o, front, 'O', 5, .09, front.L - .09, 67.33, 70.09, .33, .84);
  for (const p of [west, east]) poster(o, p, 'O', 1, .08, p.L - .08, 67.39, 78.86, .32, .95, true);
  poster(o, back, 'L', 1, .32, back.L - .32, 68.87, 77.38, .34, .68);
  for (const p of [side, f]) {
    glazing(o, p, .12, p.L - .12, 37.23, 65.86, .59, p === f ? 7 : 8, 8, '#63767e');
    // A band of silver below each window wraps around the chamfer.
    for (let i = 0; i <= 8; i++) {
      const y = 37.4 + 3.537 * i;
      p.box(o.solids, 0, p.L, y - .17, y + .21, .05, .82, BRIGHT);
    }
  }
  for (const p of [planes[8], planes[0], planes[1]]) {
    p.box(o.solids, -.13, p.L + .13, 37.11, 65.97, -.26, .62, SHADE);
    for (let i = 0; i <= 8; i++) {
      const y = 37.4 + 3.537 * i;
      p.box(o.solids, -.18, p.L + .18, y - .17, y + .21, .31, .81, BRIGHT);
    }
  }
  for (const u of [1.14, f.L - 1.14]) f.box(o.solids, u, u + .35, 37.19, 65.93, .33, .91, BRIGHT);
  poster(o, f, 'L', 1, 1.76, f.L - 1.29, 49.08, 52.45, 1.02, .86);
  poster(o, side, 'G', 3, side.L - 4.76, side.L - .12, 42.66, 53.94, 1.06, 1.02);
  poster(o, side, 'L', 7, 1.28, 10.81, 52.81, 56.08, 1.06, .83);
}

export function addYasukuni(o: HouseOut, front: Front, planes: Plane[]) {
  const p = planes.map(flat);
  switch (front) {
    case 'arcade': return arcade(o, p);
    case 'lift': return lift(o, p[1]);
    case 'club': return club(o, p[0]);
    case 'live': return live(o, p);
    case 'song': return song(o, p[3]);
    case 'exchange': return exchange(o, p);
  }
}

/** Far sheets carry neither the poster atlas nor the street mesh.
 * Keep the illuminated silhouettes, broad bands and raised lettering.
 * The sheet mask switches to the complete building at the same point
 * as its neighbours; no camera-dependent offset is needed. */
export function distantSigns(o: HouseOut, kind: Front, P: number[]) {
  const side = (i: number) => {
    const a = i * 2, b = (a + 2) % P.length;
    return face(P[b], P[b + 1], P[a], P[a + 1]);
  };
  if (kind === 'arcade') {
    arcade(o);
    const f = side(5);
    // Broad areas of reflected blue and purple below the light box.
    const purple = paint('#271858', STUFF.board);
    f.box(o.solids, .06, f.L - .1, 37.76, 64.1, .11, .65, purple);
    f.box(o.solids, .18, f.L - .2, 46.76, 47.41, .64, .89, BRIGHT);
    f.box(o.solids, .61, f.L - .61, 53.53, 54.73, .64, .89, WHITE, 8);
    return;
  }
  if (kind === 'live') liveSign(o, side(0));
  if (kind === 'song') {
    const { front } = cube(o, side(3), 62.5, 63.78, 75.48, 5.31, .24);
    front.box(o.solids, .11, front.L - .11, 63.93, 75.33, 0, .12, WINE, 8);
    front.box(o.solids, .11, front.L - .11, 71.86, 75.33, .11, .23, SNOW, 8);
    label(o, front, '24h', front.L / 2, 4.32, 65.68, 1.85, .15, WHITE);
  }
  if (kind === 'exchange') {
    const { front, west, east, back } = cube(o, side(7), 65.9, 67.15, 79.08, 7.24, .25);
    for (const f of [front, west, east, back]) {
      const vertical = f === west || f === east;
      f.box(o.solids, .12, f.L - .12, 67.46, 78.83, 0, .32, YELLOW);
      if (vertical) label(o, f, '質', f.L / 2, 5.91, 73.08, 8.13, .29, SCARLET);
      else {
        const navy = paint('#081a52', STUFF.board);
        f.box(o.solids, .12, f.L - .12, 67.43, 70.1, .29, .45, navy, 8);
        f.box(o.solids, .77, 5.16, 72.05, 77.8, .3, .53, SCARLET, 8);
        label(o, f, '質', 2.97, 3.99, 74.98, 4.31, .49, WHITE);
        f.box(o.solids, 6.11, f.L - .71, 71.87, 73.59, .29, .43, SHADE, 8);
        f.box(o.solids, 6.11, f.L - .71, 74.6, 77.51, .29, .43, SHADE, 8);
      }
    }
  }
}
