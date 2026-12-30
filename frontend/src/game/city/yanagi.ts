// The roof over the link and the retaining wall between 柳通り and
// the line out of Shinjuku. Work in tile coordinates, as addBuilding.
import type { HouseOut } from './houses';
import { STUFF, paint, type V3 } from './mesh';
import { alleyLights, lamps, pubFronts } from './yanagiLights';
import { littleShops } from './yanagiShops';
import { bendServices } from './tsunohazuKitchen';
import { bankFittings, platformEdge } from './tsunohazuWall';
import { entrances, streetFace } from './yanagiSigns';
import type { Yanagi } from './yanagiPlan';

const RC = paint('#c4b9ae',STUFF.concrete), SHADE = paint('#afa49d',STUFF.concrete);
const CAP = paint('#86827b',STUFF.worn), GAP = paint('#635951',STUFF.worn);
const SHEET = paint('#a6a29d',STUFF.seam), WEB = paint('#5d4e43',STUFF.metal);
const COVER = paint('#826857',STUFF.siding), EAVE = paint('#3c302a',STUFF.wood);
const STRIP = paint('#ffebc2',STUFF.tube);

type Height = (x: number,z: number) => number;

function passage(out: HouseOut, near: boolean) {
  // A projecting first floor on the north side. A steel lintel and
  // return rafters carry the gallery without posts in the clear width.
  const {solids:s,low} = out;
  const front = streetFace(67.35,126.07,70.83,125.64);
  front.box(s,0,front.L,37.45,39.4,-1.205,0,COVER,59);
  const lean = streetFace(63.56,125.92,60.65,126.28);
  lean.box(s,0,lean.L,37.91,38.10,-1.55,0,SHEET,63);
  if (!near) return;
  front.box(s,-0.018,front.L+0.018,37.28,37.45,-0.105,0.03,WEB,47);
  for (let i = 0; i < 6; i++) {
    const x = (i+0.5)*front.L/6;
    front.box(low,x-0.043,x+0.043,37.34,37.45,-1.24,-0.105,WEB,43);
  }
  front.box(low,1.28,2.22,37.23,37.34,-0.66,-0.55,WEB,47);
  front.box(low,1.31,2.19,37.205,37.23,-0.64,-0.57,STRIP,47);
  lean.box(s,0,lean.L,37.76,37.91,-0.12,0.01,EAVE,47);
  for (let i = 0; i < 5; i++) {
    const x = (i+0.5)*lean.L/5;
    lean.box(low,x-0.035,x+0.035,37.81,37.91,-1.56,-0.12,EAVE,43);
  }
}

// The wall stays on the bank. Its cap follows the tracks, above the
// different grades of the alley and the railway. The higher run on top
// consists of sheet metal panels, behind the concrete parapet.
function bank(out: HouseOut, plan: Yanagi, ground: Height | null) {
  const {solids:s,low} = out, {bank:pts,z0} = plan;
  const p = (i: number,h: number,d = 0): V3 => [pts[i][0]+1024+d,h,pts[i][1]-z0-d*0.22];
  const y = (i: number) => ground ? ground(pts[i][0]+1024,pts[i][1]-z0) : 32;
  const h = 37.64;
  let sockets: V3[] = [];
  for (let j = 1; j < pts.length; j++) {
    const i = j-1;
    const a = p(i,y(i)-0.5), b = p(j,y(j)-0.5);
    const f = streetFace(a[0],a[2],b[0],b[2]);
    // Continuous faces, including the seam at z=768.
    s.quad(a,b,p(j,h),p(i,h),RC);
    s.quad(p(j,b[1],0.24),p(i,a[1],0.24),p(i,h,0.24),p(j,h,0.24),SHADE);
    s.quad(p(i,h),p(j,h),p(j,h,0.24),p(i,h,0.24),CAP);
    if (!i && plan.above) s.quad(p(i,a[1],0.24),a,p(i,h),p(i,h,0.24),SHADE);
    if (j===pts.length-1 && !plan.above) s.quad(b,p(j,b[1],0.24),p(j,h,0.24),p(j,h),SHADE);
    if (f.L > 1) {
      s.quad(p(i,h,0.042),p(j,h,0.042),p(j,h+0.96,0.042),p(i,h+0.96,0.042),SHEET);
      s.quad(p(j,h,0.1),p(i,h,0.1),p(i,h+0.96,0.1),p(j,h+0.96,0.1),SHEET);
      s.quad(p(i,h+0.96,0.042),p(j,h+0.96,0.042),p(j,h+0.96,0.1),p(i,h+0.96,0.1),CAP);
      const face = (q: number, left: number, right: number) => s.quad(
        p(q,h,left),p(q,h,right),p(q,h+0.96,right),p(q,h+0.96,left),CAP);
      if (!i && plan.above) face(i,0.1,0.042);
      if (j===pts.length-2 && !plan.above) face(j,0.042,0.1);
    }
    if (!ground) continue;
    out.stops.push(f.ax,f.az,f.bx,f.bz,Math.min(a[1],b[1]),f.L>1?h+0.96:h);
    if (f.L < 1) continue;
    sockets = lamps(out,f,ground,sockets);
    if (plan.railSide) bankFittings(low,f,ground,j,!!plan.above);
    const n = Math.round(f.L/2.6);
    for (let k=0; k<n; k++) {
      const u = (k+0.04)*f.L/n, lo = a[1]+(b[1]-a[1])*k/n;
      f.box(low,u-0.009,u+0.009,lo,h-0.07,0,0.014,GAP,8);
      f.box(low,u-0.024,u+0.024,h,h+0.98,-0.128,-0.016,CAP,31);
    }
    for (let k=1; k<3; k++) f.box(low,0.01,f.L-0.01,h-1.55*k,h-1.55*k+0.011,0,0.007,GAP,8);
    f.box(low,0.006,f.L-0.006,h-0.055,h-0.008,0,0.032,CAP,59);
  }
}

export function addYanagi(out: HouseOut, site: Yanagi, ground: Height | null, passageOpen = false) {
  bank(out,site,ground);
  if (ground) {
    entrances(out,!!site.above);
    littleShops(out,!!site.above);
    if (site.railSide && !site.above) platformEdge(out, passageOpen);
  }
  if (site.above) {
    passage(out,!!ground);
    if (ground) {
      pubFronts(out);
      alleyLights(out);
      if (site.railSide) bendServices(out);
    }
  }
}
