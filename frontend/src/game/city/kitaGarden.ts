// The six bays in front of the two concrete towers at 新宿警察署裏.
// The long face follows the western hedge. See docs/realism/kita.md.
import { LEVEL, RUN, type Run } from './format';
import { paint, STUFF, type Paint, type V3 } from './mesh';
import { azaleas, THING } from './planting';
import { CASE, MAKE, signUv } from './signs';
import { addRun, type StreetOut } from './street';

const boundary = [3367, 3961, 3199, 4035, 3112, 4328, 3716, 4563, 3571, 4943, 2992, 4730, 2700, 3893, 2834, 3003, 3759, 2736];

export function kitaGarden(r: Run, corner: readonly [number, number]) {
  return corner[0] === -1408 && corner[1] === 768 && r.t === RUN.fence && r.p === 2 && r.level === LEVEL.ground &&
    r.pts.length === boundary.length && boundary.every((n, i) => n === r.pts[i]);
}

const cill = paint('#9c9e98', STUFF.concrete), stone = paint('#b8b9b1', STUFF.stone);
const body = paint('#3f5b59', STUFF.paint), outer = paint('#627978', STUFF.paint);
const trim = paint('#a3acaa', STUFF.metal), shadow = paint('#26302f', STUFF.metal);
const soil = paint('#544936', STUFF.block);
// Local names on the game's own enamel plates. The photograph gives
// the number of bays and the breaks between rows. The names are ours.
const plates = [[81, 77, 72], [122, 76, 73, 78], [120, 79, 74, 75], [85, 84, 82, 68], [123, 65, 64], [69, 66]];

const L = Math.hypot(2.92, 8.37), dx = 2.92 / L, dz = 8.37 / L;
// s increases south along the hedge. Positive v faces the junction.
const X = (s: number, v: number) => 27 + s * dx - v * dz;
const Z = (s: number, v: number) => 38.93 + s * dz + v * dx;
const along = (x: number, z: number) => (x - 27) * dx + (z - 38.93) * dz;
const across = (x: number, z: number) => (z - 38.93) * dx - (x - 27) * dz;
const at = (s: number, v: number, y: number): V3 => [X(s, v), y, Z(s, v)];
const left = -.66, pitch = .696, top = 40.57;

function edging({ low }: StreetOut, ground: (x: number, z: number) => number) {
  // Each stone has a level top across the bed. Follow the crossfall
  // of the 4.6 m of ground in front of the board along its length.
  const cap = (s: number) => ground(X(s, .17), Z(s, .17)) + .14;
  const end = (s: number) => {
    const h = cap(s);
    return [at(s, .27, h - .3), at(s, .27, h - .01), at(s, .26, h),
      at(s, .175, h), at(s, .175, h - .055), at(s, -.22, h - .055), at(s, -.22, h - .3)];
  };
  const close = (p: V3[], flip: boolean) => {
    // Close the soil and both ends of the narrow bevel.
    const panel = (a: number, b: number, c: number, d: number) =>
      flip ? low.quad(p[d], p[c], p[b], p[a], cill) : low.quad(p[a], p[b], p[c], p[d], cill);
    panel(0, 1, 4, 6);
    panel(1, 2, 3, 4);
    if (flip) low.tri(p[6], p[5], p[4], cill);
    else low.tri(p[4], p[5], p[6], cill);
  };
  let a = end(-.73);
  close(a, false);
  for (let i = 1; i <= 8; i++) {
    const b = end(-.73 + .575 * i);
    for (let j = 0; j < 6; j++)
      low.quad(a[j], b[j], b[j + 1], a[j + 1], j === 4 ? soil : j === 1 || j === 2 ? stone : cill);
    a = b;
  }
  close(a, true);
}

export function addKitaGarden(o: StreetOut, r: Run, y: (x: number, z: number) => number, seed: number, things: number[]) {
  // Cut down only the short section in front of the plates. The body
  // of the hedge continues below ground. Its posts retain their original
  // centres, radii and feet, including the different spacing at low detail.
  const patch = (x: number, z: number) => Math.abs(along(x, z) - 1.55) <= 2.75 && Math.abs(across(x, z)) < .86;
  const first = o.posts.length;
  addRun(o, r, (x, z) => y(x, z) - (patch(x, z) ? o.planted ? .75 : 1 : 0), seed);
  if (o.planted) {
    const from = things.length;
    azaleas(r, y, seed, things);
    for (let i = from; i < things.length; i += THING) {
      const x = things[i + 1], z = things[i + 3];
      if (!patch(x, z)) continue;
      // The second tier is staggered by half a plant. Set both rows
      // in the soil at one level, clear of the bottom of the lettering.
      // Keep the roots on the bend at the north end of the bed.
      // Leave room between the leaves and the outside of the stone
      // edging. One crown used to show through the face of the kerb.
      const s = along(x, z), v = .013 + (s < 0 ? .9 : .35) * across(x, z);
      things[i + 1] = X(s, v);
      things[i + 3] = Z(s, v);
      things[i + 2] = y(things[i + 1], things[i + 3]) + .045;
      things[i + 6] *= .44;
      things[i + 7] *= 1.2;
    }
  }
  edging(o, y);

  // Keep the case and legs in the same distance band as the plates.
  // Narrow trim and the edges of the inserts are visible up close.
  const boxes = (mesh: StreetOut['tall']) =>
    (s: number, v: number, a: number, b: number, w: number, d: number, colour: Paint, faces = 63) =>
      mesh.box(X(s, v), Z(s, v), a, b, w, d, dx, dz, colour, faces);
  const frame = boxes(o.tall), box = boxes(o.low);
  for (let i = first; i < o.posts.length; i += 4) {
    const x = o.posts[i], z = o.posts[i + 1], s = along(x, z);
    if (s < -.7 || s > 3.8 || Math.abs(across(x, z)) > .3) continue;
    const foot = y(x, z);
    o.posts[i + 3] = top - foot;
    // The upright enters the case behind the bottom trim. A socket
    // under the case closes the joint without cutting across the front.
    frame(s, -.175, foot - .09, 39.20, .115, .084, shadow, 15);
    box(s, -.167, 39.125, 39.185, .158, .12, outer, 47);
  }
  frame(1.55, -.175, 39.18, top, 4.46, .11, body);
  box(1.55, -.17, top - .005, top + .027, 4.48, .157, trim);
  // Rear sheet joints and two folded rails on the side facing the plaza.
  for (const y of [39.272, 40.459]) box(1.55, -.244, y, y + .064, 4.38, .04, outer, 55);
  for (let i = 1; i < plates.length; i++)
    box(left + pitch * i, -.232, 39.19, top, .017, .008, shadow, 7);
  box(1.55, -.109, 39.175, 39.22, 4.464, .036, outer);
  for (let i = 0; i <= plates.length; i++) {
    const s = left + pitch * i;
    box(s, -.105, 39.22, top, .066, .065, outer, 15);
    box(s, -.069, 39.22, top, .014, .008, trim, 15);
    if (i === plates.length) continue;
    const a = s + .065, b = s + pitch - .065;
    // A longer middle strip and two shorter neighbours in C05.
    const step = i === 0 || i === 2 ? .257 : .227;
    for (let j = 0; j < plates[i].length; j++) {
      const hi = j === 0 ? top - .01 : top - .347 - (j - 1) * step;
      const lo = hi - (j === 0 ? .311 : step - .017);
      box((a + b) / 2, -.116, lo, hi, b - a, .023, shadow, 51);
      o.faces.board(at(a, -.1045, lo), at(b, -.1045, lo), at(b, -.1045, hi), at(a, -.1045, hi),
        signUv('N', plates[i][j]), 0, { make: MAKE.plate, box: CASE.alu, wear: .25, seed: 17 * i + j });
    }
  }
  frame(3.658, -.13, 39.165, top + .055, .202, .178, trim);
  box(3.658, -.04, 39.53, 40.35, .166, .02, outer);
}
