// The upper fork, inbound from Route 4. Measurements and the two
// photographic references are in docs/realism/nishi-jct.md. Use the
// road in the game for the absolute heights at the fork.
import type { Storey } from './floors';
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { forkInk } from './nishiJctForkInk';
import { hasNishiFork } from './nishiJctForkPlan';
import { junctionLetter, type Letter } from './nishiJctLetters';
import { mitred, sweep } from './rims';
import type { StructureOut } from './structures';

const kerb = paint('#989990',STUFF.concrete), bed = paint('#75766f',STUFF.concrete);
const metal = paint('#969d9b',STUFF.galv), foot = paint('#565c5b',STUFF.paint);
const white = paint('#e3e1d6',STUFF.worn), red = paint('#b53121',STUFF.paint);
const crimson = paint('#a01922',STUFF.paint), azure = paint('#155e94',STUFF.paint);
const stamp = paint('#f2f1dc',STUFF.paint), black = paint('#282628',STUFF.paint);
const amber = paint('#ff9821',STUFF.lamp), ochre = paint('#df9527',STUFF.paint);

// S along the straight from the start of the painted gore, D right.
// Tile-local metres in (-2048,1920). This basis is also the one used
// for the cross sections in tools/city/nishi-fork-fit.py.
const U = .8221020879655908, V = -.5693401065818356;
export function atUpperFork(s: number, d: number): [number,number] {
  return [26.145+s*U-d*V,51.18+s*V+d*U];
}

export function nishiFork(o: StructureOut, floor: Storey, far: boolean) {
  if (!hasNishiFork(o.corner, floor.floor)) return;
  const { solids, low } = o;
  const height = (s: number,d: number) => {
    const [x,z] = atUpperFork(s,d);
    return floor.h.at(x*100,z*100)/100;
  };
  const base = height(31,-.8);
  const point = (s: number,d: number,h: number): V3 => {
    const [x,z] = atUpperFork(s,d);
    return [x,base+h,z];
  };
  function box(out: Solids, s: number,d: number, y: number,top: number, length: number,width: number,
    c: Paint, faces = 63) {
    const [x,z] = atUpperFork(s,d);
    out.box(x,z,base+y,base+top,length,width,U,V,c,faces);
  }
  function stop(s: number,d: number,t: number,e: number,h: number) {
    if (!far) o.stops.push(...atUpperFork(s,d), ...atUpperFork(t,e), base-.35,base+h);
  }
  function plate(out: Solids, s: number,d: number,h: number, width: number,depth: number, c: Paint) {
    const a = d-width/2, b = d+width/2, p = h-depth/2, q = h+depth/2;
    out.quad(point(s,a,p),point(s,b,p),point(s,b,q),point(s,a,q),c);
  }

  // The two rails turn away from one another. Run the paving behind
  // them into the foot of the acoustic screen at the back of the deck.
  const sections = [
    [29.755,-1.85,.31], [31.01,-2.12,.56], [33.4,-3.41,1.59], [38.22,-5.94,3.38],
  ];
  for (let i=1;i<sections.length;i++) {
    const [a,b,c] = sections[i-1], [u,v,w] = sections[i];
    const t = i === sections.length-1 ? u+.15 : u;
    solids.quad(point(a,b,.15),point(a,c,.15),point(t,w,.15),point(u,v,.15),bed);
    for (const [s,d,r,e] of [[u,v,a,b],[a,c,t,w]]) {
      solids.quad(point(s,d,-.08),point(r,e,-.08),point(r,e,.15),point(s,d,.15),kerb);
      stop(s,d,r,e,1.34);
    }
  }
  const [s0,l0,r0] = sections[0];
  solids.quad(point(s0,l0,-.08),point(s0,r0,-.08),point(s0,r0,.15),point(s0,l0,.15),kerb);
  stop(s0,l0,s0,r0,.97);

  // The corrugations of the steel beam and the heels of its posts.
  for (const side of [-1,1]) {
    const left = side < 0;
    const [a,b] = atUpperFork(31.03,left ? -2.04 : .43);
    const [c,d] = atUpperFork(38.02,left ? -5.66 : 3.10);
    const rim = mitred({ x:left?[c,a]:[a,c], z:left?[d,b]:[b,d], y:[base,base], nx:[], nz:[], closed:false });
    const profile = far ? [[0,.78],[0,1.23],[-.09,1.23],[-.09,.78]] :
      [[-.10,.785],[-.04,.785],[.017,.866],[.017,.900],[-.062,1.01],
       [.017,1.11],[.017,1.16],[-.04,1.231],[-.10,1.231],[-.10,.785]];
    sweep(solids,rim,0,0,() => profile.map(([x,y]) => [x,base+y]),metal,far);
    const count = far ? 2 : 4;
    for (let i=0;i<=count;i++) {
      const t = .016 + .968*i/count;
      const x = a+(c-a)*t-.178*rim.nx[0], z = b+(d-b)*t-.178*rim.nz[0];
      solids.tube(x,z,base+.14,base+1.208,.084,.084,far ? 4 : 8,metal);
      if (far) continue;
      low.box(x,z,base+.144,base+.186,.236,.236,U,V,foot);
      low.box(x+.069*rim.nx[0],z+.069*rim.nz[0],base+.96,base+1.06,.096,.22,U,V,metal);
      low.tube(x,z,base+1.205,base+1.248,.092,.088,8,foot);
    }
  }

  // The plate just behind the first row of drums. Opposite slopes
  // meet on the centreline. Clip both ends to keep each stripe flush.
  const mid = -.77;
  box(solids,30.36,mid,.145,.92,1.12,2.08,white,29);
  for (const dir of [-1,1]) {
    const at = (d: number,v: number) => point(29.80,mid+dir*d,.15+v*.77);
    const edge = (d: number, t: number) => Math.max(0,Math.min(1.04,d+.51*t));
    const band = (a: number,b: number,c: Paint) => {
      const levels = [0,1];
      for (const k of [a,b]) for (const end of [0,1.04]) {
        const t = (end-k)/.51;
        if (t > 0 && t < 1) levels.push(t);
      }
      levels.sort((v,w) => v-w);
      for (let j=1;j<levels.length;j++) {
        const y = levels[j-1], z = levels[j];
        if (z-y<1e-6) continue;
        const l = edge(a,y), r = edge(b,y), u = edge(a,z), v = edge(b,z);
        const p = at(l,y), q = at(r,y), t = at(v,z), w = at(u,z);
        if (r-l>1e-6) solids.tri(p,dir>0?q:t,dir>0?t:q,c);
        if (v-u>1e-6) solids.tri(p,dir>0?t:w,dir>0?w:t,c);
      }
    };
    const step = far ? .51 : .173;
    for (let j=-3;j*step<1.04;j++) band(step*j,step*(j+1),j%2 ? white : red);

    // Daymarks mounted on both beam ends, over the red stripes.
    const d = mid+dir*1.07;
    box(solids,31.09,d,.149,1.68,.12,.194,white);
    if (!far) {
      const a = d-.097, b = d+.097;
      low.quad(point(31.006,a,1.49),point(31.006,b,1.24),point(31.006,b,1.41),point(31.006,a,1.66),red);
      box(low,31.09,d,1.678,1.703,.139,.216,foot,31);
    }
  }

  // A free-standing red cushion at the upstream end. The downwards
  // chevrons sit on its square face, two skids lock it to the deck.
  const tip = -.60;
  const arch = [[-.345,.015],[-.345,.64],[-.309,.755],[-.19,.827],[0,.858],
    [.19,.827],[.309,.755],[.345,.64],[.345,.015]];
  const nose = (s: number,i: number) => point(s,tip+arch[i][0],arch[i][1]);
  for (let i=1;i<arch.length-1;i++) {
    solids.tri(nose(26.43,0),nose(26.43,i+1),nose(26.43,i),crimson);
    solids.tri(nose(27.72,0),nose(27.72,i),nose(27.72,i+1),crimson);
  }
  const ribs = far ? [26.43,27.72] : [26.43,26.59,26.75,26.92,27.08,27.25,27.41,27.57,27.72];
  for (let j=1;j<ribs.length;j++) for (let i=1;i<arch.length;i++) {
    const a = ribs[j-1], b = ribs[j];
    solids.quad(nose(a,i-1),nose(a,i),nose(b,i),nose(b,i-1),j%2 ? crimson : white);
  }
  for (const dir of [-1,1]) {
    const d = tip+dir*.345;
    box(solids,27.08,tip+dir*.19,-.094,.073,1.37,.112,foot,31);
    stop(26.43,d,27.72,d,.9);
    if (far) continue;
    for (const h of [.10,.329,.558]) {
      const a = dir>0 ? tip : tip-.168, b = dir>0 ? tip+.168 : tip;
      const y = dir>0 ? h : h+.156, z = dir>0 ? h+.156 : h;
      low.quad(point(26.408,a,y),point(26.408,b,z),point(26.408,b,z+.088),point(26.408,a,y+.088),stamp);
    }
    box(low,27.1,d+dir*.025,.12,.179,.94,.054,foot);
    for (const s of [26.51,27.65]) {
      box(low,s,d+dir*.005,.03,.219,.064,.061,metal);
      box(low,s,d+dir*.006,-.061,.049,.123,.139,foot,31);
    }
  }
  stop(26.43,tip-.345,26.43,tip+.345,.9);
  stop(27.72,tip-.345,27.72,tip+.345,.9);

  // Pairs of sand drums by the back of each rail, each with two
  // dark retaining straps. The diagonal bands continue round the
  // circumference, sharing their boundaries with the white plastic.
  for (const side of [-1,1]) for (let j=0;j<2;j++) {
    const s = 36.61+j*.78, d = side<0 ? -5.54-.4*j : 3.16+.295*j;
    const [x,z] = atUpperFork(s,d), y = height(s,d);
    const n = far ? 6 : 12, r = .346;
    const ring = (i: number,h: number) => {
      const a = 2*Math.PI*(i/n+(far ? 0 : .265*h));
      return [x+r*Math.cos(a),y+h,z+r*Math.sin(a)] as V3;
    };
    const steps = far ? 1 : 4;
    for (let i=0;i<n;i++) {
      for (let k=0;k<steps;k++) {
        const a = -.03+.774*k/steps, b = -.03+.774*(k+1)/steps;
        solids.quad(ring(i,a),ring(i,b),ring(i+1,b),ring(i+1,a),i%2 ? white : red);
      }
    }
    solids.tube(x,z,y+.72,y+.782,.36,.354,far ? 6 : 12,ochre);
    if (!far) {
      const strap = .368;
      for (const h of [.19,.51]) low.tube(x,z,y+h,y+h+.036,strap,strap,14,black,false);
      // Circumscribe both straps. Chords through the shell left the
      // tyre inside a band at the middle of each side.
      const b = strap/Math.cos(Math.PI/n);
      const stopPoint = (i: number): [number,number] =>
        [x+b*Math.cos(2*Math.PI*i/n),z+b*Math.sin(2*Math.PI*i/n)];
      for (let i=0;i<n;i++) o.stops.push(...stopPoint(i),...stopPoint(i+1),y-.28,y+.82);
      low.tube(x,z,y+.777,y+.813,.083,.075,10,foot);
    }
  }

  // Amber two-lens beacon. A recessed, unlit lower lens and one
  // illuminated upper lens. No dynamic light or new signal phase.
  const centre = -.73;
  box(solids,31.20,centre,.149,1.08,.176,.178,metal,15);
  box(solids,31.18,centre,.99,1.852,.304,.42,ochre);
  if (far) plate(solids,30.996,centre,1.638,.196,.196,amber);
  else {
    box(low,31.20,centre,.148,.207,.35,.335,foot,31);
    box(low,31.39,centre,1.016,1.745,.138,.278,metal);
    box(low,31.48,centre,1.097,1.68,.067,.236,foot);
    for (const [h,c] of [[1.224,black],[1.638,amber]] as const) {
      const circle = (i: number, r: number,s: number) => point(s,centre+r*Math.cos(i*Math.PI/8),h+r*Math.sin(i*Math.PI/8));
      for (let i=0;i<16;i++) {
        low.quad(circle(i,.138,31.01),circle(i+1,.138,31.01),circle(i+1,.104,30.985),circle(i,.104,30.985),foot);
        low.tri(circle(i,.104,30.985),circle(i+1,.104,30.985),point(30.968,centre,h),c);
        if (i>=8) continue;
        low.quad(circle(i,.144,31.024),circle(i+1,.144,31.024),circle(i+1,.144,30.902),circle(i,.144,30.902),ochre);
        low.quad(circle(i,.132,30.902),circle(i+1,.132,30.902),circle(i+1,.132,31.024),circle(i,.132,31.024),black);
        low.quad(circle(i,.144,30.902),circle(i+1,.144,30.902),circle(i+1,.132,30.902),circle(i,.132,30.902),ochre);
      }
    }
  }

  // A common post and two aluminium channels clamp the separate
  // panels together from behind. The text uses the same strokes as
  // the carriageway. Seen from the driver's seat the strokes lie
  // in front of the coloured face and the steel finishes behind it.
  const post = -.816, [x,z] = atUpperFork(32.71,post);
  solids.tube(x,z,base+.14,base+3.349,.083,.083,far ? 5 : 10,metal);
  if (far) box(solids,32.59,post,2.58,2.73,.176,1.2,metal);
  else {
    low.tube(x,z,base+.14,base+.252,.166,.15,12,foot);
    low.tube(x,z,base+3.343,base+3.382,.097,.092,10,foot);
    for (const h of [2.586,3.173]) {
      box(low,32.566,post,h-.043,h+.043,.122,2.054,metal);
      box(low,32.708,post,h-.067,h+.067,.213,.185,foot);
    }
  }
  for (const dir of [-1,1]) {
    const a = post+dir*.555, left = dir<0;
    box(solids,32.45,a,2.414,3.341,.124,1.069,metal,61);
    plate(solids,32.388,a,2.8775,1.069,.927,left ? crimson : azure);
    if (far) continue;
    const text: Letter[] = left ? ['東','北','道'] : ['東','名'];
    text.forEach((letter,j) => {
      const d = a+(j-(text.length-1)/2)*(left ? .324 : .451);
      for (const face of forkInk(junctionLetter[letter])) {
        const vertices = face.map(([u,v]) => point(32.366,d+(u-50)*.00302,3.261-v*.00314));
        for (let i=1;i<vertices.length-1;i++) {
          const [u,v] = face[0], [b,c] = face[i], [e,f] = face[i+1];
          if ((e-u)*(c-v)-(b-u)*(f-v) > .01) low.tri(vertices[0],vertices[i],vertices[i+1],stamp);
        }
      }
    });
    // The arrowheads point away from one another, above the two rails.
    const arrow = (u: number,h: number) => point(32.366,a+dir*u,h);
    const p = arrow(-.18,2.551), q = arrow(-.078,2.471);
    const neck = (u: number) => arrow(u,2.813-(u+.137)*.237/.32);
    const b = neck(.074), c = neck(-.029);
    const m = arrow(-.137,2.813), t = arrow(.175,2.919), w = arrow(.183,2.576);
    if (left) {
      low.quad(q,p,c,b,stamp);
      low.tri(m,t,w,stamp);
    } else {
      low.quad(p,q,b,c,stamp);
      low.tri(w,t,m,stamp);
    }
  }
}
