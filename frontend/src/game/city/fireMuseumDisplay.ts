// Fire Museum. The truss and fifth-floor outdoor display both stand
// above the long south wall. u runs east along it, v back from it.
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import { bar, disc } from './shapes';
import type { Plane } from './shops';

const U = 20.636;
const silver = paint('#bfc4c5', STUFF.metal), grey = paint('#848a89', STUFF.metal);
const truss = paint('#515452', STUFF.metal), black = paint('#25292b', STUFF.metal);
const concrete = paint('#8a877f', STUFF.stone), stone = paint('#aaa69d', STUFF.concrete);
const paintRed = paint('#b72218', STUFF.paint), white = paint('#e7ded0', STUFF.paint);
const cockpit = paint('#293740', STUFF.glass), tyre = paint('#222224', STUFF.concrete);
const tip = paint('#d2ae34', STUFF.paint);

export function addTruss(s: Solids, f: Plane, near: boolean) {
  const p = (u: number, v: number, h: number) => f.p(U + u, h, -v);
  const box = (u: number, v: number, y: number, h: number, w: number, d: number, c: Paint) =>
    f.box(s, U + u - w / 2, U + u + w / 2, y, h, -v - d / 2, -v + d / 2, c, y > 41.6 ? 63 : 31);
  const cx = 6.56, cz = 8.96;
  // The central drum is set inside the tower's corners. Its base
  // stays visible through the triangular bays of the outer cage.
  function drum(y: number, h: number, r: number, a: number, c: Paint, top = false) {
    s.tube(f.x(U + cx, -cz), f.z(U + cx, -cz), f.zero + y, f.zero + h, r, a, near ? 36 : 12, c, top);
  }
  if (!near) {
    drum(41.57, 45.6, 5.89, 5.89, truss, true);
    drum(45.6, 46.22, 4.72, 3.84, grey, true);
    for (const v of [.44, 18.23]) {
      for (const u of [.22, 4.45, 8.68, 12.91]) box(u, v, 41.59, 46.25, .24, .24, grey);
      box(6.565, v, 46.02, 46.4, 12.95, .36, silver);
    }
    for (const u of [.22, 12.91]) box(u, 9.33, 45.98, 46.28, .22, 18, silver);
    for (const v of [4.27, 7.95, 11.59]) box(6.56, v, 46.25, 46.93, 12.67, .25, silver);
    return;
  }
  drum(41.57, 44.31, 5.86, 5.86, truss);
  drum(44.31, 45.35, 5.86, 5.78, grey);
  drum(45.35, 45.6, 5.97, 5.97, silver, true);
  // Close the overhang of the fan rim, using the same world axes
  // and reduction in sides as the two tubes meeting here.
  const n = s.sides(36);
  function rim(i: number, r: number): V3 {
    const a = i / n * Math.PI * 2;
    return [f.x(U + cx, -cz) + r * Math.cos(a), f.zero + 45.35, f.z(U + cx, -cz) + r * Math.sin(a)];
  }
  for (let i = 0; i < n; i++) s.quad(rim(i, 5.78), rim(i, 5.97), rim(i + 1, 5.97), rim(i + 1, 5.78), grey);
  drum(45.6, 46.22, 4.72, 3.84, grey, true);
  for (const h of [42.3, 42.52, 42.74, 42.96, 43.18, 43.4, 43.62, 43.84, 44.06]) drum(h, h + .071, 5.92, 5.92, grey);
  for (let i = 0; i < 28; i++) {
    const a = 2 * Math.PI * i / 28, u = cx + 5.9 * Math.cos(a), v = cz + 5.9 * Math.sin(a);
    box(u, v, 41.6, 45.41, .106, .106, grey);
  }

  for (let i = 0; i < 4; i++) {
    const u = .22 + i * 4.23;
    for (const v of [.44, 18.23]) box(u, v, 41.59, 46.25, .227, .24, grey);
    box(u, 9.33, 45.98, 46.28, .22, 18, silver);
  }
  for (const v of [.44, 18.23]) {
    box(6.565, v, 46.21, 46.4, 12.95, .27, grey);
    box(6.565, v, 46.02, 46.09, 12.95, .36, truss);
    box(6.565, v, 46.34, 46.45, 13.01, .4, silver);
  }
  for (const u of [.22, 12.91]) {
    for (const v of [4.42, 9.32, 14.22]) box(u, v, 41.59, 46.19, .22, .22, grey);
    for (let k = 0; k < 5; k++) {
      const v = .62 + k * 3.46;
      bar(s, p(u, v, 46.13), p(u, v + 3.46, 44.72), .07, .07, 5, truss);
      bar(s, p(u, v, 44.72), p(u, v + 3.46, 46.13), .07, .07, 5, truss);
      box(u, v + 1.73, 44.59, 44.76, .18, 3.53, grey);
    }
  }
  // A second set of closely spaced crossbeams over the fan housing.
  for (let i = 0; i <= 7; i++) {
    const v = 3.05 + i * 1.22;
    box(6.56, v, 46.25, 46.33, 12.73, .267, grey);
    box(6.56, v, 46.31, 46.9, 12.67, .143, i % 2 ? grey : silver);
    box(6.56, v, 46.86, 46.96, 12.73, .267, silver);
  }
  for (const u of [2.35, 10.55]) {
    box(u, 16.48, 41.6, 46.53, 3.66, 2.72, grey);
    box(u, 16.48, 46.53, 46.89, 3.82, 2.86, silver);
  }
}

// Stationary outdoor exhibit. Use the three observed, unequal blade
// extents and a fixed tail support. There is no spinning disc here.
function aircraft(s: Solids, f: Plane) {
  const p = (u: number, v: number, h: number): V3 => f.p(U + u, h, -v);
  const axis = 2.38, n = 16;
  // Stations from the nose glazing to the narrow end of the boom.
  // u, half-beam, belly, crown. Open a wider arc of glass at the nose.
  const section = [
    [-16.32, .19, 20.36, 20.84], [-16.18, .46, 20.19, 21], [-15.95, .68, 20.09, 21.31],
    [-15.54, .79, 20.02, 21.56], [-15.02, .82, 19.97, 21.72], [-14.54, .83, 19.98, 21.76],
    [-13.42, .82, 20.01, 21.79], [-12.9, .75, 20.03, 21.74], [-12.39, .66, 20.15, 21.67],
    [-11.61, .51, 20.39, 21.51], [-10.63, .43, 20.62, 21.46], [-9.3, .34, 20.86, 21.52],
    [-7.4, .23, 21.17, 21.58], [-6.1, .17, 21.35, 21.68], [-5.79, .1, 21.42, 21.61],
  ];
  function point(i: number, j: number, d = 0) {
    const [u, r, low, high] = section[i], a = j / n * Math.PI * 2;
    return p(u, axis - (r + d) * Math.cos(a), (low + high) * .5 + ((high - low) * .5 + d) * Math.sin(a));
  }
  // Share radial normals between adjacent sectors, even across the
  // edge of the glass. The two tangents follow the tapered body.
  function vertex(i: number, j: number, c: Paint) {
    const before = point(Math.max(i - 1, 0), j), after = point(Math.min(i + 1, section.length - 1), j);
    const l = point(i, j - 1), r = point(i, j + 1);
    const x = after[0] - before[0], y = after[1] - before[1], z = after[2] - before[2];
    const a = r[0] - l[0], b = r[1] - l[1], d = r[2] - l[2];
    const nx = y * d - z * b, ny = z * a - x * d, nz = x * b - y * a;
    const length = Math.hypot(nx, ny, nz);
    return s.vertex(...point(i, j), nx / length, ny / length, nz / length, c);
  }
  for (let i = 0; i < section.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      const angle = (j + .5) / n * Math.PI * 2;
      const y = Math.sin(angle), pane = i <= 3 ? y > -.47 : i <= 5 && y > -.04 && y < .91;
      const coat = pane ? cockpit : paintRed;
      const a = vertex(i, j, coat), b = vertex(i + 1, j, coat);
      const c = vertex(i + 1, j + 1, coat), d = vertex(i, j + 1, coat);
      s.index.push3(a, b, c);
      s.index.push3(a, c, d);
      if ([2, 4, 5, 6].includes(i) && y > -.46)
        bar(s, point(i, j, .015), point(i, j + 1, .015), .023, .023, 4, paintRed);
    }
    if (i < 6) for (const j of [0, 4, 8])
      bar(s, point(i, j, .016), point(i + 1, j, .016), .022, .022, 4, paintRed);
    // Two light bands along the boom. Follow each tapered section.
    if (i >= 6) for (const side of [0, .5]) {
      for (const d of [-.053, .036]) {
        const a = (side + d) * n, b = a + .31;
        s.quad(point(i, a, .014), point(i + 1, a, .014), point(i + 1, b, .014), point(i, b, .014), white);
      }
    }
  }
  for (let j = 0; j < n; j++) {
    const k = section.length - 1;
    s.tri(p(-16.36, axis, 20.6), point(0, j), point(0, j + 1), cockpit);
    s.tri(p(-5.72, axis, 21.52), point(k, j + 1), point(k, j), paintRed);
  }

  for (const j of [0, 4, 8]) bar(s, p(-16.387, axis, 20.6), point(0, j, .017), .026, .022, 5, paintRed);
  const box = (u: number, v: number, y: number, h: number, w: number, d: number, c: Paint) =>
    f.box(s, U + u - w / 2, U + u + w / 2, y, h, -v - d / 2, -v + d / 2, c, 63);
  box(-7.47, axis, 21.43, 21.56, .8, 2.71, paintRed);
  for (const v of [axis - 1.32, axis + 1.32]) box(-7.38, v, 21.19, 21.81, .66, .085, paintRed);
  // Cut-down blades in their display positions. The first extends
  // beyond the cockpit, the other two end just inside the railings.
  const hub = -13.23;
  bar(s, p(hub, axis, 21.63), p(hub, axis, 22.48), .21, .102, 9, grey);
  for (const k of [-1, 1]) {
    const x = axis + .16 * k;
    bar(s, p(hub + .29, x, 21.76), p(hub + .082, x, 22.4), .032, .028, 6, truss);
    bar(s, p(hub - .22, x, 21.76), p(hub - .08, x, 22.4), .034, .03, 6, silver);
  }
  s.tube(f.x(U + hub, -axis), f.z(U + hub, -axis), f.zero + 21.72, f.zero + 21.93, .38, .286, 10, paintRed);
  s.tube(f.x(U + hub, -axis), f.z(U + hub, -axis), f.zero + 22.36, f.zero + 22.54, .24, .22, 9, grey);
  for (const [u, v] of [[-18.23, 2.42], [-11.2, 4.99], [-11.33, .08]]) {
    const du = u - hub, dv = v - axis, l = Math.hypot(du, dv);
    const blade = (a: number, b: number, h: number, c: Paint) => {
      const x = U + hub + du * (a + b) * .5, z = -axis - dv * (a + b) * .5;
      s.box(f.x(x, z), f.z(x, z), f.zero + 22.4 + h, f.zero + 22.47 + h, (b - a) * l, .344,
        (f.rx * du - f.nx * dv) / l, (f.rz * du - f.nz * dv) / l, c, 63);
    };
    blade(.12, .937, 0, black);
    blade(.937, 1, 0, grey);
    bar(s, p(hub, axis, 22.45), p(hub + du * .22, axis + dv * .22, 22.44), .077, .045, 6, truss);
  }

  // The smaller rotor stands perpendicular to the main one.
  const a = -5.98, b = 21.48, v = 1.96;
  bar(s, p(a, v, b), p(a, axis, b), .114, .099, 8, grey);
  for (let i = 0; i < 3; i++) {
    const angle = i * 2 * Math.PI / 3 + .52, x = Math.cos(angle), y = Math.sin(angle);
    const at = (t: number, off: number, side: number) => p(a + t * x - off * y, v + side, b + t * y + off * x);
    for (const [lo, hi, c] of [[.04, .62, tip], [.62, .77, paintRed], [.77, .92, tip]] as const) {
      for (const sign of [-1, 1]) {
        const q = .024 * sign, l = .077 * sign;
        s.quad(at(lo, l, q), at(hi, l, q), at(hi, -l, q), at(lo, -l, q), c);
        s.quad(at(lo, l, -q), at(hi, l, -q), at(hi, l, q), at(lo, l, q), c);
      }
    }
    s.quad(at(.92, .077, -.024), at(.92, -.077, -.024), at(.92, -.077, .024), at(.92, .077, .024), tip);
  }
  disc(s, ...p(a, v - .031, b), f.nx, f.nz, .119, 8, grey);
  for (const [u, v] of [[-15.52, axis], [-12.98, axis - 1.08], [-12.98, axis + 1.08]]) {
    const q = p(u, v, 19.81);
    bar(s, q, p(u, (v + axis) / 2, 20.58), .051, .074, 7, grey);
    bar(s, q, p(u - .57, (v + axis) / 2, 20.23), .036, .056, 6, grey);
    bar(s, p(u, v - .113, 19.81), p(u, v + .113, 19.81), .22, .22, 10, tyre);
    for (const sign of [-1, 1]) {
      const t = p(u, v - sign * .113, 19.81);
      disc(s, ...t, f.nx * sign, f.nz * sign, .22, 10, tyre);
      disc(s, ...p(u, v - sign * .117, 19.81), f.nx * sign, f.nz * sign, .104, 10, grey);
    }
  }
  box(-9.59, axis, 19.12, 21.04, .087, .087, truss);
  for (const u of [-10.45, -8.75]) bar(s, p(-9.59, axis, 20.68), p(u, axis, 19.12), .043, .043, 6, black);
}

export function addExhibit(s: Solids, f: Plane, near: boolean) {
  const p = (u: number, v: number, h: number) => f.p(U + u, h, -v);
  const front = (u: number) => .89 - 1.03 * (1 - ((u + 13) / 4.07) ** 2);
  const deck = (u: number, v: number, a: number, b: number) => {
    s.quad(p(u, v, 19.59), p(a, b, 19.59), p(a, 5.25, 19.59), p(u, 5.25, 19.59), stone);
    s.quad(p(u, v, 19.03), p(a, b, 19.03), p(a, b, 19.59), p(u, v, 19.59), concrete);
    s.quad(p(a, 5.25, 19.03), p(u, 5.25, 19.03), p(u, 5.25, 19.59), p(a, 5.25, 19.59), concrete);
    s.quad(p(u, 5.25, 19.03), p(a, 5.25, 19.03), p(a, b, 19.03), p(u, v, 19.03), concrete);
  };
  function handrail(u: number, v: number, a: number, b: number, y: number, h: number, fence: boolean) {
    // Thin stiles leave the fuselage visible through the safety rail.
    if (fence) {
      const count = Math.ceil(Math.hypot(a - u, b - v) / .165);
      for (let i = 1; i < count; i++) {
        const x = u + (a - u) * i / count, z = v + (b - v) * i / count;
        f.box(s, U + x - .009, U + x + .009, y + .22, h, -z - .009, -z + .009, grey, 15);
      }
    }
    bar(s, p(u, v, h), p(a, b, h), .041, .041, 6, silver);
    bar(s, p(u, v, y + .22), p(a, b, y + .22), .023, .023, 5, grey);
    bar(s, p(u, v, y), p(u, v, h), .043, .043, 6, truss);
  }
  const count = near ? 14 : 6;
  for (let i = 0; i < count; i++) {
    const u = -17.07 + i * 8.14 / count, a = -17.07 + (i + 1) * 8.14 / count;
    deck(u, front(u), a, front(a));
    if (!near) continue;
    handrail(u, front(u), a, front(a), 19.56, 21.26, true);
    handrail(a, 5.25, u, 5.25, 19.56, 20.75, false);
  }
  for (const side of [-1, 1]) {
    const u = -13 + side * 4.07, v = u + side * .03;
    s.quad(p(u, .89, 19.03), p(u, 5.25, 19.03), p(u, 5.25, 19.59), p(u, .89, 19.59), concrete);
    s.quad(p(u, 5.25, 19.03), p(u, .89, 19.03), p(u, .89, 19.59), p(u, 5.25, 19.59), concrete);
    if (near) for (let i = 0; i < 4; i++) handrail(v, .89 + i * 1.09, v, .89 + (i + 1) * 1.09, 19.56, 20.75, true);
  }
  if (!near) {
    // Keep the red body, the dark cockpit and the broadside blade
    // visible from the next sheet, omitting the secondary fittings.
    bar(s, p(-16.32, 2.38, 20.6), p(-14.64, 2.38, 20.86), .23, .84, 7, cockpit);
    bar(s, p(-14.64, 2.38, 20.86), p(-12.73, 2.38, 20.9), .84, .79, 7, paintRed);
    bar(s, p(-12.73, 2.38, 20.9), p(-5.79, 2.38, 21.52), .79, .14, 7, paintRed);
    f.box(s, U - 7.92, U - 7.15, 21.41, 21.69, -3.71, -1.05, paintRed, 63);
    f.box(s, U - 13.38, U - 13.08, 21.61, 22.48, -2.5, -2.26, grey, 31);
    f.box(s, U - 18.23, U - 13.1, 22.4, 22.47, -2.57, -2.23, black, 63);
    for (const v of [.08, 4.99]) bar(s, p(-13.23, 2.38, 22.43), p(-11.25, v, 22.43), .113, .113, 4, black);
    return;
  }
  for (let i = 0; i < 18; i++) {
    const u = -20.42 + i * 1.12;
    if (u < -17.87 || u > -9.3) handrail(u, .41, u + 1.12, .41, 19.1, 20.02, false);
  }
  // The small access landing and the line of plant along the back.
  for (let i = 0; i < 3; i++) {
    f.box(s, U - 14.84, U - 12.86, 19.1, 19.59 - i * .159, -5.84 - i * .37, -5.25 - i * .37, concrete, 31);
  }
  for (const u of [-19.42, -16.93, -14.74, -10.3]) {
    f.box(s, U + u - .83, U + u + .83, 19.09, 20.51, -11.77, -10.27, grey, 31);
    f.box(s, U + u - .89, U + u + .89, 20.5, 20.63, -11.81, -10.23, silver, 31);
    for (let i = 0; i < 6; i++) {
      const h = 19.22 + .198 * i;
      f.box(s, U + u - .71, U + u + .71, h, h + .124, -10.27, -10.219, truss, 8);
    }
  }
  aircraft(s, f);
}
