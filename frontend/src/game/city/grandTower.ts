// The long office floors run north to south, beside an opaque western
// service core and above the glass lobby. Dimensions and elevations in
// metres, from the photo and height survey in docs/realism/grand-tower.md.
import { CLAD } from './cladding';
import { FRONT, HAS } from './fronts';
import { grandDrive, grandLobby, LOBBY_HEAD } from './grandLobby';
import { GRAND, GRAND_LIGHTS, GRAND_MASTS, grandPoint } from './grandTowerPlan';
import { type HouseOut, pack565 } from './houses';
import { type Paint, type Solids, STUFF, paint } from './mesh';
import { Plane } from './shops';

const { south:S, north:N, east:E, west:W, head:H, lobby:BASE, roof:ROOF, rim:RIM, tip:TIP, core:CORE, crown:CROWN } = GRAND;
const stone = paint('#2b2c31',STUFF.stone), deep = paint('#171e25',STUFF.metal);
const cladding = paint('#40444b',STUFF.metal), silver = paint('#b1bac0',STUFF.metal);
const fins = paint('#293947',STUFF.metal), sill = paint('#748797',STUFF.metal);
const shade = paint('#151b23',STUFF.metal), blade = paint('#383d45',STUFF.paint);
const blue = paint('#376082',STUFF.glass), glass = paint('#233e55',STUFF.glass);
const pale = paint('#94a8b1',STUFF.glass), screen = paint('#526372',STUFF.metal);
const deck = paint('#8c9191',STUFF.membrane), white = paint('#c7cacc',STUFF.paint);
const lens = paint('#a0271a',STUFF.glass), red = paint('#a44636',STUFF.paint);

// The same twelve corners as the pack's lower ring, on the orthogonal
// axes of the upper floors. Tie the two together above the entrance.
const outline = [[0,N],[E,N],[E,S],[0,S],[0,3.38],[-10.62,3.38],[-10.62,10.92],
  [W,10.92],[W,105.66],[-12.04,105.66],[-12.04,H],[0,H]];
const FIRST = 34.12;

function side(m: number,n: number,a: number,b: number) {
  const [x,z] = grandPoint(m,n), [u,v] = grandPoint(a,b);
  return new Plane(u,v,x,z,0,Math.hypot(a-m,b-n));
}
function face(i: number) {
  const [a,b] = outline[i], [m,n] = outline[(i+1)%outline.length];
  return side(m,n,a,b);
}
function plate(s: Solids,f: Plane,a: number,b: number,y: number,h: number,d: number,c: Paint) {
  s.quad(f.p(a,y,d),f.p(b,y,d),f.p(b,h,d),f.p(a,h,d),c);
}

// One continuous room grid through the three floor pitches and the
// taller sky lobby. The short sides have a slightly higher transom.
const levels = [BASE,71.87,163.836,170.03,206.825,ROOF], floors = [0,5,25,26,34,35];
function offices(out: HouseOut,f: Plane,near: boolean,east: boolean,seed: number) {
  const s = out.solids, L = f.L, count = floors[floors.length-1];
  const total = ROOF-BASE, pitch = total/count;
  const bays = east ? 71 : 18, d = east ? -.40 : 0, e = east ? .18 : .041;
  for (let i=0; i<levels.length-1; i++) {
    const y = levels[i], h = levels[i+1], n = floors[i+1]-floors[i];
    out.walls.panel([f.p(0,y,d),f.p(L,y,d),f.p(L,h,d),f.p(0,h,d)],
      0,floors[i]*pitch,L,floors[i+1]*pitch,L,total,
      { front:FRONT.curtain,clad:CLAD.curtain,seed,storeys:count,ground:pitch,storey:pitch,
        bays,corners:0,gap:7,has:HAS.home,colour:pack565(east ? '#2b506a' : '#203952') });
    for (let k=0; k<n; k++) {
      const t = y+(h-y)*k/n+(east ? 0 : .162);
      if (east) {
        f.box(s,0,L,t,t+.31,d,e,deep,56);
        f.box(s,0,L,t,t+1.02,d,e,deep,3);
        plate(s,f,0,L,t+.31,t+1.02,e-.017,blue);
        if (near) {
          plate(s,f,0,L,t+.105,t+.219,e+.019,pale);
          f.box(s,0,L,t+1.02,t+1.081,d,e,sill,56);
        }
      } else if (near || i===2) plate(s,f,0,L,t,t+(i===2 ? .184 : .054),e,blade);
    }
  }
  plate(s,f,0,L,ROOF,RIM,d,screen);
  if (near) for (let i=0; i<bays; i++) {
    const a = L*(i+.5)/bays;
    plate(s,f,a-.064,a+.064,ROOF,RIM,d+.028,sill);
  }
  if (!east) return;
  // The end cheeks return to the short sides, closing the 40 cm reveal.
  for (const u of [0,L]) f.box(s,u===0 ? -.02 : L-.14,u===0 ? .14 : L+.02,BASE,RIM,d,0,fins,11);
  for (let i=0; i<14; i++) {
    const a = 4.647 + 7.2*i - S;
    f.box(s,a-.686,a+.686,FIRST,TIP,d,.431,deep,63);
    if (near) {
      for (const u of [a-.591,a+.591]) f.box(s,u-.051,u+.051,FIRST,TIP,.431,.522,sill,59);
      for (let j=0; j<16; j++) {
        const y = FIRST+(j+1)*(TIP-FIRST)/17;
        plate(s,f,a-.54,a+.54,y,y+.027,.45,cladding);
      }
    }
  }
}

function hall(s: Solids,f: Plane,near: boolean,east: boolean) {
  const L = f.L, d = east ? -.4 : 0;
  plate(s,f,0,L,FIRST,BASE,d,glass);
  const count = east ? 71 : 18;
  for (let i=0; i<=count; i++) {
    const u = (L-.086)*i/count+.043;
    if (near) f.box(s,u-.043,u+.043,FIRST,BASE,d,d+.162,fins,11);
    else plate(s,f,u-.043,u+.043,FIRST,BASE,d+.047,deep);
  }
  for (const y of [35.69,37.71,39.4,41.29,43.23])
    f.box(s,0,L,y,y+.086,d,d+.17,cladding,56);
  if (east) {
    for (let j=0; j<10; j++) {
      const y = 44.63+j*.314;
      f.box(s,0,L,y,y+.145,d,d+.58,blade,56);
    }
    for (const u of [0,L]) f.box(s,u===0 ? -.02 : L-.14,u===0 ? .14 : L+.02,FIRST,BASE,d,0,fins,11);
    f.box(s,.14,L-.14,FIRST,FIRST+.34,d,0,cladding,56);
  } else {
    plate(s,f,0,L,44.61,BASE,.027,blue);
    for (let j=0; j<3; j++) plate(s,f,0,L,44.63+j*1.32,44.7+j*1.32,.183,sill);
  }
}

// The service side is largely black. A vertical glass lift shaft stands
// in front of it between n = 34 and 54, with fins turned toward the sun.
function equipment(out: HouseOut,near: boolean) {
  const s = out.solids;
  for (let i=3; i<outline.length; i++) {
    const f = face(i), h = i===3 ? RIM : i===11 ? ROOF : CORE;
    plate(s,f,0,f.L,FIRST,h,0,stone);
    if (i===7) continue;
    for (const y of [44.78,71.87,117.84,163.836,170.03,206.825,215.3])
      plate(s,f,0,f.L,y,y+.096,.046,cladding);
    if (!near) continue;
    for (let j=0; j<78; j++) {
      const y = FIRST+(j+1)*2.28;
      plate(s,f,0,f.L,y,y+.019,.019,sill);
    }
  }
  const f = face(7), a = 51.32, b = 71.5;
  for (const [l,r] of [[0,9.9],[77.63,f.L]]) {
    plate(s,f,l,r,FIRST,CORE,.079,shade);
    const n = near ? 188 : 56;
    for (let i=0; i<n; i++) {
      const y = FIRST + (CORE-FIRST)*i/n;
      if (near && y<75) {
        for (let k=0; k<3; k++) f.box(s,l,r,y+.33*k,y+.33*k+.164,.09,.41,blade,59);
      } else plate(s,f,l,r,y,y+(near ? .49 : 1.27),.312,cladding);
    }
  }
  for (const [l,r,count] of [[9.9,a,69],[b,77.63,11]]) {
    plate(s,f,l,r,FIRST,CORE,.078,deep);
    for (let i=0; i<count; i++) {
      const u = l+(r-l)*(i+.5)/count;
      if (near) f.box(s,u-.072,u+.072,FIRST,CORE,.075,.32,fins,59);
      plate(s,f,u-.045,u+.045,FIRST,CORE,.34,silver);
    }
  }
  f.box(s,a,b,FIRST,CORE,0,1.39,glass,59);
  for (let i=0; i<=16; i++) {
    const u = a+.079+(b-a-.158)*i/16;
    f.box(s,u-.069,u+.069,FIRST,CORE,1.39,1.57,fins,11);
    plate(s,f,u-.032,u+.032,FIRST,CORE,1.59,silver);
  }
  for (let i=0; i<levels.length-1; i++) {
    const n = floors[i+1]-floors[i];
    for (let k=0; k<n; k++) {
      const y = levels[i]+(levels[i+1]-levels[i])*k/n;
      plate(s,f,a,b,y,y+.093,1.432,i===2 ? silver : sill);
    }
  }
}

// Horizontal plant terraces on the eastern roof, with the taller
// service core and two uncovered strips along its western edge.
function roof(s: Solids,f: Plane,near: boolean) {
  // North is negative depth on the south elevation.
  const box = (a: number,b: number,l: number,r: number,y: number,h: number,c: Paint,mask=31) =>
    f.box(s,a,b,y,h,S-r,S-l,c,mask);
  box(0,E,S,N,ROOF-.1,ROOF,deck,16);
  box(0,E,S,S+.89,ROOF,RIM,screen,20);
  box(0,E,N-.89,N,ROOF,RIM,screen,24);
  box(E-.89,E,S+.89,N-.89,ROOF,RIM,screen,18);
  // Core roof steps down between the two plant rooms. Its high side
  // walls continue behind the office floors and the projecting shaft.
  box(-10.62,0,3.38,10.92,CORE-.05,CORE,deck,16);
  box(W,-11.87,10.92,105.66,CORE,CROWN,stone);
  box(-11.87,0,10.92,34.58,CORE-.05,CORE,deck,16);
  box(-11.87,0,86.2,105.66,CORE-.05,CORE,deck,16);
  box(-12.04,0,105.66,H,CORE-.05,CORE,deck,16);
  box(-.68,0,3.38,H,ROOF,CORE,stone,1);
  box(-.68,0,34.58,86.2,216.13,CORE,stone,18);
  box(-11.87,-.68,34.58,86.2,216,216.13,deck,16);
  box(-11.87,-.68,34.4,34.58,216.13,CORE,stone,4);
  box(-11.87,-.68,86.2,86.32,216.13,CORE,stone,8);
  box(-11.87,-11.78,34.58,86.2,216.13,CORE,stone,1);
  box(-10.83,-1.52,39.93,85.84,216.13,218.43,screen);
  box(-9.95,-2.91,45.73,85.77,218.43,220.089,cladding);
  box(-11.87,-1.39,86.2,105.66,CORE,CROWN-.65,cladding,29);
  box(-10.62,-1.39,3.38,10.92,CORE,CROWN-.71,cladding);
  box(-12.04,-.68,105.66,H,CORE,CROWN-1.31,stone);
  // The taller eastern rows are stepped. Keep the machinery visible
  // both in the neighbouring building's glass and from above.
  box(.68,22.42,1.49,11.06,ROOF,216.13,screen);
  box(.68,22.42,91.7,99.86,ROOF,216.13,screen);
  box(1.09,3.64,12.3,90.48,ROOF,213.95,screen);
  box(20.79,23.41,12.3,90.48,ROOF,215.97,screen);
  box(4.89,19.92,42.01,51.62,ROOF,213.95,screen);
  box(8.59,19.92,53.73,70.19,ROOF,216.13,screen);
  box(4.46,19.92,71.78,89.87,ROOF,218.43,screen);
  if (!near) return;
  // Roof exhausts and narrow pipes, without an extra material.
  for (const m of [6.56,10.4,14.24,18.08]) for (const n of [77.6,81.62,85.64]) {
    box(m-1.81,m+1.81,n-1.82,n+1.82,218.43,218.62,cladding);
    const j = s.count;
    for (const [a,b] of [[0,0],[1,0],[1,1],[0,1]])
      s.vertex(...f.p(m+(a-.5)*3.34,218.66,S-n-(b-.5)*3.34),0,1,0,[a,b,0,STUFF.fan]);
    s.index.push3(j,j+1,j+2);
    s.index.push3(j,j+2,j+3);
  }
  for (const n of [13.8,18.6,23.4,28.2,33]) {
    box(5.23,18.62,n-.76,n+.76,ROOF,212.03,sill);
    for (let i=0; i<8; i++) box(5.35+i*1.654,6.93+i*1.654,n-.68,n+.68,212.03,212.1,blue);
  }
}

function equipmentLights(s: Solids,f: Plane,near: boolean) {
  for (const { m,n,x,y,z } of GRAND_LIGHTS) {
    if (y>RIM) {
      const h = m<0 ? CROWN : RIM;
      f.box(s,m-.24,m+.24,h,h+.21,S-n-.24,S-n+.24,cladding,31);
      s.tube(x,z,h+.21,y-.08,.105,.074,8,silver);
    } else {
      const u = m>0 ? -.21 : .21;
      f.box(s,m+u-.168,m+u+.168,y-.245,y-.092,S-n+u-.168,S-n+u+.168,fins,63);
    }
    if (near) s.tube(x,z,y-.092,y+.072,.074,.07,8,lens);
  }
  for (const { x,z,y0,y1 } of GRAND_MASTS) {
    s.tube(x,z,y0,y0+1.27,.37,.29,8,cladding);
    const foot = y0+1.27;
    for (let i=0; i<5; i++) {
      const v = (y1-foot-.095)/5;
      s.tube(x,z,foot+i*v,foot+(i+1)*v,.23-.036*i,.23-.036*(i+1),6,i%2 ? white : red);
    }
    s.tube(x,z,y1-.095,y1,.081,.067,8,lens);
  }
}

export function addGrandTower(out: HouseOut,lot: 'tower' | 'drive',P: number[],near: boolean) {
  if (lot==='drive') return grandDrive(out,P,near);
  grandLobby(out,P,near);
  const s = out.solids;
  for (let i=0; i<outline.length; i++) {
    const j=(i+1)%outline.length, f=face(i);
    s.quad([P[j*2],LOBBY_HEAD,P[2*j+1]],[P[2*i],LOBBY_HEAD,P[2*i+1]],
      f.p(f.L,FIRST,0),f.p(0,FIRST,0),cladding);
    if (i<3) {
      hall(s,f,near,i===1);
      offices(out,f,near,i===1,705+i);
    }
  }
  equipment(out,near);
  roof(s,face(2),near);
  equipmentLights(s,face(2),near);
}
