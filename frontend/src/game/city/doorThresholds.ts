// 西新宿八丁目. Two entrances on a bank, measured against the triangles
// of their forecourts (docs/realism/door-thresholds.md). One belongs to
// the sheet south of its paving. The local map there ends at the wall.
import { glaze, PANE, type Door, type Front } from './glazing';
import { paint, STUFF, type Dice, type Paint } from './mesh';
import { slab } from './relief/masonry';
import type { FrontOut, Plane } from './shops';

type Landing = Pick<FrontOut, 'corner' | 'solids'>;
const close = (a: number, b: number) => Math.abs(a - b) < .0005;
const stone = paint('#96928c', STUFF.concrete);

export function serviceStep(out: Landing, f: Plane, a: number, b: number, ground: number, concrete: Paint) {
  const { corner, solids } = out;
  if (corner?.[0] === -1536 && corner[1] === 256 && f.zero === 36 &&
      close(f.ax, 8.57) && close(f.az, 94.42) && close(f.bx, 17.43) && close(f.bz, 63.17) &&
      close(a, 2.279) && close(b, 4.039)) {
    // At the back right the pavement is 35.75 m. At the front left
    // it is 35.42. Give the two leaves a level sill and a second step.
    slab(solids, f, a, b, -.85, -.22, 0, .34, concrete);
    slab(solids, f, a, b, -.85, -.365, .34, .59, concrete);
    return -.22;
  }
  slab(solids, f, a, b, ground - .3, ground + .06, 0, .5, concrete);
  return ground + .06;
}

export function bankSteps({ corner, solids }: Landing, f: Plane, a: number, b: number, pane: number) {
  if (corner?.[0] !== -1792 || corner[1] !== 512 || f.zero !== 32.4 ||
      !close(f.ax, 113.73) || !close(f.az, -10.98) || !close(f.bx, 96.75) || !close(f.bz, 28.70)) return;
  if (pane === PANE.open && close(a, 31.3932) && close(b, 36.9618)) {
    // Only the open span of the phone shop, between the two panes.
    slab(solids, f, 32.45, 35.9, .5, 1.19, 0, .25, stone);
    slab(solids, f, 32.45, 35.9, .5, 1.015, .25, .51, stone);
    return { level: 1.19, head: 3.84 };
  }
  if (pane !== PANE.shutter || !close(a, 37.2418) || !close(b, 42.8104)) return;
  // Ground rises almost a metre along the shutter. Each half comes
  // down to its own level. The lower treads die into the rising bank.
  const mid = (a + b) / 2;
  slab(solids, f, a, mid, .9, 1.66, 0, .17, stone);
  slab(solids, f, a, mid, .9, 1.49, .17, .44, stone);
  slab(solids, f, mid, b, 1.25, 2.23, 0, .17, stone);
  slab(solids, f, mid, b, 1.25, 2.06, .17, .44, stone);
  slab(solids, f, mid, b, 1.25, 1.89, .44, .71, stone);
  return { level: 1.66, right: 2.23, head: 4.45 };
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
