// A 9.7 m projection of the former main store bridges the paved
// return to the station. Both overlapping survey roofs are outside
// the ground-floor footprint. Neither one is a wall at street level.
import type { Building } from './format';
import type { HouseOut } from './houses';
import { paint, STUFF } from './mesh';
import { glow, Plane } from './shops';
import { isWestStation, westExitNotice } from './westStation';

const LOW = [5340,10690,5135,10788,5299,9828,5561,9871,5371,10958];
const HIGH = [5561,9871,5371,10958,5350,10773,5115,10903,5126,10839,5345,10733,5340,10690,5135,10788,5299,9828];

export function westLink(corner: HouseOut['corner'], b: Building) {
  if (!isWestStation(corner,b) || b.ring[26]!==5620 || b.ring[27]!==9881) return null;
  const find = (height: number, p: number[]) =>
    b.roofs.find(({ring,y}) => y.length===1 && y[0]===height &&
      ring.length===p.length && p.every((v,i)=>v===ring[i]));
  const lower = find(313,LOW), upper = find(337,HIGH);
  return lower && upper ? { lower,upper } : null;
}

// The bottom of the sloped awning opposite is at 5.50 m above
// the same datum. Its frosted panels must still read below the slab.
export const LINK_SOFFIT = 5.54;

const FASCIA = paint('#b3b5b5',STUFF.metal), GUTTER = paint('#545d66',STUFF.metal);
const PANEL = paint('#dfdfd8',STUFF.paint), LIGHT = paint('#f7efdc',STUFF.board,.43);

export function addWestLink(out: HouseOut, p: number[], zero: number, near: boolean) {
  const s = out.solids, y = LINK_SOFFIT;
  const face = (ax: number,az: number,bx: number,bz: number) =>
    new Plane(ax,az,bx,bz,zero,Math.hypot(ax-bx,az-bz));
  const edge = face(51.35,107.88,52.99,98.28);
  const back = face(p[26],p[27],p[28],p[29]);
  // Return the hoarding along the surveyed ground-floor outline.
  back.box(s,0,back.L,-1.2,y+.25,.008,.027,FASCIA,11);
  edge.box(s,0,edge.L-.83,y-.059,y+.31,-.095,.053,FASCIA,59);
  if (!near) return;

  // The covered return has a re-entrant corner at the store. Divide
  // the five-sided soffit there, towards the middle of its north edge.
  // Rain tests convex quads in tile coordinates.
  const [ax,az,bx,bz,cx,cz,dx,dz,ex,ez] = LOW.map(v=>v/100);
  const mx = (cx+dx)/2, mz = (cz+dz)/2;
  (out.covers ??= []).push(ax,az,bx,bz,cx,cz,mx,mz,zero+y,
    ax,az,mx,mz,dx,dz,ex,ez,zero+y);
  const pitch = back.L/5;
  for(let i=0;i<5;i++) {
    back.box(s,i*pitch+.009,(i+1)*pitch-.009,-1.2,y,.026,.056,PANEL,11);
  }
  back.box(s,0,back.L,-1.2,.42,.026,.067,GUTTER,27);
  back.box(s,0,back.L,4.24,4.29,.056,.071,FASCIA);
  const lamps = out.street?.tall ?? s;
  westExitNotice(s,back,1.208,-1,lamps);
  // Spill from the lit faces on the paving. Each row of six strips
  // shares a single entry in the tile's existing light field.
  glow(out.glows,back,1.208,.928,2.4,.108,[1,.971,.873],.441,.374,.317);
  const rows = [-2.198,-.593];
  for(const d of rows) glow(out.glows,edge,3.325,3.137,y-.079,d,[1,.929,.797],.465,.09,.43);

  // Stop short of the station sign and its own luminous ceiling.
  // Service joints cross the whole soffit between the strip lights.
  edge.box(s,0,edge.L-.85,y+.037,y+.094,.049,.089,GUTTER,59);
  for(let i=0;i<7;i++) {
    const u = .067+i*1.082;
    edge.box(s,u,u+.034,y-.053,y,-2.623,-.044,GUTTER,47);
    if (i===6) break;
    for(const d of rows) {
      edge.box(s,u+.074,u+1.04,y-.071,y,d-.12,d+.12,FASCIA,47);
      edge.box(lamps,u+.122,u+.989,y-.079,y-.068,d-.089,d+.089,LIGHT,32);
    }
  }
}
