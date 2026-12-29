// Station name, and a fictional shop mark with four cobalt leaves.
import { letters } from './guardWestType';
import type { HouseOut } from './houses';
import { paint, STUFF, type Paint, type Solids } from './mesh';
import { SIGNS } from './omoideSigns';
import type { Plane } from './shops';
import { ALU, BLACK, INK, WHITE, panel } from './westStorePlan';

const TYPE = {
  ...SIGNS,
  駅: [[4.64,.91,.94,.91,.94,5.81,4.75,5.81,4.36,9.22,3.47,9.22],
    [1,2.53,4.32,2.53],[1,4.14,4.32,4.14],[2.72,.96,2.72,5.67],
    [.63,6.71,.41,8.78],[1.65,6.71,1.79,8.39],[2.59,6.68,2.89,7.94],[3.48,6.63,3.81,7.53],
    [4.96,9.51,5.79,7.39,5.97,4.55,5.97,.96,9.07,.96,9.07,4.55,6,4.55],
    [7.1,4.76,7.66,6.85,8.42,8.27,9.62,9.48]],
};
export const STORE_NAME = 'MIYO';
const GROUND = paint('#f6f6f1',STUFF.board,.385);

export function stationBoard(out: HouseOut, f: Plane, a: number, b: number, y: number, d: number, near: boolean) {
  const s = out.solids, w = b-a, h = w*.238;
  f.box(s,a,b,y,y+h,d-.043*w,d,ALU,63);
  panel(near && out.street ? out.street.tall : s,f,a+.016*w,b-.016*w,y+.055*h,y+.945*h,d+.018,near ? GROUND : WHITE);
  letters(s,f,STORE_NAME,a+.048*w,a+.39*w,y+.265*h,y+.744*h,d+.05,INK,SIGNS,.713);
  letters(s,f,'新宿駅',a+.45*w,b-.055*w,y+.163*h,y+.81*h,d+.054,BLACK,TYPE,.426);
}

export function petals(s: Solids, f: Plane, x: number, y: number, r: number, d: number, tint: Paint) {
  for (let k=0;k<4;k++) {
    const t = k*Math.PI/2+.58;
    const p = (a: number, b: number) => f.p(x+r*(a*Math.cos(t)-b*Math.sin(t)),
      y+r*.847*(a*Math.sin(t)+b*Math.cos(t)),d);
    const center = p(.43,0);
    const edge = [[.073,0],[.36,-.246],[.63,-.277],[.87,-.195],[1.07,.009],[.85,.173],[.57,.243],[.32,.213]];
    for(let i=0;i<edge.length;i++) {
      const [a,b] = edge[i], [u,v] = edge[(i+1)%edge.length];
      s.tri(center,p(a,b),p(u,v),tint);
    }
  }
}
