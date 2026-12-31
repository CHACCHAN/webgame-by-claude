// The westbound carriageway of the Gyoen tunnel, just south of the
// district centre. Keep the terrain, the open cut and the tunnel
// meeting along the same edges in the near and far triangulations.
import { FLOOR, GLYPH, KIND, LEVEL, PART, PER, TILE, type Border, type Sheet, type Tile } from './format';
import type { Mesh2 } from './ground';

const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
function edge(borders: Border[], left: number, right: number, pts: number[]) {
  return borders.find((b) => !b.closed && b.left === left && b.right === right && same(b.pts, pts));
}

export function joinGyoenCut(sheet: Sheet, k: number, tile: Tile): Tile {
  if (sheet.i !== 0 || sheet.j !== 2 || k !== 15) return tile;
  if (!tile.parts.some((p) => p.t === PART.portal && same(p.pts, [4376, 483, 3274])
    && same(p.p, [197, 20, -96, -19, 49, 19, 96, 0]))) return tile;
  const cut = tile.floors.find((f) => f.t === FLOOR.open && f.id === 204);
  const tunnel = tile.floors.find((f) => f.t === FLOOR.tunnel && f.id === 205);
  if (!cut || !tunnel) return tile;

  const r = KIND.road, v = KIND.void;
  const corner = edge(tile.borders, r, v, [4416, 570, 4432, 831]);
  const land = edge(tile.borders, r, v, [4432, 831, 4369, 886, 4436, 1355]);
  const head = edge(tile.borders, v, KIND.green, [4138, 625, 4165, 1009, 4253, 1483, 4453, 1478, 4447, 1436, 4442, 1397, 4436, 1355]);
  const foot = edge(tile.borders, KIND.green, r, [4932, 1280, 4778, 1305]);
  const bank = edge(tile.borders, KIND.green, r, [4778, 1305, 4735, 1310, 4608, 1336, 4568, 1342, 4529, 1346, 4492, 1349, 4436, 1355]);
  const apron = edge(tile.borders, KIND.tiled, KIND.green, [4932, 1280, 4721, 3638, 4816, 3883]);
  const kerb = tile.borders.find((b) => b.left === r && b.right === KIND.tiled && !b.closed && !b.y
    && same(b.pts.slice(0, 20), [4932, 1280, 4961, 1255, 5083, 1247, 5175, 1206, 5365, 1200, 5464, 1161, 5646, 1143, 5688, 1117, 5737, 1115, 5974, 1624]));
  const front = edge(cut.borders, v, r, [4335, 642, 4457, 1505]);
  const back = edge(cut.borders, r, v, [4132, 640, 4261, 1548]);
  const bore = edge(tunnel.borders, v, r, [4141, 701, 4249, 1463]);
  if (!corner || corner.y || !land?.y || !same(land.y, [3324, 3324, 3324, 3324, 3323, 3323])
    || !foot || foot.y || !bank?.y || !same(bank.y, [3317, 3317, 3392, 3319, 3481, 3324, 3526, 3324, 3586, 3324, 3620, 3324, 3651, 3323])
    || !head?.y || !same(head.y, [3951, 3951, 3894, 3894, 3708, 3708, 3638, 3638, 3632, 3632, 3632, 3632, 3649, 3649])
    || !front?.y || !same(front.y, [3324, 3324, 3323, 3323])
    || !back?.y || !same(back.y, [3320, 3320, 3320, 3320]) || !bore?.y || !same(bore.y, back.y)) return tile;

  // From the centre pier to the south shoulder. The old ground ended
  // up to 83 cm short of the cut. Moving only the ground leaves a
  // 2 mm slit halfway across the near lane. Give each surface the
  // other's endpoint, including its height (all coordinates in cm).
  const borders = tile.borders.map((b) => {
    if (b === corner) return { ...b, pts: [4416, 570, 4335, 642], y: [3320, 3320, 3324, 3324] };
    // The old bank curled across the shoulder, leaving a passing
    // bus less than 8 cm. Take it back to the next post of the
    // retaining wall, close to the side of the tunnel. Keep the
    // same top and match all three edges at the new corner.
    if (b === land) return { ...b, pts: [4335, 642, 4447, 1436], y: [3324, 3324, 3323, 3323] };
    if (b === head) return { ...b, pts: b.pts.slice(0, -4), y: [...b.y!.slice(0, -6), 3649, 3649] };
    // Keep the first 8.2 m of kerb just outside the bus sweep,
    // opposite the wing wall. Unpinned here, the edge took on the
    // steep grade of the grass and turned its drain up on end.
    if (apron && !apron.y && kerb) {
      if (b === foot) return { ...b, pts: [4940, 1341, 4778, 1385], y: [3324, 3324, 3323, 3323] };
      if (b === apron) return { ...b, pts: [4940, 1341, ...b.pts.slice(2)] };
      if (b === kerb) return { ...b, pts: [4940, 1341, 4971, 1336, 5092, 1316, 5187, 1300, 5374, 1269, 5475, 1252, 5656, 1222, 5700, 1215, 5748, 1207, ...b.pts.slice(18)] };
    } else if (b === foot) return { ...b, pts: [4932, 1280, 4778, 1385] };
    if (b === bank) return { ...b, y: [3323, 3323, 3392, 3323, ...b.y!.slice(4)], pts: [4778, 1385, 4735, 1390, 4608, 1410, 4568, 1416, 4529, 1421, 4492, 1428, 4447, 1436] };
    return b;
  });
  const inside = cut.borders.map((b) => {
    if (b === front) return { ...b, pts: [4335, 642, 4447, 1436, 4457, 1505], y: [3324, 3324, 3323, 3323, 3323, 3323] };
    // On the far side of the cut the overlap was less than 4 mm.
    if (b === back) return { ...b, pts: [4132, 640, ...bore.pts, 4261, 1548], y: Array(8).fill(3320) };
    return b;
  });
  return { ...tile, borders, floors: tile.floors.map((f) => f === cut ? { ...cut, borders: inside } : f) };
}

// The first underpass line begins 6 m before the road goes under.
// Continue each of the three painted strips on the surface up to
// that cut. The last point inside the cut lets Layer clip to the
// common edge. Use this copy for painting the ground alone.
export function gyoenApproach(tile: Tile) {
  const lines = tile.lines.slice();
  const extend = (colour: number, end: number[], start: number[]) => {
    const i = lines.findIndex((q) => q.level === LEVEL.ground && q.colour === colour &&
      q.width === 15 && !q.on && same(q.pts.slice(-4), end));
    if (i < 0) return;
    const other = tile.lines.some((q) => q.level === LEVEL.under && q.colour === colour &&
      q.width === 15 && !q.on && same(q.pts.slice(0, start.length), start));
    if (!other) return;
    const shared = end[2] === start[0] && end[3] === start[1];
    lines[i] = { ...lines[i], pts: [...lines[i].pts, ...start.slice(shared ? 2 : 0)] };
  };
  extend(1, [5276, 890, 4983, 954], [4983, 954, 4293, 1065]);
  extend(0, [5741, 1123, 5175, 1253], [5038, 1281, 4538, 1369, 4044, 1445]);
  extend(0, [5587, 443, 5020, 603], [4929, 622, 4543, 693, 4147, 754]);
  return { ...tile, lines };
}

// The centre of this 60 lies 3 cm north of the tile edge. Reuse its
// angle and position when draping the rest, without feeding a second
// glyph to the lane finder or moving any of the service trenches.
export function gyoenLimit(sheet: Sheet, k: number, tile: Tile) {
  if (sheet.i !== 0 || sheet.j !== 2 || k !== 15) return;
  const g = sheet.tiles[k - PER]?.glyphs.find((v) => v.g === GLYPH.limit60 && v.level === LEVEL.ground
    && v.x === 9402 && v.z === 12797 && v.a === 201);
  if (!g || tile.glyphs.some((v) => v.x === g.x && v.z === g.z - TILE * 100)) return;
  return { ...g, z: g.z - TILE * 100 };
}

// Keep the same cross sections when distant tiles shed lattice points.
export const GYOEN_GRADE_POINTS = [4600, 600, 4600, 800, 4600, 1000, 4600, 1200, 4800, 600, 4800, 800, 4800, 1200,
  5000, 800, 5000, 1000, 5000, 1200, 5200, 600, 5200, 800, 5200, 1200, 5400, 600, 5600, 600, 5600, 800] as const;

// The 2 m lattice falls from 33.30 to 33.02 m and climbs again
// just before the western bore. It also pulls the two neighbouring
// kerb points down by 17 cm. Interpolate the carriageway between
// its intact cross sections at x = 46 and 52 m. Keep the underlying
// lattice as the datum, so rasterOf gives the wheels the same face.
export function gradeGyoenMouth(m: Mesh2) {
  for (let i = 0; i < m.x.length; i++) {
    const x = m.x[i], z = m.z[i], y = m.y[i];
    if (m.own[i]) continue;
    if ((x === 4800 || x === 5000) && z >= 600 && z <= 1200 && z % 200 === 0 && y >= 3302 && y <= 3321) {
      m.y[i] = x === 4800 ? 3326 : 3328;
    } else if (((x === 4971 && z === 1336) || (x === 5092 && z === 1316)) && Math.round(y) === 3307) {
      m.y[i] = 3324;
    } else continue;
    m.own[i] = 1;
  }
}
