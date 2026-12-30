// The two entrances to the cross alley and the station end of 仲通り.
// Each hangs between the party walls. The purple tickets on the gold
// boards are our own stall numbers, not a copy of the shops' directory.
import { letters } from './guardWestType';
import type { HouseOut } from './houses';
import { paint, STUFF } from './mesh';
import { nameBoard, SIGNS } from './omoideSigns';
import { bar } from './shapes';
import { glow, Plane } from './shops';

export function streetFace(ax: number, az: number, bx: number, bz: number, zero = 0) {
  return new Plane(bx,bz,ax,az,zero,Math.hypot(bx-ax,bz-az));
}

const TIN = paint('#b2aaa1',STUFF.metal), ANGLE = paint('#3a3638',STUFF.worn);
const WHITE = paint('#ffe7c9',STUFF.board), BULB = paint('#ffc970',STUFF.tube);
const SUN = paint('#edac22',STUFF.board), PLUM = paint('#381450',STUFF.board);
const TANGERINE = paint('#d95b14',STUFF.board);
export const DIRECTIONS: Record<string,number[][]> = {
  ...SIGNS,
  街: [[2.4,0.4, 0.45,2.7],[2.45,2.9, 0.45,5.7],[1.65,4.3, 1.65,9.5],[3,1.8, 6.1,1.8],
    [2.7,3.6, 6.35,3.6],[4.5,0.5, 4.5,3.6],[4.5,4.6, 4.5,8.25],[3,5.8, 6,5.8],
    [2.6,8.8, 6.5,7.7],[6.8,1.2, 9.2,1.2],[6.45,3.8, 9.6,3.8],[8.1,3.8, 8.1,9.35, 6.7,9.35]],
  道: [[0.8,0.8, 2.1,2.3],[0.6,4.05, 2,4.05, 2,7.5, 3.6,8.9, 9.7,9],[2,7.5, 0.5,9.3],
    [4.15,0.3, 5,1.85],[8,0.3, 7.2,1.85],[2.8,1.9, 9.6,1.9],[6.3,1.9, 5.6,3.1],
    [3.9,7.9, 3.9,3.1, 8.5,3.1, 8.5,7.9, 3.9,7.9],[4,4.7, 8.5,4.7],[4,6.3, 8.5,6.3]],
  駅: [[4.7,0.9, 1.1,0.9, 1.1,5.7, 4.6,5.7, 4.35,9.25, 3.35,9.25],[3,1, 3,5.7],
    [1.2,2.5, 4.4,2.5],[1.2,4.1, 4.4,4.1],[1,6.6, 0.6,9],[2,6.6, 2,8.4],[3,6.6, 3.2,8],
    [5,9.4, 5.9,6.3, 5.9,0.9, 9,0.9, 9,4.7, 5.9,4.7],[7,4.7, 7.9,7.3, 9.5,9.4]],
  青: [[1,1.5, 9,1.5],[1.8,2.9, 8.2,2.9],[0.5,4.3, 9.5,4.3],[5,0.3, 5,4.2],
    [2.3,9.7, 2.3,5.4, 7.7,5.4, 7.7,9.4, 6.2,9.4],[2.4,6.8, 7.7,6.8],[2.4,8, 7.7,8]],
  梅: [[0.4,3, 3.7,3],[2,0.5, 2,9.5],[2,3.3, 0.5,7.3],[2,3.8, 3.4,5.5],[5.3,0.5, 3.8,3.4],
    [4.9,1.7, 9.5,1.7],[3.3,5.7, 9.8,5.7],[9.4,8, 4,8, 4.9,3.2, 8.8,3.2, 8.2,9.4, 7,9.4],
    [6.1,3.7, 7,4.9],[5.7,6.1, 6.6,7.4]],
};
const NUMBERS: Record<string,number[][]> = {
  '0': [[2.4,2, 3.5,1, 6.5,1, 7.6,2, 7.6,8, 6.5,9, 3.5,9, 2.4,8, 2.4,2]],
  '1': [[3,3, 5,1, 5,9],[2.5,9, 7.5,9]],
  '2': [[2.4,3, 3,1.5, 6.6,1.5, 7.6,3.2, 2.4,8.8, 7.6,8.8]],
  '3': [[2.6,1.5, 7,1.5, 5,4.5, 7.4,6, 7.4,8, 5.9,9, 2.6,8.5]],
  '4': [[6.3,9, 6.3,1, 1.9,6.6, 8.3,6.6]],
  '5': [[7.6,1.5, 3,1.5, 2.8,4.4, 6.3,4.4, 7.6,5.5, 7.6,8, 6,9, 2.5,8.5]],
  '6': [[7,1, 4.5,2.1, 2.4,5, 2.4,8, 3.4,9, 6.6,9, 7.6,8, 7.6,5.6, 6.5,4.6, 2.4,5]],
  '7': [[2.4,3.4, 2.4,1.4, 7.6,1.4, 4,9]],
  '8': [[3,4.7, 2.5,3.7, 2.5,2.1, 3.5,1, 6.5,1, 7.5,2.1, 7.5,3.7, 6.5,4.7, 3,4.7, 2.1,6, 2.1,8, 3.5,9, 6.5,9, 7.9,8, 7.9,6, 6.5,4.7]],
  '9': [[2.8,9, 5.5,8, 7.6,5, 7.6,2, 6.6,1, 3.5,1, 2.4,2, 2.4,4.4, 3.4,5.4, 7.6,5]],
};

function directory(out: HouseOut, f: Plane, y: number, atStation: boolean) {
  const s = out.street?.tall ?? out.solids, low = out.low, w = f.L;
  const h = w * (atStation ? 0.255 : 0.325), a = y-h-0.124, n = atStation ? 14 : 18;
  f.box(s,-0.04,w+0.04,a-0.036,a+h+0.036,-0.153,0.029,TIN,63);
  f.box(s,0,w,a,a+h,0.029,0.054,SUN,8);
  for (const end of [0,1]) {
    const u = end ? w*0.956 : w*0.044;
    f.box(s,u-w*0.035,u+w*0.035,a+0.022,a+h-0.022,0.055,0.073,TANGERINE,8);
    const side = (atStation ? ['西口','東口'] : ['青梅街道','新宿駅'])[end];
    const step = h * (atStation ? 0.31 : 0.21);
    for (let m=0; m<side.length; m++) {
      const p = a+h*0.5+(side.length/2-m-0.93)*step;
      letters(low,f,side[m],u-step*0.43,u+step*0.43,p,p+step*0.86,0.086,PLUM,DIRECTIONS,0.44);
    }
  }
  // Vertical tickets in two banks with a larger gap in the middle.
  const pitch = w*0.80/n;
  for (let row=0; row<2; row++) for (let i=0; i<n; i++) {
    const u = w*(i<n/2?0.09:0.11)+pitch*(i+0.5);
    const lo = a+h*(row?0.064:0.526), hi = lo+h*0.411;
    f.box(s,u-pitch*0.46,u+pitch*0.46,lo,hi,0.055,0.073,PLUM,8);
    const count = String(1+row*n+i).padStart(2,'0');
    for (let m=0; m<2; m++) {
      const p = lo+h*(m?0.032:0.219);
      letters(low,f,count[m],u-pitch*0.34,u+pitch*0.34,p,p+0.16*h,0.085,WHITE,NUMBERS,0.85);
    }
  }
  glow(out.glows,f,w/2,w/2,a+h/2,0.105,[0.75,0.34,0.06],0.6*w*h,h*0.4,1.2);
}

function gate(out: HouseOut, f: Plane, y: number, guide: boolean, station = false) {
  const s = out.street?.tall ?? out.solids, low = out.low;
  const aspect = guide && !station ? 0.32 : 0.261;
  const w = f.L, top = y+aspect*w;
  nameBoard(out,f,w,y,!guide,aspect);
  if (guide) directory(out,f,y,station);
  const bottom = y-(guide ? 0.06+w*(station ? 0.255 : 0.325) : 0.0);
  for (const v of [top-0.05,bottom+0.054]) {
    f.box(s,-0.16,w+0.16,v-0.038,v+0.038,-0.26,-0.161,ANGLE,63);
    for (const u of [0,w]) {
      // The southern end of the west case has no party wall below
      // the lean-to. Both braces terminate on its steel edge at 37.87 m.
      const end = !guide ? f.p(u ? w+0.46 : -0.46,v,-0.78)
        : !station && u !== 0 ? f.p(w+0.06,37.87-f.zero,-0.78)
        : f.p(u ? w+0.22 : -0.22,v,-0.78);
      bar(s,f.p(u,v,-0.21),end,0.041,0.041,4,ANGLE);
    }
  }
  for (const u of [-0.076,w+0.076]) {
    f.box(s,u-0.028,u+0.028,bottom,top,-0.16,-0.088,ANGLE,63);
    if (!guide) continue;
    bar(low,f.p(u,y,-0.12),f.p(u,y-0.13,0.32),0.019,0.019,5,TIN);
    const [x,v,z] = f.p(u,y-0.13,0.32);
    low.tube(x,z,v-0.117,v,0.081,0.03,8,TIN);
    low.tube(x,z,v-0.155,v-0.117,0.024,0.056,8,BULB,false);
  }
  if (guide) {
    const n = Math.round(w/0.134);
    for (let i = 0; i < n; i++) {
      const u = (i+0.5)*w/n;
      f.box(low,u-0.027,u+0.027,y-0.104,y-0.043,0.007,0.064,BULB,59);
    }
  }
}

// The two long fascias beside the cross alley sit up to 30 cm
// proud of the wall. Keep the western case out in front of their ends,
// and fit the other one between them at the narrower eastern end.
export function alleySigns() {
  return [
    { face:streetFace(60.63,123.88,60.36,126.12,34.65), y:3.23, guide:true },
    { face:streetFace(81.60,123.41,81.24,120.82,34.42), y:3.36, guide:false },
  ];
}

export function entrances(out: HouseOut, north: boolean) {
  if (!north) gate(out,streetFace(78.69,42.0,81.61,42.31,36.1),3.73,true,true);
  else for (const {face,y,guide} of alleySigns()) gate(out,face,y,guide);
}
