// The shop around the chamfer opens on to both streets. A ticket
// window looks on to the crossing, the first bar on to 仲通り. Leave
// a shorter plane for the ordinary shop builder next to each.
import { PANE, frontRoom } from './glazing';
import type { HouseOut } from './houses';
import { paint, STUFF } from './mesh';
import { Plane, asked, glow } from './shops';
import { SHOP } from './signs';

const WOOD = paint('#5f362a', STUFF.wood), PINE = paint('#bd8350', STUFF.wood);
const DARK = paint('#322a25', STUFF.paint), GOLD = paint('#e4ae22', STUFF.paint);
const STEEL = paint('#b3b5b4', STUFF.metal), RED = paint('#c62a18', STUFF.paint);
const TAPE = paint('#5e75a2', STUFF.paint), LAMP = paint('#f0aa5c', STUFF.tube);
const PAPER = ['#faf3e1','#fee958','#acccf6','#f7c5b5'].map(c => paint(c, STUFF.paint));

function ticket(out: HouseOut, f: Plane, w: number, h: number) {
  const s = out.solids, low = out.low;
  // Yellow transom with a dark return. The flat board is one of the
  // existing invented ticket shops, '金券 とんぼ'.
  f.box(s,0,w,2.47,h,-0.02,0.087,GOLD,59);
  f.box(low,0.05,w-0.05,2.55,h-0.06,0.087,0.13,DARK,55);
  asked.fixed?.((out.corner?.[0] ?? 0) + f.x(w/2),(out.corner?.[1] ?? 0) + f.z(w/2),SHOP.bank,'D',32);
  f.board(out.walls,'D',32,0.075,w-0.075,2.57,h-0.08,0.13);
  f.box(low,0.12,w-0.12,2.42,2.48,0.09,0.15,TAPE);
  // Racks of small tickets. Keep the middle open for the cashier.
  for (const [u,v] of [[0.13,0.78],[0.78,1.43],[2.08,2.73],[2.73,3.38]]) {
    f.box(low,u,v,1.58,2.1,-0.046,-0.01,DARK,11);
    for (let i = 0; i < 4; i++) {
      const y = 1.59 + i * 0.126;
      for (let k = 0; k < 3; k++) {
        const a = u+0.012+k*0.212;
        f.box(low,a,a+0.201,y,y+0.115,-0.01,0,PAPER[(i+2*k)%4],8);
        f.box(low,a+0.02,a+0.17,y+0.063,y+0.093,0,0.009,(i+k)%2 ? RED : TAPE,8);
      }
    }
  }
  f.box(s,0.15,w-0.15,0.959,1.016,-0.081,0.129,STEEL,59);
  for (const u of [0.42, w-0.42]) {
    f.box(low,u-0.018,u+0.018,h-0.14,h-0.1,0.127,0.44,STEEL);
    f.box(low,u-0.081,u+0.081,h-0.217,h-0.083,0.39,0.58,STEEL,31);
    f.box(low,u-0.069,u+0.069,h-0.219,h-0.215,0.40,0.57,LAMP,32);
  }
}

function bar(out: HouseOut, f: Plane, w: number, h: number) {
  const low = out.low;
  f.box(out.solids,0,w,2.47,h,-0.03,0.044,WOOD,59);
  asked.fixed?.((out.corner?.[0] ?? 0) + f.x(w/2),(out.corner?.[1] ?? 0) + f.z(w/2),SHOP.izakaya,'H',7);
  f.board(out.walls,'H',7,0.15,w-0.15,2.62,h-0.094,0.055);
  f.box(low,0.05,w-0.05,2.42,2.55,0.04,0.37,WOOD,59);
  f.box(low,0.19,w-0.19,2.404,2.42,0.16,0.228,LAMP,32);
  // The edge of the counter is on the shop line. Stools are tucked
  // against the sill, inside the width already taken by the step.
  f.box(low,0.28,1.66,1.08,1.142,-0.29,0.059,PINE,63);
  for (const u of [0.49,1.39]) {
    for (const k of [-0.088,0.088]) f.box(low,u+k-0.024,u+k+0.024,-0.14,0.81,0.08,0.135,WOOD,15);
    f.box(low,u-0.165,u+0.165,0.81,0.856,0.024,0.216,PINE,63);
  }
  for (const u of [0.35,1.42]) {
    f.box(low,u,u+0.066,1.142,1.253,-0.096,-0.03,RED,31);
    f.box(low,u-0.01,u+0.076,1.253,1.275,-0.106,-0.02,DARK,31);
  }
  f.box(low,w-0.54,w-0.06,0.79,1.46,-0.026,0.039,DARK,51);
  f.board(out.walls,'Q',9,w-0.53,w-0.07,0.805,1.445,0.051,0.46);
}

export function firstCounter(out: HouseOut, f: Plane, edge: 0 | 4, h: number, foot: number) {
  const cash = edge === 4;
  if (h <= 2.96 || f.L < 6.5) return f;
  const w = cash ? 3.52 : 3.18, y0 = cash ? 0.235 : 0.57, depth = cash ? 0.17 : 0.30;
  const frame = cash ? GOLD : WOOD, mid = cash ? w/2 : 2.165;
  const seed = cash ? 818 : 372, room = cash ? SHOP.bank : SHOP.izakaya, light = cash ? 0.92 : 1.07;
  const a = 0.12, b = w-0.12, H = 2.47-y0;
  for (const [u,v] of [[0,a],[b,w]]) f.box(out.solids,u,v,foot,2.47,-depth,0.032,frame,11);
  f.box(out.solids,a,b,foot,y0,-depth,0,frame,24);
  f.box(out.solids,a,b,2.425,2.47,-depth,0,frame,40);
  // Continue the same room behind the counter and the narrow door to
  // its side. Fit the pane and transom between the wooden reveals.
  const point = (u: number, y: number) => f.p(u,y,-depth);
  const door = { u: mid, w: 0.84 };
  frontRoom(out.walls,f,a,y0,-depth,b-a,H,seed,room,light,door);
  out.walls.pane(point(a,y0),point(b,y0),point(b,2.47),point(a,2.47),
    [0,0,b-a,H],b-a,H,seed,room,cash ? PANE.doors : PANE.open,light,[mid-a,door.w,cash ? 0 : 1]);
  for (const u of [mid-0.42,mid+0.42]) {
    f.box(out.low,u-0.031,u+0.031,y0,2.425,-depth,-0.028,cash ? STEEL : frame,11);
  }
  for (const [l,r] of [[a,mid-0.452],[mid+0.452,b]]) {
    f.box(out.solids,l,r,y0,y0+(cash ? 0.47 : 0.415),-depth,0,frame,27);
  }
  if (cash) ticket(out,f,w,h);
  else bar(out,f,w,h);
  glow(out.glows,f,w/2,w/2,1.61,0,cash ? [0.96,0.87,0.55] : [1,0.52,0.17],1.3,0.72,1.3,0);
  return new Plane(f.ax,f.az,f.x(w),f.z(w),f.zero,f.L-w);
}

// The two short chamfers either side of the lane are too narrow for
// the ordinary shop generator. Dress the blind corners, leaving the
// measured gap between the buildings clear.
export function corners(out: HouseOut) {
  const low = out.low, s = out.solids, w = out.walls;
  const left = new Plane(69.83,90.53,71.21,89.43,32.59,Math.hypot(1.38,1.10));
  const right = new Plane(67,93.15,67.65,93.82,32.83,Math.hypot(0.65,0.67));
  // An upper menu and two posters over a red, glazed display.
  left.box(s,0.08,1.69,0.19,3.96,-0.018,0.041,DARK);
  left.board(w,'J',2,0.136,1.634,2.86,3.876,0.051,0.49);
  left.box(s,0.13,1.64,1.42,2.825,0.046,0.082,RED);
  left.board(w,'Q',2,0.18,1.118,1.48,2.76,0.095,0.87);
  left.board(w,'Q',1,1.15,1.59,2.12,2.76,0.095,0.8);
  left.board(w,'Q',3,1.15,1.59,1.48,2.1,0.095,0.8);
  left.box(s,0.133,1.64,0.3,1.364,0.024,0.12,RED);
  left.board(w,'J',0,0.25,1.517,0.422,1.26,0.132,0.58);
  for (const u of [0.16,1.534]) for (let i = 0; i < 5; i++) {
    const y = 0.45 + 0.16*i;
    left.box(low,u,u+0.073,y,y+0.054,0.122,0.132,PAPER[(i+1)%4],8);
  }
  // The exchange and its bank of rate slips wrap round the chamfer.
  right.box(s,0.025,0.91,-0.155,2.62,-0.014,0.036,GOLD,27);
  right.board(w,'S',17,0.09,0.84,1.79,2.54,0.046,0.88);
  for (let j = 0; j < 4; j++) {
    const y = 0.59+j*0.281;
    right.box(low,0.087,0.845,y,y+0.266,0.037,0.047,PAPER[j],11);
    right.box(low,0.121,0.546,y+0.174,y+0.212,0.047,0.057,RED,8);
    for (let i = 0; i < 3; i++) {
      const a = 0.125 + i*0.227;
      right.box(low,a,a+0.181,y+0.049,y+0.132,0.047,0.057,TAPE,8);
    }
  }
}
