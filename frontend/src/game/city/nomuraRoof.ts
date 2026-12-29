// The plant room stops short of both end walls. In NM04 this makes
// the sky gap between the wings and the tall, dark grille behind it.
import { paint, STUFF, type V3 } from './mesh';
import { NOMURA, nomuraCoping, type Joint, type NomuraRoof } from './nomuraPlan';
import { Plane } from './shops';
import { slab, type Assembly } from './tochoStone';

export const C = {
  panel: paint('#eeeae0', STUFF.paint),
  shade: paint('#babbb8', STUFF.metal),
  stone: paint('#dbd9d1', STUFF.stone),
  shadow: paint('#87847d', STUFF.stone),
  sash: paint('#eeeae6', STUFF.metal),
  rim: paint('#cdcac2', STUFF.metal),
  slot: paint('#343538', STUFF.metal),
  vent: paint('#434344', STUFF.metal),
  seam: paint('#9e9b94', STUFF.paint),
  dark: paint('#28292a', STUFF.metal),
  roof: paint('#7c7d7d', STUFF.membrane),
};

const at = (p: Joint, y: number): V3 => [p[0] * .01, y, p[1] * .01];
export function edge(p: Joint[], i: number) {
  const [x, , z] = at(p[i], 0), [u, , v] = at(p[(i + 1) % p.length], 0);
  return new Plane(x, z, u, v, 0, Math.hypot(x - u, z - v));
}

function cap(a: Assembly, r: NomuraRoof) {
  const { floor, top, inner } = r;
  const s = a.out.solids;
  const well = inner.filter((p, i) => !i || p[0] !== inner[i - 1][0] || p[1] !== inner[i - 1][1]);
  a.roof(well.map(p => at(p, floor)), C.roof);
  for (let i = 0; i < well.length; i++) {
    const p = well[i], q = well[(i + 1) % well.length];
    s.quad(at(p, floor), at(q, floor), at(q, top), at(p, top), C.shade);
  }
  nomuraCoping(r, f => {
    const p = f.map(j => at(j, top));
    if (p.length === 4) s.quad(p[0], p[3], p[2], p[1], C.stone);
    else s.tri(p[0], p[2], p[1], C.stone);
  });
}

/** Narrow returns before the louvre wall, six windows up from the top
 * of the service core. Only the corners of the near wing are glass. */
function returnWall(a: Assembly, f: Plane) {
  const { core, eaves } = NOMURA, s = a.out.solids;
  slab(a.out, f, 0, f.L, core, eaves, C.panel);
  const pitch = f.L / 3;
  for (let i = 0; i <= 3; i++) {
    const x = i * pitch;
    f.box(s, Math.max(0, x - .1), Math.min(f.L, x + .1), core, eaves, 0, .12, C.sash, 11);
  }
  if (a.near) for (let i = 0; i < 5; i++)
    slab(a.out, f, 0, f.L, core + i * 4, core + i * 4 + .045, C.seam, .03);
}

export function addNomuraRoof(a: Assembly, roofs: NomuraRoof[]) {
  const { eaves, core, plant } = NOMURA, s = a.out.solids;
  for (const r of roofs) cap(a, r);
  for (const r of roofs.slice(0, 2)) {
    returnWall(a, edge(r.outline, 5));
    returnWall(a, edge(r.outline, 9));
  }
  const p = roofs[4].outline;
  for (let i = 0; i < p.length; i++) {
    const f = edge(p, i), grille = i === 1 || i === 5;
    if (grille) {
      const step = f.L / 6;
      slab(a.out, f, 0, f.L, core, plant, C.slot);
      for (let k = 0; k <= 6; k++) {
        const u = step * k;
        f.box(s, Math.max(0, u - .072), Math.min(f.L, u + .072), core, plant, 0, .13, C.rim, 11);
      }
      for (let y = core + 1; y < plant; y += 3.6)
        slab(a.out, f, 0, f.L, y - .1, y, C.shade, .04);
    } else {
      slab(a.out, f, 0, f.L, eaves, plant, C.panel);
      if (a.near) for (let k = 1, n = Math.round(f.L / 1.8); k < n; k++) {
        const u = k * f.L / n;
        slab(a.out, f, u - .015, u + .015, eaves, plant, C.seam, .025);
      }
    }
    if (i === 0 || i === 3 || i === 4 || i === 7)
      s.tube(p[i][0] * .01, p[i][1] * .01, plant - .06, plant + .24, .105, .09, 6, C.dark);
  }
}
