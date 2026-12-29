// TP02. The side stairs occupy the openings outside the two granite
// piers. The doors are nearly nine metres behind the fronts of the piers.
import { Assembly, STONE, slab } from './tochoStone';
import { paint, STUFF } from './mesh';

const landing = paint('#686761', STUFF.metal);
const glass = paint('#404d50', STUFF.glass);
const steel = paint('#91918b', STUFF.metal);
const stair = paint('#535353', STUFF.metal);
const posts = paint('#6b685d', STUFF.metal);

export function enter(a: Assembly) {
  const { out, near } = a, s = out.solids;
  const soffit = 49.32, frame = a.line(65.9, -8.39, 65.9, 8.39);
  a.pane(frame, 0, frame.L, 34, 40.73, 10, 2517, 0, '#344644');
  a.pane(frame, 0, frame.L, 41.93, soffit, 10, 2641, 0, '#445451');
  frame.box(s, 0, frame.L, 40.73, 41.93, 0, .36, landing);
  a.block(55.87, -14.96, 66.01, 14.96, soffit, 49.85, STONE.shade, 32);

  for (const z of [-1, 1]) {
    const pier = z * 9.22, flank = z * 12.47;
    a.block(56.65, pier - .83, 65.91, pier + .83, 34, soffit, STONE.wall);
    a.block(60.6, flank - 2.42, 66, flank + 2.42, 34, 36.14, landing);
    // Keep this return flush to the measured outer edge of the jamb.
    const west = z > 0 ? 55.93 : 55.89, side = z > 0 ? 14.89 : -14.94;
    a.block(west, z > 0 ? side : side - .88, 66.05, z > 0 ? side + .88 : side, 34, soffit, STONE.wall);
    const top = a.line(65.91, flank - 2.42, 65.91, flank + 2.42);
    slab(out, top, 0, top.L, 36, 41.9, STONE.dark);
    a.pane(top, 0, top.L, 41.9, soffit, 3, z + 154, 0, '#384345');
    a.block(56.625, pier - .83, 56.68, pier + .83, 35.25, 35.8, STONE.joint, 2);
    const hi = 41.81;
    if (!near) {
      s.quad(a.p(60.6, flank - 1.66, 36.14), a.p(60.6, flank + 1.66, 36.14),
        a.p(65.9, flank + 1.66, hi), a.p(65.9, flank - 1.66, hi), stair);
      continue;
    }
    for (const f of [a.line(56.65, pier - .83, 56.65, pier + .83),
        a.line(65.9, pier - .83, 56.65, pier - .83), a.line(56.65, pier + .83, 65.9, pier + .83)]) {
      for (let i = 1; i < 13; i++) {
        const y = soffit - i * 1.04;
        slab(out, f, 0, f.L, y, y + .042, STONE.joint, .027);
      }
    }
    for (let i = 0; i < 20; i++) {
      const lo = 36.14 + i * (hi - 36.14) / 20;
      a.block(60.6 + i * .265, flank - 1.66, 60.865 + i * .265, flank + 1.66,
        lo, lo + (hi - 36.14) / 20, stair, 18);
    }
    for (const edge of [-1, 1]) {
      const p = flank + edge * 1.68;
      s.quad(a.p(60.6, p, 36.1), a.p(65.9, p, hi - .04), a.p(65.9, p, hi + 1.04),
        a.p(60.6, p, 37.18), glass);
      for (let i = 0; i <= 5; i++) {
        const x = 60.6 + i * 1.06, y = 36.14 + i * (hi - 36.14) / 5;
        a.block(x - .036, p - .036, x + .036, p + .036, y, y + 1, steel);
      }
    }
  }
  if (!near) return;
  for (let i = 0; i <= 10; i++) {
    const x = frame.L * i / 10;
    frame.box(s, x - .035, x + .035, 34.8, soffit, .02, .11, steel);
    frame.box(s, x - .025, x + .025, 40.71, 41.96, .36, .37, posts);
  }
  for (let i = 0; i < 7; i++) {
    const z = i * 4.2 - 12.6;
    a.block(55.99, z - .05, 65.83, z + .05, 49.27, 49.34, landing, 32);
  }
}
