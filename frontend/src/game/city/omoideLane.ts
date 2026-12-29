// The north entrance of 仲通り. The board hangs between the buildings,
// above people's heads. Keep the original walking and driving width.
import type { HouseOut } from './houses';
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { corners } from './omoideShops';
import { nameBoard } from './omoideSigns';
import { bar } from './shapes';
import { Plane, glow } from './shops';

const FRAME = paint('#352c2a', STUFF.paint), RUST = paint('#713d34', STUFF.worn);
const SOCKET = paint('#51433b', STUFF.metal), AMBER = paint('#d88508', STUFF.board);
const EDGE = paint('#8b4414', STUFF.board), MID = paint('#f9ae20', STUFF.board);
const WARM = paint('#ffe048', STUFF.board), BULB = paint('#ffda91', STUFF.tube);

// Paper bodies with dark metal caps, thinner where they meet the rings.
function lantern(s: Solids, [x,y,z]: V3, light: boolean) {
  const c = light ? WARM : MID, n = s.sides(12);
  // Share a ring between two strips. The paper catches most of the
  // light at the middle, losing it gradually under the two caps.
  const rings: [number,number,number,Paint][] = [
    [0.3,0.065,-0.90,EDGE], [0.276,0.098,-0.63,AMBER],
    [0.22,0.123,-0.23,MID], [0.168,0.128,0,c],
    [0.112,0.124,0.23,MID], [0.056,0.098,0.63,AMBER], [0.03,0.068,0.90,EDGE],
  ];
  const first = s.count;
  for (const [down,r,b,tint] of rings) {
    const h = Math.sqrt(1-b*b);
    for (let i = 0; i < n; i++) {
      const u = i*2*Math.PI/n, a = Math.cos(u), d = Math.sin(u);
      s.vertex(x+r*a,y-down,z+r*d,a*h,b,d*h,tint);
    }
  }
  for (let j = 0; j+1 < rings.length; j++) for (let i = 0; i < n; i++) {
    const k = first + n*j, a = k+i, b = k+(i+1)%n;
    s.index.push3(a,a+n,b);
    s.index.push3(a+n,b+n,b);
  }
  s.tube(x,z,y-0.33,y-0.30,0.06,0.065,12,FRAME,false);
  s.tube(x,z,y-0.03,y,0.068,0.052,12,FRAME);
  const mid = s.vertex(x,y-0.33,z,0,-1,0,WARM);
  for (let i = 0; i < n; i++) {
    const u = i*2*Math.PI/n;
    s.vertex(x+0.06*Math.cos(u),y-0.33,z+0.06*Math.sin(u),0,-1,0,EDGE);
    s.index.push3(mid,mid+1+i,mid+1+(i+1)%n);
  }
}

export function northMouth(out: HouseOut) {
  // The eastern shop reaches the street first. Cant the light box
  // towards the pedestrian crossing and anchor it into both returns.
  const s = out.street?.tall ?? out.solids, low = out.low;
  const f = new Plane(67.10,91.93,69.65,91.10,32.91,Math.hypot(2.55,0.83));
  const w = f.L;
  nameBoard(out, f, w, 2.82);
  corners(out);
  // Top and bottom rails with two return braces on each wall.
  for (const y of [2.70,3.59]) {
    f.box(s,-0.04,w+0.04,y-0.055,y+0.055,-0.18,-0.04,FRAME,63);
    for (const [u, x, z] of [[0.04,70.02,91.77],[w-0.04,67.24,93.54]]) {
      bar(s,f.p(u,y,-0.17),[x,f.zero+y,z],0.064,0.064,4,FRAME);
      bar(low,f.p(u,y,-0.21),[x,f.zero+y+0.37,z],0.035,0.035,4,RUST);
    }
  }
  for (const u of [0.02,w-0.02]) f.box(s,u-0.059,u+0.059,2.63,3.68,-0.245,-0.176,FRAME,63);
  const l = w/2 - 0.67, r = w/2 + 0.67;
  // A shallow work platform above, with guard rail and two switch boxes.
  for (const [y,t] of [[3.69,0.092],[4.12,0.03]]) {
    f.box(s,l,r,y,y+t,-0.83,-0.745,RUST,63);
    f.box(s,l,r,y,y+t,-0.17,-0.085,RUST,63);
    for (const x of [l,r]) f.box(low,x,x+0.042,y,y+t,-0.745,-0.17,RUST,63);
  }
  for (let i = 0; i < 8; i++) {
    const u = l + (i+0.16)*(r-l)/8;
    f.box(low,u,u+0.07,3.655,3.69,-0.85,-0.065,SOCKET,63);
  }
  for (const x of [l+0.03,w/2,r-0.03]) {
    f.box(low,x-0.02,x+0.02,3.78,4.12,-0.155,-0.115,RUST,15);
    f.box(low,x-0.02,x+0.02,3.78,4.12,-0.815,-0.775,RUST,15);
  }
  for (const u of [l+0.32,r-0.3]) f.box(low,u-0.074,u+0.074,3.71,4.08,-0.098,0.018,SOCKET,63);
  for (let i = 0; i < 17; i++) {
    const u = (i+0.5)*w/17;
    f.box(low,u-0.021,u+0.021,2.74,2.784,0.002,0.05,SOCKET,15);
    low.tube(f.x(u,0.026),f.z(u,0.026),f.zero+2.71,f.zero+2.75,0.016,0.02,5,BULB,false);
  }
  // Cables sweep down between the steel straps, following the slope.
  // Only the wire ribbons are subpixel at the far end of the passage.
  const x = (z: number) => 68.72 + (z-93.2)*0.105, y = (z: number) => 36.07 + (z-94)*0.055;
  const cross = [94.85,100.57,104.46,109.22];
  for (const z of cross) {
    const a = x(z), H = y(z);
    const left = z > 105 ? 2.2 : 1.63, right = z > 105 ? 2.2 : 1.65;
    bar(low,[a-left,H,z],[a+right,H,z],0.024,0.024,6,SOCKET);
  }
  for (const side of [-1,1]) {
    for (let j = 1; j < cross.length; j++) {
      const start = cross[j-1], span = cross[j] - start, n = Math.round(span / 1.09);
      const path = (t: number): V3 => {
        const z = start + t * span;
        return [x(z)+side*0.445, y(z)-0.68*t*(1-t),z];
      };
      out.street?.wires.line(Array.from({ length: 2*n + 1 }, (_,i) => path(i/(2*n))),0.012);
      for (let i = 0; i < n; i++) lantern(s,path((i+0.5)/n),(i+j+side+1)%3 !== 1);
    }
  }
  for (const u of [-0.98,-0.33,0.33,0.98]) lantern(s,[x(cross[0])+u,y(cross[0]),cross[0]],true);
  glow(out.glows,f,w/2,w/2,2.85,-1.2,[0.91,0.52,0.1],0.82,0.16,1.3);
}
