// 角筈ガード. Running east the left wall has the green road and the
// right one the red road. Both fit the actual edges of the lower walk.
// Each roof panel spans between corresponding stations on those edges,
// including the skew end under the easternmost track.
import type { Hall } from './covers';
import { TILE } from './format';
import type { HouseOut } from './houses';
import { hash, paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import { Plane } from './shops';
import { LAMP } from './street';
import { streetscape } from './tsunohazuArt';
import { floorY, north, SOFFIT as H, south } from './tsunohazuPassage';
import { eastPortal, westPortal } from './tsunohazuPortals';
import { INDOORS, RISE } from './tunnels';

const SLAB = paint('#8e867b',STUFF.concrete), LID = paint('#b0aba0',STUFF.galv);
const LIME = paint('#c3bca5',STUFF.paint), DRIP = paint('#797266',STUFF.worn);
const SEAL = paint('#433c32',STUFF.metal), DRAIN = paint('#484847',STUFF.metal);
const RIM = paint('#a09a87',STUFF.galv), HANDLE = paint('#6a737a',STUFF.paint);
const OPAL = paint('#f7f7f1',STUFF.tube,.31), IVORY = paint('#e9debb',STUFF.paint);
const BASE = paint('#544d44',STUFF.stone), MORTAR = paint('#8d7c6f',STUFF.tile);
const CLAY = ['#b89b7e','#b09578','#c6ab8f','#a98f79','#d2b398'].map(c => paint(c,STUFF.tile));
type Section = (t: number, d: number, y: number) => V3;

export function addTsunohazu(o: HouseOut, left: boolean, halls?: Map<number,Hall>, roofs?: number[]) {
  const X = left ? TILE : 0, fine = !!halls;
  for (let j = 1; j < north.length; j++) {
    if ((north[j][0] <= 0) !== left) continue;
    const side = (i: number) => {
      const [x,z] = north[i], [u,v] = south[i];
      return (d: number, y: number): V3 => [X + (x + d*(u-x))/100, y, (z + d*(v-z))/100];
    };
    const a = side(j-1), b = side(j);
    const p: Section = (t,d,y) => {
      const l = a(d,y), r = b(d,y);
      return [l[0]+t*(r[0]-l[0]),y,l[2]+t*(r[2]-l[2])];
    };
    const n = Math.round((north[j][0] - north[j-1][0]) / 100);
    ceiling(o, p, fine ? n : 0, j === 1 ? -1 : j === north.length-1 ? 1 : 0);
    if (roofs) {
      // The rail bed carries the train. Its underside stops the rain.
      // Stay on this tile, right up to the skew edge of the entrance.
      for (const [x,,z] of [a(0,H), b(0,H), b(1,H), a(1,H)]) roofs.push(x,z);
      roofs.push(H);
    }
    for (const d of [0,1]) {
      const [x,,z] = d ? a(d,0) : b(d,0), [u,,v] = d ? b(d,0) : a(d,0);
      const f = new Plane(x,z,u,v,0,Math.hypot(x-u,z-v));
      const y = (q: number) => floorY(100*(f.x(q)-X))/100;
      const base = (q: number) => f.p(q,y(q)-.034,.009);
      o.solids.quad(base(0),base(f.L),f.p(f.L,H,.009),f.p(0,H,.009),CLAY[0]);
      if (!fine) continue;
      panelling(o.low, f, y, j, d);
      lighting(o, f);
      streetscape(o.low, f, H-.958, j, d);
    }
    if (fine) {
      // Flush longitudinal expansion joint and one transverse cover
      // before the last track. No cross joint at the streaming seam.
      const q = (t: number,d: number) => {
        const [x,,z] = p(t,d,0);
        return [x,floorY((x-X)*100)/100+.008,z] as V3;
      };
      o.low.quad(q(0,.502),q(1,.502),q(1,.498),q(0,.498),SEAL);
      if (j === 2 || j === 9) o.low.quad(q(0,.964),q(.003,.964),q(.003,.036),q(0,.036),SEAL);
    }
  }

  // Each light represents both facing troughs. Use the tunnel lights'
  // virtual rise and a foot on the low tiled dado. This keeps the
  // covered cells in range where the survey's lattice is the rail deck.
  if (!halls || !o.street) return;
  if (left) westPortal(o,roofs);
  else eastPortal(o);
  const dx = 1 / Math.hypot(1,.04), top = H + RISE, { lamps } = o.street;
  for (let x = left ? -17.5 : 2.5; x < (left ? 0 : 30); x += 5) {
    halls.set(lamps.length / LAMP, { dx, dz: -.04*dx, left: 1.3, right: 1.3 });
    lamps.push(x+X, top, 74.12-.04*x, INDOORS, .094, top - (floorY(x*100)/100+.36));
  }
}

function ceiling(o: HouseOut, p: Section, n: number, end: number) {
  const s = o.solids;
  s.quad(p(0,0,H),p(1,0,H),p(1,1,H),p(0,1,H),LID);
  // Small folded returns break up the continuous highlight on the
  // varnish. At either end close the thickness of the track bed.
  for (let k = 0; k < 3*n; k++) {
    const a = k/(3*n), b = (k+.98)/(3*n), h = H-.009;
    // Light reflected from the adjacent troughs. Carry the falloff
    // in the folded sheets' own colours, even at the lower settings.
    const c = hash(k, n, 53), v = o.low;
    for (const d of [.088,.148,.238,.376,.5,.624,.762,.852,.912]) {
      const r = 2.6*(Math.min(d,1-d)-.081);
      const tint = paint('#f3e6c8', STUFF.tube, (.82+.28*c)*(.005+.049/(1+19*r*r)));
      const i = v.vertex(...p(a,d,h),0,-1,0,tint);
      v.vertex(...p(b,d,h),0,-1,0,tint);
      if (d > .088) {
        v.index.push3(i-2,i-1,i+1);
        v.index.push3(i-2,i+1,i);
      }
    }
    s.quad(p(b,.09,h),p(b,.09,H),p(b,.91,H),p(b,.91,h),DRIP);
  }
  if (!end) return;
  const t = end < 0 ? 0 : 1, d = t, e = 1-t;
  s.quad(p(t,d,H),p(t,e,H),p(t,e,37.52),p(t,d,37.52),SLAB);
}

// Inclined opal glass with a shadow gap and two pairs of metal stops.
// Both ends of each run terminate square at a measured wall joint.
function lighting(o: HouseOut, f: Plane) {
  const s = o.low;
  const n = Math.max(1,Math.round(f.L/1.12));
  const strip = (a: number,b: number,y: number,d: number,v: number,e: number,c: Paint) =>
    s.quad(f.p(a,H-y,d),f.p(b,H-y,d),f.p(b,H-v,e),f.p(a,H-v,e),c);
  strip(0,f.L,.361,.014,.332,.067,SEAL);
  strip(0,f.L,.332,.067,.301,.075,RIM);
  strip(0,f.L,.301,.075,.133,.255,DRIP);
  strip(0,f.L,.133,.255,.107,.281,LIME);
  strip(0,f.L,.107,.281,0,.352,DRIP);
  for (let i = 0; i < n; i++) {
    const a = i*f.L/n, b = (i+1)*f.L/n;
    strip(a+.013,b-.013,.3,.081,.137,.255,OPAL);
    strip(a-.005,a+.014,.305,.084,.13,.271,RIM);
    if (i % 2 === 0) {
      const half = (Math.min(f.L,b+f.L/n)-a)/2, u = a+half;
      o.glows.push(f.x(u,.19),f.z(u,.19),f.nx,f.nz,half,2.91,
        1.24*half,1.21*half,1.15*half,H-.219,.094,.68,.66,.61,2);
    }
  }
}

function panelling(s: Solids, f: Plane, y: (u: number) => number, j: number, side: number) {
  const L = f.L, top = H-.985;
  const face = (a: number,b: number,k: number,h: number,d: number,c: Paint) =>
    s.quad(f.p(a,k,d),f.p(b,k,d),f.p(b,h,d),f.p(a,h,d),c);
  const toe = (u: number,h: number,d: number) => f.p(u,y(u)+h,d);
  s.quad(toe(0,-.02,.027),toe(L,-.02,.027),toe(L,.134,.027),toe(0,.134,.027),BASE);
  s.quad(toe(0,.008,.151),toe(L,.008,.151),toe(L,.008,.027),toe(0,.008,.027),DRAIN);
  s.quad(toe(0,.01,.161),toe(L,.01,.161),toe(L,.01,.15),toe(0,.01,.15),RIM);
  const n = Math.round(L/.053), rows = Math.ceil((top-Math.min(y(0),y(L))-.112)/.053);
  for (let i = 0; i < n; i++) {
    const a = L*i/n, b = L*(i+1)/n;
    const u = hash(i, j, 71+side);
    const d = Math.floor(u * (rows-1)), h = top-.053*d;
    // Narrow grout lines share the whole course. Much of this wall
    // is seen at grazing incidence. A few exchanged tiles interrupt it.
    face(a,a+.0025,top-.053*rows,top,.019,MORTAR);
    if (u < .71) face(a+.0025,b,h-.052,h,.017,CLAY[Math.floor(hash(i,j,17)*CLAY.length)]);
    if (!(i%5)) s.quad(toe(a,.011,.15),toe(a+.008,.011,.15),toe(a+.008,.011,.031),toe(a,.011,.031),DRIP);
  }
  for (let i = 0; i < rows; i++) face(0,L,top-.053*i-.0025,top-.053*i,.021,MORTAR);
  f.box(s,0,L,top-.012,top+.027,.01,.044,RIM);
  const count = Math.max(1,Math.round(L/3.4));
  for (let i = 0; i < count; i++) {
    const m = (i+.47+.085*side)*L/count;
    const h = top-.055;
    f.box(s,m-.211,m+.211,h-.552,h+.012,.016,.03,SEAL);
    f.box(s,m-.201,m+.201,h-.536,h,.03,.036,IVORY);
    f.box(s,m-.171,m-.151,h-.307,h-.218,.035,.059,HANDLE);
    for (const k of [.089,.433]) f.box(s,m+.192,m+.2,h-k-.035,h-k,.035,.045,RIM);
  }
}
