import { letters } from './guardWestType';
import type { HouseOut } from './houses';
import { hash, paint, STUFF, type Solids } from './mesh';
import { SIGNS } from './omoideSigns';
import { bar } from './shapes';
import type { Plane } from './shops';
import { ALU, BLACK, END, INK, PEARL, STEEL, WHITE, panel } from './westStorePlan';
import { STORE_NAME, petals, stationBoard } from './westStoreSign';

// The two sides of the tall eastern plant room follow roof 15.
// It stands almost 29 m back from the long garden parapet.
export function stationTower(out: HouseOut, f: Plane, west: Plane, near: boolean) {
  const s = out.solids;
  // Hood and fascia of the sign in front of the penthouse.
  f.box(s,.2,16.79,35.11,44.721,-2.44,-.03,PEARL,63);
  f.box(s,1.32,15.39,35.41,44.46,-.054,.035,STEEL);
  panel(s,f,1.51,15.2,35.57,44.31,.058,WHITE);
  f.box(s,3.12,13.41,35.69,44.37,.052,.162,ALU);
  panel(s,f,3.23,13.3,35.78,44.285,.177,WHITE);
  petals(s,f,8.25,40.93,3.46,.221,INK);
  letters(s,f,STORE_NAME,4.61,11.95,36.19,38.273,.22,INK,SIGNS,.741);
  stationBoard(out,f,1.42,15.431,45.08,.138,near);
  for(let k=0;k<=5;k++) {
    const x = 1.87+2.607*k;
    f.box(s,x-.068,x+.068,44.68,48.29,-.863,-.457,STEEL,63);
  }
  panel(s,west,-14.07,146.28,33,44.7,-28.26,PEARL);
  if (!near) return;
  for(let k=0;k<38;k++) {
    const y=35.2+.242*k;
    for (const [a,b] of [[.238,1.32],[15.39,16.71]]) panel(s,f,a,b,y,y+.058,.013,ALU);
  }
  for(let k=0;k<46;k++) {
    const y=33.06+.252*k;
    panel(s,west,-14.07,146.28,y,y+.054,-28.23,ALU);
  }
  for (const x of [3.06,13.47]) f.box(s,x-.054,x+.054,35.73,44.39,.051,.301,STEEL);
}

const LEAVES = ['#435832','#597239','#718548','#5e7443','#394f2d'].map(t => paint(t,STUFF.leaf));
const FENCE = paint('#424d4c',STUFF.glass), DECK = paint('#a88567',STUFF.wood);

function parapet(s: Solids, f: Plane, length: number, near: boolean) {
  panel(s,f,0,length,33.55,35.105,.107,FENCE);
  f.box(s,0,length,33.476,33.621,.04,.305,ALU);
  f.box(s,0,length,35.064,35.164,-.104,.21,ALU);
  // The outline of roof 1 protrudes as far as d=0.06 on the west.
  const bays = Math.round(length/2.23);
  for(let i=0;i<=bays;i++) {
    const x = length*i/bays;
    if (near) f.box(s,x-.044,x+.044,33.534,35.08,.062,.211,STEEL,11);
    else panel(s,f,x-.062,x+.062,33.605,35.072,.146,ALU);
  }
  if (!near) return;
  for(let i=0;i<bays;i++) {
    const a=length*i/bays, b=length*(i+1)/bays;
    // A strip of planting is visible through the tinted screen.
    const y = 34.78+hash(13,i)*.291;
    panel(s,f,a+.052,b-.052,33.67,y,.118,LEAVES[i%LEAVES.length]);
  }
  bar(s,f.p(0,34.07,.193),f.p(length,34.07,.193),.04,.04,4,ALU);
}

// A low, asymmetric crown around each planted stem. Faces point up
// above the shoulder and down beneath it, including from the tracks.
function crown(s: Solids, f: Plane, x: number, d: number, rise: number, width: number, n: number) {
  const b = f.p(x,33.5,d), t = f.p(x+.176,33+rise,d+.104);
  bar(s,f.p(x,33,d),f.p(x,34.33,d),.101,.061,5,DECK);
  const point = (i: number) => {
    const k = i%n, a = 2*Math.PI*k/n, r = width*(.897+.24*hash(55,k,x));
    return f.p(x+Math.cos(a)*r,33.28+rise*(.41+.222*hash(k,96,x)),d+Math.sin(a)*r);
  };
  for(let k=0;k<n;k++) {
    const p = point(k), q = point(k+1);
    s.tri(t,q,p,LEAVES[1+k%3]);
    s.tri(b,p,q,LEAVES[k%2===0 ? 0 : 4]);
  }
}

function shade(s: Solids, f: Plane, x: number, d: number) {
  // Canvas over garden tables. Eight sloping facets and the valance.
  bar(s,f.p(x,33,d),f.p(x,36.2,d),.045,.045,6,BLACK);
  f.box(s,x-.71,x+.71,33.68,33.77,d-.59,d+.59,DECK,63);
  for(const side of [-1,1]) {
    const z = d+side*.883;
    f.box(s,x-.75,x+.75,33.384,33.479,z-.175,z+.175,DECK,63);
    for (const u of [x-.544,x+.544]) f.box(s,u-.062,u+.062,33,33.38,z-.134,z+.134,STEEL,63);
  }
  const p = (a: number, y: number) => f.p(x+1.89*Math.cos(a*Math.PI/4),y,d+1.89*Math.sin(a*Math.PI/4));
  const top = f.p(x,36.23,d);
  for (let i=0;i<8;i++) {
    const u = p(i,35.44), v = p(i+1,35.44);
    s.tri(top,v,u,WHITE);
    s.tri(top,u,v,PEARL);
    s.quad(v,u,p(i,35.303),p(i+1,35.303),PEARL);
  }
}

export function storeGarden(s: Solids, north: Plane, corner: Plane, f: Plane, near: boolean) {
  for (const q of [north,corner,f]) parapet(s,q,q===f ? END : q.L,near);
  for (const x of [36.62,39.43,42.24]) {
    bar(s,f.p(x,33,-6.13),f.p(x,40.13,-6.13),.082,.053,6,ALU);
    f.box(s,x-.123,x+.123,33,33.567,-6.25,-6,ALU);
  }
  for(const [a,b] of [[1.02,22.85],[27.1,63.4],[67.33,89.72],[104.84,143.93]]) {
    f.box(s,a,b,33,33.71,-4.04,-1.24,PEARL,63);
    f.box(s,a+.14,b-.14,33.59,34.865,-3.904,-1.42,LEAVES[0],31);
    const n = Math.round((b-a)/1.73);
    for (let i=0;i<n;i++) {
      const x = a+(b-a)*(i+.5)/n;
      crown(s,f,x,-2.56,2.16+hash(97,i,x)*.98,1.17,near ? 8 : 5);
    }
  }
  for(const x of [19,21,23,25,27,29,31,33,35]) {
    crown(s,north,x,-3.71,x===25 ? 4.07 : 2.65+hash(682,x)*.473,1.291,near ? 8 : 5);
  }
  for(const x of [6,21,49,57,76,89,93,102,111,139]) {
    crown(s,f,x,-8.44,3.56+hash(53,x)*.883,1.73,near ? 9 : 5);
  }
  if (!near) return;
  for(const [a,b] of [[6.3,31],[104,127]]) {
    f.box(s,a,b,32.993,33.053,-24.7,-10.89,DECK,27);
    for(let j=0;j<4;j++) for(let k=0;k<2;k++) shade(s,f,a+3.86+j*5.4,-14.71-6.31*k);
  }
}
