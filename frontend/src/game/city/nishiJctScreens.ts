// Curved noise screens at 西新宿JCT. The model's ramps and those in
// the Tokyo survey do not have the same grade. Use heights above the
// *local* road. See docs/realism/nishi-jct.md for the 64 cross sections.
import { along, SCREEN_FOOT } from './bridges';
import { FLOOR, type Floor } from './format';
import { paint, STUFF, type Paint, type V3 } from './mesh';
import { hasNishiNose } from './nishiJctGrade';
import { sweep, type Rim } from './rims';
import type { StructureOut } from './structures';

const NORMAL = 3.15, HIGH = 4.10;
const back = paint('#bec3c4', STUFF.paint), face = paint('#b5b7b3', STUFF.paint);
const joint = paint('#898e8c', STUFF.paint), rim = paint('#8c9699', STUFF.galv);
const steel = paint('#657076', STUFF.paint), shoe = paint('#929795', STUFF.galv);

type Profile = 'plain' | 'approach' | 'exit' | 'lower' | 'upper' | 'join' | 'under' | 'north';
// Deck, then the two ends in metres from the tile corner. Match complete
// rims, not road names: the main line also passes through these tiles.
type Span = [number, number, number, number, number, Profile?];
const spans: Record<string, Span[]> = {
  '-2176/1792': [
    [7,128,50.73,88.1,0], [7,80.12,0,128,68.47,'north'],
    [8,128,52.48,79.96,0], [8,70.86,0,128,71.62],
  ],
  '-2048/1792': [
    [7,0,68.47,48.54,128], [7,61.18,128,0,50.73,'approach'],
    [8,0,71.62,43.14,128], [8,57.07,128,0,52.48,'exit'],
  ],
  '-2048/1920': [
    [7,48.54,0,0,95.94], [7,0,105.87,117.02,128,'join'], [7,128,117.91,61.18,0,'lower'],
    [8,43.14,0,0,65.09], [8,0,80.55,120.1,128], [8,128,111.19,57.07,0,'upper'],
  ],
  '-1920/1920': [[7,1.6,128,0,117.91,'under'], [8,4.01,128,0,111.19]],
  '-2048/2048': [
    [7,120.48,128,128,10.06,'under'], [7,117.02,0,112.51,128],
    [8,127.49,128,128,122.49], [8,120.1,0,120.53,128],
  ],
  '-1920/2048': [[7,0,10.06,1.6,0,'under'], [8,0,122.49,4.01,0]],
  '-2176/1920': [
    [7,128,95.94,87.09,128], [8,60.28,128,128,80.55], [8,128,65.09,45.95,128],
  ],
};

/** Return true in place of the generic rail. Leave the concrete foot
 * and its wheel stop with structures.ts at their surveyed positions. */
export function nishiScreens(o: StructureOut, f: Floor, r: Rim, from: number, to: number, far: boolean) {
  if (!o.corner || f.t !== FLOOR.viaduct || (f.id !== 7 && f.id !== 8) || r.closed) return false;
  const [x,z] = o.corner, plan = spans[x + '/' + z];
  if (!plan || (x === -2048 && z === 1920 && f.id === 7 && !hasNishiNose(o.corner,f))) return false;
  const span = plan.find(([id,a,b,c,d]) =>
    id === f.id && r.x[0] === a && r.z[0] === b && r.x.at(-1) === c && r.z.at(-1) === d);
  if (!span) return false;
  const shape = span[5] ?? 'plain';
  if (shape === 'join') {
    // Part 59 already screens the first 42 m, right up to this kink.
    const end = r.x.findIndex((v,i) => v === 33.6 && r.z[i] === 81.45);
    if (end < 0) return false;
    from = Math.max(from,end);
  }
  if (from > to) return true;

  if (shape === 'upper') {
    // Between the two measured sections 6 m apart the crest rises
    // nearly a metre. Stand the step on the intervening upright.
    const at = r.z.findIndex(v => v < 64);
    if (from < at && at <= to) {
      panels(o,r,from,at-1,() => NORMAL,far);
      panels(o,r,at,to,() => HIGH,far);
      const point = (off: number, h: number): V3 =>
        [r.x[at]-r.nx[at]*off,r.y[at]+h,r.z[at]-r.nz[at]*off];
      o.solids.quad(point(.065,NORMAL),point(.18,NORMAL),point(.18,HIGH),point(.065,HIGH),steel);
      return true;
    }
  }
  // The high stretch wraps round the inside of each hairpin. At the
  // upper deck's crossing the height available is only 3.7–3.9 m.
  const height = (i: number) => {
    const u = r.x[i], v = r.z[i];
    if (shape === 'north') return Math.min(NORMAL, 2.93 + .011*v);
    if (shape === 'under') return Math.min(NORMAL, 3.04 - .0116*(v+z-2048));
    if (shape === 'lower') {
      if (v < 28) return HIGH;
      if (u > 73 && u < 78) return 3.93;
      if (u < 90) return 3.59;
    }
    if (shape === 'approach' && v > 121) return HIGH;
    if (shape === 'upper' && v < 64) return HIGH;
    if (shape === 'exit' && v > 94) return HIGH;
    return NORMAL;
  };
  panels(o,r,from,to,height,far);
  return true;
}

function panels(o: StructureOut, r: Rim, from: number, to: number, height: (i: number) => number, far: boolean) {
  const foot = (i: number) => r.y[i] + SCREEN_FOOT;
  const top = (i: number) => r.y[i] + height(i);

  const out = o.solids;
  if (far) {
    sweep(out,r,from,to,i => [[-.065,foot(i)],[-.065,top(i)],[-.18,top(i)],[-.18,foot(i)]],back);
    return;
  }
  // Fold the cap back under both lips. Without these returns one
  // could see a line of sky between the panel and the head flashing.
  sweep(out,r,from,to,i => [[-.065,foot(i)],[-.065,top(i)-.04]],back);
  sweep(out,r,from,to,i => {
    const y = top(i);
    return [[-.04,y-.04],[-.04,y],[-.205,y],[-.205,y-.04],[-.04,y-.04]];
  },rim);
  // Each joint is a shallow fall in reflectance on the metal, with
  // shared vertices across the fall. A 22 mm dark stripe by itself
  // breaks into obtrusive dots where the road curves away.
  const courses = height(from) > 3.6 && height(to) > 3.6 ? 7 : 5;
  for (let a=from; a<=to; a++) {
    const b = a+1;
    const x = (i: number) => r.x[i] - .18*r.nx[i];
    const z = (i: number) => r.z[i] - .18*r.nz[i];
    const dx = x(b)-x(a), dz = z(b)-z(a), len = Math.hypot(dx,dz);
    if (len < 1e-5) continue;
    let last = -1;
    const row = (j: number, inset: number, c: Paint) => {
      const y = (i: number) => foot(i)+(top(i)-.04-foot(i))*j/courses+inset;
      const at = out.vertex(x(a),y(a),z(a),dz/len,0,-dx/len,c);
      out.vertex(x(b),y(b),z(b),dz/len,0,-dx/len,c);
      if (last >= 0) {
        out.index.push3(last,at,at+1);
        out.index.push3(last,at+1,last+1);
      }
      last = at;
    };
    row(0,0,face);
    for (let j=1; j<courses; j++) {
      row(j,-.056,face);
      row(j,0,joint);
      row(j,.056,face);
    }
    row(courses,0,face);
  }

  let length = 0;
  for (let i=from; i<=to; i++) length += Math.hypot(r.x[i+1]-r.x[i],r.z[i+1]-r.z[i]);
  if (length < .16) return;
  const spacing = (length-.12)/Math.max(1,Math.round(length/2));
  // Use exactly the same distances for the road under each post
  // and the top. The horizontal courses follow the slope between them.
  const ends = along(r,from,to,top,spacing,.06);
  for (const [a,b,y,dx,dz] of along(r,from,to,foot,spacing,.06)) {
    const end = ends.next().value!;
    const X = a + .122*dz, Z = b - .122*dx;
    o.low.box(X,Z,y-.04,end[2]+.025,.114,.202,dx,dz,steel);
    // The galvanised cleat wraps around the lower end from the road
    // face. Its two returns die inside the post rather than forming
    // a second box on the outside of the parapet.
    o.low.box(X+dz*.066,Z-dx*.066,y-.03,y+.126,.166,.095,dx,dz,shoe,0b010111);
  }
}
