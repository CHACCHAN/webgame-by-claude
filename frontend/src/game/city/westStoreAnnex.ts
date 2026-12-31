// The low wings at the Koshu-kaido end of the same survey ring. The
// 2022 refurbishment replaced the round dial with flat stonework and
// introduced a run of arched windows on both sides of the entrance.
import { letters } from './guardWestType';
import type { HouseOut } from './houses';
import { hash, outer, paint, STUFF, type Paint, type Solids } from './mesh';
import { SIGNS } from './omoideSigns';
import { Plane } from './shops';
import { SHOP } from './signs';
import { hall } from './westStoreFront';
import { ALU, BLACK, BRONZE, END, LIGHT, PEARL, STEEL, WHITE, panel } from './westStorePlan';

const LIMESTONE = paint('#ece8e2',STUFF.stone), SEAM = paint('#b4b0ad',STUFF.stone);
const THROAT = paint('#31313a',STUFF.paint), SLATE = paint('#606265',STUFF.metal);
const GLASS = paint('#43414a',STUFF.glass), SHADOW = paint('#29272a',STUFF.glass);
const OPAL = paint('#dcd7c6',STUFF.board,.134), CLEAR = paint('#d7fbf8',STUFF.board,.78);
const EAU = paint('#497678',STUFF.paint);
const NAME = 'HIYOME';
const VINES = paint('#64713c',STUFF.leaf);
const LIGHTS = ['#cd5e42','#ffb567','#fad39b','#8bbaaf','#c07685','#aa8cc2'].map(c=>paint(c,STUFF.board,.355));

// Original glass ornaments under the large display arch. The facets
// form eight-point stars in warm and cool strips against opal glass.
function ornament(s: Solids, f: Plane, u: number, y: number, r: number, n: number) {
  const q = (k: number) => {
    const w = r*(k%2 ? .56 : 1);
    return f.p(u+w*Math.cos(k*Math.PI/8),y+w*Math.sin(k*Math.PI/8),.173);
  };
  const p=f.p(u,y,.173);
  for(let j=0;j<16;j++) s.tri(p,q(j),q(j+1),LIGHTS[(n+j%3*2)%LIGHTS.length]);
}

function arch(out: HouseOut, f: Plane, a: number, b: number, door: boolean, near: boolean) {
  const s = out.solids, lit = near ? out.street?.tall ?? s : s;
  const w = b-a, low = door ? 6.113 : 5.418;
  const top = (k: number) => 10.916-Math.pow(2*k-1,2)*(door ? .961 : 1.103);
  const n = near ? 12 : 6;
  const glass = near ? OPAL : GLASS;
  for(let i=0;i<n;i++) {
    const x0 = a+w*i/n, x1 = a+w*(i+1)/n;
    const h0 = top(i/n), h1 = top((i+1)/n);
    const arc = (o: Solids, y: number, h: number, d: number, c: Paint) =>
      o.quad(f.p(x0,h0+y,d),f.p(x1,h1+y,d),f.p(x1,h1+h,d),f.p(x0,h0+h,d),c);
    lit.quad(f.p(x0,low,.136),f.p(x1,low,.136),f.p(x1,h1-.3,.136),f.p(x0,h0-.3,.136),glass);
    arc(s,-.302,.034,.17,BLACK);
    if (!near) continue;
    // Follow the arch in section too. The frosted lamp is set into
    // the horizontal reveal, behind a thin, dark metal drip edge.
    arc(lit,-.244,-.131,.189,LIGHT);
    arc(s,-.116,.073,.358,BLACK);
    s.quad(f.p(x0,h0-.117,.163),f.p(x1,h1-.117,.163),f.p(x1,h1-.117,.359),f.p(x0,h0-.117,.359),SLATE);
  }
  for(let k=0;k<=4;k++) {
    const x = a+w*k/4, delta = k===0 || k===4 ? .093 : .039;
    f.box(s,x-delta,x+delta,low-.16,top(k/4)-.088,.128,.294,BLACK,11);
  }
  f.box(s,a,b,low-.207,low,.074,.298,BLACK);
  if(!near) return;
  if (door) {
    // The paving rises across the bevel. Split the lower glazing
    // at the two changes of level. The last leaf reaches the trips'
    // door at 10.54-10.66 m on the high side.
    if (w>9) {
      hall(out,f,a,4.06,.896,5.364,2,true,true,SHOP.clothes);
      hall(out,f,4.06,8.12,1.241,5.364,2,true,true,SHOP.clothes);
      hall(out,f,8.12,f.L-.226,2.153,5.364,2,true,true,SHOP.clothes);
    } else hall(out,f,a,b,1.594,5.364,4,true,true,SHOP.clothes);
    if (w>9) for(let i=0;i<8;i++) {
      const x = a+w*(i+.5)/8;
      for(let j=0;j<4;j++) {
        const y = 6.639+j*.927;
        if (y+.48<top((i+.5)/8)-.325) ornament(lit,f,x,y,.45,i+j);
      }
    }
    f.box(s,a,b,5.36,5.923,.065,.372,THROAT);
    panel(lit,f,a+.094,b-.094,5.42,5.836,.39,LIGHT);
    letters(s,f,NAME,(a+b)/2-1.303,(a+b)/2+1.303,5.465,5.811,.416,EAU,SIGNS,.689);
  } else {
    // A continuous trough and the cut-out edge of each stem.
    panel(lit,f,a,b,4.339,4.897,.118,LIGHT);
    f.box(s,a,b,4.317,4.398,.056,.174,PEARL,27);
    for(let i=0;i<n;i++) {
      const x0 = a+w*i/n, x1 = a+w*(i+1)/n;
      const y = 4.576+.219*hash(i,n,a);
      panel(s,f,x0,x1,4.364,y-.126,.136,VINES);
      out.low.quad(f.p(x0,4.384,.16),f.p(x1,4.384,.16),f.p(x1,y,.16),f.p(x0,y+.076,.16),outer(VINES));
    }
  }
  for(const x of [a-.421,b+.421]) {
    f.box(s,x-.141,x+.141,6.086,7.861,.066,.312,BRONZE);
    f.box(lit,x-.111,x+.111,6.162,7.769,.279,.36,LIGHT);
  }
}

// Behind the smooth piers there are two storeys of black ribbon
// windows. Counted from the 2022 night view towards the junction.
function flank(out: HouseOut, f: Plane, a: number, b: number, west: boolean, near: boolean) {
  const s = out.solids;
  panel(s,f,a,b,-1.2,11.803,.049,PEARL);
  panel(s,f,a,b,11.8,36,.101,LIMESTONE);
  f.box(s,a,b,11.73,11.899,.045,.214,SEAM);
  const n = west ? 3 : 2;
  const from = west ? a+2.321 : a+9.24, to = west ? b-2.251 : b-8.066;
  const width = (to-from)/n;
  for(let i=0;i<n;i++) {
    const x = from+width*i, end = x+width;
    f.box(s,x-.125,x+.161,11.834,34.704,.098,.442,LIMESTONE);
    for(const y of [24.066,28.679]) {
      panel(s,f,x+.653,end-.627,y,y+2.338,.127,GLASS);
      f.box(s,x+.567,end-.577,y-.173,y+.037,.117,.373,SEAM,59);
      if(!near) continue;
      for(let k=1;k<5;k++) {
        const u = x+.653+k*(width-1.28)/5;
        f.box(s,u-.047,u+.047,y,y+2.346,.117,.179,BLACK,11);
        if (hash(i,k,y)>.733) panel(out.street?.tall ?? s,f,u+.048,u-.069+(width-1.28)/5,y+.091,y+1.961,.141,OPAL);
      }
    }
    if (near) for(let j=1;j<=3;j++) {
      const u = x+j*width/4;
      panel(s,f,u-.157,u+.157,32.281,34.27,.154,SEAM);
    }
  }
  f.box(s,to-.154,to+.158,11.837,34.71,.123,.44,LIMESTONE);
  if (!west) {
    f.box(s,a+3.437,a+7.613,4.244,33.677,.044,.247,THROAT);
    for(let j=0;j<6;j++) panel(s,f,a+3.67+j*.656,a+3.79+j*.656,4.403,33.595,.271,BLACK);
  }
  const openings = west ? 4 : 5;
  const w = (b-a)/openings;
  for(let i=0;i<openings;i++) {
    const x = a+w*i;
    if(!west && i===0) {
      arch(out,f,x+.896,x+2.841,false,near);
      if(near) hall(out,f,x+3.507,x+7.531,1.93,4.08,2,true,false,SHOP.clothes);
    } else arch(out,f,x+.843,x+w-.841,west && i===0,near);
  }
}

function bevel(out: HouseOut, f: Plane, near: boolean) {
  const s = out.solids, w = f.L, x = w/2;
  panel(s,f,0,w,-1.2,11.834,.046,PEARL);
  panel(s,f,0,w,11.83,36,.085,SEAM);
  for(let i=0;i<24;i++) {
    const a = 11.83+i*1.007;
    panel(s,f,0,w,a+.011,a+1,.103,LIMESTONE);
  }
  for (const u of [1.122,w-1.122]) {
    f.box(s,u-.51,u+.51,11.854,36,.089,.155,SHADOW);
    for(let k=0;k<7;k++) {
      const y = 12.372+3.386*k;
      panel(s,f,u-.482,u+.482,y,y+1.471,.176,STEEL);
      if (near && k===4) panel(out.street?.tall ?? s,f,u-.427,u+.427,y+1.471,y+3.322,.177,LIGHT);
    }
  }
  const lit = near ? out.street?.tall ?? s : s;
  letters(s,f,NAME,x-3.805,x+3.805,14.914,17.31,.207,EAU,SIGNS,.744);
  if (near) letters(lit,f,NAME,x-3.76,x+3.76,14.981,17.27,.23,CLEAR,SIGNS,.465);
  arch(out,f,.98,w-.98,true,near);
}

// Corrugated housings sit over the deep stair beside the department
// store (roof 9) and the smaller southern lift tower (roofs 12/33).
function housing(s: Solids, f: Plane, a: number, b: number, y: number, h: number, d: number, near: boolean) {
  f.box(s,a,b,y,h,d-.157,d,SLATE);
  const count = near ? 37 : 13;
  for(let i=0;i<count;i++) {
    const low = y+(h-y)*i/count;
    panel(s,f,a,b,low,low+(h-y)*.493/count,d+.034,ALU);
  }
}

export function southStore(out: HouseOut, south: Plane, corner: Plane, west: Plane, near: boolean) {
  const s = out.solids, tall = out.street?.tall ?? s;
  const a = 148.42, b = 160.04;
  // (round the display window by the stair, which is set back: over it the stone would hide it)
  const [l,r,y,h] = [153.27,b-1.04,.192,5.249];
  panel(s,west,END,l,-1.2,5.36,.008,LIMESTONE);
  panel(s,west,r,b,-1.2,5.36,.008,LIMESTONE);
  panel(s,west,l,r,-1.2,y,.008,LIMESTONE);
  panel(s,west,l,r,h,5.36,.008,LIMESTONE);
  panel(s,west,END,b,5.36,35.1,.086,LIMESTONE);
  panel(s,west,a,b,35.1,36,.118,LIMESTONE);
  housing(s,west,a,b,36,46.3,.181,near);
  for (const u of [a+.9,b-1.41]) {
    panel(s,west,u,u+.683,4.143,34.776,.143,SHADOW);
    for (let i=0;i<8;i++) panel(s,west,u,u+.683,5.131+i*3.611,6.894+i*3.611,.161,STEEL);
  }
  hall(out,west,END+.83,152.91,.188,5.249,3,near,true,SHOP.clothes);
  // At the stairs, a walker turning away from the door can come
  // within .35 m of the wall. Recess the adjacent display by 7 cm.
  const [x0,,z0] = west.p(0,0,-.07), [x1,,z1] = west.p(west.L,0,-.07);
  const recessed = new Plane(x1,z1,x0,z0,west.zero,west.L);
  hall(out,recessed,l,r,y,h,2,near,false,SHOP.clothes);
  flank(out,west,b,west.L,true,near);
  flank(out,south,0,south.L,false,near);
  bevel(out,corner,near);

  housing(s,west,190.81,201.58,36,46.5,-11.22,near);
  // (the surveyed tower's wall is flush with the front below)
  housing(s,south,3.09,13.31,36,46.5,.181,near);
  letters(near ? tall : s,west,NAME,191.419,200.886,43.386,45.73,-11.092,near ? CLEAR : WHITE,SIGNS,.618);
}
