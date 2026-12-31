/**
 * People go round what stands loosely in the streets (`../things/`: boards, bicycles, pots, refuse). The worker that says
 * where everybody walks knows nothing of these: they are worked out tile by tile, for the page, and only while they are
 * open to players. They stand by the walls and along the kerb, where nobody walks along; but who cuts a corner, comes out
 * of a door or over the street passes there. So the page bends his way: the half seconds told of him are moved to one side
 * of the thing, from a step before it until a step behind it, always to the same side. Of what is told nothing changes:
 * this is each machine's own, as the giving way to vehicles is. No renderer in here.
 */
import { KIND } from '../format';
import { halcAisle } from '../halcAisle';
import { AT, KINDS } from '../things/kinds';
import type { Things } from '../things/Things';
import type { Footing } from './aside';

/** What stands about within a step or two of a place, `EACH` numbers a thing pushed on to `out`: its middle (x, z), sine and cosine of its turn, half its width, half its length (m). */
export type Standing = (x: number, z: number, out: number[]) => void;
const EACH = 6;

/** m: half of somebody, with a hand's breadth; before and behind a thing he is beside his way as far as this, and a step on he is on it again */
const BODY = 0.29, PASSING = 0.3, A_STEP = 0.95;
/** m: farther than this nobody goes out of his way; how far round a place one has to look for things */
const MOST = 1.25, LOOK = 2.4;
/** half seconds before and behind that say where he passes it */
const PATH = 4;
/** what a side costs where a wall is; where he would have to step down onto the carriageway (m of a longer way) */
const SHUT = 9, DOWN = 0.7;

export const standingOf = (things: Pick<Things, 'near' | 'at' | 'x' | 'z' | 'kind' | 'off'>): Standing => {
  const found: number[] = [];
  return (x, z, out) => {
    found.length = 0;
    things.near(x - LOOK, z - LOOK, x + LOOK, z + LOOK, found);
    for (const s of found) {
      const [wide, , long] = KINDS[things.kind[s]].size, home = !things.off[s], half = (home ? things.at(s, AT.scale) : 1) / 2;
      // (what stands on another thing is no wider than that; what has been knocked over lies anyhow: `OFF`)
      if (home && things.at(s, AT.lift) > 0.05) continue;
      const turn = home ? things.at(s, AT.turn) : 0, w = home ? wide * half : Math.min(0.5, Math.max(wide, long) * half);
      out.push(things.x[s], things.z[s], Math.sin(turn), Math.cos(turn), w, home ? long * half : w);
    }
  };
};

/** a place on somebody's way: where, and the way he goes there (rad); false = it is not known */
export type Way = (step: number, to: { x: number; z: number; heading: number }) => boolean;

export class Round {
  /** none: nothing stands about */
  standing: Standing | null = null;
  private readonly list: number[] = [];
  private readonly here = { x: 0, z: 0, heading: 0 };
  private readonly there = { x: 0, z: 0, heading: 0 };
  private readonly best = { x: 0, z: 0, heading: 0 };

  constructor(private readonly ground: Footing) {}

  /** How far (m) to the left of his way somebody goes at a place of it; `way(0)` is this place, the others the half seconds round it. */
  aside(way: Way): number {
    const { list, here } = this;
    if (!this.standing || !way(0, here)) return 0;
    list.length = 0;
    this.standing(here.x, here.z, list);
    if (!list.length) return 0;
    // (what is to his left when he looks along +z lies at +x)
    const s = Math.sin(here.heading), c = Math.cos(here.heading);
    let least = -MOST, most = MOST, any = false;
    for (let i = 0; i < list.length; i += EACH) {
      const dx = list[i] - here.x, dz = list[i + 1] - here.z, [along, across] = this.half(i, s, c), a = Math.abs(dx * s + dz * c) - along - PASSING;
      if (a > A_STEP) continue;
      const b = dx * c - dz * s, room = across + BODY;
      const aisle = halcAisle(here.x, here.z, s, c, list[i], list[i + 1], list[i + 4], list[i + 5], b, room, MOST, this.ground);
      // (beside it already, with room to spare)
      if (!aisle && Math.abs(b) > room) continue;
      const side = aisle || this.side(i, way);
      if (!side) continue;
      const f = a <= 0 ? 1 : 1 - (a / A_STEP) * (a / A_STEP) * (3 - 2 * (a / A_STEP));
      const by = aisle ? aisle * f : side > 0 ? (room + b) * f : -(room - b) * f;
      any = true;
      if (side > 0) least = Math.max(least, by);
      else most = Math.min(most, by);
    }
    if (!any) return 0;
    // (between two things: through the middle)
    const by = least > most ? (least + most) / 2 : Math.max(least, Math.min(most, 0));
    return Math.max(-MOST, Math.min(MOST, by));
  }

  /** half of a thing along a way, and across it (m) */
  private half(i: number, s: number, c: number): [number, number] {
    const { list } = this, sin = list[i + 2], cos = list[i + 3], w = list[i + 4], l = list[i + 5], u = Math.abs(s * cos - c * sin), v = Math.abs(s * sin + c * cos);
    return [w * u + l * v, w * v + l * u];
  }

  /** on which side of a thing he goes by: 1 left of it, −1 right, 0 neither. Where his way passes it says that, so every place of it says the same. */
  private side(i: number, way: Way): number {
    const { list, there, best, ground } = this, tx = list[i], tz = list[i + 1];
    let near = Infinity;
    for (let k = -PATH; k <= PATH; k++) {
      if (!way(k, there)) continue;
      const d = (there.x - tx) * (there.x - tx) + (there.z - tz) * (there.z - tz);
      if (d < near) (near = d), (best.x = there.x), (best.z = there.z), (best.heading = there.heading);
    }
    const s = Math.sin(best.heading), c = Math.cos(best.heading), b = (tx - best.x) * c - (tz - best.z) * s, room = this.half(i, s, c)[1] + BODY, paved = ground.kindAt?.(best.x, best.z) !== KIND.road;
    // (who goes in at a door or comes out of one passes the wall in any case: then beside the thing)
    const door = ground.closed?.(best.x, best.z) ?? false;
    let side = 0, least = SHUT;
    // (what stands beside it, or right behind it, he goes round as well; when that is too far, only round this)
    for (let all = 1; all >= 0 && !side; all--) for (const to of [1, -1]) {
      let by = b + to * room;
      for (let turn = 0, more = all > 0; more && turn < 4; turn++) {
        more = false;
        for (let j = 0; j < list.length; j += EACH) {
          const dx = list[j] - best.x, dz = list[j + 1] - best.z, [along, across] = this.half(j, s, c), q = dx * c - dz * s;
          if (j === i || Math.abs(dx * s + dz * c) > along + PASSING || Math.abs(by - q) > across + BODY - 0.04) continue;
          (by = q + to * (across + BODY)), (more = true);
        }
      }
      if (by * to < 0) by = 0;
      const x = best.x + c * by, z = best.z - s * by;
      let cost = Math.abs(by);
      if (cost > MOST || (!door && ground.closed?.(x, z))) cost += SHUT;
      else if (paved && ground.kindAt?.(x + c * to * 0.25, z - s * to * 0.25) === KIND.road) cost += DOWN;
      if (cost < least) (least = cost), (side = to);
    }
    return side;
  }
}
