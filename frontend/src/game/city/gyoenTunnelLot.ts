// The westbound carriageway of the Gyoen tunnel, just south of the
// district centre. Keep the terrain, the open cut and the tunnel
// meeting along the same edges in the near and far triangulations.
import { FLOOR, GLYPH, KIND, LEVEL, PART, PER, TILE, type Border, type Sheet, type Tile } from './format';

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
  const front = edge(cut.borders, v, r, [4335, 642, 4457, 1505]);
  const back = edge(cut.borders, r, v, [4132, 640, 4261, 1548]);
  const bore = edge(tunnel.borders, v, r, [4141, 701, 4249, 1463]);
  if (!corner || corner.y || !land?.y || !same(land.y, [3324, 3324, 3324, 3324, 3323, 3323])
    || !front?.y || !same(front.y, [3324, 3324, 3323, 3323])
    || !back?.y || !same(back.y, [3320, 3320, 3320, 3320]) || !bore?.y || !same(bore.y, back.y)) return tile;

  // From the centre pier to the south shoulder. The old ground ended
  // up to 83 cm short of the cut. Moving only the ground leaves a
  // 2 mm slit halfway across the near lane. Give each surface the
  // other's endpoint, including its height (all coordinates in cm).
  const borders = tile.borders.map((b) => {
    if (b === corner) return { ...b, pts: [4416, 570, 4335, 642], y: [3320, 3320, 3324, 3324] };
    if (b === land) return { ...b, pts: [4335, 642, 4436, 1355], y: [3324, 3324, 3323, 3323] };
    return b;
  });
  const inside = cut.borders.map((b) => {
    if (b === front) return { ...b, pts: [4335, 642, 4436, 1355, 4457, 1505], y: [3324, 3324, 3323, 3323, 3323, 3323] };
    // On the far side of the cut the overlap was less than 4 mm.
    if (b === back) return { ...b, pts: [4132, 640, ...bore.pts, 4261, 1548], y: Array(8).fill(3320) };
    return b;
  });
  return { ...tile, borders, floors: tile.floors.map((f) => f === cut ? { ...cut, borders: inside } : f) };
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
