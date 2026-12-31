// The two roof-mounted luffing cranes as the first screens go up.
// Both mast centres lie on roof patch 26. Heights in this frame are
// above the surveyed building zero, not above the kerb.
import { paint, STUFF, type Solids, type V3 } from './mesh';
import { bar } from './shapes';
import type { Plane } from './shops';
import { CRANES, WEST_LIGHTS } from './westStationPlan';

const CRIMSON = paint('#b83229', STUFF.paint), RED = paint('#dd452d', STUFF.paint);
const STEEL = paint('#535b5f', STUFF.metal), SHAFT = paint('#3f4042', STUFF.metal);
const ZINC = paint('#b6bab8', STUFF.metal), WINDOW = paint('#254450', STUFF.glass);
const TIP = paint('#d79c2d', STUFF.paint);

export function westCranes(s: Solids, f: Plane, near: boolean) {
  for (const [u,d,h,rise] of WEST_LIGHTS) {
    const [x,y,z] = f.p(u,h,d);
    s.tube(x,z,y-.01,y+rise-.07,.077,.065,5,STEEL);
    s.tube(x,z,y+rise-.08,y+rise,.125,.104,6,RED,true);
  }
  for (const {u,d,turn,reach,rise,spread,hook} of CRANES) {
    const pt = (x: number, y: number, z: number) => f.p(u + x, y, d + z);
    const rod = (a: V3,b: V3,r: number,c = RED) => {
      const gauge = near ? r : Math.max(.092,r);
      bar(s,a,b,gauge,gauge,4,c);
    };
    const r = 1.07 * spread, base = 32.6;
    const leg = (i: number,y: number) => pt(i % 4 < 2 ? r : -r, y, i % 4 === 1 || i % 4 === 2 ? r : -r);
    const knee = turn - 5.71 * spread, top = turn - 1.65 * spread;
    f.box(s,u-r-.55,u+r+.55,base-.08,base+.54,d-r-.55,d+r+.55,STEEL,31);
    const panels = Math.round((knee-base) / (r * (near ? 2.25 : 4)));
    for (let i = 0; i < 4; i++) {
      rod(leg(i,base),leg(i,top),.126*spread,STEEL);
      for (let j = 0; j < panels; j++) {
        const a = base + (knee-base)*j/panels, b = base + (knee-base)*(j+1)/panels;
        rod(leg(i,a),leg(i+1,b),.063*spread,STEEL);
        if (near) rod(leg(i+1,a),leg(i,b),.055*spread,STEEL);
        if (!(j % 2)) rod(leg(i,b),leg(i+1,b),.074*spread,STEEL);
      }
    }
    const a = spread;
    // Climbing frame, slew ring, counterweight and the offset cab.
    for (const y of [knee,turn-3.5*a,top]) {
      f.box(s,u-1.92*a,u+1.92*a,y-.26*a,y+.2*a,d-1.92*a,d+1.92*a,CRIMSON,63);
    }
    const centre = pt(0,turn,0);
    s.tube(centre[0],centre[2],f.zero+top,f.zero+turn-.32*a,1.55*a,1.55*a,10,RED);
    f.box(s,u-2.42*a,u+6.7*a,turn-.41*a,turn+.61*a,d-1.92*a,d+1.92*a,CRIMSON,63);
    f.box(s,u+4.6*a,u+6.58*a,turn+.52*a,turn+1.82*a,d-1.71*a,d+1.71*a,ZINC,31);
    f.box(s,u-1.98*a,u+.17*a,turn+.59*a,turn+2.37*a,d+.12*a,d+2.15*a,RED,63);
    f.box(s,u-2.02*a,u-.44*a,turn+1.19*a,turn+2.24*a,d+.18*a,d+2.21*a,WINDOW,11);
    const heel = (side: number) => pt(-1.66*a,turn+1.27*a,side*a);
    rod(heel(-1),heel(1),.285*a,ZINC);
    for (const side of [-1,1]) {
      rod(heel(side),pt(-1.99*a,turn+.41*a,side*a),.244*a,CRIMSON);
      rod(heel(side),pt(-1.06*a,turn+.41*a,side*a),.193*a,CRIMSON);
    }
    const peak = (side: number) => pt(3.57*a,turn+9.71*a,.52*a*side);
    for (const side of [-1,1]) {
      for (const x of [-1,1.12,6.02]) rod(pt(x*a,turn+.57*a,side*1.39*a),peak(side),.154*a,CRIMSON);
    }
    const A = peak(-1), B = peak(1);
    rod(A,B,.36*a);
    // Four longitudinal chords with alternating diagonal braces.
    // Taper the last three panels towards the sheave at the end.
    const chord = (k: number,t: number) => {
      const w = a * Math.min(.857, 2.96*(1-t)+.19);
      const b = k % 4 < 2 ? .69*w : -.69*w;
      return pt(-1.66*a-(reach-1.66*a)*t+b,turn+1.27*a+(rise-1.27*a)*t+b,
        (k % 4 === 1 || k % 4 === 2 ? w : -w)+1.58*t);
    };
    const n = near ? 14 : 7;
    for (let i = 0; i < 4; i++) {
      rod(chord(i,0),chord(i+1,0),.118*a,CRIMSON);
      rod(chord(i,1),chord(i+1,1),.128*a,RED);
      rod(chord(i,0),chord(i,.325),.096*a,CRIMSON);
      rod(chord(i,.325),chord(i,.761),.096*a,ZINC);
      rod(chord(i,.761),chord(i,1),.096*a,RED);
      for (let j = 0; j < n; j++) {
        rod(chord(i+(j%2),j/n),chord(i+1-(j%2),(j+1)/n),.058*a,
          j >= n*.38 && j < n*.75 ? ZINC : RED);
      }
    }
    const end = pt(-reach,turn+rise,1.58);
    rod(A,end,.052,SHAFT);
    if (near) rod(B,end,.052,SHAFT);
    const lift = pt(-reach,turn+rise-hook,1.58);
    rod(end,lift,.069,SHAFT);
    rod(pt(-reach,turn+rise,.95),pt(-reach,turn+rise,2.22),.38,CRIMSON);
    rod(lift,pt(-reach,turn+rise-hook-.8,1.58),.25,TIP);
    rod(pt(-reach,turn+rise-hook-.76,1.58),pt(-reach,turn+rise-hook-1.19,1.58),.13,SHAFT);
  }
}
