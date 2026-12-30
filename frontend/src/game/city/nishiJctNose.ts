// The raised triangle between the two bends at 西新宿JCT. Both rails
// turn into the same short, round end, behind the five painted Vs.
// See docs/realism/nishi-jct.md for the measured levels and estimates.
import { along } from './bridges';
import type { Storey } from './floors';
import { STUFF, paint, type V3 } from './mesh';
import { hasNishiNose } from './nishiJctGrade';
import { atNose } from './nishiJctMerge';
import sections from './nishiJctNose.json';
import { mitred, sweep, type Rim } from './rims';
import type { StructureOut } from './structures';

// [s, north edge, south edge, setback north, setback south] in metres
// from the end of the paint. Both arms close against the parapet across
// the back of the deck (s = 22.98 m). Keep the kerb at the asphalt edge.
// The steel beam is further in, except at the very tip.
const riser = paint('#9e9d94', STUFF.concrete);
const footing = paint('#69685f', STUFF.concrete);
const bevel = paint('#c3c2b8', STUFF.concrete), bed = paint('#84837e', STUFF.concrete);
const zinc = paint('#999d99', STUFF.galv), face = paint('#d5d6cd', STUFF.worn);
const socket = paint('#626461', STUFF.paint), amber = paint('#f6ae41', STUFF.paint);

export function nishiNose(o: StructureOut, s: Storey, far: boolean) {
  if (!hasNishiNose(o.corner, s.floor)) return;

  // Clockwise around the two sides, open at the back against the wall.
  const r: Rim = { x: [], z: [], y: [], nx: [], nz: [], closed: false };
  const lip: number[] = [];
  const side = (i: number, j: number) => {
    const [x,z] = atNose(sections[i][0], sections[i][j]);
    lip.push(sections[i][j+2]);
    r.x.push(x);
    r.z.push(z);
    r.y.push(s.h.at(x*100, z*100) / 100);
  };
  const n = sections.length, end = 2*n - 2;
  for (let i = n-1; i >= 0; i--) side(i, 1);
  for (let i = 0; i < n; i++) side(i, 2);
  mitred(r);

  const top = (i: number): V3 => [r.x[i] - .027*r.nx[i], r.y[i]+.35, r.z[i] - .027*r.nz[i]];
  for (let i = 0; i < n-1; i++)
    o.solids.quad(top(i), top(i+1), top(end-i), top(end+1-i), bed);

  sweep(o.solids, r, 0, end, i => [[0, r.y[i]-.06], [0, r.y[i]+.063]], footing);
  sweep(o.solids, r, 0, end, i => [[0, r.y[i]+.063], [0, r.y[i]+.323]], riser);
  sweep(o.solids, r, 0, end, i => [[0, r.y[i]+.323], [-.027, r.y[i]+.35]], bevel);

  const beam = mitred({
    x: r.x.map((x,i) => x - lip[i]*r.nx[i]),
    z: r.z.map((z,i) => z - lip[i]*r.nz[i]),
    y: r.y, nx: [], nz: [], closed: false,
  });
  // Keep a closed silhouette even when the fasteners are culled.
  const profile = far ?
    [[-.12,.64],[-.05,.64],[-.05,1],[-.12,1],[-.12,.64]] :
    [[-.118,.655],[-.083,.655],[-.036,.739],[-.036,.771],[-.091,.834],
      [-.036,.902],[-.036,.938],[-.081,1.006],[-.118,1.006],[-.118,.655]];
  sweep(o.solids, beam, 0, end, i => profile.map(([off,h]) => [off, r.y[i]+h]), face);
  for (const [x,z,y,dx,dz] of along(beam, 0, end, i => r.y[i], 1.6, .37)) {
    const u = x+.193*dz, v = z-.193*dx;
    o.solids.tube(u,v,y+.341,y+.977,.088,.088,far ? 4 : 8,zinc);
    if (far) continue;
    o.low.box(u,v,y+.347,y+.377,.236,.234,dx,dz,socket);
    o.low.box(x+.08*dz,z-.08*dx,y+.81,y+.855,.055,.04,dx,dz,zinc);
    o.low.box(u,v,y+.974,y+1.076,.074,.038,dx,dz,socket);
    o.low.box(u,v,y+1.05,y+1.143,.116,.058,dx,dz,socket);
    o.low.box(x+.176*dz,z-.176*dx,y+1.064,y+1.129,.092,.043,dx,dz,amber);
  }
  if (!far) for (let i = 0; i <= end; i++) {
    o.stops.push(r.x[i],r.z[i],r.x[i+1],r.z[i+1], Math.min(r.y[i],r.y[i+1])-.35, Math.max(r.y[i],r.y[i+1])+1.15);
  }
}
