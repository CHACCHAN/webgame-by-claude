// The passage behind the north walk of 新宿大ガード. The public terrain
// follows the bank and the tracks over this walk. Fit a second strip
// between the surveyed pavement and the cut at the foot of the bank.
// Keep all four ties to the existing borders, including the sheet seam.
// Coordinates here are survey centimetres in tile (-8, 5).
import { KIND, type Border } from './format';
import type { Mesh2 } from './ground';

const A = [8430, 4462], B = [8502, 3904], C = [12057, 3818], D = [12478, 4187];
// The old bank has azaleas rooted above the space now occupied by
// the east mouth. The last row overhangs the new retaining wall.
export const inEastMouth = (x: number, z: number) => x > 120 && x < 125.55 && z > 37.25 && z < 41.9;

const starts = (b: Border, p: number[]) => b.pts[0] === p[0] && b.pts[1] === p[1];
const bankSide = (k: number) => k === KIND.pavement || k === KIND.tarred || k === KIND.void;
const inside = ({ pts, closed, left, right }: Border) =>
  !closed && bankSide(left) && bankSide(right) &&
  pts.every((v, i) => i % 2 ? v >= C[1] && v <= A[1] : v >= A[0]);

export const openGallery = (borders: Border[]) =>
  borders.some((b) => b.left === KIND.tiled && b.right === KIND.tarred && starts(b, B));

/** Rebuild just the strip internal to the four junctions. Never address
 * borders by ordinal: their packing order is immaterial to the survey. */
export function galleryBorders(borders: Border[]): Border[] {
  const strip = borders.filter(inside), stub = strip.find((b) => starts(b, [12800, 4158]));
  if (strip.length !== 16 || !stub?.y || stub.pts[4] !== D[0] || stub.pts[5] !== D[1] ||
      !strip.some((b) => starts(b, B)) || !strip.some((b) => starts(b, C)) ||
      !strip.some((b) => b.pts.at(-2) === A[0] && b.pts.at(-1) === A[1])) return borders;

  const out = borders.filter((b) => !inside(b));
  // The existing paving meets the new floor at grade. Copy all the
  // knots and *its* side of the heights, including those on reversed
  // borders. Leave the last 3.23 m to the adjacent sheet untouched.
  out.push({ ...stub, pts: stub.pts.slice(0, 6), y: stub.y.slice(0, 6) });
  for (const b of strip) {
    const left = b.left === KIND.pavement;
    if (!left && b.right !== KIND.pavement) continue;
    const i = b === stub ? 4 : 0;
    const y = b.y?.slice(i).map((_, k, row) => row[(k & ~1) + (left ? 0 : 1)]);
    out.push({ ...b, pts: b.pts.slice(i), y, left: left ? KIND.pavement : KIND.tiled, right: left ? KIND.tiled : KIND.pavement });
  }
  // West: a level opening onto the forecourt. North: the bank still
  // stands behind the new outer wall. East: turn onto the pavement at
  // street level, below a short return carrying the end of the bank.
  out.push(
    { left: KIND.tiled, right: KIND.tarred, closed: false,
      pts: [...B, 8097, 4038, 8065, 4150, 8083, 4330, ...A],
      y: [3200, 3647, 3223, 3223, 3227, 3227, 3225, 3225, 3197, 3197] },
    { left: KIND.void, right: KIND.tiled, closed: false,
      pts: [...B, 9200, 3955, 10600, 3870, 11800, 3775, ...C],
      y: [3206, 3206, 3186, 3186, 3159, 3159, 3150, 3150, 3150, 3150] },
    { left: KIND.tarred, right: KIND.tiled, closed: false,
      pts: [...C, 12352, 3792, 12465, 3880, ...D],
      y: [3579, 3144, 3440, 3147, 3395, 3149, 3386, 3144] },
  );
  return out;
}

// Town metres. Meet the gentle fall of the outer pavement and the
// steeper fan onto the crossing at the west end.
export function galleryY(x: number) {
  const t = (x + 903.26) / 38.59;
  return 31.54 + 0.65 * t * t + Math.max(0, -941.85 - x) * 0.086 + Math.max(0, x + 903.26) * 0.014;
}

/** The ground triangulation can also lay down points of the old lattice
 * between the explicit edges. Grade those, keeping the surveyed heights
 * at the junctions. The mesh and the wheel raster read the same raises. */
export function gradeGallery(m: Mesh2, flat = false) {
  const old = m.raise, grade = new Map<number, number>();
  for (let t = 0; t < m.kind.length; t++) if (m.kind[t] === KIND.tiled) {
    for (let i = 0; i < 3; i++) {
      const p = m.tri[3 * t + i];
      if (m.own[p] || m.x[p] < 8065 || m.x[p] > D[0] || m.z[p] < 3775 || m.z[p] > A[1]) continue;
      grade.set(p, 100 * galleryY(m.x[p] / 100 - 1024) - (flat ? 10 : 0) - m.y[p]);
      m.own[p] = 1;
    }
  }
  m.raise = (p, k) => k === KIND.tiled ? grade.get(p) ?? old(p, k) : old(p, k);
}
