import * as THREE from 'three';
import type { Near } from '../CityStream';
import { TILE } from '../format';
import { AT, KINDS, PUT, THING, WHEN, type ThingName } from './kinds';
import { CELL, LOOKS_OF } from './looks';
import { REACH, type Pieces, type ThingFiles } from './shapes';
import { MOST_THINGS, ROOM, ThingsView } from './ThingsView';

/**
 * The small loose things of the streets round the player: each tile brings its own (`strew.ts`, worked out by the
 * city's workers); while it lies near enough to be seen they have a record each in the view's table, and every frame
 * says which are in the picture and how closely looked at. Off at quality low; a lower quality shows a share of them,
 * always the same ones, and not as far.
 */

/** by `surfaceDetail`: which share of them is there, how far they are seen (× their own), m up to which each level of detail goes */
const SHARE = [0, 0.55, 0.85, 1], FAR = [0, 0.7, 0.9, 1], NEAR = [0, 5, 7, 9], MID = [0, 15, 20, 26];
/** m: what throws a shadow; how far the dark under a thing is seen is in the view */
const CAST = 38;
/** half its width and length on the ground (m), how dark it is under it (0 … 1) */
const UNDER: Record<ThingName, readonly [number, number, number]> = {
  bicycle: [0.09, 0.74, 0.5], mama: [0.13, 0.76, 0.6], board: [0.2, 0.22, 0.6], poster: [0.28, 0.25, 0.5], lit: [0.2, 0.14, 0.9], flag: [0.18, 0.18, 0.85], pot: [0.12, 0.12, 0.95], tall: [0.15, 0.15, 1], planter: [0.3, 0.1, 0.95],
  crate: [0.21, 0.17, 1], keg: [0.1, 0.1, 0.9], bucket: [0.2, 0.2, 0.9], sack: [0.2, 0.18, 0.95], net: [0.95, 0.44, 0.95], box: [0.26, 0.17, 0.95], cone: [0.18, 0.18, 0.85], bar: [0, 0, 0], post: [0.09, 0.09, 0.8],
  umbrellas: [0.24, 0.17, 0.75], bin: [0.17, 0.17, 1], carton: [0.29, 0.21, 0.95],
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
  /** those of them that stand there at this time of day */
  live: number[];
}
/** m from the eye to a tile: nearer than this its things get their records, further than that they give them back */
const ENTER = 122, LEAVE = 142;

export class Things {
  readonly view: ThingsView;
  readonly group: THREE.Group;
  /** live numbers for a probe */
  readonly count = { tiles: 0, there: 0, shown: 0, near: 0, solid: 0, thin: 0, cast: 0, full: 0 };
  // ---- by record
  readonly x = new Float32Array(MOST_THINGS);
  readonly y = new Float32Array(MOST_THINGS);
  readonly z = new Float32Array(MOST_THINGS);
  readonly kind = new Uint8Array(MOST_THINGS);
  /** where it stands in its tile's list, and which tile that is */
  readonly item = new Uint16Array(MOST_THINGS);
  readonly home: (Strewn | null)[] = new Array(MOST_THINGS).fill(null);
  private readonly far = new Float32Array(MOST_THINGS);
  private readonly level = new Uint8Array(MOST_THINGS);
  private readonly dark = new Uint8Array(MOST_THINGS);
  private readonly pieces: (readonly Pieces[])[] = [];
  readonly tiles = new Map<string | number, Strewn>();
  /** the records nobody has */
  private readonly free: number[] = [];
  private fresh = false;
  private now: number = WHEN.night;
  private readonly frustum = new THREE.Frustum();
  private readonly detail: number;

  constructor(private readonly files: ThingFiles, { detail, shadows }: { detail: number; shadows: boolean }) {
    this.detail = Math.min(3, Math.max(1, detail));
    this.view = new ThingsView(files, { shadows });
    this.group = this.view.group;
    // (record 0 is the one far below)
    for (let i = MOST_THINGS - 1; i > 0; i--) this.free.push(i);
  }

  add(t: Near) {
    if (!t.data.loose?.length) return;
    this.remove(t);
    this.tiles.set(t.key, { t, mine: null, live: [] });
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
    }
    this.out(tile);
    this.fresh = true;
  }
  private leave(tile: Strewn) {
    if (tile.mine) this.free.push(...tile.mine);
    (tile.mine = null), (tile.live = []);
  }
  private out(tile: Strewn) {
    const list = tile.t.data.loose!;
    tile.live = tile.mine?.filter((s) => list[this.item[s] + AT.when] & this.now) ?? [];
  }

  /** writes a thing's record: it stands where the town puts it */
  private stand(s: number) {
    const { t } = this.home[s]!, list = t.data.loose!, i = this.item[s], kind = list[i + AT.kind], K = KINDS[kind], looks = LOOKS_OF[kind], n = list[i + AT.look] % looks.length, look = looks[n], scale = list[i + AT.scale], turn = list[i + AT.turn];
    const x = t.x + list[i + AT.x], y = list[i + AT.y], z = t.z + list[i + AT.z], under = DARK[kind], beat = (Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * 43758.5453) % 1, far = K.far * FAR[this.detail], dark = list[i + AT.lift] > 0 ? 0 : under[2];
    // (a bicycle stands upright across a slope)
    standing(turn, list[i + AT.pitch], K.rolls ? 0 : list[i + AT.roll], _q);
    const [from, to] = look.swap ?? ['steel', 'steel'];
    this.view.records.set([x, y, z, scale, _q.x, _q.y, _q.z, _q.w, colourOf(look.colour, 0.86 + 0.28 * beat), (CELL[to][0] - CELL[from][0] + 2048) * 4096 + CELL[to][1] - CELL[from][1] + 2048, far, 0, under[0], under[1], dark, beat], s * ROOM);
    (this.x[s] = x), (this.y[s] = y), (this.z[s] = z), (this.kind[s] = kind), (this.far[s] = far), (this.level[s] = 2), (this.dark[s] = dark > 0 ? 1 : 0), (this.pieces[s] = this.files.shapes.of[kind][n]);
  }

  /** the time of day: which of them are out */
  dress(p: { night: number; rain: number }) {
    this.now = p.rain > 0.5 ? WHEN.rain : p.night ? WHEN.night : WHEN.dawn;
    for (const tile of this.tiles.values()) this.out(tile);
  }

  /** m from the eye to a tile, over the ground */
  private away({ t }: Strewn, eye: THREE.Vector3) {
    return Math.hypot(Math.max(t.x - eye.x, 0, eye.x - t.x - TILE), Math.max(t.z - eye.z, 0, eye.z - t.z - TILE));
  }

  update(time: number, eye: THREE.Vector3, camera?: THREE.Camera) {
    const { view, count, x, y, z, far, level, kind, pieces, frustum } = this, { solid, thin, under, casters } = view, near = NEAR[this.detail], mid = MID[this.detail];
    // tiles come and go; the records of one a frame at most, the nearest first
    let next: Strewn | null = null, least = ENTER;
    for (const tile of this.tiles.values()) {
      const d = this.away(tile, eye);
      if (tile.mine) d > LEAVE && this.leave(tile);
      else if (d < least) (least = d), (next = tile);
    }
    if (next) this.enter(next);
    if (this.fresh) (this.fresh = false), view.recorded();
    view.frame(eye, time);
    if (camera) frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const { planes } = frustum;
    solid.n = thin.n = under.n = 0;
    if (casters) casters.n = 0;
    let shown = 0, close = 0, tiles = 0, there = 0;
    for (const { live } of this.tiles.values()) {
      if (live.length) tiles++, (there += live.length);
      for (const s of live) {
        const dx = x[s] - eye.x, dz = z[s] - eye.z, flat = dx * dx + dz * dz, end = far[s];
        if (flat > end * end) continue;
        const dy = y[s] - eye.y, d = Math.sqrt(flat + dy * dy), was = level[s], now = d < (was === 0 ? near * 1.12 : near) ? 0 : d < (was < 2 ? mid * 1.08 : mid) ? 1 : 2;
        level[s] = now;
        const of = pieces[s], reach = REACH[kind[s]];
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
        if (this.dark[s] && d < end * 0.62 && under.n < under.most) under.picks[under.n++] = s * 4096;
      }
    }
    (count.tiles = tiles), (count.there = there), (count.shown = shown), (count.near = close), (count.solid = solid.n), (count.thin = thin.n), (count.cast = casters?.n ?? 0);
    solid.commit(), thin.commit(), under.commit(), casters?.commit();
  }

  dispose() {
    this.view.dispose();
    this.tiles.clear();
  }
}
