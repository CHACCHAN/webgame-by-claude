// One LOD2 outline, from the station square all the way south to
// Koshu-kaido. Coordinates on the five outer faces are in metres.
import type { Building } from './format';
import type { HouseOut } from './houses';
import { paint, STUFF, type Paint, type Solids } from './mesh';
import { Plane } from './shops';
import { STORE_RING as RING } from './westStoreApproach';

export const STORE_SIDES = [0,1,2,3,4] as const;
/** so high over the floor the new fronts cover the wall on all of them (m) */
export const STORE_CLAD = 33.5;

export function isWestStore(corner: HouseOut['corner'], b: Building) {
  if (corner?.[0] !== -1024 || corner[1] !== 1024 || b.build !== 2 || b.storeys !== 8 ||
    b.height !== 366 || b.base !== 375 || b.roofs.length !== 34 || b.ring.length !== RING.length ||
    !RING.every((n,i) => n === b.ring[i])) return false;
  const roof = (h: number, i: number, x: number, z: number, a: number, b2: number) =>
    b.roofs.some(({ring,y}) => y.length===1 && y[0]===h && ring[i]===x && ring[i+1]===z &&
      ring[i+2]===a && ring[i+3]===b2);
  return roof(351,2,2869,15117,1229,511) && roof(351,4,1229,511,1637,-353) &&
    roof(351,2,1637,-353,5339,-2108) && roof(447,2,3893,-1203,5349,-2025) &&
    roof(447,4,5719,14727,3893,-1203) && roof(463,0,3013,16416,2884,15261) &&
    roof(360,4,3413,19957,3015,16416) && roof(360,0,3413,19957,3474,19930);
}

export function storeFace(p: number[], zero: number, i: number) {
  const [ax,az,bx,bz] = p.slice(2*i,2*i+4);
  return new Plane(ax,az,bx,bz,zero,Math.hypot(bx-ax,bz-az));
}

/** how far a wall that comes from inside along (dx, dz) and ends at (x, z) in one of the new fronts must end before it, not to stand out of the stone (m) */
export function storeEnd(p: number[], x: number, z: number, dx: number, dz: number) {
  for (const i of STORE_SIDES) {
    const f = storeFace(p,0,i), ex = x-f.bx, ez = z-f.bz;
    const u = ex*f.rx+ez*f.rz, d = ex*f.nx+ez*f.nz, out = dx*f.nx+dz*f.nz;
    if (Math.abs(d)<.1 && u>-.1 && u<f.L+.1 && out>.7) return .15/out;
  }
  return 0;
}

export function panel(s: Solids, f: Plane, a: number, b: number, bottom: number, top: number, d: number, c: Paint) {
  s.quad(f.p(a,bottom,d),f.p(b,bottom,d),f.p(b,top,d),f.p(a,top,d),c);
}

export const PEARL = paint('#e6ded1',STUFF.paint), ALU = paint('#c4c4c1',STUFF.metal);
export const STEEL = paint('#7d7c80',STUFF.metal), BLACK = paint('#292932',STUFF.metal);
export const BRONZE = paint('#8d6850',STUFF.metal), INK = paint('#182891',STUFF.paint);
export const BLUE = paint('#233d95',STUFF.paint), WHITE = paint('#faf8f2',STUFF.paint);
export const LIGHT = paint('#ffefd4',STUFF.board,.51);
export const END = 146.97;
