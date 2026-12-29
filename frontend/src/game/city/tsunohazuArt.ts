// An original frieze for 角筈. A road under a changing skyline, a row
// of pines, a tea house or a watchtower, and travellers in straw hats.
// Draw it in the same vertex palette as the rest of the city. The bends
// in the stream follow town x over the joints between the two tiles.
import { hash, paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import type { Plane } from './shops';

const tile = (hex: string) => paint(hex, STUFF.tile);
const INK = tile('#5d5851'), PLUM = tile('#6e4760'), BRICK = tile('#b9694b');
const OCHRE = tile('#c58b52'), PINE = tile('#5c836e'), INDIGO = tile('#4b6981');
const PAPER = tile('#e7dbbd'), IRON = paint('#837b69',STUFF.metal);
const RIDGE = [tile('#81a58c'),tile('#bc8670')];
const EDGE = [tile('#39705f'),tile('#874e47')];
const SKY = [tile('#dcd5ba'), tile('#dfcdb8')];
const BUSH = [tile('#a5ac75'), tile('#b8ad81')];

export function streetscape(s: Solids, f: Plane, h: number, j: number, side: number) {
  const put = (u: number, y: number, d = .034) => f.p(u,h+y,d);
  const rect = (a: number,b: number,l: number,r: number,c: Paint,d = .034) =>
    s.quad(put(a,l,d),put(b,l,d),put(b,r,d),put(a,r,d),c);
  const road = (u: number) => {
    const x = f.x(u)-(j < 6 ? 128 : 0);
    return .247+.072*Math.sin(3.02*x+side)+.021*Math.cos(5.7*x);
  };
  const L = f.L, count = Math.round(L/.112);
  rect(0,L,0,.608,SKY[side],.016);
  rect(0,L,0,.027,EDGE[side],.021);
  rect(0,L,.587,.602,EDGE[side],.021);
  for (let i = 0; i < count; i++) {
    const a = L*i/count, b = L*(i+1)/count, l = road(a), r = road(b);
    const band = (v: number, w: number,c: Paint) =>
      s.quad(put(a,l+v,.021),put(b,r+v,.021),put(b,r+w,.021),put(a,l+w,.021),c);
    band(-.061,.063,RIDGE[side]);
    band(.063,.077,EDGE[side]);
    if (i%9 < 4) band(.004,.009,PAPER);
  }
  const tree = (u: number, y: number, k: number, c: Paint) => {
    rect(u-.044*k,u+.044*k,y,y+.63*k,c);
    for (let i = 0; i < 3; i++) {
      const l = y+(.23+i*.216)*k, r = (.36-i*.063)*k;
      s.tri(put(u-r,l),put(u+r,l),put(u,l+k*.34),c);
    }
  };
  const inn = (u: number, tall: boolean) => {
    const roof = (y: number,r: number) => {
      const p = (v: number,w: number) => put(u+v,y+w,.039);
      s.quad(p(-r,0),p(r,0),p(.38*r,.041),p(-.38*r,.041),INK);
    };
    rect(u-.113,u+.113,.03,.107,OCHRE);
    for (let k = -3; k <= 3; k++) rect(u+k*.029-.009,u+k*.029+.009,.031,.10,BRICK,.038);
    roof(.107,.153);
    if (tall) {
      rect(u-.047,u+.047,.148,.201,BRICK);
      roof(.201,.084);
      rect(u-.005,u+.005,.23,.29,INK);
    }
  };
  const walker = (u: number,k: number,coat: Paint) => {
    const y = road(u)-.022;
    const p = (x: number,v: number,d = .042): V3 => put(u+x*k,y+v*k,d);
    for (const d of [-1,1]) {
      const x = .185*d;
      s.quad(p(x-.04,0),p(x+.033,0),p(.027,.337),p(-.043,.337),INK);
    }
    s.quad(p(-.19,.198),p(.144,.18),p(.111,.7),p(-.09,.731),coat);
    s.quad(p(-.075,.7),p(.095,.7),p(.085,.87),p(-.078,.87),OCHRE);
    s.tri(p(-.234,.87),p(.234,.87),p(0,1),INK);
    s.quad(p(.03,.62,.046),p(.063,.67,.046),p(.245,.53,.046),p(.12,.402,.046),coat);
    s.quad(p(.166,0,.05),p(.188,0,.05),p(.261,.684,.05),p(.239,.684,.05),INK);
  };
  const N = Math.round(L/.88);
  for (let i = 0; i < N; i++) {
    const m = (i+.5)*L/N, v = hash(i, j, 446+side);
    if (v < .41) inn(m, v < .19);
    else for (let k = -1; k <= 1; k++)
      tree(m+.108*k,.029,.092+.102*hash(j,i,k+272),[BRICK,PLUM,PINE,INDIGO][(j+i+side)%4]);
    tree(m-.284,.03,.085+.073*v,BUSH[side]);
    if (v > .31) walker(m+.193,.14+.074*v,[PLUM,INK,BRICK,INDIGO][(j+i*3)%4]);
    if (v > .69) walker(m+.283,.149,PINE);
  }
  // Thin openings at the display doors, with dark polished latches.
  const doors = Math.max(1,Math.round(L/1.47));
  for (let i = 0; i < doors; i++) {
    const a = i*L/doors;
    rect(a,a+.005,.002,.6,INK,.054);
    f.box(s,a+.023,a+.04,h+.265,h+.329,.021,.071,IRON);
    f.box(s,a+.026,a+.036,h+.273,h+.317,.071,.077,INK,8);
  }
}
