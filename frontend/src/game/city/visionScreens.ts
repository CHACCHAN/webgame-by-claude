// The page draws the films and the tile workers build the cabinets. Share
// the skin in metres of developed length. See docs/realism/vision-screens.md.
// Plain records only: each worker receives its own structured clone.
export interface Screen {
  name: string;
  /** Centre on the supporting wall (approximate on a bend), absolute elevation. */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  nx: number;
  nz: number;
  film: number;
  mount?: { kind: 'square' | 'corner' | 'bridge' } | { kind: 'avenue'; slot: 0 | 1 | 2 };
}

export const SCREEN_OUT = 0.66;
export interface Edge {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

// The outer row of cabinets stands 0.86 m off the circular wall. A straight
// street front enters the bend. The screen over the narrow corner turns
// first, then follows its long wall. Angles turn from north towards west.
interface Bend {
  x: number;
  z: number;
  r: number;
  angle: number;
  lead: number;
  pitch: number;
}
const AVENUE: Bend = {
  x: -838.039, z: 744.664, r: 24.66, angle: -Math.atan2(4.17, 22.44), lead: 13.175, pitch: 1.3,
};
const CORNER: Bend = {
  x: -834.753, z: 816.658, r: 2.7, angle: -Math.PI - Math.atan2(6.72, 14.98), lead: 0.694, pitch: 0.35,
};
export const RIBBON = { width: 52.8, height: 0.96, drop: 4.48 };
const AV_WIDTH = 13.12, AV_END = 1.45, ADVANCE = (RIBBON.width - AV_WIDTH) / 2 - AV_END;

function arc(b: Bend, u: number): Edge {
  const forward = u - b.lead, swept = Math.max(0, Math.min(forward, b.r * Math.PI / 2));
  const theta = b.angle + swept / b.r, nx = -Math.sin(theta), nz = -Math.cos(theta);
  return { nx, nz, x: b.x + nx * b.r + nz * (forward - swept), z: b.z + nz * b.r - nx * (forward - swept) };
}

const wall = (e: Edge, depth: number) => ({ ...e, x: e.x - depth * e.nx, z: e.z - depth * e.nz });
const avenueStart = (i: number) => AV_END + i * ADVANCE;
function avenue(slot: 0 | 1 | 2, name: string, film: number): Screen {
  const p = arc(AVENUE, avenueStart(slot) + AV_WIDTH / 2);
  return { name, ...wall(p, 0.866), y: 55.95, w: AV_WIDTH, h: 7.36, film, mount: { kind: 'avenue', slot } };
}

export const EAST_SCREENS: Screen[] = [
  { name: '東口', x: -801.025, y: 51.94, z: 828.04, w: 12.806, h: 7.204, nx: -0.25424, nz: 0.96714, film: 0, mount: { kind: 'square' } },
  { name: '東口駅前', ...wall(arc(CORNER, 9.48), 0.82), y: 53.64, w: 18.96, h: 8.16, film: 2, mount: { kind: 'corner' } },
  // Different programmes at all phases of the seven-second cycle, including wipes.
  avenue(0, '西武新宿駅前・靖国通り側', 2),
  avenue(1, '西武新宿駅前・正面', 4),
  avenue(2, '西武新宿駅前・線路側', 5),
];

export function isBent(s: Screen) {
  return s.mount?.kind === 'corner' || s.mount?.kind === 'avenue';
}

/** u from the film's left edge. The margin and band have the same drawing surface. */
export function skin(s: Screen, u: number): Edge {
  const m = s.mount;
  if (m?.kind === 'corner') return arc(CORNER, u);
  if (m?.kind === 'avenue') return arc(AVENUE, u + avenueStart(m.slot));
  const { nx, nz } = s, left = u - s.w / 2, out = SCREEN_OUT + 0.01;
  return { nx, nz, x: s.x + left * nz + nx * out, z: s.z - left * nx + nz * out };
}

/** Steel divisions between the three films stay with their nearest panel. */
export function extent(s: Screen): [number, number] {
  if (s.mount?.kind !== 'avenue') return [0, s.w];
  const i = s.mount.slot, start = avenueStart(i);
  return [i * RIBBON.width / 3 - start, (i + 1) * RIBBON.width / 3 - start];
}

/** Split at the tangencies. The two radii require different spacing to
 * keep the sagitta under a centimetre on the real geometry. */
export function sections(s: Screen, lo: number, hi: number, visit: (a: Edge, b: Edge, u: number, v: number) => void) {
  const m = s.mount;
  if (!isBent(s)) return visit(skin(s, lo), skin(s, hi), lo, hi);
  const b = m?.kind === 'avenue' ? AVENUE : CORNER;
  const entry = b.lead - (m?.kind === 'avenue' ? avenueStart(m.slot) : 0), exit = entry + b.r * Math.PI / 2;
  const left = Math.min(hi, Math.max(lo, entry)), right = Math.max(lo, Math.min(hi, exit));
  let a = skin(s, lo), u = lo;
  const next = (v: number) => {
    if (v <= u) return;
    const e = skin(s, v);
    visit(a, e, u, v);
    a = e;
    u = v;
  };
  next(left);
  const n = Math.ceil((right - left) / b.pitch);
  for (let i = 1; i < n; i++) next(left + (right - left) * i / n);
  next(right);
  next(hi);
}

// A panel can cover parts of many short walls of the survey. Test each
// such wall against the actual bend, not just a tangent at its midpoint.
export function onBend(s: Screen, ax: number, az: number, nx: number, nz: number, length: number) {
  const dx = s.x - ax, dz = s.z - az;
  if (dx * dx + dz * dz > (length + s.w + 2) ** 2) return false;
  const [left, right] = extent(s), n = Math.ceil((right - left) / 0.8);
  for (let i = 0; i <= n; i++) {
    const e = skin(s, left + i * (right - left) / n), x = e.x - ax, z = e.z - az;
    const along = x * nz - z * nx, off = x * nx + z * nz;
    if (nx * e.nx + nz * e.nz > 0.88 && along > -0.5 && along < length + 0.5 && off > 0 && off < 1.45) return true;
  }
  return false;
}
