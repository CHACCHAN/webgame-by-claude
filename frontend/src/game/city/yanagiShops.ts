// The dogleg from the west side of the alley to 柳通り. The tightest
// walls take a room at the window line, instead of steps, stools and
// display counters out in the way of the people using the passage.
import { frontRoom, PANE } from './glazing';
import { letters } from './guardWestType';
import type { HouseOut } from './houses';
import { paint, STUFF, type Paint } from './mesh';
import { bar, pipe } from './shapes';
import { glow, type Plane } from './shops';
import { SHOP } from './signs';
import { streetFace } from './yanagiSigns';

const TIMBER = paint('#46261d',STUFF.wood), OAK = paint('#8f5c3c',STUFF.wood);
const DARK = paint('#322722',STUFF.worn), STEEL = paint('#827871',STUFF.metal);
const DRAIN = paint('#97938c',STUFF.worn), ZINC = paint('#938375',STUFF.siding);
const RED = paint('#af1e19',STUFF.board), PAPER = paint('#ffe9b9',STUFF.board);
const INK = paint('#1e1714',STUFF.board), BULB = paint('#ffc480',STUFF.tube);
const ORANGE = paint('#e08b20',STUFF.board), CURTAIN = paint('#7d2724',STUFF.worn);
const EDGE = paint('#e7c999',STUFF.paint);

const MENU: Record<string,number[][]> = {
  そ: [[2,1.3, 7.6,1.3, 4.1,4.4, 1.6,5.3, 8.6,4.2],
    [6.9,4.55, 4.6,5.9, 4,7, 4.3,8.1, 5.2,8.7, 7.6,9]],
  ば: [[1.7,1.2, 1.2,4.2, 1.2,7.2, 1.6,8.8, 2.65,6.3],[3.3,3.5, 8.7,3],
    [6.35,1, 6.75,7.9, 6.1,8.65, 4.3,8.65, 3.55,7.65, 4.3,6.65, 5.6,6.5, 7.5,7.2, 8.9,8.5],
    [7.5,0.85, 8.15,2.1],[8.83,0.55, 9.36,1.92]],
  串: [[1.7,4.1, 1.7,1.9, 8.3,1.9, 8.3,4.1, 1.7,4.1],[1.1,8, 1.1,5.65, 8.9,5.65, 8.9,8, 1.1,8],
    [5,0.45, 5,9.65]],
  焼: [[0.6,3, 0.7,5],[3.8,2.65, 2.35,4.6],[2.1,0.5, 2,5.4, 1.6,7.2, 0.4,9.25],
    [2,6.35, 3.5,8],[4.05,1.7, 9.16,1.7],[6.5,0.45, 6.5,3.15],[3.5,3.7, 9.7,3.7],
    [4.87,2.8, 4.87,5.7],[8.16,2.8, 8.16,5.7],[3.51,5.7, 9.67,5.7],[5.37,5.7, 5,8, 3.6,9.4],
    [7.45,5.7, 7.45,8.82, 7.9,9.2, 9.02,9.2, 9.41,8.06]],
  酒: [[0.8,0.7, 2.4,2.1],[0.4,3.4, 2,4.8],[0.6,9.2, 2.22,6.1],[2.8,1, 9.65,1],
    [3.4,9.55, 3.4,3.05, 9.1,3.05, 9.1,9.55],[3.52,8.97, 9,8.97],[3.51,7.1, 9,7.1],
    [5.35,1, 5.35,4.25, 4.93,5.47, 4.14,6.16],[7.16,1, 7.16,5.25, 7.42,5.51, 8.95,5.51]],
  場: [[2,0.8, 2,7.2],[0.35,3.3, 3.33,3.3],[0.36,8.14, 3.25,6.59],[4.56,3.91, 4.56,0.82, 8.67,0.82, 8.67,3.91, 4.56,3.91],
    [4.58,2.35, 8.6,2.35],[3.41,5.07, 9.68,5.07],[5.2,5.14, 4.52,6.5, 3.49,7.31],[4.45,6.37, 9.24,6.37, 8.88,9.18, 7.97,9.18],
    [6.1,6.45, 5.32,7.92, 3.97,8.87],[7.85,6.45, 7.2,7.92, 5.99,9.38]],
};

function food(out: HouseOut, f: Plane, text: string, y: number, d: number, back: Paint, ink: Paint) {
  const s = out.solids, w = f.L, h = w*2.7;
  f.box(s,0,w,y,y+h,d,d+0.015,back,8);
  for (let i=0; i<2; i++) {
    const v = y+w*(i ? 0.24 : 1.42), glyph = text[i];
    letters(s,f,glyph,0.064*w,0.936*w,v,v+w,d+0.029,ink,MENU,
      glyph==='焼' || glyph==='場' ? 0.387 : glyph==='酒' ? 0.411 : 0.557);
  }
  for (const u of [0.02*w,0.968*w]) f.box(out.low,u,u+w*0.012,y+0.04*w,y+h-0.04*w,d+0.015,d+0.026,ink,8);
}

// Projecting double-sided cabinets, edge-lit over the folding canopies.
function blade(out: HouseOut, wall: Plane, u: number, y: number, text: string, color: Paint) {
  const s = out.street?.tall ?? out.solids, w = 0.569;
  const a = 0.21, b = a+w, h = y+w*2.7;
  wall.box(s,u-0.084,u+0.084,y-0.047,h+0.047,a-0.04,b+0.04,STEEL,63);
  for (const v of [y+0.12,h-0.12]) wall.box(out.low,u-0.043,u+0.043,v-0.031,v+0.031,-0.047,a-0.04,DARK,51);
  for (const side of [-1,1]) {
    const k = u+0.084*side, l = side>0 ? b:a, r = side>0 ? a:b;
    const f = streetFace(wall.x(k,l),wall.z(k,l),wall.x(k,r),wall.z(k,r),wall.zero);
    food(out,f,text,y,0,color,color===RED?PAPER:INK);
  }
  glow(out.glows,wall,u,0.18,(y+h)*0.5,b,[0.79,0.20,0.059],0.67,0.53,1.4);
}

function counter(out: HouseOut, f: Plane, a: number, b: number, seed: number) {
  const { solids:s, low, walls } = out;
  const foot = 0.167, lintel = 2.245, d = 0.031;
  const w = b-a, h = lintel-foot, x = b-0.524, room = SHOP.izakaya;
  const p = (u:number,v:number) => f.p(u,v,d);
  f.box(s,a-0.062,b+0.062,-0.22,2.415,-0.021,d-0.014,TIMBER);
  frontRoom(walls,f,a,foot,d,w,h,seed,room,1.04,{u:x,w:0.846});
  walls.pane(p(a,foot),p(b,foot),p(b,lintel),p(a,lintel),[0,0,w,h],w,h,seed,room,PANE.open,1.04,[x-a,0.846,1]);
  for (const u of [a-0.026,x-0.456,x+0.456]) f.box(s,u-0.028,u+0.028,foot,lintel,d,0.099,TIMBER,11);
  f.box(s,a,b,lintel,2.421,d-0.014,0.27,TIMBER,59);
  f.box(low,a+0.09,b-0.09,lintel-0.014,lintel,0.101,0.182,BULB,32);
  const c = x-0.49;
  f.box(s,a,c,foot,0.963,d,0.062,OAK,27);
  f.box(low,a-0.011,c+0.011,0.963,1.016,0.021,0.149,OAK,59);
  const bays = Math.ceil((c-a)/0.154);
  for (let i=0; i<bays; i++) {
    const u = a+(i+0.5)*(c-a)/bays;
    f.box(low,u-0.016,u+0.016,foot,0.963,0.062,0.074,TIMBER,11);
  }
  // Four red half curtains. Each has its own rolled hem and a light
  // stripe. The opening is a clear break in the curtain and sill.
  for (let i=0; i<4; i++) {
    const left = a+i*(c-a)/4+0.008, right = a+(i+1)*(c-a)/4-0.008;
    const v = 1.841+(i%3)*0.017;
    f.box(low,left,right,v,lintel,0.185,0.213,CURTAIN,47);
    f.box(low,left,right,v+0.048,v+0.073,0.213,0.222,EDGE,8);
  }
  glow(out.glows,f,(a+b)/2,w/2,1.45,0.094,[1,0.53,0.16],1.06,0.68,1.2,0);
}

// Sheet metal returns. The pipes and the meter stay within 13 cm
// of the original wall, even where the two rows turn into the alley.
function services(out: HouseOut, f: Plane, a: number, b: number) {
  const s=out.low;
  f.box(s,a,b,-0.29,2.61,-0.028,0.027,ZINC,27);
  const ribs = Math.round((b-a)/0.122);
  for (let i=0; i<ribs; i++) {
    const u = a+(i+0.5)*(b-a)/ribs;
    f.box(s,u-0.014,u+0.014,-0.21,2.585,0.027,0.039,ZINC,11);
  }
  const x = a+0.19;
  s.tube(f.x(x,0.073),f.z(x,0.073),f.zero-0.2,f.zero+2.61,0.043,0.043,8,DRAIN);
  for (const v of [0.18,1.36,2.27]) f.box(s,x-0.054,x+0.054,v-0.035,v+0.035,0.034,0.121,DARK,59);
  pipe(s,[f.p(x+0.138,-0.18,0.056),f.p(x+0.138,1.29,0.056),f.p(x+0.218,1.37,0.056),
    f.p(x+0.495,1.37,0.056),f.p(x+0.495,2.64,0.056)],0.014,6,DRAIN);
  f.box(s,x+0.342,x+0.643,1.432,1.83,0.037,0.107,STEEL,59);
  f.box(s,x+0.378,x+0.608,1.639,1.747,0.107,0.122,DARK,59);
  f.box(s,x+0.401,x+0.589,1.665,1.724,0.122,0.129,EDGE,8);
}

// The two blind ends seen on approach are the returns at the corners,
// not end walls. Light their doors, and leave the sightline round them.
export function littleShops(out: HouseOut, north: boolean) {
  if (!north) {
    const f = streetFace(72.60,-2.33,67.14,-1.42,34.61);
    services(out,f,0.15,1.56);
    counter(out,f,1.73,4.30,538);
    services(out,f,4.51,5.48);
    return;
  }
  const west = streetFace(66.36,121.98,66.73,124.94,34.46);
  const under = streetFace(66.73,124.94,70.94,124.41,34.49);
  const east = streetFace(77.97,123.37,77.04,118.82,34.48);
  counter(out,west,0.26,2.44,187);
  counter(out,east,0.68,3.53,259);
  services(out,east,3.66,4.62);
  services(out,under,0.05,1.07);
  services(out,under,3.19,4.18);
  for (const [f,u,name] of [[east,0.08,'そば'],[west,2.52,'串焼']] as const) {
    const w = 0.425, lo = 0.62;
    f.box(out.solids,u,u+w,lo-0.039,lo+2.7*w+0.039,-0.018,0.11,TIMBER,59);
    const board = streetFace(f.x(u),f.z(u),f.x(u+w),f.z(u+w),f.zero);
    food(out,board,name,lo,0.11,PAPER,INK);
  }
  for (const [x,i] of [[1.26,9],[2.17,3]]) {
    under.box(out.low,x,x+0.768,0.69,1.762,0,0.042,TIMBER,59);
    under.board(out.walls,'Q',i,x+0.025,x+0.743,0.719,1.731,0.054,0.5);
  }
  for (let i=0; i<2; i++) {
    const d = i ? 0.93 : 0.16, h = i ? 2.56 : 2.394;
    bar(out.low,under.p(0.1,h,d),under.p(4.14,h,d),0.037,0.037,7,STEEL);
  }
  blade(out,streetFace(83.87,113.12,82.52,106.55,33.2),5.14,3.64,'串焼',RED);
  blade(out,streetFace(83.81,119.87,83.87,113.12,33.9),4.97,3.76,'酒場',ORANGE);
}
