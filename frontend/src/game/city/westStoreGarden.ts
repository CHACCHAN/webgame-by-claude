import { letters } from './guardWestType';
import type { HouseOut } from './houses';
import { hash, outer, paint, STUFF, type Solids } from './mesh';
import { SIGNS } from './omoideSigns';
import { bar } from './shapes';
import type { Plane } from './shops';
import { ALU, BLACK, END, INK, PEARL, STEEL, WHITE, panel } from './westStorePlan';
import { STORE_NAME, petals, stationBoard } from './westStoreSign';

const COURSE = paint('#d4cfc7',STUFF.paint);

// The two sides of the tall eastern plant room follow roof 15.
// It stands almost 29 m back from the long garden parapet.
export function stationTower(out: HouseOut, f: Plane, west: Plane, near: boolean) {
  const s = out.solids;
  // Hood and fascia of the sign in front of the penthouse.
  f.box(s,.2,16.79,35.11,44.721,-2.44,-.03,PEARL,63);
  f.box(s,1.32,15.39,35.41,44.46,-.054,.035,STEEL);
  panel(s,f,1.51,15.2,35.57,44.31,.058,WHITE);
  f.box(s,3.12,13.41,35.69,44.37,.052,.162,ALU);
  panel(s,f,3.23,13.3,35.78,44.285,.177,WHITE);
  petals(s,f,8.25,40.93,3.46,.221,INK);
  letters(s,f,STORE_NAME,4.61,11.95,36.19,38.273,.22,INK,SIGNS,.741);
  stationBoard(out,f,1.42,15.431,45.08,.138,near);
  for(let k=0;k<=5;k++) {
    const x = 1.87+2.607*k;
    f.box(s,x-.068,x+.068,44.68,48.29,-.863,-.457,STEEL,63);
  }
  panel(s,west,-14.07,146.28,33,44.7,-28.26,PEARL);
  if (!near) return;
  for(let k=0;k<38;k++) {
    const y=35.2+.242*k;
    for (const [a,b] of [[.238,1.32],[15.39,16.71]]) panel(s,f,a,b,y,y+.058,.013,ALU);
  }
  for(let k=0;k<46;k++) {
    const y=33.06+.252*k;
    panel(s,west,-14.07,146.28,y,y+.054,-28.23,COURSE);
  }
  for (const x of [3.06,13.47]) f.box(s,x-.054,x+.054,35.73,44.39,.051,.301,STEEL);
}

const LEAVES = ['#435832','#597239','#718548','#5e7443','#394f2d'].map(t => paint(t,STUFF.leaf));
const FENCE = paint('#424d4c',STUFF.glass), DECK = paint('#a88567',STUFF.wood);

function parapet(s: Solids, f: Plane, length: number, near: boolean) {
  panel(s,f,0,length,33.55,35.105,.107,FENCE);
  f.box(s,0,length,33.476,33.621,.04,.305,ALU);
  f.box(s,0,length,35.064,35.164,-.104,.21,ALU);
  // The outline of roof 1 protrudes as far as d=0.06 on the west.
  const bays = Math.round(length/2.23);
  for(let i=0;i<=bays;i++) {
    const x = length*i/bays;
    if (near) f.box(s,x-.044,x+.044,33.534,35.08,.062,.211,STEEL,11);
    else panel(s,f,x-.062,x+.062,33.605,35.072,.146,ALU);
  }
  if (!near) return;
  for(let i=0;i<bays;i++) {
    const a=length*i/bays, b=length*(i+1)/bays;
    // A strip of planting is visible through the tinted screen.
    const y = 34.78+hash(13,i)*.291;
    panel(s,f,a+.052,b-.052,33.67,y,.118,LEAVES[i%LEAVES.length]);
  }
  bar(s,f.p(0,34.07,.193),f.p(length,34.07,.193),.04,.04,4,ALU);
}

// Two staggered rings of leaves. Give each vertex a radial normal
// so the daylight rolls over the crown, including at the far level.
function crown(s: Solids, f: Plane, x: number, d: number, rise: number, radius: number, n: number,
  stem = true) {
  const root = rise>3 ? 33.69 : 33.397, tip = 33+rise;
  if (stem) bar(s,f.p(x,33,d),f.p(x,root+.91,d),.092,.057,5,DECK);
  const tint = LEAVES[Math.floor(hash(74,x,d)*4)];
  const bottom = s.vertex(...f.p(x,root,d),0,-1,0,tint);
  const top = s.vertex(...f.p(x+.09,tip,d+.104),0,1,0,tint);
  for(let j=0;j<2;j++) for(let i=0;i<n;i++) {
    const a = 2*Math.PI*(i+.355*j)/n;
    const w = Math.cos(a), z = Math.sin(a), h = (j ? .714 : .294)+.084*(hash(171+i,x,j)-.5);
    const r = radius*(.788+hash(x+j,i,2)*.266);
    const nx = w*f.rx+z*f.nx, nz = w*f.rz+z*f.nz;
    const ny = .898*(2*h-1), inv = 1/Math.hypot(1,ny);
    s.vertex(...f.p(x+w*r,root+h*(tip-root),d+z*r),nx*inv,ny*inv,nz*inv,tint);
  }
  for(let i=0;i<n;i++) {
    const a = top+1+i, b = top+1+(i+1)%n;
    s.index.push3(bottom,a,b);
    s.index.push3(a,a+n,b);
    s.index.push3(b,a+n,b+n);
    s.index.push3(a+n,top,b+n);
  }
}

const TURF = paint('#54723a',STUFF.leaf), TEAK = paint('#bd8857',STUFF.wood);
const BULB = paint('#ffd487',STUFF.board,.96), OLIVE = paint('#757856',STUFF.metal);
const PAVING = paint('#ccab89',STUFF.stone), GLASS = paint('#394248',STUFF.glass);

// A table with a central grill, four folding chairs. The two
// intersecting legs can be seen through each end of a seat.
function setting(s: Solids, f: Plane, u: number, d: number, y: number, green: boolean) {
  f.box(s,u-.94,u+.94,y+.73,y+.782,d-.524,d+.524,green ? OLIVE : PEARL,31);
  f.box(s,u-.259,u+.259,y+.782,y+.791,d-.213,d+.213,STEEL,16);
  f.box(s,u-.228,u+.228,y+.791,y+.803,d-.171,d+.171,green ? OLIVE : BLACK,16);
  for (const end of [-1,1]) {
    const x = u+.784*end, w = d+.862*end;
    for(const delta of [-.414,.414]) {
      const a = f.p(x-.027,y,d+delta-.021), b = f.p(x+.027,y,d+delta+.021);
      const c = f.p(x+.027,y+.749,d+delta+.021), e = f.p(x-.027,y+.749,d+delta-.021);
      s.quad(a,b,c,e,ALU);
      s.quad(a,e,c,b,ALU);
    }
    for(const a of [u-.774,u+.196]) {
      f.box(s,a,a+.578,y+.421,y+.451,w-.202,w+.202,TEAK,16);
      const lo = f.p(a,y+.617,w+.256*end), hi = f.p(a,y+.875,w+.311*end);
      const right = f.p(a+.578,y+.875,w+.311*end), foot = f.p(a+.578,y+.617,w+.256*end);
      s.quad(lo,foot,right,hi,DECK);
      s.quad(foot,lo,hi,right,TEAK);
      // The rear tube continues to the back rest. The other ends
      // below the seat, and its outside faces the opposite way.
      for(const side of [-1,1]) {
        const x = a+.289+.241*side, strip = .032*side;
        const p = (h: number,t: number) => f.p(x,y+h,w+t*end);
        s.quad(p(0,-.18),p(0,-.18+strip),p(.872,.306+strip),p(.872,.306),BLACK);
        s.quad(p(0,.18),p(0,.18+strip),p(.438,-.183+strip),p(.438,-.183),BLACK);
      }
    }
  }
}

// A shallow catenary along the perimeter. Each festoon is a chain
// of glowing opal bulbs, not an additional source of incident light.
function festoon(s: Solids, lit: Solids, f: Plane, a: number, d: number, span: number) {
  const p = (k: number) => f.p(a+span*k/6,36.416-.432*k*(6-k)/9,d);
  for(let k=0;k<6;k++) {
    const lamp = p(k);
    bar(s,lamp,p(k+1),.018,.018,3,BLACK);
    const [x,y,z] = lamp;
    // Two crossed diamonds leave enough of the glass visible from
    // the street, from the tables and from above the station.
    const r = .087, h = y-.11;
    lit.quad([x-r,h,z],[x,h-r,z],[x+r,h,z],[x,h+r,z],BULB);
    lit.quad([x+r,h,z],[x,h-r,z],[x-r,h,z],[x,h+r,z],BULB);
    lit.quad([x,h,z-r],[x,h-r,z],[x,h,z+r],[x,h+r,z],BULB);
    lit.quad([x,h,z+r],[x,h-r,z],[x,h,z-r],[x,h+r,z],BULB);
  }
}

// The beer garden has hanging rows of short LED strings under
// its vines. Put the longer strands where the garden is seen end on.
function curtain(s: Solids, lit: Solids, f: Plane, u: number, d: number, width: number, across: boolean) {
  const n = Math.round(width/.532);
  for(let i=0;i<n;i++) {
    const at = (w: number,h: number) => {
      const t = width*(i+.5)/n+w;
      return f.p(u+(across ? 0 : t),h,d+(across ? t : 0));
    };
    const top = across ? 36.465 : 36.422-.43*Math.sin(Math.PI*(i+.5)/n);
    const m = 2+Math.floor(3.98*hash(i,u,d));
    const foot = top-.137*m;
    bar(s,at(0,foot),at(0,top+.121),.008,.008,3,STEEL);
    for(let j=0;j<m;j++) {
      const h = foot+.137*j, r = .046;
      const a=at(-r,h), b=at(0,h-r), c=at(r,h), e=at(0,h+r);
      lit.quad(a,b,c,e,BULB);
      lit.quad(a,e,c,b,BULB);
    }
  }
}

// July: the tables below the planted trellis stand on turf at the
// beer garden and on square paving by the barbecue counters. The
// arrangement is inferred from the two Keio summer photographs.
function trellis(out: HouseOut, f: Plane, a: number, cells: number, bbq: boolean, near: boolean) {
  const s = out.solids, span = 5.655, end = a+span*cells;
  const back = -21.439, front = -9.122;
  const floor = 33.094;
  f.box(s,a-.523,end+.523,32.995,floor,back-.474,front+.711,bbq ? PAVING : TURF,31);
  for (let i=0;i<=cells;i++) {
    const x = a+i*span;
    for(const d of [back,front]) {
      f.box(s,x-.036,x+.036,floor,36.72,d-.036,d+.036,BLACK,15);
      if(!near) continue;
      if(bbq) {
        const [px,py,pz] = f.p(x,floor,d);
        s.tube(px,pz,py,py+.774,.316,.346,8,PEARL);
      } else {
        f.box(s,x-.54,x+.54,floor,33.773,d-.52,d+.52,TEAK,31);
      }
      crown(s,f,x,d,1.322+hash(i,x)*.276,.528,5,false);
      for (const side of [-1,1]) {
        const l = x+.437*side, r = x-.437*side, z = d-.178*side;
        out.low.quad(f.p(l,33.816,z),f.p(r,33.816,z),f.p(r,34.657,z),f.p(l,34.657,z),outer(LEAVES[i%3]));
      }
    }
    bar(s,f.p(x,36.47,back),f.p(x,36.47,front),.034,.034,4,BLACK);
    const lit = out.street?.tall ?? s;
    if(near && !bbq && (i===0 || i===cells)) curtain(s,lit,f,x,back,front-back,true);
    if (i===cells) continue;
    const m = x+span/2;
    // Low points alternate slightly with the weight of the vines.
    // Cut-out leaves and ragged edges lie over a darker central bed.
    const mid = 36.17-.164*hash(173,i,a);
    for(const [a0,a1,y0,y1] of [[x,m,36.52,mid],[m,x+span,mid,36.52]]) {
      const A = f.p(a0,y0,front), B = f.p(a1,y1,front);
      const C = f.p(a1,y1,back), D = f.p(a0,y0,back);
      s.quad(A,B,C,D,LEAVES[(i+1)%4]);
      s.quad(A,D,C,B,LEAVES[0]);
      if(!near) continue;
      const cover = outer(TURF);
      out.low.quad(f.p(a0,y0+.052,front+.187),f.p(a1,y1+.052,front+.187),
        f.p(a1,y1+.052,back-.191),f.p(a0,y0+.052,back-.191),cover);
      out.low.quad(f.p(a0,y0-.321,front+.077),f.p(a1,y1-.412,front+.077),
        f.p(a1,y1+.059,front+.11),f.p(a0,y0+.059,front+.11),cover);
    }
    if(!near) continue;
    festoon(s,lit,f,x,front+.174,span);
    if(!bbq) {
      curtain(s,lit,f,x,front+.149,span,false);
      curtain(s,lit,f,x,back+.131,span,false);
    }
    for(let j=0;j<3;j++) {
      const d = front-2.167-3.932*j;
      setting(s,f,m-1.223,d,floor,bbq);
      setting(s,f,m+1.223,d,floor,bbq);
    }
  }
}

// Access to the service spine at the three stair positions shown
// on the roof directory, and the low garden shop at the south end.
const LANDING = paint('#ffeaca',STUFF.board,.096);
function rear(s: Solids, lit: Solids, f: Plane) {
  for(const [a,b] of [[3.2,11.13],[35.43,47.33],[126.74,139.11]]) {
    f.box(s,a,b,33.012,36.064,-28.39,-27.573,STEEL,27);
    f.box(s,a-.337,b+.337,35.967,36.271,-28.331,-25.72,ALU,63);
    const n = Math.ceil((b-a)/2.153);
    for(let i=0;i<n;i++) {
      const x = a+i*(b-a)/n;
      panel(s,f,x+.078,x+(b-a)/n-.069,33.133,35.847,-27.512,GLASS);
      panel(lit,f,x+.087,x+(b-a)/n-.078,34.208,35.753,-27.481,LANDING);
      f.box(s,x+.094,x+(b-a)/n-.07,34.124,34.189,-27.582,-27.417,STEEL,8);
    }
  }
  s.quad(f.p(135.117,33.038,-5.64),f.p(145.41,33.038,-5.64),
    f.p(145.39,33.038,-24.09),f.p(135.14,33.038,-24.09),PAVING);
  for(let j=0;j<4;j++) {
    const x = 136.267+j*2.294;
    f.box(s,x-.521,x+.521,33.034,33.886,-23.26,-6.13,DECK,31);
    for(let k=0;k<8;k++) {
      const d = -7.26-k*2.073;
      f.box(s,x-.521,x+.521,33.881,34.243+hash(163,k,j)*.43,d-.94,d+.94,LEAVES[(j+k)%5],31);
    }
  }
}

export const FLAGPOLES = [-.32,2.69,5.73] as const;
export function storeGarden(out: HouseOut, north: Plane, corner: Plane, f: Plane, near: boolean) {
  const s = out.solids;
  for (const q of [north,corner,f]) parapet(s,q,q===f ? END : q.L,near);
  for (const x of FLAGPOLES) {
    const foot = corner.p(x,33,-2.58), top = corner.p(x,40.52,-2.58);
    bar(s,foot,top,.101,.065,6,WHITE);
    corner.box(s,x-.143,x+.143,33,33.597,-2.73,-2.43,ALU,31);
    s.tube(top[0],top[2],top[1]-.06,top[1]+.13,.143,.089,6,WHITE);
  }
  for(const [a,b] of [[1.02,22.85],[27.1,63.4],[67.33,89.72],[104.84,143.93]]) {
    f.box(s,a,b,33,33.71,-4.04,-1.24,PEARL,63);
    f.box(s,a+.14,b-.14,33.59,34.865,-3.904,-1.42,LEAVES[0],31);
    const n = Math.round((b-a)/2.073);
    for (let i=0;i<n;i++) {
      const x = a+(b-a)*(i+.5)/n;
      crown(s,f,x,-2.56,2.16+hash(97,i,x)*.98,1.317,near ? 7 : 4,false);
    }
  }
  for(const x of [19,21,23,25,27,29,31,33,35]) {
    crown(s,north,x,-3.71,x===25 ? 4.45 : 3.057+hash(682,x)*.473,1.383,near ? 8 : 5);
  }
  for(const x of [6,21,49,57,76,89,93,102,111,132]) {
    crown(s,f,x,-6.44,3.887+hash(53,x)*.883,1.739,near ? 9 : 5);
    if(near) crown(s,f,x-.794,-6.003,3.31,1.062,6,false);
  }
  trellis(out,f,6.16,3,false,near);
  trellis(out,f,36.39,5,false,near);
  trellis(out,f,86.182,6,true,near);
  if (near) rear(s,out.street?.tall ?? s,f);
}
