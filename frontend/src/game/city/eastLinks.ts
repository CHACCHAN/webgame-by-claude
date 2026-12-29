// Enclosed crossings over three one-way streets. The sill, head and
// coping belong to the span, never to a row of street-level tenants.
import type { EastLink } from './eastLinkPlan';
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { Plane } from './shops';

// Heights above sea level. The two outer strips follow the surveyed
// parapets. The ends include the short joints to the adjoining walls.
const spans = {
  musashino: { side: 0, foot: 49.78, top: 54, roof: 53.544, strips: [.46, .44, .43, .41], north: .06, south: .06,
    sill: 1.01, head: 3.18, lights: 6, cheeks: .32, wall: paint('#bcbdb7', STUFF.paint), glass: paint('#465862', STUFF.glass) },
  annex: { side: 3, foot: 43.2, top: 48, roof: 48, strips: null, north: .07, south: .07,
    sill: 2.38, head: 3.88, lights: 8, cheeks: 2.72, wall: paint('#999d9b', STUFF.metal), glass: paint('#3c4b56', STUFF.glass) },
  south: { side: 1, foot: 56.4, top: 60.5, roof: 60.046, strips: [.28, .28, .31, .39], north: .81, south: .07,
    sill: 1.42, head: 2.88, lights: 4, cheeks: .66, wall: paint('#bbb6a9', STUFF.siding), glass: paint('#515656', STUFF.glass) },
};
const shadow = paint('#444647', STUFF.paint), frame = paint('#7b8182', STUFF.metal);
const lip = paint('#c4c6c4', STUFF.metal), felt = paint('#777879', STUFF.membrane);
const soffit = paint('#969591', STUFF.paint, .8), joint = paint('#535658', STUFF.metal);

function wall(s: Solids, link: EastLink, f: Plane, west: boolean, near: boolean) {
  const { foot, top, wall, glass, head, sill, cheeks, lights, north, south } = spans[link];
  const H = top - foot, a = west ? north : south, b = f.L - (west ? south : north);
  const l = a + cheeks, r = b - cheeks;
  const patch = (u: number, v: number, lo: number, hi: number, c: Paint) =>
    s.quad(f.p(u, lo, 0), f.p(v, lo, 0), f.p(v, hi, 0), f.p(u, hi, 0), c);
  patch(0, a, 0, H, joint);
  patch(b, f.L, 0, H, joint);
  patch(a, b, 0, sill, wall);
  patch(a, b, head, H, wall);
  patch(a, l, sill, head, wall);
  patch(l, r, sill, head, glass);
  patch(r, b, sill, head, wall);
  if (!near) return;
  // Rolled edges, drip and a framed continuous ribbon of glass.
  f.box(s, a, b, H - .09, H, 0, .065, lip);
  f.box(s, a, b, .05, .18, 0, .05, frame);
  f.box(s, l - .065, r + .065, sill - .09, sill + .065, 0, .12, lip);
  f.box(s, l - .065, r + .065, head - .065, head + .05, 0, .085, frame);
  for (let i = 0; i <= lights; i++) {
    const u = l + (r - l) * i / lights, w = i === 0 || i === lights ? .065 : .033;
    f.box(s, u - w, u + w, sill + .065, head - .065, 0, .071, frame, 11);
  }
  if (link === 'annex') {
    f.box(s, l, r, 2.91, 2.96, 0, .08, lip);
    for (const y of [.92, 1.66, 4.42]) f.box(s, a, b, y, y + .046, 0, .042, lip);
  } else {
    f.box(s, a, b, .46, .50, 0, .023, shadow);
  }
  for (const u of [a, b]) f.box(s, u - .046, u + .046, .02, H - .02, 0, .087, joint);
}

export function addEastLink(s: Solids, link: EastLink, P: number[], near: boolean) {
  const { side, foot, top, roof, strips, wall: body, north, south } = spans[link];
  // Start at the south end of the western face on all three rings.
  const q = Array.from({ length: 4 }, (_, i) => {
    const j = 2 * ((i + side) % 4);
    return { x: P[j], z: P[j + 1] };
  });
  // The north wall on the far side of the sheet boundary at 三丁目
  // lies 0.67–0.74 m beyond the survey. Slip a dark joint into it.
  const edge = q.map(({ x, z }, i) => {
    const to = q[i ^ 1], d = (i === 0 || i === 3 ? south : north) / Math.hypot(x - to.x, z - to.z);
    return { x: x + (x - to.x) * d, z: z + (z - to.z) * d };
  });
  const at = (i: number, y: number, inside = false): V3 => {
    const { x, z } = edge[i], to = edge[3 - i];
    const f = inside && strips ? strips[i] / Math.hypot(to.x - x, to.z - z) : 0;
    return [x + (to.x - x) * f, y, z + (to.z - z) * f];
  };
  s.quad(at(0, foot), at(1, foot), at(2, foot), at(3, foot), soffit);
  s.quad(at(0, roof, true), at(3, roof, true), at(2, roof, true), at(1, roof, true), felt);
  for (const i of [0, 2]) {
    const j = i + 1, a = edge[i], b = edge[j];
    const f = new Plane(a.x, a.z, b.x, b.z, foot, Math.hypot(b.x - a.x, b.z - a.z));
    wall(s, link, f, i === 0, near);
    if (strips) {
      s.quad(at(i, top), at(i, top, true), at(j, top, true), at(j, top), lip);
      s.quad(at(i, roof, true), at(j, roof, true), at(j, top, true), at(i, top, true), body);
    }
    if (near) f.box(s, .02, f.L - .02, -.042, .015, -.24, -.12, joint, 47);
  }
  for (const i of [1, 3]) {
    const j = (i + 1) % 4;
    s.quad(at(i, foot), at(i, roof), at(j, roof), at(j, foot), joint);
    if (strips) {
      s.quad(at(i, roof), at(i, top), at(i, top, true), at(i, roof, true), joint);
      s.quad(at(j, roof, true), at(j, top, true), at(j, top), at(j, roof), joint);
    }
  }
}
