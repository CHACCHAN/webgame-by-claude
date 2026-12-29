// The old 青梅街道 under the railway. The west landing turns along
// the wall of the department store. The one in the east widens
// between the two planted ledges before reaching the station square.
import { letters } from './guardWestType';
import type { HouseOut } from './houses';
import { hash, outer, paint, STUFF, type Paint, type Solids } from './mesh';
import { bar } from './shapes';
import type { Plane } from './shops';
import { ascent, descent, marker, railings, screen } from './tsunohazuPassage';
import { DIRECTIONS, streetFace } from './yanagiSigns';

const CHALK = paint('#dbdcd7',STUFF.paint), WASH = paint('#b9b8b5',STUFF.concrete);
const STEEL = paint('#838482',STUFF.galv), COPING = paint('#a19b8f',STUFF.worn);
const TILE = paint('#86564b',STUFF.tile), DAMP = paint('#514a48',STUFF.stone);
const INK = paint('#292b30',STUFF.worn), BASE = paint('#424752',STUFF.stone);
const WHITE = paint('#f6efdb',STUFF.paint), GREEN = paint('#086752',STUFF.paint);
const RED = paint('#be4930',STUFF.paint), BLUE = paint('#1d5098',STUFF.paint);
const RUST = paint('#704338',STUFF.worn), NET = paint('#408675',STUFF.net);
const GLASS = paint('#dad8bc',STUFF.tube,.29), GOLD = paint('#d1982e',STUFF.paint);
const LEAVES = ['#3f6134','#5c7837','#456333','#314f32'].map(s => paint(s,STUFF.leaf));

const WORDS: Record<string,number[][]> = {
  ...DIRECTIONS,
  旧: [[1.5,.5,1.5,9.6],[4,9.5,4,1.2,8.6,1.2,8.6,9.5],[4,4.9,8.6,4.9],[4,8.7,8.6,8.7]],
  方: [[.6,2.5,9.4,2.5],[4.5,.3,5.5,2.5],[4,2.5,3.6,5.8,2.7,8,1,9.6],[3.9,4.8,8,4.8,7.3,9.3,5.5,9.3]],
  面: [[.5,1.1,9.5,1.1],[5,1.1,4.4,3],[1.3,9.6,1.3,3,8.7,3,8.7,9.6],[3.5,3,3.5,8.9],[6.5,3,6.5,8.9],[3.5,5,6.5,5],[3.5,7,6.5,7],[1.3,8.9,8.7,8.9]],
  角: [[3.1,.3,2.2,1.7,.5,3.3],[2.5,1.3,6.8,1.3,5.6,3.2],[.8,9.5,2,7,2,3.2,8.7,3.2,8.7,9.4,7.2,9.4],[2,5.1,8.7,5.1],[2,7,8.7,7],[5.4,3.3,5.4,9.3]],
  筈: [[2,.3,.6,2.8],[1.3,1.4,4.6,1.4],[2.7,1.5,3.4,2.8],[6.5,.3,5.1,2.8],[5.9,1.4,9.6,1.4],[7.3,1.5,8.1,2.6],[1.5,3.8,8.7,3.1],[5,3.5,5,6.7],[.6,5.1,9.5,5.1],[2,9.6,2,6.7,8.1,6.7,8.1,9.6],[2,9,8,9]],
  ガ: [[.9,3.5,7.6,3.5,7.2,8.6,5.5,8.6],[4,.9,3.6,5.2,2.8,7,1.2,8.9],[6.5,.7,7.3,2.3],[8.1,.4,8.9,2]],
  ー: [[.6,5,9.4,5]],
  ド: [[3,.8,3,9.3],[3,3.9,7.9,6.3],[6.2,1.4,7.1,3.1],[7.9,.9,8.8,2.6]],
};

// The black post faces east. Height and width are estimated from the
// short fence next to it. The nominal faces of the plinth are its stops.
function waypost(o: HouseOut) {
  const { x,z,half,depth } = marker, h = ascent(x*100,z*100)/100;
  const f = streetFace(x,z+half,x,z-half,h), s = o.solids;
  for (const [a,b] of [[-1,-1],[-1,1],[1,1],[1,-1]]) {
    const X = x+a*depth, Z = z+b*half;
    o.stops.push(X,Z,a===b ? X : 2*x-X,a===b ? 2*z-Z : Z,h-.19,h+2.85);
  }
  f.box(s,0,f.L,-.18,2.84,-depth,depth,BASE,31);
  f.box(s,-.034,f.L+.034,-.11,.063,-.18,.18,INK,31);
  f.box(s,-.009,f.L+.009,1.292,2.737,depth,.179,INK);
  for (const u of [.014,f.L-.014]) f.box(s,u-.026,u+.026,1.25,2.897,-.176,.211,INK,31);
  for (const h of [1.22,2.66,2.923]) f.box(s,-.081,f.L+.081,h,h+.062,-.246,.258,INK,63);
  f.box(s,.09,f.L-.09,2.767,2.871,.158,.171,WASH,8);
  const words = (name: string,u: number,y: number,w: number,p: number) => {
    for (const c of name) {
      letters(o.low,f,c,u,u+w,y,y+w,.185,WHITE,WORDS,.42);
      y -= p;
    }
  };
  words('旧青梅街道',.289,2.377,.159,.234);
  words('西口方面',.093,1.873,.107,.149);
  f.box(o.low,.072,.14,.98,1.13,.157,.16,WHITE,8);
  for (let i=0;i<4;i++) f.box(o.low,.081,.129,.995+.035*i,1.008+.035*i,.16,.163,GREEN,8);
}

function handrail(o: HouseOut, sign: number) {
  const [x,z,u,v] = railings[sign], f = streetFace(x,z,u,v);
  const s = o.low, l = f.L, n = Math.round(l/1.07);
  const foot = (a: number) => ascent(100*f.x(a),100*f.z(a))/100;
  const p = (a: number,h: number,d = 0) => f.p(a,foot(a)+h,d);
  for (let i=0; i<=n; i++) {
    const a = i*l/n, h = foot(a);
    f.box(s,a-.027,a+.027,h-.08,h+1.046,-.027,.027,INK,31);
    f.box(s,a-.055,a+.055,h-.033,h+.037,-.058,.058,COPING,31);
    if (!i) continue;
    const b = (i-1)*l/n;
    o.stops.push(f.x(b),f.z(b),f.x(a),f.z(a),foot(b)-.18,h+1.05);
    for (const y of [.135,1.027]) bar(s,p(b,y),p(a,y),.031,.031,6,INK);
    for (let k=1; k<8; k++) {
      const c = b+(a-b)*k/8;
      bar(s,p(c,.138),p(c,1.025),.012,.012,4,INK);
    }
    if (sign && i > 1) {
      // On the left of the slope a series of street maps. Our maps
      // are small diagrams of the way under the tracks.
      const paper = i%2 ? WASH : CHALK;
      const band = (j:number,k:number,y:number,r:number,c:Paint,d:number) =>
        s.quad(p(a-j,y,d),p(a-k,y,d),p(a-k,r,d),p(a-j,r,d),c);
      band(.038,a-b-.038,.18,.883,INK,-.035);
      band(.093,a-b-.093,.326,.836,paper,-.043);
      for (let k=0;k<7;k++) band(.13+k*.093,.144+k*.093,.345,.821,STEEL,-.048);
      band(.112,a-b-.112,.521,.57,i%2?BLUE:RED,-.053);
      band(.13,.368,.237,.263,WHITE,-.041);
    }
  }
}

function ivy(o: HouseOut,f: Plane,y: number, over = false) {
  const n = Math.ceil(f.L/.31);
  f.box(o.solids,0,f.L,y-.13,y+.155,-.184,.141,LEAVES[3]);
  for (let j=0; j<n; j++) {
    const a = (j+.5)*f.L/n, w = .15+.095*hash(j,n,88);
    const c = LEAVES[j%4], p = (x: number,v: number,d: number) => f.p(a+x,y+v,d);
    const v = hash(j,n,71), bottom = over ? -.147-v*.23 : -.23-(v>.77 ? .44+v*.39 : v*.28);
    const h = .18+.29*hash(j,n,41);
    o.low.quad(p(-w,bottom*.33,.164),p(w,-.21,.157),p(w,h,.075),p(-w,h*.83,.07),outer(c));
    o.low.quad(p(-w*.38,bottom,.15),p(w*.177,bottom+.085,.171),p(w,.21,.195),p(-w,.13,.18),outer(c));
    o.low.quad(p(-w,.021,.28),p(w,.073,.34),p(w,h*.92,-.1),p(-w,h,-.06),outer(c));
  }
}

// A double head clipped to the jamb and rail at the south side of
// the eastern ramp. Its post shares the end upright of that rail.
function lamp(s: Solids) {
  const [x,z] = railings[1], h = ascent(100*x,100*z)/100;
  s.tube(x,z,h-.08,h+3.272,.064,.048,8,STEEL);
  s.tube(x,z,h+.063,h+.432,.082,.073,8,COPING);
  for (const y of [1.265,2.317,2.435,2.994,3.135]) s.tube(x,z,h+y,h+y+.032,.061,.061,8,INK);
  for (const k of [-1,1]) {
    const u = x+k*.308, y = h + (k<0 ? 2.383 : 3.074);
    bar(s,[x,y-.045,z],[u,y+.046,z],.031,.031,6,STEEL);
    s.tube(u,z,y-.084,y+.067,.156,.102,10,WASH);
    s.tube(u,z,y-.115,y-.084,.146,.159,10,GLASS);
    s.tube(u,z,y+.093,y+.217,.173,.102,10,INK);
    s.tube(u,z,y+.059,y+.096,.052,.118,9,STEEL);
  }
}

export function eastPortal(o: HouseOut) {
  const s = o.solids;
  // Return the head beam on both retaining walls. The southern corner
  // is 1.4 metres further out than the northern one.
  const front = streetFace(30.77,74.69,29.37,71.14);
  for (const f of [streetFace(32.98,74.6,30.77,74.69),front,streetFace(29.37,71.14,31.47,71.08)]) {
    if (f !== front) f.box(s,0,f.L,34.89,37.152,-.056,.054,WASH,31);
    f.box(s,-.015,f.L+.015,37.11,37.547,-.138,.148,STEEL,63);
    f.box(o.low,-.024,f.L+.024,37.127,37.527,.147,.162,CHALK);
    for (let n=.018; n<f.L; n+=1.56) f.box(o.low,n,n+.014,37.122,37.545,.162,.175,INK,8);
    ivy(o,f,37.692,f === front);
  }
  for (const f of [streetFace(31.47,71.08,29.45,62.09),streetFace(34,78.25,32.98,74.6)]) {
    f.box(s,0,f.L,35.18,38.851,-.082,.034,WASH,31);
    f.box(s,.02,f.L-.02,36.779,38.85,.03,.055,CHALK);
    f.box(o.low,.012,f.L-.012,36.449,36.683,.027,.204,COPING,59);
    f.box(o.low,.008,f.L-.008,36.634,36.707,.087,.246,WASH,59);
    for (let i=1; i<f.L; i+=1.54) f.box(o.low,i,i+.012,36.799,38.843,.055,.067,STEEL,8);
    ivy(o,f,36.853);
    ivy(o,f,38.894);
  }
  handrail(o,0);
  handrail(o,1);
  lamp(o.low);
  waypost(o);
}

// Electrical riser on the right jamb of the west mouth. Name and
// direction only, with an original diagram in place of the fine print.
function riser(s: Solids) {
  const f = streetFace(107.95,76.06,107.95,76.727);
  f.box(s,0,f.L,34.987,37.224,-.233,.054,CHALK,59);
  f.box(s,.006,.146,35.091,37.118,.046,.087,WASH);
  f.box(s,.006,.149,36.688,36.701,.077,.091,DAMP,8);
  f.box(s,.18,.523,35.857,36.371,.043,.065,STEEL);
  f.box(s,.194,.51,35.876,36.348,.065,.072,WHITE,8);
  letters(s,f,'角筈ガード',.203,.498,36.216,36.288,.077,GREEN,WORDS,.45);
  letters(s,f,'東口',.34,.49,36.065,36.133,.077,INK,WORDS,.42);
  s.tri(f.p(.208,36.094,.077),f.p(.279,36.046,.077),f.p(.279,36.141,.077),BLUE);
  for (let k = 0; k<4; k++) {
    const y = 35.921+.029*k;
    f.box(s,.211,k%2?.471:.492,y,y+.009,.072,.077,k===1?RED:INK,8);
  }
  const at = (y: number) => f.p(.59,y,.092);
  bar(s,at(35.278),at(37.25),.023,.023,8,CHALK);
  for (const y of [35.496,36.196,36.841]) bar(s,at(y),at(y+.033),.03,.03,8,COPING);
  f.box(s,.529,.653,35.245,35.411,.034,.136,WASH);
  // Clip the right return all the way back over the end of the
  // riser. Tile joints and the bottom of the display stop here.
  const q = streetFace(108.229,76.066,107.945,76.055);
  q.box(s,0,q.L,35.019,37.113,-.041,.063,WASH);
  q.box(s,.004,q.L,36.692,36.702,.063,.07,DAMP,8);
  q.box(s,.003,q.L,35.017,35.155,.043,.069,DAMP);
}

// Advertising cases on the western wall. Each is a little abstract
// still life, lit by its own short arm. They share the ledge behind the
// existing step and do not project as far as the wire fence opposite.
function poster(s: Solids, f: Plane, u: number, w: number, y: number, j: number) {
  const a = u-w, b = u+w, c = [BLUE,RED,GREEN,GOLD,RUST][j%5];
  const box = (l: number,r: number,v: number,h: number,d: number,t: Paint) =>
    f.box(s,l,r,y+v,y+h,d-.007,d,t,8);
  f.box(s,a,b,y,y+1.13,-.036,.038,INK);
  box(a+.021,b-.021,.116,1.109,.041,j%2?WHITE:c);
  const field = j%2?c:WHITE;
  if (j%3) {
    for (let i=0; i<4; i++) {
      const q = .239+.204*i;
      box(a+.062,b-.062,q,q+.114,.045,field);
      box(a+.11,b-.202,q+.059,q+.087,.05,j%2 ? WHITE : c);
    }
  } else {
    const p = (k: number,r: number,d: number) => f.p(u+r*Math.cos(k*Math.PI/8),y+.665+r*Math.sin(k*Math.PI/8),d);
    for (let i=0; i<16; i++) {
      s.tri(f.p(u,y+.665,.047),p(i,w*.812,.047),p(i+1,w*.812,.047),field);
      s.quad(p(i,w*.47,.052),p(i,w*.72,.052),p(i+1,w*.72,.052),p(i+1,w*.47,.052),GOLD);
    }
  }
  box(a+.044,a+.16,.042,.083,.043,WHITE);
  box(b-.19,b-.037,.053,.067,.043,WHITE);
  const edge = 38.772;
  f.box(s,u-.051,u+.051,edge-.08,edge+.323,-.095,-.016,STEEL,63);
  bar(s,f.p(u,edge+.286,-.04),f.p(u,edge+.227,.528),.019,.019,6,STEEL);
  f.box(s,u-.116,u+.116,edge+.171,edge+.26,.422,.612,WASH,63);
  f.box(s,u-.104,u+.104,edge+.163,edge+.178,.429,.591,GLASS,32);
}

function lantern(s: Solids) {
  // The little square lantern stands against the wall in the angle.
  const [x,z] = screen[4], h = 35.032;
  s.tube(x,z,h-.07,h+3.434,.059,.041,8,INK);
  s.tube(x,z,h+.04,h+.306,.082,.066,8,BASE);
  for (const y of [.95,1.815,3.273]) s.tube(x,z,h+y,h+y+.044,.071,.071,8,INK);
  s.tube(x,z,h+3.432,h+3.767,.143,.223,4,GLASS);
  s.tube(x,z,h+3.419,h+3.473,.141,.143,4,INK);
  s.tube(x,z,h+3.75,h+3.914,.297,.041,4,INK);
  s.tube(x,z,h+3.897,h+3.982,.039,.018,6,INK);
  for (let i=0;i<4;i++) {
    const a = i*Math.PI*.5;
    const p = (r:number,y:number) => [x+r*Math.cos(a),h+y,z+r*Math.sin(a)] as [number,number,number];
    bar(s,p(.142,3.452),p(.225,3.774),.012,.013,4,INK);
  }
}

function display(o: HouseOut) {
  for (let i=1; i<screen.length; i++) {
    const [x,z] = screen[i-1], [u,v] = screen[i];
    const f = streetFace(u,v,x,z), y = descent(v*100)/100;
    const s = o.low, top = 38.77;
    f.box(o.solids,-.019,f.L+.019,y-.13,top,-.121,.028,CHALK,31);
    f.box(s,-.024,f.L+.024,top,top+.036,-.16,.041,STEEL,31);
    // The existing step is the foot of the screen. Extend the same
    // line vertically so a high body meets the back of it as well.
    o.stops.push(x,z,u,v,y-.16,top+.03);
    if (i <= 3) {
      f.box(s,-.018,f.L+.018,y-.084,y+.634,-.09,.043,TILE);
      f.box(s,-.013,f.L+.013,y+.618,y+.673,-.07,.058,COPING);
      const n = Math.max(1,Math.round(f.L/.807));
      for (let j=0; j<n; j++) {
        const a = f.L*j/n, b = f.L*(j+1)/n;
        f.box(s,a,a+.013,y-.07,y+.618,.043,.046,DAMP,8);
        poster(s,f,(a+b)/2,(b-a)*.48,y+1.038,i*7+j);
      }
    } else {
      f.box(s,-.02,f.L+.02,y-.064,y+.306,-.079,.045,DAMP);
      if (i === screen.length-1) {
        f.box(s,.055,f.L-.055,y+.86,y+2.884,.021,.036,WASH);
        f.box(s,.07,f.L-.07,y+.878,y+2.868,.036,.042,CHALK,8);
        letters(s,f,'新宿',.197,.987,y+2.014,y+2.348,.048,BLUE,WORDS,.45);
        f.box(s,.176,1.034,y+1.91,y+1.938,.044,.048,RED,8);
        for (let j=0;j<6;j++) f.box(s,.183,j%2?.878:1.149,y+1.192+j*.073,y+1.206+j*.073,.044,.049,BASE,8);
      }
    }
  }
}

export function westPortal(o: HouseOut, roofs?: number[]) {
  const f = streetFace(107.95,73.80,107.95,76.06), s = o.low;
  // The face seen from 柳通り runs from the corner of the retaining
  // wall across the turn to the shop screen. The measured opening in
  // the ballast is further in. Keep that wall under the overhang.
  const cheek = streetFace(107.21,72.11,107.95,73.80);
  cheek.box(o.solids,0,cheek.L,34.928,37.163,-.057,.028,WASH,31);
  const brow = streetFace(106.73,71.80,106.37,76.775);
  const end = streetFace(106.37,76.775,107.95,76.06);
  const a = brow.p(0,37.154,0), b = f.p(0,37.11,0), c = f.p(f.L,37.11,0), d = brow.p(brow.L,37.154,0);
  o.solids.quad(a,b,c,d,WASH);
  o.solids.quad(brow.p(brow.L,38.353,0),f.p(f.L,38.353,0),f.p(0,38.353,0),brow.p(0,38.353,0),STEEL);
  brow.box(s,-.021,.021,38.32,39.353,-.083,.021,GREEN,63);
  if (roofs) roofs.push(a[0],a[2],b[0],b[2],c[0],c[2],d[0],d[2],37.154);
  for (const q of [brow,end]) {
    q.box(o.solids,-.023,q.L+.024,37.148,38.358,-.122,.073,CHALK,63);
    q.box(s,-.024,q.L+.024,37.148,37.2,-.043,.105,STEEL,63);
    q.box(s,-.024,q.L+.024,38.324,38.391,-.108,.083,INK,31);
    q.box(s,0,q.L,38.371,39.316,-.078,-.064,NET,12);
    const n = Math.round(q.L/1.13);
    for (let j=0;j<=n;j++) {
      const u = j*q.L/n;
      q.box(s,u-.019,u+.019,38.335,39.367,-.097,-.046,GREEN,31);
      q.box(s,u-.006,u+.006,37.137,38.325,.07,.081,COPING,8);
    }
    q.box(s,-.018,q.L+.018,39.316,39.353,-.09,-.053,GREEN,63);
    for (let j=0;j<3;j++) {
      const u = .08+j*(q.L-.16)/2;
      q.box(s,u-.011,u+.011,37.189,37.214,.073,.08,DAMP,8);
    }
  }
  riser(s);
  display(o);
  lantern(s);
}
