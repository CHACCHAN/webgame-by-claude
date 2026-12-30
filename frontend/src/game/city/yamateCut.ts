// The cut below Yamate-dori. The two ramps of the Nishishinjuku
// junction have different grades. A gap in the median had connected
// them with a steep crossfall, and the end of the cut folded the two
// surface streets down into it. Replace only this closed set of rings.
import { KIND, LATTICE, PART, POINTS, TILE, type Border, type Sheet, type Tile } from './format';

// cm in -4_4, tile 12, south to north. West wall x,z, upper street,
// divider x,z and the two carriageway levels, east wall x,z, upper
// street. The last row is just before the difference disappears.
// Taper the east shoulder at the side street so that a bus swinging
// into the lane clears the coping with the back corner of its body.
const sections = [
  [4405, 7236, 3289, 4981, 7339, 2864, 2758, 5472, 7426, 3311],
  [4439, 7019, 3293, 5019, 7122, 2876, 2773, 5523, 7211, 3316],
  [4520, 6620, 3301, 5098, 6737, 2898, 2800, 5632, 6845, 3325],
  [4599, 6228, 3307, 5178, 6345, 2921, 2828, 5729, 6456, 3333],
  [4756, 5631, 3319, 5328, 5780, 2955, 2870, 5869, 5923, 3345],
  [4927, 5046, 3330, 5495, 5213, 2988, 2910, 6009, 5365, 3358],
  [5100, 4470, 3342, 5669, 4641, 3022, 2952, 6148, 4784, 3374],
  [5300, 3799, 3352, 5870, 3970, 3062, 3004, 6329, 4106, 3389],
  [5619, 2744, 3369, 6188, 2919, 3126, 3081, 6635, 3058, 3412],
  [5948, 1689, 3383, 6513, 1874, 3188, 3159, 6971, 2023, 3437],
  [6165, 1024, 3395, 6726, 1207, 3228, 3210, 7188, 1357, 3454],
  [6321, 549, 3404, 6878, 730, 3258, 3246, 7338, 880, 3466],
  [6464, 122, 3417, 7006, 299, 3285, 3279, 7476, 452, 3479],
];

// Above the cut, two copings turn onto the street beyond the tile
// joint. In both directions the cut is on the right of the line.
// Keep the rail ends on the same normal at the joint.
const nw = [6508, 0, 3420], ne = [7625, 0, 3491];
const westRail = [...sections.flatMap(([x, z, y]) => [x, z, y]), ...nw];
const eastRail = [...ne, ...sections.slice().reverse().flatMap(r => r.slice(7))];

function northLips(t: Tile | null) {
  const b = t?.borders;
  return b?.[219]?.pts.join() === '7014,10885,7068,10800,7103,10788,7115,10800,7102,10922,6900,11525,6508,12800' &&
    b[219].y?.slice(-6).join() === '3412,3486,3373,3465,3292,3420' &&
    b[221]?.pts.join() === '7625,12800,8100,11325,8237,10910,8310,10791,8329,10780,8345,10780,8360,10812,8351,10873,8250,11175' &&
    b[221].y?.slice(0, 6).join() === '3312,3491,3425,3529,3458,3522';
}

export function yamateLips(s: Sheet, k: number) {
  if (s.i !== -4 || s.j !== 4 || k !== 8 && k !== 12) return;
  const t = s.tiles[12];
  if (t?.parts.length !== 6 || t.parts[4].t !== PART.closed || t.parts[5].t !== PART.closed ||
      t.parts[0].t !== PART.barrier || t.parts[0].pts.length !== sections.length * 3 ||
      t.parts[0].pts[0] !== sections[0][3] + 30 || t.parts[0].pts[2] !== sections[0][5] + 20) return;
  if (k === 12) return [westRail, eastRail];
  if (!northLips(s.tiles[8])) return;
  return [
    [nw[0], 12800, nw[2], 6900, 11525, 3465, 7102, 10922, 3486],
    [8237, 10910, 3522, 8100, 11325, 3529, ne[0], 12800, ne[2]],
  ];
}

type Row = [x: number, z: number, left: number, right: number];
const border = (row: Row[], left: number = KIND.road, right: number = KIND.wall): Border => ({
  left, right, closed: false, pts: row.flatMap(([x, z]) => [x, z]), y: row.flatMap(([, , a, b]) => [a, b]),
});

function fits(t: Tile) {
  const [w, e] = t.parts.slice(4);
  if (t.borders.length !== 169 || t.parts.length !== 6 ||
      w?.t !== PART.closed || w.p.join() !== '121,39,44' || w.pts.join() !== '4603,7861,2842' ||
      e?.t !== PART.closed || e.p.join() !== '120,39,56' || e.pts.join() !== '5097,7918,2732' ||
      !t.parts.slice(0, 2).every(p => p.t === PART.barrier && p.p.join() === '0,9') ||
      t.parts[0].pts.join() !== '5041,4707,3128,5270,3951,3120,5498,3194,3121' ||
      t.parts[1].pts.slice(-3).join() !== '5706,6440,2873') return false;
  const b = t.borders;
  return b[18].pts.join() === '6400,25,6408,0' && b[19].pts.slice(0, 2).join() === '6508,0' &&
    b[32].pts.slice(-4).join() === '6254,1238,6181,1174' && b[79].pts.slice(-2).join() === '4266,7992' &&
    b[80].pts.join() === '4266,7992,4211,8241,4200,8561,4155,8731,4150,8926,4125,8974,4188,9039,4425,9050,4473,9027,4656,9025,4789,8964,4837,8912,4900,8775,5058,8187' && b[90].pts.join() === '4795,7895,4855,7905' &&
    b[97].pts.slice(0, 6).join() === '5205,5680,5327,5247,5374,5159' &&
    b[134].pts.slice(0, 2).join() === '7725,0' && b[154].pts.slice(-2).join() === '7625,0' &&
    b[167].pts.slice(-2).join() === '5979,1681' &&
    t.lines.slice(18, 25).map(l => l.pts.slice(0, 2).join()).join() === '7572,0,5166,6195,7281,0,4369,7819,4911,7915,5256,6069,4640,7867';
}

// The median carries a 60 cm wide concrete barrier. Its west side
// follows the higher ramp. At its nose the roads are level again.
function cut(t: Tile) {
  const west: Row[] = [], east: Row[] = [];
  const up: Row[] = [], down: Row[] = [];
  const median: number[] = [], flank: number[] = [];
  for (const [x, z, top, m, n, y, h, a, b, lip] of sections) {
    west.push([x, z, y, top]);
    east.push([a, b, h, lip]);
    const side = Math.round(60 * (n - z) / (m - x));
    const crown = up.length ? y : 3300;
    up.push([m, n, y, crown]);
    down.push([m + 60, n + side, h, crown]);
    median.push(m + 30, n + Math.round(side / 2), y + 20);
    flank.push(a - 32, b - Math.round(side / 2), h);
  }
  // The roof of the closed end reaches the streets at either side.
  // The parked posts and the crossing behind it stay on level ground.
  const outer: Row[] = [
    [7725, 0, 3491, 3491], [7460, 836, 3465, 3465], [6990, 2275, 3432, 3432],
    [6496, 3924, 3405, 3405], [6049, 5580, 3356, 3356], [5588, 7263, 3315, 3315],
    [5511, 7558, 3308, 3308], [5419, 7628, 3301, 3301],
    [4266, 7415, 3285, 3285], [4312, 7100, 3291, 3291], [4491, 6212, 3307, 3307],
    [4670, 5641, 3319, 3319], [5221, 3762, 3352, 3352], [5852, 1658, 3383, 3383],
    [6408, 0, 3419, 3419],
  ];
  // A continuous inner edge gives each side its surveyed height,
  // right up to the shutter. Drop the centre pier inside its casing.
  west.push([6508, 0, 3292, 3420]);
  east.push([7625, 0, 3312, 3491]);
  up.splice(1, 0, [4985, 7319, 2865, 2865]);
  down.splice(1, 0, [5045, 7330, 2759, 2865]);
  const inner = [...west.reverse(), ...up, ...down.reverse(), ...east];
  // Pedestrian refuge beyond the crossing. Keep the southern outline
  // of the surveyed island. Its north end now meets the roof at grade.
  const end = t.borders[80].pts;
  const refuge = [5190, 7586, 5100, 8025];
  for (let i = end.length - 2; i >= 0; i -= 2) refuge.push(end[i], end[i + 1]);
  refuge.push(4360, 7432);
  const apron: Row[] = [[5190, 7586, 3298, 3298], [4360, 7432, 3286, 3286]];
  const front = outer.findIndex(([x]) => x === 4266);
  const sides = [
    border([...outer.slice(0, front), apron[0]]),
    border(apron, KIND.pavement),
    border([apron[1], ...outer.slice(front)]),
  ];
  t.borders = t.borders.filter((_, i) =>
    !(i >= 14 && i <= 22 || i >= 28 && i <= 32 || i >= 74 && i <= 84 ||
      i >= 90 && i <= 97 || i >= 134 && i <= 167));
  t.borders.push(border(inner), ...sides,
    { left: KIND.road, right: KIND.pavement, closed: false, pts: refuge },
    { left: KIND.pavement, right: KIND.green, closed: true, pts: [4340, 8330, 4895, 8415, 4750, 8830, 4305, 8850] });

  // The short west barrier was suspended over the cut. The retaining
  // wall itself protects that side. Seat the two barriers on the
  // divider and at the other side of the lower ramp.
  t.parts[0].pts = median;
  t.parts[1].pts = [...flank, 7605, 0, 3332];

  const lines = t.lines;
  // Two lanes uphill. East of the barrier the shoulders leave only
  // a single clear strip to the closed end. Match the five stripes of
  // tile 8, with no paint climbing the sides of the cut.
  const path = (lane: number, end: number) => {
    const pts: number[] = [];
    for (const [x, z, , m, n, , , a, b] of sections) {
      const slope = (n - z) / (m - x);
      const [u, v] = lane === 0 ? [x + 32, z + 32 * slope] :
        lane === 1 ? [(x + m) / 2, (z + n) / 2] :
        lane === 2 ? [m - 28, n - 28 * slope] :
        lane === 3 ? [m + 83, n + 83 * slope] : [a - 82, b - 82 * slope];
      pts.push(Math.round(u), Math.round(v));
    }
    return [...pts, end, 0];
  };
  const reverse = (p: number[]) => {
    const q: number[] = [];
    for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]);
    return q;
  };
  lines[21].pts = path(0, 6528);
  lines[24].pts = path(1, 6816);
  lines[19].pts = reverse(path(2, 7074));
  lines[22].pts = path(3, 7136);
  lines[18].pts = reverse(path(4, 7572));
  lines[20].pts = [7281, 0, 7203, 263, 7080, 640];
  lines[23].pts = [7086, 64, 7105, 0];
}

// cm. Only samples inside the cut and its cover, strictly inside
// this tile. The outer road and all shared lattice points stay put.
function levels(s: Sheet) {
  const step = LATTICE * 100;
  for (let z = step; z <= 8200; z += step) for (let x = 4200; x <= 7800; x += step) {
    let best = Infinity, level = 0;
    for (let i = 1; i < sections.length; i++) {
      const a = sections[i - 1], b = sections[i];
      const dx = b[3] - a[3], dz = b[4] - a[4];
      const f = Math.max(0, Math.min(1, ((x - a[3]) * dx + (z - a[4]) * dz) / (dx * dx + dz * dz)));
      const at = (k: number) => a[k] + f * (b[k] - a[k]);
      const d = Math.hypot(x - at(3), z - at(4));
      if (d >= best) continue;
      best = d;
      const slope = (at(4) - at(1)) / (at(3) - at(0));
      const side = (x - at(3) + (z - at(4)) * slope) / (1 + slope * slope);
      if (side < at(0) - at(3) || side > at(7) - at(3)) level = 0;
      else if (i === 1 && z > a[4] + (x - a[3]) * slope) {
        // The refuge continues beyond the two old ends. Its paving
        // falls south with the street and east to west across the roof.
        level = 3280 + .02 * (x - 4200) - .012 * (z - 8000);
      }
      else level = side < 30 ? at(5) : at(6);
    }
    if (level) s.y[(3 * TILE / LATTICE + z / step) * POINTS + x / step] = Math.round(level / 2) * 2;
  }
}

export function fitYamateCut(s: Sheet) {
  if (s.i !== -4 || s.j !== 4) return;
  const tile = s.tiles[12];
  if (!tile || !fits(tile) || !northLips(s.tiles[8])) return;
  cut(tile);
  levels(s);
}
