// The second row of windows opens onto the long landing. Keep the
// glazing level there. At the street the stone follows the paving.
import { frontRoom, PANE } from './glazing';
import { MAT as M, district, name, panel } from './halcParts';
import { HALC_DOORS, apronCuts, apronDepth, apronHeight, halcPavement } from './halcPlan';
import type { HouseOut } from './houses';
import { LANDING } from './lDeckPlan';
import { paint, STUFF } from './mesh';
import { Plane, glow } from './shops';
import { SHOP } from './signs';
import type { Assembly } from './tochoStone';

const DARK = paint('#324451', STUFF.glass);
const ROOM = [SHOP.clothes, SHOP.flowers, SHOP.salon, SHOP.books, SHOP.electronics];

function display(o: HouseOut, f: Plane, a: number, b: number, y: number, head: number,
                 seed: number, centre: number | undefined, near: boolean, upper: boolean) {
  const s = o.solids, u = centre ?? (a + b) / 2, w = b - a, h = head - y;
  const door = centre !== undefined;
  const width = door ? 2 * Math.min(1.08, u - a - .06, b - u - .06) : 0;
  const room = door ? SHOP.lobby : ROOM[seed % ROOM.length];
  const light = door ? .9 : .62 + .08 * (seed % 4);
  if (near) {
    o.walls.pane(f.p(a, y, .04), f.p(b, y, .04), f.p(b, head, .04), f.p(a, head, .04),
      [0, 0, w, h], w, h, seed, room, PANE.hall, light, [u - a, width, 0]);
    frontRoom(o.walls, f, a, y, .04, w, h, seed, room, light, door ? { u, w: width } : undefined);
    // glow needs both the height above the pavement and the position
    // in the world. Use its own datum underneath each window.
    const grade = upper ? LANDING : y - (door ? .04 : .61);
    const local = new Plane(f.ax, f.az, f.bx, f.bz, grade, f.L);
    glow(o.glows, local, u, w / 2, y - grade + h / 2, .12, [.93, .79, .59],
      w * h * .255 * light, h / 2, light * 1.15, 0);
  } else panel(s, f, a, b, y, head, .04, DARK);
  f.box(s, a, b, head, head + .21, 0, .134, M.frame, 56);
  if (door && !upper) {
    // The window sill stops at the jambs. Across the opening only a
    // recessed edge remains, so that the sloping stone meets the door.
    const l = u - width / 2, r = u + width / 2;
    f.box(s, a, l, y - .095, y, 0, .142, M.edge, 25);
    f.box(s, r, b, y - .095, y, 0, .142, M.edge, 26);
    panel(s, f, l, r, y - .112, y, .039, M.frame);
  } else f.box(s, a, b, y - .095, y, 0, .142, M.edge, 24);
  if (door) {
    f.box(s, a, b, head + .21, head + .48, 0, .73, M.edge, 59);
    name(o.street?.tall ?? s, f, u, head + .212, 1.18, .251, .752, false, M.ink);
    if (near) {
      f.box(o.low, a + .16, b - .16, head + .176, head + .21, .37, .514, M.lamp, 32);
      for (const x of [u - .151, u + .151]) f.box(o.low, x - .022, x + .022, y + .84, y + 1.65, .042, .138, M.frame);
      for (const x of [u - width / 2, u, u + width / 2]) f.box(s, x - .035, x + .035, y, head, .04, .114, M.frame, 11);
      panel(s, f, a, b, y + 2.22, y + 2.3, .12, M.frame);
      panel(s, f, u - width / 2, u + width / 2, y + 1.11, y + 1.178, .116, M.blue);
    }
  } else if (near) {
    const n = Math.ceil(w / 2.1);
    for (let j = 1; j < n; j++) {
      const x = a + w * j / n;
      f.box(s, x - .025, x + .025, y, head, .04, .099, M.frame, 11);
    }
  }
}

export function shopWindows(building: Assembly, f: Plane, side: number) {
  const { out: o, near } = building, s = o.solids, doors = HALC_DOORS[side];
  const n = side === 11 ? 6 : side === 6 ? 4 : Math.max(1, Math.round(f.L / 7.6));
  const edge = (k: number) => k === n ? f.L : side === 11 ? [0, 6.44, 10.44, 16.5, 23.5, 29.55][k]
    : side === 6 ? [0, 4.45, 10.55, 16.55][k] : f.L * k / n;
  const grade = (u: number) => halcPavement(side, u);
  const base = side === 2, width = apronDepth(side);
  for (let k = 0; k < n; k++) {
    const a = edge(k), b = edge(k + 1), u = (a + b) / 2;
    const centre = doors?.find(t => t > a && t < b) ?? (base && k === 6 ? u : undefined);
    const y = centre ? grade(centre) + .041 : Math.max(grade(a), grade(b), grade(u)) + .61;
    const seed = 341 + k + side * 17;
    display(o, f, a + .29, b - .29, y, 42.73, seed, centre, near, false);
    const upper = k === 1 || k === 6;
    if (base) display(o, f, a + .29, b - .29, LANDING + (upper ? .04 : .237), 47.71,
      seed + 156, upper ? u : undefined, near, true);
    else {
      const count = Math.max(1, Math.round((b - a - .58) / 1.92));
      building.pane(f, a + .29, b - .29, 44.87, 47.74, count, seed + 156, .057, '#304253');
      if (near) {
        for (let i = 1; i < count; i++) {
          const x = a + .29 + (b - a - .58) * i / count;
          f.box(s, x - .038, x + .038, 44.87, 47.74, .043, .131, M.frame, 11);
        }
        for (const y of [44.87, 47.24, 47.74]) f.box(s, a + .29, b - .29, y - .038, y + .038, .043, .147, M.frame, 56);
      }
    }
    if (!near) continue;
    if (centre !== undefined && !base && (side === 5 || k === 2 || k === 5)) {
      const w = Math.min(1.714, (b - a) / 2 - .39);
      f.box(s, u - w, u + w, 43.52, 44.19, .11, .211, M.navy, 59);
      district(o.street?.tall ?? s, f, u, 43.63, 1.97, .451, .241, M.paper);
    }
    for (const l of [a, b - .29]) {
      f.box(s, l, l + .29, grade(l) - 2.3, 43.89, .008, .182, M.sill, 27);
      f.box(s, l, l + .29, 44.85, 48.18, 0, .206, M.wall, 27);
    }
    // The original surveyed ground falls steeply within half a metre
    // of the facade under the bridge. End this narrow shoe in the
    // level footway, behind the passage between the columns.
    const cuts = apronCuts(side, a, b);
    for (let j = 1; j < cuts.length; j++) {
      const x = cuts[j - 1], z = cuts[j];
      const y = apronHeight(side, x, width), h = apronHeight(side, z, width);
      const l = f.p(x, y, width), r = f.p(z, h, width);
      s.quad(l, r, f.p(z, apronHeight(side, z, 0), 0), f.p(x, apronHeight(side, x, 0), 0), M.sill);
      s.quad(f.p(x, y - 2.3, width), f.p(z, h - 2.3, width), r, l, M.joint);
    }
  }
  f.box(s, 0, f.L, 43.36, 44.35, 0, .162, M.tile, 56);
}
