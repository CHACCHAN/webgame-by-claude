// 角筈ガード, the old 青梅街道 footway between 思い出横丁 and the east
// forecourt. The survey triangulates five little islands of road in the
// rail yard. Keep the gauge, the catenary and the knots of both mouths.
// The passage occupies the ground. The ballast above is a second floor.
import { FLOOR, KIND, LATTICE, NONE, PART, SIDE_POINTS, TILE, type Border, type Floor, type Sheet, type Tile } from './format';
import type { GroundMesh, Mesh2 } from './ground';
import { MARK, type Layer } from './paving';

const west: Border[] = [
  { left: KIND.ballast, right: KIND.tarred, closed: false, pts: [10347,3828,10353,3872,10360,3915,10367,3958,10391,4084,10503,4672,10596,5179,10699,6526,10729,7037,10673,7180], y: [3757,3757,3757,3658,3757,3659,3757,3722,3757,3722,3758,3650,3758,3636,3760,3619,3760,3620,3761,3619] },
  { left: KIND.tarred, right: KIND.road, closed: false, pts: [9917,2916,9701,3034,9707,3073,10464,6659,10600,7075] },
  { left: KIND.tarred, right: KIND.road, closed: false, pts: [10600,7075,10638,7176,10673,7180], y: [3616,3616,3616,3616,3616,3616] },
  { left: KIND.road, right: KIND.tiled, closed: false, pts: [10099,6625,10254,7115,10372,7450,10519,7661,10550,7683,10589,7690,10731,7653,10774,7701], y: [3615,3649,3616,3677,3617,3711,3617,3745,3617,3750,3617,3755,3617,3765,3617,3770] },
  { left: KIND.ballast, right: KIND.road, closed: false, pts: [10673,7180,10721,7211,10795,7380,10795,7606,10822,7648,10783,7673,10774,7701], y: [3761,3616,3761,3617,3761,3617,3762,3617,3762,3617,3762,3617,3762,3617] },
  { left: KIND.ballast, right: KIND.road, closed: true, pts: [12245,7220,12421,7213,12397,7473,12363,7596,12285,7598,12199,7222] },
  { left: KIND.ballast, right: KIND.road, closed: true, pts: [11235,7251,11315,7250,11405,7626,11250,7634,11200,7471,11203,7377], y: [3762,3617,3763,3617,3765,3617,3763,3617,3761,3617,3761,3617] },
];
const east: Border[] = [
  { left: KIND.tarred, right: KIND.ballast, closed: false, pts: [2945,6209,3147,7108], y: [3552,3750,3564,3752] },
  { left: KIND.road, right: KIND.tarred, closed: false, pts: [3687,6620,3715,6641,3742,7010,3728,7048,3611,7083,3189,7106] },
  { left: KIND.road, right: KIND.tarred, closed: false, pts: [3189,7106,3147,7108], y: [3564,3564,3564,3564] },
  { left: KIND.road, right: KIND.ballast, closed: false, pts: [3147,7108,2937,7114,3077,7469,3298,7460], y: [3564,3752,3563,3752,3566,3753,3567,3753] },
  { left: KIND.road, right: KIND.tarred, closed: false, pts: [3298,7460,3385,7457], y: [3567,3567,3567,3567] },
  { left: KIND.road, right: KIND.tarred, closed: false, pts: [3385,7457,3719,7448,3794,7481,4302,9000] },
  { left: KIND.tarred, right: KIND.ballast, closed: false, pts: [3298,7460,3400,7825,3438,7937,3516,8209,3526,8249,3562,8363], y: [3567,3753,3571,3754,3597,3754,3714,3755,3755,3755,3755,3755] },
  { left: KIND.ballast, right: KIND.road, closed: true, pts: [1697,7153,1910,7149,1987,7341,1969,7507,1786,7513,1689,7330,1677,7219] },
  { left: KIND.ballast, right: KIND.road, closed: false, pts: [2467,7136,2515,7134,2533,7176,2571,7250,2592,7377], y: [3753,3559,3752,3559,3752,3559,3752,3759,3753,3759] },
  { left: KIND.ballast, right: KIND.road, closed: false, pts: [2592,7377,2567,7494,2477,7496,2479,7397] },
  { left: KIND.ballast, right: KIND.road, closed: false, pts: [2479,7397,2463,7224,2468,7184,2467,7136], y: [3754,3759,3753,3760,3753,3659,3753,3559] },
  { left: KIND.ballast, right: KIND.road, closed: true, pts: [28,7203,73,7202,94,7327,87,7410,59,7455,25,7439,6,7371] },
];

const same = (a?: number[], b?: number[]) => a && b ? a.length === b.length && a.every((v, i) => v === b[i]) : a === b;
const matches = (a: Border, b: Border) =>
  a.left === b.left && a.right === b.right && a.closed === b.closed && same(a.pts, b.pts) && same(a.y, b.y);
const mast = (tile: Tile, pts: number[], p: number[]) =>
  tile.parts.some(q => q.t === PART.mast && same(q.pts, pts) && same(q.p, p));

// No city file uses a negative floor number. This one exists only
// while building these two tiles. There is no generic bridge rail on
// a joint under the trains or above either of the two openings.
export const TSUNO_RAIL = -1;
export const SOFFIT = 37.11;
export const hasPassage = (tile: Tile) => tile.floors.some(f => f.id === TSUNO_RAIL && f.t === FLOOR.rail);

// Black guard rails along the two ledges in the east approach. The
// sign stands free behind the northern one. Coordinates in tile metres.
export const railings = [
  [31.47,71.08, 36.72,70.61],
  [32.98,74.6, 37.06,74.61],
] as const;
export const marker = { x: 36.2, z: 69.8, half: .279, depth: .157 };
export const screen = [
  [100.99,66.25], [102.54,71.15], [103.72,74.5], [105.19,76.61],
  [105.50,76.83], [105.89,76.90], [107.31,76.53],
] as const;

// Walking coordinates in town metres. Only the west tile supplies the
// path, and only if the two mouths lie inside this walking window.
export const footway = [
  // Carry the turn up the slope. Stopping the line at the jamb
  // attaches it to two isolated kerb samples beside the mast.
  [-919.77,837], [-918.91,840], [-918.67,841.92], [-917.89,843.22], [-916.66,843.5],
  [-915.36,843.19], [-914,842.91], [-896,842.12], [-869.3,841.05], [-865.98,840.96], [-859.24,840.26],
] as const;

export function openTsunohazu(s: Sheet) {
  if (s.i !== -2 || s.j !== 1) return;
  const a = s.tiles[8], b = s.tiles[9];
  if (!a || !b || a.floors.length || b.floors.length ||
      !same(a.buildings[29]?.ring, [10333,7721,7060,8053,6707,4975,9594,5602]) ||
      !mast(a, [10751,7670,3709], [67,81,1]) || !mast(b, [75,7514,3729], [67,79,1])) return;
  const find = (t: Tile, from: Border[]) => from.map(r => t.borders.find(b => matches(b, r)));
  const l = find(a, west), r = find(b, east);
  if (!l.every(q => !!q) || !r.every(q => !!q)) return;
  open(a, l, true);
  open(b, r, false);
}

// cm from x=-896, z=768. The seam is its own knot on each side.
// Preserve the surveyed splay east of the last track and the narrow
// western jamb. The continuous centre fall is interpolated between knots.
type Knot = readonly [x: number, z: number, rail: number];
export const north: Knot[] = [
  [-2005,7380,3761], [-1800,7354,3761], [-1200,7330,3765], [-800,7314,3765],
  [-300,7294,3761], [0,7282,3759], [600,7258,3755], [1200,7234,3754],
  [2200,7194,3753], [2670,7175,3752], [2937,7114,3752],
];
export const south: Knot[] = [
  [-2005,7606,3762], [-1800,7614,3762], [-1200,7590,3765], [-800,7574,3765],
  [-300,7554,3762], [0,7542,3760], [600,7518,3757], [1200,7494,3754],
  [2200,7454,3754], [2670,7435,3753], [3077,7469,3753],
];

// The old lattice has the height of the rails and in the five road
// islands that of a street. Build a level bed between the two measured
// upper lips. Set only lattice points inside a narrow band round the deck.
function deck(left: boolean, here: Knot[], back: Knot[]): Floor {
  const y = new Int16Array(SIDE_POINTS * SIDE_POINTS).fill(NONE);
  const step = LATTICE * 100, X = left ? TILE * 100 : 0;
  for (let i = 0; i < SIDE_POINTS; i++) {
    const x = i * step - X;
    if (x < -2400 || x > 3400) continue;
    const k = north.findIndex(([u], j) => j && u >= x);
    const j = k < 0 ? north.length - 1 : k;
    const [u,, a] = north[j - 1], [v,, b] = north[j];
    const t = Math.max(0, Math.min(1, (x - u) / (v - u)));
    for (let r = 0; r < SIDE_POINTS; r++) if (Math.abs(r * step - 7412 + x * 0.04) < 620)
      y[r * SIDE_POINTS + i] = Math.round(a + (b - a) * t);
  }
  const ribbon = [...here, ...back.slice().reverse()];
  // The outer side is on the left when going east along the north
  // side, then south in the east and west on the return.
  const order = left ? [...ribbon.slice(here.length), ...here] : ribbon;
  return { t: FLOOR.rail, id: TSUNO_RAIL, mid: KIND.air, y, lines: [], borders: [{
    left: KIND.air, right: KIND.ballast, closed: false,
    pts: order.flatMap(([x,z]) => [x + X,z]), y: order.flatMap(([,,h]) => [h,h]),
  }] };
}

function open(t: Tile, matched: Border[], left: boolean) {
  const X = left ? TILE * 100 : 0;
  const half = ([x]: Knot) => left ? x <= 0 : x >= 0;
  const here = north.filter(half), back = south.filter(half);
  t.floors.push(deck(left, here, back));
  const mouth = matched[left ? 4 : 3];
  // Drop the false road fragments. Leave the other kerbs in file order.
  const old = matched.slice(left ? 5 : 7);
  old.push(mouth);
  t.borders = t.borders.filter(q => !old.includes(q));
  const edge = (line: Knot[], upper: boolean): Border => ({
    left: upper ? KIND.ballast : KIND.tiled, right: upper ? KIND.tiled : KIND.ballast, closed: false,
    pts: line.flatMap(([x,z]) => [x + X,z]),
    y: line.flatMap(([x,,h]) => upper ? [h, floorY(x) - 10] : [floorY(x) - 10, h]),
  });
  t.borders.push(edge(here, true), edge(back, false));
  if (left) {
    const a = 4, b = 6;
    t.borders.push(
      { ...mouth, pts: mouth.pts.slice(0,a+2), y: mouth.y!.slice(0,a+2) },
      { ...mouth, left: KIND.tiled, pts: mouth.pts.slice(a,b+2), y: [3503,3503,3503,3503] },
      { ...mouth, pts: mouth.pts.slice(b), y: mouth.y!.slice(b) },
    );
    // The wall that the body meets follows the slope down to the mouth.
    // Update only the side on the street. The ballast and the building
    // terrace retain all their original levels.
    for (const q of [...matched.slice(0,4), ...t.borders.slice(-3)]) {
      if (!q.y) continue;
      q.y = q.y.map((v,i) => {
        const k = i % 2 ? q.right : q.left;
        const z = q.pts[i | 1];
        return z >= 5179 && (k === KIND.road || k === KIND.tarred) ? Math.min(v, Math.round(descent(z))) : v;
      });
    }
  } else {
    // An unconnected bay in the carriageway mask ends inside the
    // railway at the blue wall. The walk opens onto paving here. Stop
    // the bay by its first pair of kerb joints outside the abutment.
    const [, upper, northLip,, southLip, lower] = matched;
    northLip.left = southLip.left = KIND.tiled;
    t.borders.push(
      { ...mouth, left: KIND.tiled, pts: mouth.pts.slice(0,4), y: mouth.y!.slice(0,4) },
      { ...mouth, left: KIND.tiled, pts: mouth.pts.slice(4), y: mouth.y!.slice(4) },
      { ...upper, left: KIND.tiled, pts: upper.pts.slice(6) },
      { ...lower, left: KIND.tiled, pts: lower.pts.slice(0,6) },
      { left: KIND.road, right: KIND.tiled, closed: false, pts: [3728,7048,3794,7481] },
    );
    upper.pts = upper.pts.slice(0,8);
    lower.pts = lower.pts.slice(4);
    for (const q of [matched[0], northLip, southLip, matched[6], ...t.borders.slice(-5)]) {
      if (!q.y) continue;
      q.y = q.y.map((v,i) => {
        const z = q.pts[i | 1];
        if (z < 6260 || z > 7900 || (i % 2 ? q.right : q.left) === KIND.ballast) return v;
        return Math.min(v, Math.round(ascent(q.pts[i & ~1], z)));
      });
    }
  }
}

// Elevation in survey cm at x in cm from the tile seam.
export const floorY = (x: number) => 3491 + Math.max(0, -x - 1000) * 0.012 + Math.max(0, x - 1700) * 0.011;
export const descent = (z: number) => 3503 + Math.max(0, 7360 - z) * 0.061;
export const ascent = (x: number,z: number) => {
  const r = Math.max(0, x - 3077, (Math.abs(z - 7291) - 178) * 1.35);
  return floorY(Math.min(x,3077)) + 0.092 * r;
};

// Fit the two approaches to their original levels on the adjoining
// street. Use the same height for both finishes at a material joint.
// The abutment walls on the other side of a step remain at rail level.
export function gradeTsunohazu(m: Mesh2, left: boolean) {
  const X = left ? TILE * 100 : 0, base = m.raise, lower = new Map<number, number>();
  for (let t = 0; t < m.kind.length; t++) {
    const k = m.kind[t];
    if (k !== KIND.road && k !== KIND.tiled && k !== KIND.tarred) continue;
    for (let n = 0; n < 3; n++) {
      const p = m.tri[3 * t + n], x = m.x[p] - X, z = m.z[p];
      let y: number;
      if (left && k !== KIND.tiled) {
        if (x < -3110 || z < 5179 || z > 7701) continue;
        // Fall from the last service shed along the paved path, then
        // turn level onto the threshold.
        y = Math.min(m.y[p] + base(p,k), descent(z));
      } else if (!left && x > 2937) {
        if (x > 3800 || z < 6260 || z > 7900) continue;
        y = Math.min(m.y[p] + base(p,k), ascent(x,z));
      } else {
        if (k !== KIND.tiled || x < -2005 || z < 7114 || z > 7620) continue;
        y = floorY(x);
      }
      lower.set(32 * p + k, y - m.y[p]);
      m.own[p] = 1;
    }
  }
  m.raise = (p,k) => lower.get(32 * p + k) ?? base(p,k);
}

// Cross-laid 20 × 10 cm grey pavers. The surface kind for walking
// and the tyres was recorded upstream. Keep the tiled terrace to the
// west, which shares a kerb with the street but no top with this floor.
export function paveTsunohazu(g: GroundMesh, left: boolean) {
  const { kind, position: p, way } = g;
  for (let i = 0; i < kind.length; i++) {
    if (kind[i] !== KIND.tiled) continue;
    const x = p[i*3] - (left ? TILE : 0), z = p[i*3+2];
    if (x < -20.06 || x > 37.95 || z < 70.47 || z > 76.15) continue;
    kind[i] = KIND.pavement;
    way[2*i] = Math.PI / 2 - Math.atan(.04);
    way[2*i+1] = 3.5 / 8;
  }
  if (!left) return;

  // The blind end of the former service road and the verge form
  // one paved slope. Split the shared vertices along its northern
  // edge, otherwise even the asphalt beyond changes colour.
  const edge = new Map<number,number>(), n = kind.length;
  const here = (i: number) => p[3*i] >= 97 && p[3*i+2] >= 51.76 && p[3*i+2] <= 77.02;
  for (let i = 0; i < g.lying; i += 3) {
    const v = g.index[i], k = kind[v];
    if ((k !== KIND.road && k !== KIND.tarred) || !here(v) || !here(g.index[i+1]) || !here(g.index[i+2])) continue;
    for (let j = i; j < i+3; j++) {
      const q = g.index[j];
      if (!edge.has(q)) edge.set(q, n+edge.size);
      g.index[j] = edge.get(q)!;
    }
  }
  const more = (a: Float32Array, size: number) => {
    const b = new Float32Array(size*(n+edge.size));
    b.set(a);
    for (const [u,v] of edge) for (let d = 0; d < size; d++) b[v*size+d] = a[u*size+d];
    return b;
  };
  g.kind = new Uint8Array(n+edge.size).fill(KIND.pavement);
  g.kind.set(kind);
  g.position = more(p,3);
  g.normal = more(g.normal,3);
  g.way = more(way,2);
  for (const v of edge.values()) {
    g.way[2*v] = Math.PI/2-.234;
    g.way[2*v+1] = 3.5/8;
  }
  if (g.shade) {
    const shade = new Uint8Array(n+edge.size);
    shade.set(g.shade);
    g.shade = shade;
  }
}

// The road generator laid an asphalt patch on the slope and a gutter
// down its middle. Leave drains at the outside edges and thresholds.
export function clearRamp(l: Layer) {
  let n = 0;
  for (let i = 0; i < l.index.length; i += 3) {
    const v = l.index[i], x = l.pos[3*v], z = l.pos[3*v+2];
    if ((l.area[4*v+1] === MARK.patch || l.area[4*v+1] === MARK.tar) && z >= 52 && z < 77 && x > 97 && x < 108) continue;
    if (l.area[4*v+1] === MARK.gutter && z >= 52 && z < 71.9 && x > 100+(z-52)*.253 && x < 107) continue;
    for (let j = i; j < i+3; j++) l.index[n++] = l.index[j];
  }
  l.index.length = n;
}
