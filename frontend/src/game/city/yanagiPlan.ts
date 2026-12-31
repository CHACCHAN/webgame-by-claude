// The railway side of 思い出横丁 and the alley that links its three streets.
// Coordinates apply only to the corresponding survey, including the corners
// of the shops on which the sign boards and service cables are fixed.
import { KIND, type Building, type Sheet, type Tile } from './format';
import { matchesRailway } from './tsunohazuPlan';

const anchors = [
  [4,1, 342,61,1,0,11,0,0, [6560,11860,6531,12339,6116,12384,5978,11933]],
  [4,2, 326,66,0,2,1,47,0, [8142,10554,7191,10744,7130,10408,7409,10369,7385,10044,8016,9918]],
  [4,4, 339,64,0,2,1,47,0, [8387,11312,8381,11987,7886,12093,7730,11876,7685,11885,7639,11664,7728,11646,7689,11455]],
  [4,10, 345,59,1,0,11,0,0, [7042,12165,7094,12441,6673,12494,6636,12198]],
  [4,11, 347,34,1,0,11,0,0, [6065,12628,6206,12612,6304,12573,6356,12592]],
  [4,14, 336,54,1,0,11,0,0, [7239,12167,7253,11369,7259,11247,7211,10989,7563,10908,7667,11411,7679,11408,7727,11645,7639,11664,7685,11886,7704,11882,7797,12337,7358,12427,7409,11984]],
  [4,16, 332,80,0,2,1,47,0, [8387,11312,7689,11455,7679,11408,7667,11410,7542,10801,8252,10655]],
  [4,18, 321,49,0,1,1,47,0, [8502,9495,8463,9453,8427,9108,8742,9186]],
  [4,20, 345,71,0,2,1,47,0, [7913,12643,7935,12787,7590,12840,7531,12480,8523,12317,8619,12906,8271,12960,8215,12596]],
  [4,21, 346,48,1,0,11,0,0, [6735,12607,6720,12488,7068,12445,7083,12564]],
  [8,0, 347,84,0,2,1,47,0, [8643,170,8801,835,8184,982,8026,317]],
  [8,20, 358,49,0,1,9,47,0, [9354,793,9718,724,9888,1627,9524,1696]],
  [8,26, 361,62,1,0,11,0,0, [8054,3718,8292,3650,8295,3675,8165,4300,8161,4231]],
  [8,35, 361,62,1,0,11,0,0, [7201,3593,7407,3566,7436,3784,7808,3735,7869,4200,7266,4082]],
  [8,41, 346,53,0,2,1,47,0, [6809,425,6714,-142,7260,-233,7355,333]],
  [8,42, 347,63,1,2,1,47,0, [6065,251,6031,-28,6628,-102,6663,175]],
] as const;

function same(a: number[], b: readonly number[]) {
  return a.length === b.length && b.every((v,i) => a[i] === v);
}

// At this corner the road turns around a one-storey house. Stay on
// the bank's side of its measured kerb, including the notch at z=742.
const verge = [8574,10129,8631,10196,8632,10267,8616,10304,8576,10335,8859,11810,9067,12800];
const end = [9067,0,9330,1212];

// Street side of the retaining wall in city metres. Each side of the tile
// boundary uses the same point. Its west face also stops people and vehicles.
type Point = readonly [x: number, z: number];
const seam: Point = [-933,768];
const north: Point[] = [[-938.91,735.01],[-937.42,742.31],[-935.06,758.1],seam];
const south: Point[] = [seam,[-931.36,775.93],[-930.44,775.93]];

export interface Yanagi {
  z0: number;
  bank: Point[];
  railSide: boolean;
  above?: readonly Building[];
}

// Repaving the gallery below the tracks makes a shallow copy of the tile.
// The building array remains the survey's own in all three consumers.
const plan = new WeakMap<Tile['buildings'],Yanagi>();
export const yanagiAt = (t: Tile) => plan.get(t.buildings);

export function openYanagi(s: Sheet) {
  if (s.i !== -2 || s.j !== 1) return;
  const a = s.tiles[4], b = s.tiles[8];
  const matches = (tile: Tile, points: number[]) => tile.borders.some(e =>
    e.left === KIND.green && e.right === KIND.road && same(e.pts,points));
  if (!a || !b || !matches(a,verge) || !matches(b,end)) return;
  for (const [k,i,base,h,build,floors,use,town,tops,ring] of anchors) {
    const lot = s.tiles[k]!.buildings[i];
    if (!lot || lot.base !== base || lot.height !== h || lot.build !== build ||
        lot.storeys !== floors || lot.use !== use || lot.town !== town ||
        lot.roofs.length !== tops || !same(lot.ring,ring)) return;
  }

  // These surveys are the cover over the alley, including a 0.17 m²
  // sliver at the west end. At ground level the longer footprint left
  // only 0.32–0.48 m to the opposite doorway.
  const above = [a.buildings[11],a.buildings[21]];
  for (const lot of above) lot.build = 3;
  const railSide = matchesRailway(a,b);
  plan.set(a.buildings,{ z0:640, bank:north, above, railSide });
  plan.set(b.buildings,{ z0:768, bank:south, railSide });
}
