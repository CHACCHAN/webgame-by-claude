// West exit. The podium is exactly the packed outline. The two buildings
// rise out of its deck into the ordinary near and far wall/solid streams.
import { COCOON, HALL, fold, frame, hallPoint, salon, storeys } from './cocoonShape';
import type { Building } from './format';
import { CLAD } from './cladding';
import { FRONT, HAS } from './fronts';
import type { Face, HouseOut } from './houses';
import { STUFF, ears, hash, paint, type Paint, type Solids, type V3 } from './mesh';

const { half, base, top, deck, rx, ry, eye } = COCOON, tau = 2 * Math.PI;
const silk = paint('#e2e4e4', STUFF.paint), edge = paint('#c6c9cc', STUFF.paint);
const aluminium = paint('#a2a9ae', STUFF.metal), dark = paint('#28323f', STUFF.metal);
const silver = paint('#c7cbd0', STUFF.paint), concrete = paint('#92989b', STUFF.concrete);
const glass = paint('#213244', STUFF.glass);
const ocean = paint('#405f73', STUFF.glass), blue = paint('#3b586d', STUFF.glass);
const spandrel = paint('#626f7c', STUFF.metal), mullion = paint('#7f939f', STUFF.paint);
type Colour = (hex: string) => number;

function windows(pack: Colour, seed: number, bays: number, colour: string, floor = 4, storeys = 49): Face {
  return {
    front: FRONT.curtain, clad: CLAD.curtain, seed, bays, storeys, age: 1, has: HAS.home,
    ground: floor, storey: floor, colour: pack(colour),
  };
}

function podium({ walls, solids: s, stops }: HouseOut, b: Building, P: number[], near: boolean, pack: Colour) {
  const cap = base + deck, n = P.length / 2;
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n;
    const x = P[2 * j], z = P[2 * j + 1], X = P[2 * k], Z = P[2 * k + 1], L = Math.hypot(X - x, Z - z);
    const f = windows(pack, 736 + j, Math.max(1, Math.round(L / 1.53)), '#39434b', deck, 1);
    if (j < 8 || j > 20) {
      f.front = FRONT.office;
      f.under = CLAD.granite;
      f.colour = pack('#828689');
      f.bays = Math.max(1, Math.round(L / 2.6));
    }
    if (j === 9 || j === 12 || j === 34) f.has = HAS.lobby;
    walls.add(x, z, X, Z, base - 5, cap, cap, base, 0, L, f);
    if (!near) continue;
    stops.push(x, z, X, Z, base - 1.2, base + b.height / 10);
    // A two-piece fascia, no posts or steps on the pavement.
    const dx = (X - x) / L, dz = (Z - z) / L;
    const band = (y: number, h: number, d: number, colour: Paint) =>
      s.box((x + X) / 2, (z + Z) / 2, y - h, y, L, d, dx, dz, colour, 0b110100);
    band(cap - 0.26, 0.31, 0.17, dark);
    band(cap + 0.1, 0.36, 0.25, silver);
  }
  const t = ears(P), off = s.count;
  for (let j = 0; j < n; j++) s.vertex(P[2 * j], cap, P[2 * j + 1], 0, 1, 0, concrete);
  for (let j = 0; j < t.length; j += 3) s.index.push3(off + t[j], off + t[j + 2], off + t[j + 1]);
}

/** Each lattice bar lies on one sloping panel. Clip its centre line to the
 * oval high window before giving it width. Crossing bars alternate depth. */
function brace(s: Solids, i: number, h: number, H: number, u: number, v: number, w: number, d: number, c: Paint) {
  const part = (a: number, b: number) => {
    if (b - a < 0.001) return;
    const p = (t: number, side: number) => frame(i, h + (H - h) * t,
      Math.max(-half, Math.min(half, u + (v - u) * t + w * side / 2)), d);
    s.quad(p(a, 1), p(a, -1), p(b, -1), p(b, 1), c);
  };
  if (H < eye - ry || h > eye + ry) return part(0, 1);
  const x = u / rx, y = (h - eye) / ry, dx = (v - u) / rx, dy = (H - h) / ry;
  const A = dx * dx + dy * dy, B = x * dx + y * dy, D = B * B - A * (x * x + y * y - 1);
  if (D <= 0) return part(0, 1);
  part(0, Math.min(1, (-B - Math.sqrt(D)) / A));
  part(Math.max(0, (-B + Math.sqrt(D)) / A), 1);
}

function grille(s: Solids, i: number, k: number, h: number, H: number, near: boolean) {
  // Six lozenges across the white strip. The slim secondary diagonals
  // weave in the opposite direction, some over two cells.
  const pitch = half / 6;
  for (let j = 0; j < 12; j++) {
    const a = j * pitch - half, b = a + pitch, turn = (j + k) % 2;
    brace(s, i, h, H, turn ? a : b, turn ? b : a, 0.59, turn ? 0.14 : 0.21, turn ? edge : silk);
    const r = hash(k * 12 + j, 719 + i);
    if (near && r < 0.27) {
      // The shallower members span three half-cells. Land both ends on
      // joints of the main frame, including at a return.
      const u = turn ? a : b, v = u + 3 * (turn ? pitch : -pitch);
      if (Math.abs(v) <= half + 1e-6) brace(s, i, h, H, u, v, 0.34, turn ? 0.07 : 0.29, edge);
    }
  }
  // The same pattern turns around both sides into the recessed glazing.
  for (const sign of [-1, 1]) {
    const p = (y: number, t: number, d: number) => frame(i, y, sign * (half + d), -fold(y) * t);
    const face = (q: V3, r: V3, t: V3, u: V3, c: Paint) => {
      if (sign === 1) s.quad(q, r, t, u, c);
      else s.quad(r, q, u, t, c);
    };
    for (let j = 0; j < 2; j++) {
      const a = (k + j) % 2, b = 1 - a;
      const p0 = (y: number, n: number, du: number) =>
        p(y, Math.max(0, Math.min(1, (j + n) / 2 + du)), j ? 0.13 : 0.06);
      face(p0(h, a, 0.048), p0(h, a, -0.048), p0(H, b, -0.048), p0(H, b, 0.048), edge);
    }
    face(p(h, 0.04, 0.21), p(h, -0.025, 0.21), p(H, -0.025, 0.21), p(H, 0.04, 0.21), aluminium);
    const u = sign * (half - 0.095);
    brace(s, i, h, H, u, u, 0.19, 0.35, silver);
  }
}

function eyeFrame(s: Solids, i: number) {
  // Curved silver reveal and dark inner lip. Both follow the full profile
  // rather than the inclined plane between the ends of the window.
  const p = (a: number, w: number, d: number) => frame(i, eye + (ry + w) * Math.sin(a), (rx + w) * Math.cos(a), d);
  for (let j = 0; j < 48; j++) {
    const a = j * tau / 48, b = (j + 1) * tau / 48;
    s.quad(p(b, 0.52, 0.41), p(a, 0.52, 0.41), p(a, -0.36, 0.41), p(b, -0.36, 0.41), silk);
    s.quad(p(b, -0.36, 0.41), p(a, -0.36, 0.41), p(a, -0.46, -0.03), p(b, -0.46, -0.03), dark);
    s.quad(p(a, 0.52, 0.41), p(b, 0.52, 0.41), p(b, 0.58, -0.03), p(a, 0.58, -0.03), aluminium);
  }
  for (let j = -4; j <= 4; j++) {
    const u = 1.47 * j, y = Math.sqrt(1 - (u / rx) ** 2) * ry;
    for (let k = 0; k < 6; k++) {
      const a = eye - y + k * y / 3, b = eye - y + (k + 1) * y / 3;
      s.quad(frame(i, a, u + 0.065, 0.09), frame(i, a, u - 0.065, 0.09),
        frame(i, b, u - 0.065, 0.09), frame(i, b, u + 0.065, 0.09), aluminium);
    }
  }
}

function tower({ walls, solids: s }: HouseOut, near: boolean, pack: Colour) {
  const levels = storeys(), cells = near ? 6 : 4;
  for (let i = 0; i < 3; i++) {
    const main = windows(pack, 1272 + i, 18, '#3d4b57');
    const side = windows(pack, 1282 + i, 4, '#303e4b');
    const lounge = windows(pack, 1292 + i, 12, '#355264');
    for (let k = 0; k < levels.length - 1; k++) {
      const h = levels[k], H = levels[k + 1], v = k * main.storey, V = v + main.storey, L = 2 * half;
      walls.panel([frame(i, h, half), frame(i, h, -half), frame(i, H, -half), frame(i, H, half)],
        0, v, L, V, L, 49 * main.storey, main);
      for (const sign of [-1, 1]) {
        const p = (y: number, outside: boolean) => frame(i, y, sign * half, outside ? 0 : -fold(y));
        walls.panel([p(h, sign < 0), p(h, sign > 0), p(H, sign > 0), p(H, sign < 0)],
          0, v, 5.84, V, 5.84, 49 * side.storey, side);
      }
      // Behind each fold is one curved lounge. A metal spandrel at
      // every third floor follows its narrowing width.
      for (let j = 0; j < cells; j++) {
        const a = j / cells, b = (j + 1) / cells;
        const points = [salon(i, h, b), salon(i, h, a), salon(i, H, a), salon(i, H, b)] as const;
        // Only the lower third has occupied rooms. Above it two storeys
        // of blue coated glass meet along a vertical mullion.
        if (k % 3 === 0 && h < 188) {
          walls.panel(points, 18 * (1 - b), v, 18 * (1 - a), V, 18, 49 * lounge.storey, lounge);
          s.quad(salon(i, h, b, 0.08), salon(i, h, a, 0.08),
            salon(i, h + 0.78, a, 0.08), salon(i, h + 0.78, b, 0.08), spandrel);
        } else {
          s.quad(...points, j % 3 === 1 ? ocean : blue);
        }
        if (j && h < 187) {
          s.quad(salon(i, h, a + 0.005, 0.15), salon(i, h, a - 0.005, 0.15),
            salon(i, H, a - 0.005, 0.15), salon(i, H, a + 0.005, 0.15), mullion);
        }
      }
      grille(s, i, k, h, H, near);
    }
    eyeFrame(s, i);
    // Close the small triangular crown along its folded perimeter.
    const boundary = [frame(i, top, -half), frame(i, top, half)];
    for (let j = 0; j <= cells; j++) boundary.push(salon(i, top, j / cells));
    boundary.push(frame((i + 1) % 3, top, -half));
    const centre: V3 = [COCOON.x, base + top, COCOON.z];
    for (let j = 1; j < boundary.length; j++) s.tri(centre, boundary[j], boundary[j - 1], aluminium);
  }
}

/** The camera at the west bus stands looks straight under the overhang.
 * Keep a solid rectangular transition above the glazed entrance. */
function hallSupport(s: Solids) {
  const { x, z, sill } = HALL;
  const lo = base + deck, hi = base + sill, w = 25.2, d = 29.8;
  s.box(x, z, lo, hi + 0.45, w, d, 1, 0, concrete);
  s.box(x, z, lo + 0.2, hi - 0.22, w + 0.15, d + 0.15, 1, 0, dark, 15);
  for (const side of [-1, 1]) {
    for (let i = -8; i <= 8; i++) s.box(x + 1.53 * i, z + side * d / 2,
      lo + 0.1, hi, 0.19, 0.36, 1, 0, silver, side > 0 ? 11 : 7);
    for (let i = -9; i <= 9; i++) s.box(x + side * w / 2, z + 1.57 * i,
      lo + 0.1, hi, 0.36, 0.19, 1, 0, silver, side > 0 ? 13 : 14);
  }
}

/** The hall has staggered courses of triangular panels. Only the downward
 * triangles on the south side open to glass up to the shoulder. */
function hall(s: Solids, near: boolean) {
  const rows = [HALL.sill, 8.05, 9.97, 11.98, 14.08, HALL.waist, 18.68, 21, 23.15, 25.21, 26.94, 28.25, 29.14, HALL.top];
  const n = 40, p = (j: number, k: number) => hallPoint(rows[j], (k + j / 2) * tau / n);
  const seam = paint('#aeb4bb', STUFF.paint), shade = paint('#d3d6dc', STUFF.paint);
  const panel = (a: V3, b: V3, c: V3, colour: Paint) => {
    if (!near) return s.tri(a, b, c, colour);
    s.tri(a, b, c, seam);
    // Lift each facing in its own normal direction to leave a joint.
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const m = 0.046 / Math.hypot(x, y, z);
    const inset = (v: V3): V3 => [
      0.97 * v[0] + 0.01 * (a[0] + b[0] + c[0]) + x * m,
      0.97 * v[1] + 0.01 * (a[1] + b[1] + c[1]) + y * m,
      0.97 * v[2] + 0.01 * (a[2] + b[2] + c[2]) + z * m,
    ];
    s.tri(inset(a), inset(b), inset(c), colour);
  };
  const centre: V3 = [HALL.x, base + HALL.sill, HALL.z];
  for (let k = 0; k < n; k++) s.tri(centre, p(0, k), p(0, k + 1), dark);
  for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < n; k++) {
    const a = p(j, k), b = p(j, k + 1), c = p(j + 1, k);
    panel(b, a, c, hash(j, k) < 0.65 ? silk : shade);
    if (j + 2 === rows.length) continue;
    const angle = (k + j / 2) * tau / n;
    const window = j === 0 || (j < 8 && Math.cos(angle - 1.41) > 0.16 + j * 0.095);
    panel(a, p(j + 1, k - 1), c, window ? glass : hash(k, j) < 0.75 ? shade : silver);
  }
}

export function addCocoon(out: HouseOut, b: Building, P: number[], near: boolean, pack: Colour) {
  podium(out, b, P, near, pack);
  tower(out, near, pack);
  hallSupport(out.solids);
  hall(out.solids, near);
}
