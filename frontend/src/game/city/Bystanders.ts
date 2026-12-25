// Who stands in the light: people and vehicles near the eye, as upright rounds on the ground, sorted into cells so that a
// place on the pavement finds those that can stand between it and a shop front (`render/townLight.ts` draws their shade).
// No DOM, no renderer, nothing made per frame.

/** cells along a side (they go round every `CELL · SIDE` m), m of a cell, words of one (as many bodies at most) */
export const STAND = { side: 32, cell: 4, words: 8 };
/** a body reaches the ground so far (m) by its shade; further ones and those out of sight are left out */
const REACH = 5, SEEN = 58;
/** how a body lies in a word: x and z (10 bits) over the cell and `EDGE` m round it, its height and its half width (6 bits each) */
export const PACK = { edge: 8, high: 0.1, wide: 0.03 };
const { side, cell, words } = STAND, SPAN = cell + 2 * PACK.edge;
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
/** those on foot, the traffic with what stands parked, the players' vehicles */
export type Standing = [walkers: readonly Walker[], cars: readonly Car[], players: readonly Player[]];

export class Bystanders {
  readonly grid = new Uint32Array(side * side * words);
  /** m² from the middle of the cell, for each word: the nearest stay when a cell is full */
  private readonly off = new Float32Array(side * side * words);
  private x = 0;
  private z = 0;
  /** how many bodies there are */
  count = 0;

  /** `ground`: the land's height at a place (whoever is on a bridge or under the land throws none here) */
  update(eye: { x: number; z: number }, ground: (x: number, z: number) => number | null, ...[walkers, cars, players]: Standing) {
    this.grid.fill(0);
    (this.x = eye.x), (this.z = eye.z), (this.count = 0);
    for (const p of walkers) if (p.there > 0.5 && this.near(p.x, p.z) && level(ground(p.x, p.z), p.y)) this.stand(p.x, p.z, PERSON.wide, PERSON.high);
    for (const c of cars) if (this.near(c.x, c.z) && level(ground(c.x, c.z), c.y)) this.lay(c.x, c.z, c.heading, c.kind.length / 2, c.kind.width / 2, c.kind.heavy ? 2.8 : c.kind.town ? 1.8 : 1.4);
    for (const p of players) if (this.near(p.x, p.z) && level(ground(p.x, p.z), p.y)) this.lay(p.x, p.z, p.heading, p.halfLength, p.halfWidth, p.halfWidth * 1.5);
  }
  private near(x: number, z: number) {
    return Math.abs(x - this.x) < SEEN && Math.abs(z - this.z) < SEEN;
  }
  /** a long body: rounds one behind the other, the first and the last lower where they are a car's bonnet and boot */
  private lay(x: number, z: number, heading: number, half: number, wide: number, high: number) {
    const n = Math.max(1, Math.round(half / wide)), on = n > 1 ? (2 * (half - wide)) / (n - 1) : 0, sin = Math.sin(heading), cos = Math.cos(heading);
    for (let k = 0; k < n; k++) {
      const a = on * (k - (n - 1) / 2);
      this.stand(x + sin * a, z + cos * a, wide, high * (high < 1.8 && n > 2 && (k === 0 || k === n - 1) ? 0.72 : 1));
    }
  }
  private stand(x: number, z: number, wide: number, high: number) {
    this.count++;
    const { grid, off } = this, last = Math.floor((x + REACH) / cell), end = Math.floor((z + REACH) / cell);
    const h = Math.min(63, Math.round(high / PACK.high)), r = Math.min(63, Math.max(1, Math.round(wide / PACK.wide)));
    for (let j = Math.floor((z - REACH) / cell); j <= end; j++) for (let i = Math.floor((x - REACH) / cell); i <= last; i++) {
      const dx = x - (i + 0.5) * cell, dz = z - (j + 0.5) * cell, d = dx * dx + dz * dz;
      const at = ((j & (side - 1)) * side + (i & (side - 1))) * words;
      let e = 0, worst = at;
      for (; e < words && grid[at + e]; e++) if (off[at + e] > off[worst]) worst = at + e;
      if (e < words) worst = at + e;
      else if (d >= off[worst]) continue;
      const px = Math.round(((x - i * cell + PACK.edge) / SPAN) * 1023), pz = Math.round(((z - j * cell + PACK.edge) / SPAN) * 1023);
      (grid[worst] = (px | (pz << 10) | (h << 20) | (r << 26)) >>> 0), (off[worst] = d);
    }
  }
}
/** whether somebody at a height stands on the land */
const level = (land: number | null, y = NaN) => land === null || !(Math.abs(y - land) > 2);
