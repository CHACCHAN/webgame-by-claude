// The ground-floor ring is owned by tile 0. The arched entrances at
// its south end stand in tile 4, which has no footprint for the store.
export const STORE_RING = [8132,18591,4399,20527,3418,19957,1235,511,1637,-353,5339,-2108,6555,8870,7705,14455];

// Azaleas are as wide as 0.58 * 1.70 * 1.18 m on either side of the
// stem. Keep their crowns off the glass as well as the paved approaches.
const CROWN = 1.17;
function door(side: number, a: number, b: number) {
  const [ax,az,bx,bz] = STORE_RING.slice(2*side,2*side+4);
  const length = Math.hypot(ax-bx,az-bz), rx = (ax-bx)/length, rz = (az-bz)/length;
  return (x: number,z: number) => {
    const dx = x-bx/100, dz = z-bz/100, u = rx*dx+rz*dz, d = rx*dz-rz*dx;
    return u >= a-CROWN && u <= b+CROWN && d >= -CROWN && d <= 1.3+CROWN;
  };
}

const north = door(2,26.35,33.06), south = door(2,160.88,168.11), bevel = door(1,.98,11.12);

export function westStoreDoors([x,z]: readonly [number,number]) {
  if (x !== -1024) return;
  if (z === 1024) return north;
  if (z === 1152) return (u: number,v: number) => south(u,v+128) || bevel(u,v+128);
}
