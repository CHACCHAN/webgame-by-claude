// Department store on the south half of the west forecourt.
// See docs/realism/keio-department.md for the July 2023 photo and fit.
import type { HouseOut } from './houses';
import { hash, paint, STUFF, type Solids } from './mesh';
import type { Plane } from './shops';
import { southStore } from './westStoreAnnex';
import { showroom, storeBanners } from './westStoreFront';
import { storeGarden, stationTower } from './westStoreGarden';
import { ALU, BLACK, END, PEARL, STEEL, panel, storeFace } from './westStorePlan';

const DARK = ['#262836','#242733','#2c3141','#252834','#313541'].map(c => paint(c,STUFF.glass));
const COBALT = ['#15336b','#143773','#173472','#203a72','#1f3c81'].map(c => paint(c,STUFF.glass));
const PLASTER = paint('#e3e3e1',STUFF.paint), GREY = paint('#757783',STUFF.paint);
const FACE = paint('#f3f0e9',STUFF.paint), SHADE = paint('#bfbab5',STUFF.paint);

// White embossed spandrels over the blind shop floors on the west.
// A raised crease runs down the middle of each folded metal plate.
// Each half has a different normal even where the sun misses the wall.
function folded(s: Solids, f: Plane, a: number, b: number, y: number, h: number) {
  const p = f.p(a,y,.216), q = f.p(b,y,.216), r = f.p(b,h,.216), t = f.p(a,h,.216);
  const m = (a+b)/2, lower = f.p(m,y+.238,.312), upper = f.p(m,h-.213,.475);
  s.quad(p,lower,upper,t,FACE);
  s.quad(lower,q,r,upper,PLASTER);
  s.tri(p,q,lower,SHADE);
  s.tri(upper,r,t,PEARL);
}

function wall(s: Solids, f: Plane, side: 'north' | 'west' | 'corner', near: boolean) {
  const west = side==='west', north = side==='north';
  const length = west ? END : f.L, bays = west ? 61 : north ? 17 : 5, w = length/bays;
  const bottom = 5.89, height = (33.58-bottom)/7;
  panel(s,f,0,length,bottom,33.58,.088,GREY);

  for (let j=0;j<7;j++) {
    const y = bottom+j*height, a = y+.061, b = y+height-.868;
    const white = west && j<5;
    // Visually continuous at a distance. In the reflection band the
    // blue only picks up the open sky between the other properties.
    if (white) panel(s,f,0,length,a,b,.15,PLASTER);
    else if (!near) {
      panel(s,f,0,length,a,b,.156,DARK[2]);
      if (j===5 && side!=='corner') panel(s,f,north ? w*5 : 23*w,north ? length : 60*w,a,b,.176,COBALT[2]);
    }
    if (!near) continue;
    f.box(s,0,length,b+.052,b+.143,.097,.217,ALU,56);
    f.box(s,0,length,a-.061,a+.019,.097,.211,BLACK,56);
    for (let i=0;i<bays;i++) {
      const x = i*w, x0 = x+.059, x1 = x+w-.059;
      if (white) {
        const m = x+w/2;
        folded(s,f,x0,m-.021,a+.042,b-.044);
        folded(s,f,m+.021,x1,a+.042,b-.044);
      } else {
        const blue = j===5 && (north && i>=5 || west && i>=23 && i<60);
        const dark = north && i<4;
        const tint = blue ? COBALT : DARK;
        panel(s,f,x0,x1,a,b,.132,tint[Math.floor(hash(163+i,36+j,bays)*tint.length)]);
        // Deep returns at the left end, then a single column of vents.
        if (dark) {
          f.box(s,x-.05,x+.05,a-.02,b+.854,.089,.862,BLACK,11);
          f.box(s,x,x+w,b,b+.779,.093,.844,GREY);
        } else if (north && i===4) {
          for(let k=1;k<4;k++) {
            const yy = a+(b-a)*k/4;
            f.box(s,x0,x1,yy-.044,yy+.043,.11,.236,STEEL,56);
          }
        }
      }
    }
  }
  for (let i=0;i<=bays;i++) {
    const x = i*w;
    if (near) f.box(s,x-.052,x+.052,bottom,33.62,.075,.242,ALU,11);
    else panel(s,f,x-.059,x+.059,west ? 25.56 : bottom,33.61,.198,ALU);
  }
}

export function addWestStore(out: HouseOut, p: number[], zero: number, near: boolean) {
  const [south,bevel,west,corner,north] = [0,1,2,3,4].map(i => storeFace(p,zero,i));
  const s = out.solids;
  wall(s,north,'north',near);
  wall(s,corner,'corner',near);
  wall(s,west,'west',near);
  showroom(out,north,corner,west,near);
  storeBanners(out,corner,near);
  storeGarden(out,north,corner,west,near);
  stationTower(out,north,west,near);
  southStore(out,south,bevel,west,near);
}
