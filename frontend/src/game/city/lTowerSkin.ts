// Twenty-seven lines of dark glass wrap around the stepped office wings.
// The edges of the opaque courses define the openings at every distance.
import { L_TOWER, type Joint } from './lTowerPlan';
import { paint, STUFF } from './mesh';
import { Plane } from './shops';
import { slab, type Assembly } from './tochoStone';

export const METAL = {
  panel: paint('#c4c8ca', STUFF.paint),
  cap: paint('#c0c3c3', STUFF.metal),
  joint: paint('#8a9296', STUFF.paint),
  sill: paint('#9da4a7', STUFF.metal),
  shade: paint('#485156', STUFF.metal),
  post: paint('#778084', STUFF.metal),
  collar: paint('#844534', STUFF.paint),
  membrane: paint('#6a7274', STUFF.membrane),
  glass: paint('#384958', STUFF.glass),
  stone: paint('#77736f', STUFF.stone),
};

export function edge([x, z]: Joint, [u, v]: Joint) {
  return new Plane(x, z, u, v, 0, Math.hypot(u - x, v - z));
}

const GLASS = -.105, FRAME = .078;

export function elevation(a: Assembly, f: Plane, low: number, top: number, seed: number) {
  const { first, pitch, window, count, terrace } = L_TOWER;
  const s = a.out.solids, L = f.L, bays = Math.max(2, Math.round(L / 2.975));
  const left = FRAME, right = L - FRAME;
  // On the end facing the station, KL01 has the first of five
  // vertical joints 7 px from the corner, then one every 33 px.
  // Start the glass 0.8 of a bay into its grid and put the first
  // metal seam on the same line, 0.2 of a bay inside the return.
  const module = L / bays;
  const centre = (i: number) => first + pitch * i;
  // Below the 94.1 and 127.1 m steps the band would run through
  // the flat roof. Leave the top of both shoulders opaque.
  let start = 0, end = count;
  while (centre(start) - window * .5 < low + .2) start++;
  while (centre(end - 1) + window * .5 > top - .2) end--;

  // Give each window a real sill and soffit near the camera. At
  // distance only the outside course and the pane behind it remain.
  function course(lo: number, hi: number) {
    slab(a.out, f, left, right, lo, hi, METAL.panel);
    if (!a.near) return;
    if (lo > low) s.quad(f.p(left, lo, GLASS), f.p(right, lo, GLASS), f.p(right, lo, 0), f.p(left, lo, 0), METAL.shade);
    if (hi < top) s.quad(f.p(left, hi, 0), f.p(right, hi, 0), f.p(right, hi, GLASS), f.p(left, hi, GLASS), METAL.sill);
  }
  // The lobby and its taller glazing continue behind the entrance hall.
  let y = low;
  if (low === terrace) {
    a.pane(f, 0, L, low, first - .5 * pitch - .2, bays * 2, seed, GLASS, '#29373d', 2);
    course(low, low + .52);
    course(low + 3.34, low + 3.9);
    y = low + 6.15;
  }
  // Groups of at most twelve keep all the storeys in the facade
  // attributes. Their joints fall behind the middle of a spandrel.
  for (let i = start; i < end; i += 12) {
    const rows = Math.min(12, end - i), base = centre(i) - .5 * pitch - .2;
    a.pane(f, 0, L, base, base + rows * pitch, bays + 1, seed + 1 + i, GLASS, '#253f55', rows, .8 * module, L + module);
  }
  for (let i = start; i < end; i++) {
    course(y, centre(i) - window * .5);
    y = centre(i) + window * .5;
  }
  course(y, top);

  // A narrow aluminium corner covers the ends of both inset panes.
  // Only the inner return is exposed.
  f.box(s, 0, left, low, top, GLASS, 0, METAL.sill, 9);
  f.box(s, right, L, low, top, GLASS, 0, METAL.sill, 10);
  if (!a.near) return;

  // Vertical panel joints every second bay. KL01 shows three
  // horizontal joints across the deep, blind band at the crown.
  for (let i = 0; i < bays; i += 2) {
    const u = module * (i + .2);
    f.box(s, u - .017, u + .017, low, top, GLASS + .005, .024, METAL.joint, 11);
  }
  if (top === L_TOWER.roof) {
    for (let i = 1; i <= 3; i++) {
      const h = y + (top - y) * i / 4;
      slab(a.out, f, left, right, h - .016, h + .016, METAL.joint, .015);
    }
  }
}
