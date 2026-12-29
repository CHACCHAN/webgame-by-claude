// Two surveyed crossings meet a small tarred island in front of Gyoen-dori.
// Match the source tile (before smoothing its kerbs) in both workers.
import { KIND, LEVEL, PROP, SIGN, type Tile } from './format';

export const islandOutline = [
  6999, 4077, 7108, 4066, 7244, 4130, 7684, 4496, 7719, 4550, 7716, 4599,
  7673, 4626, 7570, 4610, 6970, 4303, 6929, 4251, 6920, 4186, 6945, 4122,
];

export function gyoenIsland(x: number, z: number, tile: Tile) {
  if (x !== -384 || z !== 1152) return false;
  const north = tile.bars[4], south = tile.bars[1], edge = tile.borders[108], sign = tile.props[22];
  return north?.zebra && north.level === LEVEL.ground && north.x === 7402 && north.z === 3386
    && north.a === 39 && north.w === 1344 && north.l === 670
    && south?.zebra && south.level === LEVEL.ground && south.x === 6612 && south.z === 4693
    && south.a === 170 && south.w === 994 && south.l === 631
    && edge?.closed && edge.left === KIND.road && edge.right === KIND.tarred
    && edge.pts.length === islandOutline.length && islandOutline.every((v, i) => edge.pts[i] === v)
    && sign?.t === PROP.sign && sign.level === LEVEL.ground && sign.p === SIGN.noEntry
    && sign.x === 6980 && sign.z === 4250 && sign.a === 172;
}

// Midway between their facing ends, u is across the crossing towards
// the east and d towards the garden. One half-turn = 128 survey units.
export const islandHeading = (40.5 - 64) * Math.PI / 128;
// cos(heading), -sin(heading) as constants. The people's worker needs
// identical arithmetic across browsers even where a grid cell just fits.
const ux = .838224705554838, uz = .545324988422046;
export function islandAt(u: number, d: number): [number, number] {
  return [69.42 + u * ux - d * uz, 41.01 + u * uz + d * ux];
}

// The mapped turning lanes pass through the west tip seen in the photo.
// Follow the south edge of the existing east kerb, from its vertex 8
// towards 7, set in by 68 cm. Leave room for a bus on the tight turn.
const x = islandOutline[16] / 100, z = islandOutline[17] / 100;
const dx = islandOutline[14] / 100 - x, dz = islandOutline[15] / 100 - z;
const length = Math.sqrt(dx * dx + dz * dz);
export const islandRail = [.67, 1.49, 2.31].map((s) =>
  [x + (s * dx + .68 * dz) / length, z + (s * dz - .68 * dx) / length] as const);
