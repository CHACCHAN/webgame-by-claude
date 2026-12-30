// Surveyed penthouses, the overhanging sign box on the south tower,
// and the net behind it. Elevations are absolute, as in the deck.
import type { Building } from './format';
import { MAT as M, edge, name, panel } from './halcParts';
import { halcPerimeter } from './halcPlan';
import type { HouseOut } from './houses';
import { ears, type Paint, type Solids, type V3 } from './mesh';
import { bar } from './shapes';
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
  name(boards, face, face.L / 2, 72.83, 8.7, 3.23, -.82, false);
  for (let i = 0; i < 4; i++) {
    const f = edge(p, i);
    // On the two short faces the second line occupies the case
    // itself. The larger lines face the station and the rear street.
    const short = !(i % 2), left = .108 * f.L, right = f.L - left;
    f.box(s, left, right, 77.56, 82.59, -.045, .091, M.frame);
    name(boards, f, f.L / 2, 77.83, f.L * .69, 4.44, .15, false);
    name(boards, f, f.L / 2, 83.27, f.L * .78, short ? 2.93 : 3.53, .096, true);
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

// The frame is visible through a layer of fine wire. Only the street
// mesh has a cutout. Distant views keep the open frame.
function net(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, wire = o.street?.tall;
  const P = (i: number, j: number, y: number) => f.p(26.42 + 7.24 * i, y, -7.36 - 5.93 * j);
  const h = [79.42, 78.13, 76.91, 75.86, 74.84];
  const beam = (p: V3, q: V3, r = .074) => bar(s, p, q, r, r, 4, M.beam);
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    const a = P(i, j, h[j]), b = P(i, j, 69.4);
    if (i === 0 || i === 4 || !j || j === 4) beam(a, b, .137);
    if (i < 4) beam(a, P(i + 1, j, h[j]), !j ? .105 : .071);
    if (j < 4) beam(a, P(i, j + 1, h[j + 1]));
    if (!near) continue;
    if (i < 4 && (!j || j === 4)) {
      const l = P(i + 1, j, h[j]), r = P(i + 1, j, 69.4);
      beam(P(i, j, 74.45), P(i + 1, j, 74.45));
      if (j) wire?.quad(b, a, l, r, M.net);
      else wire?.quad(b, r, l, a, M.net);
    }
    if (j < 4 && (!i || i === 4)) {
      const l = P(i, j + 1, h[j + 1]), r = P(i, j + 1, 69.4);
      if (i) wire?.quad(b, r, l, a, M.net);
      else wire?.quad(b, a, l, r, M.net);
    }
    if (i < 4 && j < 4 && wire) {
      // Sag between the trusses. Each boundary line meets the beam.
      const m = P(i + .5, j + .5, (h[j] + h[j + 1]) / 2 - .59);
      const rim = [a, P(i + 1, j, h[j]), P(i + 1, j + 1, h[j + 1]), P(i, j + 1, h[j + 1])];
      for (let k = 0; k < 4; k++) wire.tri(rim[k], rim[(k + 1) % 4], m, M.net);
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
    if (i === 11) panel(s, f, 0, f.L, 35, 69.4, 0, M.sill);
    f.box(s, 0, f.L, 69.4, 69.9, -.27, 0, M.wall, 31);
    if (f.L < 1.6 || i >= 9 && i <= 12) continue;
    // Low rail at the edge; the high screen is set back from it.
    f.box(s, 0, f.L, 71.93, 72.02, -1.28, -1.18, M.edge, 63);
    const n = Math.ceil(f.L / (near ? 2.35 : 5.9));
    for (let j = 0; j < n; j++) {
      const x = f.L * (j + .5) / n;
      f.box(s, x - .04, x + .04, 69.37, 72.32, -1.26, -1.19, M.edge, 31);
    }
    if (near) {
      f.box(s, 0, f.L, 71.27, 71.35, -1.27, -1.19, M.edge, 63);
      if (o.street) panel(o.street.tall, f, 0, f.L, 69.63, 71.96, -1.225, M.net);
    }
  }
  for (const k of [4, 9, 12, 13, 14, 17, 21, 33]) {
    const q = ring(k), h = (b.base + b.roofs[k].y[0]) / 10;
    const low = k === 12 || k === 14 ? 35 : 69.38;
    lid(s, q, h, M.roof);
    for (let i = 0; i < q.length / 2; i++) {
      const f = edge(q, i);
      if (k === 12 && (i === 0 || i === 1) || k === 14 && (i === 1 || i === 2)) continue;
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
  net(o, edge(p, 2), near);
}
