import * as THREE from 'three';
import type { Near } from '../CityStream';
import { TILE } from '../format';
import { STAND } from '../traffic/parking';
import { AT, KINDS, PUT, THING, WHEN, type ThingName } from './kinds';
import type { AudioEngine } from '../../audio/AudioEngine';
import { Knocks } from './knocks';
import { CELL, LOOKS_OF } from './looks';
import { MOST_PIECES, REACH, type Pieces, type ThingFiles } from './shapes';
import { Shoves, type Around } from './Shoves';
import type { LampField } from '../../render/lampField';
import { LOOK, MOST_THINGS, MOVE, REC, ROOM, ThingsView, darkness } from './ThingsView';

/**
 * The small loose things of the streets round the player: each tile brings its own (`strew.ts`, worked out by the
 * city's workers); while it lies near enough to be seen they have a record each in the view's table, and every frame
 * says which are in the picture and how closely looked at. Off at quality low; a lower quality shows a share of them,
 * always the same ones, and not as far. What vehicles do to them is `Shoves.ts`' business: it says here where something
 * lies then, and when it is in its place again.
 */

/** by `surfaceDetail`: which share of them is there, how far they are seen (× their own), m up to which each level of detail goes */
const SHARE = [0, 0.55, 0.85, 1], FAR = [0, 0.7, 0.9, 1], NEAR = [0, 5, 7, 9], MID = [0, 15, 20, 26];
/** m: what throws a shadow; how far the dark under a thing is seen is in the view */
const CAST = 38;
/** half its width and length on the ground (m), how dark it is under it (0 … 1); how high what throws its shade stands (m), how much of the light it holds back (0 … 1) */
const UNDER: Record<ThingName, readonly [number, number, number, number, number]> = {
  bicycle: [0.05, 0.76, 0.6, 0.85, 0.4], mama: [0.08, 0.78, 0.7, 0.95, 0.55], board: [0.2, 0.22, 0.45, 0.85, 0.85], poster: [0.29, 0.26, 0.4, 1.1, 0.85], lit: [0.2, 0.14, 0.7, 1.35, 0.6], flag: [0.18, 0.18, 0.95, 0.26, 0.95],
  pot: [0.12, 0.12, 0.95, 0.5, 0.75], tall: [0.15, 0.15, 1, 1.25, 0.6], planter: [0.31, 0.11, 0.95, 0.38, 0.9], crate: [0.22, 0.18, 1, 0.31, 1], keg: [0.115, 0.115, 1, 0.46, 1], bucket: [0.2, 0.2, 0.95, 0.62, 1], sack: [0.19, 0.16, 1, 0.34, 0.95],
  net: [0.95, 0.44, 0.95, 0.45, 0.95], box: [0.27, 0.17, 0.95, 0.2, 1], cone: [0.18, 0.18, 0.95, 0.55, 0.65], bar: [0, 0, 0, 0, 0], post: [0.09, 0.09, 0.9, 0.75, 0.7], umbrellas: [0.25, 0.17, 0.5, 0.75, 0.5], bin: [0.18, 0.18, 1, 1, 1], carton: [0.3, 0.22, 0.95, 0.2, 1],
  scooter: [0.17, 0.74, 0.85, 0.75, 0.8], case: [0.2, 0.16, 1, 0.3, 1], tray: [0.26, 0.18, 1, 0.32, 0.95], dolly: [0.22, 0.36, 0.75, 0.2, 0.9], cage: [0.38, 0.53, 0.85, 1.4, 0.75], mop: [0.26, 0.12, 0.4, 0.5, 0.25], pail: [0.11, 0.11, 0.95, 0.25, 1], hose: [0.24, 0.2, 0.8, 0.06, 0.8],
  stool: [0.13, 0.13, 0.55, 0.45, 0.6], table: [0.19, 0.19, 0.8, 0.7, 0.55], gas: [0.17, 0.17, 1, 1.2, 1], gacha: [0.14, 0.17, 1, 1.12, 1], wagon: [0.43, 0.28, 0.6, 0.85, 0.8], rail: [0.56, 0.2, 0.4, 1.35, 0.7], menu: [0.18, 0.18, 0.85, 1.25, 0.5], ash: [0.115, 0.115, 1, 0.66, 1], horse: [0.52, 0.2, 0.35, 0.7, 0.4], litter: [0, 0, 0, 0, 0],
};
const DARK = (Object.keys(THING) as ThingName[]).map((k) => UNDER[k]);

const _c = new THREE.Color(), _f = new THREE.Vector3(), _l = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
/** a look's colour as the record holds it: the root of the linear light in 3 × 8 bits, a little lighter or darker from thing to thing */
function colourOf(hex: string, by: number) {
  _c.set(hex);
  const k = (v: number) => Math.round(255 * Math.min(1, Math.sqrt(v * by)));
  return k(_c.r) * 65536 + k(_c.g) * 256 + k(_c.b);
}
/** how something stands that faces `turn` on ground that rises so much ahead and to its left */
export function standing(turn: number, pitch: number, roll: number, out: THREE.Quaternion) {
  const s = Math.sin(turn), c = Math.cos(turn);
  _f.set(s, pitch, c).normalize(), _l.set(c, roll, -s), _u.crossVectors(_f, _l).normalize(), _l.crossVectors(_u, _f);
  return out.setFromRotationMatrix(_m.makeBasis(_l, _u, _f));
}

/** a tile's things */
interface Strewn {
  t: Near;
  /** the records of those this quality shows; null while the tile is too far away */
  mine: number[] | null;
  /** those of them that are out at this time of day */
  live: number[];
  /** which of them stand where: the first record of each of `CELLS` × `CELLS` squares, −1 none (`Things.next`: the others) */
  heads: Int16Array;
}
/** m from the eye to a tile: nearer than this its things get their records, further than that they give them back */
const ENTER = 122, LEAVE = 142;
const CELLS = 16, SQUARE = TILE / CELLS;
/** m: half of what one of the town's parked cars takes of the ground, across and along; how far one reaches into the next tile */
const CAR = [0.92, 2.4] as const, OVER = 4;
const square = (x: number, z: number) => `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
/** where a thing is: in its place; moved, or on the move; not to be seen until it is in its place again */
export const OFF = { home: 0, moved: 1, gone: 2 } as const;
/** the dark under what lies about: its middle, along which way, half its sides, how high it stands there (m) */
export interface Patch { x: number; y: number; z: number; turn: number; wide: number; long: number; high: number }

export class Things {
  readonly view: ThingsView;
  readonly group: THREE.Group;
  /** live numbers for a probe */
  readonly count = { tiles: 0, there: 0, shown: 0, near: 0, solid: 0, thin: 0, cast: 0, full: 0 };
  readonly tune = LOOK;
  // ---- by record
  readonly x = new Float32Array(MOST_THINGS);
  readonly y = new Float32Array(MOST_THINGS);
  readonly z = new Float32Array(MOST_THINGS);
  readonly kind = new Uint8Array(MOST_THINGS);
  /** where it stands in its tile's list, and which tile that is */
  readonly item = new Uint16Array(MOST_THINGS);
  readonly home: (Strewn | null)[] = new Array(MOST_THINGS).fill(null);
  /** which of its looks it shows */
  readonly look = new Uint8Array(MOST_THINGS);
  /** `OFF` */
  readonly off = new Uint8Array(MOST_THINGS);
  /** m: drawn up to there */
  readonly far = new Float32Array(MOST_THINGS);
  /** those that are not in their places */
  readonly lie = new Set<number>();
  /** what vehicles do to them, and what is heard of it; null: nothing (`meet`) */
  shoves: Shoves | null = null;
  knocks: Knocks | null = null;
  /** how far the picture is between the physics' last two steps (`Game`) */
  alpha = 1;
  private readonly next = new Int16Array(MOST_THINGS).fill(-1);
  /** the record whose dark patch lies under it, 0: its own */
  private readonly patch = new Uint16Array(MOST_THINGS);
  private readonly level = new Uint8Array(MOST_THINGS);
  private readonly dark = new Uint8Array(MOST_THINGS);
  private readonly pieces: (readonly Pieces[])[] = [];
  readonly tiles = new Map<string | number, Strewn>();
  /** the town's parked cars by tile: where each stands, sine and cosine of its heading */
  private readonly cars = new Map<string, number[]>();
  /** the records nobody has */
  private readonly free: number[] = [];
  private fresh = false;
  private time = NaN;
  private now: number = WHEN.night;
  private readonly frustum = new THREE.Frustum();
  private readonly detail: number;

  constructor(readonly files: ThingFiles, { detail, shadows, lamps = null }: { detail: number; shadows: boolean; lamps?: LampField | null }) {
    this.detail = Math.min(3, Math.max(1, detail));
    this.view = new ThingsView(files, { shadows, detail, lamps });
    this.group = this.view.group;
    // (record 0 is the one far below)
    for (let i = MOST_THINGS - 1; i > 0; i--) this.free.push(i);
  }

  add(t: Near) {
    if (!t.data.loose?.length) return;
    this.remove(t);
    this.tiles.set(t.key, { t, mine: null, live: [], heads: new Int16Array(CELLS * CELLS).fill(-1) });
  }
  remove(t: Near) {
    const tile = this.tiles.get(t.key);
    if (!tile) return;
    this.leave(tile);
    this.tiles.delete(t.key);
  }

  /** a tile's things get their records */
  private enter(tile: Strewn) {
    const list = tile.t.data.loose!, share = SHARE[this.detail], mine: number[] = (tile.mine = []);
    for (let i = 0; i < list.length; i += PUT) {
      if (list[i + AT.share] > share) continue;
      const s = this.free.pop();
      if (s === undefined) {
        this.count.full++;
        break;
      }
      (this.home[s] = tile), (this.item[s] = i), this.stand(s), mine.push(s);
      // (what lies flat is in nobody's way: `near` does not know it)
      if (KINDS[list[i + AT.kind]].flat) continue;
      const c = Math.min(CELLS - 1, Math.floor(list[i + AT.z] / SQUARE)) * CELLS + Math.min(CELLS - 1, Math.floor(list[i + AT.x] / SQUARE));
      (this.next[s] = tile.heads[c]), (tile.heads[c] = s);
    }
    this.out(tile), this.giveWay(tile);
    this.fresh = true;
  }
  /** Vehicles of the town stand parked there (`STAND` numbers each): what would stand in one of them is not there. */
  parked(stands: Float32Array) {
    const here = new Set<string>();
    for (let i = 0; i < stands.length; i += STAND) {
      const x = stands[i], z = stands[i + 1], car = [x, z, Math.sin(stands[i + 2]), Math.cos(stands[i + 2])];
      for (const key of new Set([square(x - OVER, z - OVER), square(x + OVER, z - OVER), square(x - OVER, z + OVER), square(x + OVER, z + OVER)])) {
        const list = this.cars.get(key);
        list ? list.push(...car) : this.cars.set(key, [...car]);
        here.add(key);
      }
    }
    for (const tile of this.tiles.values()) if (tile.mine && here.has(square(tile.t.x, tile.t.z))) this.giveWay(tile);
  }
  private giveWay({ t, mine }: Strewn) {
    if (this.cars.has(square(t.x, t.z))) for (const s of mine!) if (!this.off[s] && !KINDS[this.kind[s]].flat && this.inCar(s)) this.off[s] = OFF.gone;
  }
  /** where the town puts it stands one of the town's own cars */
  private inCar(s: number) {
    const { t } = this.home[s]!, cars = this.cars.get(square(t.x, t.z)), { x, z } = this;
    if (!cars) return false;
    const { size: [w, , l] } = KINDS[this.kind[s]], half = this.at(s, AT.scale) / 2, turn = this.at(s, AT.turn), a = Math.sin(turn), b = Math.cos(turn);
    for (let i = 0; i < cars.length; i += 4) {
      const dx = x[s] - cars[i], dz = z[s] - cars[i + 1], sn = cars[i + 2], c = cars[i + 3], along = Math.abs(a * sn + b * c), across = Math.abs(a * c - b * sn);
      if (Math.abs(dx * c - dz * sn) < CAR[0] + (w * along + l * across) * half && Math.abs(dx * sn + dz * c) < CAR[1] + (l * along + w * across) * half) return true;
    }
    return false;
  }
  private leave(tile: Strewn) {
    for (const s of tile.mine ?? []) this.shoves?.forget(s), this.clear(s), this.free.push(s);
    (tile.mine = null), (tile.live = []), tile.heads.fill(-1);
  }
  private out(tile: Strewn) {
    const list = tile.t.data.loose!;
    tile.live = tile.mine?.filter((s) => list[this.item[s] + AT.when] & this.now) ?? [];
  }

  /** writes a thing's record: it stands where the town puts it */
  private stand(s: number) {
    const { t } = this.home[s]!, list = t.data.loose!, i = this.item[s], kind = list[i + AT.kind], K = KINDS[kind], looks = LOOKS_OF[kind], n = list[i + AT.look] % looks.length, scale = list[i + AT.scale], turn = list[i + AT.turn];
    const x = t.x + list[i + AT.x], y = list[i + AT.y], z = t.z + list[i + AT.z], under = DARK[kind], beat = (Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * 43758.5453) % 1, far = K.far * FAR[this.detail], dark = list[i + AT.lift] > 0 || !under[2] ? 0 : darkness(under[2], under[3], under[4]);
    // (a bicycle stands upright across a slope)
    standing(turn, list[i + AT.pitch], K.rolls ? 0 : list[i + AT.roll], _q);
    this.view.records.set([x, y, z, scale, _q.x, _q.y, _q.z, _q.w, 0, 0, far, 0, under[0], under[1], dark, beat], s * ROOM);
    (this.x[s] = x), (this.y[s] = y), (this.z[s] = z), (this.kind[s] = kind), (this.far[s] = far), (this.level[s] = 2), (this.dark[s] = dark > 0 ? 1 : 0);
    this.wear(s, n);
  }
  private wear(s: number, n: number) {
    const kind = this.kind[s], { colour, swap } = LOOKS_OF[kind][n], [from, to] = swap ?? ['steel', 'steel'], o = s * ROOM, { records } = this.view;
    (records[o + REC.colour] = colourOf(colour, 0.86 + 0.28 * this.beat(s))), (records[o + REC.cells] = (CELL[to][0] - CELL[from][0] + 2048) * 4096 + CELL[to][1] - CELL[from][1] + 2048);
    (this.look[s] = n), (this.pieces[s] = this.files.shapes.of[kind][n]);
  }

  // ------------------------------------------------------------- what a vehicle does to them

  /** from now on vehicles knock them over */
  meet(around: Around, audio: () => AudioEngine | null = () => null) {
    const knocks = (this.knocks = new Knocks(audio));
    this.shoves = new Shoves(this, { heard: (...what) => knocks.hear(...what), ...around });
  }
  /** Before each step of the physics. */
  step(dt: number) {
    this.shoves?.step(dt);
  }

  /** those that are out there now in a rectangle (m), wherever they belong: pushed on to `out` */
  near(x0: number, z0: number, x1: number, z1: number, out: number[]) {
    const { off, next, x, z } = this;
    for (const { t, heads, mine } of this.tiles.values()) {
      if (!mine || x1 < t.x || z1 < t.z || x0 > t.x + TILE || z0 > t.z + TILE) continue;
      const at = (v: number) => Math.min(CELLS - 1, Math.max(0, Math.floor(v / SQUARE))), list = t.data.loose!;
      for (let j = at(z0 - t.z), J = at(z1 - t.z); j <= J; j++) for (let i = at(x0 - t.x), I = at(x1 - t.x); i <= I; i++) {
        for (let s = heads[j * CELLS + i]; s >= 0; s = next[s]) if (!off[s] && list[this.item[s] + AT.when] & this.now && x[s] >= x0 && x[s] <= x1 && z[s] >= z0 && z[s] <= z1) out.push(s);
      }
    }
    for (const s of this.lie) if (off[s] === OFF.moved && x[s] >= x0 && x[s] <= x1 && z[s] >= z0 && z[s] <= z1) out.push(s);
  }
  /** a number of its own in its tile's list (`AT`); 0 … 1 for whatever is to differ from thing to thing */
  at(s: number, what: number) {
    return this.home[s]!.t.data.loose![this.item[s] + what];
  }
  beat(s: number) {
    const b = this.view.records[s * ROOM + REC.beat];
    return b < 0 ? b + 2 : b;
  }
  /** where the town puts it */
  place(s: number) {
    const { t } = this.home[s]!;
    return { x: t.x + this.at(s, AT.x), y: this.at(s, AT.y), z: t.z + this.at(s, AT.z) };
  }

  /** it is on the move, the `i`th of those the view knows to be. Its plug is pulled, its cloth hangs (`REC.beat` < 0). */
  stir(s: number, i: number) {
    const { records, moves } = this.view, o = s * ROOM;
    (records[o + REC.body] = 1 + i), (this.off[s] = OFF.moved), this.lie.add(s), this.unpatch(s);
    if (records[o + REC.beat] >= 0) records[o + REC.beat] -= 2;
    for (const k of [0, 8]) moves.set([records[o], records[o + 1], records[o + 2], 0, records[o + REC.qx], records[o + REC.qy], records[o + REC.qz], records[o + REC.qw]], i * MOVE + k);
    this.fresh = true;
  }
  /** where it is in this frame */
  move(s: number, i: number, p: THREE.Vector3, q: THREE.Quaternion) {
    const { moves } = this.view, o = i * MOVE;
    moves.copyWithin(o + 8, o, o + 8);
    (moves[o] = p.x), (moves[o + 1] = p.y), (moves[o + 2] = p.z), (moves[o + 4] = q.x), (moves[o + 5] = q.y), (moves[o + 6] = q.z), (moves[o + 7] = q.w);
    (this.x[s] = p.x), (this.y[s] = p.y), (this.z[s] = p.z);
  }
  /** it lies there now */
  lay(s: number, p: THREE.Vector3, q: THREE.Quaternion, dark: Patch | null) {
    const { records } = this.view, o = s * ROOM;
    (records[o] = this.x[s] = p.x), (records[o + 1] = this.y[s] = p.y), (records[o + 2] = this.z[s] = p.z), (records[o + REC.qx] = q.x), (records[o + REC.qy] = q.y), (records[o + REC.qz] = q.z), (records[o + REC.qw] = q.w), (records[o + REC.body] = 0);
    const r = dark ? this.free.pop() : undefined;
    if (dark && r !== undefined) {
      const c = Math.cos(dark.turn / 2), h = Math.sin(dark.turn / 2);
      records.set([dark.x, dark.y, dark.z, 1, 0, h, 0, c, 0, 0, this.far[s], 0, dark.wide, dark.long, darkness(0.95, dark.high, DARK[this.kind[s]][4]), 0], r * ROOM);
      (this.patch[s] = r), (this.dark[s] = 1);
    }
    this.fresh = true;
  }
  /** a net that somebody drove into looks different from then on */
  fall(s: number) {
    this.wear(s, 2 + (this.look[s] % 2));
    this.fresh = true;
  }
  /** it is not to be seen any more */
  gone(s: number) {
    this.unpatch(s), (this.off[s] = OFF.gone), this.lie.add(s), (this.view.records[s * ROOM + REC.body] = 0);
    this.fresh = true;
  }
  /** it stands in its place again, unless a car has parked there meanwhile */
  back(s: number) {
    this.clear(s), this.stand(s);
    if (this.inCar(s)) this.off[s] = OFF.gone;
    this.fresh = true;
  }
  private unpatch(s: number) {
    if (this.patch[s]) this.free.push(this.patch[s]), (this.patch[s] = 0);
    this.dark[s] = 0;
  }
  private clear(s: number) {
    this.unpatch(s), (this.off[s] = OFF.home), this.lie.delete(s);
  }

  /** the time of day: which of them are out */
  dress(p: { night: number; rain: number }) {
    this.now = p.rain > 0.5 ? WHEN.rain : p.night ? WHEN.night : WHEN.dawn;
    // (another morning: everything is in its place)
    for (const s of [...this.lie]) this.shoves?.forget(s), this.back(s);
    for (const tile of this.tiles.values()) this.out(tile);
  }

  /** m from the eye to a tile, over the ground */
  private away({ t }: Strewn, eye: THREE.Vector3) {
    return Math.hypot(Math.max(t.x - eye.x, 0, eye.x - t.x - TILE), Math.max(t.z - eye.z, 0, eye.z - t.z - TILE));
  }

  update(time: number, eye: THREE.Vector3, camera?: THREE.Camera) {
    const { view, count, x, y, z, far, level, kind, pieces, frustum, off, patch } = this, { solid, thin, under, casters } = view, near = NEAR[this.detail], mid = MID[this.detail];
    // tiles come and go; the records of one a frame at most, the nearest first
    let next: Strewn | null = null, least = ENTER;
    for (const tile of this.tiles.values()) {
      const d = this.away(tile, eye);
      if (tile.mine) d > LEAVE && this.leave(tile);
      else if (d < least) (least = d), (next = tile);
    }
    if (next) this.enter(next);
    if (camera) frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    this.shoves?.update(Math.min(0.1, Math.max(0, time - this.time)) || 0, this.alpha, eye, camera ? frustum : null);
    this.knocks?.update(eye, camera);
    this.time = time;
    if (this.fresh) (this.fresh = false), view.recorded();
    view.frame(eye, time);
    const { planes } = frustum;
    solid.n = thin.n = under.n = 0;
    if (casters) casters.n = 0;
    let shown = 0, close = 0, tiles = 0, there = 0;
    for (const { live } of this.tiles.values()) {
      if (live.length) tiles++, (there += live.length);
      for (const s of live) {
        if (off[s] === OFF.gone) continue;
        const dx = x[s] - eye.x, dz = z[s] - eye.z, flat = dx * dx + dz * dz, end = far[s];
        if (flat > end * end) continue;
        const dy = y[s] - eye.y, d = Math.sqrt(flat + dy * dy), was = level[s], now = d < (was === 0 ? near * 1.12 : near) ? 0 : d < (was < 2 ? mid * 1.08 : mid) ? 1 : 2;
        level[s] = now;
        // (what lies about reaches out to one side of its foot)
        const of = pieces[s], reach = REACH[kind[s]] * (off[s] ? 1.4 : 1);
        if (casters && d < CAST) casters.add(s, of[now ? 2 : 1].solid);
        if (camera) {
          let out = false;
          for (let k = 0; k < 6; k++) {
            const { normal: n, constant } = planes[k];
            if (n.x * x[s] + n.y * (y[s] + reach * 0.7) + n.z * z[s] + constant < -reach) {
              out = true;
              break;
            }
          }
          if (out) continue;
        }
        shown++;
        if (!now) close++;
        solid.add(s, of[now].solid);
        if (of[now].thin.length) thin.add(s, of[now].thin);
        if (this.dark[s] && d < end * 0.62 && under.n < under.most) under.picks[under.n++] = (patch[s] || s) * MOST_PIECES;
      }
    }
    (count.tiles = tiles), (count.there = there), (count.shown = shown), (count.near = close), (count.solid = solid.n), (count.thin = thin.n), (count.cast = casters?.n ?? 0);
    solid.commit(), thin.commit(), under.commit(), casters?.commit();
  }

  dispose() {
    this.shoves?.dispose();
    this.view.dispose();
    this.tiles.clear();
  }
}
