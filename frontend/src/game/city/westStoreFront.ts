import { PANE } from './glazing';
import { letters } from './guardWestType';
import type { HouseOut } from './houses';
import { paint, STUFF } from './mesh';
import { SIGNS } from './omoideSigns';
import { bar } from './shapes';
import { glow, type Plane } from './shops';
import { HALL, SHOP } from './signs';
import { ALU, BLACK, BLUE, BRONZE, END, INK, LIGHT, PEARL, STEEL, WHITE, panel } from './westStorePlan';
import { STORE_NAME, TYPE, petals, stationBoard } from './westStoreSign';

const SKY = paint('#1476b9',STUFF.paint), RED = paint('#cd373a',STUFF.paint);
const LEMON = paint('#fbe75a',STUFF.paint), DENIM = paint('#141d51',STUFF.paint);

// Three vertical fabrics on the chamfer, hung by their top and bottom
// spreaders. The four guide rails run right up past the parapet.
export function storeBanners(out: HouseOut, f: Plane, near: boolean) {
  const s = out.solids, pitch = 2.126, left = f.L/2-1.5*pitch-.153;
  for(let i=0;i<=3;i++) {
    const x = left+i*pitch;
    bar(s,f.p(x,6.18,.762),f.p(x,35.35,.762),.064,.064,5,STEEL);
    for (const y of [6.21,10.11,18.48,28.97,35.15]) {
      f.box(s,x-.046,x+.044,y-.055,y+.051,.14,.827,STEEL,59);
    }
    if (i===3) continue;
    const a = x+.099, b = x+pitch-.099, u = (a+b)/2;
    for (const y of [11.271,28.778]) {
      bar(s,f.p(x,y,.756),f.p(x+pitch,y,.756),.067,.067,5,ALU);
    }
    const colour = [BLUE,WHITE,LEMON][i], print = [WHITE,RED,INK][i];
    panel(s,f,a,b,11.271,28.778,.708,colour);
    if (!near) continue;
    panel(s,f,b,a,11.271,28.778,.693,colour);
    panel(s,f,a,b,11.319,12.077,.725,SKY);
    letters(s,f,STORE_NAME,a+.122,b-.122,11.581,11.942,.744,WHITE,SIGNS,.68);
    const head = i===1 ? INK : SKY;
    panel(s,f,a+.021,b-.021,22.87,28.697,.721,head);
    const title = ['新宿の夏','夏の市','屋上庭園'][i];
    for(const [j,glyph] of [...title].entries()) {
      const y = 27.281-1.358*j;
      letters(out.street?.tall ?? s,f,glyph,u-.603,u+.603,y,y+1.207,.747,LIGHT_PANEL,TYPE,.378);
    }
    for (let j=0;j<4;j++) {
      const y = 12.982+2.379*j;
      petals(s,f,u,y,.799,.743,print);
      for (const w of [.173,.342,.487]) {
        panel(s,f,u-w,u+w,y+.574+w,y+.643+w,.745,print);
      }
    }
    f.box(s,u-.22,u+.22,10.601,10.792,.624,1.29,STEEL,63);
    f.box(out.street?.tall ?? s,u-.18,u+.18,10.792,10.818,.899,1.213,LIGHT,16);
  }
}

// Door pairs on the same plane as the old storefronts. Pulls, frames,
// and the display case all keep to the first 16 cm. The full canopy
// sits above the higher pavement to the right of the main entrance.
const LIGHT_PANEL = paint('#f9f3e2',STUFF.board,.356);
const TINT = paint('#434347',STUFF.glass);
export function hall(out: HouseOut, f: Plane, a: number, b: number, y: number, top: number,
  n: number, near: boolean, doors = false, kind: number = SHOP.lobby) {
  const s = out.solids, w = (b-a)/n, h = top-y;
  panel(s,f,a,b,y,top,.061,TINT);
  if (!near) return;
  const base = doors ? .076 : .161;
  for (let i=0;i<n;i++) {
    const x = a+w*i, u = x+w/2;
    // All the leaves open onto the same room. Preserve one eye
    // position across mullions instead of repeating the end wall.
    const edge = doors ? a : x, width = doors ? b-a : w;
    const seed = (Math.round(a*31)+(doors ? 0 : i))&4095;
    const q = (dx: number,dy: number) => f.p(edge+dx,y+dy,.086);
    if (!doors || !i) out.walls.pane(q(0,0),q(width,0),q(width,h),q(0,h),[0,0,width,h],
      width,h,seed,kind,PANE.hall,doors ? .98 : .69,doors ? [width/2,width-.1,0] : [0,0,0]);
    f.box(s,x-.043,x+.043,y,top,.064,.116,BLACK,11);
    if (!doors) continue;
    f.box(s,u-.013,u+.013,y+.014,top-.164,.085,.099,ALU,8);
    for(const dx of [-.088,.088]) {
      // Two tall bronze pulls, each with two narrow stand-offs.
      const foot = y+.256, head = Math.min(top-.28,y+2.352);
      bar(s,f.p(u+dx,foot,.145),f.p(u+dx,head,.145),.021,.021,5,BRONZE);
      for (const sy of [foot+.104,head-.104]) {
        f.box(s,u+dx-.014,u+dx+.014,sy-.019,sy+.019,.091,.147,STEEL,59);
      }
    }
    const lintel = Math.min(top-.155,y+2.54);
    f.box(s,x,x+w,lintel,lintel+.08,.084,.112,BLACK);
    f.box(s,u-.214,u+.214,lintel-.05,lintel+.032,.089,.124,BRONZE);
    for (const dx of [-.33,.33]) panel(s,f,u+dx-.034,u+dx+.034,y+1.231,y+1.287,.107,WHITE);
  }
  f.box(s,b-.042,b+.046,y,top,.064,.117,BLACK,11);
  f.box(s,a,b,y,y+base,.062,.128,STEEL,24);
  f.box(s,a,b,top-.153,top,.076,.124,BLACK,40);
  glow(out.glows,f,(a+b)/2,(b-a)/2,y+h*.5,.118,[1,.848,.673],doors ? 4.73 : 2.839,h*.43,.61,0);
}

export const MAIN_DOORS = [16.583,21.583] as const;
function lightCeiling(out: HouseOut, f: Plane, a: number, b: number) {
  const s = out.solids, lamps = out.street?.tall ?? s, n = Math.round((b-a)/.836);
  f.box(s,a,b,5.38,5.531,.111,1.423,BLACK,59);
  // Rectangular frosted diffusers, viewed from the paving.
  for (let i=0;i<n;i++) for(let k=0;k<2;k++) {
    const x = a+(b-a)*i/n, d = .193+k*.589;
    f.box(lamps,x+.027,x+(b-a)/n-.027,5.36,5.393,d+.013,d+.56,LIGHT_PANEL,32);
  }
  glow(out.glows,f,(a+b)/2,(b-a)/2,5.365,.766,[1,.902,.743],1.63,.169,.484);
}

function awning(out: HouseOut, f: Plane, a: number, b: number, near: boolean, station = false) {
  const s = out.solids, top = 9.669, bottom = 5.622, back = .346, lip = 1.49;
  const A = f.p(a,bottom,lip), B = f.p(b,bottom,lip), C = f.p(b,top,back), D = f.p(a,top,back);
  s.quad(A,B,C,D,BLUE);
  s.tri(A,D,f.p(a,bottom,back),DENIM);
  s.tri(C,B,f.p(b,bottom,back),DENIM);
  f.box(s,a,b,bottom-.121,bottom+.041,.228,lip+.027,DENIM,59);
  if (station) {
    // The last part of the walk under the main store crosses into
    // this tile's awning. Use the bottom lip as the rain cutoff.
    if (near) (out.covers ??= []).push(f.x(a),f.z(a),f.x(b),f.z(b),
      f.x(b,lip),f.z(b,lip),f.x(a,lip),f.z(a,lip),f.zero+bottom-.121);
    stationBoard(out,f,a+1.479,b-.89,7.373,1.183,near);
    f.box(s,a+1.584,b-1.03,6.324,7.366,.923,1.419,WHITE,59);
    for (let j=0;j<3;j++) {
      const x = a+1.71+j*2.29;
      panel(s,f,x,x+1.612,6.631,6.867,1.44,[RED,INK,BLACK][j]);
    }
  } else {
    const w = (b-a)*.168, x = (a+b)/2;
    // The sloped fabric and its ribs must stay behind the wordmark.
    f.box(s,x-w-.167,x+w+.167,6.637,7.409,.969,1.273,BLUE,59);
    letters(s,f,STORE_NAME,x-w,x+w,6.722,7.298,1.305,WHITE,SIGNS,.719);
  }
  if (!near) return;
  const n = Math.round((b-a)/.228);
  if (!station) for(let i=0;i<=n;i++) {
    const x=a+i*(b-a)/n;
    const p = f.p(x-.028,bottom,lip+.029), q = f.p(x+.028,bottom,lip+.029);
    s.quad(p,q,f.p(x+.028,top,back+.029),f.p(x-.028,top,back+.029),i%2 ? ALU : STEEL);
  }
  for(const y of [bottom,top]) {
    const d = y===bottom ? lip : back;
    bar(s,f.p(a,y,d),f.p(b,y,d),.047,.047,5,ALU);
  }
  f.box(s,a,b,9.81,9.924,.209,.331,STEEL);
  const x = (a+b)/2;
  bar(s,f.p(x,9.848,.263),f.p(x,10.33,1.145),.041,.041,5,STEEL);
  f.box(s,x-.214,x+.214,10.182,10.434,.872,1.228,STEEL,63);
  f.box(out.street?.tall ?? s,x-.188,x+.188,10.16,10.188,.891,1.196,LIGHT,32);
}

function boutique(out: HouseOut, f: Plane, a: number, b: number, near: boolean, sill?: number) {
  const s = out.solids;
  panel(s,f,a,b,.159,5.37,.04,PEARL);
  const n = Math.round((b-a)/7.932);
  for(let i=0;i<n;i++) {
    const x = a+(b-a)*i/n, next = a+(b-a)*(i+1)/n;
    hall(out,f,x+.819,next-.817,sill ?? 1.158,4.878,3,near,sill!==undefined,SHOP.clothes);
    if (!near) continue;
    f.box(s,x+.763,next-.777,4.746,5.353,.041,.135,BRONZE);
    if (i%4===1 || f.L<50) {
      const u = (x+next)/2;
      letters(s,f,'CHIME',u-1.094,u+1.094,4.86,5.234,.147,PEARL,SIGNS,.592);
    }
    panel(s,f,x+.708,x+.81,1.241,5.35,.142,BRONZE);
    panel(s,f,next-.813,next-.716,1.241,5.35,.142,BRONZE);
    for (let j=1;j<=4;j++) {
      const y = 1.321+j*.812;
      panel(s,f,x,x+.708,y,y+.019,.069,STEEL);
      panel(s,f,next-.716,next,y,y+.019,.069,STEEL);
    }
  }
}

// Leave the east end of the station lobby open right to the return.
// Groups emerging at the corner use the full width of the opening.
// As at the south station, the collision plane stays where it was.
export const STATION_PASSAGE = 4.339;
function stationLobby(out: HouseOut, f: Plane, near: boolean) {
  const s = out.solids, w = STATION_PASSAGE, base = .764, head = 4.739;
  panel(s,f,0,w,base,head,.061,TINT);
  if (near) {
    const h = head-base;
    out.walls.pane(f.p(0,base,.086),f.p(w,base,.086),f.p(w,head,.086),f.p(0,head,.086),
      [0,0,w,h],w,h,7,SHOP.lobby,PANE.open,.88,[w/2,w,1]);
    f.box(s,0,w,head-.163,head,.078,.144,BLACK,40);
    glow(out.glows,f,w/2,w/2,base+h/2,.118,[1,.848,.673],3.164,h*.43,.61,0);
  }
  hall(out,f,w,9.33,base,head,2,near,true,SHOP.lobby);
}

export function showroom(out: HouseOut, north: Plane, corner: Plane, west: Plane, near: boolean) {
  const s = out.solids;
  for (const f of [north,corner,west]) {
    const b = f===west ? END : f.L;
    panel(s,f,0,b,-1.22,5.38,.026,PEARL);
    f.box(s,0,b,5.38,5.91,.022,.314,BRONZE);
    if(near) {
      f.box(s,0,b,5.362,5.451,.041,.36,BLACK);
      f.box(s,0,b,5.88,5.956,.041,.36,ALU);
      for(let j=0;j<b;j+=1.263) panel(s,f,j,Math.min(b,j+.045),5.48,5.866,.329,STEEL);
    }
  }
  // Forecourt. A lower station entrance, three double doors, then the
  // store's long counter under four individually sloping blue awnings.
  const f = north;
  // The station door serves trips at u=.762 to 2.012, including
  // those starting on the other side of the sheet boundary.
  stationLobby(out,f,near);
  hall(out,f,10.48,16.29,.743,4.893,2,near,false,SHOP.clothes);
  const [left,right] = MAIN_DOORS;
  // Door sill follows the lower apron at .51-.64 m. A step in the
  // higher sidewalk begins to the right of the last bronze pull.
  hall(out,f,left,right,.515,4.128,3,near,true,SHOP.clothes);
  hall(out,f,21.938,26.48,.834,4.941,2,near,false,SHOP.clothes);
  boutique(out,f,26.73,f.L,near);
  awning(out,f,.071,9.619,near,true);
  for(const [a,b] of [[12.65,18.84],[19.79,25.89],[26.96,33.12],[34,40.66]]) awning(out,f,a,b,near);
  if (near) {
    lightCeiling(out,f,.613,9.381);
    lightCeiling(out,f,16.31,21.918);
    f.box(s,left-.079,right+.079,4.126,5.351,.052,.156,BLACK);
    panel(out.street?.tall ?? s,f,left+.031,right-.031,4.341,5.243,.169,LIGHT_PANEL);
    letters(s,f,STORE_NAME,17.814,20.353,4.512,5.044,.181,INK,SIGNS,.638);
    for (const k of [0,1,2,3]) {
      const x = left+k*(right-left)/3;
      f.box(s,x-.047,x+.047,.422,4.213,.094,.141,STEEL,11);
    }
    // Grille above the door motor and a small route notice on the
    // fixed pane. It stays within the depth of the handles.
    for (let k=0;k<3;k++) {
      const y = 4.154+k*.061;
      panel(s,f,left+.046,right-.046,y,y+.019,.173,ALU);
    }
    panel(s,f,left+.107,left+.45,1.671,2.094,.137,WHITE);
    panel(s,f,left+.129,left+.426,1.957,2.069,.148,INK);
    for (let k=0;k<5;k++) {
      const y=1.914-k*.047;
      panel(s,f,left+.131,left+.405-.108*(k%2),y,y+.016,.15,STEEL);
    }
    stationBoard(out,f,2.29,7.62,3.977,.491,near);
    for (const x of [2.617,7.262]) bar(s,f.p(x,5.385,.39),f.p(x,5.061,.39),.028,.028,4,STEEL);
    petals(s,corner,corner.L/2,3.828,.84,.087,BRONZE);
    letters(s,corner,'CHIME',2.923,6.553,2.628,3.163,.09,BLACK,SIGNS,.601);
    for (let j=0;j<6;j++) {
      const x = corner.L*j/6;
      panel(s,corner,x,x+.021,.11,5.361,.044,ALU);
    }
  }
  // West storefronts behind the raised pavement along the bus lane.
  // Make the two existing side exits coincide with the openings
  // across all four sets of trips. The pavement drops 1.4 m between them.
  for (const [a,b] of [[0,25.53],[33.88,56.14],[71.33,89.68],[101.99,113.72],[121.94,END]]) {
    boutique(out,west,a,b,near);
  }
  boutique(out,west,25.53,33.88,near,1.602);
  boutique(out,west,113.72,121.94,near,.302);
  for(const [a,b] of [[56.14,71.33],[89.68,101.99]]) {
    const u = (a+b)/2;
    hall(out,west,u-4.83,u+4.83,a>80 ? .572 : .296,5.037,4,near,true,HALL.entry);
    awning(out,west,a+.256,u-.263,near);
    awning(out,west,u+.245,b-.256,near);
    if (near) lightCeiling(out,west,u-4.96,u+4.96);
  }
}
