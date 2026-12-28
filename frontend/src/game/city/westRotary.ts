// The opening of the west square seen from 中央通り. The survey knows the edge of
// the drop (tools/city/pit.ts) and the streets that still carry traffic. The edge
// of the *opening in the ceiling* lies well inside it. See docs/realism/west-rotary.md.
import { KIND, PROP, TILE, type Border, type Prop } from './format';
import { RAISE } from './ground';
import { paint, STUFF, type Solids, type V3, type Paint } from './mesh';
import { MARK, type Layer } from './paving';
import { CLEAR, lining, type Front } from './tunnels';

type Out = { solids: Solids; low: Solids; stops: number[] };
type End = { x: number; z: number; high: number; low: number; angle: number };
const CONCRETE = paint('#c4c1b5', STUFF.concrete), CAST = paint('#a69f93', STUFF.concrete);
const SOFFIT = paint('#999487', STUFF.concrete), LID = paint('#898a81', STUFF.concrete);
const STEEL = paint('#90968f', STUFF.galv), DARK = paint('#545553', STUFF.metal), JOINT = paint('#2b2b28', STUFF.worn);
const IVORY = paint('#d1d1c6', STUFF.worn), EDGE = paint('#858987', STUFF.worn), ORANGE = paint('#ca6442', STUFF.paint);
const TUBE = paint('#fff5dc', STUFF.tube), GREEN = paint('#356854', STUFF.paint), YELLOW = paint('#fab838', STUFF.paint);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const length = (a: End, b: End) => Math.hypot(b.x - a.x, b.z - a.z);
const point = (a: End, b: End, t: number) => ({
  x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), high: mix(a.high, b.high, t), low: mix(a.low, b.low, t),
});

/** The edge traverses just two tiles. Both workers take the same radial
 * section at the seam. The concrete over the tunnels joins the open ends. */
function rim(borders: readonly Border[], x: number, z: number) {
  const west = x === -1152, points = new Map<number, End>(), joins = new Map<End, End>();
  for (const b of borders) {
    const y = b.y;
    if (!y || (b.left !== KIND.wall && b.right !== KIND.wall)) continue;
    const end = (i: number) => {
      const X = b.pts[i], Z = b.pts[i + 1], high = Math.max(y[i], y[i + 1]), low = Math.min(y[i], y[i + 1]);
      if (high - low < 500 || X < 100 * (-1063 - x) || X > 100 * (-1005 - x) || Z < 100 * (935 - z) || Z > 100 * (1005 - z)) return;
      const key = X * 20000 + Z;
      let p = points.get(key);
      if (!p) {
        const a = Math.atan2(Z / 100 + z - CZ, X / 100 + x - CX);
        p = { x: X / 100, z: Z / 100, high: high / 100 + RAISE[KIND.wall], low: low / 100, angle: west && a < 0 ? a + Math.PI * 2 : a };
        points.set(key, p);
      }
      return p;
    };
    let a = end(0);
    for (let i = 2; i < b.pts.length; i += 2) {
      const c = end(i);
      if (a && c) a.angle < c.angle ? joins.set(a, c) : joins.set(c, a);
      a = c;
    }
  }
  return { loop: [...points.values()].sort((a, b) => a.angle - b.angle), joins };
}

// Inside edge of the concrete shell. The camera in the concourse sees its
// underside curve into the sky. The cap, drip groove and soffit share vertices
// at every section. Angles on the map increase clockwise.
const CX = -1034, CZ = 972, RX = 21, RZ = 14.25, CEILING = 37.94;
type Section = { nose: V3[]; nx: number; nz: number };
function section(p: Pick<End, 'x' | 'z' | 'high'>, X: number, Z: number): Section {
  const dx = X + p.x - CX, dz = Z + p.z - CZ, f = 1 / Math.hypot(dx / RX, dz / RZ);
  const x = CX - X + dx * f, z = CZ - Z + dz * f;
  const nx = -dx / (RX * RX), nz = -dz / (RZ * RZ), n = Math.hypot(nx, nz);
  const at = (t: number, y: number): V3 => [mix(x, p.x, t), y, mix(z, p.z, t)];
  const h = 1 / Math.hypot(x - p.x, z - p.z);
  return { nx: nx / n, nz: nz / n, nose: [
    at(1 + 0.05 * h, CEILING), at(0.14 * h, CEILING), at(0.024 * h, CEILING + 0.04), at(0, CEILING + 0.12),
    at(0, 38.21), at(0.024 * h, 38.25), at(0, 38.28), at(0, 39.33), at(0.21 * h, 39.33), at(0.21 * h, 38.83),
    at(1, p.high - 0.08),
  ] };
}
const SKIN = [lining(0.27, 5.55, true), CAST, CONCRETE, CAST, JOINT, CAST, CONCRETE, IVORY, CAST, LID];
function roof(s: Solids, a: End, b: End, x: number, z: number) {
  const n = Math.ceil((b.angle - a.angle) * 13);
  let prev = section(a, x, z);
  for (let i = 1; i <= n; i++) {
    const next = section(i === n ? b : point(a, b, i / n), x, z);
    for (let j = 0; j < SKIN.length; j++) {
      const colour = SKIN[j];
      if (j !== 6) s.quad(prev.nose[j], next.nose[j], next.nose[j + 1], prev.nose[j + 1], colour);
      else {
        // Continuous inward normals around the lip, with sharp arrises above and below.
        const at = (p: Section, k: number) => s.vertex(...p.nose[k], p.nx, 0, p.nz, colour);
        const u = at(prev, j), v = at(next, j), w = at(next, j + 1), t = at(prev, j + 1);
        s.index.push3(u, v, w), s.index.push3(u, w, t);
      }
    }
    prev = next;
  }
}

// Thin, temporary metal fence on an orange plinth, as on the public work road.
// Its supports sit on the survey's kerb, not in a traffic lane.
const FENCE = 1.08, NET = paint('#60859a', STUFF.net);
function rail({ solids: s, low }: Out, a: End, b: End, X: number, Z: number) {
  const at = (p: End, off: number, h: number): V3 => {
    const u = X + p.x - CX, v = Z + p.z - CZ, k = off / Math.hypot(u, v);
    return [p.x - k * u, p.high + h, p.z - k * v];
  };
  const wall = (f: number, g: number, h: number, k: number, c: Paint) => (c === NET ? low : s).quad(at(a, f, h), at(b, f, h), at(b, g, k), at(a, g, k), c);
  wall(-0.13, -0.13, 0.23, -0.06, ORANGE);
  wall(-0.13, 0.1, 0.23, 0.23, STEEL);
  wall(0.1, 0.1, -0.15, 0.23, EDGE);
  wall(-0.035, -0.035, FENCE, 0.23, NET);
  wall(0.025, 0.025, 0.23, FENCE, NET);
  wall(-0.055, -0.055, FENCE, FENCE - 0.055, DARK);
  wall(-0.055, 0.05, FENCE, FENCE, STEEL);
  wall(0.05, 0.05, FENCE - 0.055, FENCE, EDGE);
  const d = length(a, b), n = Math.ceil(d / 2.3);
  for (let j = 0; j < n; j++) {
    const p = point(a, b, j / n);
    low.box(p.x, p.z, p.high + 0.22, p.high + FENCE - 0.057, 0.043, 0.086, (b.x - a.x) / d, (b.z - a.z) / d, STEEL, 15);
  }
}

/** The shuttered work bays under the cantilever. The wall line is also the
 * collision boundary, so the lining stays flush and the floor stays clear. */
function bays(o: Out, a: End, b: End, side: boolean) {
  const d = length(a, b), tx = (b.x - a.x) / d, tz = (b.z - a.z) / d;
  const at = (u: number, y: number, f: number): V3 => [a.x + tx * u - tz * f, y, a.z + tz * u + tx * f];
  const face = (u: number, w: number, bottom: number, top: number, f: number, c: Paint) =>
    o.solids.quad(at(u, bottom, f), at(w, bottom, f), at(w, top, f), at(u, top, f), c);
  const box = (u: number, y: number, f: number, w: number, h: number, depth: number, c: Paint) => {
    const [x, , z] = at(u, y, f);
    o.low.box(x, z, y, y + h, w, depth, tx, tz, c, 59);
  };
  const foot = (a.low + b.low) * 0.5, eave = foot + 3.14;
  const station = side && tx < 0.4 && tz > 0.4;
  face(0, d, foot - 0.24, foot + 0.41, 0.035, DARK);
  face(0, d, foot + 0.4, eave, 0.058, side ? IVORY : EDGE);
  face(0, d, eave, CEILING, 0.058, JOINT);
  const count = Math.max(1, Math.round(d / 1.62));
  for (let j = 1; j < count; j++) {
    const x = (d * j) / count;
    face(x - 0.021, x + 0.021, foot + 0.57, eave - 0.08, 0.081, DARK);
  }
  face(0, d, foot + 0.41, foot + 0.57, 0.083, side ? EDGE : GREEN);
  face(0, d, eave - 0.08, eave + 0.08, 0.085, STEEL);
  face(0, d, eave + 0.4, CEILING, 0.11, side ? CAST : SOFFIT);
  if (d > 1) {
    // Columns and the beams over the gaps, turned with the shell at each bay.
    const n = Math.ceil(d / 5.2);
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) * d / n;
      if (j) box(j * d / n, foot - 0.05, 0.084, 0.38, CEILING - foot + 0.06, 0.14, CAST);
      if (d / n > 2.2) {
        box(u, eave + 0.21, 0.13, 1.41, 0.16, 0.32, DARK);
        box(u, eave + 0.168, 0.197, 1.21, 0.044, 0.13, TUBE);
        if (station) {
          // The concourse has a second line of round downlights over the
          // kerb, and the temporary panels here are retained by cross braces.
          const [x, , z] = at(u, CEILING, 2.35);
          o.low.tube(x, z, CEILING - 0.08, CEILING + 0.04, 0.255, 0.25, 10, DARK, false);
          const y = CEILING - 0.08, sides = o.low.sides(10);
          const edge = (k: number): V3 => [x + 0.255 * Math.cos(k * 2 * Math.PI / sides), y, z + 0.255 * Math.sin(k * 2 * Math.PI / sides)];
          for (let k = 0; k < sides; k++) o.low.tri([x, y, z], edge(k), edge(k + 1), TUBE);
          const half = (d / n) * 0.5 - 0.23;
          for (const k of [-1, 1]) {
            const h = k > 0 ? foot + 0.59 : eave - 0.16, top = k > 0 ? eave - 0.16 : foot + 0.59;
            const f = 0.135 + k * 0.016;
            o.low.quad(at(u - half, h, f), at(u + half, top, f), at(u + half, top + 0.075, f), at(u - half, h + 0.075, f), GREEN);
          }
        }
      }
    }
  }
}

// The posts of three street lights go through the overhang. Close the joints
// round their feet on the upper deck with a raised waterproof collar.
function collars({ low }: Out, props: readonly Prop[], X: number, Z: number) {
  for (const p of props) {
    if (p.t !== PROP.lamp) continue;
    const x = p.x / 100, z = p.z / 100;
    if (X + x > -1054 || X + x < -1061 || Z + z < 944 || Z + z > 999) continue;
    low.tube(x, z, 38.47, 39.15, 0.17, 0.15, 10, CAST);
    low.tube(x, z, 39.15, 39.22, 0.15, 0.091, 10, STEEL);
    low.tube(x, z, CEILING - 0.2, CEILING + 0.025, 0.094, 0.156, 10, EDGE, false);
  }
}

// A portal has its own bearing. All offsets are from its centre in the
// packed survey, looking OUT of the tunnel. Preserve its full clear section.
function mouth({ solids: s, low }: Out, { x, y, z, dx, dz, open }: Front) {
  const { from, to } = open[0], width = to - from, mid = (from + to) / 2, head = y + CLEAR;
  const at = (u: number, h: number, f: number): V3 => [x - dz * u - dx * f, h, z + dx * u - dz * f];
  const block = (u: number, h: number, f: number, w: number, H: number, D: number, c: Paint, faces = 63) => {
    const [a, , b] = at(u, h, f);
    s.box(a, b, h, h + H, w, D, -dz, dx, c, faces);
  };
  block(mid, head - 0.06, 0.53, width + 1.26, 0.63, 0.65, CAST);
  block(mid, head - 0.10, 0.83, width + 1.31, 0.12, 0.18, DARK);
  block(mid, head + 0.105, 0.89, width + 1.32, 0.32, 0.14, CONCRETE);
  // A narrow return hides the join with the tunnel ceiling from an oblique eye.
  block(mid, head + 0.062, -1.42, width + 0.24, 0.15, 2.86, SOFFIT, 32);
  for (const u of [from - 0.3, to + 0.3]) {
    block(u, y + 0.52, 0.417, 0.54, CLEAR - 0.87, 0.081, EDGE, 11);
    block(u, y - 0.16, 0.434, 0.56, 0.75, 0.117, DARK, 27);
    block(u, head - 0.54, 0.47, 0.46, 0.46, 0.20, CAST, 43);
    // Hazard paint is a set of adjacent bands. None lies on top of another.
    const l = u - 0.194, r = u + 0.194;
    for (let j = 0; j < 7; j++) {
      const h = y + 0.7 + j * 0.209;
      low.quad(at(l, h, 0.478), at(r, h + 0.3, 0.478), at(r, h + 0.509, 0.478), at(l, h + 0.209, 0.478), j % 2 ? JOINT : YELLOW);
    }
  }
}

/** Apply after walled in the near worker. The upper guard has the very
 * same footprint as that wall. Over each tunnel the headwalls and their
 * guards already stand in addStructures. Keep those untouched. */
export function addWestRotary(o: Out, [x, z]: [number, number], borders: readonly Border[], fronts: readonly Front[], props: readonly Prop[], roofs: number[]) {
  if (z !== 896 || (x !== -1152 && x !== -1024)) return;
  const { loop, joins } = rim(borders, x, z);
  if (loop.length < 2 || loop.length - 1 - joins.size !== (x === -1152 ? 2 : 0)) return;
  const { stops } = o;
  for (let i = 1; i < loop.length; i++) {
    const a = loop[i - 1], b = loop[i];
    const cap = (a.high + b.high) / 2 + FENCE;
    if (joins.get(a) === b) {
      bays(o, a, b, x === -1024);
      for (let k = stops.length - 6; k >= 0; k -= 6) {
        if ((stops[k] === a.x && stops[k + 1] === a.z && stops[k + 2] === b.x && stops[k + 3] === b.z) ||
            (stops[k] === b.x && stops[k + 1] === b.z && stops[k + 2] === a.x && stops[k + 3] === a.z)) {
          stops[k + 5] = cap;
          break;
        }
      }
      rail(o, a, b, x, z);
    }
    roof(o.solids, a, b, x, z);
  }
  if (x === -1152) staging(o, x, z);
  canopy(roofs, x, z);
  collars(o, props, x, z);
  for (const f of fronts) {
    if (f.x >= 0 && f.x < TILE && f.open.length === 1 && x + f.x > -1060 && x + f.x < -1050 && z + f.z > 947 && z + f.z < 997) mouth(o, f);
  }
}



// The two open steel girders across the southern part of the work site.
// They stop on the slab inside the fence at both ends. The joists have no
// road on them, so there is neither a new floor nor an extra rain mask.
function staging({ solids: steel, low }: Out, x: number, z: number) {
  const dx = 41.3, dz = 9.1, span = Math.hypot(dx, dz), tx = dx / span, tz = dz / span;
  const at = (u: number, h: number, v: number): V3 => [-1058 - x + tx * u - tz * v, h, 976 - z + tz * u + tx * v];
  const box = (out: Solids, u: number, v: number, y: number, a: number, b: number, h: number, c: Paint, cross = false) => {
    const [X, , Z] = at(u, y, v);
    out.box(X, Z, y, y + h, a, b, cross ? -tz : tx, cross ? tx : tz, c, 63);
  };
  const primed = paint('#646a70', STUFF.worn), flange = paint('#808791', STUFF.metal);
  for (const k of [0, span]) {
    box(steel, k, 0, 38.46, 1.35, 4.26, 1.57, CAST);
    box(steel, k, 0, 40.03, 1.46, 4.39, 0.2, DARK);
  }
  for (const s of [-1, 1]) {
    const v = 1.65 * s;
    box(steel, span / 2, v, 40.23, span + 1.28, 0.42, 0.10, flange);
    box(steel, span / 2, v, 40.33, span + 1.26, 0.10, 0.83, primed);
    box(steel, span / 2, v, 41.16, span + 1.30, 0.54, 0.09, flange);
    const u = v + s * 0.18;
    box(low, span / 2, u, 42.26, span + 1.1, 0.045, 0.044, STEEL);
    for (const direction of [-1, 1]) {
      const h = direction > 0 ? 0 : span, w = u + direction * 0.009;
      low.quad(at(h, 41.25, w), at(span - h, 41.25, w), at(span - h, 42.26, w), at(h, 42.26, w), NET);
    }
    for (let j = 0; j <= 14; j++) {
      const k = (span * j) / 14;
      box(low, k, u, 41.25, 0.052, 0.059, 1.01, STEEL);
      box(low, k, v + s * 0.12, 40.33, 0.043, 0.14, 0.83, flange);
      if (s > 0) box(steel, k, 0, 40.65, 3.24, 0.16, 0.35, primed, true);
    }
  }
}

// The common rain pass takes convex quads and keeps 16 at most. Eight chords
// follow the aperture to within 1.60 m. The outer ends extend into earth,
// below street level, including over both tunnel heads.
function canopy(roofs: number[], x: number, z: number) {
  const sector = (i: number) => {
    const a = (i % 8) * Math.PI / 4, u = Math.cos(a), v = Math.sin(a);
    return {
      inner: [CX + RX * u - x, CZ + RZ * v - z],
      outer: [CX + Math.max(-30, Math.min(30, 43 * u)) - x, CZ + (i % 4 ? Math.sign(v) * 38 : 0) - z],
    };
  };
  for (let i = 0; i < 8; i++) {
    const a = sector(i), b = sector(i + 1), mid = (a.outer[0] + b.outer[0] + b.inner[0] + a.inner[0]) / 4;
    if (mid >= 0 && mid < TILE) roofs.push(...a.outer, ...b.outer, ...b.inner, ...a.inner, CEILING);
  }
}

// B1 after the 2025 shortening. Draw on the existing asphalt only.
// u follows the ground-level street's 52.46 m straight (southbound), v
// points to the station. All outlines stay clear of its two through lanes.
export function westPaving(layer: Layer, [x, z]: [number, number]) {
  if (x !== -1152 || z !== 896) return;
  const theta = Math.atan2(4.1, 52.3), dx = Math.sin(theta), dz = Math.cos(theta);
  const at = (u: number, v: number) => [100 * (-1037.55 - x + dx * u + dz * v), 100 * (971.25 - z + dz * u - dx * v)];
  const width = 0.12, r = width * 0.5 + 0.02;
  const line = (path: number[], close = false) => layer.strip(path, close, -100 * r, 100 * r, 1 << KIND.tarred, MARK.white, width, 0.4, 0, false);
  // Three rectangular grids. Stop the internal lines at the edges of the
  // other strips, so that two pieces of the mark never share a triangle.
  const bays = (a: number, b: number, angle: number, w: number, h: number, two: boolean, across: boolean) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    const p = (u: number, v: number) => at(a + u * c - v * s, b + v * c + u * s);
    line([...p(-w, -h), ...p(w, -h), ...p(w, h), ...p(-w, h)], true);
    if (two) line([...p(0, -h + r), ...p(0, h - r)]);
    if (across) {
      if (two) for (const k of [-1, 1]) line([...p(k * r, 0), ...p(k * (w - r), 0)]);
      else line([...p(-w + r, 0), ...p(w - r, 0)]);
    }
  };
  // Two banks of four with a pair between, 18 degrees off that pair.
  bays(0, -9.3, 0, 2.25, 2.36, false, true);
  for (const side of [-1, 1]) bays(side * 7.85, -10.85, -side * Math.PI / 10, 4.5, 2.36, true, true);
  // The long pair and the tapered approach on the station side.
  bays(4.5, 8.65, 0, 9.9, 1.35, true, false);
  line([...at(-5.5, 7.3), ...at(-13.7, 7.3), ...at(-5.5, 9.97)]);
}
