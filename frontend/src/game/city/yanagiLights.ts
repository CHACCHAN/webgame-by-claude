// The square street lamps on 柳通り are fixed to the retaining wall, not
// planted in the narrow kerb. The festoons follow the grade of the lane.
import type { HouseOut } from './houses';
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { bar } from './shapes';
import { glow, type Plane } from './shops';
import { streetFace } from './yanagiSigns';

const POST = paint('#972739',STUFF.paint), PAINT = paint('#b83d3e',STUFF.worn);
const HONEY = paint('#f69919',STUFF.board), DARK_ARM = paint('#463732',STUFF.metal);
const COLLAR = paint('#443638',STUFF.metal), STRAP = paint('#989085',STUFF.galv);
const WARM = paint('#f0d5a8',STUFF.board), RED = paint('#fe6a34',STUFF.board);
const PAPER = ['#e2d4ba','#d6792c','#63adcf','#e8dec7','#dc4c38'].map(c=>paint(c,STUFF.board));

// A paper ball, narrowing into a short socket at the top.
function paper(s: Solids, [x,y,z]: V3, c: Paint) {
  const n = s.sides(8), start = s.count;
  const rings = [[0.046,0.031,0.9],[0.119,0.103,0.43],[0.161,0.122,0],[0.228,0.104,-0.51],[0.282,0.039,-0.94]];
  for (const [v,r,d] of rings) {
    const b = Math.sqrt(1-d*d);
    for (let i=0; i<n; i++) {
      const angle = 2*i*Math.PI/n, u = Math.cos(angle), w = Math.sin(angle);
      const k = 1-0.81*d*d;
      s.vertex(x+r*u,y-v,z+r*w,u*b,d,w*b,[c[0]*k,c[1]*k,c[2]*k,c[3]]);
    }
  }
  for (let i=0; i<n; i++) {
    for (let j=0; j<rings.length-1; j++) {
      const a = start+j*n+i, b = start+j*n+(i+1)%n;
      s.index.push3(a,b,a+n);
      s.index.push3(b,b+n,a+n);
    }
    const k = start+(rings.length-1)*n;
    if (i && i<n-1) s.index.push3(k,k+i,k+i+1);
  }
  s.tube(x,z,y-0.046,y,0.032,0.024,5,COLLAR);
  s.tube(x,z,y-0.296,y-0.282,0.028,0.039,5,COLLAR,false);
}

// Tie overhead wires and run a lower string of paper lanterns between
// any two sockets. Sample each cable at every point of attachment.
function span(out: HouseOut, a: V3, b: V3, sag: number, thick: number, pitch = 0, red = false) {
  const n = pitch ? Math.round(Math.hypot(a[0]-b[0],a[2]-b[2])/pitch) : 4;
  const pts: V3[] = [];
  for (let i=0; i<=2*n; i++) {
    const t = i/(2*n);
    const p: V3 = [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-sag*4*t*(1-t),a[2]+(b[2]-a[2])*t];
    pts.push(p);
    if (pitch && i%2) paper(out.low,p,red ? (i%6===1?PAPER[0]:RED) : PAPER[((i-1)/2)%5]);
  }
  out.street?.wires.line(pts,thick);
}

function post(out: HouseOut, f: Plane, u: number, y: number) {
  const s = out.street?.tall ?? out.solids, low = out.low;
  const p = (x: number,h: number,d: number) => f.p(u+x,y+h,d);
  // Anchor plates at pavement level. The visible shaft sits within the
  // 90 mm allowance of the collision line along the retaining wall.
  f.box(s,u-0.063,u+0.063,y-0.21,y+2.92,-0.008,0.077,STRAP,27);
  f.box(s,u-0.063,u+0.063,y+2.92,y+4.94,-0.008,0.077,POST,31);
  for (const h of [0.19,1.18,2.91,3.85]) {
    f.box(low,u-0.092,u+0.092,y+h-0.048,y+h+0.048,0,0.086,COLLAR,59);
  }
  f.box(s,u-0.045,u+0.045,y+4.42,y+4.514,0.077,1.02,POST);
  bar(low,p(0,4.03,0.063),p(0,4.43,0.47),0.027,0.027,5,POST);
  bar(low,p(0,2.98,0.077),p(0,3.31,0.42),0.022,0.022,5,POST);
  f.box(low,u-0.022,u+0.022,y+3.29,y+3.333,0.077,0.48,POST);
  // The hip roof and flared light box, with a bar at each corner.
  const d = 0.81;
  f.box(s,u-0.026,u+0.026,y+4.20,y+4.42,d-0.026,d+0.026,COLLAR,15);
  f.box(s,u-0.255,u+0.255,y+4.05,y+4.089,d-0.255,d+0.255,POST,63);
  f.box(s,u-0.14,u+0.14,y+3.685,y+3.74,d-0.14,d+0.14,COLLAR,63);
  const apex = p(0,4.25,d);
  const rim = (i: number,h: number,r: number) => p((i&1?r:-r),h,d+(i&2?r:-r));
  for (const i of [0,1,2,3]) {
    const j = [2,0,3,1][i];
    s.tri(rim(i,4.089,0.255),rim(j,4.089,0.255),apex,PAINT);
    const a = rim(i,3.74,0.12), b = rim(j,3.74,0.12), c = rim(j,4.05,0.183), e = rim(i,4.05,0.183);
    s.quad(a,b,c,e,WARM);
    bar(low,a,e,0.017,0.019,4,POST);
  }
  glow(out.glows,f,u,0.16,y+3.89,d,[1,0.64,0.31],0.49,0.17,2.1);
}

type Height = (x:number,z:number)=>number;

export function lamps(out: HouseOut, f: Plane, ground: Height, prev: V3[]) {
  // A span at a bend ends on the shaft immediately round the corner.
  const runs = Math.round(f.L/5.6);
  const first = f.bz > 94 && f.bz < 96, end = f.az < 9;
  const start = first ? 1.19 : f.bz === 0 ? 0 : 0.19, stop = f.L-(end?0.61:0.19);
  for (let i=0; i<=runs; i++) {
    if (i===0 && prev.length) continue;
    const u = start + i*(stop-start)/runs;
    const seam = f.bz===0 && !i || f.az===128 && i===runs;
    const y = seam ? 35.19 : ground(f.x(u,0.35),f.z(u,0.35));
    const now = [f.p(u,y+3.312,0.423),f.p(u,y+4.62,0.035),f.p(u,y+4.84,0.063)];
    if (f.bz===0 && !i) {
      // The neighbouring tile carries the post just north of the seam.
      const before = streetFace(88.94,-9.9,91,0);
      for (const [j,d] of [0.423,0.035,0.063].entries()) now[j]=before.p(before.L-0.19,now[j][1],d);
    } else {
      post(out,f,u,y);
      if (!first && f.bz>90) {
        const v = f.z(u);
        // Fix the cables inside the opposing shop, clear of the slot
        // between the two rows and the moving traffic at the junction.
        const x = v<113 ? 81.68 : v<119 ? 83.2 : 83.41;
        const z = v<119 ? Math.max(106.99,v-0.75) : 118.68;
        if (v<124) {
          span(out,[x,y+4.67,z],now[2],0.35,0.018);
          span(out,[x,y+5.02,z+0.16],now[1],0.62,0.012);
        }
      }
    }
    if (i) {
      span(out,prev[0],now[0],0.184,0.012,0.49);
      span(out,prev[1],now[1],0.28,0.022);
      span(out,prev[2],now[2],0.36,0.013);
    }
    prev = now;
  }
  return prev;
}

// One cable on the return before the lane bends into the narrower part.
// A second run hangs just below the gallery in the covered section.
export function alleyLights(out: HouseOut) {
  for (const [a,b,n,c,d] of [
    [[76.90,37.38,122.96],[81.17,37.71,122.15],5,[76.91,38.16,122.92],[81.15,37.95,122.14]],
    [[62.04,37.57,125.51],[66.94,37.31,125.08],5,[62.12,37.94,126.41],[66.85,37.59,124.88]],
    [[71.06,37.23,125.06],[74.21,37.52,124.42],3,[70.75,37.47,124.66],[74.18,37.88,123.42]],
  ] as const) {
    const row: V3[] = [];
    for (let j=0; j<=2*n; j++) {
      const t = j/(2*n);
      const p: V3 = [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])-0.37*t*(1-t),a[2]+t*(b[2]-a[2])];
      if (j%2) paper(out.low,p,HONEY);
      row.push(p);
    }
    out.street?.wires.line(row,0.012);
    bar(out.low,row[0],[...c],0.021,0.021,5,DARK_ARM);
    bar(out.low,row[row.length-1],[...d],0.021,0.021,5,DARK_ARM);
  }
}

const TENT = paint('#a41529',STUFF.paint), SHADE = paint('#5d1625',STUFF.worn);
const VALANCE = paint('#c0202c',STUFF.worn), RAIL = paint('#353132',STUFF.metal);

// Red canvas over a folding steel frame. Behind it keep the existing
// shop's name and original doorway. Neither raises a post in the street.
function awning(out: HouseOut, f: Plane, a: number, b: number, lift: number, reach: number) {
  const s = out.street?.tall ?? out.solids, low = out.low;
  const p = (u: number,d: number) => f.p(u,lift-0.38*d/reach,d);
  const h = lift-0.38;
  s.quad(p(a,0),p(a,reach),p(b,reach),p(b,0),TENT);
  const q = (u: number,d: number) => f.p(u,lift-0.38*d/reach-0.033,d);
  s.quad(q(a,0),q(b,0),q(b,reach),q(a,reach),SHADE);
  for (const u of [a+0.05,b-0.05]) {
    bar(low,q(u,0),q(u,reach),0.021,0.021,6,RAIL);
    bar(low,f.p(u,lift-0.91,0.018),q(u,reach-0.11),0.019,0.019,5,RAIL);
    bar(low,f.p(u,lift-0.45,0.018),q(u,reach-0.64),0.019,0.019,5,RAIL);
  }
  f.box(s,a-0.018,b+0.018,h-0.135,h+0.019,reach-0.051,reach+0.014,VALANCE,63);
  f.box(low,a,b,h-0.085,h-0.024,reach-0.105,reach-0.051,RAIL,55);
  for (const u of [a,b]) {
    const c = f.p(u,h-0.035,reach);
    const d = f.p(u,lift-0.035,0);
    if (u===b) s.quad(d,c,p(u,reach),p(u,0),VALANCE);
    else s.quad(c,d,p(u,0),p(u,reach),VALANCE);
  }
  const spanLeft = f.p(a+0.14,h-0.063,reach-0.084), spanRight = f.p(b-0.14,h-0.063,reach-0.084);
  span(out,spanLeft,spanRight,0.076,0.011,0.595,true);
}

export function pubFronts(out: HouseOut) {
  const first = streetFace(81.42,105.54,80.16,99.18,32.6);
  awning(out,first,0.45,3.61,3.05,1.52);
  const second = streetFace(83.87,113.12,82.52,106.55,33.2);
  awning(out,second,0.14,4.14,3.08,1.43);
  const third = streetFace(83.81,119.87,83.87,113.12,33.9);
  awning(out,third,1.61,5.04,2.94,1.22);
}
