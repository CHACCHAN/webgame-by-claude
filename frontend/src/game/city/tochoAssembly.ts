// Central pavilion of the Tokyo Metropolitan Assembly. The outer walls
// keep the vertex order of the sheet. Only the entrance under the drum
// differs from the high footprint (tochoPlan).
import type { Building } from './format';
import type { HouseOut, pack565 } from './houses';
import { Assembly, STONE as K, slab } from './tochoStone';
import { enter } from './tochoEntry';
import { courses, drum, gallery } from './tochoDrum';
import { tochoFront } from './tochoFront';
import { Plane } from './shops';

function flank(a: Assembly, f: Plane, side: number) {
  const { out, near } = a, w = f.L, s = out.solids;
  const base = 34, top = 70;
  // Return between the plaza colonnade and the building slab.
  if (w < 21) {
    slab(out, f, 0, w, base, top, K.wall);
    courses(a, f, 36, 70, 20);
    return;
  }
  const gap = 1.57, windows = 11;
  slab(out, f, 0, w, base, 40.02, K.wall);
  slab(out, f, 0, w, 66.89, top, K.wall);
  a.pane(f, gap, w - gap, 40.02, 66.89, windows, side, 0, '#333b3e', 7);
  for (const u of [0, w - gap]) slab(out, f, u, u + gap, 40.02, 66.89, K.wall);
  for (let i = 1; i < 7; i++) {
    const y = 40.02 + i * 26.87 / 7;
    slab(out, f, gap, w - gap, y - .74, y + .74, K.lintel, .034);
  }
  for (let i = 0; i <= windows; i++) {
    const u = gap + i * (w - gap * 2) / windows;
    f.box(s, u - .34, u + .34, 40.02, 66.89, -.01, near ? .17 : .07, K.wall, near ? 11 : 8);
  }
  courses(a, f, 66.89, 70, 3);
}

export function addAssembly(out: HouseOut, b: Building, p: number[], near: boolean, code: typeof pack565) {
  const a = new Assembly(out, near, code, -1536, 1024);
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n, x = p[2 * i], z = p[2 * i + 1], X = p[2 * k], Z = p[2 * k + 1];
    if (near) out.stops.push(x, z, X, Z, b.base / 10 - 1.2, (b.base + b.height) / 10);
    const f = new Plane(x, z, X, Z, 0, Math.hypot(x - X, z - Z));
    if (i < 3 || (i >= 14 && i < 18) || i === 27) {
      slab(out, f, 0, f.L, 34, 64.12, K.wall);
      courses(a, f, 35.5, 64.12, 19);
    } else if (i === 18 || i === 19 || i === 25 || i === 26) flank(a, f, i);
  }
  enter(a);
  gallery(a);
  drum(a);
  tochoFront(a);

  // Cap the end walls, leaving the curved drum at full height.
  a.block(64, -21.6, 87.95, 21.6, 69.92, 69.96, K.cap, 16);
  for (const sign of [-1, 1]) {
    const end = sign > 0 ? 25.64 : -26.05, inner = sign * 21.6;
    const x = sign > 0 ? 88.39 : 88.2;
    a.block(61.26, Math.min(end, inner), x, Math.max(end, inner), 69.89, 70, K.cap, 31);
    const lo = Math.min(16.3 * sign, inner), hi = Math.max(16.3 * sign, inner);
    a.block(87.94, lo, x, hi, 69.93, 69.96, K.cap, 16);
    a.block(60.59, Math.min(inner, inner - .8 * sign), 64, Math.max(inner, inner - .8 * sign), 64.12, 69.99, K.wall, 31);
  }
}
