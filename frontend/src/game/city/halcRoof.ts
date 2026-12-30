// Surveyed penthouses, the overhanging sign box on the south tower,
// and the net behind it. Elevations are absolute, as in the deck.
import type { Building } from './format';
import { MAT as M, district, edge, name, panel } from './halcParts';
import { halcPerimeter } from './halcPlan';
import type { HouseOut } from './houses';
import { STUFF, ears, type Paint, type Solids, type V3 } from './mesh';
import { bar, disc } from './shapes';
import type { Plane } from './shops';

function lid(s: Solids, p: number[], y: number, finish: Paint) {
  const t = ears(p), at = (k: number): V3 => [p[k * 2], y, p[k * 2 + 1]];
  for (let i = 0; i < t.length; i += 3) s.tri(at(t[i]), at(t[i + 2]), at(t[i + 1]), finish);
}

function head(o: HouseOut, p: number[], near: boolean) {
  const s = o.solids, boards = o.street?.tall ?? s;
  // The support is narrower than the cap. Its four shoulders remain
  // visible from the street below the overhanging name.
  const face = edge(p, 1);
  face.box(s, 1.56, face.L - 1.56, 69.33, 76.45, -8.09, -.87, M.blue, 15);
  face.box(s, 0, face.L, 76.45, 87.7, -8.98, 0, M.wall, 63);
  district(boards, face, face.L / 2, 72.83, 8.7, 3.23, -.663, M.paper, near ? .21 : 0);
  for (let i = 0; i < 4; i++) {
    const f = edge(p, i);
    // On the two short faces the second line occupies the case
    // itself. The larger lines face the station and the rear street.
    const short = !(i % 2), left = .108 * f.L, right = f.L - left;
    f.box(s, left, right, 77.56, 82.59, -.045, .091, M.frame);
    name(boards, f, f.L / 2, 77.83, f.L * .69, 4.44, .298, false, M.paper, near ? .21 : 0);
    name(boards, f, f.L / 2, 83.27, f.L * .78, short ? 2.93 : 3.53, .245, true, M.red, near ? .25 : 0);
    f.box(s, 0, f.L, 87.7, 87.82, -.21, 0, M.edge, 27);
    if (!near) continue;
    f.box(s, 0, f.L, 76.46, 76.54, 0, .063, M.frame, 56);
    for (let k = 1; k < (short ? 6 : 12); k++) {
      const a = k * f.L / (short ? 6 : 12);
      panel(s, f, a - .012, a + .012, 76.56, 87.65, .029, M.sill);
    }
  }
  const [x, , z] = face.p(1.22, 0, -7.84);
  s.tube(x, z, 87.7, 88.32, .162, .104, 6, M.frame);
  s.tube(x, z, 88.32, 90.48, .059, .024, 5, M.edge);
}

// A wire deck on the street batch would draw as a solid rectangle:
// its material has no alpha mask. Form a physical open mesh of narrow
// ribbons, supported halfway down and tied to the top truss at its ends.
// The fine squares become sparse battens at a distance.
function net(s: Solids, f: Plane, near: boolean) {
  const P = (i: number, j: number, y: number) => f.p(26.42 + 7.24 * i, y, -7.36 - 5.93 * j);
  const h = [79.42, 78.13, 76.91, 75.86, 74.84];
  const beam = (p: V3, q: V3, r = .074) => bar(s, p, q, r, r, 4, M.beam);
  const between = (a: V3, b: V3, v: number): V3 =>
    [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, a[2] + (b[2] - a[2]) * v];
  const fence = (a: V3, b: V3, c: V3, d: V3) => {
    const n = Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / .452);
    for (let u = .5; u < n; u++) {
      const x = (u - .088) / n, y = (u + .088) / n;
      s.quad(between(a, b, x), between(a, b, y), between(d, c, y), between(d, c, x), M.net);
    }
    const [x, z] = [(b[2] - a[2]) * .003, (a[0] - b[0]) * .003];
    const offset = ([u, y, v]: V3): V3 => [u + x, y, v + z];
    const m = Math.round((d[1] + c[1] - 138.8) / .778);
    for (let v = 1; v < m; v++) {
      const u = (v - .068) / m, w = (v + .068) / m;
      s.quad(offset(between(a, d, u)), offset(between(b, c, u)),
        offset(between(b, c, w)), offset(between(a, d, w)), M.net);
    }
    beam(a, c, .032);
    beam(b, d, .032);
  };
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    const a = P(i, j, h[j]), b = P(i, j, 69.4);
    if (i === 0 || i === 4 || !j || j === 4) beam(a, b, .137);
    if (i < 4) beam(a, P(i + 1, j, h[j]), !j ? .105 : .071);
    if (j < 4) beam(a, P(i, j + 1, h[j + 1]));
    if (!near) continue;
    if (i < 4 && (!j || j === 4)) {
      const l = P(i + 1, j, h[j]), r = P(i + 1, j, 69.4);
      beam(P(i, j, 74.45), P(i + 1, j, 74.45));
      if (j) fence(r, b, a, l);
      else fence(b, r, l, a);
    }
    if (j < 4 && (!i || i === 4)) {
      const l = P(i, j + 1, h[j + 1]), r = P(i, j + 1, 69.4);
      if (i) fence(b, r, l, a);
      else fence(r, b, a, l);
    }
    if (i >= 4 || j >= 4) continue;
    const roof = (u: number, v: number, dy: number) =>
      P(i + u, j + v, h[j] * (1 - v) + h[j + 1] * v + dy);
    // In the middle of the bay both directions sag together. Offset
    // the courses by one wire thickness to keep the crossings clean.
    for (let k = 1; k < 14; k++) {
      const v = k / 14, sag = -.49 * (1 - Math.abs(2 * v - 1));
      for (let m = 0; m < 2; m++) {
        const a = m * .5, b = a + .5, y = m ? sag : 0, z = m ? 0 : sag;
        s.quad(roof(v - .006, a, y), roof(v + .006, a, y), roof(v + .006, b, z), roof(v - .006, b, z), M.net);
        s.quad(roof(a, v - .006, y - .019), roof(b, v - .006, z - .019),
          roof(b, v + .006, z - .019), roof(a, v + .006, y - .019), M.net);
      }
    }
  }
}

// Discharge hoods on the north penthouse, then the broad western
// louvre and the low equipment on either side of the net. Positions
// come from clusters above the roof planes, details from HA01/04.
function equipment(s: Solids, f: Plane, near: boolean) {
  f.box(s, 20.65, 26.36, 80.84, 85.79, -40.63, -39.71, M.wall, 31);
  f.box(s, 23.95, 26.34, 80.84, 85.79, -42.88, -40.65, M.wall, 31);
  f.box(s, 19.1, 26.59, 85.79, 86.43, -43.01, -39.59, M.edge, 63);
  f.box(s, -35.62, -29.54, 75.68, 78.49, -31.57, -25.22, M.sill, 31);
  f.box(s, -36.01, -29.42, 78.49, 78.72, -31.71, -25.09, M.edge, 63);
  for (const [u, v, radius] of [[21.54, -37.98, .81], [24.12, -38.12, .85], [28.34, -39.55, .9],
    [30.55, -39.55, .91], [32.75, -39.55, .91], [41.05, -38.49, 1.13], [43.83, -38.49, 1.16]]) {
    const h = 81.18 + radius, a = f.p(u, h + .17, v - 1.69), b = f.p(u, h, v);
    f.box(s, u - radius, u + radius, 80.88, h, v - 1.55, v - .25, M.frame, 15);
    bar(s, a, b, radius * .84, radius, 12, M.edge);
    for (const [p, dir] of [[a, -1], [b, 1]] as const)
      disc(s, ...p, dir * f.nx, dir * f.nz, (dir > 0 ? 1 : .84) * radius, 12, M.shadow);
    if (near) bar(s, b, f.p(u, h, v + .082), radius * 1.031, radius * 1.013, 12, M.sill);
  }
  if (!near) return;
  for (let i = 0; i < 9; i++)
    panel(s, f, -35.76, -29.67, 75.93 + i * .25, 76.1 + i * .25, -25.17, M.shadow);
  // Four exhaust grilles and their recessed common frame.
  f.box(s, 36.2, 41.98, 77.81, 79.83, -37.74, -37.11, M.edge);
  panel(s, f, 36.34, 41.85, 77.95, 79.69, -37.079, M.shadow);
  for (let k = 0; k < 4; k++) {
    const i = s.count;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const p = f.p(36.39 + 1.358 * k + a * 1.29, 78.175 + b * 1.29, -37.051);
      s.vertex(...p, f.nx, 0, f.nz, [a, b, 0, STUFF.fan]);
    }
    s.index.push3(i, i + 1, i + 2);
    s.index.push3(i, i + 2, i + 3);
  }
  // Two lower banks hide behind the silver wire at the eaves.
  for (const [u, n, v] of [[-3, 3, -5.41], [22.76, 1, -11.06], [40.1, 5, -3.55], [56.25, 3, -8.51]]) {
    f.box(s, u, u + n * 2.21, 69.36, 69.75, v - 1.95, v + .05, M.frame, 31);
    for (let k = 0; k < n; k++) {
      const x = u + k * 2.21, p = f.p(x + 1.08, 0, v - .95);
      f.box(s, x + .085, x + 2.125, 69.75, 71.08, v - 1.91, v, M.sill, 31);
      s.tube(p[0], p[2], 71.08, 71.34, .819, .711, 10, M.edge);
      s.tube(p[0], p[2], 71.34, 71.37, .621, .621, 10, M.shadow);
      for (let j = 0; j < 6; j++) panel(s, f, x + .152, x + 2.052, 69.83 + j * .19, 69.94 + j * .19, v + .021, M.frame);
    }
  }
}

// Inset the rail and join the two directions at the inset corner.
// The tower steps across this line, interrupting two of the rails.
function perimeter(s: Solids, ring: number[], i: number, f: Plane, near: boolean) {
  const n = ring.length / 2, d = 1.226;
  const mitre = (k: number, u: number) => {
    const g = edge(ring, (k + n) % n), t = f.rx * g.nx + f.rz * g.nz;
    return Math.abs(t) < .001 ? u : u - d * (1 - f.nx * g.nx - f.nz * g.nz) / t;
  };
  const a = mitre(i + 1, 0), b = mitre(i - 1, f.L);
  if (b - a < .05) return;
  const runs = i === 2 ? [[a, 6.04], [20.58, b]] : [[a, b]];
  for (const [left, right] of runs) {
    f.box(s, left, right, 71.93, 72.02, -1.28, -1.18, M.edge, 63);
    const count = Math.ceil((right - left) / (near ? 2.35 : 5.9));
    for (let j = 0; j < count; j++) {
      const x = left + (right - left) * j / count;
      f.box(s, x - .04, x + .04, 69.37, 72.32, -1.26, -1.19, M.edge, 31);
    }
    if (!near) continue;
    f.box(s, left, right, 71.27, 71.35, -1.27, -1.19, M.edge, 63);
    f.box(s, left, right, 70.55, 70.624, -1.27, -1.19, M.edge, 63);
    for (let k = 1; k < count * 6; k++) {
      if (k % 6 === 0) continue;
      const u = left + (right - left) * k / (count * 6);
      panel(s, f, u - .021, u + .021, 69.43, 71.96, -d, M.sill);
    }
  }
}

export function halcRoof(o: HouseOut, b: Building, p: number[], near: boolean) {
  const s = o.solids;
  // The two service ledges on the lower north street are 13 m below
  // the main roof. Their far corners are not part of the main plate.
  const ring = (i: number) => b.roofs[i].ring.map(n => n / 100);
  const body = halcPerimeter(p);
  lid(s, body, 69.4, M.roof);
  for (let i = 0; i < body.length / 2; i++) {
    const f = edge(body, i);
    if (i === 10) panel(s, f, 0, f.L, 59.2, 69.4, 0, M.sill);
    // The exposed return ends on the lower roof. Carrying it down
    // to street level splits the vestibule shared by the two slabs.
    if (i === 11) panel(s, f, 0, f.L, 56.5, 69.4, 0, M.sill);
    f.box(s, 0, f.L, 69.4, 69.9, -.27, 0, M.wall, 31);
    if (i < 9 || i > 12) perimeter(s, body, i, f, near);
  }
  for (const k of [4, 9, 12, 13, 14, 17, 21, 33]) {
    const q = ring(k), h = (b.base + b.roofs[k].y[0]) / 10;
    const low = k === 12 || k === 14 ? 35 : 69.38;
    lid(s, q, h, M.roof);
    for (let i = 0; i < q.length / 2; i++) {
      const f = edge(q, i);
      // The long street wall on the lower ledge has its own apertures.
      if (k === 12 && (i === 0 || i === 1 || i === 3) || k === 14 && (i === 1 || i === 2)) continue;
      const start = k === 14 && i === 0 ? 56.5 : low;
      panel(s, f, 0, f.L, start, h, 0, M.wall);
      if (h > 70 && f.L > 2 && near) {
        f.box(s, 0, f.L, h - .11, h + .08, -.12, .093, M.edge, 63);
        f.box(s, .12, f.L - .12, h - 2.39, h - 1.53, 0, .076, M.frame);
        for (let j = 0; j < 5; j++) panel(s, f, .12, f.L - .12, h - 2.31 + j * .16,
          h - 2.215 + j * .16, .101, M.shadow);
      }
    }
  }
  head(o, ring(3), near);
  const main = edge(p, 2);
  equipment(s, main, near);
  net(s, main, near);
}
