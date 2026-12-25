// Who stands in the light: people, vehicles and what stands loose near the eye, as upright rounds on the ground, sorted into
// cells so that a place on the pavement finds those that can stand between it and a shop front (`render/townLight.ts` draws
// their shade).
// No DOM, no renderer, nothing made per frame.

import type { Things } from './things/Things';
import { AT, KINDS, THING, type ThingName } from './things/kinds';

/** cells along a side (they go round every `CELL · SIDE` m), m of a cell, words of one (as many bodies at most) */
export const STAND = { side: 32, cell: 4, words: 8 };
/** a body reaches the ground so far (m) by its shade, one no higher than a sign on the pavement, or over `FAR` m from the eye, `LOW`; further ones are left out */
const REACH = 5, LOW = 3, SEEN = 46;
const FAR = 26;
/** how a body lies in a word: x and z (10 bits) over the cell and `EDGE` m round it, its height and its half width (6 bits each) */
export const PACK = { edge: 8, high: 0.1, wide: 0.03 };
const { side, cell, words } = STAND, SPAN = cell + 2 * PACK.edge, FINE = 1023 / SPAN;
/** a person: half the width of the shoulders seen from any side, and how high */
const PERSON = { wide: 0.21, high: 1.68 };

/** somebody on foot, and a vehicle (`y`: of its wheels or anywhere up to its roof) */
interface Walker {
  x: number;
  y: number;
  z: number;
  there: number;
}
interface Car {
  x: number;
  y: number;
  z: number;
  heading: number;
  kind: { length: number; width: number; heavy?: object; town?: boolean };
}
interface Player {
  x: number;
  z: number;
  y?: number;
  heading: number;
  halfLength: number;
  halfWidth: number;
}
type Loose = Pick<Things, 'near' | 'at' | 'x' | 'z' | 'kind' | 'off'>;
/** those on foot, the traffic with what stands parked, the players' vehicles, what stands loose before the shops */
export type Standing = [walkers: readonly Walker[], cars: readonly Car[], players: readonly Player[], things?: Loose | null];
/** of the loose things those that hide something of a window: neither what is low nor what one sees through (cycles, poles) */
const SOLID = new Uint8Array(KINDS.length);
for (const name of ['board', 'poster', 'lit', 'pot', 'tall', 'planter', 'crate', 'bucket', 'sack', 'cone', 'umbrellas', 'bin'] satisfies ThingName[]) SOLID[THING[name]] = 1;
/** m: they are asked for so far round the eye, and again when it has come so far; frames between two times at most (one may be knocked over) */
const LOOSE = { seen: 34, step: 2, every: 20 };

/** in how many frames all on foot have been looked at once, and how far (m) further off than they count they are kept for it */
const ROUND = { frames: 16, more: 8 };

export class Bystanders {
  readonly grid = new Uint32Array(side * side * words);
  /** m² from the middle of the cell, for each word: the nearest stay when a cell is full */
  private readonly off = new Float32Array(side * side * words);
  /** how many words of a cell are taken */
  private readonly held = new Uint8Array(side * side);
  private x = 0;
  private z = 0;
  /** those on foot round the eye, and how far the next look at all of them has come */
  private crowd: Walker[] = [];
  private readonly from = { list: null as readonly Walker[] | null, x: NaN, z: NaN, next: 0, coming: [] as Walker[] };
  /** the loose things round the eye: x, z, half their width, how high; when they were asked for */
  private readonly loose: number[] = [];
  private readonly found: number[] = [];
  private asked = { x: NaN, z: NaN, since: 0 };
  /** the land's height in the middle of each cell, and which cell that was: whether somebody is on a bridge is a matter of metres */
  private readonly land = new Float32Array(side * side);
  private readonly landOf = new Float64Array(side * side).fill(NaN);
  private ground: (x: number, z: number) => number | null = () => null;
  /** how many bodies there are */
  count = 0;

  /** `ground`: the land's height at a place (whoever is on a bridge or under the land throws none here) */
  update(eye: { x: number; z: number }, ground: (x: number, z: number) => number | null, ...[walkers, cars, players, things]: Standing) {
    this.grid.fill(0);
    this.held.fill(0);
    (this.x = eye.x), (this.z = eye.z), (this.count = 0), (this.ground = ground);
    this.gather(walkers, eye);
    for (const p of this.crowd) if (p.there > 0.5 && this.near(p.x, p.z) && this.level(p.x, p.z, p.y)) this.stand(p.x, p.z, PERSON.wide, PERSON.high);
    for (const c of cars) if (this.near(c.x, c.z) && this.level(c.x, c.z, c.y)) this.lay(c.x, c.z, c.heading, c.kind.length / 2, c.kind.width / 2, c.kind.heavy ? 2.8 : c.kind.town ? 1.8 : 1.4);
    for (const p of players) if (this.near(p.x, p.z) && this.level(p.x, p.z, p.y)) this.lay(p.x, p.z, p.heading, p.halfLength, p.halfWidth, p.halfWidth * 1.5);
    const { loose, asked } = this;
    if (!things) return void (asked.x = NaN);
    if (!(Math.hypot(eye.x - asked.x, eye.z - asked.z) < LOOSE.step) || ++asked.since > LOOSE.every) this.ask(things, eye);
    for (let i = 0; i < loose.length; i += 4) this.stand(loose[i], loose[i + 1], loose[i + 2], loose[i + 3], LOW);
  }
  /** Of the two thousand on foot those round the eye: a part of them is looked at each frame, all at once after a jump. */
  private gather(walkers: readonly Walker[], { x, z }: { x: number; z: number }) {
    const { from, crowd } = this, all = from.list !== walkers || !(Math.hypot(x - from.x, z - from.z) < ROUND.more), r = SEEN + ROUND.more;
    (from.list = walkers), (from.x = x), (from.z = z);
    if (all) (from.next = 0), (from.coming.length = 0);
    for (let n = all ? walkers.length : Math.ceil(walkers.length / ROUND.frames); n > 0 && from.next < walkers.length; n--) {
      const p = walkers[from.next++];
      if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) from.coming.push(p);
    }
    if (from.next < walkers.length) return;
    (this.crowd = from.coming), (from.coming = crowd), (crowd.length = 0), (from.next = 0);
  }
  private ask(things: Loose, { x, z }: { x: number; z: number }) {
    const { loose, found, asked } = this, r = LOOSE.seen;
    (asked.x = x), (asked.z = z), (asked.since = 0), (loose.length = 0), (found.length = 0);
    things.near(x - r, z - r, x + r, z + r, found);
    for (const s of found) {
      const k = things.kind[s];
      // (what a vehicle has knocked over lies flat)
      if (!SOLID[k] || things.off[s]) continue;
      const [w, h, l] = KINDS[k].size, size = things.at(s, AT.scale);
      if (this.level(things.x[s], things.z[s], things.at(s, AT.y))) loose.push(things.x[s], things.z[s], ((w + l) / 4) * size, h * size + things.at(s, AT.lift));
    }
  }
  private near(x: number, z: number) {
    return Math.abs(x - this.x) < SEEN && Math.abs(z - this.z) < SEEN;
  }
  /** whether somebody at a height stands on the land (where there is none yet, he does) */
  private level(x: number, z: number, y = NaN) {
    const i = Math.floor(x / cell), j = Math.floor(z / cell), at = (j & (side - 1)) * side + (i & (side - 1)), of = i * 65536 + j;
    if (this.landOf[at] !== of) {
      const y = this.ground((i + 0.5) * cell, (j + 0.5) * cell);
      if (y === null) return true;
      (this.landOf[at] = of), (this.land[at] = y);
    }
    return !(Math.abs(y - this.land[at]) > 2);
  }
  /** a long body: rounds one behind the other, the first and the last lower where they are a car's bonnet and boot */
  private lay(x: number, z: number, heading: number, half: number, wide: number, high: number) {
    const n = Math.max(1, Math.round(half / wide)), on = n > 1 ? (2 * (half - wide)) / (n - 1) : 0, sin = Math.sin(heading), cos = Math.cos(heading);
    for (let k = 0; k < n; k++) {
      const a = on * (k - (n - 1) / 2);
      this.stand(x + sin * a, z + cos * a, wide, high * (high < 1.8 && n > 2 && (k === 0 || k === n - 1) ? 0.72 : 1));
    }
  }
  private stand(x: number, z: number, wide: number, high: number, reach = REACH) {
    this.count++;
    if (Math.abs(x - this.x) > FAR || Math.abs(z - this.z) > FAR) reach = LOW;
    const { grid, off, held } = this, i0 = Math.floor((x - reach) / cell), i1 = Math.floor((x + reach) / cell), j1 = Math.floor((z + reach) / cell);
    const body = ((Math.min(63, Math.round(high / PACK.high)) << 20) | (Math.min(63, Math.max(1, Math.round(wide / PACK.wide))) << 26)) >>> 0;
    for (let j = Math.floor((z - reach) / cell); j <= j1; j++) {
      const dz = z - (j + 0.5) * cell, pz = ((dz + SPAN / 2) * FINE + 0.5) | 0;
      for (let i = i0; i <= i1; i++) {
        const dx = x - (i + 0.5) * cell, d = dx * dx + dz * dz, of = (j & (side - 1)) * side + (i & (side - 1)), first = of * words, n = held[of];
        let at = first + n;
        if (n < words) held[of] = n + 1;
        else {
          at = first;
          for (let e = first + 1; e < first + words; e++) if (off[e] > off[at]) at = e;
          if (d >= off[at]) continue;
        }
        (grid[at] = body | ((dx + SPAN / 2) * FINE + 0.5) | (pz << 10)), (off[at] = d);
      }
    }
  }
}
