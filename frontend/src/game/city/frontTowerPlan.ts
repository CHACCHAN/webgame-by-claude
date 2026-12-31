// Kita-Shinjuku 1-2, the office block immediately east of NarukoFront.
// The pack's ground ring is slightly skewed. The storeys follow the
// measured axes of the curtain wall. See docs/realism/front-tower.md.
import { type Building, USE } from './format';

const ring = [2379,6229,3187,4172,3449,4266,4864,535,9099,2062,6364,9239,2085,7697,2587,6304];
const heights = [1546,1628,1595,1628,1595,1595,1628,1628,1552,1595,1556,1628,194,1595];
export function isFrontTower(b: Building) {
  return b.height === 1547 && b.storeys === 35 && b.use === USE.office && b.town === 82 &&
    b.build === 2 && b.base === 264 && b.ring.length === ring.length && ring.every((v,i) => v === b.ring[i]) &&
    b.roofs.length === heights.length && heights.every((v,i) => b.roofs[i].y.length === 1 && b.roofs[i].y[0] === v);
}

const ux = .93692224, uz = .34953787;
export const frontPoint = (s: number, d: number): [number, number] =>
  [21.3058 + s*ux - d*uz, 76.826 + s*uz + d*ux];

// Column axes run 43.2 by 50.4 m. The outside extends 1 m beyond.
export const FRONT_TOWER = { width: 45.2, depth: 52.4, podium: 45.75, roof: 181.14, rim: 189.12 };
const { width: W, depth: D } = FRONT_TOWER;

// Keep the three pairs below and the four flashing ones above.
// On the long diagonal the lower lights stand off the cut corners.
export const FRONT_LIGHTS = [
  ...[67.1,107.8,148.5].flatMap(y => [[.08,-.08,y],[W-.08,-D+.08,y]]),
  [.62,-.62,190.4], [.62,-D+.62,190.4], [W-.62,-.62,190.4], [W-.62,-D+.62,190.4],
].map(([s,d,y]) => {
  const [x,z] = frontPoint(s,d);
  return { s,d,x,z,y,top: y > FRONT_TOWER.rim };
});
