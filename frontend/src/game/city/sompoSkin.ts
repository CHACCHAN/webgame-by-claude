// West and east office elevations. Each spandrel follows the two
// rails of the flared skirt. The upper storeys share a vertical face.
import { CLAD } from './cladding';
import { FRONT, HAS } from './fronts';
import type { Face } from './houses';
import { paint, STUFF, type Paint } from './mesh';
import { outside, SOMPO, sompoGrid } from './sompoPlan';
import type { Assembly } from './tochoStone';

export const FINISH = {
  white: paint('#efefea', STUFF.stone),
  groove: paint('#d0cfca', STUFF.stone),
  back: paint('#bbb9b6', STUFF.concrete),
  joint: paint('#958f87', STUFF.concrete),
  bronze: paint('#5e4e4b', STUFF.metal),
  panel: paint('#433b39', STUFF.metal, .51),
  shade: paint('#382f30', STUFF.metal),
  seal: paint('#27282a', STUFF.metal),
  roof: paint('#878988', STUFF.membrane),
};

export function office(a: Assembly, east: boolean) {
  const { bays, step, bend, eaves, fin } = SOMPO;
  const { point: p, width: L } = outside(east);
  const x0 = (L - step * bays) / 2, right = L - x0, s = a.out.solids;
  const { white, back, panel, shade, seal } = FINISH;
  function strip(y: number, h: number, d: number, skin: Paint) {
    s.quad(p(x0, y, d), p(right, y, d), p(right, h, d), p(x0, h, d), skin);
  }
  function lip(y: number, d: number, end: number, skin: Paint) {
    s.quad(p(x0, y, d), p(right, y, d), p(right, y, end), p(x0, y, end), skin);
  }
  const grid = sompoGrid();
  const post = (x: number, u: number, y: number, h: number) => {
    s.quad(p(x, y), p(u, y), p(u, h), p(x, h), white);
    if (x) s.quad(p(x, y, -.84), p(x, y), p(x, h), p(x, h, -.84), back);
    if (u < L) s.quad(p(u, y), p(u, y, -.84), p(u, h, -.84), p(u, h), back);
  };

  // A continuous strip of uncoated office glass behind the fins.
  // Use the single deeply set light in the concrete front. Its dark
  // side returns matter in C05; a coated pane reflected the sky even
  // in deep shade. Clip to the measured height of the opening.
  lip(SOMPO.sill, -.45, 0, shade);
  for (let i = 0; i + 1 < grid.length; i++) {
    const bottom = grid[i], top = grid[i + 1], height = top - bottom;
    const lo = bottom + (i === 6 ? 2.39 : .96), hi = top - 1.18;
    strip(bottom, lo, -.45, panel);
    strip(hi, top, -.45, panel);
    lip(lo, -.45, -.8, back);
    lip(hi, -.8, -.45, shade);
    if (a.near) strip(lo - .062, lo, -.413, seal);
    const face: Face = { front: FRONT.concrete, seed: (east ? 1630 : 1161) + i * 11,
      bays, storeys: 1, ground: height, storey: height, has: HAS.home,
      colour: a.code('#272628'), clad: CLAD.panel, gap: 7, age: 1 };
    const glass = (x: number, y: number) => p(x, y, -.79);
    a.out.walls.panel([glass(x0, lo), glass(right, lo), glass(right, hi), glass(x0, hi)],
      0, 1.02, step * bays, height - .33, step * bays, height, face);
  }

  // A fin at each end as well. The two end faces are closed by the
  // brown walls of the service cores. Above the tangent one upright is
  // enough, even on the street model.
  const sections = grid.filter((y, i) => y < bend && (a.near || i % 2 === 0));
  sections.push(bend, eaves);
  for (let i = 0; i <= bays; i++) {
    const x = x0 + step * i;
    // One metre of white in each three-metre bay. In perspective it
    // measures a little wider because one side of the fin is visible.
    const l = i ? x - fin / 2 : 0, r = i === bays ? L : x + fin / 2;
    for (let k = 0; k + 1 < sections.length; k++) post(l, r, sections[k], sections[k + 1]);
  }
  // Parapet at the top of the dark curtain.
  lip(eaves - .21, -.45, -.069, shade);
  strip(eaves - .21, eaves, -.069, back);
}
