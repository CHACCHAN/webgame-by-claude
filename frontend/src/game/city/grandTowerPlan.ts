// Sumitomo Fudosan Shinjuku Grand Tower and the lower drive to its west.
// Survey of 09LD1627 and the measured axes in docs/realism/grand-tower.md.
import { type Building, USE } from './format';

const tower = [3120,1858,5419,2802,1577,12163,-735,11213,-606,10900,-1589,10496,-1307,9810,-1794,9607,1804,843,2104,966,2282,532,3466,1017], drive = [10960,9577,10498,9384,11383,7229,11497,7276,13124,3314,13473,3457];
const roof = [1968,1968,1906,1968,1906,1968,1911,1906,1968,1968,1906,1968,1968,1968,1839,1906];
function matches(b: Building, ring: number[], heights: number[]) {
  return b.build === 2 && b.ring.length === ring.length && ring.every((v,i) => v === b.ring[i]) &&
    b.roofs.length === heights.length && heights.every((v,i) => b.roofs[i].y.length === 1 && b.roofs[i].y[0] === v);
}
export function isGrandTower(b: Building) {
  return b.height === 1876 && b.storeys === 40 && b.use === USE.office && b.town === 84 && b.base === 264 && matches(b,tower,roof);
}
export function grandLot(corner: readonly [number,number] | undefined,b: Building) {
  if (corner?.[1] !== 384) return;
  if (corner[0] === -1792 && isGrandTower(b)) return 'tower';
  if (corner[0] === -1920 && b.height === 51 && b.storeys === 0 && b.use === USE.other &&
      b.town === 0 && b.base === 266 && matches(b,drive,[55,63])) return 'drive';
}

// m points east, n points north, along the sides of the office floors.
// The drive is on the adjacent tile whose origin is 128 m further west.
const u = .927225191, v = .374504266;
export const grandPoint = (m: number,n: number): [number,number] =>
  [-7.35 + u*m + v*n,112.13 + v*m - u*n];

export const GRAND = {
  south:-.626, north:101.724, east:25.697, west:-15.745, head:110.327,
  lobby:47.88, roof:211.62, rim:215.81, tip:217.86, core:222.025, crown:224.52,
  canopy:32.916, gallery:31.639,
};
export const GRAND_MASTS = [[-5.058,89.452,231.935],[-5,85.2,225.9]].map(([m,n,y])=>{
  const [x,z] = grandPoint(m,n);
  return { x,z,y0:n>86.2 ? GRAND.crown-.65 : 220.089,y1:y };
});

// Keep the four pairs of steady lamps, the four on the roof and the
// original two flashing lamps on the antennae.
export const GRAND_LIGHTS = [
  ...[65.76,105.12,144.48,183.84].flatMap(y=>[[25.91,-.84,y],[-15.96,105.886,y]]),
  [25.34,-.27,216.68],[25.34,101.34,216.68],[-15.34,105.22,225.32],[-15.34,11.52,225.32],
].map(([m,n,y])=>{
  const [x,z] = grandPoint(m,n);
  return { m,n,x,y,z };
});
