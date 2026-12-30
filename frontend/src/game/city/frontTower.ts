// Shinjuku Front Tower, from the public elevations and the measurements
// in docs/realism/front-tower.md. All heights are metres above sea level.
import { CLAD } from './cladding';
import { FRONT, HAS } from './fronts';
import { FRONT_LIGHTS, FRONT_TOWER, frontPoint } from './frontTowerPlan';
import { PANE, frontRoom } from './glazing';
import { type HouseOut, pack565 } from './houses';
import { type Paint, type Solids, STUFF, paint } from './mesh';
import { Plane, glow } from './shops';
import { HALL } from './signs';

const { width: W, depth: D, podium: BASE, roof: ROOF, rim: RIM } = FRONT_TOWER;
const skin = paint('#d7dbd9', STUFF.paint), edge = paint('#b7bfc2', STUFF.metal);
const light = paint('#e0e1dc', STUFF.paint), sill = paint('#8a99a1', STUFF.metal);
const frame = paint('#36434c', STUFF.metal), shade = paint('#23292f', STUFF.metal);
const transom = paint('#557280', STUFF.glass), blue = paint('#263d4a', STUFF.glass);
const stone = paint('#cdcac1', STUFF.stone), joint = paint('#99968e', STUFF.stone);
const tile = paint('#473630', STUFF.tile), grout = paint('#72574d', STUFF.stone);
const letter = paint('#e8e0cf', STUFF.metal), strip = paint('#ded0a8', STUFF.tube);
const roofing = paint('#868988', STUFF.membrane), foil = paint('#2b4359', STUFF.glass);
const green = paint('#54664a', STUFF.leaf), lens = paint('#a02a1c', STUFF.glass);
const GLASS = -.075, OUT = .055, FOOT = 25.2, CUT = .50;

// (s,d) is local to the tower. Looking north from the avenue, s is
// to the right. Every edge runs left to right as viewed from outside.
function line(a: number, d: number, b: number, e: number) {
  const [x,z] = frontPoint(a,d), [u,v] = frontPoint(b,e);
  return new Plane(u,v,x,z,0,Math.hypot(b-a,e-d));
}
function plate(s: Solids, f: Plane, a: number, b: number, y: number, h: number, d: number, c: Paint) {
  s.quad(f.p(a,y,d), f.p(b,y,d), f.p(b,h,d), f.p(a,h,d), c);
}

// The office has two storey pitches, but one continuous grid of
// rooms and reflections. Keep its coordinates continuous across the
// measured levels. The nominal grid is mapped to each physical band.
const levels = [BASE,50.21,97.48,144.75,149.25,176.8,ROOF];
const floors = [0,1,12,23,24,30,31];
const rows = floors.slice(1).map((n,i)=>n-floors[i]);
function panes(o: HouseOut, f: Plane, a: number, b: number, y: number, h: number, d: number,
               seed: number, bays: number, band = -1, dark = '#263f52', offset = 0, length = b-a) {
  const storeys = band<0 ? 1 : floors[floors.length-1];
  const height = band<0 ? h-y : ROOF-BASE, pitch = height/storeys;
  const v0 = band<0 ? 0 : floors[band]*pitch, v1 = band<0 ? height : floors[band+1]*pitch;
  o.walls.panel([f.p(a,y,d),f.p(b,y,d),f.p(b,h,d),f.p(a,h,d)],
    offset,v0,offset+b-a,v1,length,height,
    { front:FRONT.curtain, clad:CLAD.curtain, seed, storeys, ground:pitch, storey:pitch,
      bays, corners:0, gap:7, has:HAS.home, colour:pack565(dark) });
}
function offices(o: HouseOut, f: Plane, seed: number, near: boolean, west = false) {
  const s = o.solids, L = f.L, breaks = west ? [[CUT,15.3],[37.5,L-CUT]] : [[CUT,L-CUT]];
  for (const [a,b] of breaks) {
    for (const [i,n] of rows.entries()) {
      const y = levels[i], h = levels[i+1];
      panes(o,f,a,b,y,h,GLASS,seed,Math.round((L-.8)/1.2),i,'#294359',a-.4,L-.8);
      if (near) for (let k=0; k<n; k++) {
        const t = y + (h-y)*k/n;
        plate(s,f,a,b,t,t+.045,GLASS+.026,sill);
      }
    }
  }
  // The screen at roof level continues behind the thinner upper ends
  // of every other strip. The main strips run all the way to the rim.
  plate(s,f,CUT,L-CUT,ROOF,RIM-.53,GLASS,shade);
  const bays = Math.round((L-2)/3.6);
  for (let i=0; i<=bays; i++) {
    const u = 1+i*3.6, start = i===0, end = i===bays;
    const a = start ? CUT : u-.6, b = end ? L-CUT : u+.6;
    const y = west && u>15.3 && u<37.5 ? ROOF : BASE;
    const h = i%2 ? 176.8 : RIM-.53;
    if (h>y) f.box(s,a,b,y,h,GLASS,OUT,skin,(start ? 9 : end ? 10 : 11) | (i%2 ? 16 : 0));
    if (i%2) f.box(s,u-.12,u+.12,Math.max(h,y),RIM-.53,GLASS,OUT,edge,11);
  }
  // The exposed stair extends beyond the curtain wall on the west.
  if (west) {
    f.box(s,15.3,37.5,BASE,ROOF,GLASS,2.78,frame,27);
    for (const [a,b] of [[15.32,18.12],[34.68,37.48]]) plate(s,f,a,b,BASE,ROOF,2.82,edge);
    for (const [a,b] of [[18.12,22.52],[30.28,34.68]]) {
      if (!near) plate(s,f,a,b,BASE,ROOF,2.83,blue);
      else for (let j=0; j<rows.length; j++) panes(o,f,a,b,levels[j],levels[j+1],2.83,seed+12,4,j);
    }
    for (let i=0; i<=6; i++) {
      const u=22.61+i*1.26;
      f.box(s,u-.066,u+.066,BASE,ROOF,2.78,2.96,sill,11);
    }
    if (near) for (const [i,n] of rows.entries()) for (let j=0; j<n; j++) {
      const h = levels[i] + (levels[i+1]-levels[i])*j/n;
      plate(s,f,15.31,37.49,h,h+.08,2.865,shade);
    }
  }
}

function corners(s: Solids, faces: Plane[], near: boolean) {
  for (const [i,f] of faces.entries()) {
    const g = faces[(i+1)%4];
    const a = f.x(f.L-CUT,OUT), b = f.z(f.L-CUT,OUT), c = g.x(CUT,OUT), d = g.z(CUT,OUT);
    const bevel = new Plane(c,d,a,b,0,Math.hypot(c-a,d-b));
    plate(s,bevel,0,bevel.L,BASE,RIM-.53,0,light);
    if (near) for (const [j,n] of rows.entries()) for (let k=0; k<n; k++) {
      const y = levels[j] + (levels[j+1]-levels[j])*k/n;
      plate(s,bevel,0,bevel.L,y,y+.035,.03,sill);
    }
  }
}

// Three distinct steps around the plant deck. Keep the corners bevelled
// even at distance rather than sending a square roof out over the glass.
function roof(s: Solids, f: Plane, near: boolean) {
  const outline = (i: number, y: number) => {
    const a = i + CUT + OUT, b = W-a, z = -D+a;
    return [[a,-i],[b,-i],[W-i,-a],[W-i,z],[b,i-D],[a,i-D],[i,z],[i,-a]].map(([u,d]) => f.p(u,y,d));
  };
  const band = (a: number, y: number, b: number, h: number, c: Paint) => {
    const p = outline(a,y), q = outline(b,h);
    for (let i=0; i<p.length; i++) {
      const j = (i+1)%p.length;
      s.quad(p[i],p[j],q[j],q[i],c);
    }
  };
  band(-GLASS,RIM-.53,-OUT,RIM-.53,shade);
  band(-OUT,RIM-.53,-OUT,RIM,frame);
  band(-OUT,RIM,.97,RIM,edge);
  band(.97,RIM,.97,185.9,frame);
  band(.97,185.9,4.16,185.9,roofing);
  band(4.16,185.9,4.16,ROOF,sill);
  const p = outline(4.16,ROOF), centre = f.p(W/2,ROOF,-D/2);
  for (let k=0; k<p.length; k++) s.tri(p[k],p[(k+1)%p.length],centre,roofing);

  // The stair head west of centre stands higher than the rim.
  f.box(s,5.75,17.73,ROOF,190.77,-33.84,-18.4,skin,31);
  f.box(s,17.73,25.5,ROOF,187.16,-33.84,-24.5,sill,29);
  const mast = (u: number, d: number, h: number) => {
    const [x,z] = frontPoint(u,d);
    s.tube(x,z,190.77,191.5,.26,.26,8,frame);
    s.tube(x,z,191.5,h,.088,.031,6,edge);
  };
  mast(6.55,-22.3,199.02);
  mast(8.27,-20.56,197.84);
  if (!near) return;
  for (const u of [7.5,11.7,15.92]) {
    f.box(s,u-1.53,u+1.53,183.3,189.91,-18.4,-18.21,frame,27);
    for (let k=0; k<15; k++) {
      const y = 183.41+k*.432;
      f.box(s,u-1.48,u+1.48,y,y+.086,-18.2,-18.12,sill,56);
    }
  }
  for (const [a,b,d] of [[5.16,31.5,-8.9],[5.16,31.5,-44.6],[26.82,39.5,-24.4],[26.82,39.5,-31.4]]) {
    f.box(s,a,b,ROOF,185.46,d-1.92,d+1.92,sill,31);
    const n = Math.floor((b-a)/3.68);
    for (let j=0; j<n; j++) {
      const u = a+(b-a)*(j+.5)/n;
      f.box(s,u-1.72,u+1.72,185.46,185.97,d-1.72,d+1.72,skin,31);
      const first = s.count;
      for (const [x,z] of [[0,0],[1,0],[1,1],[0,1]])
        s.vertex(...f.p(u+3.22*(x-.5),186.01,d-3.22*(z-.5)),0,1,0,[x,z,0,STUFF.fan]);
      s.index.push3(first,first+1,first+2);
      s.index.push3(first,first+2,first+3);
    }
  }
  for (const d of [-38.7,-13.7]) {
    f.box(s,6.29,20.62,ROOF,182.45,d-.74,d+.74,edge,31);
    for (let k=0; k<=9; k++) f.box(s,6.33+k*1.43,7.72+k*1.43,182.45,182.56,d-.69,d+.69,foil,31);
  }
}

function lights(s: Solids, f: Plane, near: boolean) {
  for (const { s:u,d,x,y,z,top } of FRONT_LIGHTS) {
    if (top) {
      f.box(s,u-.2,u+.2,RIM,RIM+.24,d-.2,d+.2,shade,31);
      s.tube(x,z,RIM+.24,y-.095,.087,.087,8,sill);
    } else {
      const i = u<W/2 ? 1 : -1;
      f.box(s,u-.135+i*.12,u+.135+i*.12,y-.22,y-.09,d-.135-i*.12,d+.135-i*.12,frame,63);
    }
    if (near) s.tube(x,z,y-.095,y+.095,.089,.08,8,lens);
  }
}

// The lower glass is backed by the city's room geometry at street
// distance. Keep the first mullion on either side of each pair of doors.
function portal(o: HouseOut, f: Plane, a: number, b: number, y: number, h: number, d: number,
                seed: number, room: number, near: boolean) {
  const s = o.solids, u = (a+b)/2, w = 2.25;
  plate(s,f,a,b,FOOT,y,d,frame);
  if (!near) return plate(s,f,a,b,y,h,d,blue);
  o.walls.pane(f.p(a,y,d),f.p(b,y,d),f.p(b,h,d),f.p(a,h,d),[0,0,b-a,h-y],
    b-a,h-y,seed,room,PANE.hall,.66,[u-a,w,0]);
  frontRoom(o.walls,f,a,y,d,b-a,h-y,seed,room,.66,{ u,w });
  glow(o.glows,f,u,(b-a)/2,(y+h)/2,d+.08,[.98,.95,.86],1.36,(h-y)/2,.66,0);
  for (const v of [a+.045,u-w/2,u,u+w/2,b-.045])
    f.box(s,v-.039,v+.039,y,h,d,d+.085,edge,11);
  for (const v of [y,y+2.42,h-.076]) f.box(s,a,b,v,v+.076,d,d+.095,frame,56);
  for (const v of [u-.13,u+.13]) {
    f.box(s,v-.021,v+.021,y+.64,y+1.36,d+.12,d+.16,letter,63);
    for (const t of [y+.66,y+1.29]) f.box(s,v-.018,v+.018,t,t+.042,d,d+.12,edge,11);
  }
  f.box(s,u-1.38,u+1.38,y+2.49,y+2.62,d+.095,d+.24,shade,59);
  plate(s,f,u-.85,u+.85,y+2.515,y+2.565,d+.253,strip);
}

// The survey puts the two masonry faces at s=45.26 and s=−.04,
// with the north wall at d=−76.73. Keep the lower walls inset.
const HEAD = 44.78, LOW = 31.6, BACK = 31.24, OPEN = 14.6, EAST = .065, WEST = .04, REAR = 76.73, WALL = 76.17;
function column(s: Solids, f: Plane, u: number, d: number, near: boolean) {
  const a = u-.79, b = u+.79;
  f.box(s,a,b,FOOT,HEAD,d-1.63,d,stone,15);
  if (!near) return;
  for (let i=0; i<14; i++) {
    const t = HEAD-(i+1)*1.18;
    plate(s,f,a,b,t,t+.019,d+.012,joint);
  }
  plate(s,f,u-.01,u+.01,27.12,HEAD,d+.023,joint);
  for (const v of [a+.027,b-.027]) plate(s,f,v-.014,v+.014,27.12,HEAD,d+.018,skin);
}

// The atrium is a single space. A room picture would stretch the
// furniture over thirteen metres. Hang five rows of glass instead,
// with a short outside clip at every joint.
const atriumGlass = ['#1a2d37','#1e333f','#223744','#263f4e','#2d4656'].map(h=>paint(h,STUFF.glass));
function transoms(s: Solids, f: Plane, a: number, b: number, d: number, count: number, near: boolean) {
  if (!near) return plate(s,f,a,b,LOW,HEAD,d,blue);
  const pitch = (HEAD-LOW)/5;
  for (const [i,c] of atriumGlass.entries()) {
    const t=LOW+i*pitch;
    plate(s,f,a,b,t,t+pitch,d,c);
    if (i) plate(s,f,a,b,t,t+.038,d+.041,frame);
  }
  for (let j=1; j<count; j++) {
    const u=a+(b-a)*j/count;
    f.box(s,u-.045,u+.045,LOW,HEAD,d,d+.22,shade,11);
    for (let k=1; k<5; k++) {
      const t=LOW+k*pitch;
      f.box(s,u-.18,u+.18,t-.063,t+.063,d+.22,d+.265,sill,59);
    }
  }
}

// A three-storey glass wall opens onto the avenue behind seven large
// stone piers. The ground slopes up from the apartment to the east.
function lobby(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, depth = -2.18;
  for (let i=0; i<7; i++) column(s,f,1+i*7.2,-.34,near);
  for (let i=0; i<6; i++) {
    const a = 1+i*7.2, b = a+7.2;
    // The Kanda River side falls away. Sample the game's actual street
    // surface here so the lower rail at each door meets the paving.
    const y = [27.34,27.43,27.54,27.67,27.82,27.96][i];
    if (i===2 || i===4) portal(o,f,a,b,y,LOW,depth,819+i,HALL.entry,near);
    else {
      plate(s,f,a,b,FOOT,y,depth,frame);
      panes(o,f,a,b,y,LOW,depth,811+i,5);
    }
    transoms(s,f,a,b,depth,5,near);
    if (!near) continue;
    f.box(s,a,b,y-.62,y+.04,depth,-.75,stone,24);
    f.box(s,a,b,LOW-.17,LOW+.03,depth,-1.62,frame,56);
    f.box(s,a+1.64,b-1.64,LOW-.21,LOW-.17,-1.85,-1.69,strip,40);
    f.box(s,a+.84,b-.84,HEAD-.22,HEAD,depth,-.52,shade,43);
    f.box(s,a+1.02,b-1.02,HEAD-.257,HEAD-.22,-1.18,-1.11,strip,40);
  }
  // The glass turns the corners behind the end piers.
  for (const [a,side] of [[1,-1],[W-1,1]]) {
    const g = side<0 ? line(a,-OPEN,a,depth) : line(a,depth,a,-OPEN);
    const base = side<0 ? 27.25 : 27.96;
    plate(s,g,0,g.L,FOOT,base,0,frame);
    panes(o,g,0,g.L,base,LOW,0,side+716,8);
    transoms(s,g,0,g.L,0,8,near);
    if (near) for (let i=1; i<8; i++) {
      const u=g.L*i/8;
      g.box(s,u-.046,u+.046,base,LOW,0,.15,frame,11);
    }
  }
  for (const u of [1,W-1]) column(s,f,u,-7.33,near);
}

// The long brown wall contains two continuous horizontal openings.
// Glass and metal are recessed behind the outer reveals.
function ribbon(o: HouseOut, f: Plane, a: number, b: number, y: number, h: number, d: number,
                seed: number, near: boolean) {
  const s = o.solids, n = Math.round((b-a)/1.8);
  panes(o,f,a,b,y,h,d-.19,seed,n,-1,'#2b3536');
  // Inward returns, looking into the recess.
  s.quad(f.p(a,y,d),f.p(a,y,d-.19),f.p(a,h,d-.19),f.p(a,h,d),tile);
  s.quad(f.p(b,y,d-.19),f.p(b,y,d),f.p(b,h,d),f.p(b,h,d-.19),tile);
  s.quad(f.p(a,y,d),f.p(b,y,d),f.p(b,y,d-.19),f.p(a,y,d-.19),edge);
  s.quad(f.p(a,h,d-.19),f.p(b,h,d-.19),f.p(b,h,d),f.p(a,h,d),shade);
  if (!near) return;
  for (let k=1; k<n; k++) {
    const u=a+(b-a)*k/n;
    f.box(s,u-.032,u+.032,y,h,d-.19,d-.1,sill,11);
  }
  if (h-y>1.5) {
    f.box(s,a,b,y+.98,y+1.04,d-.19,d-.08,edge,56);
    plate(s,f,a,b,y+.22,y+.26,d-.14,transom);
  }
}

function retail(o: HouseOut, f: Plane, a: number, b: number, h: number, d: number, near: boolean, low = LOW) {
  const s = o.solids, bands = [[low,33.9],[35.94,39.5],[40.61,h]];
  for (const [lo,hi] of bands) {
    plate(s,f,a,b,lo,hi,d,tile);
    if (near) for (let y=lo+.52; y<hi-.04; y+=.52) plate(s,f,a,b,y,y+.014,d+.018,grout);
  }
  for (const [lo,hi] of [[33.9,35.94],[39.5,40.61]]) {
    plate(s,f,a,a+3,lo,hi,d,tile);
    plate(s,f,b-2.1,b,lo,hi,d,tile);
    const middle = a + (b-a)*.61;
    ribbon(o,f,a+3,middle,lo,hi,d,2118+Math.round(lo+a),near);
    plate(s,f,middle,middle+1.82,lo,hi,d,tile);
    ribbon(o,f,middle+1.82,b-2.1,lo,hi,d,1823+Math.round(lo+a),near);
  }
  if (!near) return;
  const n = Math.max(1,Math.round((b-a)/7.2));
  for (let k=1; k<n; k++) {
    const u=a+(b-a)*k/n;
    for (const [lo,hi] of bands) plate(s,f,u-.017,u+.017,lo,hi,d+.029,grout);
  }
}

// Set the service side back at eye level, including where the road
// descends. Do not sink the surrounding pavement or add a ramp to it.
function eastSide(o: HouseOut, near: boolean) {
  const s = o.solids, f = line(W,0,W,-REAR), a = OPEN;
  const d = EAST, back = -.98;
  retail(o,f,a,D,HEAD,d,near);
  retail(o,f,D,REAR,44.38,d,near);
  f.box(s,a,REAR,LOW-.19,LOW,back,d+.08,edge,43);
  f.box(s,a,a+.04,LOW,HEAD,-1,d,tile,2);
  for (const [l,r] of [[a,17.1],[22.5,35.2],[40.6,WALL]]) {
    plate(s,f,l,r,FOOT,LOW-.19,back,shade);
    if (near) {
      const n = Math.ceil((r-l)/3);
      for (let k=0; k<n; k++) {
        const u=l+(r-l)*(k+.5)/n;
        plate(s,f,u-.98,u+.98,28.16,30.71,back+.05,blue);
        f.box(s,u-.034,u+.034,28.16,30.71,back+.05,back+.128,frame,11);
        plate(s,f,u-.98,u+.98,30.72,30.78,back+.08,strip);
      }
    }
  }
  portal(o,f,17.1,22.5,27.84,LOW-.19,back,872,HALL.stone,near);
  portal(o,f,35.2,40.6,27.51,LOW-.19,back,873,HALL.clinic,near);
  for (const u of [16.49,23.11,29.79,34.59,41.21,48.7,55.9,63.1,70.3,75.6])
    f.box(s,u-.41,u+.41,FOOT,LOW-.19,back,-.33,stone,11);
  // Return the outer edge of the cladding behind the entrance canopy.
  f.box(s,a,a+.01,FOOT,LOW-.19,-1,back,stone,2);
}

function westSide(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, west = line(0,-REAR,0,-OPEN), back = -.92;
  plate(s,west,REAR-WALL,west.L,FOOT,BACK-.19,back,shade);
  west.box(s,0,west.L,BACK-.19,BACK,back,WEST+.08,edge,43);
  f.box(s,.92,1,FOOT,BACK,-OPEN-.01,-OPEN,frame,8);
  for (let i=0; i<6; i++) {
    const t=2+7.2*i;
    west.box(s,t-.43,t+.43,FOOT,BACK-.19,back,-.79,stone,11);
  }
  retail(o,west,0,REAR-D,44.38,WEST,near,BACK);
  retail(o,west,REAR-D,REAR-37.5,HEAD,WEST,near,BACK);
  // The contact outline narrows below the projecting lift shaft.
  west.box(s,REAR-36.4,REAR-14.95,FOOT,BACK,back,2.23,frame,11);
  west.box(s,REAR-37.5,west.L,BACK,HEAD,back,2.78,frame,43);
  west.box(s,REAR-37.5,west.L,HEAD,BASE,.45,2.78,frame,11);
  west.box(s,REAR-15.3,west.L,HEAD,BASE,.45,2.78,sill,16);
  if (near) for (let i=0; i<9; i++) {
    const u=REAR-35.75+i*2.47;
    west.box(s,u-.048,u+.048,26.4,BACK,2.23,2.31,sill,11);
    west.box(s,u-.048,u+.048,BACK,HEAD,2.78,2.86,sill,11);
  }
  const rear = line(W+EAST,-REAR,-WEST,-REAR), a = EAST+.98, b = rear.L-WEST-.92;
  // The kerb descends towards the north-west. The horizontal edge
  // around the back sits 36 cm below the one above the east doors.
  plate(s,rear,0,a,LOW,44.38,0,tile);
  plate(s,rear,a,rear.L,BACK,44.38,0,tile);
  plate(s,rear,a,b,FOOT,BACK-.19,WALL-REAR,shade);
  rear.box(s,a,b,BACK-.19,BACK,WALL-REAR,0,edge,42);
  rear.box(s,a,a+.01,BACK,LOW-.19,WALL-REAR,0,tile,2);
  if (near) for (let i=0; i<5; i++) {
    const u=5.2+i*8.62;
    rear.box(s,u-2.85,u+2.85,33.8,41.06,0,.12,frame,59);
    for (let k=0; k<14; k++) {
      const y=34.05+.485*k;
      rear.box(s,u-2.73,u+2.73,y,y+.085,.12,.23,sill,56);
    }
  }
}

function podium(s: Solids, f: Plane, near: boolean) {
  // The overhang is outside the ground survey, its columns stay inside.
  f.box(s,-.45,W+.45,HEAD,BASE,-D-.2,.45,frame,63);
  f.box(s,-.45,W+.45,BASE-.14,BASE,-D-.2,.48,edge,8);
  f.box(s,-WEST,W+EAST,44.05,44.38,-REAR,-D,roofing,48);
  f.box(s,-WEST,W+EAST,44.38,HEAD,-D,-D+.01,frame,4);
  for (const u of [.14-WEST,W+EAST-.14]) f.box(s,u-.14,u+.14,44.38,45.09,-REAR,-D-.2,edge,31);
  f.box(s,.28-WEST,W+EAST-.28,44.38,45.09,-REAR,-REAR+.25,edge,28);
  if (!near) return;
  for (let j=0; j<3; j++) {
    const d = -58.2-6.14*j;
    f.box(s,5.8,31.6,44.38,45.36,d-2.2,d+2.2,sill,31);
    for (let k=0; k<12; k++) {
      const a=6.03+2.11*k;
      f.box(s,a,a+2.04,45.36,45.48,d-2.06,d+2.06,foil,31);
    }
  }
  for (const u of [2.62,40.98]) {
    f.box(s,u-.28,u+.28,44.38,47.3,-73.5,-54.6,green,31);
    for (let i=0; i<15; i++) {
      const d = -54.74-1.325*i;
      f.box(s,u-.36,u+.36,44.38,47.32,d-.046,d+.046,shade,31);
    }
  }
}

export function addFrontTower(o: HouseOut, near: boolean) {
  const s = o.solids, south = line(0,0,W,0);
  const faces = [south,line(W,0,W,-D),line(W,-D,0,-D),line(0,-D,0,0)];
  for (const [i,f] of faces.entries()) offices(o,f,1139+113*i,near,i===3);
  corners(s,faces,near);
  roof(s,south,near);
  lights(s,south,near);
  podium(s,south,near);
  lobby(o,south,near);
  eastSide(o,near);
  westSide(o,south,near);
}
