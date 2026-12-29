// The low pavilion facing Kita-dori is a separate circular roof in the
// survey. Keep all 52 roof patches and the surveyed footprint.
import { CLAD } from './cladding';
import type { Building } from './format';
import { FRONT, HAS } from './fronts';
import type { Face, pack565 } from './houses';
import { paint, STUFF, type Solids, type V3 } from './mesh';

const circle = [
  3661, 9245, 3911, 9021, 4208, 8865, 4535, 8789, 4703, 8782, 5035, 8831, 5194, 8886, 5484, 9054,
  5611, 9164, 5724, 9289, 5898, 9576, 5956, 9734, 6010, 9990, 5990, 10337, 5914, 10607, 5782, 10830,
  5617, 11036, 5436, 11200, 5186, 11348, 5032, 11403, 4778, 11447, 4463, 11438, 4335, 11407, 4048, 11282,
  3793, 11118, 3613, 10954, 3479, 10765, 3369, 10433, 3336, 10174, 3335, 9990, 3358, 9840, 3411, 9680, 3476, 9525,
];
export const isChuoPavilion = (b: Building) => b.base === 390 && b.height === 97 && b.storeys === 2 && b.roofs.length === 52 &&
  b.ring.length === circle.length && circle.every((v, i) => v === b.ring[i]);

export const pavilionRoof = paint('#98a399', STUFF.seam);

export function pavilionPane(face: Face, code: typeof pack565) {
  face.front = FRONT.curtain;
  face.has = HAS.home;
  face.storeys = 2;
  face.storey = face.ground = 4.3;
  face.clad = CLAD.curtain;
  face.colour = code('#564e42');
}

export function addPavilionEaves(s: Solids, P: number[], base: number) {
  const bronze = paint('#464038', STUFF.metal), fascia = paint('#cbc9b7', STUFF.paint);
  const n = P.length / 2;
  const eave = (i: number, h: number, depth: number): V3 => {
    const x = P[i * 2], z = P[i * 2 + 1], dx = x - 46.73, dz = z - 101.16;
    const scale = depth / Math.hypot(dx, dz);
    return [x + dx * scale, base + h, z + dz * scale];
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = eave(i, 8.29, 0.32), b = eave(j, 8.29, 0.32), c = eave(j, 8.67, 0.32), d = eave(i, 8.67, 0.32);
    s.quad(b, a, d, c, fascia);
    s.quad(a, b, eave(j, 8.29, -0.12), eave(i, 8.29, -0.12), bronze);
    s.quad(c, d, eave(i, 8.67, -0.34), eave(j, 8.67, -0.34), fascia);
    const [x, , z] = eave(i, 0, 0.02);
    s.tube(x, z, base - 0.6, base + 8.29, 0.066, 0.066, 5, bronze, false);
  }
}
