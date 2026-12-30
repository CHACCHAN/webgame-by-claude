// The red lamps of high buildings: over 60 m the aviation law asks for them (航空障害灯). At the roof's corners, over 90 m
// also on the way up, no more than 45 m apart; from 150 m on those on top, and on the masts that stand there, flash
// slowly, the others burn on. The workers say where they are (`redLamps`), `RedLampsView.ts` draws them. DOM-free.
import { isNarukoFront, NARUKO_LIGHTS } from './narukoFrontPlan';
import { FRONT_LIGHTS, isFrontTower } from './frontTowerPlan';
import { GRAND_LIGHTS, GRAND_MASTS, isGrandTower } from './grandTowerPlan';
import { isNomura, nomuraLamps } from './nomuraPlan';
import { isSompo, sompoLamps } from './sompoPlan';
import { isWestStationBlock, westStationLamps } from './westStationPlan';
import { chuoTower } from './chuo';
import { addCenterRoof, centerMasts, addMitsuiRoof, mitsuiMasts } from './chuoRoof';
import { TOWER } from './cladding';
import { COCOON, frame, isCocoon } from './cocoonShape';
import type { Building } from './format';
import { addKeioMasts, isKeio, keioLamps, keioMasts } from './keioPlan';
import { STUFF, hash, paint, type Solids } from './mesh';

/** numbers a lamp: x, y, z (m), and when it flashes (0 … 1: its place in the round; −1: it burns on) */
export const RED = 4;
export interface Mast {
  x: number;
  z: number;
  y0: number;
  y1: number;
}

/** the building's own height (m) with its surveyed roofs */
const heightOf = (b: Building) => Math.max(b.height, ...b.roofs.map((r) => Math.max(...r.y))) / 10;

/** the four outermost points (m) of what of a building reaches higher than `y` m over its base */
function corners(b: Building, y: number): [number, number][] {
  const P: number[] = [], turn = Math.atan2(b.ring[3] - b.ring[1], b.ring[2] - b.ring[0]), c = Math.cos(turn), s = Math.sin(turn);
  for (const r of b.roofs) if (Math.max(...r.y) / 10 > y) P.push(...r.ring);
  if (!P.length) P.push(...b.ring);
  const best: [number, number][] = [[0, 0], [0, 0], [0, 0], [0, 0]], far = [-Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 2) {
    const x = P[i] / 100, z = P[i + 1] / 100, u = x * c + z * s, v = z * c - x * s;
    for (let k = 0; k < 4; k++) {
      const d = (k & 1 ? u : -u) + (k & 2 ? v : -v);
      if (d > far[k]) (far[k] = d), (best[k] = [x, z]);
    }
  }
  return best;
}

/** the masts on a high roof: one or two, painted in bands */
export function mastsOf(b: Building): Mast[] {
  if (isKeio(b)) return keioMasts();
  if (isGrandTower(b)) return GRAND_MASTS;
  if (isSompo(b) || isNomura(b)) return [];
  const tower = chuoTower(b);
  if (tower === 'center') return centerMasts(b);
  if (tower === 'mitsui') return mitsuiMasts(b);
  const H = heightOf(b), seed = b.ring[0] * 31 + b.ring[1];
  if (H < 120 || hash(seed, 301) < 0.3) return [];
  const at = corners(b, H - 6), mid = (k: 0 | 1) => at.reduce((s, p) => s + p[k], 0) / 4, x = mid(0), z = mid(1), y0 = b.base / 10 + H - 0.5, two = hash(seed, 302) < 0.55;
  return (two ? [0.3, -0.3] : [0.12]).map((f, i) => ({ x: x + (at[0][0] - x) * f, z: z + (at[0][1] - z) * f, y0, y1: y0 + 8 + 11 * hash(seed, 303 + i) }));
}
export function addMasts(s: Solids, b: Building) {
  if (isKeio(b)) return addKeioMasts(s, b);
  const tower = chuoTower(b);
  if (tower === 'center') return addCenterRoof(s, b);
  if (tower === 'mitsui') return addMitsuiRoof(s, b);
  const red = paint('#a5321f', STUFF.metal), white = paint('#c9c8c3', STUFF.metal);
  for (const m of mastsOf(b)) for (let k = 0, n = Math.max(3, Math.round((m.y1 - m.y0) / 2.6)); k < n; k++) {
    const at = (i: number) => m.y0 + ((m.y1 - m.y0) * i) / n, r = (i: number) => 0.34 - (0.2 * i) / n;
    s.tube(m.x, m.z, at(k), at(k + 1), r(k), r(k + 1), 4, k % 2 ? white : red, k === n - 1);
  }
}

/** a building's lamps into `out`, their places moved by (dx, dz) */
export function redLamps(b: Building, out: number[], dx = 0, dz = 0) {
  const H = heightOf(b);
  if (H <= TOWER || b.build === 3) return;
  if (isKeio(b)) return keioLamps(b, out, dx, dz);
  if (isCocoon(b)) {
    // Only the three frames rise above 60 m. The hall shares the
    // footprint and would otherwise get airborne lights on its far edge.
    const when = hash(b.ring[0], b.ring[1]) * 0.999;
    for (let k = 1; k <= 5; k++) for (let i = 0; i < 3; i++) {
      const [x, y, z] = frame(i, COCOON.top * k / 5, COCOON.half, 0.35);
      out.push(x + dx, y + (k === 5 ? 0.18 : 0), z + dz, k === 5 ? when : -1);
    }
    return;
  }
  if (isFrontTower(b)) {
    const phase = hash(b.ring[0], b.ring[1]) * .999;
    for (const { x,y,z,top } of FRONT_LIGHTS) out.push(x + dx, y, z + dz, top ? phase : -1);
    return;
  }
  if (isGrandTower(b)) {
    const phase = hash(b.ring[0], b.ring[1]) * .999;
    for (const { x,y,z } of GRAND_LIGHTS) out.push(x+dx,y,z+dz,-1);
    for (const { x,y1,z } of GRAND_MASTS) out.push(x+dx,y1,z+dz,phase);
    return;
  }
  if (isNarukoFront(b)) {
    for (const { x, y, z } of NARUKO_LIGHTS) out.push(x + dx, y, z + dz, -1);
    return;
  }
  if (isNomura(b)) return nomuraLamps(b, out, dx, dz);
  if (isSompo(b)) return sompoLamps(b, out, dx, dz);
  if (isWestStationBlock(b)) return westStationLamps(b, out, dx, dz);
  // (a farm of them flashes together; in a town every house has a clock of its own)
  const base = b.base / 10, when = H >= 150 ? hash(b.ring[0], b.ring[1]) * 0.999 : -1, floors = H > 90 ? Math.ceil(H / 45) : 1, masts = mastsOf(b);
  for (let k = 1; k <= floors; k++) {
    const y = (H * k) / floors, top = k === floors;
    corners(b, y - (top ? 8 : 0)).forEach(([x, z], i) => (top || i === 0 || i === 3) && out.push(x + dx, base + y + (top ? 1.2 : 0), z + dz, top && !masts.length ? when : -1));
  }
  // Two radio towers continue above the platforms. Mount the beacons
  // outside the antenna shafts, on opposite outer edges of the platforms.
  const radios = masts.length === 2 && chuoTower(b) === 'center';
  for (const m of masts) {
    const offset = radios ? (m === masts[0] ? -1.49 : 1.49) : 0;
    out.push(m.x + offset + dx, m.y1 + 0.3, m.z + dz, when);
  }
}
