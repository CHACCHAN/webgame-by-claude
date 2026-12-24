// Nobody walks through anybody: from where everybody would be at a moment (`Party.at`: each on a line of his own) to
// where they are, giving way to each other. It has no memory. Each looks where the others will be next to him within the
// next two seconds as if all went straight on, and steps a little aside for it (`give`), averaged over two seconds, so
// that he does it in time and evenly; what is still too near is pushed apart (`part`), then out of posts and walls.
// So a moment can be worked out from any other, and everybody works out the same.
import type { Party } from './trips';

/** m: middle to middle nobody comes nearer to another; where there is room it is this much */
export const NEAREST = 0.55, ROOMY = 0.68;
/** s people look ahead, and go on keeping clear of who has just passed; m two leave between their lines when they meet */
const LOOK = 2.2, PASSED = 0.9, CLEAR = 0.78;
/** m kept from posts, rails and walls */
export const BODIES = 0.28;

/** Everybody near a place at a moment, one array a number. */
export class Crowd {
  n = 0;
  id = new Uint32Array(0);
  /** place (m, city), the way he goes, how fast, how far he can step aside to the left and to the right of it */
  x = new Float64Array(0);
  z = new Float64Array(0);
  tx = new Float32Array(0);
  tz = new Float32Array(0);
  v = new Float32Array(0);
  left = new Float32Array(0);
  right = new Float32Array(0);
  /** 0 walks … 1 stands; the way he faces then */
  still = new Float32Array(0);
  fx = new Float32Array(0);
  fz = new Float32Array(0);
  mode = new Uint8Array(0);
  kind = new Uint8Array(0);
  there = new Float32Array(0);
  head = new Float32Array(0);
  /** on a crossing */
  on = new Uint8Array(0);
  party: Party[] = [];
  /** how far he steps to the left of his line for the others */
  aside = new Float32Array(0);
  /** the row of a person's number */
  readonly row = new Map<number, number>();

  clear() {
    (this.n = 0), (this.party.length = 0), this.row.clear();
  }
  add(id: number, x: number, z: number, tx: number, tz: number, v: number, left: number, right: number, still: number, fx: number, fz: number, mode: number, kind: number, there: number, head: number, on: number, party: Party) {
    if (this.n === this.id.length) this.grow();
    const i = this.n++;
    (this.id[i] = id), (this.x[i] = x), (this.z[i] = z), (this.tx[i] = tx), (this.tz[i] = tz), (this.v[i] = v), (this.left[i] = left), (this.right[i] = right), (this.still[i] = still), (this.fx[i] = fx), (this.fz[i] = fz);
    (this.mode[i] = mode), (this.kind[i] = kind), (this.there[i] = there), (this.head[i] = head), (this.on[i] = on), (this.party[i] = party);
    this.row.set(id, i);
  }
  private grow() {
    const n = Math.max(256, 2 * this.id.length), more = <A extends Float64Array | Float32Array | Uint32Array | Uint8Array>(a: A): A => {
      const b = new (a.constructor as new (n: number) => A)(n);
      b.set(a);
      return b;
    };
    (this.id = more(this.id)), (this.x = more(this.x)), (this.z = more(this.z)), (this.tx = more(this.tx)), (this.tz = more(this.tz)), (this.v = more(this.v)), (this.left = more(this.left)), (this.right = more(this.right)), (this.still = more(this.still)), (this.fx = more(this.fx)), (this.fz = more(this.fz));
    (this.mode = more(this.mode)), (this.kind = more(this.kind)), (this.there = more(this.there)), (this.head = more(this.head)), (this.on = more(this.on)), (this.aside = more(this.aside));
  }

  /** Everybody's pairs within `r` m of each other (two numbers a pair, in `list`): how many numbers. */
  pairs(r: number, x: ArrayLike<number>, z: ArrayLike<number>) {
    const { n } = this, r2 = r * r;
    if (this.next.length < n) (this.next = new Int32Array(this.id.length)), (this.cell = new Int32Array(2 * this.id.length));
    const { first, next, cell } = this;
    let { list } = this, k = 0;
    first.fill(-1);
    for (let i = 0; i < n; i++) {
      const p = Math.floor(x[i] / r), q = Math.floor(z[i] / r);
      for (let b = q - 1; b <= q + 1; b++) for (let a = p - 1; a <= p + 1; a++) for (let j = first[(Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) >>> 20]; j >= 0; j = next[j]) {
        // (another cell may be filed under the same number)
        if (cell[2 * j] !== a || cell[2 * j + 1] !== b || (x[i] - x[j]) * (x[i] - x[j]) + (z[i] - z[j]) * (z[i] - z[j]) > r2) continue;
        if (k + 2 > list.length) {
          const more = new Int32Array(Math.max(4096, 2 * list.length));
          more.set(list), (list = this.list = more);
        }
        (list[k++] = j), (list[k++] = i);
      }
      const h = (Math.imul(p, 0x9e3779b1) ^ Math.imul(q, 0x85ebca6b)) >>> 20;
      (cell[2 * i] = p), (cell[2 * i + 1] = q), (next[i] = first[h]), (first[h] = i);
    }
    return k;
  }
  list = new Int32Array(0);
  private readonly first = new Int32Array(4096);
  private next = new Int32Array(0);
  private cell = new Int32Array(0);
}

const smooth = (f: number) => (f <= 0 ? 0 : f >= 1 ? 1 : f * f * (3 - 2 * f));

/** How far everybody would step aside at this moment for those he meets: `aside`. */
export function give(c: Crowd) {
  const { n, x, z, tx, tz, v, still, party, aside } = c, sum = new Float32Array(n), all = new Float32Array(n), pairs = c.pairs(6, x, z), { list } = c;
  for (let e = 0; e < pairs; e += 2) {
    const i = list[e], j = list[e + 1];
    if (party[i] === party[j]) continue;
    const rx = x[j] - x[i], rz = z[j] - z[i], ux = tx[j] * v[j] - tx[i] * v[i], uz = tz[j] * v[j] - tz[i] * v[i], uu = ux * ux + uz * uz, ru = rx * ux + rz * uz;
    // the moment they are nearest to each other, and how near
    const when = uu > 0.02 ? -ru / uu : 0;
    if (when > LOOK || when < -PASSED) continue;
    const mx = rx + ux * when, mz = rz + uz * when, m2 = mx * mx + mz * mz;
    if (m2 > CLEAR * CLEAR) continue;
    const w = when > 0 ? smooth((LOOK - when) / (0.55 * LOOK)) : smooth((PASSED + when) / PASSED), along = tx[i] * tx[j] + tz[i] * tz[j], si = 1 - still[i], sj = 1 - still[j];
    // whose business it is: both when they meet, his who is faster when both go the same way, his who walks when the other stands
    const faster = v[i] - v[j], a = along > 0.5 ? smooth(0.5 + faster) : 0.5, wi = si * (a + (1 - a) * (1 - sj)), wj = sj * (1 - a + a * (1 - si));
    for (let k = 0; k < 2; k++) {
      const p = k ? j : i, share = k ? wj : wi, sx = k ? -mx : mx, sz = k ? -mz : mz;
      if (share < 0.02) continue;
      // how far to the left of his line the other will be: past him on the free side; in doubt each keeps to his left
      const s = sx * tz[p] - sz * tx[p], go = s > 0.12 ? -(CLEAR - s) : CLEAR + s;
      if (go < CLEAR * 2 && Math.abs(s) < CLEAR) (sum[p] += w * share * go), (all[p] += w);
    }
  }
  for (let i = 0; i < n; i++) aside[i] = Math.min(c.left[i], Math.max(-c.right[i], sum[i] / Math.max(1, all[i])));
}

/** Pushes apart who is too near, out of what stands there, and never off the strip: from `x`, `z` (moved in place). `leave`: the way out of what stands within `r` m of a place. */
export function part(c: Crowd, x: Float64Array, z: Float64Array, leave: (i: number, x: number, z: number, r: number, out: number[]) => void) {
  // (who is near enough now to come too near within the eight rounds)
  const { n, tx, tz, left, right, still, party, there } = c, px = new Float32Array(n), pz = new Float32Array(n), out = [0, 0], pairs = c.pairs(ROOMY + 0.7, x, z), { list } = c;
  for (let q = 0; q < 8; q++) {
    px.fill(0), pz.fill(0);
    for (let e = 0; e < pairs; e += 2) {
      const i = list[e], j = list[e + 1], dx = x[j] - x[i], dz = z[j] - z[i], d2 = dx * dx + dz * dz, own = party[i] === party[j], least = own ? NEAREST : ROOMY;
      if (d2 > least * least || !there[i] || !there[j]) continue;
      const d = Math.sqrt(d2), ux = d > 1e-3 ? dx / d : 0, uz = d > 1e-3 ? dz / d : 1, by = d < NEAREST ? NEAREST - d + 0.25 * (least - NEAREST) : 0.25 * (least - d), a = 0.12 + (1 - still[i]), b = 0.12 + (1 - still[j]), f = a / (a + b);
      (px[i] -= ux * by * f), (pz[i] -= uz * by * f), (px[j] += ux * by * (1 - f)), (pz[j] += uz * by * (1 - f));
    }
    for (let i = 0; i < n; i++) {
      let u = px[i], w = pz[i];
      const m = Math.sqrt(u * u + w * w);
      if (m > 0.2) (u *= 0.2 / m), (w *= 0.2 / m);
      if (m) (x[i] += u), (z[i] += w);
      if (q % 2 === 0 && !m && q) continue;
      // across: not off the strip
      const ex = x[i] - c.x[i], ez = z[i] - c.z[i], o = ex * tz[i] - ez * tx[i], over = still[i] > 0.5 ? 0 : o > left[i] ? left[i] - o : o < -right[i] ? -right[i] - o : 0;
      if (over) (x[i] += tz[i] * over), (z[i] -= tx[i] * over);
      if (there[i] < 1) continue;
      (out[0] = 0), (out[1] = 0);
      leave(i, x[i], z[i], BODIES, out);
      (x[i] += out[0]), (z[i] += out[1]);
    }
  }
}
