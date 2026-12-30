// 西新宿八丁目. Two entrances on a bank, measured against the triangles
// of their forecourts (docs/realism/door-thresholds.md). One belongs to
// the sheet south of its paving. The local map there ends at the wall.
import { left, phone, right, service, type Flight } from './doorSteps';
import { glaze, PANE, type Door, type Front } from './glazing';
import { paint, STUFF, type Dice, type Paint } from './mesh';
import { slab } from './relief/masonry';
import type { FrontOut, Plane } from './shops';

type Landing = Pick<FrontOut, 'corner' | 'solids'>;
const close = (a: number, b: number) => Math.abs(a - b) < .0005;
const stone = paint('#96928c', STUFF.concrete);

function stair(out: Landing, f: Plane, steps: Flight, a = steps.a, b = steps.b, colour = stone) {
  let from = 0;
  for (const [edge, level] of steps.treads) {
    slab(out.solids, f, a, b, steps.bottom, level, from, edge, colour);
    from = edge;
  }
  return steps.treads[0][1];
}

function backWall(corner: Landing['corner'], f: Plane) {
  return corner?.[0] === -1536 && corner[1] === 256 && f.zero === 36 &&
    close(f.ax, 8.57) && close(f.az, 94.42) && close(f.bx, 17.43) && close(f.bz, 63.17);
}

/** -3_0/8 #12. In the absence of parts, keep the two steel leaves
 * at the same sill as relieve() and the same size as shaft() in
 * tools/blender/city/relief.py. The fine strips go into the close mesh. */
export function plainService(out: Landing & Pick<FrontOut,'low'>, f: Plane) {
  if (!backWall(out.corner, f)) return;
  const { solids, low } = out, a = service.a + .02, b = service.b - .02;
  const y = stair(out, f, service, service.a, service.b, paint('#a9a59b', STUFF.concrete));
  const steel = '#a9aaa2', frame = paint(steel, STUFF.paint, .86), panel = paint(steel, STUFF.paint);
  const dark = paint('#313637', STUFF.paint), plate = paint('#d2d1c6', STUFF.paint);
  for (const x of [a, b - .06]) f.box(solids, x, x+.06, y, y+2.12, 0, .055, frame);
  f.box(solids, a+.06, b-.06, y+2.06, y+2.12, 0, .056, frame);
  // The dark rebate runs right behind the panels. A narrow strip of
  // frame between them and a distinct key plate on each leaf.
  f.box(solids, a+.06, b-.06, y, y+2.06, 0, .016, frame, 8);
  for (const c of [a+.46, b-.46]) {
    f.box(solids, c-.37, c+.37, y+.018, y+2.02, .016, .021, dark, 8);
    f.box(solids, c-.3575, c+.3575, y+.03, y+2.009, .016, .029, panel);
    for (const v of [.275, 1.764]) {
      f.box(solids, c-.221, c+.221, y+v-.087, y+v+.087, .029, .033, dark, 8);
      for (let k = -3; k <= 3; k++) {
        const h = y + v + k*.023;
        f.box(low, c-.213, c+.213, h-.006, h+.006, .033, .038, frame, 8);
      }
    }
    f.box(low, c+.247, c+.315, y+1, y+1.10, .029, .035, plate, 8);
    f.box(low, c+.262, c+.30, y+1.02, y+1.08, .035, .04, dark, 8);
    f.box(low, c-.187, c-.017, y+1.40, y+1.436, .029, .033, plate, 8);
    for (const h of [.254,1.784]) f.box(low, c-.367, c-.347, y+h-.05, y+h+.05, .021, .04, plate, 11);
  }
}

export function serviceStep(out: Landing, f: Plane, a: number, b: number, ground: number, concrete: Paint) {
  const { corner, solids } = out;
  if (backWall(corner, f) && close(a, service.a) && close(b, service.b)) {
    // At the back right the pavement is 35.75 m. At the front left
    // it is 35.42. Give the two leaves a level sill and a second step.
    return stair(out, f, service, a, b, concrete);
  }
  slab(solids, f, a, b, ground - .3, ground + .06, 0, .5, concrete);
  return ground + .06;
}

export function bankSteps(out: Landing, f: Plane, a: number, b: number, pane: number) {
  const { corner } = out;
  if (corner?.[0] !== -1792 || corner[1] !== 512 || f.zero !== 32.4 ||
      !close(f.ax, 113.73) || !close(f.az, -10.98) || !close(f.bx, 96.75) || !close(f.bz, 28.70)) return;
  if (pane === PANE.open && close(a, 31.3932) && close(b, 36.9618)) {
    // Only the open span of the phone shop, between the two panes.
    return { level: stair(out, f, phone), head: 3.84 };
  }
  if (pane !== PANE.shutter || !close(a, left.a) || !close(b, right.b)) return;
  // Ground rises almost a metre along the shutter. Each half comes
  // down to its own level. The lower treads die into the rising bank.
  const mid = (a + b) / 2;
  return { level: stair(out, f, left, a, mid), right: stair(out, f, right, mid, b), head: 4.45 };
}

export function bankShutter(out: FrontOut, f: Plane, shop: Front, right: number, dice: Dice,
    wall: (a: number, b: number, base: number, top: number) => void, foot: number): Door {
  const { walls, solids, low } = out, { u0, u1, y0, head } = shop, mid = (u0 + u1) / 2;
  const half = (a: number, b: number, level: number) =>
    glaze(walls, solids, low, f, { ...shop, u0: a, u1: b, y0: level }, dice, (l, r) => wall(l, r, foot, level + .02));
  half(u0, mid - .035, y0);
  half(mid + .035, u1, right);
  wall(mid - .035, mid + .035, foot, y0);
  f.box(solids, mid - .035, mid + .035, y0, head, -.16, .018, shop.frame);
  return { u: mid, w: 0 };
}
