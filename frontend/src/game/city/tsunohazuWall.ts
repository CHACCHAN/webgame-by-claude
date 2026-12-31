// Electrical service along 柳通り, and the metal screens on the last
// length of exposed railway before the western end of 角筈ガード.
import type { HouseOut } from './houses';
import { hash, paint, STUFF, type Paint, type Solids } from './mesh';
import { bar, pipe } from './shapes';
import type { Plane } from './shops';
import { streetFace } from './yanagiSigns';
import { feet } from './tsunohazuPlan';
import { descent } from './tsunohazuPassage';

const STEEL=paint('#8b9698',STUFF.galv), DARK=paint('#3a3d3b',STUFF.metal);
const HINGE=paint('#887969',STUFF.rust), HANDLE=paint('#b3b5aa',STUFF.metal);
const LID=paint('#7d807d',STUFF.worn), DRUM=paint('#a6a497',STUFF.worn);
const WARNING=paint('#eebd41',STUFF.paint), SHADOW=paint('#363633',STUFF.worn);
const CEMENT=paint('#c4b9ae',STUFF.concrete), DAMP=paint('#6d6254',STUFF.concrete);
const RETAIN=paint('#776f65',STUFF.concrete), SOOT=paint('#393a36',STUFF.concrete);
const ENAMEL=paint('#d8dce0',STUFF.metal);
const SEA=paint('#266259',STUFF.worn), LACE=paint('#a7a9a4',STUFF.net);

// Rain from the seams in the sheet metal. Vary both faces of the
// stain, fading to the original concrete before reaching the ground.
function stain(s: Solids,f: Plane,u: number,h: number,w: number,length: number,
    face: Paint, dark: Paint, d: number) {
  const k=s.count;
  for (const [x,y,t] of [[-w,h,0],[0,h,1],[w,h,0],
    [-w*0.48,h-0.45*length,0],[w*0.07,h-0.51*length,0.64],[w*0.79,h-0.39*length,0],
    [-w*0.2,h-0.82*length,0],[w*0.14,h-length,0],[w*0.38,h-0.91*length,0]]) {
    const c=(i: number)=>face[i]*(1-t)+dark[i]*t;
    s.vertex(...f.p(u+x,y,d),f.nx,0,f.nz,[c(0),c(1),c(2),STUFF.concrete]);
  }
  for (const i of [k,k+1,k+3,k+4]) {
    s.index.push3(i,i+3,i+4);
    s.index.push3(i,i+4,i+1);
  }
}

// An inset double door with a projecting rain cap. As on the poles,
// the ironwork fits inside the 90 mm of the existing fence collider.
function cubicle(s: Solids,f: Plane,a: number,b: number,y: number,h: number) {
  const mid=(a+b)/2, hi=y+h;
  f.box(s,a,b,y-0.17,hi,-0.013,0.045,DARK);
  f.box(s,a-0.028,b+0.028,hi,hi+0.069,-0.011,0.087,DRUM);
  f.box(s,a+0.034,b-0.034,y-0.12,y+0.146,0.045,0.054,LID,11);
  for (const sign of [-1,1]) {
    const l=sign<0 ? a+0.018 : mid+0.009, r=sign<0 ? mid-0.009 : b-0.018;
    f.box(s,l,r,y+0.161,hi-0.021,0.045,0.065,sign<0?DRUM:LID);
    const x=sign<0 ? l:r, latch=mid+0.065*sign;
    for (const v of [0.18,0.53,0.88]) {
      f.box(s,x-0.017,x+0.017,y+h*v-0.043,y+h*v+0.043,0.061,0.081,HINGE);
    }
    f.box(s,latch-0.023,latch+0.023,y+h*0.43,y+h*0.54,0.065,0.072,DARK,8);
    f.box(s,latch-0.009,latch+0.009,y+h*0.45,y+h*0.53,0.072,0.087,HANDLE);
    for (let j=0;j<5;j++) {
      const v=y+0.211+0.031*j;
      f.box(s,l+0.041,r-0.041,v,v+0.014,0.065,0.074,DARK,40);
    }
  }
  // Small high-voltage pictogram on the right leaf.
  const q=(u:number,v:number,d=0.077)=>f.p(mid+(b-a)*0.263+u,hi-0.33+v,d);
  s.tri(q(-0.097,0),q(0.097,0),q(0,0.166),WARNING);
  s.tri(q(-0.029,0.056,0.083),q(0.019,0.056,0.083),q(0.008,0.123,0.083),DARK);
  s.tri(q(-0.011,0.071,0.083),q(-0.007,0.014,0.083),q(0.029,0.071,0.083),DARK);
}

// A galvanised ladder folded against the wall between the service doors.
// Folded stiles and the brackets use the same span as the rungs.
function ladder(s: Solids,f: Plane,a: number,y: number,n: number) {
  const b=a+0.466, h=y+0.286*n;
  for (const u of [a,b]) {
    f.box(s,u-0.023,u+0.023,y-0.036,h+0.091,0.033,0.081,STEEL,63);
    for (const v of [y+0.051,y+0.52*(h-y),h]) {
      f.box(s,u-0.04,u+0.04,v-0.059,v+0.059,-0.014,0.034,DARK);
      f.box(s,u-0.033,u+0.033,v-0.033,v+0.033,0.032,0.087,HINGE);
    }
  }
  for (let i=0;i<n;i++) {
    const v=y+0.166+0.286*i;
    f.box(s,a+0.021,b-0.021,v-0.014,v+0.014,0.049,0.078,STEEL,60);
  }
}

type Height=(x: number,z: number)=>number;
export function bankFittings(s: Solids,f: Plane,ground: Height,j: number,north: boolean) {
  const y=(u: number)=>ground(f.x(u,0.251),f.z(u,0.251));
  const n=Math.round(f.L/2.6);
  for (let i=0;i<n;i++) {
    const u=(i+0.14)*f.L/n, seed=Math.round(f.az*10);
    const w=0.072+hash(i,seed,4)*0.26, streak=0.43+hash(i,seed,5)*1.22;
    stain(s,f,u,37.585,w,streak,CEMENT,DAMP,0.021);
    stain(s,f,u+0.24,37.585,0.073,streak*0.72,CEMENT,DAMP,0.028);
    const a=(i+0.45)*f.L/n;
    for (let h=37.181; h>y(a)+0.42; h-=0.98) {
      f.box(s,a-0.02,a+0.02,h-0.019,h+0.019,0.002,0.008,SHADOW,8);
    }
  }
  if (north && j===2) {
    ladder(s,f,1.72,y(1.95)+0.067,6);
    cubicle(s,f,2.36,3.747,y(3),1.728);
    cubicle(s,f,8.516,9.412,y(8.92),1.653);
    // Down pipes, then the conduits that turn into the larger cabinet.
    for (const u of [1.09,4.333,12.515]) {
      const foot=y(u);
      s.tube(f.x(u,0.046),f.z(u,0.046),foot-0.15,37.615,0.036,0.036,7,STEEL);
      for (let h=foot+0.246; h<37.52; h+=1.152) {
        f.box(s,u-0.045,u+0.045,h-0.017,h+0.017,-0.008,0.087,DARK);
      }
    }
    for (let i=0;i<2;i++) {
      const v=3.244+0.172*i;
      pipe(s,[f.p(v,y(3)+1.707,0.036),f.p(v,35.612-0.154*i,0.036),
        f.p(v+0.1,35.712-0.154*i,0.036),f.p(4.071+0.075*i,35.712-0.154*i,0.036),
        f.p(4.151+0.075*i,35.812-0.154*i,0.036),f.p(4.151+0.075*i,37.581,0.036)],0.017,5,DARK);
    }
  } else if (north && j===3) {
    cubicle(s,f,2.36,3.525,y(2.99),1.746);
  } else if (!north && j===1) {
    ladder(s,f,1.426,y(1.662)+0.13,6);
  }
}

// The road leaves the tracks at the south end. Do not bridge its bend
// with a chord: follow the five measured runs up to, but not across,
// the approach to the underpass. The upper mesh is already there in
// railway.ts. Its foot gets an angle and the base of the wall gains
// the separate wire panels seen from the alley.
const lip = [
  [105.03,46.72,36.5],[105.96,51.79,36.36],[106.99,65.26,36.19],
  [107.29,70.37,36.2],[106.73,71.80,36.19],[107.21,72.11,36.17],
] as const;

// Galvanised wire on the lower, pedestrian side. The last four
// panels step down to the bare return in front of the white spandrel.
function wire(s: Solids, f: Plane, j: number, n: number, b: (u:number)=>number, lip: (u:number)=>number) {
  if (j>3) return;
  const bend=j===3;
  const u=(i:number)=>bend ? 0.292+0.921*i : 0.022+(f.L-0.045)*i/n;
  const h=(i:number)=>bend ? 1.727-0.075*i : 1.594;
  const count=bend?4:n;
  for (let i=0;i<=count;i++) {
    const r=u(i), base=b(r), top=lip(r)+h(i);
    f.box(s,r-0.017,r+0.017,base-0.177,top,0.045,0.085,STEEL,31);
    f.box(s,r-0.018,r+0.018,top-0.058,top-0.03,0.048,0.087,HANDLE,59);
    if (i===0) continue;
    const a=u(i-1);
    // Extend the bottom down the ramp. Leave the heads of the posts
    // and the stepped profile at the heights fitted to the photograph.
    const p=(k:number,t:number)=>f.p(k,b(k)+.06+t*(lip(k)+h(i)-.117-b(k)),.066);
    s.quad(p(a,0),p(r,0),p(r,1),p(a,1),LACE);
    for (const k of [.02,.5,.98]) bar(s,p(a,k),p(r,k),0.014,0.014,4,STEEL);
    if (bend) bar(s,p(a,1),p(r,1),0.009,0.009,4,HANDLE);
  }
}

// In the 2025 picture the last upright belongs to the return. The
// retaining wall ends where that return meets the brow, and the wire
// steps down once per bay. Follow the turn between the last two posts.
function rampWire(s: Solids,f: Plane,turn: boolean) {
  const base = (a:number)=>descent(f.z(a)*100)/100;
  const edge = (a:number,b:number,i:number,post:boolean)=>{
    const top = (v:number)=>base(v)+2.16-.03*i;
    if (post) {
      f.box(s,b-.017,b+.017,base(b)-.062,top(b),.045,.085,STEEL,31);
      f.box(s,b-.019,b+.019,top(b)-.058,top(b)-.03,.046,.088,HANDLE,59);
    }
    if (a===b) return;
    const p=(v:number,t:number)=>f.p(v,base(v)+.06+t*(top(v)-base(v)-.117),.066);
    s.quad(p(a,0),p(b,0),p(b,1),p(a,1),LACE);
    for (const k of [.02,.5,.98]) bar(s,p(a,k),p(b,k),.014,.014,4,STEEL);
    bar(s,p(a,1),p(b,1),.009,.009,4,HANDLE);
  };
  if (turn) return edge(-.018,.58,4,true);
  const u=(i:number)=>.03+1.54*i;
  for (let i=0;i<4;i++) edge(u(Math.max(0,i-1)),u(i),i,true);
  edge(u(3),f.L+.015,4,false);
}

export function platformEdge(out: HouseOut, ramp = false) {
  const s=out.low;
  for (const {x,z,y} of feet) {
    const base = ramp && z > 7000 ? descent(z)/100 - .04 : 36.056;
    s.tube(x/100,z/100,base,y/100-0.274,0.339,0.329,10,RETAIN);
    s.tube(x/100,z/100,y/100-0.417,y/100-0.35,0.351,0.351,10,SOOT);
  }
  // Shallow foundation skirt. Lowering the bank exposed the service
  // building's foot above the newly paved return.
  const base=[[96.97,20.39],[99.55,19.82],[100.86,25.80],[98.28,26.36]];
  for (let i=0;i<base.length;i++) {
    const [x,z]=base[i], [u,v]=base[(i+1)%base.length], f=streetFace(u,v,x,z);
    f.box(s,-0.004,f.L+0.004,35.773,36.337,-0.03,0.032,RETAIN,27);
    f.box(s,0.012,f.L-0.012,36.337,36.381,-0.022,0.046,STEEL,27);
  }
  for (let j=1; j<lip.length; j++) {
    const [x,z,y]=lip[j-1], [u,v,h]=lip[j], f=streetFace(x,z,u,v);
    const n=Math.max(1,Math.round(f.L/2.158)), top=j===1 ? 37.924 : j===2 ? 38.128 : 38.394;
    const line=(a: number)=>y+(h-y)*a/f.L;
    const b=(a: number)=>Math.min(line(a),ramp?descent(f.z(a)*100)/100:Infinity);
    const base=Math.min(36.094,b(0)-.037,b(f.L)-.037);
    const cap = ramp && j>=3 ? 39.35 : 39.015;
    // The cast sections change direction at the covered movement joints.
    if (j>1) s.tube(x,z,base+.007,top-0.047,0.052,0.052,6,SOOT);
    f.box(s,0.01,f.L-0.01,base,top-0.136,-0.079,0.019,RETAIN,31);
    f.box(s,0.018,f.L-0.018,top-0.136,top-0.044,-0.102,0.042,SOOT,59);
    f.box(s,0.015,f.L-0.015,top-0.044,top,-0.028,0.025,SEA,59);
    for (let i=0; i<n; i++) {
      const a=f.L*i/n, d=f.L*(i+1)/n;
      const centre=(a+d)*0.5;
      const ageing=hash(i,j,95);
      if (j<=3) stain(s,f,centre-0.162,top-0.158,0.178+ageing*0.24,0.56+ageing*0.57,RETAIN,SOOT,0.026);
      if (j<=3) stain(s,f,centre+0.202,top-0.158,0.114,0.376+ageing*0.58,RETAIN,SOOT,0.034);
      f.box(s,a+0.012,a+0.031,b(a)-0.241,top-0.159,0.019,0.034,SOOT,8);
      f.box(s,a+0.034,a+0.079,top-0.167,cap,-0.114,0.025,SEA,63);
      f.box(s,a+0.017,d+0.005,cap-.051,cap-.003,-0.116,-0.052,SEA,63);
      if (cap>39.015) f.box(s,a+.019,d,38.975,cap-.03,-.088,-.07,LACE,12);
      for (const r of [0.22,0.72]) {
        const w=a+r*(d-a);
        f.box(s,w-0.021,w+0.021,top-0.378,top-0.334,0.019,0.037,DARK,59);
      }
    }
    if (ramp && (j===3 || j===4)) rampWire(s,f,j===4);
    else wire(s,f,j,n,b,line);
    if (j>=4 && !ramp) {
      // Light cladding above a dark foot on the last two returns.
      f.box(s,0.004,f.L-0.004,37.455,top-0.151,0.018,0.052,ENAMEL);
      f.box(s,0.013,f.L-0.013,37.417,37.455,0.015,0.064,STEEL,59);
    }
  }
}
