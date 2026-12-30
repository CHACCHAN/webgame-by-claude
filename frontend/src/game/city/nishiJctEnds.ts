// One surface splits into two, or two meet along a shared slab.
// The 2 m lattice has blended the two levels under the nearest tyre.
// Keep a longitudinal grade on each carriageway, with the change
// between them confined to the strip separating the two lanes.
import { FLOOR, KIND, LATTICE, NONE, PART, SIDE_POINTS, TILE, type Floor, type Sheet, type Tile } from './format';
import { seatNishiScreens } from './nishiJctSeats';

type Joint = [border: number, part: number, edge: number[], strip: number[]];
interface End {
  sheet: [number,number];
  tile: number;
  plate: number;
  /** Tile coordinates of the through lane by the joint (m), and its forward vector. */
  origin: [number, number, number, number];
  /** Side of the branch (+ right), and direction of travel onto the common slab. */
  cross: 1 | -1;
  common: 1 | -1;
  /** Level at the joint (cm) and longitudinal grade (%), through lane first. */
  heights: [number, number, number, number];
  reach: [number, number];
  check: [number, number, number, number];
  branch: Joint;
  through: Joint;
  lamps: [index: number, x: number, z: number, y: number, branch?: boolean][];
}

const ends: End[] = [
  { // 北の下り
    sheet: [-5,3], tile: 2, plate: 7, origin: [84.0853,73.7003,-0.523953,-0.851747], cross: 1, common: 1,
    heights: [5164,-3.88,5148,-2.03], reach: [32,34], check: [2447,5105,2447,5173],
    branch: [1, 27, [9081,6961,9071,6967,8602,7250], [9098,6950,5105,8585,7260,5105]],
    through: [1, 28, [9078,6962,8656,7217], [9098,6950,5105,8585,7260,5123]],
    lamps: [[30,8217,7748,5191], [35,8902,6683,5102]],
  },
  { // 初台の切り通しの上
    sheet: [-4,4], tile: 8, plate: 7, origin: [92.5627,63.3937,-0.277455,0.960739], cross: 1, common: 1,
    heights: [3794,-7.58,3776,-5.89], reach: [33,31], check: [2126,3722,2126,3782],
    branch: [2, 8, [8417,6107,9039,6273], [8398,6102,3727,9055,6277,3727]],
    through: [2, 13, [8418,6107,8997,6262], [8398,6102,3727,9055,6277,3745]],
    lamps: [[15,9617,6298,3813], [18,8525,5886,3742,true]],
  },
  { // 4号上りの分流
    sheet: [-4,3], tile: 9, plate: 9, origin: [96.917,25.5897,0.823213,-0.567733], cross: -1, common: -1,
    heights: [5606,1.7,5624,4.14], reach: [30,22], check: [893,5631,893,5579],
    branch: [1, 20, [9137,1810,9576,2365], [9125,1794,5636,9590,2383,5636]],
    through: [2, 21, [9137,1810,9540,2319], [9125,1794,5636,9590,2383,5631]],
    lamps: [],
  },
  { // 4号線が南へ振るところ
    sheet: [-4,3], tile: 15, plate: 9, origin: [24.3607,20.4632,0.481919,0.876216], cross: 1, common: 1,
    heights: [5809,0.9,5851,-3.2], reach: [34,32], check: [662,5862,662,5800],
    branch: [3, 23, [2173,2182,1577,2526], [1559,2536,5861,2191,2171,5861]],
    through: [2, 24, [2147,2197,1609,2507], [1559,2536,5850,2191,2171,5852]],
    lamps: [[30,916,1346,5904,true]],
  },
];
const north = ends[0], bend = ends[3];

function ease(a: number, b: number, v: number) {
  const t = Math.min(1, Math.max(0, (v-a)/(b-a)));
  return t*t*(3-2*t);
}

function level(q: End, separate: boolean, x: number, z: number, y: number) {
  const [cx,cz,dx,dz] = q.origin;
  const s = dx*(x-cx)+dz*(z-cz), d = q.cross*(dx*(z-cz)-dz*(x-cx));
  const [before,after] = q.reach;
  if (s <= -before || s >= after || d <= -10 || d >= 17) return y;
  // Blend back into the old deck before the next span. Never move a
  // lattice point shared with another tile.
  const leaving = q.common < 0;
  const mix = ease(-before,-8,s)*ease(after,7,s)*ease(-10,leaving ? -2.3 : -3,d)*
    ease(17,13.6,d)*ease(0,4,Math.min(x,z,TILE-x,TILE-z));

  // Each floor extends half a metre beyond its edge under the wheels.
  // Keep both surfaces level through the joint, including this overlap.
  const [a,g,b,h] = q.heights;
  const flat = q === north ? 2.15 : 1.7;
  const along = leaving ? s*ease(1.75,4.2,Math.abs(s))
    : s - Math.max(-flat,Math.min(flat,s))*ease(10,flat,Math.abs(s));
  const branch = b+h*along, through = a+g*s;
  const blend = leaving ? ease(1.85,3.48,d) : ease(2.05,3.85,d);
  const share = separate ? 1 : blend*ease(leaving ? -9 : -7,-2,s*q.common);
  let target = through + (branch-through)*share;
  // At the southern end of the bend a third carriageway, the westbound
  // lanes of Route 4, passes immediately beside the outer shoulder.
  if (q === bend && !separate) target += (5791-.08*s-target)*ease(8.45,10.05,d);
  return Math.round(y + (target-y)*mix);
}

function matches(f: Floor, t: Tile, [i,j,edge,strip]: Joint, y: number) {
  const b = f.borders[i], stripPart = t.parts[j];
  return b && !b.closed && (b.left === KIND.road && b.right === KIND.void || b.right === KIND.road && b.left === KIND.void) &&
    b.pts.join() === edge.join() && b.y?.length === edge.length && b.y.every(v => v === y) &&
    stripPart?.t === PART.joint && stripPart.p[0] === f.id && stripPart.pts.join() === strip.join();
}

function fit(t: Tile, q: End) {
  const a = t.floors.find(f => f.id === q.plate && f.t === FLOOR.viaduct);
  const b = t.floors.find(f => f.id === q.plate+1 && f.t === FLOOR.viaduct);
  const [u,y,v,h] = q.check, old = q.branch[3][2];
  if (!a || !b || a.y[u] !== y || b.y[v] !== h || !matches(a,t,q.branch,old) || !matches(b,t,q.through,old)) return;
  for (const [i,x,z,foot] of q.lamps) {
    const p = t.parts[i];
    if (p?.t !== PART.lamp || p.pts[0] !== x || p.pts[1] !== z || p.pts[2] !== foot) return;
  }

  // Match both ends and every intermediate point. In the north
  // there's an extra vertex just inside the parapet.
  const end = a.borders[q.branch[0]], start = b.borders[q.through[0]];
  for (const edge of b.borders) if (edge !== start) {
    for (const k of [0,edge.pts.length-2]) for (const i of [0,-2]) {
      if (edge.pts[k] === start.pts.at(i) && edge.pts[k+1] === start.pts.at(i+1)) {
        edge.pts[k] = end.pts.at(i)!;
        edge.pts[k+1] = end.pts.at(i+1)!;
      }
    }
  }
  start.pts = end.pts.slice();
  end.y!.fill(q.heights[2]);
  start.y = end.y!.slice();
  for (const [,j] of [q.branch,q.through]) {
    const pts = t.parts[j].pts;
    for (let k=2; k<pts.length; k+=3) pts[k] = q.heights[2];
  }

  for (const f of [a,b]) {
    for (let i=0; i<f.y.length; i++) {
      if (f.y[i] === NONE) continue;
      f.y[i] = level(q,f === a,i%SIDE_POINTS*LATTICE,Math.floor(i/SIDE_POINTS)*LATTICE,f.y[i]);
    }
  }
  for (const [i,x,z,foot,side] of q.lamps) t.parts[i].pts[2] = level(q,!!side,x/100,z/100,foot);
  if (q.plate === 9) seatNishiScreens(t, q === bend ? 'bend' : 'east');
}

export function fitNishiEnds({i,j,tiles}: Sheet) {
  for (const q of ends) {
    if (i !== q.sheet[0] || j !== q.sheet[1]) continue;
    const t = tiles[q.tile];
    if (t) fit(t,q);
  }
}
