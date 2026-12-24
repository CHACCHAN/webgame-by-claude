import * as THREE from 'three';
import { FIELD_LAMPS, TOWN_LAMPS, TOWN_SIZE as SIZE, lampOnGround, type FieldLamp, type LampField } from '../render/lampField';
import { LAMP_REACH } from '../render/lampFacts';
import { CELLS_ROW, FIELD_TABLE, LAMP_ACROSS, LAMP_ROW, LAMP_TILE, TABLE_ROW } from '../render/lightAtlas';
import type { CityStream, Near } from './CityStream';
import { DEPTHS, SIGHT, SIGHTS, SIGHT_BYTES, sightFrom } from './light';
import { LAMP } from './street';

/** how many lamps the field's table holds */
const MOST = 255;
/** laid out anew once the eye has gone this far (m) */
const STEP = 18;
// (the ward's lamps are LEDs: neutral white over the streets, warm white on the low lamps of lanes and parks)
const WARM = new THREE.Color('#ffd9ae'), COOL = new THREE.Color('#f6f3ff');
/** a pole a metre from its own lamp is lit as if it stood here (m) */
const NEAR = 2.8;
/** the heights the table can say (m over the sea) */
const LOW = -20, RANGE = 140, ROW = 768;
/** a lamp further off than this (m) would light cells outside the grid */
const FAR = (SIZE / 2 - 2) * SIGHT - LAMP_REACH;
/** where a cell's k-th lamp stands (bytes from the cell's texel) */
const slot = (k: number) => (k < FIELD_LAMPS ? k : 4 * SIZE + k - FIELD_LAMPS);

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
const dim = (level: number) => Math.round(-2600 * Math.log(Math.max(0.01, Math.min(1, level))));

interface Held {
  t: Near;
  i: number;
  x: number;
  y: number;
  z: number;
}

/**
 * The street lamps that light something: the field (`render/lampField.ts`) holds 255 at a time, a town has thousands,
 * so it is given the ones round the player, again and again while they drive. What is further off than those shows its
 * light by itself (`FACADE.street`). A lamp keeps its place in the table (and with it its depth map) as long as it is
 * one of them; a cell of the grid (4 m) lists the ones that light it most, of those it can see past the houses.
 */
export class CityLamps {
  list: FieldLamp[] = [];
  private readonly at = new THREE.Vector3(1e9, 0, 0);
  private stale = true;
  /** the furthest lamp that is lit (m) */
  reach = 0;
  private readonly slots: (Held | null)[] = Array(MOST).fill(null);
  private readonly slotOf = new Map<string, number>();
  /** per cell and place in its list: how little that lamp gives it */
  private readonly weak = new Uint16Array(SIZE * SIZE * TOWN_LAMPS);
  /** the cells written last: x0, y0, x1, y1 */
  private used = [0, 0, 0, 0];

  /** `most`: lamps a cell lists (four fill its first texel, and the shader's walk ends there) */
  constructor(private readonly stream: CityStream, private readonly most = TOWN_LAMPS) {}

  /** tiles have come or gone */
  changed() {
    this.stale = true;
  }

  /** true when the list is a new one (it is shown then) */
  update(focus: THREE.Vector3, field: LampField | null): boolean {
    if (!this.stale && this.at.distanceToSquared(focus) < STEP * STEP) return false;
    this.at.copy(focus);
    this.stale = false;
    const all: { d: number; t: Near; i: number }[] = [];
    for (const t of this.stream.near.values()) {
      const l = t.data.lamps;
      for (let i = 0; i < l.length; i += LAMP) {
        const d = (t.x + l[i] - focus.x) ** 2 + (t.z + l[i + 2] - focus.z) ** 2;
        if (d < FAR * FAR) all.push({ d, t, i: i / LAMP });
      }
    }
    all.sort((a, b) => a.d - b.d);
    const near = all.slice(0, MOST), keep = new Set(near.map((l) => `${l.t.key}:${l.i}`));
    this.reach = near.length ? Math.sqrt(near[near.length - 1].d) : 0;
    for (const [key, s] of this.slotOf) if (!keep.has(key) || !this.stream.near.has(this.slots[s]!.t.key)) this.slotOf.delete(key), (this.slots[s] = null);
    const free: number[] = [];
    for (let s = MOST - 1; s >= 0; s--) if (!this.slots[s]) free.push(s);
    const fresh: number[] = [];
    for (const { t, i } of near) {
      const key = `${t.key}:${i}`, l = t.data.lamps, known = this.slotOf.get(key);
      // (a tile that went and came again has other arrays)
      if (known !== undefined && this.slots[known]!.t === t) continue;
      const s = known ?? free.pop()!;
      this.slotOf.set(key, s);
      this.slots[s] = { t, i, x: t.x + l[i * LAMP], y: l[i * LAMP + 1], z: t.z + l[i * LAMP + 2] };
      fresh.push(s);
    }
    this.list = [];
    for (const h of this.slots) if (h) this.list.push({ position: new THREE.Vector3(h.x, h.y, h.z), color: (this.tone(h) < 0.5 ? WARM : COOL).clone().multiplyScalar(h.t.data.lamps[h.i * LAMP + 4]) });
    if (field) this.write(field, focus, fresh);
    return true;
  }
  private tone(h: Held) {
    return h.t.data.lamps[h.i * LAMP + 3];
  }

  /** the field's grid, table and depth maps, straight into the light texture */
  private write(field: LampField, focus: THREE.Vector3, fresh: readonly number[]) {
    const { atlas } = field, { data } = atlas, i0 = Math.floor(focus.x / SIGHT) - SIZE / 2, j0 = Math.floor(focus.z / SIGHT) - SIZE / 2, side = SIZE * SIGHT, { weak } = this;
    const cells = CELLS_ROW * ROW * 4, table = TABLE_ROW * ROW * 4, [ux0, uy0, ux1, uy1] = this.used;
    for (let j = uy0; j < uy1; j++) {
      for (const c of [0, SIZE]) data.fill(0, cells + 4 * (j * ROW + c + ux0), cells + 4 * (j * ROW + c + ux1));
      weak.fill(65535, TOWN_LAMPS * (j * SIZE + ux0), TOWN_LAMPS * (j * SIZE + ux1));
    }
    data.fill(0, table, table + FIELD_TABLE * 4), data.fill(0, table + ROW * 4, table + ROW * 4 + FIELD_TABLE * 4);
    let x0 = SIZE, y0 = SIZE, x1 = 0, y1 = 0;
    const put = (o: number, share: number) => {
      const v = Math.min(65535, Math.max(0, Math.round(share * 65535)));
      (data[o] = v >> 8), (data[o + 1] = v & 255);
    };
    for (let s = 0; s < MOST; s++) {
      const h = this.slots[s];
      if (!h) continue;
      const o = table + 4 * (s + 1), b = o + 4 * ROW;
      put(o, (h.x - i0 * SIGHT) / side), put(o + 2, (h.z - j0 * SIGHT) / side), put(b, (h.y - LOW) / RANGE);
      (data[b + 2] = this.tone(h) < 0.5 ? 0 : 255), (data[b + 3] = Math.round(255 * Math.min(1, h.t.data.lamps[h.i * LAMP + 4])));
      const a = sightFrom(h.x) - i0, c = sightFrom(h.z) - j0, bits = h.t.data.sights, first = h.i * SIGHT_BYTES, lack = lackOf(h.t.data.lamps[h.i * LAMP + 5]), less = dim(h.t.data.lamps[h.i * LAMP + 4]);
      (x0 = Math.min(x0, a)), (y0 = Math.min(y0, c)), (x1 = Math.max(x1, a + SIGHTS)), (y1 = Math.max(y1, c + SIGHTS));
      for (let j = 0; j < SIGHTS; j++) for (let i = 0; i < SIGHTS; i++) {
        const q = j * SIGHTS + i, X = a + i, Y = c + j;
        if (!(bits[first + (q >> 3)] & (1 << (q & 7))) || X < 1 || Y < 1 || X >= SIZE - 1 || Y >= SIZE - 1) continue;
        const d = Math.hypot((X + i0 + 0.5) * SIGHT - h.x, (Y + j0 + 0.5) * SIGHT - h.z);
        if (d > LAMP_REACH) continue;
        const v = lack[Math.round(d * 4)] + less, e = TOWN_LAMPS * (Y * SIZE + X), w = cells + 4 * (Y * ROW + X);
        let k = this.most - 1;
        if (v >= weak[e + k]) continue;
        while (k > 0 && weak[e + k - 1] > v) (weak[e + k] = weak[e + k - 1]), (data[w + slot(k)] = data[w + slot(k - 1)]), k--;
        (weak[e + k] = v), (data[w + slot(k)] = s + 1);
      }
    }
    (x0 = Math.max(0, x0)), (y0 = Math.max(0, y0)), (x1 = Math.min(SIZE, x1)), (y1 = Math.min(SIZE, y1));
    if (x1 <= x0 || y1 <= y0) x0 = y0 = x1 = y1 = 0;
    this.used = [x0, y0, x1, y1];
    const px0 = Math.min(x0, ux1 > ux0 ? ux0 : x0), py0 = Math.min(y0, uy1 > uy0 ? uy0 : y0), px1 = Math.max(x1, ux1), py1 = Math.max(y1, uy1);
    for (const c of [0, SIZE]) atlas.patch(c + px0, CELLS_ROW + py0, px1 - px0, py1 - py0);
    atlas.patch(0, TABLE_ROW, FIELD_TABLE, 2);
    if (atlas.lampShadows) for (const s of fresh) {
      const h = this.slots[s]!, d = h.t.data.depths, k = s >> 2, X = (k % LAMP_ACROSS) * LAMP_TILE, Y = LAMP_ROW + Math.floor(k / LAMP_ACROSS) * LAMP_TILE;
      for (let j = 0; j < LAMP_TILE; j++) for (let i = 0, o = 4 * ((Y + j) * ROW + X) + (s & 3), q = h.i * DEPTHS + j * LAMP_TILE; i < LAMP_TILE; i++, o += 4, q++) data[o] = d ? d[q] : 255;
      atlas.patch(X, Y, LAMP_TILE, LAMP_TILE);
    }
    field.adopt(this.list, { x0: i0 * SIGHT, z0: j0 * SIGHT, cell: SIGHT, yBase: LOW, yRange: RANGE, warm: WARM, cool: COOL }, atlas.lampShadows, NEAR);
  }
  /** a first layout starts from an empty grid */
  reset() {
    this.used = [0, 0, SIZE, SIZE];
  }
}
