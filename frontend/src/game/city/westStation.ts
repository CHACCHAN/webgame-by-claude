// The station front while the department store was being taken down.
// The two elevations share a grid and fold at the corner of roof 38.
// Preserve the 24 m opening, gates and ticket machines of squares.ts.
import type { Building } from './format';
import { PANE } from './glazing';
import { letters } from './guardWestType';
import type { HouseOut } from './houses';
import { hash, paint, STUFF, type Paint, type Solids } from './mesh';
import { SIGNS } from './omoideSigns';
import { bar } from './shapes';
import { SHOP } from './signs';
import { Plane, glow } from './shops';
import { westCranes } from './westStationCranes';
import { isWestStationBlock } from './westStationPlan';

export const WEST_SIDES = [14,15] as const;

export function isWestStation(corner: HouseOut['corner'], b: Building) {
  return corner?.[0] === -1024 && corner[1] === 896 && isWestStationBlock(b);
}

const WHITE = paint('#e6e6e3',STUFF.paint), FRAME = paint('#c3c4c5',STUFF.metal);
const STEEL = paint('#73787e',STUFF.metal), DARK = paint('#323941',STUFF.metal);
const INSET = paint('#292e32',STUFF.paint), LINING = paint('#b9a992',STUFF.wood);
const BLUE = paint('#2c8fac',STUFF.paint), NET = paint('#5691aa',STUFF.net);
const SEAM = paint('#858d94',STUFF.paint);

function panel(s: Solids, f: Plane, a: number, b: number, bottom: number, top: number, d: number, c: Paint) {
  s.quad(f.p(a,bottom,d),f.p(b,bottom,d),f.p(b,top,d),f.p(a,top,d),c);
}

// Zinc-edged panels and two alternating columns of dark inspection hatches.
const SKIN = ['#d4d8d5','#d2d6d4','#cbd2d0','#d7d9d4','#cfd4cf'].map(t => paint(t,STUFF.paint));
const GLASS = ['#29303a','#333949','#324351','#262938','#252a34','#304855'].map(t => paint(t,STUFF.glass));
const SCREEN = paint('#444b59',STUFF.paint), BAY = paint('#dddcd4',STUFF.paint);
const BANDS = ['#b48477','#b68475','#ba8c80','#bf958c','#c6a29e','#c9b2ae','#c6b9b4','#d2c9c2'].map(t => paint(t,STUFF.metal));
const LED = paint('#f9ead7',STUFF.board), SIGN = paint('#20517f',STUFF.paint);

function glazing(s: Solids, f: Plane, a: number, b: number, n: number, near: boolean) {
  const w = (b-a)/n, bottom = 6.7, top = 32.6, h = (top-bottom)/7;
  panel(s,f,a,b,bottom,top,.086,GLASS[1]);
  for (let i=0;i<=n;i++) {
    const x = a+w*i;
    const r = i===0 || i===n ? .129 : .087;
    if (near) f.box(s,x-r,x+r,bottom,top,.089,.538,FRAME,11);
    else panel(s,f,x-r,x+r,bottom,top,.407,FRAME);
    if (!near || i===n) continue;
    for (let j=0;j<7;j++) {
      const y = bottom+h*j, hue = GLASS[Math.floor(hash(i,j,n)*GLASS.length)];
      // The lintel slopes back over a deep reveal. Its underside
      // stays in shade in the morning sun.
      const header = y + h;
      panel(s,f,x+r,x+w-r,y+.172,header-.52,.102,hue);
      s.quad(f.p(x+r,header-.52,.102),f.p(x+w-r,header-.52,.102),
        f.p(x+w-r,header-.105,.465),f.p(x+r,header-.105,.465),INSET);
      panel(s,f,x+r,x+w-r,y+.21,y+.261,.129,STEEL);
    }
  }
  for(let i=0;i<=7;i++) {
    const y = bottom+h*i;
    if (near) f.box(s,a,b,y-.102,y+.155,.082,.508,BAY);
    else panel(s,f,a,b,y-.102,y+.155,.359,BAY);
  }
}

function penthouse(s: Solids, f: Plane, a: number, b: number, near: boolean) {
  const n = Math.round((b-a)/2.39);
  panel(s,f,a,b,32.6,50,.077,DARK);
  const pitch = (50-32.6)/4;
  for (let k=0;k<4;k++) {
    const y = 32.6 + k*pitch;
    panel(s,f,a,b,y+.418,y+pitch-.45,.105,GLASS[(k+2)%GLASS.length]);
    f.box(s,a,b,y+pitch-.45,y+pitch,.065,.288,FRAME,59);
    if (k===0) f.box(s,a,b,32.69,32.96,.065,.45,STEEL);
    if (near) for(let i=0;i<=n;i++) {
      const x = a+i*(b-a)/n;
      f.box(s,x-.034,x+.034,y+.42,y+pitch-.45,.105,.18,STEEL,11);
    }
  }
}

// The curtain wall turns onto the north face of roof 0. Along the
// front, one level of screens and handrails hides the roof plant.
function machineRoom(s: Solids, f: Plane, near: boolean) {
  const [ax,,az] = f.p(42.32,0,.015), [bx,,bz] = f.p(42.39,0,-37.93);
  const flank = new Plane(ax,az,bx,bz,f.zero,Math.hypot(bx-ax,bz-az));
  penthouse(s,flank,0,flank.L,near);

  // Metal enclosure over the stairs, the louvres above the windows
  // and the lower cooling bank on the roof behind them.
  f.box(s,42.94,54.95,47.61,54.03,-5.71,-.94,FRAME,63);
  f.box(s,42.85,55.06,53.74,54.16,-5.79,-.85,STEEL,63);
  panel(s,f,43.21,54.62,50.49,53.56,-.835,SEAM);
  f.box(s,60.13,86.45,47.6,56.82,-7.92,-7.57,DARK);
  for (const [a,b] of [[42.32,86.54],[105.07,116.35]]) {
    const n = Math.ceil((b-a)/2.85);
    for (let i=0;i<=n;i++) {
      const u = a+(b-a)*i/n;
      bar(s,f.p(u,49.9,-.223),f.p(u,51.17,-.223),.034,.034,4,STEEL);
    }
    for (const h of [50.54,51.13]) bar(s,f.p(a,h,-.223),f.p(b,h,-.223),.038,.038,4,STEEL);
  }
  if (!near) return;
  for (let i=0;i<=5;i++) {
    const u = 43.15+i*2.307;
    f.box(s,u-.05,u+.05,50.26,53.87,-.937,-.781,FRAME,11);
  }
  for (let i=0;i<16;i++) {
    const y = 50.54+i*.181;
    panel(s,f,43.22,54.64,y,y+.083,-.803,FRAME);
  }
  for (let i=0;i<11;i++) {
    const u = 60.39+i*2.375;
    panel(s,f,u,u+2.15,50.38,56.31,-7.52,STEEL);
  }
  for (let j=0;j<18;j++) {
    const y = 50.51+j*.32;
    f.box(s,60.25,86.36,y,y+.08,-7.59,-7.39,DARK,59);
  }
  for (const x of [46.7,50.2]) bar(s,f.p(x,54,-2.6),f.p(x,58,-2.6),.056,.021,6,STEEL);
}

// Match both sloping parapets of the lift tower. The far ends descend
// to the parapets of roofs 48 and 2, on the north and south respectively.
function liftFlanks(s: Solids, f: Plane) {
  for (const [left,u,b] of [[true,86.461,-8.47],[false,105.142,-15.36]] as const) {
    const end = (y: number) => b+(-.66-b)*Math.max(0,(y-56.9)/(64.7-56.9));
    for (const [j,c] of BANDS.entries()) {
      const low = 37.3+(64.7-37.3)*j/BANDS.length;
      const high = 37.3+(64.7-37.3)*(j+1)/BANDS.length;
      if (high<=49.8) continue;
      const lower = Math.max(49.8,low);
      const places = lower<56.9 && high>56.9 ? [lower,56.9,high] : [lower,high];
      for (let i=1;i<places.length;i++) {
        const a = places[i-1], h = places[i];
        const p = f.p(u,a,end(a)), q = f.p(u,a,.24), r = f.p(u,h,.24), t = f.p(u,h,end(h));
        if (left) s.quad(p,q,r,t,c);
        else s.quad(q,p,t,r,c);
      }
    }
    bar(s,f.p(u,56.92,b),f.p(u,64.73,-.66),.114,.114,5,FRAME);
    f.box(s,u-.1,u+.1,49.9,64.72,.067,.297,FRAME,11);
  }
}

function lift(s: Solids, f: Plane, near: boolean) {
  const a = 86.55, b = 105.07, h = (64.7-37.3)/BANDS.length;
  for (const [i,tint] of BANDS.entries()) {
    const y = 37.3+h*i;
    f.box(s,a,b,y,y+h,-.42,.24,tint,11);
    if (near) for (let j=0;j<3;j++) panel(s,f,a,b,y+h*j/3,y+h*j/3+.028,.254,SEAM);
  }
  if (near) for (let j=1;j<12;j++) {
    const x = a+(b-a)*j/12;
    panel(s,f,x-.013,x+.013,37.3,64.7,.27,SEAM);
  }
  f.box(s,a-.02,b+.02,64.58,64.78,-.33,.334,FRAME,27);
  letters(s,f,'YOMIDE',89.25,100.98,61.28,63.21,.32,SIGN,SIGNS,.74);
}


function wrap(s: Solids, f: Plane, a: number, b: number, bottom: number, top: number,
  d: number, near: boolean, stripe?: number) {
  const columns = Math.round((b-a)/1.814), rows = Math.max(1,Math.round((top-bottom)/1.408));
  const w = (b-a)/columns, h = (top-bottom)/rows;
  const at = stripe === undefined ? -4 : Math.round((stripe-a)/w);
  f.box(s,a,b,bottom,top,.157,d-.018,near ? SEAM : SKIN[1]);
  for(let i=0;i<columns;i++) for(let j=0;j<rows;j++) {
    const hatch = i===at+(j%2);
    if (!near && !hatch) continue;
    const x = a+i*w, y = bottom+j*h;
    panel(s,f,x+.014,x+w-.014,y+.014,y+h-.014,d,hatch ? SCREEN : SKIN[Math.floor(hash(i,j,columns)*SKIN.length)]);
    if (hatch && near) {
      const p = f.p(x+.076,y+.09,d+.051), q = f.p(x+w-.076,y+h-.09,d+.051);
      bar(s,p,q,.023,.023,4,STEEL);
      bar(s,f.p(x+w-.076,y+.09,d+.05),f.p(x+.076,y+h-.09,d+.05),.023,.023,4,STEEL);
    }
  }
}

// Every bracket runs from the wall to the end of a blue catch fan.
// Tilt the fan upwards and put the mesh strip above its outer rail.
function fan(s: Solids, f: Plane, a: number, b: number, y: number, near: boolean) {
  const d = 3.15, z = .75, h = y+.76;
  const A = f.p(a,y,z), B = f.p(b,y,z), C = f.p(b,h,d), D = f.p(a,h,d);
  s.quad(A,B,C,D,BLUE);
  s.quad(D,C,B,A,BLUE);
  f.box(s,a,b,h-.05,h+.059,d-.063,d+.032,STEEL,63);
  panel(s,f,a,b,h,h+.646,d,BLUE);
  panel(s,f,b,a,h,h+.646,d,BLUE);
  if (!near) return;
  f.box(s,a,b,h+.632,h+.684,d-.037,d+.026,FRAME,63);
  const n = Math.round((b-a)/1.82);
  for (let i=0;i<=n;i++) {
    const x = a+(b-a)*i/n, foot = f.p(x,y-2.19,z-.064), tip = f.p(x,h,d);
    bar(s,foot,tip,.043,.043,4,STEEL);
    bar(s,f.p(x,y-.056,z),tip,.056,.056,4,FRAME);
    bar(s,tip,f.p(x,h+.69,d),.032,.032,4,FRAME);
  }
}


function cabinets(s: Solids, f: Plane, north: boolean, near: boolean) {
  const units: [string,number,number,number,number,string][] = north
    ? [['CHIMO',9.36,20.07,35.82,44.34,'#2567a7'],
      ['MOE',20.68,30.11,35.88,44.25,'#ac332b']]
    : [['YOMIDE',5.38,23.54,35.14,46.91,'#c8c5b9']];
  for (const [name,a,b,lo,hi,c] of units) {
    f.box(s,a,b,lo,hi,-2.05,-.34,STEEL,63);
    panel(s,f,a+.12,b-.12,lo+.11,hi-.11,-.264,paint(c,STUFF.paint));
    if (!north) {
      for(let i=0;i<11;i++) {
        f.box(s,a,b,lo+.29+i*.385,lo+.422+i*.385,-.272,-.11,FRAME);
      }
    }
    letters(s,f,name,a+1,b-1,lo+(north ? 2 : 5.12),hi-1.46,-.095,north ? WHITE : SIGN,SIGNS,.635);
    if (!near) continue;
    for (let x=a+.4;x<b;x+=3.1) {
      f.box(s,x-.053,x+.053,lo-1.5,hi+.941,-1.73,-1.62,STEEL,63);
      f.box(s,x-.073,x+.073,lo-1.5,lo+.01,-.63,-.5,STEEL,11);
    }
  }
}

// The hoarding stays flush with the survey at foot level. There is a
// separate canopy with an actual collision box and gates in squares.ts.
const PRINT = {
  ...SIGNS,
  改: [[.35,1.25,3.56,1.25,3.56,4.61,.91,4.61,.91,8.43,3.52,7.22],
    [5.88,.28,5.19,2.79,4.18,4.52], [5.4,2.63,9.58,2.63],
    [8.5,2.66,8.08,5.4,6.64,7.86,4.43,9.39], [5.25,3.69,6.03,6.44,7.38,8.16,9.5,9.43]],
  札: [[.45,2.94,5.17,2.94],[2.64,.28,2.64,9.68],[2.64,3.35,1.48,5.51,.19,7.04],
    [2.75,3.89,4.47,6.14],[6.33,.47,6.33,8.35,6.74,8.99,8.88,8.99,9.36,8.63,9.67,6.98]],
  工: [[1.35,1.55,8.65,1.55],[.55,8.6,9.45,8.6],[5,1.55,5,8.6]],
  事: [[.35,1.35,9.65,1.35],[5,.25,5,9.4,3.75,9.4],[1.7,2.5,8.3,2.5,8.3,3.9,1.7,3.9,1.7,2.5],
    [1.4,5.1,8.6,5.1,8.6,8.8],[.3,6.55,9.7,6.55],[1.4,7.9,8.6,7.9]],
  中: [[1.1,7.2,1.1,2.35,8.9,2.35,8.9,7.2],[1.1,6.5,8.9,6.5],[5,.28,5,9.72]],
};
const LETTER = paint('#293845',STUFF.paint), ORANGE = paint('#ec7929',STUFF.paint);
const SEA = paint('#138467',STUFF.paint), CRATE = paint('#f8f8f1',STUFF.paint);

export function westExitNotice(s: Solids, f: Plane, x: number, side: number, light?: Solids) {
  // The short return at the passage has a downpipe at its centre.
  // Fit a smaller, backlit version of the sign to the west of it.
  const scale = light ? .78 : 1, u = x+.75*scale*side;
  const at = (v: number) => light ? 2.431+(v-2)*scale : v;
  f.box(s,x-1.22*scale,x+1.22*scale,at(1.45),at(2.47),light ? .054 : .071,.094,STEEL);
  panel(light ?? s,f,x-1.19*scale,x+1.19*scale,at(1.48),at(2.44),.101,
    light ? paint('#f4f3e7',STUFF.board,.317) : CRATE);
  panel(s,f,x-1.18*scale,x+1.18*scale,at(1.49),at(1.58),.111,SEA);
  letters(s,f,'新宿西口',x-.72*scale-.353*scale*side,x+.72*scale-.353*scale*side,
    at(1.846),at(2.227),.112,LETTER,SIGNS,.48);
  panel(s,f,u-.12*scale,u+.12*scale,at(1.986),at(2.092),.121,SEA);
  const tip = f.p(u+.245*scale*side,at(2.036),.121);
  s.tri(tip,f.p(u+.07*scale*side,at(2.036+.163*side),.121),f.p(u+.07*scale*side,at(2.036-.163*side),.121),SEA);
}

function placard(s: Solids, f: Plane, x: number) {
  panel(s,f,x-.85,x+.85,1.13,2.108,.106,CRATE);
  panel(s,f,x-.81,x-.63,1.19,2.04,.115,ORANGE);
  letters(s,f,'工事中',x-.52,x+.36,1.696,1.966,.114,LETTER,PRINT,.42);
  for(let k=0;k<5;k++) {
    const y=1.53-k*.057;
    panel(s,f,x-.51,x+.19+.45*hash(81,k),y,y+.021,.115,STEEL);
  }
  const a = x+.594, y = 1.82;
  for (const h of [.028,.104]) panel(s,f,a-h,a+h,y-(.134-h),y+(.134-h),.116,SEA);
}

// Fixed lining between the two rows of strip lights in squares.ts.
// The 3.35 m ceiling there is relative to the forecourt (+0.243 m).
function canopy(out: HouseOut, f: Plane) {
  const s = out.low, light = out.street?.tall ?? out.solids;
  const top = 3.595, oak = paint('#ae835a',STUFF.wood), walnut = paint('#8f633f',STUFF.wood);
  // Leave the existing lenses over both rows of tubes completely clear.
  for (let i=0;i<36;i++) {
    const d = .431+i*.108;
    if (Math.abs(d-1.484)<.146 || Math.abs(d-3.266)<.146) continue;
    f.box(s,50.42,74.22,top-.052,top,d-.041,d+.041,i%5===3 ? walnut : oak,47);
  }
  // A short, deep return conceals the gap between the eaves and the
  // perimeter screens. Narrow ribs line the strip above the fascia.
  f.box(s,50.36,74.28,3.547,4.311,.035,.383,walnut,47);
  f.box(s,50.34,74.3,4.31,5.38,.035,.295,DARK,59);
  for(let j=0;j<10;j++) {
    const y = 4.35+.102*j;
    f.box(s,50.35,74.29,y,y+.048,.221,.355,oak,43);
  }

  // The gates run from u=58.92 to 63.52. The sign stands above the
  // adjacent glazing, pointing left towards the actual gate housings.
  f.box(s,64.04,66.85,2.979,3.493,.061,.319,DARK,59);
  panel(light,f,64.09,66.8,3.005,3.463,.341,paint('#ede9dc',STUFF.board,.39));
  panel(s,f,66.57,66.8,3.006,3.46,.36,SEA);
  panel(s,f,64.37,64.64,3.189,3.266,.365,LETTER);
  s.tri(f.p(64.207,3.229,.365),f.p(64.403,3.07,.365),f.p(64.403,3.392,.365),LETTER);
  letters(s,f,'改札口',64.831,65.844,3.098,3.382,.361,LETTER,PRINT,.483);
  // Front view of a train with two windows and the two headlights.
  f.box(s,66.054,66.35,3.114,3.401,.364,.386,SIGN,8);
  for (const x of [66.09,66.21]) {
    panel(s,f,x,x+.097,3.244,3.337,.393,WHITE);
    panel(s,f,x+.032,x+.065,3.157,3.191,.393,WHITE);
    panel(s,f,x+.021,x+.076,3.069,3.129,.394,SIGN);
  }
}

function foot(out: HouseOut, f: Plane, north: boolean, near: boolean) {
  const { solids: s,low } = out;
  // The northern stair enclosure in tile 8 occupies the first 20.17 m.
  panel(s,f,0,f.L,-1.2,6.85,.029,SEAM);
  if (!near) return;
  const n = Math.round(f.L / .91), pitch = f.L/n;
  for(let i=0;i<n;i++) {
    const x = i*pitch;
    panel(s,f,x+.008,x+pitch-.008,-1.2,4.245,.051,BAY);
    panel(s,f,x+.008,x+pitch-.008,4.29,6.79,.051,WHITE);
  }
  panel(s,f,0,f.L,-1.2,.42,.064,STEEL);
  panel(s,f,0,f.L,4.24,4.29,.059,FRAME);
  if (north) return;
  for (const x of [26.95,45.76,77.45,102.33]) westExitNotice(out.solids,f,x,x<50 ? 1 : -1);
  for (const x of [33.2,42.83,86.12,94.35]) placard(low,f,x);
  const lamps = out.street?.tall ?? s;

  // The door to the right of the gates looks through to the side hall.
  // No extra footprint on its apron.
  for(let i=0;i<4;i++) {
    const x = 64.12+2.47*i, w = 2.36, h = 2.74;
    out.walls.pane(f.p(x,.29,.073),f.p(x+w,.29,.073),f.p(x+w,.29+h,.073),f.p(x,.29+h,.073),
      [0,0,w,h],w,h,918+i,SHOP.lobby,PANE.hall,.69);
    f.box(s,x-.083,x,.16,3.21,.051,.104,FRAME);
    f.box(s,x,x+w,.91,.98,.073,.095,STEEL,8);
  }
  f.box(s,64.02,73.94,3.04,3.41,.041,.278,LINING);
  glow(out.glows,f,69,4.82,1.64,.11,[1,.86,.71],3.24,1.37,.65,0);
  canopy(out,f);
  for(const x of [22.35,32.56,43.45,76.22,85.32,96.46,107.21,114.42]) {
    f.box(s,x-.87,x+.87,3.323,3.542,.056,.296,STEEL);
    f.box(lamps,x-.754,x+.754,3.303,3.332,.119,.283,LED,40);
    glow(out.glows,f,x,.754,3.32,.217,[1,.85,.67],.32,.061,.83);
  }
  // Lettering of the exit near the junction of the two buildings.
  const a = 105.18,b = f.L-.22;
  f.box(s,a,b,5.74,9.43,.051,.636,DARK);
  panel(lamps,f,a+.165,b-.165,5.878,9.274,.66,paint('#dddccf',STUFF.board,.48));
  letters(s,f,'新宿西口',a+1.36,b-1.35,6.49,8.64,.715,SIGN,SIGNS,.43);
  glow(out.glows,f,(a+b)/2,(b-a)/2,7.58,.69,[1,.97,.926],.74,1.6,.39);
}

export function addWestStation(out: HouseOut, p: number[], zero: number, near: boolean) {
  const s = out.solids;
  const wall = (i: number) => {
    const [ax,az,bx,bz] = p.slice(2*i, 2*i+4);
    return new Plane(ax,az,bx,bz,zero,Math.hypot(bx-ax,bz-az));
  };
  const f = wall(14), fold = wall(15);
  foot(out,f,false,near);
  foot(out,fold,true,near);
  glazing(s,fold,0,fold.L,14,near);
  glazing(s,f,0,86.55,38,near);
  glazing(s,f,105.07,f.L,5,near);
  penthouse(s,f,42.32,86.55,near);
  penthouse(s,f,105.07,f.L,near);
  machineRoom(s,f,near);
  lift(s,f,near);
  liftFlanks(s,f);
  // Parapet, roof sign cabinets and the two lifting masts behind them.
  for (const q of [f,fold]) {
    const right = q===f ? 42.32 : q.L;
    q.box(s,0,right,32.64,35.1,-.06,.21,DARK,27);
    const n = Math.round(right/2.63);
    for (let i=0;i<n;i++) panel(s,q,i*right/n+.018,(i+1)*right/n-.018,32.81,34.86,.233,STEEL);
    cabinets(s,q,q===fold,near);
  }
  westCranes(s,f,near);

  // Each group starts above the walking line. At eye level there is
  // only the thin skin of the perimeter wall and the station itself.
  wrap(s,fold,0,fold.L,5.37,23.95,.757,near,6.4);
  wrap(s,f,0,18.51,6.71,23.95,.757,near,12.66);
  wrap(s,f,18.51,43.77,5.37,12.33,.757,near);
  wrap(s,f,43.77,67.74,5.37,11.96,.757,near);
  wrap(s,f,67.74,105.07,5.37,17.63,.757,near,92.63);
  wrap(s,f,86.55,105.07,17.63,37.31,.757,near,92.63);

  // The central stretch is still behind blue scaffolding cloth.
  panel(s,f,43.77,67.74,11.92,14.74,.786,BLUE);
  if (near) {
    for (let i=0;i<14;i++) {
      const x = 43.77+i*(67.74-43.77)/13;
      f.box(s,x-.037,x+.037,11.87,14.84,.77,.865,FRAME,11);
    }
    panel(out.low,f,43.77,67.74,11.92,14.74,.921,NET);
  }
  for (const h of [11.678,21.467]) fan(s,fold,.125,fold.L-.435,h,near);
  fan(s,f,.373,43.77,11.678,near);
  fan(s,f,.373,18.49,21.467,near);
  fan(s,f,67.71,105.07,11.678,near);
  fan(s,f,86.55,105.07,21.467,near);
}
