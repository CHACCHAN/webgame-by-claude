// Two different balcony sections on Ome-kaido. The surveyed outline
// follows the slab edges. Bring the inhabited walls *inside* them.
// Dimensions, source and approximation limits: docs/realism/naruko-front.
import { CLAD } from './cladding';
import { FRONT, HAS } from './fronts';
import { frontRoom, PANE } from './glazing';
import { pack565, type HouseOut } from './houses';
import { hash, paint, STUFF, type Paint, type Solids } from './mesh';
import { NARUKO_LIGHTS, NARUKO_TOP } from './narukoFrontPlan';
import { HALL } from './signs';
import { glow, Plane } from './shops';

const white = paint('#f1f1ed', STUFF.paint), joint = paint('#929897', STUFF.metal);
const pearl = paint('#deded8', STUFF.metal), aluminium = paint('#bfc4c2', STUFF.metal);
const glass = paint('#87b4bc', STUFF.glass), edge = paint('#afd0d3', STUFF.glass);
const dark = paint('#34393b', STUFF.paint), vent = paint('#1e272b', STUFF.metal);
const tile = paint('#bcb7a8', STUFF.tile), granite = paint('#c5c3bb', STUFF.stone);
const paving = paint('#dbdad4', STUFF.concrete), grout = paint('#908577', STUFF.concrete);
const membrane = paint('#9a9f9e', STUFF.membrane), green = paint('#657054', STUFF.leaf);
const sedum = ['#5b6544','#657756','#808966','#777952','#646449'].map(c => paint(c, STUFF.leaf));
const solar = paint('#293c54', STUFF.glass), beacon = paint('#a92319', STUFF.metal);
const jade = paint('#508488', STUFF.glass), shade = paint('#203737', STUFF.glass);
const spill = paint('#302c23', STUFF.board), bulb = paint('#c4ac83', STUFF.tube);
const stone = ['#a0947d','#ac9a80','#b4a58b','#b6aa93','#afa085'].map(c => paint(c, STUFF.stone));

const FOOT = 23.7, DEPTH = 2.1, FIRST = 30.5, PITCH = 3.096;
// Floor 19 and the penthouse don't follow the mean pitch.
const floor = (k: number) => k === 18 ? 86.38 : k === 17 ? 83.11 : FIRST + k * PITCH;

function face(s: Solids, f: Plane, a: number, b: number, y: number, h: number, d: number, c: Paint) {
  s.quad(f.p(a, y, d), f.p(b, y, d), f.p(b, h, d), f.p(a, h, d), c);
}

// All four faces use the same grid of storeys, including the cutbacks.
// The ordinary flat windows keep their rooms, shutters and night lighting.
function rooms(o: HouseOut, f: Plane, a: number, b: number, y: number, h: number, d: number, bays: number) {
  const seed = Math.round(53*f.bx + 68*f.bz + a*101) & 4095;
  o.walls.add(f.x(b, d), f.z(b, d), f.x(a, d), f.z(a, d), y, h, h, FIRST - 3.6, 0, b-a,
    { front: FRONT.flats, seed, bays, storeys: 20, ground: 3.6, storey: PITCH,
      has: HAS.balcony, colour: pack565('#4e5151'), age: 0, eaves: true });
}

// The fine vertical grille used to beat against the pixel grid from
// across the avenue. Use the city's rail with its own levels of detail.
// The distant panel and the cheaper views use filtered 10 cm ribs.
function rail(o: HouseOut, f: Plane, a: number, b: number, k: number, detail: number, grille: boolean) {
  const s = o.solids, y = floor(k), h = y + (grille ? 1.12 : 1.10);
  if (grille) {
    const n = Math.round((b-a)/.8), span = (b-a)/n;
    if (detail && o.relief) {
      for (let i=0; i<n; i++) o.relief.on(f, 'rail', a+(i+.5)*span, y, -.074, { sx: span, tint:'#fafbf8' });
    }
    const d = -.13, seed = 641 + k;
    o.walls.add(f.x(b,d), f.z(b,d), f.x(a,d), f.z(a,d), y, h, h, y, 0, b-a,
      { front: FRONT.blank, seed, bays:n, storeys:0, ground:1.12, storey:PITCH, has:0, clad:CLAD.rib, under:CLAD.rib,
        colour: pack565(detail && o.relief ? '#9ca09e' : '#c3c6c3'), age:0, eaves:true });
    if (detail && !o.relief) for (let i=1; i<n; i++) {
      const u = a+i*span;
      face(s, f, u-.018, u+.018, y, h, -.064, pearl);
    }
  } else {
    face(s, f, a, b, y, h, -.07, glass);
    if (detail === 2) {
      const n = Math.round((b-a)/1.075);
      for (let i=1; i<n; i++) {
        const u = a + (b-a)*i/n;
        face(s, f, u-.019, u+.019, y, h, -.04, edge);
      }
    }
  }
  if (detail && (!grille || !o.relief)) {
    face(s, f, a, b, h-.045, h+.01, -.026, pearl);
    if (detail === 2 || grille) face(s, f, a, b, y, y+.04, -.032, aluminium);
  }
}

// The soffit meets the adjacent one at the return. Keep its fascia
// going round the corner while stopping its horizontal faces short.
type Row = {
  a: number; b: number; first: number; last: number; roof: number; bays: number;
  openLeft?: boolean; openRight?: boolean; grille?: boolean; divisions?: number[];
};
function balconies(o: HouseOut, f: Plane, r: Row, detail: number) {
  const s = o.solids, { a, b, first, last, roof } = r;
  const left = r.openLeft ? a + DEPTH : a, right = r.openRight ? b - DEPTH : b;
  rooms(o, f, left, right, floor(first), roof, -DEPTH, r.bays);
  for (let k=first; k<=last; k++) {
    const y = floor(k), h = k === last ? roof-.43 : floor(k+1)-.38;
    face(s, f, a, b, y-(detail === 2 ? .355 : .38), y, 0, white);
    const end = r.openRight ? right : b;
    f.box(s, a, end, y-.38, y, -DEPTH, 0, pearl, 48);
    rail(o, f, a, b, k, detail, !!r.grille);
    // Both sides of the corner show past the end of the other wall.
    if (r.openLeft) face(s, f, left, a, y, y+1.10, -.084, glass);
    if (r.openRight) face(s, f, b, right, y, y+1.10, -.084, glass);
    if (detail === 2) {
      face(s, f, a, b, y-.38, y-.355, 0, aluminium);
      for (const bay of r.divisions ?? []) {
        const u = left + (right-left)*bay/r.bays;
        f.box(s, u-.032, u+.032, y+.055, h-.055, -DEPTH, -.22, dark, 11);
        f.box(s, u-.011, u+.011, h-.12, h, -1.94, -.28, joint, 11);
      }
    }
  }
}

function louvre(s: Solids, f: Plane, a: number, b: number, h: number, near: boolean) {
  f.box(s, a, b, h-.6, h, -.32, -.14, vent, 43);
  f.box(s, a, b, h-.6, h-.48, -.14, -.04, pearl, 59);
  if (!near) return;
  for (let i=0; i<6; i++) {
    const y = h-.455 + .081*i;
    f.box(s, a, b, y, y+.023, -.14, -.065, joint, 56);
  }
  for (let u=a+3.45; u<b; u+=3.45) face(s, f, u-.012, u+.012, h-.6, h, -.02, dark);
}

// Coursed, split-face stone behind the smooth piers. Each course has
// different bond and relief. Recess all of it inside the contact line.
function masonry(s: Solids, f: Plane, a: number, b: number, d: number, near: boolean) {
  face(s, f, a, b, FOOT, 29.55, d, near ? grout : stone[2]);
  if (!near) return;
  for (let j=0; j<15; j++) {
    const y = 26.55 + j*.2;
    let k = 0;
    for (let u=a-(j%2)*.42; u<b; k++) {
      const p = (j*3 + k*7 + (j*k)%7)%stone.length;
      const next = u + .67 + p*.105;
      if (b-u > .025) f.box(s, Math.max(a,u), Math.min(b,next)-.012, y, y+.188, d, d+.045+.009*p, stone[p], 27);
      u = next;
    }
  }
}

function pier(s: Solids, f: Plane, u: number, top: number, near: boolean) {
  f.box(s, u-.54, u+.54, FOOT, top, -DEPTH, -.34, tile, 11);
  if (!near) return;
  for (let y=27.73; y<top; y+=.62) face(s, f, u-.54, u+.54, y, y+.014, -.32, grout);
  face(s, f, u-.007, u+.007, 27.1, top, -.31, grout);
}

// A glazed bay below the centre of the west stack. Keep the opening
// leading into the ground-floor hall at the old street door.
function hall(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, a = 17.05, b = 19.85, h = 29.51, d = -.98, y = 26.56;
  const u = (a+b)/2, w = 2.13, seed = 1593;
  face(s, f, a, b, FOOT, y, d, granite);
  if (!near) return face(s, f, a, b, y, h, d, shade);
  o.walls.pane(f.p(a,y,d), f.p(b,y,d), f.p(b,h,d), f.p(a,h,d), [0,0,b-a,h-y],
    b-a, h-y, seed, HALL.flats, PANE.hall, .45, [u-a,w,0]);
  frontRoom(o.walls, f, a, y, d, b-a, h-y, seed, HALL.flats, .45, { u,w });
  glow(o.glows, f, u, (b-a)/2, (h+y)/2, d+.05, [1,.94,.84], .55, (h-y)/2, .45, 0);
  for (const v of [a+.04,u-w/2,u,u+w/2,b-.04]) f.box(s, v-.034, v+.034, y, h, d, d+.08, aluminium, 11);
  for (const t of [y,28.94,h-.065]) f.box(s, a, b, t, t+.065, d, d+.09, joint, 56);
  for (const v of [u-.12,u+.12]) f.box(s, v-.017, v+.017, 27.47, 28.11, d+.06, d+.15, pearl, 63);
}

function podium(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, soffit = FIRST-.38;
  // The map keeps several walking destinations along this wall.
  // Stop the raised seat on either side of them, and return the stone
  // at the rear of each recess. Do not put steps in the walking strip.
  for (const [a,b,d] of [[.03,2.77,-.97],[2.77,10.23,-.022],[10.23,14.89,-.97],[14.89,17.05,-.022],
    [19.85,23.37,-.022],[23.37,29.73,-.97],[29.73,30.81,-.022],[30.81,35.4,-.97],[35.4,36.86,-.022]]) {
    f.box(s, a, b, FOOT, 27.1, -DEPTH, d, paving, a === .03 ? 26 : 24);
    if (d > -.9) {
      f.box(s, a, b, FOOT, 27.1, a === 19.85 ? -.045 : -.34, d, paving, 2);
      if (b < 36) f.box(s, a, b, FOOT, 27.1, b === 17.05 ? -.045 : b === 30.81 ? -.34 : -.97, d, paving, 1);
    }
    if (near) {
      face(s, f, a, b, 26.69, 26.78, d+.012, dark);
      for (let u=a+.6; u<b-.05; u+=.6) face(s, f, u-.006, u+.006, 26.78, 27.1, d+.016, joint);
    }
  }
  for (const [a,b] of [[3.85,8.14],[9.22,14.89],[15.97,16.63]]) masonry(s, f, a, b, -DEPTH, near);
  face(s, f, 2.13, 16.63, 29.55, soffit, -DEPTH, tile);
  face(s, f, 2.13, 2.77, FOOT, 29.55, -DEPTH, shade);
  face(s, f, 19.85, 24.65, FOOT, soffit, -1.47, shade);
  for (const u of [3.31,8.68,15.43]) pier(s, f, u, soffit, near);
  for (const u of [16.84,20.06]) f.box(s, u-.21, u+.21, FOOT, soffit, -DEPTH, -.045, tile, 11);
  hall(o, f, near);
  f.box(s, 17.05, 19.85, 29.51, soffit, -DEPTH, -.2, vent, 40);
  louvre(s, f, .03, 24.65, soffit, near);
  if (near) for (const u of [20.22,21.69,23.16,24.57]) f.box(s, u-.037, u+.037, 27.1, 29.87, -1.47, -1.39, joint, 11);
}

// Behind the grille the glazing goes up two floors. A single thin
// canopy lines through the piers, below a second, much deeper soffit.
function portico(s: Solids, f: Plane, near: boolean) {
  const h = floor(1)-.38;
  face(s, f, 25.02, 30.78, FOOT, 29.25, -1.02, shade);
  face(s, f, 25.02, 30.78, 29.25, h, -1.02, jade);
  face(s, f, 30.78, 36.48, 29.55, h, -DEPTH, pearl);
  masonry(s, f, 30.78, 36.48, -DEPTH, near);
  for (const u of [30.27,35.94]) pier(s, f, u, h, near);
  f.box(s, 25.02, 36.48, 29.18, 29.35, -DEPTH, -.065, aluminium, 56);
  louvre(s, f, 25.02, 36.48, h, near);
  f.box(s, 25.02, 29.73, 31.18, h, -1.02, -.94, pearl, 56);
  louvre(s, f, 25.02, 29.73, 31.18, near);
  if (!near) return;
  for (let i=0; i<=5; i++) {
    const u = 25.08 + .92*i;
    f.box(s, u-.029, u+.029, 27.1, 31.18, -1.02, -.94, joint, 11);
  }
  for (let i=1; i<8; i++) {
    const u = 30.78 + .65*i;
    face(s, f, u-.009, u+.009, 29.55, h, -2.073, joint);
  }
  for (const y of [29.18,h]) {
    for (let u=25.86; u<36.3; u+=.84) f.box(s, u, u+.015, y-.018, y, -DEPTH, -.3, joint, 32);
    f.box(s, 25.02, 36.48, y-.026, y, -1.25, -1.23, joint, 32);
    for (const u of [28.03,31.71,34.23]) {
      f.box(s, u-.093, u+.093, y-.035, y, -.92, -.734, dark, 43);
      f.box(s, u-.06, u+.06, y-.045, y-.035, -.89, -.766, bulb, 32);
      f.box(s, u-.29, u+.29, y-.015, y, -.98, -.66, spill, 32);
    }
  }
}

function side(f: Plane, a: number, d: number, b: number, e: number) {
  return new Plane(f.x(b,e), f.z(b,e), f.x(a,d), f.z(a,d), 0, Math.hypot(b-a,e-d));
}

// Two columns of narrow windows on the returns, in white panels.
function returns(s: Solids, f: Plane, a: number, b: number, y: number, h: number, near: boolean) {
  face(s, f, a, b, y, h, 0, white);
  for (let k=0; k<=18; k++) {
    const z = floor(k)+.87;
    if (z<y || z+1.4>h) continue;
    for (const u of [a+(b-a)*.29, a+(b-a)*.74]) {
      face(s, f, u-.62, u+.62, z, z+1.21, .011, vent);
      if (near) {
        face(s, f, u-.56, u+.56, z+.06, z+1.15, .023, shade);
        face(s, f, u-.019, u+.019, z, z+1.21, .036, dark);
      }
    }
  }
}

function sides(o: HouseOut, f: Plane, detail: number) {
  const s = o.solids, near = detail>0;
  const west = side(f,.03,-43.08,.03,0);
  balconies(o,west,{ a:12.65, b:43.08, first:0, last:18, roof:NARUKO_TOP, bays:9,
    openRight:true, divisions:[1,3,5,7] },detail);
  balconies(o,west,{ a:.38, b:12.29, first:0, last:6, roof:53, bays:4, grille:true },detail===2 ? 1 : 0);
  west.box(s,0,.38,FOOT,52.59,-DEPTH,0,white,9);
  west.box(s,12.29,12.65,FOOT,89.45,-4.43,0,white,11);
  face(s,west,.38,40.98,FOOT,FIRST,-DEPTH,tile);
  west.box(s,.38,40.98,FOOT,27.09,-DEPTH,-.035,paving,24);
  louvre(s,west,.38,42.76,FIRST-.38,near);
  // Setback at the eighth floor. A stack of small balconies looks
  // west from behind the full-height blade at the end of the main one.
  const cut = side(f,2.36,-35.43,2.36,-30.79);
  balconies(o,cut,{ a:.34, b:4.64, first:8, last:18, roof:89.5, bays:2, grille:true },detail===2 ? 1 : 0);
  cut.box(s,0,.34,53,89.45,-DEPTH,0,white,9);
  face(s,cut,.34,4.64,53,floor(8),-DEPTH,white);
  const rear = side(f,30.52,-43.08,7.6,-43.08);
  balconies(o,rear,{ a:.38, b:22.54, first:0, last:18, roof:NARUKO_TOP, bays:7 },near ? 1 : 0);
  for (const a of [0,22.54]) rear.box(s,a,a+.38,FOOT,89.45,-DEPTH,0,white,a ? 10 : 11);
  face(s,rear,.38,22.54,FOOT,FIRST,-DEPTH,granite);
  rear.box(s,-6.78,30.49,FOOT,27.03,-DEPTH,-.045,paving,24);
  returns(s,rear,22.92,30.49,FOOT,53,near);
  face(s,rear,22.92,28.16,53,89.45,-7.65,white);
  returns(s,side(f,7.6,-43.08,7.6,-35.43),0,7.65,53,89.45,near);
  balconies(o,rear,{ a:-6.42, b:0, first:0, last:13, roof:74.3, bays:2 },near ? 1 : 0);
  rear.box(s,-6.78,-6.42,FOOT,73.89,-DEPTH,0,white,9);
  face(s,rear,-6.42,0,FOOT,FIRST,-DEPTH,tile);
  // East of the lower wings the lane is narrow. Keep its exact
  // changes of width at either end rather than closing it with a box.
  returns(s,side(f,37.3,-38.86,37.3,-43.08),0,4.22,FOOT,74.3,near);
  const east = side(f,38.56,-7.51,38.56,-38.86);
  balconies(o,east,{ a:.36, b:22.26, first:0, last:15, roof:80.8, bays:7 },near ? 1 : 0);
  balconies(o,east,{ a:22.62, b:30.99, first:0, last:13, roof:74.3, bays:3 },near ? 1 : 0);
  east.box(s,0,.36,FOOT,80.39,-DEPTH,0,white,9);
  east.box(s,22.26,22.62,FOOT,80.39,-DEPTH,0,white,11);
  east.box(s,30.99,31.35,FOOT,73.89,-DEPTH,0,white,10);
  face(s,east,.36,30.99,FOOT,FIRST,-DEPTH,granite);
  east.box(s,.36,30.99,FOOT,26.97,-DEPTH,-.03,paving,24);
  face(s,f,36.74,38.56,FOOT,80.8,-7.51,white);
  face(s,rear,-8.04,-6.78,FOOT,74.3,-4.22,pearl);
  returns(s,side(f,36.74,-.42,36.74,-7.51),0,7.09,FOOT,83.91,near);
}

// Edge protection at the changes of level. A low parapet, then
// two aluminium rails on supports set inward from the edge.
function curb(s: Solids, f: Plane, a: number, d: number, b: number, e: number, y: number) {
  const r = side(f,a,d,b,e), n = Math.ceil(r.L/2.2);
  r.box(s,0,r.L,y,y+.31,-.23,-.04,white,31);
  for (const h of [.54,.79]) r.box(s,0,r.L,y+h,y+h+.039,-.146,-.105,aluminium,63);
  for (let k=0; k<=n; k++) {
    const u = .05 + (r.L-.1)*k/n;
    r.box(s,u-.024,u+.024,y+.31,y+.8,-.15,-.098,aluminium,15);
  }
}

// Five planted terraces below the rooftop machine enclosure.
function planting(s: Solids, f: Plane, a: number, b: number, d: number, e: number, y: number) {
  f.box(s,a,b,y,y+.17,d,e,paving,31);
  f.box(s,a+.13,b-.13,y+.17,y+.235,d+.13,e-.13,green,31);
  const across = b-a > e-d, mid = across ? (a+b)/2 : (d+e)/2;
  if (across) f.box(s,mid-.085,mid+.085,y+.235,y+.32,d,e,paving,31);
  else f.box(s,a,b,y+.235,y+.32,mid-.085,mid+.085,paving,31);
  // The modular planting trays vary in cover and colour.
  const seed = Math.round(100*a + 10*e);
  for (let k=0; k<(b-a)*(e-d)*.74; k++) {
    const u = a+.67 + hash(seed,k*4)*(b-a-1.34), z = d+.67 + hash(seed,k*4+1)*(e-d-1.34);
    if (Math.abs((across ? u : z)-mid)<.57) continue;
    const t = .15 + hash(seed,k*4+2)*.27, green = sedum[Math.floor(hash(seed,k*4+3)*sedum.length)];
    const top = y+.30, base = y+.235;
    s.tri(f.p(u-t,base,z+t), f.p(u+t,base,z+t), f.p(u,top,z), green);
    s.tri(f.p(u+t,base,z+t), f.p(u+t,base,z-t), f.p(u,top,z), green);
    s.tri(f.p(u+t,base,z-t), f.p(u-t,base,z-t), f.p(u,top,z), green);
    s.tri(f.p(u-t,base,z-t), f.p(u-t,base,z+t), f.p(u,top,z), green);
  }
}

function panels(s: Solids, f: Plane, a: number, d: number, y: number, n: number, m: number) {
  f.box(s,a,a+1.48*n,y,y+.22,d,d+1.14*m,aluminium,31);
  for (let i=0; i<n; i++) for (let j=0; j<m; j++) {
    const u = a+i*1.48, v = d+j*1.14;
    f.box(s,u+.035,u+1.445,y+.22,y+.26,v+.03,v+1.11,solar,31);
  }
}

function roofs(s: Solids, f: Plane, near: boolean) {
  // In the survey some separate parapets are only 40 cm wide.
  // Collect their tops into terraces. Keep the steps and the exposed
  // walls between them, with no extra coping on the balcony edges.
  const cap = (a: number,b: number,d: number,e: number,y: number) =>
    f.box(s,a,b,y-.41,y,d,e,membrane,48);
  cap(.03,25.02,-3.43,0,89.86);
  cap(.03,21.69,-11.03,-3.43,89.86);
  cap(.03,24.06,-13.11,-11.03,89.86);
  cap(.03,25.15,-28.1,-13.11,89.86);
  cap(.03,30.52,-30.79,-28.1,89.86);
  cap(2.36,30.52,-35.43,-30.79,89.86);
  cap(7.6,30.52,-43.08,-35.43,89.86);
  f.box(s,.03,25.02,89.45,NARUKO_TOP,-.43,0,white,31);
  f.box(s,.03,.46,89.45,NARUKO_TOP,-30.79,-.43,white,23);
  f.box(s,.46,2.36,89.45,NARUKO_TOP,-30.79,-30.43,white,29);
  f.box(s,7.6,30.52,89.45,NARUKO_TOP,-43.08,-42.65,white,31);
  f.box(s,2.36,7.6,89.45,89.86,-35.43,-30.79,white,6);
  f.box(s,7.6,8.01,89.45,NARUKO_TOP,-42.65,-35.43,white,27);
  f.box(s,30.11,30.52,89.45,NARUKO_TOP,-42.65,-28.1,white,19);
  face(s,f,30.11,30.52,89.86,NARUKO_TOP,-28.1,white);
  f.box(s,.03,7.6,52.59,53,-43.08,-30.79,white,50);
  // Narrow returns of the upper terrace over the lower one.
  f.box(s,21.27,21.69,83.51,NARUKO_TOP,-11.03,-3.43,white,27);
  f.box(s,21.69,25.02,83.51,89.86,-3.43,-.43,white,4);
  f.box(s,24.65,25.02,83.51,89.45,-3.43,-DEPTH,white,1);
  f.box(s,24.65,25.02,89.45,89.86,-3.43,-.43,white,1);
  f.box(s,21.69,24.06,83.51,89.86,-13.11,-11.03,white,9);
  f.box(s,24.06,25.15,83.51,89.86,-15.42,-13.11,white,9);
  f.box(s,24.75,25.15,80.39,89.86,-28.1,-15.42,white,1);
  f.box(s,25.15,30.52,80.39,89.86,-30.13,-28.1,white,8);
  f.box(s,30.12,30.52,80.39,89.45,-30.13,-28.1,white,1);
  f.box(s,30.12,30.52,74.29,89.45,-40.98,-30.13,white,1);

  cap(25.02,36.86,-3.43,0,83.91);
  cap(21.69,36.86,-11.03,-3.43,83.91);
  cap(24.06,36.86,-13.11,-11.03,83.91);
  cap(25.15,36.86,-15.42,-13.11,83.91);
  f.box(s,25.02,36.86,83.50,83.91,-.38,0,white,8);
  f.box(s,36.48,36.86,80.39,83.91,-15.42,-7.51,white,1);
  f.box(s,25.15,36.86,80.39,83.91,-15.42,-14.96,white,4);
  cap(36.86,38.56,-15.42,-7.51,80.8);
  cap(25.15,38.56,-28.1,-15.42,80.8);
  cap(30.52,38.56,-30.13,-28.1,80.8);
  f.box(s,38.18,38.56,80.39,80.8,-30.13,-7.51,white,1);
  f.box(s,30.52,36.46,74.29,80.8,-30.13,-29.75,white,4);
  f.box(s,36.46,38.56,80.39,80.8,-30.13,-29.75,white,4);
  f.box(s,30.52,38.56,73.89,74.3,-38.86,-30.13,white,17);
  f.box(s,30.52,37.3,73.89,74.3,-43.08,-38.86,white,52);

  f.box(s,12.96,25.15,89.86,95.2,-30.47,-21.67,pearl,31);
  f.box(s,20.59,25.15,89.86,95.2,-21.67,-13.11,pearl,27);
  for (const {x,y,z} of NARUKO_LIGHTS) {
    s.tube(x,z,NARUKO_TOP,y-.1,.08,.065,6,joint,true);
    s.tube(x,z,y-.1,y+.06,.08,.08,6,beacon,true);
  }
  if (!near) return;
  for (const [a,d,b,e,y] of [
    [25.06,-.04,36.84,-.04,83.91],[36.84,-.32,36.84,-15.38,83.91],[36.56,-15.38,25.25,-15.38,83.91],
    [38.52,-7.58,38.52,-30.09,80.8],[38.24,-30.09,30.61,-30.09,80.8],
    [38.52,-30.21,38.52,-38.82,74.3],[37.26,-38.82,37.26,-43.04,74.3],[36.98,-43.04,30.56,-43.04,74.3],
    [.07,-42.76,.07,-30.88,53],[7.55,-43.04,.07,-43.04,53],
  ]) curb(s,f,a,d,b,e,y);
  planting(s,f,1.37,8.8,-27.69,-12.44,89.86);
  planting(s,f,9.24,28.28,-41.33,-36.6,89.86);
  planting(s,f,26.31,35.53,-12.41,-1.58,83.91);
  planting(s,f,27.38,37.23,-26.96,-17.2,80.8);
  planting(s,f,31.46,36.38,-41.65,-31.27,74.3);
  f.box(s,13.62,19.97,90.33,93.78,-21.67,-21.56,vent,27);
  for (let k=0; k<21; k++) {
    const y = 90.39+k*.161;
    face(s,f,13.62,19.97,y,y+.113,-21.54,aluminium);
  }
  f.box(s,22.17,23.34,89.86,92.17,-13.11,-13.04,joint,27);
  f.box(s,23.12,23.17,90.7,91.14,-13.04,-12.95,dark,59);
  panels(s,f,4.04,-7.85,89.86,9,5);
  panels(s,f,14.1,-29.56,95.2,6,4);
  for (const d of [-17.2,-20.65]) for (const u of [21.76,23.69]) {
    f.box(s,u-.69,u+.69,95.2,95.96,d-1,d+1,white,31);
    s.tube(f.x(u,d),f.z(u,d),95.96,96.03,.54,.54,10,joint,true);
    s.tube(f.x(u,d),f.z(u,d),96.03,96.06,.49,.49,10,vent,true);
  }
}

export function addNarukoFront(o: HouseOut, p: number[], near: boolean) {
  const f = new Plane(p[2],p[3],p[4],p[5],0,Math.hypot(p[2]-p[4],p[3]-p[5]));
  const s = o.solids, detail = near ? o.relief ? 2 : 1 : 0;
  balconies(o,f,{ a:.03, b:24.65, first:0, last:18, roof:89.86, bays:8, openLeft:true, divisions:[2,4,6] },detail);
  balconies(o,f,{ a:25.02, b:36.48, first:1, last:16, roof:83.91, bays:4, grille:true, divisions:[2] },detail);
  f.box(s,24.65,25.02,FOOT,29.18,-DEPTH,-.93,white,11);
  f.box(s,24.65,25.02,29.18,89.45,-DEPTH,0,white,43);
  f.box(s,36.48,36.86,FOOT,83.50,-.42,0,white,15);
  f.box(s,36.48,36.74,FOOT,83.50,-7.51,-.42,white,2);
  podium(o,f,near);
  portico(s,f,near);
  sides(o,f,detail);
  roofs(s,f,near);
}
