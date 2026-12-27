import * as THREE from 'three';
import { FIELD_LAMPS, TOWN_LAMPS, TOWN_SIZE as SIZE, UNDER_LAMPS, lampOnGround, type FieldLamp, type LampField } from '../render/lampField';
import { HALL_REACH, LAMP_REACH } from '../render/lampFacts';
import { CELLS_ROW, FIELD_TABLE, LAMP_ACROSS, LAMP_ROW, LAMP_TILE, TABLE_ROW } from '../render/lightAtlas';
import type { CityStream, Near } from './CityStream';
import { TILE } from './format';
import { lampLevel } from './lampLevel';
import { DEPTHS, SIGHT, SIGHTS, SIGHT_BYTES, sightFrom } from './light';
import { LAMP } from './street';
import { INDOORS } from './tunnels';

/** how many lamps the field's table holds */
const MOST = 255;
/** laid out anew once the eye has gone this far (m), and after a jump as far as this all in one go */
const STEP = 18, JUMP = 120;
/** lamps that go into a new grid in one frame of a drive (`CityLamps.update`) */
export const A_FRAME = 64;
// (the ward's lamps are LEDs: neutral white over the streets as a camera set for a street by night has it (a bluish one made slate of the asphalt), warm white on the low lamps of lanes and parks)
const WARM = new THREE.Color('#ffd9ae'), COOL = new THREE.Color('#fbf5ee');
/** a pole a metre from its own lamp is lit as if it stood here (m) */
const NEAR = 2.8;
/** the heights the table can say (m over the sea) */
const LOW = -20, RANGE = 140;
/** texels in a row of the light texture, and of the grid in it (a cell has three, `SIZE` apart) */
const ROW = 768, SIDE = 3 * SIZE;
/** places a cell's list has at most */
const PLACES = TOWN_LAMPS + UNDER_LAMPS;
/** a lamp further off than this (m) would light cells outside the grid */
const FAR = (SIZE / 2 - 2) * SIGHT - LAMP_REACH;
/** where a cell's k-th lamp stands (bytes from the cell's texel) */
const slot = (k: number) => 4 * SIZE * Math.floor(k / FIELD_LAMPS) + (k % FIELD_LAMPS);

/**
 * How little of a lamp's light reaches the ground, by quarter metres from its foot: 2600 for each time it is e times
 * less, the lamp's level taken off by `dim`. (A cell keeps the lamps that give it most, not the nearest: from one cell
 * to the next the last one in and the first one out change places where they give the same. By distance a tall lamp of
 * a junction went for a small one in a lane nearer by, and the road had a straight edge there.)
 */
const lacks = new Map<number, Uint16Array>();
function lackOf(high: number) {
  const h = Math.max(3, Math.min(14, Math.round(high * 2) / 2));
  let t = lacks.get(h);
  if (!t) lacks.set(h, (t = Uint16Array.from({ length: 4 * LAMP_REACH + 1 }, (_, i) => Math.min(6e4, Math.max(0, 2600 * Math.log(60 / Math.max(1e-6, lampOnGround(i / 4, h))))))));
  return t;
}
/** a tile's place among all */
const at = (i: number, j: number) => i * 65536 + j;
const dim = (level: number) => Math.round(-2600 * Math.log(Math.max(0.01, Math.min(1, level))));

interface Held {
  t: Near;
  i: number;
  x: number;
  y: number;
  z: number;
  /** how bright it burns (1: as `street.ts` says) */
  level: number;
  /** its depth map is in the light texture */
  drawn: boolean;
}
/** a choice of lamps on its way into the light texture */
interface Work {
  /** the new grid's first cell */
  i0: number;
  j0: number;
  /** the lamps before this one are in it: first those of the streets, then (from `MOST` on) those of the tunnels */
  next: number;
  /** a cell's third texel is in use */
  under: boolean;
  /** the cells it uses: x0, y0, x1, y1 */
  used: [number, number, number, number];
  list: FieldLamp[];
  halls: FieldLamp[];
}

/**
 * The street lamps that light something: the field (`render/lampField.ts`) holds 255 at a time, a town has thousands,
 * so it is given the ones round the player, again and again while they drive. What is further off than those shows its
 * light by itself (`FACADE.street`). A lamp keeps its place in the table (and with it its depth map) as long as it is
 * one of them; a cell of the grid (4 m) lists the ones that light it most, of those it can see past the houses. The new
 * grid is made beside the one that is shown, a few lamps a frame (`A_FRAME`: all of it in one was 5 to 9 ms, a few times
 * a second), and takes its place when it is whole.
 */
export class CityLamps {
  /** those in the streets; and those of the tunnels, which hang over the ceiling they shine from: nobody may draw these */
  list: FieldLamp[] = [];
  halls: FieldLamp[] = [];
  /** by day only the tunnels' burn (`changed` after a change) */
  day = false;
  /** by night with the finer light each street lamp burns by what else lights its street (`lampLevel.ts`; `changed` after a change) */
  finer = false;
  /** what a whole step of the field's table stands for: the field shines so much of its light (`changed` after a change) */
  scale = 1;
  private readonly at = new THREE.Vector3(1e9, 0, 0);
  private stale = true;
  /** the furthest lamp that is lit (m) */
  reach = 0;
  private readonly slots: (Held | null)[] = Array(MOST).fill(null);
  private readonly slotOf = new Map<string, number>();
  /** the grid that is being made: three texels a cell, `slot` bytes apart */
  private readonly grid = new Uint8Array(SIZE * SIDE * 4);
  /** per cell and place in its list: how little that lamp gives it */
  private readonly weak = new Uint16Array(SIZE * SIZE * PLACES);
  /** the cells that are shown: x0, y0, x1, y1; and whether any of them has a third texel */
  private used = [0, 0, 0, 0];
  private under = false;
  private work: Work | null = null;
  /** what the shops round the lamps shine, by tile (with the finer light) */
  private shines = new Map<number, Float32Array | null>();

  /** how bright a street lamp burns at a place (`lampLevel.ts`), as those round it do */
  levelAt(x: number, z: number) {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE);
    return this.finer ? lampLevel(x - i * TILE, z - j * TILE, (a, b) => this.shines.get(at(i + a, j + b))) : 1;
  }

  /** `most`: lamps a cell lists (four fill its first texel, and the shader's walk ends there), and `UNDER_LAMPS` more over a tunnel */
  constructor(private readonly stream: CityStream, private readonly most = TOWN_LAMPS) {}

  /** tiles have come or gone */
  changed() {
    this.stale = true;
  }

  /** true when the list is a new one (it is shown then). `share`: how many lamps may go into the new grid in this call. */
  update(focus: THREE.Vector3, field: LampField | null, share = MOST): boolean {
    const far = this.at.distanceToSquared(focus);
    if (far > JUMP * JUMP) (share = MOST), (this.work = null);
    if (!this.work) {
      if (!this.stale && far < STEP * STEP) return false;
      this.work = this.choose(focus);
      if (share < MOST) return false;
    }
    const w = this.work, all = 2 * MOST, whole = w.next >= all;
    if (field) {
      for (let n = 0; n < share && w.next < all; w.next++) {
        const s = w.next % MOST, h = this.slots[s];
        if (h && (this.tone(h) === INDOORS) === w.next >= MOST) this.fill(w, s), n++;
      }
      // (what shows it has a frame of its own)
      if (w.next < all || (share < MOST && !whole)) return false;
      this.write(field, w);
    }
    this.list = w.list, this.halls = w.halls;
    this.work = null;
    return true;
  }

  /** the lamps nearest to the eye, each in its place of the table */
  private choose(focus: THREE.Vector3): Work {
    this.at.copy(focus);
    this.stale = false;
    const all: { d: number; t: Near; i: number }[] = [];
    for (const t of this.stream.near.values()) {
      const l = t.data.lamps;
      for (let i = 0; i < l.length; i += LAMP) {
        if (this.day && l[i + 3] !== INDOORS) continue;
        const d = (t.x + l[i] - focus.x) ** 2 + (t.z + l[i + 2] - focus.z) ** 2;
        if (d < FAR * FAR) all.push({ d, t, i: i / LAMP });
      }
    }
    all.sort((a, b) => a.d - b.d);
    const near = all.slice(0, MOST), keep = new Set(near.map((l) => `${l.t.key}:${l.i}`));
    this.reach = near.length ? Math.sqrt(near[near.length - 1].d) : 0;
    for (const [key, s] of this.slotOf) if (!keep.has(key) || !this.stream.near.has(this.slots[s]!.t.key)) this.slotOf.delete(key), (this.slots[s] = null);
    const free: number[] = [], tiles = (this.shines = new Map<number, Float32Array | null>());
    if (this.finer) for (const t of this.stream.near.values()) tiles.set(at(t.x / TILE, t.z / TILE), t.data.shine);
    for (let s = MOST - 1; s >= 0; s--) if (!this.slots[s]) free.push(s);
    for (const { t, i } of near) {
      const key = `${t.key}:${i}`, l = t.data.lamps, known = this.slotOf.get(key), old = known === undefined ? null : this.slots[known]!;
      // (a tile that went and came again has other arrays; another tile's shops may have come)
      if (old?.t === t) {
        old.level = this.levelOf(t, l, i * LAMP, tiles);
        continue;
      }
      const s = known ?? free.pop()!;
      this.slotOf.set(key, s);
      this.slots[s] = { t, i, x: t.x + l[i * LAMP], y: l[i * LAMP + 1], z: t.z + l[i * LAMP + 2], level: this.levelOf(t, l, i * LAMP, tiles), drawn: false };
    }
    const list: FieldLamp[] = [], halls: FieldLamp[] = [];
    for (const h of this.slots) if (h) (this.tone(h) === INDOORS ? halls : list).push({ position: new THREE.Vector3(h.x, h.y, h.z), color: (this.tone(h) < 0.5 ? WARM : COOL).clone().multiplyScalar(this.power(h)) });
    this.grid.fill(0), this.weak.fill(65535);
    return { i0: Math.floor(focus.x / SIGHT) - SIZE / 2, j0: Math.floor(focus.z / SIGHT) - SIZE / 2, next: 0, under: false, used: [SIZE, SIZE, 0, 0], list, halls };
  }
  private tone(h: Held) {
    return h.t.data.lamps[h.i * LAMP + 3];
  }
  private power(h: Held) {
    return h.t.data.lamps[h.i * LAMP + 4] * h.level;
  }
  private levelOf(t: Near, l: Float32Array, o: number, tiles: Map<number, Float32Array | null>) {
    const i = Math.round(t.x / TILE), j = Math.round(t.z / TILE);
    return this.finer && l[o + 3] !== INDOORS ? lampLevel(l[o], l[o + 2], (a, b) => tiles.get(at(i + a, j + b))) : 1;
  }

  /** one lamp into the lists of the cells it lights */
  private fill(w: Work, s: number) {
    const h = this.slots[s]!, { i0, j0, used } = w, { grid, weak } = this, bits = h.t.data.sights, first = h.i * SIGHT_BYTES;
    const a = sightFrom(h.x) - i0, c = sightFrom(h.z) - j0, lack = lackOf(h.t.data.lamps[h.i * LAMP + 5]), less = dim(this.power(h)), last = this.most - 1, hall = this.tone(h) === INDOORS;
    (used[0] = Math.min(used[0], a)), (used[1] = Math.min(used[1], c)), (used[2] = Math.max(used[2], a + SIGHTS)), (used[3] = Math.max(used[3], c + SIGHTS));
    for (let j = 0; j < SIGHTS; j++) {
      const Y = c + j, dz = (Y + j0 + 0.5) * SIGHT - h.z;
      if (Y < 1 || Y >= SIZE - 1) continue;
      for (let i = 0; i < SIGHTS; i++) {
        const q = j * SIGHTS + i, X = a + i;
        if (!(bits[first + (q >> 3)] & (1 << (q & 7))) || X < 1 || X >= SIZE - 1) continue;
        const dx = (X + i0 + 0.5) * SIGHT - h.x, d = Math.sqrt(dx * dx + dz * dz);
        if (d > (hall ? HALL_REACH : LAMP_REACH)) continue;
        const v = Math.min(65534, lack[Math.round(d * 4)] + less), e = PLACES * (Y * SIZE + X), o = 4 * (Y * SIDE + X);
        let k = last;
        if (hall) {
          k = this.room(e, o, v);
          if (k < 0) continue;
          if (k >= 2 * FIELD_LAMPS) w.under = true;
        } else if (v >= weak[e + k]) continue;
        while (k > 0 && weak[e + k - 1] > v) (weak[e + k] = weak[e + k - 1]), (grid[o + slot(k)] = grid[o + slot(k - 1)]), k--;
        (weak[e + k] = v), (grid[o + slot(k)] = s + 1);
      }
    }
  }

  /**
   * A place for a tunnel's lamp in the list of a cell, which its road shares with the street over it (those lamps are in
   * already): behind them while there is one, else the weakest of the tunnel's goes, or of the street's as long as those
   * have more than half. −1: there are enough, all stronger. What stands behind the place moves up.
   */
  private room(e: number, o: number, v: number): number {
    const { grid, weak, most } = this, all = most + UNDER_LAMPS;
    let n = 0, own = 0, last = -1;
    for (; n < all; n++) {
      const id = grid[o + slot(n)];
      if (!id) break;
      if (this.tone(this.slots[id - 1]!) === INDOORS) own++, (last = n);
    }
    if (n < all && own < most) return n;
    let gone = last;
    if (own >= most || own >= all / 2) {
      if (v >= weak[e + last]) return -1;
    } else for (gone = n - 1; this.tone(this.slots[grid[o + slot(gone)] - 1]!) === INDOORS; ) gone--;
    for (; gone < n - 1; gone++) (weak[e + gone] = weak[e + gone + 1]), (grid[o + slot(gone)] = grid[o + slot(gone + 1)]);
    return n - 1;
  }

  /** the new grid, the table and the depth maps of the lamps that are new, straight into the light texture */
  private write(field: LampField, w: Work) {
    const { atlas } = field, { data } = atlas, { i0, j0 } = w, side = SIZE * SIGHT, table = TABLE_ROW * ROW * 4;
    data.fill(0, table, table + FIELD_TABLE * 4), data.fill(0, table + ROW * 4, table + ROW * 4 + FIELD_TABLE * 4);
    const put = (o: number, share: number) => {
      const v = Math.min(65535, Math.max(0, Math.round(share * 65535)));
      (data[o] = v >> 8), (data[o + 1] = v & 255);
    };
    for (let s = 0; s < MOST; s++) {
      const h = this.slots[s];
      if (!h) continue;
      const o = table + 4 * (s + 1), b = o + 4 * ROW;
      put(o, (h.x - i0 * SIGHT) / side), put(o + 2, (h.z - j0 * SIGHT) / side), put(b, (h.y - LOW) / RANGE);
      const tone = this.tone(h);
      (data[b + 2] = tone === INDOORS ? 128 : tone < 0.5 ? 0 : 255), (data[b + 3] = Math.round(255 * Math.min(1, this.power(h) / this.scale)));
    }
    // what the old one or the new one uses, from the first texel of its first cell to the second of its last
    const now = [Math.max(0, w.used[0]), Math.max(0, w.used[1]), Math.min(SIZE, w.used[2]), Math.min(SIZE, w.used[3])], both = [this.used, now].filter((r) => r[2] > r[0] && r[3] > r[1]);
    this.used = now;
    if (both.length) {
      const [x0, y0] = [0, 1].map((k) => Math.min(...both.map((r) => r[k]))), [x1, y1] = [2, 3].map((k) => Math.max(...both.map((r) => r[k])));
      // (few places have a tunnel under them: the third texels go by themselves)
      const third = w.under || this.under;
      for (let j = y0; j < y1; j++) data.set(this.grid.subarray(4 * (j * SIDE + x0), 4 * (j * SIDE + (third ? 2 : 1) * SIZE + x1)), 4 * ((CELLS_ROW + j) * ROW + x0));
      atlas.patch(x0, CELLS_ROW + y0, SIZE + x1 - x0, y1 - y0);
      if (third) atlas.patch(2 * SIZE + x0, CELLS_ROW + y0, x1 - x0, y1 - y0);
    }
    this.under = w.under;
    atlas.patch(0, TABLE_ROW, FIELD_TABLE, 2);
    if (atlas.lampShadows) for (let s = 0; s < MOST; s++) {
      const h = this.slots[s];
      if (!h || h.drawn) continue;
      h.drawn = true;
      const d = h.t.data.depths, k = s >> 2, X = (k % LAMP_ACROSS) * LAMP_TILE, Y = LAMP_ROW + Math.floor(k / LAMP_ACROSS) * LAMP_TILE;
      for (let j = 0; j < LAMP_TILE; j++) for (let i = 0, o = 4 * ((Y + j) * ROW + X) + (s & 3), q = h.i * DEPTHS + j * LAMP_TILE; i < LAMP_TILE; i++, o += 4, q++) data[o] = d ? d[q] : 255;
      atlas.patch(X, Y, LAMP_TILE, LAMP_TILE);
    }
    field.adopt(w.list, { x0: i0 * SIGHT, z0: j0 * SIGHT, cell: SIGHT, yBase: LOW, yRange: RANGE, warm: WARM, cool: COOL }, atlas.lampShadows, NEAR);
  }

  /** the texture may hold something else's lamps: the next layout is made from nothing, and at once */
  reset() {
    this.used = [0, 0, SIZE, SIZE];
    this.under = true;
    this.at.set(1e9, 0, 0);
    for (const h of this.slots) if (h) h.drawn = false;
  }
}
