// The two hotels are a single PLATEAU complex on sheet -3_2, tile 1.
// Check the shared footprint, the main outer ribs and the south block
// together: a re-indexed roof survey needs another look at these details.
import { USE, type Building } from './format';
import { hash } from './mesh';

export function isKeio(b: Building) {
  return b.use === USE.hotel && b.build === 2 && b.storeys === 47 && b.base === 364 &&
    b.roofs.length === 60 && b.ring.length === 44 && b.ring[0] === -1490 && b.ring[1] === 10759 &&
    b.roofs[57].ring[0] === -2652 && b.roofs[57].y[0] === 1663 &&
    b.roofs[22].ring[0] === 2759 && b.roofs[22].y[0] === 1288 &&
    b.roofs[42].ring[0] === -2890 && b.roofs[42].y[0] === 1728;
}

// The two crowns differ in elevation by 37.5 m. Treating their extreme
// corners as one roof had left two lights floating above the south lift.
export function keioLamps(b: Building, out: number[], dx: number, dz: number) {
  const phase = hash(b.ring[0], b.ring[1]) * .999;
  for (const [i, j, h, n] of [[57, 0, 203.2, 4], [57, 1, 203.2, 4], [32, 0, 203.2, 4], [32, 1, 203.2, 4],
                               [2, 0, 165.7, 3], [2, 1, 165.7, 3], [22, 0, 165.7, 3], [22, 1, 165.7, 3]]) {
    const p = b.roofs[i].ring;
    for (let k = 1; k <= n; k++) {
      if (k !== n && j) continue;
      const y = k === n ? h + .22 : 39 + (h - 39) * k / n;
      out.push(dx + p[2 * j] / 100, y, dz + p[2 * j + 1] / 100, i >= 32 && k === n ? phase : -1);
    }
  }
  for (const i of [0, 2]) {
    const r = b.roofs[42].ring;
    out.push(dx + r[2 * i] / 100, 209.45, dz + r[2 * i + 1] / 100, phase);
  }
}
