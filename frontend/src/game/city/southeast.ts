// Southeast of 新宿三丁目. The pleated silver screen wraps both
// bends. A stone surround and dark display glazing meet it halfway up.
// Survey, camera fits and cuts below: docs/realism/southeast.
import type { Building } from './format';
import { frontRoom, PANE } from './glazing';
import type { HouseOut } from './houses';
import { paint, STUFF, type Paint, type Solids } from './mesh';
import { Plane, glow } from './shops';
import { HALL, SHOP } from './signs';
import { addSoutheastMarker } from './southeastMarker';
import { raisedLabel } from './yasukuni';

const faces = [1, 2, 3];
export function southeastFaces(corner: HouseOut['corner'], b: Building): readonly number[] | undefined {
  const p = b.ring;
  if (corner?.[0] === -512 && corner[1] === 1024 && b.base === 362 && b.height === 316 &&
    p.length === 22 && p[2] === 3604 && p[3] === 2935 && p[4] === 4475 && p[5] === 1346 &&
    p[6] === 5945 && p[7] === 941 && p[8] === 7351 && p[9] === 1745) return faces;
}

const flat = (s: Solids, f: Plane, a: number, b: number, lo: number, hi: number, d: number, c: Paint) =>
  s.quad(f.p(a, lo, d), f.p(b, lo, d), f.p(b, hi, d), f.p(a, hi, d), c);
const lit = (o: HouseOut) => o.street?.tall ?? o.solids;
const bronze = paint('#675348', STUFF.metal), chocolate = paint('#50393c', STUFF.glass);
const silk = paint('#c7c7c2', STUFF.paint), stone = paint('#b3b1ab', STUFF.paint);
const glaze = paint('#45404b', STUFF.glass), ash = paint('#444149', STUFF.paint);
const black = paint('#201f25', STUFF.paint), ebony = paint('#352c2b', STUFF.metal);
const flute = paint('#84909d', STUFF.glass), steel = paint('#a7b0b9', STUFF.metal);
const grey = paint('#939da9', STUFF.paint), foil = paint('#c3c8ce', STUFF.metal);
const seam = paint('#666770', STUFF.metal), pewter = paint('#cbc9c1', STUFF.metal);
const ivory = paint('#f4dbb0', STUFF.board), lamp = paint('#c39e7d', STUFF.board);
const amber = paint('#a06c43', STUFF.board), tint = paint('#59402c', STUFF.board);
const dim = paint('#201915', STUFF.board);
const velvet = paint('#2c2628', STUFF.plaster), cream = paint('#c1a37b', STUFF.paint);
const leather = paint('#764639', STUFF.paint);
const shoulder = 16.73, roof = 33.207, canopy = 3.67, shop = 7.53, belt = 8.92;

// End of a strip d metres in front of this wall, on the bisector
// with its neighbour. Works on the recessed ground floor as well.
function meet(f: Plane, next: Plane | undefined) {
  return next ? (f.rx * next.nx + f.rz * next.nz) / (1 + f.nx * next.nx + f.nz * next.nz) : 0;
}
function mitre(f: Plane, left?: Plane, right?: Plane) {
  const start = meet(f, left), end = meet(f, right);
  const l = (d: number) => d * start, r = (d: number) => f.L + d * end;
  return {
    l, r,
    edge(s: Solids, a: number, b: number, y: number, d0: number, d1: number, c: Paint) {
      const point = (x: number, d: number) => f.p(x === 0 ? l(d) : x === f.L ? r(d) : x, y, d);
      s.quad(point(a, d0), point(b, d0), point(b, d1), point(a, d1), c);
    },
  };
}
type Bend = ReturnType<typeof mitre>;

// Each repeat has a broad pale panel, a silver fold and a recessed
// blue channel. The upper and lower courses are interrupted by a
// shallow letterbox in the skin. The distant version keeps the rhythm.
const screens = [
  { count: 14, centre: 7.29, lamps: [[3, 19.02], [8, 22.31], [9, 25.6]] },
  // Two groups below the recess in both oblique photographs.
  { count: 12, centre: 7.815, lamps: [[4, 19.02], [5, 19.02], [6, 19.02], [8, 19.02]] },
  { count: 13, centre: 9.71, lamps: [[4, 22.31], [7, 25.6], [9, 28.9]] },
] as const;
function silver(o: HouseOut, f: Plane, turn: Bend, screen: typeof screens[number], near: boolean) {
  const { count, centre, lamps } = screen;
  const s = o.solids, left = turn.l(.22), right = turn.r(.22);
  const x0 = centre - 2.535, x1 = centre + 2.535, y0 = 20.78, y1 = 23.05;
  flat(s, f, turn.l(.09), turn.r(.09), shoulder, roof, .09, grey);
  flat(s, f, x0, x1, y0, y1, .138, steel);
  if (near) {
    reveal(s, f, x0, x1, y0, y1, .137, .289, seam);
    f.box(s, x0, x1, y0 + 1.143, y0 + 1.172, .127, .157, seam);
    flat(s, f, centre - .014, centre + .014, y0, y1, .183, seam);
  }
  const step = (right - left) / count;
  const folds: [number, number, Paint][] = near ? [[.291, .22, silk], [.342, .306, foil],
    [.416, .306, steel], [.49, .206, seam], [.722, .206, grey], [.778, .257, foil],
    [.91, .257, flute], [1, .22, steel]] : [[.38, .22, silk], [.68, .22, grey], [1, .22, flute]];
  for (let i = 0; i < count; i++) {
    let a = left + step * i, d = .22;
    for (const [fraction, e, c] of folds) {
      const b = left + step * (i + fraction);
      const patch = (lo: number, hi: number, x: number, z: number) => {
        if (z <= x + .00001) return;
        const m = d + (e - d) * (x - a) / (b - a), n = d + (e - d) * (z - a) / (b - a);
        s.quad(f.p(x, lo, m), f.p(z, lo, n), f.p(z, hi, n), f.p(x, hi, m), c);
      };
      if (b <= x0 || a >= x1) patch(shoulder, roof, a, b);
      else {
        patch(shoulder, y0, a, b);
        patch(y1, roof, a, b);
        patch(y0, y1, a, x0);
        patch(y0, y1, x1, b);
      }
      a = b;
      d = e;
    }
  }
  if (near) {
    for (let i = 1; i <= 9; i++) {
      const y = shoulder + (roof - shoulder) * i / 10;
      const joint = (a: number, b: number) => flat(s, f, a, b, y - .019, y + .019, .329, seam);
      if (y >= y0 && y <= y1) joint(left, x0), joint(x1, right);
      else joint(left, right);
    }
    // Lamps seen through the flutes. The light dwindles along the glass
    // and ends at the joint above and below, within one fold.
    const strip = (i: number, y: number, side = false) => {
      const u = left + (i + (side ? .606 : .844)) * step;
      const d = side ? .217 : .269, w = (side ? .093 : .06) * step, glass = lit(o);
      const row = (v: number, c: Paint) => {
        for (const x of [u - w, u + w]) glass.vertex(...f.p(x, y + v, d), f.nx, 0, f.nz, c);
      };
      const start = glass.count;
      row(-.55, dim);
      row(0, side ? tint : amber);
      row(.12, side ? tint : amber);
      row(.43, dim);
      for (let j = start; j < start + 6; j += 2) {
        glass.index.push3(j, j + 1, j + 3);
        glass.index.push3(j, j + 3, j + 2);
      }
    };
    for (const [i, y] of lamps) {
      strip(i, y);
      strip(i, y, true);
    }
  }
  turn.edge(s, 0, f.L, roof, .339, -.101, steel);
  turn.edge(s, 0, f.L, shoulder, .165, .339, seam);
}

// The joints belong to the stone panels. The opening at the chamfer
// shows two columns of three carrier plates, with a darker steel reveal.
function reveal(s: Solids, f: Plane, a: number, b: number, lo: number, hi: number, back: number, lip: number, c: Paint) {
  s.quad(f.p(a, lo, lip), f.p(a, lo, back), f.p(a, hi, back), f.p(a, hi, lip), c);
  s.quad(f.p(b, lo, back), f.p(b, lo, lip), f.p(b, hi, lip), f.p(b, hi, back), c);
  s.quad(f.p(a, lo, lip), f.p(b, lo, lip), f.p(b, lo, back), f.p(a, lo, back), c);
  s.quad(f.p(a, hi, back), f.p(b, hi, back), f.p(b, hi, lip), f.p(a, hi, lip), c);
}

function limestone(s: Solids, f: Plane, a: number, b: number, framed: boolean, near: boolean) {
  const left = framed ? 1.91 : a + 1.29, right = framed ? 5.84 : b - 1.29;
  const lo = framed ? 7.88 : 5.044, hi = framed ? 14.83 : 15.85;
  flat(s, f, a, left, canopy, shoulder, .32, silk);
  flat(s, f, right, b, canopy, shoulder, .32, silk);
  flat(s, f, left, right, canopy, lo, .32, silk);
  flat(s, f, left, right, hi, shoulder, .32, silk);
  flat(s, f, left, right, lo, hi, .131, black);
  reveal(s, f, left, right, lo, hi, .126, .32, ash);
  const cols = framed ? 2 : Math.round((right - left) / 1.46);
  const w = (right - left - .29) / cols, h = (hi - lo - .39) / 3;
  const colour = framed ? stone : glaze;
  if (near) {
    for (let k = 1; k < 7; k++) {
      const x = a + k * (b - a) / 7;
      flat(s, f, x - .009, x + .009, canopy, x < left || x > right ? shoulder : lo, .342, steel);
      if (x >= left && x <= right) flat(s, f, x - .009, x + .009, hi, shoulder, .342, steel);
    }
    for (const y of [4.93, 8.85, 12.75]) {
      const seam = (x: number, u: number) => flat(s, f, x, u, y, y + .031, .346, steel);
      if (y < lo) seam(a, b);
      else seam(a, left), seam(right, b);
    }
    for (let k = 0; k < cols; k++) for (let j = 0; j < 3; j++) {
      const x = left + .145 + k * w, y = lo + .195 + j * h, margin = framed ? .094 : .042;
      flat(s, f, x + margin, x + w - margin, y + .073, y + h - .073, .167, colour);
      if (framed) {
        f.box(s, x + .008, x + w - .008, y, y + .091, .163, .22, seam, 56);
        for (const c of [.18, .82]) for (const t of [.11, .89]) {
          const u = x + c * w, v = y + t * h;
          flat(s, f, u - .04, u + .04, v - .042, v + .042, .194, seam);
        }
      } else {
        flat(s, f, x + .042, x + w - .042, y + 1.094, y + 1.164, .208, black);
      }
    }
    if (framed) {
      const x = (left + right) / 2;
      f.box(s, x - .047, x + .047, lo + .156, hi - .156, .154, .254, seam, 11);
      // A carrier spans the top, with a pair of hanging brackets
      // and the thin lower return on each stone slab.
      f.box(s, left + .168, right - .168, hi - .214, hi - .136, .142, .276, steel, 56);
      for (const u of [x - .31, x + .31]) {
        f.box(s, u - .069, u + .069, hi - .421, hi - .123, .16, .296, foil, 43);
        flat(s, f, u - .026, u + .026, hi - .353, hi - .297, .311, seam);
      }
      for (let j = 0; j < 3; j++) {
        const y = lo + .195 + j * h;
        for (const a of [left + .145, x]) flat(s, f, a + .096, a + w - .096, y + .091, y + .123, .185, pewter);
      }
      for (const x of [left + .092, right - .092]) for (let k = 0; k < 13; k++) {
        const y = lo + .39 + k * .51;
        f.box(s, x - .074, x + .074, y, y + .074, .148, .291, steel);
      }
    }
  } else flat(s, f, left + .14, right - .14, lo + .19, hi - .19, .186, colour);
}

// Shallow showcases set between the outer rails of the second-floor
// window. The shelf carries either a neck form or a clasp bag.
function display(s: Solids, f: Plane, u: number, span: number, bag: boolean, pale: boolean) {
  const y = 4.746;
  for (const x of [u - span * .73, u + span * .73]) flat(s, f, x - .012, x + .012, 4.52, y - .077, .394, bronze);
  const at = (x: number, h: number, d: number) => f.p(u + x, y + h, d);
  const taper = (w: number, v: number, bottom: number, top: number, c: Paint) => {
    const a = at(-w, bottom, .409), b = at(w, bottom, .409), l = at(-v, top, .409), r = at(v, top, .409);
    s.quad(a, b, r, l, c);
    s.quad(at(-w, bottom, .37), a, l, at(-v, top, .37), c);
    s.quad(b, at(w, bottom, .37), at(v, top, .37), r, c);
    s.quad(l, r, at(v, top, .37), at(-v, top, .37), c);
  };
  if (bag) {
    const hide = pale ? cream : leather;
    taper(.201, .167, 0, .255, hide);
    flat(s, f, u - .171, u + .171, y + .149, y + .171, .418, bronze);
    flat(s, f, u - .024, u + .024, y + .127, y + .191, .424, lamp);
    const arc = (i: number, r: number) => at(Math.cos(i * Math.PI / 8) * r, .25 + Math.sin(i * Math.PI / 8) * r, .393);
    for (let i = 0; i < 8; i++) s.quad(arc(i, .088), arc(i, .111), arc(i + 1, .111), arc(i + 1, .088), hide);
  } else {
    taper(.116, .18, 0, .301, velvet);
    taper(.18, .09, .301, .372, velvet);
    taper(.09, .074, .372, .469, velvet);
    const chain = (i: number, dy: number) => at(.132 * i / 4, .176 + .157 * (i / 4) ** 2 + dy, .418);
    for (let i = -4; i < 4; i++) s.quad(chain(i, 0), chain(i + 1, 0), chain(i + 1, .013), chain(i, .013), lamp);
    s.quad(at(-.023, .149, .424), at(0, .118, .424), at(.023, .149, .424), at(0, .18, .424), pale ? ivory : amber);
  }
}

// A tall field of bronze-tinted glass held by pairs of chrome studs.
function bronzeWall(o: HouseOut, f: Plane, a: number, b: number, main: boolean, near: boolean) {
  const s = o.solids;
  flat(s, f, a, b, shop, shoulder, .32, chocolate);
  flat(s, f, a, b, canopy, shop, .32, ebony);
  for (const y of [canopy + .169, shop, belt]) flat(s, f, a, b, y - .042, y + .042, .348, pewter);
  if (!near) return;
  const step = (b - a) / 7, h = (shoulder - belt) / 6;
  for (let k = 1; k < 7; k++) {
    const x = a + k * step;
    flat(s, f, x - .009, x + .009, belt + .042, shoulder, .342, ebony);
    for (let j = 1; j < 6; j++) {
      const y = belt + h * j;
      for (const u of [x - .058, x + .058]) {
        flat(s, f, u - .022, u + .022, y - .031, y + .031, .373, foil);
      }
    }
  }
  for (let k = 1; k < 6; k++) {
    const y = belt + k * h;
    flat(s, f, a, b, y - .012, y + .012, .345, bronze);
  }
  const centre = main ? 11.56 : (a + b) / 2;
  raisedLabel(o, f, 'VEMI', centre, 2.18, 8.21, .397, .321, pewter, .44, .69);
  // A stone gallery behind the bronze frames. Twin pendants are held
  // by two thin cables each, clear of the mullions, over a display rail.
  room(o, f, a + .161, b - .161, 4.52, shop - .121, .358, HALL.stone, .375);
  const bay = (b - a - .322) / 6;
  for (const k of [1, 4]) {
    const x = a + .161 + k * bay;
    for (const sign of [-1, 1]) {
      const u = x + sign * .5 * bay, w = bay * .341;
      for (const c of [u - w * .72, u + w * .72]) flat(s, f, c - .009, c + .009, 5.72, shop - .118, .378, bronze);
      f.box(s, u - w, u + w, 5.66, 5.737, .367, .414, bronze, 11);
      flat(lit(o), f, u - w + .038, u + w - .038, 5.63, 5.669, .411, lamp);
      f.box(s, u - w, u + w, 4.66, 4.746, .367, .418, bronze, 27);
      display(o.low, f, u, w, (sign > 0) === (k === 1), main === (k === 4));
    }
  }
  for (let k = 0; k <= 6; k++) {
    const x = a + .161 + k * bay;
    f.box(s, x - .027, x + .027, 4.49, shop - .073, .306, .409, ebony, 11);
  }
  f.box(s, a, b, 4.41, 4.53, .316, .428, bronze, 56);
}

function room(o: HouseOut, f: Plane, a: number, b: number, lo: number, hi: number, d: number, kind: number,
  light: number, x = (a + b) / 2, open = 0) {
  const w = b - a, h = hi - lo, seed = Math.round(300 + 18 * a + lo * 221 + f.ax);
  o.walls.pane(f.p(a, lo, d), f.p(b, lo, d), f.p(b, hi, d), f.p(a, hi, d),
    [0, 0, w, h], w, h, seed, kind, PANE.hall, light, [x - a, open, 0]);
  frontRoom(o.walls, f, a, lo, d, w, h, seed, kind, light, open ? { u: x, w: open } : undefined);
  glow(o.glows, f, (a + b) / 2, w / 2, (lo + hi) / 2, d + .053, [1, .685, .41], .2 * w * h * light, h / 2, light, 0);
}

function retail(o: HouseOut, f: Plane, i: number, turn: Bend) {
  const s = o.solids;
  const middle = i === 2, side = i === 3;
  const [x, open] = middle ? [12.91, 1.60] : side ? [9.93, 1.64] : [6.32, 2.20];
  const a = middle ? 7.84 : side ? 6.58 : .285;
  const b = middle ? f.L - .285 : side ? 13.26 : 9.28;
  const kind = side ? HALL.entry : SHOP.clothes;
  // The sill, grilles and handles stay inside the surveyed footprint
  // at ankle height. The narrowest gap to a shop stand is 14 mm.
  flat(s, f, turn.l(-.292), turn.r(-.292), -1.2, canopy, -.292, ash);
  const upper = canopy - .196;
  const pane = (left: number, right: number, power: number) => {
    room(o, f, left, right, .623, upper, -.158, SHOP.clothes, power);
    f.box(s, left, right, .201, .626, -.329, -.043, ebony);
    f.box(s, left, right, upper - .153, upper, -.238, -.054, bronze);
    for (const u of [left, right]) f.box(s, u - .072, u + .072, -.258, upper, -.324, -.009, ebony, 11);
  };
  if (i === 1) pane(b + .39, f.L - .83, .472);
  if (i === 3) pane(.781, a - .329, .387);
  if (middle) {
    const l = turn.l(-.04);
    pane(l + .33, 3.49, .224);
    f.box(s, 3.71, a - .265, -.29, upper, -.302, -.024, stone, 11);
    for (const u of [4.71, 5.73, 6.74]) flat(s, f, u - .009, u + .009, .21, upper, -.003, seam);
  }
  room(o, f, a, b, .28, upper, -.18, kind, side ? .527 : .978, x, open);
  for (const u of [a, x - open / 2, x + open / 2, b]) {
    f.box(s, u - .049, u + .049, -.18, upper, -.336, -.012, bronze, 11);
  }
  f.box(s, a, b, -.28, .30, -.298, -.005, ash);
  f.box(s, a, b, 2.974, 3.048, -.225, -.122, ebony);
  f.box(s, x - .022, x + .022, .37, 2.969, -.246, -.106, bronze, 11);
  for (const u of [x - .137, x + .137]) {
    f.box(s, u - .013, u + .013, 1.139, 1.983, -.193, -.066, pewter);
    flat(lit(o), f, u - .043, u + .043, 2.113, 2.158, -.138, lamp);
  }
  for (const [u, v] of [[a, x - open / 2], [x + open / 2, b]]) {
    const n = Math.round((v - u) / 1.22);
    for (let j = 1; j < n; j++) {
      const e = u + (v - u) * j / n;
      flat(s, f, e - .017, e + .017, .294, upper, -.152, ebony);
    }
  }
  // A polished lintel with recessed linear light. Only the entrance
  // at the corner has a second small set of illuminated letters.
  f.box(s, a - .112, b + .112, upper - .254, canopy - .021, -.294, .843, ebony);
  flat(s, f, a - .112, b + .112, upper - .239, upper - .206, .867, bronze);
  lit(o).quad(f.p(a + .042, upper - .276, .209), f.p(b - .042, upper - .276, .209),
    f.p(b - .042, upper - .276, .318), f.p(a + .042, upper - .276, .318), ivory);
  if (middle) raisedLabel(o, f, 'VEMI', x, 1.23, upper - .027, .216, .845, ivory, .245, .82);
}

export function addSoutheast(o: HouseOut, ring: readonly number[], base: number, near: boolean) {
  const planes = faces.map((i) => {
    const [ax, az, bx, bz] = ring.slice(i * 2, i * 2 + 4);
    return new Plane(ax, az, bx, bz, base, Math.hypot(ax - bx, az - bz));
  });
  for (const [k, f] of planes.entries()) {
    const i = k + 1, s = o.solids;
    const turn = mitre(f, planes[k + 1], planes[k - 1]);
    const a = turn.l(.32), b = turn.r(.32);
    // A single fold at each end meets the two untouched service walls.
    if (i === 1 || i === 3) {
      const u = i === 1 ? f.L : 0;
      const end = (lo: number, hi: number, d: number, e: number, c: Paint) => {
        const front = i === 1 ? e : d, back = i === 1 ? d : e;
        s.quad(f.p(u, lo, front), f.p(u, lo, back), f.p(u, hi, back), f.p(u, hi, front), c);
      };
      end(canopy, shoulder, -.02, .32, ash);
      end(shoulder, roof, -.02, .22, seam);
      if (near) end(-1.2, canopy, -.292, .03, black);
    }
    if (near) retail(o, f, i, turn);
    else flat(s, f, turn.l(.166), turn.r(.166), -1.2, canopy, .166, ash);
    turn.edge(s, 0, f.L, canopy, -.329, .32, black);
    flat(s, f, turn.l(.073), turn.r(.073), canopy, shoulder, .073, black);
    if (i === 1) {
      bronzeWall(o, f, a, 9.5, false, near);
      limestone(s, f, 9.5, b, false, near);
    } else if (i === 2) {
      limestone(s, f, a, 7.74, true, near);
      bronzeWall(o, f, 7.74, b, true, near);
    } else limestone(s, f, a, b, false, near);
    silver(o, f, turn, screens[k], near);
  }
  if (near) addSoutheastMarker(o.low);
}
