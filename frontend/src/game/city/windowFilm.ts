import * as THREE from 'three';
import { abs, clamp, exp, float, floor, max, min, mix, select, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import { FRONT } from './fronts';
import { ROOM_ROWS } from './rooms/fronts';
import { SHEETS, SHOP } from './signs';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What the businesses upstairs have on their windows: a letter a pane, a window printed all over, a frosted band, sheets of
 * paper (the sheet `glass`: `tools/city/signs/glass.js`). Who has something is thrown per storey and four windows from the wall's
 * own number: most on the lower floors, more where the streets live by night, fewer over the shops of a street that sleeps then. Where a house has no shop
 * at its foot (the offices by the city hall, institutions), hardly anybody has: a lawyer's or a dentist's name in letters of a hand's breadth (`QUIET`), never karaoke. The wall's shader asks twice: `filmOf` where it
 * works out whether the room is lit (who has his windows printed is open at night), `filmAt` on the pane.
 *
 * And where there is something to eat and drink upstairs (`diner`, `dinerCell`): the room behind is then one of the shops' pictures (a tavern, a noodle
 * bar, a café), lit all night, its lamps under a low ceiling to be seen from the street.
 */
export const FILM = {
  /** how many of the storeys right over the shops have something, where the streets live by night and elsewhere; by how much fewer a storey higher (e-folds) */
  lively: 0.66, quiet: 0.07, higher: 0.3,
  /** … over the shops of a street that does not live by night */
  trade: 0.36,
  /** … and what is left of that on a lively street in a house without a shop at its foot */
  office: 0.12,
  /** how wide a cell of the sheet (drawn 1.16) may be made against its height */
  slim: 0.74, broad: 1.45,
  /** how many of those without a film are places to eat, on a lively street and elsewhere; by how much fewer a storey higher */
  tables: 0.62, few: 0, fewer: 0.12,
  /** how much of the room's light comes through a film; some have tubes of their own behind it and shine like a sign's box: how many, how brightly */
  through: 0.56, boxes: 0.4, box: 1.5,
};
/** who has his name on the glass of a quiet street, by his number among the sheet's twenty: a lawyer, a dentist, one who lets the storey, a masseur, a hairdresser */
const QUIET = [13, 6, 10, 5, 7];
/** which shops' pictures they are (`SHOP`) */
export const DINERS = [SHOP.izakaya, SHOP.cafe, SHOP.izakaya, SHOP.ramen];
const LAYER = SHEETS.indexOf('glass'), CELLS = 8;

export interface FilmWho {
  seed: N;
  col: N;
  row: N;
  bays: N;
  front: N;
  /** 0 or 1: does it stand on a street (`HAS.street`), do people go out there by night (`HAS.lively`), is there a shop at its foot (`HAS.shop`) */
  street: N;
  lively: N;
  shop: N;
  rnd: (a: N, b?: N, c?: N) => N;
}

/** [the cell of the sheet on this window (−1: clear glass), the shop's picture behind it (−1: a room as any other), how much light comes through the film] */
export function filmOf({ seed, col, row, bays, front, street, lively: awake, shop: trade, rnd }: FilmWho): { film: N; diner: N; through: N } {
  // (four windows are one tenant's; the rest at the wall's end another's)
  const group: N = floor(col.div(4)), k: N = col.sub(group.mul(4)), n: N = min(bays.sub(group.mul(4)), 4), id: N = seed.mul(61).add(group.mul(7)).add(row).toVar();
  const offers: N = select(front.equal(FRONT.ribbon).or(front.equal(FRONT.office)).or(front.equal(FRONT.small)).or(front.equal(FRONT.mixed)), float(1), float(0));
  const lively: N = awake.mul(trade).toVar(), share: N = mix(mix(mix(float(FILM.quiet), float(FILM.trade), trade), float(FILM.lively * FILM.office), awake), float(FILM.lively), lively).mul(exp(row.sub(1).mul(-FILM.higher))).mul(offers).mul(street).mul(step(0.5, row));
  const thrown: N = rnd(id, 61).toVar(), some: N = step(thrown, share).toVar(), kind: N = rnd(id, 62).toVar();
  // which one: from the house's own number on, so that no two of its tenants have the same (two windows are one's: four with the same print looked stamped; 12 = 3 × 4: a word of four letters stays one word)
  const pair: N = floor(k.mul(0.5)), pick: N = floor(rnd(seed.mul(61), 63).mul(64)).add(group.mul(3)).add(row.mul(7)).add(pair.mul(12)).toVar(), of = (n: number): N => pick.sub(floor(pick.div(n).add(0.001)).mul(n));
  // words of four letters, of two (and beside them another's), or windows that say what they have to say by themselves
  const odd: N = k.sub(pair.mul(2));
  const four: N = step(3.5, n).mul(step(kind, 0.2)).mul(lively), two: N = step(1.5, n).mul(step(kind, 0.36)).mul(float(1).sub(four)).mul(float(1).sub(pair)).mul(lively);
  const calm: N = of(5), still: N = mix(mix(mix(mix(float(QUIET[0]), float(QUIET[1]), step(0.5, calm)), float(QUIET[2]), step(1.5, calm)), float(QUIET[3]), step(2.5, calm)), float(QUIET[4]), step(3.5, calm)), whose: N = mix(still, of(20), trade).toVar();
  const slot: N = mix(mix(whose.mul(2).add(odd), of(4).mul(2).add(40).add(odd), two), of(4).mul(4).add(48).add(k), four);
  // (not every window of a tenant has something on it, but a word has all its letters)
  const whole: N = mix(step(rnd(id, k.add(5), 64), 0.8), float(1), max(four, two));
  // who eats and drinks there: a tavern (4), grilled meat (12), Chinese food (15), the words 餃子, 大衆酒場, 中華料理; and of those without a film a share
  const is = (x: N, n: number): N => step(abs(x.sub(n)), 0.5), menu: N = max(max(is(whose, 4), is(whose, 12)), is(whose, 15));
  const eats: N = mix(mix(menu, is(of(4), 3), two), max(is(of(4), 1), is(of(4), 2)), four), rest: N = thrown.sub(share).div(max(float(1).sub(share), 0.01));
  const spare: N = mix(float(FILM.few), float(FILM.tables), lively).mul(exp(row.sub(1).mul(-FILM.fewer))).mul(offers).mul(street).mul(step(0.5, row));
  const dines: N = mix(step(rest, spare), eats, some).mul(step(1.5, n)), pic: N = floor(kind.mul(97).fract().mul(DINERS.length));
  const shop: N = mix(mix(float(DINERS[0]), float(DINERS[1]), step(0.5, pic)), mix(float(DINERS[2]), float(DINERS[3]), step(2.5, pic)), step(1.5, pic));
  return { film: mix(float(-1), slot, some.mul(whole)), diner: mix(float(-1), mix(shop, float(SHOP.izakaya), some), dines), through: mix(float(FILM.through), float(FILM.box), step(kind.mul(53).fract(), lively.mul(FILM.boxes))) };
}

/**
 * Where such a place lies in the rooms' picture (`rooms`: the shops are its first sixteen cells, four to a row): two windows are one room, the
 * next two the same one seen the other way round. `yes` = is it one, `corner` = its cell, `before` = windows of it left of this one, `turned` = mirrored.
 */
export function dinerCell(diner: N, col: N): { yes: N; corner: N; before: N; turned: N } {
  const pair: N = floor(col.div(2)).toVar(), row: N = floor(max(diner, 0).div(4).add(0.001)).toVar();
  return { yes: step(-0.5, diner).toVar(), corner: vec2(max(diner, 0).sub(row.mul(4)).div(4), row.div(ROOM_ROWS)), before: col.sub(pair.mul(2)), turned: pair.sub(floor(pair.div(2).add(0.001)).mul(2)) };
}
/** the light that comes out of such a room (as the wall's shader has it for the others: brightness ~1), how strong it is burning */
export const DINER = { light: vec3(1.48, 0.81, 0.31) as N, level: 0.95 };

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
