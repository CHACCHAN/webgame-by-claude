// On the shop return above the soba counter. At the bend the upper wall
// is close enough to read the power drop and the outdoor unit's brackets.
import { condenser } from './homes';
import type { HouseOut } from './houses';
import { paint, STUFF, type V3 } from './mesh';
import { bar, pipe } from './shapes';
import { streetFace } from './yanagiSigns';

const DRAIN=paint('#847a6a',STUFF.worn), CAP=paint('#664937',STUFF.rust);
const ANGLE=paint('#424546',STUFF.metal), BONE=paint('#d7c7a8',STUFF.worn);
const GRILLE=paint('#787469',STUFF.galv), DARK=paint('#312b27',STUFF.metal);

export function bendServices(out: HouseOut) {
  const s=out.low, f=streetFace(77.97,123.37,77.04,118.82,34.48);
  const p=(u:number,y:number,d:number)=>f.p(u,y,d);
  const u=1.25, h=2.887;
  condenser(s,f,u,h,0.067,true);
  for (const x of [u-0.28,u+0.28]) {
    f.box(s,x-0.022,x+0.022,h-0.035,h,0.008,0.39,ANGLE,59);
    f.box(s,x-0.022,x+0.022,h-0.325,h,0,0.03,ANGLE,59);
    bar(s,p(x,h-0.3,0.02),p(x,h-0.028,0.33),0.017,0.017,4,ANGLE);
  }
  // Insulated return and drain, with a pair of bends above the hood.
  pipe(s,[p(1.621,3.11,0.234),p(1.775,3.11,0.234),p(1.822,3.18,0.135),
    p(1.822,3.8,0.135),p(1.675,3.92,0.104),p(1.675,3.92,-0.018)],0.031,7,BONE);
  pipe(s,[p(1.621,3.015,0.212),p(1.725,3.015,0.212),p(1.725,2.625,0.115),
    p(0.448,2.59,0.075),p(0.182,2.59,0.063)],0.018,6,DRAIN);
  // The hood over the counter and the weathered service trunk below
  // the roof. Clear both the hanging lanterns and the blade sign.
  f.box(s,0.52,3.64,2.434,2.493,-0.01,0.419,CAP,59);
  f.box(s,0.48,3.68,2.384,2.51,0.41,0.449,DARK,59);
  f.box(s,0.01,4.59,4.278,4.361,-0.022,0.192,DRAIN,59);
  f.box(s,0.016,4.56,4.232,4.305,0.176,0.205,CAP,59);
  for (const x of [0.181,3.548]) {
    pipe(s,[p(x,2.415,0.067),p(x,3.802,0.067),p(x+0.154,3.953,0.113),
      p(x+0.154,4.32,0.113)],0.048,8,DRAIN);
    for (const y of [2.697,3.292,3.691]) f.box(s,x-0.057,x+0.057,y-0.019,y+0.019,0.003,0.124,GRILLE,59);
  }
  // The second exhaust grille is set into a dark sliding frame.
  f.box(s,2.02,3.344,2.785,3.687,0,0.041,DARK);
  f.box(s,1.972,3.392,2.759,2.805,0.012,0.101,GRILLE);
  for (let i=0; i<8; i++) {
    const y=2.841+i*0.101;
    s.quad(p(2.055,y,0.112),p(3.309,y,0.112),p(3.309,y+0.061,0.041),p(2.055,y+0.061,0.041),DRAIN);
  }
  for (const x of [2.02,2.665,3.308]) f.box(s,x,x+0.036,2.801,3.693,0.041,0.115,ANGLE);
  // Three service leads fall away from the west return before reaching
  // the corner house. Anchor each lead in the masonry below the eaves.
  const wires=out.street?.wires;
  if (!wires) return;
  for (let i=0; i<3; i++) {
    const x=0.51+1.23*i, y=4.033+0.033*i;
    const a=p(x,y,0.092), b:V3=[80.26+0.56*i,38.86+i*0.094,119.56];
    f.box(s,x-0.05,x+0.05,y-0.053,y+0.053,-0.017,0.135,DARK);
    const route: V3[]=[];
    for (let j=0;j<=6;j++) {
      const t=j/6;
      route.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-(1.22+i*0.31)*t*(1-t),a[2]+(b[2]-a[2])*t]);
    }
    wires.line(route,i===1 ? 0.023 : 0.013);
  }
}
