// Kita-Shinjuku, block 1-1. A light is placed in both views from
// this survey. The housing and its lens share the same points.
import { USE, type Building } from './format';

const ring = [12140,5838,11882,6542,8418,5273,9902,1226,13406,2510,13261,2907,13379,2950,12299,5896];
const rise = [703,653,281,653,646,653,653,653,653,591,494,559];
export function isNarukoFront(b: Building) {
  return b.town === 82 && b.use === USE.flats && b.build === 2 && b.storeys === 20 && b.base === 249 &&
    b.height === 565 && b.ring.length === ring.length && ring.every((v,i) => b.ring[i] === v) &&
    b.roofs.length === rise.length && rise.every((v,i) => b.roofs[i].y.length === 1 && b.roofs[i].y[0] === v);
}

// Metres east and south along and across the face onto Ome-kaido.
// The top of the stair head is 5 m higher than the edges below.
const L = Math.hypot(34.64, 12.69), u = 34.64 / L, v = 12.69 / L;
export const NARUKO_TOP = 90.26;
export const NARUKO_LIGHTS = [[30.33,-42.88],[24.74,-.23],[7.82,-42.88],[.23,-.23]].map(([s,d]) => ({
  x: 84.18 + s*u - d*v, z: 52.73 + s*v + d*u, y: NARUKO_TOP + .59,
}));
