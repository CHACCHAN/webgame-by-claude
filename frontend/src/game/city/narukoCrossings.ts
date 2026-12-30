// 成子坂下, on 青梅街道. Retain the traffic worker's stop lines
// and the dropped kerbs people walk to. Fit the road paint and the yellow paving on the south arm.
import { KIND, LEVEL, type Tile } from './format';
import { MARK, type Layer } from './paving';

// Tokyo 2024 ward survey, 09LD1627, measured from the return intensity.
// See tools/city/naruko_crossings.py and docs/realism/naruko-crossings.md.
// Ends of the centre line and width in metres, then for each carriageway
// the position of the first white stripe, pitch, skew and count.
type Crossing = {
  axis: [x: number, z: number, endX: number, endZ: number];
  width: number;
  rows: [first: number, pitch: number, skew: number, count: number][];
};

const west: Crossing = {
  axis: [-1970.462, 444.725, -1978.189, 465.204], width: 6.10,
  rows: [[-.209, .903, .015, 12], [12.081, .898, .025, 12]],
};
const east: Crossing = {
  axis: [-1936.789, 457.141, -1944.872, 478.725], width: 6.11,
  rows: [[-.264, .905, 0, 14], [15.932, .913, -.005, 8]],
};
const south: Crossing = {
  axis: [-1970.454, 474.776, -1955.018, 480.635], width: 5.96,
  rows: [[-.038, .911, .157, 19]],
};

// The five old rectangles and three stop lines. Coordinates from the
// corner of this tile in cm, the road heading and the span across it.
const bars = [
  [0, 10537, 9180, 177, 714], [1, 7195, 7604, 176, 1115],
  [2, 7617, 6594, 48, 1065], [3, 8472, 9479, 238, 1649],
  [4, 10962, 7898, 49, 1214], [12, 7242, 6395, 48, 1016],
  [13, 10936, 9325, 178, 765], [15, 7950, 9661, 107, 778],
];

// End the incoming edge lines at the stop bars, the outgoing ones
// just clear of the new stripes. No change to the lane guides in Marks.
// Index in tile.lines, end near the crossing, next point, new endpoint (cm).
const ends = [
  [16, 10, 7605, 6003, 7173, 5834, 7432, 5935],
  [35, 0, 6856, 7800, 6384, 7603, 6772, 7765],
  [18, 0, 11387, 7422, 12800, 7949, 11419, 7434],
  [28, 0, 7781, 9352, 6806, 11080, 7690, 9514],
];

// Centre in cm on the original lane and heading (rad), then the new
// centre. Move the incoming arrow back 1.65 m and 35 cm into the lane,
// the outgoing arrows 40 cm east and 1.90 m west along their directions.
// Keep the same turn, scale and pitch everywhere beyond these three.
const arrows = [
  [7421, 5967, 1.1817, 7255, 5936],
  [11453, 7517, 1.2204, 11490, 7531],
  [6871, 7741, -1.974, 6696, 7667],
];

function arrow(x: number, z: number, heading: number): [number, number] | undefined {
  for (const [X, Z, a, u, v] of arrows)
    if (Math.round(x) === X && Math.round(z) === Z && Math.abs(heading - a) < .0001) return [u, v];
}

function stripes(layer: Layer, { axis: [x, z, a, b], width, rows }: Crossing) {
  const length = Math.hypot(a - x, b - z), u = (a - x) / length, v = (b - z) / length;
  const X = (x + 2048) * 100, Z = (z - 384) * 100, r = width / 2;
  for (const [first, pitch, skew, count] of rows) {
    // t along the crossing, d to the side. On 十二社通り a stripe
    // travels almost a metre along the crossing from side to side.
    const point = (s: number, d: number) => {
      const t = s - skew * d;
      return [X + 100 * (u * t - v * d), Z + 100 * (v * t + u * d)];
    };
    const middle = first + (count - 1) * pitch / 2, lo = first - .245, hi = 2 * middle - lo;
    // The shader integrates a .90 m period over a pixel. Map s = t +
    // skew*d into that coordinate so each row stays one continuous band.
    const k = .9 / pitch, dx = (u - skew * v) * k / 100, dz = (v + skew * u) * k / 100;
    layer.lay([...point(lo, r), ...point(hi, r), ...point(hi, -r), ...point(lo, -r)],
      [-X * dx - Z * dz - middle * k, dx, dz, (X * v - Z * u) / 100, -v / 100, u / 100],
      1 << KIND.road, MARK.zebra, count % 2 ? .25 : .75, .285);
  }
}

export function narukoCrossings(layer: Layer, tile: Tile, corner: readonly [number, number]) {
  if (corner[0] !== -2048 || corner[1] !== 384) return;
  for (const [i, x, z, a, w] of bars) {
    const b = tile.bars[i];
    if (!b || b.x !== x || b.z !== z || b.a !== a || b.w !== w || b.zebra !== (i < 5)
        || b.l !== (i < 5 ? 400 : 45) || b.level !== LEVEL.ground) return;
  }
  const lines = tile.lines.slice();
  for (const [i, j, x, z, u, v, a, b] of ends) {
    const l = lines[i], next = j ? j - 2 : 2;
    if (!l || l.colour || l.width !== 15 || l.on || l.level !== LEVEL.ground ||
        l.pts[j] !== x || l.pts[j + 1] !== z || l.pts[next] !== u || l.pts[next + 1] !== v ||
        (j && l.pts.length !== j + 2)) return;
    const pts = l.pts.slice();
    pts[j] = a;
    pts[j + 1] = b;
    lines[i] = { ...l, pts };
  }
  // The south arm is oblique. Place both 3 m tactile strips where
  // the dropped kerb and the actual painted width have room for them.
  const warning = tile.bars.slice(), s = warning[3];
  warning[3] = { ...s, x: s.x + 24, z: s.z - 50, l: 360 };
  stripes(layer, west);
  stripes(layer, east);
  stripes(layer, south);
  return {
    arrow,
    walk: { borders: tile.borders, bars: warning },
    road: { ...tile, lines, bars: tile.bars.slice(5) },
  };
}
