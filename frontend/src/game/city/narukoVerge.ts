import { KIND, type Border, type Tile } from './format';
import type { Mesh2 } from './ground';

// -3_0/8. The pavement crosses the narrow lane between two kerbs, both
// unbroken in the survey. Match their surveyed ends, in cm from the tile.
export function narukoMouth({ borders }: Pick<Tile, 'borders'>) {
  const a = borders[62], b = borders[42];
  if (a?.left !== KIND.road || a.right !== KIND.pavement || a.y ||
      b?.left !== KIND.pavement || b.right !== KIND.road || b.y) return;
  const inner = a.pts, outer = b.pts;
  if (inner[0] !== 1339 || inner[1] !== 6342 || inner[2] !== 1083 || inner[3] !== 6375 ||
      outer[6] !== 7065 || outer[7] !== 4989 || outer[8] !== 0 || outer[9] !== 6005) return;
  // Centre of the 2.58 m opening to the gap between the tree and lamp.
  const d = Math.hypot(113, 541), cx = 113 / d, cz = -541 / d;
  return { x: 1264, z: 6086, cx, cz, ax: -cz, az: cx, half: 149, far: 365 };
}

// Adding the cut to this 71 m edge would move the automatic slope
// samples at the far end by a few millimetres and change three paving
// cells there. Retain its first two existing samples, in centimetres.
export function keepNarukoProfile(borders: Border[]) {
  const p = borders[42].pts;
  const end = p.findIndex((x, i) => !(i % 2) && x === 7065 && p[i + 1] === 4989);
  if (end >= 0) p.splice(end + 2, 0, 5803, 5170, 5220, 5254);
}

// A tyre clearing the pole brushes the earthen shoulder. Feather its
// 4 cm edge down to 2 cm at the shared vertex of the two sheets.
export function gradeNarukoVerge(m: Mesh2 & { borders: Border[] }, x: number, z: number) {
  if (z !== 256 || (x !== -1664 && x !== -1536)) return;
  const west = x === -1664, edge = m.borders[west ? 83 : 120];
  if (edge?.left !== KIND.earth || edge.right !== KIND.road ||
      edge.pts.join() !== (west ? '12800,11671,12651,12154' : '99,11350,0,11671')) return;
  const p = m.x.findIndex((u, i) => u === (west ? 12800 : 0) && m.z[i] === 11671);
  if (p < 0 || m.raise(p, KIND.earth) !== 4) return;
  const raise = m.raise;
  m.raise = (q, k) => q === p && k === KIND.earth ? 2 : raise(q, k);
}
