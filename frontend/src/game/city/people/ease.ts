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
/** m somebody may be pushed off the strip; m he steps aside for one other at most */
const BESIDE = 0.25, STEP = 1.3;
/** m kept from posts, rails and walls */
export const BODIES = 0.28;

/** Everybody near a place at a moment, one array a number. */
export class Crowd {
  n = 0;
  id = new Uint32Array(0);
  /** place (m, city), the way he goes, how fast, how far he can step aside to the left and to the right of it (he and who walks beside him) */
  x = new Float64Array(0);
  z = new Float64Array(0);
  tx = new Float32Array(0);
  tz = new Float32Array(0);
  v = new Float32Array(0);
  left = new Float32Array(0);
  right = new Float32Array(0);
  /** how far to the left he walks from the middle of him and who walks beside him; that middle, half as wide as they are */
  side = new Float32Array(0);
  mx = new Float64Array(0);
  mz = new Float64Array(0);
  half = new Float32Array(0);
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
  /** how far he may be pushed the way he faces (m): who waits, to the kerb */
  room = new Float32Array(0);
  /** 0 in a door … 1 away from it: how much walls and posts are kept off */
  off = new Float32Array(0);
  /** m under the ground */
  sunk = new Float32Array(0);
  party: Party[] = [];
  /** how far he steps to the left of his line for the others */
  aside = new Float32Array(0);
  /** the row of a person's number */
  readonly row = new Map<number, number>();

  clear() {
    (this.n = 0), (this.party.length = 0), this.row.clear();
  }
  add(id: number, x: number, z: number, tx: number, tz: number, v: number, left: number, right: number, side: number, mx: number, mz: number, half: number, still: number, fx: number, fz: number, mode: number, kind: number, there: number, head: number, on: number, room: number, sunk: number, off: number, party: Party) {
    if (this.n === this.id.length) this.grow();
    const i = this.n++;
    (this.id[i] = id), (this.x[i] = x), (this.z[i] = z), (this.tx[i] = tx), (this.tz[i] = tz), (this.v[i] = v), (this.left[i] = left), (this.right[i] = right), (this.side[i] = side), (this.mx[i] = mx), (this.mz[i] = mz), (this.half[i] = half), (this.still[i] = still), (this.fx[i] = fx), (this.fz[i] = fz);
    (this.mode[i] = mode), (this.kind[i] = kind), (this.there[i] = there), (this.head[i] = head), (this.on[i] = on), (this.room[i] = room), (this.off[i] = off), (this.sunk[i] = sunk), (this.party[i] = party);
    this.row.set(id, i);
  }
  private grow() {
    const n = Math.max(256, 2 * this.id.length), more = <A extends Float64Array | Float32Array | Uint32Array | Uint8Array>(a: A): A => {
      const b = new (a.constructor as new (n: number) => A)(n);
      b.set(a);
      return b;
    };
    (this.id = more(this.id)), (this.x = more(this.x)), (this.z = more(this.z)), (this.tx = more(this.tx)), (this.tz = more(this.tz)), (this.v = more(this.v)), (this.left = more(this.left)), (this.right = more(this.right)), (this.side = more(this.side)), (this.mx = more(this.mx)), (this.mz = more(this.mz)), (this.half = more(this.half)), (this.still = more(this.still)), (this.fx = more(this.fx)), (this.fz = more(this.fz));
    (this.mode = more(this.mode)), (this.kind = more(this.kind)), (this.there = more(this.there)), (this.head = more(this.head)), (this.on = more(this.on)), (this.room = more(this.room)), (this.off = more(this.off)), (this.sunk = more(this.sunk)), (this.aside = more(this.aside));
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

/**
 * How far everybody would step aside at this moment for those he meets: `aside`. Who walks or stands together is one
 * body here: nobody goes between them, and they step aside as one. Two whose lines pass too near to each other divide
 * between them what is missing: by who walks and who stands, who comes from behind, and how much room each
 * has beside him; on the side where less is missing, in doubt each to his left.
 */
export function give(c: Crowd) {
  const { n, x, z, mx, mz, half, tx, tz, v, still, party, aside, left, right } = c, sum = new Float32Array(n), all = new Float32Array(n), pairs = c.pairs(6, x, z), { list } = c;
  for (let e = 0; e < pairs; e += 2) {
    const i = list[e], j = list[e + 1];
    if (party[i] === party[j]) continue;
    const rx = mx[j] - mx[i], rz = mz[j] - mz[i], ux = tx[j] * v[j] - tx[i] * v[i], uz = tz[j] * v[j] - tz[i] * v[i], uu = ux * ux + uz * uz;
    if (uu < 0.02) continue;
    // when they are nearest to each other, and how far apart then: across the way the one moves past the other
    const when = -(rx * ux + rz * uz) / uu;
    if (when > LOOK || when < -PASSED) continue;
    const u = Math.sqrt(uu), ax = uz / u, az = -ux / u, apart = rx * ax + rz * az, clear = CLEAR + half[i] + half[j];
    if (apart > clear || apart < -clear) continue;
    // what a step to the left of either does to that; whose business it is: both when they meet, his who is faster when both go the same way
    const li = tz[i] * ax - tx[i] * az, lj = tz[j] * ax - tx[j] * az, si = 1 - still[i], sj = 1 - still[j], same = tx[i] * tx[j] + tz[i] * tz[j] > 0.5, wi = same ? smooth(0.5 + v[i] - v[j]) : 0.5;
    if (si + sj < 0.05) continue;
    let best = 1e9, ei = 0, ej = 0;
    for (let side = -1; side <= 1; side += 2) {
      // (side 1: j passes on the far side of i as the axis points, −1: on the near side)
      const need = clear - side * apart, gi = -side * li, gj = side * lj, Ri = (gi > 0.3 ? gi * left[i] : gi < -0.3 ? -gi * right[i] : 0) * si, Rj = (gj > 0.3 ? gj * left[j] : gj < -0.3 ? -gj * right[j] : 0) * sj;
      let a = Math.min(Ri, need * wi);
      const b = Math.min(Rj, need - a);
      a = Math.min(Ri, need - b);
      const cost = need + 3 * (need - a - b) + (gi * si * wi + gj * sj * (1 - wi) > 0 ? 0 : 0.22);
      if (cost < best) (best = cost), (ei = gi > 0.3 || gi < -0.3 ? a / gi : 0), (ej = gj > 0.3 || gj < -0.3 ? b / gj : 0);
    }
    const w = when > 0 ? smooth((LOOK - when) / (0.55 * LOOK)) : smooth((PASSED + when) / PASSED), p = w * Math.min(STEP, Math.max(-STEP, ei)), q = w * Math.min(STEP, Math.max(-STEP, ej));
    // (of several demands the bigger ones count for more)
    (sum[i] += p * Math.abs(p)), (all[i] += Math.abs(p)), (sum[j] += q * Math.abs(q)), (all[j] += Math.abs(q));
  }
  for (let i = 0; i < n; i++) aside[i] = all[i] > 1e-4 ? Math.min(left[i], Math.max(-right[i], sum[i] / all[i])) : 0;
}

/** Pushes apart who is too near, out of what stands there, and never off the strip: from `x`, `z` (moved in place). `leave`: the way out of what stands within `r` m of a place. */
export function part(c: Crowd, x: Float64Array, z: Float64Array, rounds: number, leave: (i: number, x: number, z: number, r: number, out: number[]) => void) {
  // (who is near enough now to come too near within the rounds)
  const { n, tx, tz, left, right, side, half, still, party, there, fx, fz, room, off } = c, px = new Float32Array(n), pz = new Float32Array(n), out = [0, 0], pairs = c.pairs(ROOMY + 0.7, x, z), { list } = c;
  for (let q = 0; q < rounds; q++) {
    px.fill(0), pz.fill(0);
    for (let e = 0; e < pairs; e += 2) {
      const i = list[e], j = list[e + 1], dx = x[j] - x[i], dz = z[j] - z[i], d2 = dx * dx + dz * dz, own = party[i] === party[j], least = own ? NEAREST : ROOMY;
      if (d2 > least * least || there[i] <= 0 || there[j] <= 0) continue;
      const d = Math.sqrt(d2), ux = d > 1e-3 ? dx / d : 0, uz = d > 1e-3 ? dz / d : 1, by = d < NEAREST ? NEAREST - d + 0.25 * (least - NEAREST) : 0.25 * (least - d), a = 0.12 + (1 - still[i]), b = 0.12 + (1 - still[j]), f = a / (a + b);
      (px[i] -= ux * by * f), (pz[i] -= uz * by * f), (px[j] += ux * by * (1 - f)), (pz[j] += uz * by * (1 - f));
    }
    for (let i = 0; i < n; i++) {
      let u = px[i], w = pz[i];
      const m = Math.sqrt(u * u + w * w);
      if (!m && q % 2 === 0 && q) continue;
      // (who walks goes round, he is not held up or pushed on: across his way, to his left when the other is right ahead)
      const on = (u * tx[i] + w * tz[i]) * (1 - still[i]);
      if (m) {
        const over = u * tz[i] - w * tx[i], more = Math.abs(on) > 2 * Math.abs(over) ? 0.5 * Math.abs(on) * (over < -0.02 ? -1 : 1) : 0;
        (u -= 0.6 * on * tx[i] - more * tz[i]), (w -= 0.6 * on * tz[i] + more * tx[i]);
        const k = Math.sqrt(u * u + w * w);
        if (k > 0.2) (u *= 0.2 / k), (w *= 0.2 / k);
        (x[i] += u), (z[i] += w);
      }
      const ex = x[i] - c.x[i], ez = z[i] - c.z[i];
      if (still[i] <= 0.5) {
        // across: not off the strip, or where it is narrow a foot's breadth
        const o = ex * tz[i] - ez * tx[i], L = left[i] + half[i] - side[i] + BESIDE, R = right[i] + half[i] + side[i] + BESIDE, over = o > L ? L - o : o < -R ? -R - o : 0;
        if (over) (x[i] += tz[i] * over), (z[i] -= tx[i] * over);
      } else {
        // (who waits is not pushed off the kerb)
        const o = ex * fx[i] + ez * fz[i] - room[i];
        if (o > 0) (x[i] -= fx[i] * o), (z[i] -= fz[i] * o);
      }
      if (off[i] < 0.1) continue;
      (out[0] = 0), (out[1] = 0);
      leave(i, x[i], z[i], BODIES * off[i], out);
      (x[i] += out[0]), (z[i] += out[1]);
    }
  }
}
