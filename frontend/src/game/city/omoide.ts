// The continuous covered walk from the eastern crossing around the
// corner to the station. Draw and collide on the tile beneath each bay.
import type { HouseOut } from './houses';
import { paint, STUFF, type Paint, type V3 } from './mesh';
import { columnAt, type Arcade, type Bent } from './omoidePlan';
import { northMouth } from './omoideLane';
import { toStation } from './omoideSigns';
import { bar } from './shapes';
import { Plane } from './shops';

const PANEL = paint('#c5c6c4', STUFF.metal), FOOT = paint('#575d61', STUFF.metal);
const JOINT = paint('#969995', STUFF.metal);
const COLUMN = paint('#d6d7d1', STUFF.paint), SHADOW = paint('#4d4742', STUFF.paint);
const SOFFIT = paint('#a19783', STUFF.paint), ROOF = paint('#888780', STUFF.seam);
const TUBE = paint('#f5eaca', STUFF.tube);

type Height = (x: number, z: number) => number;
function edge(x: number, z: number, u: number, v: number) {
  return new Plane(x, z, u, v, 0, Math.hypot(u - x, v - z));
}

// Outer and inner beam have the same level at every bent. Give each
// sheet the same corner on both sides of a joint, also across z = 768.
function bay(out: HouseOut, a: Bent, b: Bent, z0: number, near: boolean) {
  const s = out.solids;
  const point = (f: Bent, k: number, y: number): V3 =>
    [f[0] + 1024 + (f[2] - f[0]) * k, f[4] + y, f[1] - z0 + (f[3] - f[1]) * k];
  s.quad(point(a,0,0), point(b,0,0), point(b,1,0), point(a,1,0), ROOF);
  s.quad(point(a,1,-0.32), point(b,1,-0.32), point(b,0,-0.32), point(a,0,-0.32), SOFFIT);
  s.quad(point(b,1,-0.32), point(a,1,-0.32), point(a,1,0), point(b,1,0), FOOT);
  const fold = (u: number, v: number, c: Paint) =>
    s.quad(point(a,0,u), point(b,0,u), point(b,0,v), point(a,0,v), c);
  fold(-0.56, -0.51, FOOT);
  fold(-0.51, -0.045, PANEL);
  fold(-0.045, 0, COLUMN);
  s.quad(point(b,0,-0.56), point(a,0,-0.56), point(a,0,-0.32), point(b,0,-0.32), FOOT);
  if (!near) return;

  const f = edge(b[0] + 1024, b[1] - z0, a[0] + 1024, a[1] - z0);
  const count = Math.max(1, Math.round(f.L / 0.58));
  for (let i = 1; i < count; i++) {
    const x = f.L * i / count, y = a[4] + (b[4] - a[4]) * i / count;
    f.box(out.low, x - 0.008, x + 0.008, y - 0.506, y - 0.056, 0, 0.014, JOINT, 11);
  }
  if (f.L < 2.6) return;
  // Warm, inset strip under each long section of the louvred ceiling.
  const left = point(a,0.42,-0.32), right = point(b,0.42,-0.32);
  const v = edge(left[0], left[2], right[0], right[2]), u = v.L / 2, y = (left[1] + right[1]) / 2;
  v.box(out.low, u - 0.65, u + 0.65, y - 0.094, y + 0.082, -0.081, 0.081, COLUMN, 47);
  v.box(out.low, u - 0.6, u + 0.6, y - 0.115, y - 0.094, -0.05, 0.05, TUBE, 47);
  const r = Math.round(f.L / 1.37);
  for (let i = 1; i < r; i++) {
    const p = (k: number): V3 => {
      const x = point(a,k,-0.36), z = point(b,k,-0.36);
      return [x[0] + i * (z[0] - x[0]) / r, x[1] + i * (z[1] - x[1]) / r, x[2] + i * (z[2] - x[2]) / r];
    };
    const l = p(0.015), t = p(0.998);
    bar(out.low, l, t, 0.065, 0.065, 4, SHADOW);
  }
}

/** Four vertical rectangles enclose the square foot, in survey order. */
function support(out: HouseOut, f: Plane, u: number, ceiling: number, ground: Height) {
  const s = out.solids, x = f.x(u), z = f.z(u), y = ground(x,z);
  f.box(s, u - 0.083, u + 0.083, y - 0.22, ceiling, -0.083, 0.083, COLUMN, 15);
  f.box(out.low, u - 0.11, u + 0.11, y - 0.22, y + 0.27, -0.11, 0.11, FOOT, 31);
  f.box(out.low, u - 0.111, u + 0.111, ceiling - 0.26, ceiling, -0.111, 0.111, FOOT, 47);
  const c = 0.1;
  const ring = [[-c,-c], [c,-c], [c,c], [-c,c]].map(([i,j]) => [f.x(u+i,j), f.z(u+i,j)]);
  ring.forEach(([ax,az], i) => out.stops.push(ax, az, ...ring[(i + 1) % 4], y - 0.3, ceiling));
  // A short diagonal knee carries the transverse beam.
  bar(out.low, f.p(u,ceiling - 0.67,0), f.p(u + 0.61,ceiling - 0.045,0), 0.042, 0.042, 6, FOOT);
}

export function addArcade(out: HouseOut, { z0, frames, columns, house }: Arcade, ground: Height | null) {
  const s = out.solids;
  if (house && ground) northMouth(out);
  for (let i = 0; i < frames.length; i++) {
    const a = frames[i], [x,z,u,v,top] = a;
    if (i) bay(out, frames[i-1], a, z0, !!ground);
    const f = edge(u + 1024, v - z0, x + 1024, z - z0);
    const first = house && !i, last = !house && i === frames.length - 1;
    if (first || last) {
      const face = last ? f : edge(f.bx, f.bz, f.ax, f.az);
      face.box(s, 0, face.L, top - 0.56, top, -0.06, 0, PANEL, 8);
      if (last && ground) toStation(out, new Plane(f.ax, f.az, f.bx, f.bz, ground(f.bx, f.bz), f.L), top);
    }
    if (!ground || last || (z === 768 && house)) continue;
    f.box(out.low, 0.016, f.L, top - 0.54, top - 0.32, -0.058, 0.058, FOOT, 47);
    if (columns.includes(a)) {
      const [cx,cz] = columnAt(a);
      support(out, f, Math.hypot(cx - x, cz - z), top - 0.46, ground);
    }
  }
}
