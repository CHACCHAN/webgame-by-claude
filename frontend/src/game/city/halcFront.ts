// The second row of windows opens onto the long landing. Keep the
// glazing level there. At the street the stone follows the paving.
import { frontRoom, PANE } from './glazing';
import { MAT as M, district, edge, name, panel } from './halcParts';
import { HALC_CORNER, HALC_DOORS, HALC_PORTAL, HALC_RECESS, apronCuts, apronDepth, apronHeight, halcHalf, halcPavement } from './halcPlan';
import type { HouseOut } from './houses';
import { LANDING } from './lDeckPlan';
import { paint, STUFF } from './mesh';
import { partsOf } from './rooms/fronts';
import { Plane, glow } from './shops';
import { SHOP } from './signs';
import type { Assembly } from './tochoStone';

const DARK = paint('#324451', STUFF.glass);
const ROOM = [SHOP.clothes, SHOP.flowers, SHOP.salon, SHOP.books, SHOP.electronics];

// Open leaves park over the fixed sidelights. Three narrow end bays
// have room only on the right, so the two leaves nest on separate
// tracks there. No handle or safety band crosses the walker's path.
function openLeaves(o: HouseOut, f: Plane, a: number, b: number, u: number, w: number, y: number) {
  const s = o.solids, left = u - w / 2, right = u + w / 2;
  const pocket = w / 2 + .032;
  const pair = left - a >= pocket && b - right >= pocket;
  const side = left - a > b - right ? -1 : 1;
  const leaf = (sign: number, d: number, shift: number) => {
    const x = (sign < 0 ? left : right) + sign * shift;
    const l = sign < 0 ? x - w / 2 : x, r = l + w / 2;
    for (const pos of [l, r]) f.box(s, pos - .016, pos + .016, y, y + 2.22, d, d + .036, M.frame, 11);
    f.box(s, l, r, y + .017, y + .104, d, d + .035, M.sill, 27);
    panel(s, f, l, r, y + 1.11, y + 1.178, d + .038, M.blue);
  };
  for (const x of [left, right]) f.box(s, x - .024, x + .024, y, y + 2.22, .04, .087, M.frame, 11);
  leaf(pair ? -1 : side, .09, .016);
  leaf(pair ? 1 : side, pair ? .09 : .139, pair ? .016 : .145);
  f.box(s, left - .051, right + .051, y + 2.22, y + 2.386, .04, .192, M.edge, 59);
  f.box(o.low, u - .123, u + .123, y + 2.246, y + 2.344, .19, .246, M.frame, 59);
}

// The parallax image writes depth at its front plane. Recess just
// the opening so that people remain whole inside it as they fade.
// The landing follows every break of grade across the sill.
function vestibule(o: HouseOut, f: Plane, side: number, l: number, r: number, y: number) {
  const s = o.solids, d = -HALC_RECESS, top = y + HALC_PORTAL.top, base = y + HALC_PORTAL.bottom;
  for (const [x, a, b] of [[l, .04, d], [r, d, .04]]) {
    s.quad(f.p(x, base, a), f.p(x, base, b), f.p(x, top, b), f.p(x, top, a), M.edge);
  }
  s.quad(f.p(l, top, d), f.p(r, top, d), f.p(r, top, .04), f.p(l, top, .04), M.smooth);
  const cuts = apronCuts(side, l, r);
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i];
    const h = apronHeight(side, a, 0), k = apronHeight(side, b, 0);
    s.quad(f.p(a, h, 0), f.p(b, k, 0), f.p(b, k, d), f.p(a, h, d), M.sill);
  }
}

function display(o: HouseOut, f: Plane, a: number, b: number, y: number, head: number,
                 seed: number, centre: number | undefined, near: boolean, upper: boolean, side: number, half = 0) {
  const s = o.solids, u = centre ?? (a + b) / 2, w = b - a, h = head - y;
  const door = centre !== undefined, open = half > 0;
  const width = door ? 2 * (half || 1.08) : 0;
  const room = door ? SHOP.lobby : ROOM[seed % ROOM.length];
  const light = door ? .9 : .62 + .08 * (seed % 4);
  if (near) {
    // One room, including the glazed transom. Only the clear passage
    // under the track loses its reflection (shopFront.ts).
    function pane(l: number, r: number, low: number, top: number, pass = false) {
      const d = pass ? -HALC_RECESS : .04;
      o.walls.pane(f.p(l, y + low, d), f.p(r, y + low, d), f.p(r, y + top, d), f.p(l, y + top, d),
        [l - a, low, r - a, top], w, h, seed, room, pass ? PANE.open : PANE.hall, light, [u - a, width, pass ? 1 : 0]);
    }
    if (open) {
      const l = u - half, r = u + half;
      pane(a, l, 0, HALC_PORTAL.top);
      pane(r, b, 0, HALC_PORTAL.top);
      pane(l, r, HALC_PORTAL.bottom, HALC_PORTAL.top, true);
      vestibule(o, f, side, l, r, y);
      // The long window on the east has two rooms behind its glass.
      // Put the mullion behind the parked leaves, between the rooms.
      const n = partsOf(w);
      for (let i = 1; i < n; i++) {
        const x = a + w * i / n;
        f.box(s, x - .037, x + .037, y, head, .042, .077, M.frame, 11);
      }
    }
    pane(a, b, open ? HALC_PORTAL.top : 0, h);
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
    if (!open || !near) panel(s, f, l, r, y - .112, y, .039, M.frame);
  } else f.box(s, a, b, y - .095, y, 0, .142, M.edge, 24);
  if (door) {
    f.box(s, a, b, head + .21, head + .48, 0, .73, M.edge, 59);
    name(o.street?.tall ?? s, f, u, head + .212, 1.18, .251, .752, false, M.ink);
    if (near) {
      f.box(o.low, a + .16, b - .16, head + .176, head + .21, .37, .514, M.lamp, 32);
      panel(s, f, a, b, y + 2.22, y + 2.3, .12, M.frame);
      if (open) openLeaves(o, f, a, b, u, width, y);
      else {
        for (const x of [u - .151, u + .151]) f.box(o.low, x - .022, x + .022, y + .84, y + 1.65, .042, .138, M.frame);
        for (const x of [u - width / 2, u, u + width / 2]) f.box(s, x - .035, x + .035, y, head, .04, .114, M.frame, 11);
        panel(s, f, u - width / 2, u + width / 2, y + 1.11, y + 1.178, .116, M.blue);
      }
    }
  } else if (near) {
    const n = Math.ceil(w / 2.1);
    for (let j = 1; j < n; j++) {
      const x = a + w * j / n;
      f.box(s, x - .025, x + .025, y, head, .04, .099, M.frame, 11);
    }
  }
}

// The store turns under the bridge. Join the two returns into
// a single post instead of leaving a sliver of sky between them.
export function foldedPosts(o: HouseOut, p: number[]) {
  const s = o.solids;
  for (const i of [0, 3, 4, 5, 6]) {
    const j = i === 0 ? 11 : i - 1;
    const a = edge(p, i), b = edge(p, j);
    const ground = halcPavement(j, 0);
    for (const [foot, top, d, finish] of [[ground - 2.3, 43.89, .182, M.sill], [44.85, 48.18, .206, M.wall]] as const) {
      const l = a.p(a.L, top, d), r = b.p(0, top, d);
      s.quad(a.p(a.L, foot, d), b.p(0, foot, d), r, l, finish);
      s.tri(a.p(a.L, top, 0), l, r, finish);
    }
    const l = a.p(a.L, ground + .004, apronDepth(i)), r = b.p(0, ground + .004, apronDepth(j));
    s.tri(b.p(0, ground + .023, 0), l, r, M.sill);
    s.quad([l[0], ground - 2.3, l[2]], [r[0], ground - 2.3, r[2]], r, l, M.joint);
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
    const entry = doors?.find(t => t > a && t < b);
    const centre = entry ?? (base && k === 6 ? u : undefined);
    const y = centre ? grade(centre) + HALC_PORTAL.sill : Math.max(grade(a), grade(b), grade(u)) + .61;
    const seed = 341 + k + side * 17;
    // The end post folds around the corner. Give the adjacent
    // return the larger share at street level for a wider passage.
    // A 44 cm return on the curve keeps its wide storefront below
    // WIDEST. Otherwise two rooms meet in the middle of the passage.
    const post = side === 5 ? .44 : .29;
    const left = k === 0 && base ? .032 : k === 0 && side === 11 ? .17 : post;
    const right = k === n - 1 && side === 3 ? .548 : k === n - 1 && side === 0 ? .41 : post;
    const end = near && side === 11 && k === n - 1 ? b - HALC_CORNER.east : b;
    display(o, f, a + left, end - right, y, 42.73, seed, centre, near, false, side, entry ? halcHalf(side, entry) : 0);
    const upper = k === 1 || k === 6;
    if (base) display(o, f, a + .29, b - .29, LANDING + (upper ? .04 : .237), 47.71,
      seed + 156, upper ? u : undefined, near, true, side);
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
    for (const [l, r] of [[a, a + left], [end - right, end]])
      f.box(s, l, r, grade(l) - 2.3, 43.89, .008, .182, M.sill, 27);
    for (const l of [a, b - .29]) {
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
