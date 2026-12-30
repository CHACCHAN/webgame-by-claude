// The park side of the Yotsuya 4-chome crossing, seen from Route 20.
// Metres from the survey point: u right along the front, v into the
// bore, h over the lower (outgoing) road. See docs/realism/gyoen-tunnel.
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import type { Front } from './tunnels';

interface PortalOut {
  corner?: readonly [number, number];
  solids: Solids;
  low: Solids;
  stops: number[];
}

const stone = paint('#b7a48f', STUFF.block), side = paint('#928372', STUFF.concrete);
const shadow = paint('#645750', STUFF.concrete), lining = paint('#877e74', STUFF.tile);
const finish = paint('#cbb9a3', STUFF.concrete), iron = paint('#5b635e', STUFF.metal);
const zinc = paint('#a6a9aa', STUFF.galv), mesh = paint('#5c7264', STUFF.net);

export function addGyoenTunnel(o: PortalOut, f: Front, far: boolean) {
  const { x, z, y, dx, dz, deep, open } = f;
  if (o.corner?.[0] !== 384 || o.corner[1] !== 1408 || x !== 43.76 || z !== 4.83 || y !== 32.74 ||
    deep !== 2 || open.length !== 2 || Math.abs(dx + .99248) > .00001 || Math.abs(dz - .12241) > .00001 ||
    open[0].from !== -9.6 || open[0].to !== -1.9 || open[0].up !== .49 ||
    open[1].from !== 1.9 || open[1].to !== 9.6 || open[1].up !== 0) return false;

  const { solids: main, low } = o;
  const at = (u: number, v: number, h: number): V3 => [x - dz * u + dx * v, y + h, z + dx * u + dz * v];
  const block = (out: Solids, a: number, b: number, c: number, d: number, base: number, top: number, p: Paint, faces = 31) => {
    const [X, , Z] = at((a + b) / 2, (c + d) / 2, 0);
    out.box(X, Z, y + base, y + top, b - a, d - c, -dz, dx, p, faces);
  };
  const barrier = (a: number, b: number, c: number, d: number, base: number, top: number) => {
    if (!far) o.stops.push(x - dz * a + dx * b, z + dx * a + dz * b,
      x - dz * c + dx * d, z + dx * c + dz * d, y + base, y + top);
  };

  // A quarter round in the cast concrete, with the same narrow
  // vertical ridges going right around it as on the centre pier.
  const end = 10.88, crown = 7.96, radius = 1.08, spring = 5.39;
  const rows = far ? 4 : 6;
  function profile(i: number, stand = 0) {
    const a = Math.min(i / rows, 1) * Math.PI / 2, s = Math.sin(a), c = Math.cos(a);
    return { v: .15 - (radius + stand) * s, h: i <= rows ? spring + radius - (radius + stand) * c : crown - stand * 5, s, c };
  }
  function band(left: number, right: number, stand: number, p: Paint, shade: Paint) {
    const first = stand ? 1 : 0;
    for (let i = first; i <= rows + 1; i++) {
      const { v, h, s, c } = profile(i, stand);
      const col = i < 2 ? shade : p;
      const a = main.vertex(...at(left, v, h), -dx * s, -c, -dz * s, col);
      const b = main.vertex(...at(right, v, h), -dx * s, -c, -dz * s, col);
      if (i > first) main.index.push3(a - 2, b - 2, b), main.index.push3(a - 2, b, a);
    }
  }
  band(-end, end, 0, stone, shadow);
  const back = 3.12;
  for (const dir of [-1, 1]) for (let i = 0; i <= rows; i++) {
    const { v, h } = profile(i), { v: w, h: g } = profile(i + 1);
    const p = at(dir * end, v, h), q = at(dir * end, back, h);
    const r = at(dir * end, back, g), t = at(dir * end, w, g);
    if (dir > 0) main.quad(p, q, r, t, side);
    else main.quad(t, r, q, p, side);
  }
  block(main, -end, end, -.93, back, spring, crown, side, 0b010100);

  // Close the two soffits all the way to the existing linings.
  // The tunnel starts across a diagonal in the road. On its park
  // side it also follows a low bank over the left-hand lane.
  function soffit(left: number, right: number, distance: number, lo: number, hi: number) {
    const a = at(left, distance, lo), b = at(right, distance, hi);
    main.quad(a, b, at(right, .15, spring), at(left, .15, spring), shadow);
    main.quad(b, a, at(left, distance, spring + .01), at(right, distance, spring + .01), shadow);
  }
  soffit(-end, -1.86, 2.73, 4.14, 5.29);
  soffit(-1.86, 1.86, 2.73, 5.29, 4.85);
  // Step down before the existing ceiling, so the two surfaces
  // are never a few millimetres apart over the outgoing lanes.
  main.quad(at(1.86, 1.22, 4.85), at(end, 1.22, 4.85), at(end, .15, spring), at(1.86, .15, spring), shadow);
  block(main, 1.86, end, 1.22, 1.68, 4.85, spring, shadow, 0b100100);
  block(main, -10.86, -9.6, -.34, 3.45, -.01, spring + .18, side, 0b001111);
  block(main, 9.6, 10.86, -.59, 2.15, -.5, spring + .38, side, 0b001111);
  block(main, 9.29, 9.63, -.59, .05, -.5, spring + .38, side, 0b001110);

  // Behind the bevels the straight sides run past the start of the
  // two bores. Their ends were 0.60 m apart on the higher road.
  const nose = -.39, shoulder = 4.95;
  main.quad(at(-1.51, nose, -.5), at(1.51, nose, -.5), at(1.51, nose, shoulder), at(-1.51, nose, shoulder), stone);
  main.quad(at(-1.51, nose, shoulder), at(1.51, nose, shoulder), at(1.94, nose, spring + .2), at(-1.94, nose, spring + .2), stone);
  block(main, -1.26, 1.26, -.55, nose + .02, -.5, 1.39, side);
  for (const dir of [-1, 1]) {
    const A = at(dir * 1.51, nose, -.5), B = at(dir * 1.9, .15, -.5);
    const C = at(dir * 1.9, .15, spring + .16), D = at(dir * 1.51, nose, shoulder);
    const E = at(dir * 1.94, nose, spring + .2);
    if (dir > 0) main.quad(A, B, C, D, side), main.tri(C, E, D, side);
    else main.quad(D, C, B, A, side), main.tri(D, E, C, side);
    // Two sides, with the expanded shoulder tucked up inside the beam.
    const a = dir * 1.90;
    block(main, Math.min(a, 0), Math.max(a, 0), .15, 3.1, -.5, spring + .07, lining, dir > 0 ? 1 : 2);
  }
  block(main, -1.9, 1.9, .15, 3.1, -.5, spring + .07, shadow, 4);

  // The retaining wall already has stops at the step at the base,
  // and where the right shoulder of the lower road meets the bank.
  barrier(-10.86, -.34, -9.6, -.34, -.01, 3.99);
  barrier(-9.6, -.34, -9.36, -.48, -.01, 3.99);
  barrier(9.29, -.59, 10.86, -.59, -.5, 3.5);
  barrier(9.29, -.59, 9.29, .05, -.5, 3.5);
  barrier(9.29, .05, 9.6, .05, -.5, 3.5);
  barrier(9.6, .05, 9.6, 1.46, -.5, 3.5);
  barrier(-1.51, nose, 1.51, nose, -.5, 3.5);
  for (const dir of [-1, 1]) {
    barrier(dir * 1.51, nose, dir * 1.9, .15, -.5, 3.5);
    barrier(dir * 1.9, .15, dir * 1.9, dir < 0 ? 2.60 : 1.48, -.5, 3.5);
  }

  // Wing wall along the left side. The kerb stops short of the
  // bank, but this wall continues into the bore to cover the seam
  // between the cut, the stepped ground and the ceiling.
  const length = 12.73, edge = (s: number) => -9.36 + .028 * s;
  const wing = (s: number, r: number, h: number) => at(edge(s) + r, .28 - s, h);
  const cap = (s: number) => 1.47 + .035 * s;
  const facing = paint('#988f84', STUFF.block), tile = paint('#4a4442', STUFF.block);
  const skin = (out: Solids, a: number, b: number, r: number, h: number, k: number, p: Paint) =>
    out.quad(wing(b, r, cap(b) + h), wing(a, r, cap(a) + h), wing(a, r, cap(a) + k), wing(b, r, cap(b) + k), p);
  block(main, -9.67, -9.36, -.48, 2.64, -.04, 4.92, lining, 0b011111);
  block(main, -9.65, -9.41, -.34, 2.56, 4.88, spring + .18, side);
  skin(main, 0, length, 0, -1.9, 0, facing);
  skin(main, length, 0, -.36, -1.9, 0, side);
  main.quad(wing(0, -.36, cap(0)), wing(length, -.36, cap(length)), wing(length, 0, cap(length)), wing(0, 0, cap(0)), stone);
  main.quad(wing(length, -.36, 0), wing(length, 0, 0), wing(length, 0, cap(length)), wing(length, -.36, cap(length)), facing);
  // The bank comes to 15 cm behind the lip of the coping.
  // Leave a full tile thickness in front of it. The courses turn
  // up towards the portal where the bank climbs to roof level.
  const wall = -.104;
  for (const [a, b, A, B] of [[0, 1.44, 3.89, 3.13], [1.44, 8.12, 3.13, 3.26]]) {
    main.quad(wing(b, wall, cap(b)), wing(a, wall, cap(a)), wing(a, wall, A), wing(b, wall, B), tile);
    main.quad(wing(a, -.36, cap(a)), wing(b, -.36, cap(b)), wing(b, -.36, B), wing(a, -.36, A), tile);
    main.quad(wing(a, -.36, A), wing(b, -.36, B), wing(b, wall, B), wing(a, wall, A), side);
  }
  main.quad(wing(8.12, -.36, cap(8.12)), wing(8.12, wall, cap(8.12)), wing(8.12, wall, 3.26), wing(8.12, -.36, 3.26), side);
  barrier(edge(0), .28, edge(length), .28 - length, -.05, 2.48);
  barrier(edge(length) - .36, .28 - length, edge(0) - .36, .28, -.05, 2.48);
  barrier(edge(length), .28 - length, edge(length) - .36, .28 - length, -.05, 2.48);
  barrier(-9.36, .28, -9.36, 2.64, -.05, 3.99);
  barrier(-9.36, 2.64, -9.6, 2.64, -.05, 3.99);

  if (!far) {
    const wire = paint('#4c5556', STUFF.net);
    skin(low, 0, length, -.056, .02, .96, wire);
    skin(low, length, 0, -.056, .02, .96, wire);
    for (let i = 0; i <= 8; i++) {
      const s = .09 + i * (length - .18) / 8, u = edge(s) - .056;
      block(low, u - .036, u + .036, .25 - s, .31 - s, cap(s) - .02, cap(s) + 1, iron);
    }
    for (const h of [.01, .95]) {
      skin(low, 0, length, -.026, h, h + .046, iron);
      skin(low, length, 0, -.086, h, h + .046, iron);
      const a = cap(0) + h + .046, b = cap(length) + h + .046;
      low.quad(wing(0, -.086, a), wing(length, -.086, b), wing(length, -.026, b), wing(0, -.026, a), zinc);
    }
    skin(low, 0, length, .008, -.07, .002, finish);
    for (let h = -.1; h > -1.1; h -= .095) skin(low, 0, length, .005, h, h + .012, shadow);
    const label = paint('#ece3cf', STUFF.paint);
    // Two narrow notice boards and a red cabinet above the wire.
    const board = (s: number, w: number, base: number, top: number, p: Paint) => {
      const u = edge(s), v = .28 - s;
      block(low, u - .14, u - .085, v - w / 2, v + w / 2, base, top, iron, 0b111111);
      block(low, u - .09, u - .079, v - w / 2 + .025, v + w / 2 - .025, base + .025, top - .025, p, 1);
    };
    board(4.73, .44, 2.54, 3.32, label);
    board(2.97, .3, 2.58, 2.91, paint('#a13b29', STUFF.paint));
    board(1.31, .34, 2.05, 2.75, label);
    block(low, edge(4.73) - .085, edge(4.73) - .071, -4.59, -4.31, 3.13, 3.25, paint('#365e80', STUFF.paint), 1);
    block(low, edge(length) - .25, edge(length) - .1, -12.48, -12.44, cap(length) - .6, cap(length) - .13, label, 0b011011);
  }

  // The guard rail follows the incoming lanes, not the normal to
  // the face. Its concrete plinth holds the two roads at their own
  // levels, with galvanised rails and a dark glare screen between.
  const run = 22.61, lean = 2.35 / run;
  const road = (s: number) => .62 - Math.max(0, s - 14) * .018;
  const rail = (s: number, across: number, up: number) => at(-1.15 + lean * s + across, nose - s, road(s) + up);
  for (const [start, stop] of [[0, 14], [14, run]]) {
    main.quad(rail(start, -.42, 0), rail(stop, -.42, 0), rail(stop, .42, 0), rail(start, .42, 0), side);
    for (const d of [-1, 1]) {
      const a = d < 0 ? start : stop, b = d < 0 ? stop : start;
      main.quad(rail(a, d * .42, -1), rail(b, d * .42, -1), rail(b, d * .42, 0), rail(a, d * .42, 0), side);
      main.quad(rail(a, d * .028, .71), rail(b, d * .028, .71), rail(b, d * .028, 1.29), rail(a, d * .028, 1.29), iron);
      const curve = far ? [[.22, .36], [.22, .73]] :
        [[.12, .36], [.21, .41], [.21, .47], [.12, .55], [.21, .62], [.21, .68], [.12, .73]];
      for (let i = 1; i < curve.length; i++) {
        const [w, h] = curve[i - 1], [r, g] = curve[i];
        main.quad(rail(a, d * w, h), rail(b, d * w, h), rail(b, d * r, g), rail(a, d * r, g), zinc);
      }
    }
  }
  main.quad(rail(run, -.42, -1), rail(run, .42, -1), rail(run, .42, 0), rail(run, -.42, 0), side);
  main.quad(rail(run, -.22, .36), rail(run, .22, .36), rail(run, .22, .73), rail(run, -.22, .73), zinc);
  for (const d of [-.42, .42]) barrier(-1.15 + d, nose, 1.2 + d, -23, -.5, 1.91);
  barrier(.78, -23, 1.62, -23, -.5, 1.91);

  // Fence with a raised section above the entrance.
  const green = paint('#597467', STUFF.worn);
  for (let i = 0; i <= 11; i++) {
    const u = -10.78 + i * 1.92;
    block(main, u - .032, u + .032, -.25, -.19, crown, i >= 1 && i <= 4 ? 9.76 : 8.89, green);
  }
  block(main, -10.8, 10.36, -.249, -.191, 8.83, 8.89, green, 0b111111);
  block(main, -8.86, -3.10, -.249, -.191, 9.70, 9.76, green, 0b111111);
  if (far) return true;

  const screen = (a: number, b: number, c: number, d: number) => {
    const A = at(a, -.22, c), B = at(b, -.22, c), C = at(b, -.22, d), D = at(a, -.22, d);
    low.quad(A, B, C, D, mesh), low.quad(D, C, B, A, mesh);
  };
  screen(-10.78, 10.34, crown + .06, 8.83);
  screen(-8.86, -3.1, 8.89, 9.7);
  block(low, -10.8, 10.36, -.251, -.19, crown, crown + .06, green);

  for (let i = 0; i <= 11; i++) {
    const s = .25 + (run - .36) * i / 11, u = -1.15 + lean * s, v = nose - s, h = road(s);
    block(low, u - .07, u + .07, v - .065, v + .065, h - .02, h + .72, zinc);
    block(low, u - .044, u + .044, v - .037, v + .037, h + .69, h + 1.31, zinc);
  }
  for (const [a, b] of [[0, 14], [14, run]]) {
    low.quad(rail(a, -.04, 1.3), rail(b, -.04, 1.3), rail(b, .04, 1.3), rail(a, .04, 1.3), zinc);
    for (const d of [-1, 1]) {
      const c = d < 0 ? a : b, e = d < 0 ? b : a;
      low.quad(rail(c, d * .038, 1.26), rail(e, d * .038, 1.26), rail(e, d * .038, 1.3), rail(c, d * .038, 1.3), zinc);
    }
  }
  block(low, -1.42, -1.03, -.75, -.54, 1.23, 2.13, iron);
  block(low, -1.39, -1.06, -.76, -.74, 1.28, 2.08, paint('#e6e6da', STUFF.paint), 8);
  block(low, .99, 1.4, -23.06, -22.91, .78, 1.24, iron);
  block(low, 1.02, 1.37, -23.07, -23.05, .83, 1.19, paint('#eabd4d', STUFF.paint), 8);

  // Narrow tooling ribs and darker reveals; the latter carry the
  // stains that follow the water round the lip. Seat the lower
  // ends in the drip moulding just before the face turns flat.
  block(low, -10.84, 10.84, -.149, -.092, 5.397, 5.445, shadow, 0b101111);
  for (let i = -35; i <= 35; i++) {
    const u = i * .3;
    band(u - .021, u + .021, .015, finish, side);
    band(u + .019, u + .044, .008, side, shadow);
  }
  for (let i = -5; i <= 5; i++) {
    const u = i * .29;
    block(low, u - .018, u + .018, -.419, nose + .01, .34, 5.47, finish, 11);
    block(low, u + .018, u + .043, -.397, nose, .34, 5.47, side, 8);
  }
  for (const [u, v] of [[-1.907, -1.89], [1.89, 1.907]]) {
    for (let h = .93; h < 4.8; h += .53) block(low, u, v, .18, 2.64, h - .018, h + .018, shadow, 3);
  }
  for (const u of [-7.2, -6.3, 5.4, 6.3]) {
    block(low, u - .06, u + .06, -1.04, -.91, 6.21, 6.69, iron, 0b110111);
    block(low, u - .022, u + .022, -1.05, -1.01, 6.26, 6.68, zinc, 11);
  }

  // Cast name tablet. Our own single-stroke letters, not the
  // lettering of the original sign. Grid of twelve squares.
  block(low, -1.72, 1.3, -1.017, -.92, 7.15, 7.66, side, 0b111011);
  block(low, -1.675, 1.255, -1.032, -1, 7.2, 7.61, green, 0b111011);
  block(low, -1.65, 1.23, -1.04, -1.02, 7.23, 7.58, paint('#d8d2bc', STUFF.stone), 8);
  for (const [i, strokes] of letters.entries()) for (const [x1, y1, x2, y2] of strokes) {
    const width = .46 / Math.hypot(x2 - x1, y2 - y1), a = width * (y2 - y1), b = width * (x1 - x2);
    const point = (r: number, c: number) => at(-1.58 + .349 * i + .024 * r, -1.047, 7.55 - .024 * c);
    low.quad(point(x1 - a, y1 - b), point(x2 - a, y2 - b), point(x2 + a, y2 + b), point(x1 + a, y1 + b), green);
  }
  return true;
}

const letters = [
  // 新 宿 御 苑
  [[3,0,3,2],[0,2,6,2],[1,2,2,5],[5,2,4,5],[0,5,6,5],[0,7,6,7],[3,5,3,12],[3,7,0,11],[3,7,5,10],[7,2,12,0],[7,2,7,8],[7,8,5,12],[7,5,12,5],[10,5,10,12]],
  [[6,0,6,2],[1,2,11,2],[1,2,1,4],[11,2,11,4],[4,3,0,8],[2,6,2,12],[5,4,11,4],[8,4,7,6],[5,6,10,6],[5,6,5,12],[10,6,10,12],[5,9,10,9],[5,11,10,11]],
  [[3,0,0,3],[3,4,0,7],[2,6,2,12],[5,0,3,4],[4,2,8,2],[6,2,6,10],[3,5,8,5],[4,7,4,11],[6,8,8,8],[3,11,8,10],[9,1,9,12],[9,1,12,1],[12,1,12,9],[10,9,12,9]],
  [[0,2,12,2],[4,0,4,3],[8,0,8,3],[3,4,0,8],[2,5,6,5],[6,5,4,9],[4,9,0,12],[1,7,4,9],[7,5,11,5],[11,5,11,8],[9,8,11,8],[7,5,7,11],[7,11,12,11],[12,9,12,11]],
  // ト ン ネ ル
  [[4,1,4,12],[4,4,11,8]],
  [[1,2,5,5],[1,11,6,9],[6,9,11,3]],
  [[4,0,7,2],[1,3,11,3],[11,3,6,7],[6,7,0,10],[6,7,6,12],[7,6,12,10]],
  [[4,2,3,8],[3,8,0,11],[7,1,7,11],[7,11,12,6]],
];
