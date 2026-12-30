import { float, floor, min, select, step, vec2 } from 'three/tsl';
import type { Float, Vec2 } from './tslNoise';

/**
 * How the passes' walls of concrete blocks are laid (間知ブロックの谷積み): blocks of 400 × 250 mm on their corners at 45°, all of
 * a course leaning the same way and those of the next the other way. The tile (`blockwall_c`, `blockwall_n`) is drawn by
 * `tools/textures/block_wall.py`, whose header names the sources; its measures and these are the same.
 */
/** m: a block with its joint, across and along */
export const BLOCK = { wide: 0.26, long: 0.41 } as const;
/** blocks from side to side of the tile, pairs of courses from bottom to top */
export const BLOCK_TILE = { across: 6, courses: 4 } as const;
/** m from block to block along the wall, and from one pair of courses to the next */
const PITCH = BLOCK.wide * Math.SQRT2, PAIR = BLOCK.long * Math.SQRT2;
/** m: the tile */
export const BLOCK_METRES = [BLOCK_TILE.across * PITCH, BLOCK_TILE.courses * PAIR] as const;

/** the same sum in plain numbers (tests): the block a place on the wall belongs to, and where in it that is (m from a corner) */
export function blockOf(x: number, y: number) {
  const { wide: W, long: L } = BLOCK, u = (x + y) * Math.SQRT1_2, v = (x - y) * Math.SQRT1_2;
  const m = Math.floor((u - v + W) / (2 * L)), k = Math.floor((v + m * L) / W), a = u - k * W - m * L;
  if (a >= 0 && a < L) return { left: 0, place: k, pair: m, along: a, across: v + m * L - k * W };
  const m2 = Math.floor((u - v - L + W) / (2 * L)), k2 = Math.floor((u - L - m2 * L) / W);
  return { left: 1, place: k2, pair: m2, along: v + m2 * L - k2 * W - (W - L), across: u - L - m2 * L - k2 * W };
}

/** `at`: m along the wall and up its face. The block's number (whole; two of them), and how far down it the next joint lies (m) */
export function blockAt(at: Vec2): { id: Vec2; under: Float } {
  const { wide: W, long: L } = BLOCK;
  const u = at.x.add(at.y).mul(Math.SQRT1_2).toVar(), v = at.x.sub(at.y).mul(Math.SQRT1_2).toVar(), lean = u.sub(v).toVar();
  // leaning to the right: the place across the wall is told by v, else by u
  const m = floor(lean.add(W).div(2 * L)).toVar(), k = floor(v.add(m.mul(L)).div(W)).toVar();
  const a = u.sub(k.mul(W)).sub(m.mul(L)).toVar();
  const right = step(0, a).mul(step(a, L)).toVar();
  const m2 = floor(lean.sub(L - W).div(2 * L)).toVar(), k2 = floor(u.sub(L).sub(m2.mul(L)).div(W)).toVar();
  const isRight = right.greaterThan(0.5);
  const id = vec2(select(isRight, k, k2), select(isRight, m, m2).mul(2).add(right.oneMinus())).toVar() as unknown as Vec2;
  // (what runs out of a joint runs down: from the two upper edges)
  const along = select(isRight, a, v.add(m2.mul(L)).sub(k2.mul(W)).add(L - W)), across = select(isRight, v.add(m.mul(L)).sub(k.mul(W)), u.sub(L).sub(m2.mul(L)).sub(k2.mul(W)));
  // right: u (along) grows upwards, v (across) downwards; left: v (along) grows downwards, u (across) upwards
  const under = min(select(isRight, float(L).sub(along), along), select(isRight, across, float(W).sub(across))).toVar() as unknown as Float;
  return { id, under };
}

/** where in the tile a wall's own metres lie, `deal` whole blocks and pairs of courses from there (the joints stay in line) */
export const blockTile = (at: Vec2, deal?: Vec2): Vec2 => {
  const tile = at.div(vec2(...BLOCK_METRES));
  return (deal ? tile.add(deal.div(vec2(BLOCK_TILE.across, BLOCK_TILE.courses))) : tile) as unknown as Vec2;
};
