// 新宿御苑, 新宿門 and the information centre. Measured from the public
// works plans and the two views in docs/realism/gyoen. No new textures.
import type { Tile } from './format';
import { frontRoom, PANE } from './glazing';
import { centreFront, gateAt, gateCorners, gateParts } from './gyoenLot';
import type { HouseOut } from './houses';
import { STUFF, ears, paint, type Paint, type Solids } from './mesh';
import { Plane } from './shops';
import { HALL } from './signs';

const granite = paint('#acaba7', STUFF.stone), cap = paint('#cecdca', STUFF.stone);
const plinth = paint('#827e78', STUFF.stone), joint = paint('#77736e', STUFF.concrete);
const iron = paint('#302d29', STUFF.metal), brass = paint('#947a50', STUFF.metal);
const plaster = paint('#ece9de', STUFF.plaster), trim = paint('#e6e6e1', STUFF.paint);
const glass = paint('#293738', STUFF.glass), shade = paint('#444e52', STUFF.metal);
const brick = paint('#ad765d', STUFF.brick), lead = paint('#84898a', STUFF.metal);
const seam = paint('#548a8d', STUFF.membrane), copper = paint('#4a787c', STUFF.membrane);
const leaf = paint('#486530', STUFF.leaf), sunlit = paint('#779552', STUFF.leaf);
const violet = paint('#795baa', STUFF.plaster);

function plane(ax: number, az: number, bx: number, bz: number, zero: number) {
  return new Plane(ax, az, bx, bz, zero, Math.hypot(ax - bx, az - bz));
}

// Overlapping arches under the top rails, visible from both sides.
function grille(s: Solids, f: Plane, foot: number, top: number, leaf: boolean, near: boolean) {
  const n = Math.round(f.L / (leaf ? .165 : .145)), step = f.L / n;
  const rail = (y: number, h: number) => f.box(s, 0, f.L, y, y + h, -.043, .043, iron, 63);
  rail(foot, .075), rail(top - .07, .07);
  if (!near) return;
  rail(top - .25, .04), rail(foot + .22, .035);
  for (let i = 0; i <= n; i++) {
    const w = i === 0 || i === n ? .035 : .014;
    const x = w + (f.L - 2 * w) * i / n;
    f.box(s, x - w, x + w, foot + .065, top - .06, -w, w, iron, 15);
    if (i > 0 && i < n) {
      const p = (a: number, r: number) => f.p(i * step + r * Math.cos(a), top - .217 + r * Math.sin(a), 0);
      const sides = s.sides(7);
      for (let j = 0; j < sides; j++) {
        const a = Math.PI * j / sides, b = Math.PI * (j + 1) / sides, r = step - .016;
        s.quad(p(a, r), p(a, step), p(b, step), p(b, r), iron);
        s.quad(p(b, r), p(b, step), p(a, step), p(a, r), iron);
      }
    }
  }
  if (leaf) {
    for (const y of [foot + .16, top - .38]) {
      const base = f.zero + y;
      s.tube(f.x(.045), f.z(.045), base, base + .14, .057, .057, 8, brass);
      f.box(s, .03, .45, y + .043, y + .092, -.047, .047, iron, 63);
    }
    f.box(s, f.L - .095, f.L, foot + .75, foot + 1.01, -.052, .052, iron, 63);
    // Folded against the pier, each long leaf rides on its curved rail.
    if (f.L > 2) {
      f.box(s, 2.12, 2.23, .022, .075, -.032, .032, iron, 63);
      f.box(s, 2.1, 2.25, .07, .168, -.049, .049, shade, 63);
    }
  }
}

// The works plan shows two curved 65 mm guide rails (R2175). They
// follow the paving triangles, including the slight crossfall under the gate.
function guide(o: HouseOut, u: number) {
  if (!o.drape) return;
  const s = o.low, n = s.sides(24);
  const at = (i: number, r: number) => {
    const a = Math.PI * i / (2 * n);
    return gateAt(u - Math.sign(u) * r * Math.cos(a), -.5 - r * Math.sin(a));
  };
  for (let i = 0; i < n; i++) {
    const p = [at(i, 2.1425), at(i, 2.2075), at(i + 1, 2.2075), at(i + 1, 2.1425)];
    if (u < 0) p.reverse();
    const { pos, nor, index } = o.drape(p.flat().map((v) => v * 100), 1.55), base = s.count;
    for (let j = 0; j < pos.length; j += 3) s.vertex(pos[j], pos[j + 1], pos[j + 2], nor[j], nor[j + 1], nor[j + 2], lead);
    for (let j = 0; j < index.length; j += 3) s.index.push3(base + index[j], base + index[j + 1], base + index[j + 2]);
  }
}

export function addGyoenGate(o: HouseOut, tile: Tile, y: (x: number, z: number) => number, near: boolean) {
  if (!o.corner) return;
  const parts = gateParts(...o.corner, tile);
  if (!parts) return;
  const zero = y(...gateAt(0, 0)), s = o.solids;
  for (const part of parts) {
    const { u, d, width, depth, high } = part, p = gateCorners(part);
    if (near) for (const [i, a] of p.entries()) o.stops.push(...a, ...p[(i + 1) % p.length], zero - .45, zero + high);
    if (part.kind === 'leaf') {
      const f = plane(...gateAt(u, d - depth / 2), ...gateAt(u, d + depth / 2), zero);
      grille(s, f, .065, high, true, near);
      if (near && depth > 2) guide(o, u);
      continue;
    }
    const f = plane(...gateAt(u + width / 2, d), ...gateAt(u - width / 2, d), zero);
    if (part.kind === 'wing') {
      f.box(s, 0, width, -.45, .68, -.2, .2, granite, 15);
      f.box(s, 0, width, .68, .75, -.23, .23, cap, 63);
      grille(s, f, .75, high, false, near);
      const blocks = Math.round(width / .96);
      if (near) for (let i = 1; i < blocks; i++) {
        const x = width * i / blocks;
        f.box(s, x - .011, x + .011, -.14, .68, -.21, .21, joint, 12);
      }
    } else {
      f.box(s, 0, 1, -.45, .24, -.5, .5, plinth, 31);
      f.box(s, .03, .97, .24, 2.51, -.47, .47, granite, 15);
      f.box(s, .015, .985, 2.51, 2.57, -.485, .485, plinth, 47);
      f.box(s, -.04, 1.04, 2.57, high, -.54, .54, cap, 63);
      if (near) {
        for (const h of [.26, 1.013, 1.765, 2.48]) f.box(s, .019, .981, h, h + .023, -.481, .481, joint, 15);
      }
    }
  }
}

function flat(s: Solids, f: Plane, a: number, b: number, sill: number, head: number, d: number, c: Paint) {
  s.quad(f.p(a, sill, d), f.p(b, sill, d), f.p(b, head, d), f.p(a, head, d), c);
}

function windowBay(s: Solids, f: Plane, a: number, b: number, sill: number, head: number, bars: number, d = 0,
  room?: HouseOut, opening = 0) {
  if (room) {
    // Only daylight enters. The glazing can see the trees and the
    // recessed garden hall but emits no light into the park.
    const w = b - a, h = head - sill, seed = Math.round(f.ax * 17 + f.bz * 9 + 100 * a) & 4095, z = d + .024;
    room.walls.pane(f.p(a, sill, z), f.p(b, sill, z), f.p(b, head, z), f.p(a, head, z),
      [0, 0, w, h], w, h, seed, HALL.garden, PANE.hall, 0, [w / 2, opening, 0]);
    frontRoom(room.walls, f, a, sill, z, w, h, seed, HALL.garden, 0, opening ? { u: (a + b) / 2, w: opening } : undefined);
  } else flat(s, f, a, b, sill, head, d + .014, glass);
  for (let i = 0; i <= bars; i++) {
    const x = a + (b - a) * i / bars, w = i === 0 || i === bars ? .058 : .023;
    f.box(s, x - w, x + w, sill, head, d, d + .106, trim);
  }
  for (const y of [sill, head]) f.box(s, a - .062, b + .062, y - .04, y + .04, d, d + .122, trim);
  if (bars > 2) f.box(s, a, b, head - .54, head - .5, d + .024, d + .09, trim);
}

// A semicircular light set back from its pale trim, separate metal ribs
// laid radially across it. The curved return meets the pitch of the roof.
function fan(s: Solids, f: Plane, x: number, y: number, r: number, d: number, depth: number, near: boolean, porch = false) {
  const n = s.sides(near ? 18 : 8);
  const p = (a: number, size: number, offset: number) => f.p(x + Math.cos(a) * size, y + Math.sin(a) * size, d + offset);
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI / n, b = (i + 1) * Math.PI / n;
    s.tri(f.p(x, y, d), p(a, r, 0), p(b, r, 0), glass);
    s.quad(p(a, r, .12), p(a, r + .18, .12), p(b, r + .18, .12), p(b, r, .12), plaster);
    const outer = r + (porch ? .46 : .18);
    if (porch) {
      s.quad(p(a, r + .18, .12), p(a, outer, .16), p(b, outer, .16), p(b, r + .18, .12), cap);
      s.quad(p(a, outer - .036, .17), p(a, outer, .17), p(b, outer, .17), p(b, outer - .036, .17), copper);
    }
    const top = porch ? .16 : .12;
    s.quad(p(a, outer, top), p(a, outer, -depth), p(b, outer, -depth), p(b, outer, top), copper);
    s.quad(p(b, r, .12), p(b, r, -.01), p(a, r, -.01), p(a, r, .12), shade);
    if (near) {
      const small = r * (porch ? .55 : .47);
      s.quad(p(a, small, .035), p(a, small + (porch ? .056 : .027), .035),
        p(b, small + (porch ? .056 : .027), .035), p(b, small, .035), trim);
    }
  }
  const count = porch ? 4 : 6;
  if (near) for (let i = 1; i < count; i++) {
    const a = i * Math.PI / count, swing = .018 / r, start = r * .47;
    if (porch) {
      const rib = (t: number, off: number) =>
        f.p(x + t * Math.cos(a) - off * Math.sin(a), y + t * Math.sin(a) + off * Math.cos(a), d + .054);
      s.quad(rib(.02, -.033), rib(r, -.033), rib(r, .033), rib(.02, .033), trim);
    } else s.quad(p(a - swing * 2, start, .04), p(a - swing, r, .04), p(a + swing, r, .04), p(a + swing * 2, start, .04), trim);
  }
}

function upperStorey(s: Solids, f: Plane, door: Plane, near: boolean) {
  const { lip, ridge, setback, highArch } = centreFront, run = 3.5;
  const centre = door.L / 2, pos = (door.x(centre) - f.bx) * f.rx + (door.z(centre) - f.bz) * f.rz;
  const start = pos + setback - run + .27, end = 27.4, front = -3.1, back = -16.96;
  f.box(s, start, end, 4.08, lip, back, front, plaster, 15);
  f.box(s, start - .27, end + .27, lip - .11, lip, back - .27, front + .27, trim, 47);
  const stations = [[start - .27, front + .27], [end + .27, front + .27], [end + .27, back - .27], [start - .27, back - .27]];
  for (const [i, [a, d]] of stations.entries()) {
    const [b, e] = stations[(i + 1) % stations.length];
    const h = plane(f.x(b, e), f.z(b, e), f.x(a, d), f.z(a, d), f.zero);
    // Lap and sheet share their edges and pitch. Even a 5 mm difference
    // in pitch made the morning reflection break up on subpixel strips.
    const panel = (a: number, b: number, colour: Paint) => {
      const y0 = lip + a * (ridge - lip) / run, y1 = lip + b * (ridge - lip) / run;
      s.quad(h.p(a, y0, -a), h.p(h.L - a, y0, -a), h.p(h.L - b, y1, -b), h.p(b, y1, -b), colour);
    };
    if (!near) panel(0, run, seam);
    else for (let j = 0; j < 12; j++) {
      const a = j * run / 12, b = (j + 1) * run / 12;
      if (j) panel(a, a + .095, copper);
      panel(j ? a + .095 : a, b, seam);
    }
    if (i === 1) continue;
    const count = i === 3 ? 1 : 5;
    for (let j = 0; j < count; j++) {
      const x = h.L / 2 + (j - (count - 1) / 2) * 3.5;
      const r = count === 1 ? 1.02 : .6;
      const spring = count === 1 ? highArch - r - .18 : lip + .11;
      const sill = count === 1 ? 4.55 : lip - 1.54;
      h.box(s, x - r - .18, x + r + .18, 4.08, spring, -.7, .08, plaster, 11);
      fan(s, h, x, spring, r, .12, 3.41, near);
      if (near) windowBay(s, h, x - r, x + r, sill, spring, 2, .1);
      else flat(s, h, x - r, x + r, sill, spring, .12, glass);
    }
  }
  f.box(s, start - .27 + run, end + .27 - run, ridge - .04, ridge, back - .27 + run, front + .27 - run, copper, 16);
}

// Plain lettering drawn here, not the original nameplate or its artwork.
function plate(s: Solids, f: Plane, x: number) {
  const glyph: Record<string, number[][]> = {
    案: [[5, 10, 5, 9], [1, 8, 1, 9, 9, 9, 9, 8], [0, 7, 10, 7], [4, 8, 2, 6, 8, 4.5],
      [7.5, 7, 6, 5.5, 1, 4.5], [0, 3.5, 10, 3.5], [5, 4.8, 5, 0], [4, 3.5, 0, .5], [6, 3.5, 10, .5]],
    内: [[1, 0, 1, 8, 9, 8, 9, 0, 7, 0], [5, 10, 5, 7, 4, 4, 2, 2], [5, 6, 8, 3]],
    所: [[0, 9, 5, 10], [0, 0, 1, 3, 1, 7, 4, 7, 4, 4, 1, 4], [4, 0, 6, 4, 6, 9, 10, 10], [6, 6, 10, 6], [8.5, 6, 8.5, 0]],
    I: [[5, 10, 5, 0]], N: [[1, 0, 1, 10, 9, 0, 9, 10]], F: [[1, 0, 1, 10, 9, 10], [1, 5.5, 7, 5.5]],
    O: [[3, 0, 1, 2, 1, 8, 3, 10, 7, 10, 9, 8, 9, 2, 7, 0, 3, 0]],
    R: [[1, 0, 1, 10, 7, 10, 9, 8, 9, 6.5, 7, 5, 1, 5], [5, 5, 9, 0]],
    M: [[1, 0, 1, 10, 5, 4, 9, 10, 9, 0]], A: [[0, 0, 5, 10, 10, 0], [2, 4, 8, 4]],
    T: [[0, 10, 10, 10], [5, 10, 5, 0]],
  };
  const write = (word: string, base: number, width: number, height: number, advance: number) => {
    for (const [i, c] of [...word].entries()) for (const row of glyph[c]) {
      const px = (k: number) => x + base + advance * i + row[k] * width / 10;
      const py = (k: number) => 3.75 + (row[k] - 5) * height / 10;
      for (let j = 2; j < row.length; j += 2) {
        const a = px(j - 2), b = py(j - 1), c = px(j), d = py(j + 1);
        const k = .008 / Math.hypot(c - a, d - b), u = k * (b - d), v = k * (c - a);
        s.quad(f.p(a - u, b - v, .478), f.p(c - u, d - v, .478), f.p(c + u, d + v, .478), f.p(a + u, b + v, .478), iron);
      }
    }
  };
  write('案内所', -1.065, .16, .17, .197);
  write('INFORMATION', -.39, .098, .121, .136);
}

// The portico faces the forecourt: the larger arch sits in front of
// the smaller dormer on the hip. The side canopy is cantilevered.
function portico(o: HouseOut, f: Plane, near: boolean) {
  const { threshold, width, head, canopy, spring, radius } = centreFront;
  const s = o.solids, x = f.L / 2, a = x - width / 2, b = x + width / 2, half = canopy / 2;
  f.box(s, x - half + .12, x + half - .12, 3.98, spring - .11, -.3, 1.15, trim, 63);
  f.box(s, x - half, x + half, spring - .11, spring, -.34, 1.27, lead, 63);
  f.box(s, a - .22, b + .22, head, 3.98, -.09, .43, plaster, 63);
  fan(s, f, x, spring, radius, .9, 1.86, near, true);
  if (!near) return;
  // Four glazed doors with two lights across each leaf, six high.
  windowBay(s, f, a, b, threshold, head, 8, 0, o, width / 2);
  for (let j = 1; j < 5; j++) {
    const y = threshold + (head - threshold) * j / 6;
    f.box(s, a, b, y - .02, y + .02, .042, .099, trim);
  }
  for (const u of [a, x - width / 4, x, x + width / 4, b])
    f.box(s, u - .055, u + .055, threshold, head, .089, .13, trim);
  f.box(s, a, b, threshold, threshold + .084, .093, .143, lead);
  f.box(s, a, b, head - .025, head + .044, .092, .15, shade);
  for (const side of [-1, 1]) {
    const u = x + side * .12;
    f.box(s, u - .019, u + .019, 1.25, 1.92, .103, .166, brass, 63);
    const jamb = x + side * (width / 2 + .17);
    f.box(s, jamb - .105, jamb + .105, -.14, 3.98, -.025, .29, brick);
    // Unlettered notices, inset behind the mullions.
    const pane = x + side * width * 5 / 16;
    f.box(s, pane - .139, pane + .139, 2.57, 2.83, .027, .041, plaster);
    f.box(s, pane - .101, pane + .101, 2.69, 2.77, .042, .047, shade);
  }
  f.box(s, x - 1.20, x + 1.20, 3.615, 3.88, .435, .474, trim);
  f.box(s, x - 1.20, x + 1.20, 3.59, 3.615, .436, .49, shade);
  plate(s, f, x);
}

// Summer photograph: a thin climbing screen hung from the left eave.
// Each shoot bends independently; everything stays up against the bay.
function trellis(s: Solids, f: Plane) {
  const at = (i: number, j: number) => {
    const t = (j + 1) / 10;
    return f.L * (i + .5) / 13 + Math.sin(4.48 * i + 3.6 * t) * .12;
  };
  for (let i = 0; i < 13; i++) {
    const u = f.L * (i + .5) / 13;
    f.box(s, u - .012, u + .012, .47, 3.31, .126, .148, shade);
    for (let j = 0; j < 10; j++) {
      const x = at(i, j), y = .53 + j * .288, rise = Math.cos(2.93 * i + 1.7 * j) * .075;
      const nx = at(i, j + 1);
      s.quad(f.p(x - .017, y, .16), f.p(x + .017, y, .16), f.p(nx + .017, y + .292, .16), f.p(nx - .017, y + .292, .16), leaf);
      if ((i * 11 + j * 7) % 5 === 1) continue;
      const side = (i + j) % 2 ? 1 : -1, span = .138 + rise * .52;
      s.quad(f.p(x - span, y + rise, .188), f.p(x, y - .09, .18),
        f.p(x + span, y - rise, .192), f.p(x + side * .022, y + .09, .228), side > 0 ? leaf : sunlit);
      if ((i * 3 + j * 11) % 7 < 2) {
        const u = x + side * span * .76, v = y - rise * side + .044;
        const p = (a: number) => f.p(u + .052 * Math.cos(a), v + .048 * Math.sin(a), .258);
        for (let k = 0; k < 5; k++)
          s.tri(f.p(u, v, .232), p(k * 2 * Math.PI / 5), p((k + 1) * 2 * Math.PI / 5), violet);
      }
    }
  }
  for (let j = 0; j < 6; j++) {
    const y = .55 + j * .49;
    f.box(s, .08, f.L - .08, y, y + .024, .14, .153, shade);
  }
  for (let i = 0; i < 4; i++) {
    const u = f.L * (i + .5) / 4;
    f.box(s, u - .48, u + .48, .21, .69, -.01, .252, plinth);
    f.box(s, u - .51, u + .51, .66, .74, -.02, .276, granite);
    f.box(s, u - .46, u + .46, .74, .756, .012, .238, iron, 16);
  }
}

// Full surveyed footprint and wall heights, including the two offsets at
// the doors. The low flat roof in the survey carries a smaller attic.
export function addCentre(o: HouseOut, ring: number[], zero: number, near: boolean) {
  const n = ring.length / 2, s = o.solids;
  const edge = (i: number) => {
    const j = (i + 1) % n;
    return plane(ring[2 * i], ring[2 * i + 1], ring[2 * j], ring[2 * j + 1], zero);
  };
  for (let i = 0; i < n; i++) {
    const f = edge(i), w = f.L;
    if (near) o.stops.push(f.ax, f.az, f.bx, f.bz, zero - 1.2, zero + 4.1);
    flat(s, f, 0, w, -1.2, 3.52, 0, brick);
    flat(s, f, 0, w, 3.52, 4.1, 0, lead);
    if (i === 8) portico(o, f, near);
    if (!near) continue;
    if (i !== 8) {
      f.box(s, 0, w, 3.88, 4.12, 0, .19, trim);
      f.box(s, 0, w, 3.53, 3.67, 0, .21, shade);
      f.box(s, 0, w, -.35, .23, 0, .07, plinth);
    }
    if (i === 3) {
      // Garden-side porch, its bay window and the glazed corner.
      for (const x of [3.7, 17.8, 19.85]) windowBay(s, f, x - .56, x + .56, 1.11, 2.86, 2);
      for (const [x, width, sill, bars] of [[7.3, 3.04, .53, 3], [13.53, 2.82, -.15, 4], [25.56, 5.38, .28, 8]]) {
        const a = x - width / 2, b = x + width / 2;
        f.box(s, a, b, sill, 3.03, 0, .195, trim);
        windowBay(s, f, a + .06, b - .06, sill + .04, 2.95, bars, .197, o, sill < 0 ? 1.35 : 0);
        f.box(s, a - .15, b + .15, 3.06, 3.19, 0, sill < 0 ? 1.7 : .49, trim);
      }
    }
    if (i === 6 || i === 10) {
      windowBay(s, f, .15, w - .15, .42, 2.95, 6, 0, o);
      if (i === 10) trellis(s, f);
      f.box(s, -.06, w + .06, 3.06, 3.39, -.08, 2.56, trim, 63);
      f.box(s, -.13, w + .13, 3.36, 3.43, -.13, 2.64, lead, 63);
    }
    if (i === 11 || i === 13 || i === 2 || i === 1) {
      const bays = Math.floor(w / 3);
      for (let j = 0; j < bays; j++) windowBay(s, f, w * j / bays + .36, w * (j + 1) / bays - .36, .65, 3.04, 3);
    }
  }
  const triangles = ears(ring), base = s.count;
  for (let i = 0; i < n; i++) s.vertex(ring[2 * i], zero + 4.1, ring[2 * i + 1], 0, 1, 0, lead);
  for (let i = 0; i < triangles.length; i += 3) s.index.push3(base + triangles[i], base + triangles[i + 2], base + triangles[i + 1]);
  upperStorey(s, edge(3), edge(8), near);
}
