// L Tower pedestrian bridge, crossing Yotsuya-Tsunohazu-sen. The
// centre is open to the sky. The metal casings below it cover a pair
// of girders, not a wall down to the ground.
import type { HouseOut } from './houses';
import { FINISH as F, above, fence, level, rail, type Panel } from './lDeckParts';
import { BEAMS, BRIDGE, END, HALF, LEVEL, LIFT, LIFT_TOP, LX, LZ, NORTH, POST, SPAN,
  SUPPORTS, WEST, bridgeY, lDeckBodies, liftAt, liftCorner, meets, threshold, top } from './lDeckPlan';
import { addSteps } from './lDeckSteps';
import type { Solids, V3 } from './mesh';

function span(s: Solids, near: boolean) {
  // Oblique joint at the terrace. The two triangular halves share
  // their diagonal exactly, including the 20 cm fall towards the door.
  const approach: Panel = [threshold(-HALF), top(SPAN[0], -HALF), top(SPAN[0], HALF), threshold(HALF)];
  level(s, approach, .59, F.stone, F.slab, F.base, 44);
  s.tri(approach[3], approach[2], approach[1], F.stone);
  s.tri(approach[3], approach[1], approach[0], F.stone);
  for (const v of [-HALF, HALF]) fence(s, threshold(v), top(SPAN[0], v), near);

  // Break up the pavement itself at the expansion joints. Thin pictures
  // on top of the deck flicker in the long view from the station.
  for (let i = 1; i < SPAN.length; i++) {
    const u = SPAN[i - 1], v = SPAN[i];
    const plate = (a: number, b: number, l: number, r: number): Panel =>
      [top(a, l), top(b, l), top(b, r), top(a, r)];
    level(s, plate(u, v, -HALF, HALF), .59, F.stone, F.slab, F.base, 44);
    const count = near ? Math.round((v - u) / 2.47) : 1;
    for (let j = 0; j < count; j++) {
      const a = u + (v - u) * j / count, b = u + (v - u) * (j + 1) / count;
      const stripe = (x: number, z: number, l: number, r: number, band: boolean) => {
        const [p, q, t, k] = plate(x, z, l, r);
        s.quad(k, t, q, p, band ? F.seam : F.stone);
      };
      if (!near) stripe(a, b, -HALF, HALF, false);
      else {
        // Match all four vertices at the ends. A T-joint between the
        // edge strip and a full-width seam leaves a crack in float32.
        stripe(a, a + .095, -HALF, -HALF + .48, true);
        stripe(a, a + .095, -HALF + .48, HALF - .48, true);
        stripe(a, a + .095, HALF - .48, HALF, true);
        stripe(a + .095, b, -HALF, -HALF + .48, true);
        stripe(a + .095, b, -HALF + .48, HALF - .48, false);
        stripe(a + .095, b, HALF - .48, HALF, true);
      }
    }
    const caps = 60 | (i === 1 ? 2 : 0) | (i + 1 === SPAN.length ? 1 : 0);
    for (const w of [-HALF, HALF]) {
      rail(s, top(u, w), top(v, w), -.526, -.434, .12, F.edge, caps);
      if (near) rail(s, top(u, w), top(v, w), -.16, -.116, .112, F.joint, caps);
    }
    for (const w of BEAMS) {
      const a = top(u, w), b = top(v, w);
      rail(s, a, b, -1.09, -.58, .69, F.wall, caps);
      rail(s, a, b, -1.16, -1.09, .85, F.post);
      if (near) for (const side of [-1, 1]) {
        const start = top(u, w + side * .394), end = top(v, w + side * .394);
        rail(s, start, end, -.68, -.59, .24, F.edge, caps);
      }
    }
  }
  if (near) for (let i = 0; i <= 9; i++) {
    const u = SUPPORTS[0] + (SUPPORTS[1] - SUPPORTS[0]) * (i + .5) / 10;
    rail(s, top(u, -1.993), top(u, 1.993), -.804, -.585, .19, F.post);
    if (i % 2) continue;
    // Fluorescent housings recessed between the two stringers.
    rail(s, top(u, -.81), top(u, .81), -.872, -.8, .26, F.edge);
    rail(s, top(u, -.74), top(u, .74), -.884, -.871, .19, F.strip);
  }
  const west = (u: number, v: number) => fence(s, top(u, -HALF), top(v, -HALF), near);
  const east = (u: number, v: number) => fence(s, top(u, HALF), top(v, HALF), near);
  // Leave openings at both upper landings and beside the lift doors.
  west(SPAN[0], meets(WEST, WEST.half).along);
  west(meets(WEST, -WEST.half).along, SPAN[1]);
  west(SPAN[1], SPAN[2]);
  // The kerb at the head of the ramp and the covered stair coincide.
  west(meets(NORTH, -NORTH.half).along, END);
  east(SPAN[0], liftAt(-1));
  east(liftAt(1), SPAN[1]);
  east(SPAN[1], SPAN[2]);
  east(SPAN[2], END);
}

function piers(s: Solids, near: boolean) {
  for (const u of SUPPORTS) {
    const h = bridgeY(u);
    for (const v of BEAMS) {
      const [x, , z] = top(u, v);
      const shoe = (a: number, b: number, w: number, d: number) =>
        s.box(x, z, h - a, h - b, w, d, BRIDGE.dx, BRIDGE.dz, F.post, 63);
      s.tube(x, z, 37.67, h - 1.92, POST, POST, 12, F.base, false);
      s.tube(x, z, h - 1.92, h - 1.4, POST, .69, 12, F.wall, true);
      shoe(1.42, 1.36, .98, 1.05);
      s.box(x, z, h - 1.36, h - 1.21, .74, .8, BRIDGE.dx, BRIDGE.dz, F.rubber, 15);
      shoe(1.21, 1.159, .86, .94);
      if (near) {
        s.tube(x, z, 38.16, 38.69, POST + .023, POST + .023, 12, F.dark, false);
        s.tube(x, z, 38.69, 38.76, POST + .023, POST, 12, F.post, false);
      }
    }
    rail(s, top(u, -2.34), top(u, 2.34), -1.88, -1.55, .71, F.wall);
  }
}

// Square lift tower on the west bank. Both sets of leaves look north.
// The steel plate under the landing dies into the skew tower face.
function lift(s: Solids, near: boolean) {
  const left = liftCorner(-1), right = liftCorner(1);
  const a = top(liftAt(-1), HALF), b = top(liftAt(1), HALF);
  level(s, [a, b, right, left], .5, F.stone, F.slab, F.base, 51);
  fence(s, a, left, near);
  fence(s, b, right, near);
  const f = LIFT, p = f.p;
  const x = p(0, 0, 0)[0], z = p(0, 0, 0)[2];
  s.box(x, z, 38.01, LIFT_TOP - .096, 2 * LX, 2 * LZ, f.dx, f.dz, F.wall, 15);
  s.box(x, z, LIFT_TOP - .096, LIFT_TOP, 2 * LX + .063, 2 * LZ + .063, f.dx, f.dz, F.edge, 63);
  for (const y of [38.51, LEVEL]) {
    rail(s, p(-.96, -LZ, y), p(.96, -LZ, y), 0, 2.47, .12, F.joint);
    if (!near) continue;
    for (const side of [-1, 1]) {
      rail(s, p(.013 * side, -LZ - .069, y), p(.8 * side, -LZ - .069, y), .035, 2.18, .041, F.steel);
      rail(s, p(.27 * side, -LZ - .093, y), p(.53 * side, -LZ - .093, y), .61, 1.86, .016, F.glass);
    }
    rail(s, p(-.25, -LZ - .066, y), p(.25, -LZ - .066, y), 2.24, 2.38, .026, F.strip);
    rail(s, p(-1.15, -LZ - .22, y), p(1.15, -LZ - .22, y), 2.47, 2.56, .5, F.edge);
  }
  if (!near) return;
  const seam = (a: V3, b: V3) => rail(s, a, b, 0, .022, .035, F.post);
  for (let k = 1; k <= 10; k++) {
    const y = 38.38 + .917 * k;
    seam(p(-LX, LZ, y), p(LX, LZ, y));
    for (const v of [-LX, LX]) seam(p(v, -LZ, y), p(v, LZ, y));
  }
  for (let k = 1; k < 4; k++) {
    const u = -LX + 2 * LX * k / 4;
    const [a, , b] = p(u, LZ, 0);
    s.box(a, b, 38.21, LIFT_TOP - .096, .018, .037, f.dx, f.dz, F.post, 15);
  }
}

export function addLDeck(out: HouseOut, near: boolean) {
  const s = out.solids;
  span(s, near);
  piers(s, near);
  lift(s, near);
  addSteps(s, WEST, near);
  addSteps(s, NORTH, near);
  const a = top(END, -HALF), b = top(END, HALF);
  s.quad(above(b, -.59), above(a, -.59), above(a, -.54), above(b, -.54), F.slab);
  if (near) lDeckBodies((x, z, a, b, h) => out.stops.push(x, z, a, b, 37.2, h));
}
