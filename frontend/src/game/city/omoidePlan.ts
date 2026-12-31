// The single-sided arcade of 思い出横丁. One survey footprint turns
// around the north entrance, then crosses a tile boundary at z = 768.
// The city, the people and the traffic all read it through withStations.
import { USE, type Building, type Sheet, type Tile } from './format';
import { keepTreeClearance } from './treeCanopy';

const outline = [7932,8949, 7057,8830, 5580,10275, 6337,16710, 6068,16626, 5270,10179,
  5783,9431, 6351,8892, 6989,8523, 7704,8650, 7849,8748] as const;

// A bent for each bay and one either side of the way through. City metres
// from the street towards the shops, then the height of the roof. The survey
// traces the fascia and the inside girder. Extend the sheet to the walls.
// The thresholds of the three entrances and the east crosswalk stay clear.
export type Bent = readonly [x: number, z: number, innerX: number, innerZ: number, top: number];
const straight = (z: number): Bent => [
  -971.3 + 7.98 * (z - 741.79) / 64.47, z, -967.03 + 7.83 * (z - 742.74) / 64.98, z,
  38.24 + 1.48 * (z - 741.79) / 64.47,
];
const seam = straight(768);
const north: Bent[] = [
  [-944.68,729.49, -945.47,730.63, 37.46],
  [-945.51,727.48, -946.03,730.53, 37.46],
  [-946.96,726.50, -947.29,730.34, 37.46],
  [-950.43,725.88, -950.27,729.86, 37.46],
  [-954.11,725.23, -952.83,729.46, 37.46],
  [-957.52,727.20, -957.03,733.20, 37.62],
  [-960.49,728.92, -959.36,735.44, 37.78],
  [-966.17,734.31, -963.82,739.59, 38.02],
  [-968.82,738.17, -965.55,741.26, 38.14],
  [-971.30,741.79, -967.03,742.74, 38.24],
  ...[746.52, 751.25, 755.98, 760.71, 765.44].map(straight), seam,
];
const south: Bent[] = [seam, ...[770.5, 775.6, 780.7, 785.8, 790.9, 796, 801.1, 805.55].map(straight),
  [-963.32,806.26, -959.18,807.72, 39.72]];

/** A column foot just inside the kerb-side beam. The same coordinates
 * (arithmetic only) for drawing, vehicle stops and the people's worker. */
export function columnAt([x, z, u, v]: Bent): [number, number] {
  return [x + (u - x) * 0.095, z + (v - z) * 0.095];
}

export interface Arcade {
  /** the survey record in tile 4. No survey record belongs to tile 8. */
  house?: Building;
  z0: number;
  frames: Bent[];
  columns: Bent[];
}

const counters = new WeakSet<Building>();
export const entranceShops = (b: Building) => counters.has(b);

// The gallery below the tracks shares the north tile. Its new paving
// gives Ground and the distant mesh a copy with new props and borders.
// The survey's building list is shared by both versions of the tile.
const arcades = new WeakMap<Tile['buildings'], Arcade>();
export const arcadeOf = (t: Tile) => arcades.get(t.buildings);

export function openArcade(s: Sheet) {
  if (s.i !== -2 || s.j !== 1) return;
  const a = s.tiles[4], b = s.tiles[8], h = a?.buildings[25];
  if (!a || !b || !h || h.build !== 2 || h.base !== 321 || h.height !== 73 || h.storeys ||
      h.use !== USE.other || h.town !== 0 || h.roofs.length || h.ring.length !== outline.length ||
      !outline.every((v, k) => h.ring[k] === v)) return;
  // The sign and the first row of lanterns span the gap between these lots.
  const left = a.buildings[17], pub = a.buildings[3];
  if (!left || left.use !== USE.shop || left.build !== 2 || left.base !== 321 || left.height !== 178 ||
      left.storeys !== 4 || left.ring.length !== 14 ||
      ![7385,10044,7409,10369,7130,10408,6983,9053,7121,8943,7852,9061,8016,9918].every((v,k) => left.ring[k] === v)) return;
  if (!pub || pub.use !== USE.other || pub.build !== 1 || pub.base !== 329 || pub.height !== 70 ||
      pub.storeys || pub.roofs.length || pub.ring.length !== 12 ||
      ![6765,9382,6804,10072,6310,10504,5745,10607,5692,10274,6700,9315].every((v,k) => pub.ring[k] === v)) return;
  // As for the other roofs standing over a street, omit the footprint
  // from collision, the raster of closed houses and barriers to pedestrians.
  keepTreeClearance(h);
  h.build = 3;
  // This bar block begins 4.18 m north of the ordinary LANES search.
  pub.use = USE.shop;
  pub.lane = 0.15;
  counters.add(pub);
  // Share the span evenly on either side of the bend. The corner
  // under the illuminated sign and the eastern crossing stay open.
  arcades.set(a.buildings, { house: h, z0: 640, frames: north, columns: north.filter((_, i) => i >= 2 && i !== 3 && i !== 5 && i !== 8 && i < north.length - 1) });
  arcades.set(b.buildings, { z0: 768, frames: south, columns: south.slice(1,-1) });
}
