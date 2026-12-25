import * as THREE from 'three';
import { clamp, exp, float, floor, max, min, mix, select, step, texture, vec2, vec4 } from 'three/tsl';
import { FRONT, HAS } from './fronts';
import { SHEETS } from './signs';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What the businesses upstairs have on their windows: a letter a pane, a window printed all over, a frosted band, sheets of
 * paper (the sheet `glass`: `tools/city/signs/glass.js`). Who has something is thrown per storey and four windows from the wall's
 * own number: most on the lower floors, more where the streets live by night. The wall's shader asks twice: `filmOf` where it
 * works out whether the room is lit (who has his windows printed is open at night), `filmAt` on the pane.
 */
export const FILM = {
  /** how many of the storeys right over the shops have something, where the streets live by night and elsewhere; by how much fewer a storey higher (e-folds) */
  lively: 0.66, quiet: 0.24, higher: 0.3,
  /** how wide a cell of the sheet (drawn 1.16) may be made against its height */
  slim: 0.74, broad: 1.45,
};
const LAYER = SHEETS.indexOf('glass'), CELLS = 8;

export interface FilmWho {
  seed: N;
  col: N;
  row: N;
  bays: N;
  front: N;
  /** the wall's bits (`HAS`), whole */
  has: N;
  rnd: (a: N, b?: N, c?: N) => N;
}

const bit = (flags: N, b: number): N => step(0.5, (floor(flags.div(b).add(0.001)) as N).mul(0.5).fract());

/** the cell of the sheet on this window (−1: clear glass) */
export function filmOf({ seed, col, row, bays, front, has, rnd }: FilmWho): N {
  // (four windows are one tenant's; the rest at the wall's end another's)
  const group: N = floor(col.div(4)), k: N = col.sub(group.mul(4)), n: N = min(bays.sub(group.mul(4)), 4), id: N = seed.mul(61).add(group.mul(7)).add(row).toVar();
  const offers: N = select(front.equal(FRONT.ribbon).or(front.equal(FRONT.office)).or(front.equal(FRONT.small)).or(front.equal(FRONT.mixed)), float(1), float(0));
  const share: N = mix(float(FILM.quiet), float(FILM.lively), bit(has, HAS.lively)).mul(exp(row.sub(1).mul(-FILM.higher))).mul(offers).mul(bit(has, HAS.street)).mul(step(0.5, row));
  const some: N = step(rnd(id, 61), share), kind: N = rnd(id, 62).toVar(), pick: N = rnd(id, 63).toVar();
  // words of four letters, of two, or windows that say what they have to say by themselves
  const four: N = step(3.5, n).mul(step(kind, 0.24)), two: N = step(1.5, n).mul(step(kind, 0.42)).mul(float(1).sub(four));
  const pair: N = floor(k.mul(0.5)), odd: N = k.sub(pair.mul(2));
  const cell: N = floor(pick.mul(20)).mul(2).add(odd);
  const slot: N = mix(mix(cell, floor(pick.mul(4)).mul(2).add(40).add(odd), two), floor(pick.mul(4)).mul(4).add(48).add(k), four);
  // (a word of two at the end of three windows would begin anew; and not every window of the others has something on it)
  const whole: N = mix(mix(step(rnd(id, k.add(5), 64), 0.8), step(pair.mul(2).add(1.5), n), two), float(1), four);
  return mix(float(-1), slot, some.mul(whole));
}

/**
 * The film at a place on the pane: its colour (already × how much it covers) and how much that is. `x` = m from the window's middle, `y` = m
 * over its foot, `w` and `h` = the window. It is made to measure: drawn narrower or wider to the frame, within what a printer would do;
 * a window narrower still has it smaller, at its foot.
 */
export function filmAt(sheets: THREE.Texture, slot: N, x: N, y: N, w: N, h: N, pu: N, pv: N): N {
  const tall: N = min(max(h, 0.5), max(w, 0.4).div(FILM.slim)).toVar(), wide: N = clamp(w, tall.mul(FILM.slim), tall.mul(FILM.broad)).toVar(), at: N = vec2(x.div(wide).add(0.5), y.div(tall)).toVar();
  // (a window wider still: the film runs on to its frame. The lowest row of the sheet is v = 0)
  const inside: N = vec2(clamp(at.x, 0.012, 0.988), clamp(at.y, 0.012, 0.988)), row: N = floor(max(slot, 0).div(CELLS).add(0.001)), col: N = max(slot, 0).sub(row.mul(CELLS));
  const uv: N = vec2(col.add(inside.x).div(CELLS), float(1).sub(row.add(1).sub(inside.y).div(CELLS)));
  const seen: N = (texture(sheets, uv) as N).depth(LAYER).grad(vec2(pu.div(wide).div(CELLS), 0), vec2(0, pv.div(tall).div(CELLS)));
  return vec4(seen).mul(step(-0.5, slot)).mul(step(at.y, 1.001));
}
