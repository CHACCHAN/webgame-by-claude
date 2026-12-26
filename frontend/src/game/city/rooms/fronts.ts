// The glass fronts of a tile as the rooms behind them need them, and what a front's number throws its dice for: how its rooms lie, how
// they are lit. The page (`RoomsView.ts`) and the shaders (`shopFront.ts`, `lookOf` there) ask the same dice. DOM-free.

/**
 * Numbers per front (`Walls.fronts`): the glass' lower left corner as seen from the street (x, y, z in the tile), the way along it (x, z),
 * its width and height (m), its number, the room behind it, how strongly that is lit, where one goes in: the door's middle (m from that corner), its
 * width (0: none).
 */
export const FRONT_NUMBERS = 12;

/** the rooms' picture (`rooms.webp`): rows of four rooms; the shops are the first four, the halls (`HALL`) the ninth and the tenth. In the last two: what stands at the shops' windows (`CARD`) */
export const ROOM_ROWS = 12;
export const rowOf = (shop: number) => (shop >> 2) + (shop > 15 ? 4 : 0);
/** (its stair stands in the middle of the way in) */
export const CENTRED = 22;

/** m: a room as it is modelled */
export const ROOM = [5.6, 2.8] as const;
/** m: a front wider than this has several rooms side by side behind it */
export const WIDEST = 7.8;
export const partsOf = (w: number) => Math.max(1, Math.ceil(w / WIDEST - 0.001));

/** `rnd` of `facadeKit.ts` on the page: the same numbers to the last bit */
export function rnd(a: number, b = 0, c = 0): number {
  let h = Math.imul(a, 0x9e3779b1) ^ Math.imul(b + 0x7f4a7c15, 0x85ebca6b) ^ Math.imul(c + 0x2545f491, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d), (h = Math.imul(h ^ (h >>> 12), 0x297a2d39)), (h ^= h >>> 15);
  return (h >>> 8) / 16777216;
}
/** which dice are thrown for what (`rnd(number of the front, …)`) */
export const DICE = { aside: 81, turned: 83, level: 61, tube: 62, coat: 63, set: 70, piece: 71, who: 90 } as const;

/** the light under the ceiling: from … to, as a share of what the room's picture has; how much of the picture that light makes up on average */
export const LEVEL = [0.42, 1.25] as const, OVER = 0.8;
/** its tubes: this much warmer or cooler (red, green, blue): from … to */
export const TUBES = [[1.06, 0.98, 0.84], [0.95, 1.0, 1.07]] as const;

/** who has all his lamps on, always (the convenience store, the chemist, the bank, electronics, the arcade, the parlour): their light goes from … to; bit n for the room n */
export const FULL = [0.92, 1.18] as const, ALWAYS = [0, 1, 8, 11, 12, 13].reduce((bits, n) => bits | (1 << n), 0);

/** how the light under a front's ceiling differs from that in the picture of its room `cell`: red, green, blue */
export function lightOf(seed: number, cell: number, out: number[] = []): number[] {
  const r = rnd(seed, DICE.level), [a, b] = (ALWAYS >> cell) & 1 ? FULL : LEVEL, k = a + (b - a) * r * (1.6 - 0.6 * r), t = rnd(seed, DICE.tube);
  for (let i = 0; i < 3; i++) out[i] = k * (TUBES[0][i] + (TUBES[1][i] - TUBES[0][i]) * t);
  return out;
}

/**
 * Which row of its lamps a shop has not on (none; at the back; along one side; at the window), and by dice how often each: [across, into the room, from]:
 * from where `across` · x + `into` · y (0 … 1 from wall to wall, from the window to the back) is `from` it gets darker, over `OUT.over` of the room, down to `OUT.left`.
 */
export const OUT = { rows: [[0, 0, 9], [0, 1, 0.42], [1, 0, 0.5], [0, -1, -0.4]], share: [0.48, 0.74, 0.92, 1], over: 0.32, left: 0.3, dice: 64 } as const;
export const outOf = (seed: number, cell: number) => ((ALWAYS >> cell) & 1 ? 0 : OUT.share.findIndex((s) => rnd(seed, OUT.dice) < s));

/** cd/m²: what is white in the picture of a shop's room (the first sixteen) or a hall (`interiors.py` tells it: every picture has its own exposure) */
export const WHITE = [189, 268, 34, 17, 30, 38, 98, 44, 320, 30, 29, 416, 94, 160, 44, 70, 26, 14, 19, 106, 26, 10, 7, 12] as const;
/**
 * How much stronger or weaker than its picture a room is on the street's: that has one exposure for all. By night the eye gives a dim one most of
 * the difference back; by day a café is a dark hole beside a convenience store, which has ten times its light.
 */
export const strengthOf = (cell: number, day: boolean) => (day ? Math.min(1.05, Math.max(0.11, 0.75 * (WHITE[cell] / 280) ** 0.6)) : Math.min(0.92, Math.max(0.6, (WHITE[cell] / 80) ** 0.25)));

/** cd/m²: how bright a shopping street is by night, all it shows a window taken together: that much falls on what stands behind it with its dark side to the street (`interiors.py` STREET: the cards have it in their pictures) */
export const STREET = 8;

/** the people of a room who are always there */
export const STAFF = 7;
/** who is in the room `k` of a front: bit g − 1 for group g; `often`: how often each group is there */
export function crowdOf(seed: number, k: number, often: readonly number[]): number {
  let bits = 1 << (STAFF - 1);
  for (let g = 0; g < often.length; g++) if (rnd(seed, DICE.who + g, k) < often[g]) bits |= 1 << g;
  return bits;
}

/**
 * What stands at a shop's window (`tools/blender/city/rooms_fronts.py`): five pieces side by side, each `wide` m, a shop one of two sets of them; `share` of
 * them are there, and none where one goes in. In the picture a set is a card of 256 × 128 pixels that shows `card` m, eight a line, `at` m behind the glass.
 */
export const DISPLAY = { pieces: 5, wide: 1.12, share: 0.88, group: 8, free: 0.42, card: [5.6, 1.9], at: 0.4, shops: 16 } as const;
/** which set stands at the window of the room `k` of a front */
export const setOf = (seed: number, k: number) => (rnd(seed, DICE.set, k) < 0.5 ? 0 : 1);
/** whether its piece `i` is there; `off`: m along the front from the door's middle to the piece's, `door`: how wide that is */
export const pieceIs = (seed: number, k: number, i: number, off: number, door: number) => rnd(seed, DICE.piece + i, k) < DISPLAY.share && Math.abs(off) >= door / 2 + DISPLAY.free;

/** what a shop's walls and its floor are painted or covered with, against how the room was built: a colour each of these (dice: `DICE.coat`) */
export const WALLS = [[1, 1, 1], [0.62, 0.64, 0.68], [1, 0.9, 0.74], [0.8, 0.9, 0.95], [0.66, 0.5, 0.38], [0.86, 0.95, 0.82], [1, 1, 1], [0.9, 0.78, 0.7]] as const, FLOORS = [[1, 1, 1], [0.62, 0.6, 0.57], [0.9, 0.78, 0.62], [0.55, 0.57, 0.6], [0.78, 0.79, 0.8]] as const;
/** (a convenience store, a chemist's, a bank looks the same everywhere; its floor is a little grey from all who walk there) */
const CHAIN = [0, 1, 8];
/** which of them has a shop of the kind `cell`: [walls, floor] */
export const coatOf = (seed: number, cell: number): [number, number] => (CHAIN.includes(cell) ? [0, FLOORS.length - 1] : [Math.floor(rnd(seed, DICE.coat) * WALLS.length), Math.floor(rnd(seed, DICE.coat, 1) * (FLOORS.length - 1))]);
