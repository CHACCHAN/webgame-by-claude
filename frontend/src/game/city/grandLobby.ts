// Lower facades of Shinjuku Grand Tower. Keep the contact ring and
// recess the doors where the game's visitors cross it. The west drive
// has its own surveyed footprint and streams with the adjacent tile.
import { stationLetter } from './eastStation';
import { stationGlyphs } from './stationGlyphs';
import { PANE, frontRoom } from './glazing';
import { GRAND } from './grandTowerPlan';
import type { HouseOut } from './houses';
import { type Paint, type Solids, STUFF, paint } from './mesh';
import { Plane, glow } from './shops';
import { HALL } from './signs';

const granite = paint('#373839',STUFF.stone), dark = paint('#1a1c20',STUFF.stone);
const joint = paint('#666566',STUFF.stone), sill = paint('#56636a',STUFF.metal);
const edge = paint('#bfc5c4',STUFF.metal), rim = paint('#86929a',STUFF.metal);
const head = paint('#212a33',STUFF.metal), warm = paint('#eddfbb',STUFF.tube);
const pool = paint('#183344',STUFF.glass), silver = paint('#405768',STUFF.glass);
const black = paint('#232e35',STUFF.glass), roof = paint('#848786',STUFF.membrane);
export const LOBBY_HEAD = 33.86;
const toe = 23;

// Widths are measured in the Plane of the mapped wall, from left to
// right as seen from the street. Nearby exits with a common direction
// can use a single sliding door. The last value is a local sill datum.
type Portal = [left: number,right: number,sill: number];
const east: Portal[] = [
  [.20,3.63,29.73],[10.78,14.24,28.86],[18.53,21.17,28.9],
  [23.35,27.88,29.0],[31.28,33.43,29.26],[34.67,37.05,29.17],
  [43.35,45.68,29.18],[47.91,50.36,28.54],[57.52,60.16,27.06],[62.28,64.97,26.41],
];
const south: Portal[] = [[4.44,7.68,28.38],[22.51,24.796,29.78]];
const north: Portal[] = [[.25,2.37,27.31]];
const arrival: Portal[] = [[2.92,4.83,27.76]];
const ramp: Portal[] = [[.27,2.25,26.25],[19.54,24.65,26.61]];

function plate(s: Solids, f: Plane, a: number, b: number, y: number, h: number, d: number, c: Paint) {
  s.quad(f.p(a,y,d),f.p(b,y,d),f.p(b,h,d),f.p(a,h,d),c);
}

function stone(s: Solids, f: Plane, a: number, b: number, h: number, d: number, near: boolean) {
  plate(s,f,a,b,toe,h,d,granite);
  // (… and under the facet over it: from below one looked through the tower)
  f.box(s,a,b,h-.02,h,d,0,granite,40);
  // Solid returns from polished stone to each mapped corner.
  f.box(s,a,b,toe,h,d,0,granite,3);
  if (!a) f.box(s,0,.056,toe,h,d,0,granite,9);
  if (b===f.L) f.box(s,b-.056,b,toe,h,d,0,granite,10);
  if (!near || b-a < .38) return;
  const count = Math.ceil((b-a)/1.48);
  for (let i=1; i<count; i++) {
    const u = a+(b-a)*i/count;
    plate(s,f,u-.006,u+.006,25.6,h,d+.012,joint);
  }
  for (let t=h-.93; t>25.62; t-=.93) plate(s,f,a,b,t-.005,t+.005,d+.016,joint);
}

// The two openings closest to the southeast corner turn the glass
// around a slender pier. Omit the inner return at that end of each.
function doorway(out: HouseOut, f: Plane, p: Portal, h: number, near: boolean,
                 seed: number, corner: 'left' | 'right' | null) {
  const [a,b,grade] = p, d = -1.09, lintel = Math.min(h-.25,grade+2.86), base = grade-.42;
  const left = corner==='left' ? -d : a, right = corner==='right' ? f.L+d : b;
  const s = out.solids, u = (left+right)/2, w = Math.min(right-left-.14,2.25);
  plate(s,f,left,right,toe,base,d,dark);
  if (!near) plate(s,f,left,right,base,lintel,d,pool);
  else {
    const room = seed%3===0 ? HALL.stone : HALL.entry;
    out.walls.pane(f.p(left,base,d),f.p(right,base,d),f.p(right,lintel,d),f.p(left,lintel,d),
      [0,0,right-left,lintel-base],right-left,lintel-base,seed,room,PANE.hall,.66,[u-left,w,0]);
    frontRoom(out.walls,f,left,base,d,right-left,lintel-base,seed,room,.66,{ u,w });
    glow(out.glows,f,u,(b-a)/2,grade+1.46,d+.15,[1,.91,.76],.82,1.42,.66,0);
    for (const v of [u-w/2,u,u+w/2])
      f.box(s,v-.031,v+.031,base,lintel,d,d+.06,edge,11);
    for (const v of [u-.087,u+.087])
      f.box(s,v-.016,v+.016,grade+.81,grade+1.43,d+.083,d+.115,rim,63);
    f.box(s,left,right,lintel-.115,lintel,d,d+.144,rim,43);
  }
  if (corner!=='left') f.box(s,a,a+.105,toe,lintel,d,0,sill,11);
  if (corner!=='right') f.box(s,b-.105,b,toe,lintel,d,0,sill,11);
  f.box(s,a,b,lintel,h,d,0,head,43);
  if (!near) return;
  // The paired outer sliding leaves are parked against the reveals.
  // (inside the opening: within the jambs their ends lay in one plane)
  const l = corner==='left' ? 0 : .105, r = corner==='right' ? 0 : .105;
  for (const v of [a+l+.036,b-r-.036]) f.box(s,v-.036,v+.036,toe,lintel,-.14,-.026,edge,11);
  f.box(s,a+l,b-r,lintel-.092,lintel,-.17,-.012,rim,43);
  const half = Math.min(.83,(right-left)*.31);
  f.box(s,u-half,u+half,lintel-.038,lintel,-.67,-.58,warm,43);
}

function glass(out: HouseOut,f: Plane,a: number,b: number,h: number,near: boolean) {
  const s = out.solids;
  if (b-a<.8) return stone(s,f,a,b,h,-.022,near);
  // The east paving drops almost three metres before the corner.
  const mid = (a+b)/2;
  const y = f.L>90 ? mid<45 ? 28.82 : mid<55 ? 27.32 : 26.29 : 28.26;
  plate(s,f,a,b,toe,y,-.115,dark);
  plate(s,f,a,b,y,h-.68,-.115,pool);
  plate(s,f,a,b,h-.68,h,-.115,silver);
  // (at the wall's own corners the neighbour's return is the end)
  f.box(s,a,b,toe,h,-.115,0,head,(a ? 2 : 0) | (b<f.L ? 1 : 0));
  f.box(s,a,b,h-.02,h,-.115,0,head,32);
  f.box(s,a || .025,b<f.L ? b : b-.025,h-.02,h,-.115,0,head,8);
  if (!near) return;
  const bays = Math.round((b-a)/1.45);
  for (let i=0; i<=bays; i++) {
    const u = a+.042+(b-a-.084)*i/bays;
    f.box(s,u-.041,u+.041,y,h,-.115,-.038,head,8 | (i || a ? 2 : 0) | (i<bays || b<f.L ? 1 : 0));
  }
  f.box(s,a,b,h-.725,h-.652,-.115,-.027,sill,56);
}

function face(out: HouseOut,f: Plane,doors: Portal[],h: number,near: boolean,
              side: 'east' | 'south' | 'stone',seed: number) {
  const span = (a: number,b: number) => {
    if (side==='stone' || (side==='east' && a>65)) stone(out.solids,f,a,b,h,-.022,near);
    else glass(out,f,a,b,h,near);
  };
  let start = 0;
  for (const [j,p] of doors.entries()) {
    span(start,p[0]);
    const corner = side==='east' && !j ? 'left' : side==='south' && j===1 ? 'right' : null;
    doorway(out,f,p,h,near,seed+j,corner);
    start = p[1];
  }
  span(start,f.L);
}

// The silver wall letters in the photograph identify the property.
// Give the two lines its street address instead. 西新宿八丁目 17番1号.
const chome = [
  [[7,13,93,13],[12,92,12,36,88,36,88,92],[13,87,87,87],
    [39,14,39,46,35,58,24,68],[61,14,61,61,67,65,87,65]],
  stationGlyphs[0], stationGlyphs[1],
  [[33,25,31,44,24,67,8,88],[56,14,62,41,75,70,92,87]],
  [[9,15,91,15],[55,17,55,89,39,89]],
  [[19,91,19,11,81,11,81,91],[21,36,79,36],[21,60,79,60],[21,86,79,86]],
];
const one = [[31,28,51,11,51,88],[29,88,75,88]];
const address = [
  one, [[17,11,84,11,48,89]],
  [[18,14,72,8],[10,32,90,32],[28,17,34,26],[72,15,66,26],[51,14,51,51],
    [43,34,26,46,7,53],[60,34,73,44,93,50],[19,91,19,56,82,56,82,91],
    [21,72,81,72],[21,88,81,88],[51,56,51,88]],
  one, [[24,9,76,9,76,33,24,33,24,9],[8,47,92,47],[35,48,29,65,79,65,74,90,59,90]],
];
const silverPrint = paint('#dadbd4',STUFF.board);
function entranceAddress(q: Solids,f: Plane,u: number,d: number) {
  for (const [line,size,step,y] of [[chome,.287,.345,29.76],[address,.144,.173,29.48]] as const) {
    line.forEach((letter,i)=>{
      const x = u+(i-(line.length-1)/2)*step;
      stationLetter(letter,8.5,(a,b,back)=>f.p(x+(a-50)*.01*size,y+(50-b)*.01*size,d+(back ? 0 : .037)),
        q,q,silverPrint,sill);
    });
  }
}

// Black stone beds at the sheltered ends. Their roots, leaves and
// coping stay inside the mapped curb, on either side of the arrival.
const leaves = ['#748444','#51653b','#86a152','#a86c42','#a4ad52'].map(hex=>paint(hex,STUFF.leaf));
function arrivalBed(q: Solids,f: Plane,a: number,b: number) {
  const d = -.66, n = Math.floor((b-a)/.32);
  f.box(q,a,b,27.78,28.18,d-.42,d+.42,granite,31);
  f.box(q,a-.018,b+.018,28.18,28.211,d-.439,d+.439,sill,31);
  f.box(q,a+.053,b-.053,28.211,28.225,d-.36,d+.36,dark,31);
  for (let i=0; i<n; i++) {
    const x = a+.23+(b-a-.46)*i/(n-1);
    const z = d+(i%2 ? .115 : -.095);
    const h = .34+.41*Math.sin(2.15*i+.84)**2;
    // Straps arch out from the root. Each fold has a lit side and
    // a darker reverse, visible through gaps in the taller shoots.
    for (let j=0; j<17; j++) {
      const turn = i*1.3+j*2.4, r = .163+.008*(j%7), w = .042;
      const l = Math.cos(turn), m = Math.sin(turn), y = h*(.43+.57*j/16);
      const foot = f.p(x,28.21,z);
      const left = f.p(x+.45*r*l-w*m,28.21+.64*y,z+.45*r*m+w*l);
      const right = f.p(x+.45*r*l+w*m,28.21+.64*y,z+.45*r*m-w*l);
      const end = f.p(x+r*l,28.21+y,z+r*m);
      q.quad(foot,left,end,right,leaves[(i+j)%5]);
      q.quad(foot,right,end,left,leaves[(i+j+1)%3]);
    }
  }
}

// A polished wall sits behind the canopy edge. The long silver trim,
// recessed second soffit and two rows of lights line up with the drive.
function porteCochere(out: HouseOut,f: Plane,near: boolean) {
  const s = out.solids, h = GRAND.canopy-.72, a = 2.12, b = f.L-2.64, d = -1.32;
  stone(s,f,0,a,h,-.022,near);
  stone(s,f,b,f.L,h,-.022,near);
  f.box(s,a,a+.19,toe,h,d,-.022,granite,9);
  f.box(s,b-.19,b,toe,h,d,-.022,granite,10);
  plate(s,f,a,b,toe,28.14,d,dark);
  plate(s,f,a,b,28.14,h,d,black);
  const x = b-3.16, pier = x-2.18, sign = x-4.82;
  f.box(s,pier-.456,pier+.456,toe,h,d,d+.71,dark,11);
  if (!near) return;
  const q = out.low;
  for (let i=1; i<12; i++) {
    const u = a+(b-a)*i/12;
    if (Math.abs(u-x)>1.33 && Math.abs(u-sign)>1.1) plate(s,f,u-.012,u+.012,28.14,h,d+.022,sill);
  }
  entranceAddress(q,f,sign,d);
  arrivalBed(q,f,a+.31,a+2.98);
  arrivalBed(q,f,x+1.56,b-.24);
  // Return below the inner soffit and a narrow band of transom glass.
  f.box(s,pier+.46,b-.1,31.46,h,d,d+.135,dark,43);
  f.box(s,x-1.40,x+1.4,30.84,31.46,d,d+.027,pool,11);
  for (const u of [x-1.39,x+1.39]) f.box(s,u-.03,u+.03,30.84,31.46,d+.02,d+.083,sill,11);
  // The second entry faces the passenger side. The simulated visitors
  // take the adjacent opening in the short southern return.
  const w = 1.81;
  out.walls.pane(f.p(x-1.34,27.81,d+.03),f.p(x+1.34,27.81,d+.03),
    f.p(x+1.34,30.75,d+.03),f.p(x-1.34,30.75,d+.03),[0,0,2.68,2.94],
    2.68,2.94,785,HALL.stone,PANE.hall,.57,[1.34,w,0]);
  frontRoom(out.walls,f,x-1.34,27.81,d+.03,2.68,2.94,785,HALL.stone,.57,{u:x,w});
  glow(out.glows,f,x,1.17,29.32,d+.15,[1,.94,.83],.86,1.47,.57,0);
  for (const u of [x-1.37,x-w/2,x,x+w/2,x+1.37]) f.box(s,u-.034,u+.034,27.78,30.79,d+.03,d+.105,edge,11);
  f.box(s,x-1.4,x+1.4,30.75,30.84,d,d+.14,rim,43);
  for (const v of [x-.12,x+.12]) f.box(q,v-.018,v+.018,28.47,29.28,d+.104,d+.149,edge,63);
}

function canopy(out: HouseOut,f: Plane,y: number,depth: number,near: boolean,main: boolean) {
  const s = out.solids, a = -.16, b = f.L+.16, front = .43, z = -depth;
  const fascia = y-.42, low = y-.72;
  f.box(s,a,b,fascia,y,z,front,roof,63);
  f.box(s,a,b,low,fascia,z+.18,front-.38,head,47);
  for (const [h,t,c] of [[fascia-.01,fascia+.052,rim],[y-.07,y+.013,edge]] as const) {
    f.box(s,a-.043,b+.043,h,t,front-.08,front+.063,c,59);
    for (const end of [a,b]) f.box(s,end-.043,end+.043,h,t,z,front-.08,c,55);
  }
  // What the downlights throw on the ground: one lamp for every few of them, or the drive lies black under a lit ceiling.
  // (just outside the mapped wall: from within it the house itself would stand in their light)
  for (let n = main ? 4 : 7, i=0; i<n; i++)
    out.street?.lamps.push(...f.p((i+.5)*f.L/n,low-.05,.2),.95,main ? .08 : .05,main ? 4.1 : 4.4);
  if (!near) return;
  const q = out.low;
  for (let i=0; i<6; i++) {
    const h = fascia+.084+i*.041;
    plate(s,f,a,b,h,h+.021,front+.017,sill);
    for (const [u,mask] of [[a-.017,2],[b+.017,1]])
      f.box(q,u-.004,u+.004,h,h+.021,z,front,mask===1 ? rim : sill,mask);
  }
  const count = main ? 19 : 28;
  for (let i=0; i<count; i++) for (const d of main ? [-.35,-1.02] : [-.19]) {
    const u = (i+.5)*f.L/count;
    f.box(q,u-.076,u+.076,low-.017,low,d-.076,d+.076,granite,47);
    f.box(q,u-.046,u+.046,low-.029,low-.017,d-.046,d+.046,warm,47);
  }
  if (main) for (let i=0; i<4; i++)
    glow(out.glows,f,(i+.5)*f.L/4,f.L/8,low-.19,-.42,[1,.93,.78],.89,.27,.55,0);
}

function frame(P: number[],i: number) {
  const a=2*i,b=(a+2)%P.length;
  return new Plane(P[a],P[a+1],P[b],P[b+1],0,Math.hypot(P[a]-P[b],P[a+1]-P[b+1]));
}

export function grandDrive(out: HouseOut,P: number[],near: boolean) {
  const main = frame(P,1), gallery = frame(P,3);
  const high = GRAND.canopy-.72, low = GRAND.gallery-.72;
  face(out,frame(P,0),arrival,high,near,'stone',741);
  porteCochere(out,main,near);
  face(out,frame(P,2),[],high,near,'stone',742);
  face(out,gallery,ramp,low,near,'stone',743);
  face(out,frame(P,4),[],low,near,'stone',745);
  const back = frame(P,5);
  plate(out.solids,back,0,back.L,toe,low,-.022,dark);
  plate(out.solids,back,0,main.L,low,high,-.022,dark);
  back.box(out.solids,0,.056,toe,high,-.022,0,dark,11);
  back.box(out.solids,back.L-.056,back.L,toe,low,-.022,0,dark,11);
  back.box(out.solids,0,main.L,low,high,-.022,0,dark,3);
  canopy(out,main,GRAND.canopy,5.94,near,true);
  canopy(out,gallery,GRAND.gallery,4.84,near,false);
}

export function grandLobby(out: HouseOut,P: number[],near: boolean) {
  for (let i=0; i<P.length/2; i++) {
    const f = frame(P,i);
    if (i===1) face(out,f,east,LOBBY_HEAD,near,'east',751);
    else if (i===2) face(out,f,south,LOBBY_HEAD,near,'south',762);
    else face(out,f,i===9 ? north : [],LOBBY_HEAD,near,'stone',765+i);
  }
}
