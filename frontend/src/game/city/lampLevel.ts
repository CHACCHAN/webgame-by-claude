// How bright a street lamp is drawn with the finer light, by what else lights its street (quality ultra by night; DOM-free:
// the page and the light workers both ask, and get the same).
//
// A photograph is taken for the light of its street. Among shops that is theirs: a lamp gives the road 10 to 20 lx, a shop
// its pavement 100 to 300, so there the lamps hardly count and the road between two bright pavements is dark. In a street
// without shops the same lamps are all there is: the picture is taken three stops longer, and what one sees are their pools,
// one behind the other, and under a town's bright sky the yards between them. Here the picture has one exposure, so the lamps
// are dimmed among shops instead, each by those round it, and the sky's light with them.
import { TILE } from './format';
import { GLOW } from './shops';

/** m a cell of what the shops and signs of a tile shine; cells along a tile's side */
const CELL = 8, SIDE = TILE / CELL;
/** m: shops further off than this are another street's */
const ROUND = 36;
/**
 * the level of a lamp among many shops and of one without any (beside `street.ts`' `POWER`), and how much shining takes it half
 * way (m² of white); `sky`: how many times as much the night sky gives a place where nothing shines as a street of shops
 */
export const LEVEL = { least: 0.2, alone: 0.9, half: 60, bend: 1.5, sky: 4 };

/** What a tile's shops and signs shine in each cell of 8 m: m² as bright as white paper is drawn. */
export function shineOf(glows: readonly number[]): Float32Array {
  const out = new Float32Array(SIDE * SIDE);
  for (let g = 0; g < glows.length; g += GLOW) {
    // (what hangs over a tile's edge counts to its last cell)
    const i = Math.min(SIDE - 1, Math.max(0, Math.floor(glows[g] / CELL))), j = Math.min(SIDE - 1, Math.max(0, Math.floor(glows[g + 1] / CELL)));
    out[j * SIDE + i] += 4 * glows[g + 4] * glows[g + 10] * (0.3 * glows[g + 11] + 0.59 * glows[g + 12] + 0.11 * glows[g + 13]);
  }
  return out;
}

/** the level of a lamp at x, z (m); `tile`: what `shineOf` says of the tile that far (in tiles) from the place x and z are counted from */
export function lampLevel(x: number, z: number, tile: (i: number, j: number) => Float32Array | null | undefined): number {
  let sum = 0;
  const i0 = Math.floor((x - ROUND) / CELL), i1 = Math.floor((x + ROUND) / CELL), j0 = Math.floor((z - ROUND) / CELL), j1 = Math.floor((z + ROUND) / CELL);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const near = 1 - (((i + 0.5) * CELL - x) ** 2 + ((j + 0.5) * CELL - z) ** 2) / (ROUND * ROUND);
    if (near <= 0) continue;
    const I = Math.floor(i / SIDE), J = Math.floor(j / SIDE), of = tile(I, J);
    if (of) sum += of[(j - J * SIDE) * SIDE + i - I * SIDE] * near * near;
  }
  return LEVEL.least + (LEVEL.alone - LEVEL.least) / (1 + (sum / LEVEL.half) ** LEVEL.bend);
}

/** the level of the night sky's light at a place: 1 among shops */
export const skyLevel = (...at: Parameters<typeof lampLevel>) => 1 + ((LEVEL.sky - 1) * (lampLevel(...at) - LEVEL.least)) / (LEVEL.alone - LEVEL.least);
