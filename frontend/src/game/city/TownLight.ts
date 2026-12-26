import type * as THREE from 'three';
import type { Renderer } from 'three/webgpu';
import { LightAtlas } from '../render/lightAtlas';
import { BY_NIGHT, TOWN_LIGHT, smearTable, townLight, townTexture } from '../render/townLight';
import { skyTable } from '../render/townSky';
import { Bystanders, STAND, type Standing } from './Bystanders';
import type { Near } from './CityStream';
import { PER, TILE } from './format';
import type { LightAnswer, LightAsk } from './protocol';
import { CELLS, LEVELS, RECT_WORDS, SKY_HIGH, SKY_WIDE } from './transport';

/** m from the eye to a tile's edge: nearer ones are lit (`townLight.frame`: what is shown of them ends a little before) */
const WITHIN = 192;
/** s: a tile's light comes in over the coarser one */
const FADE = 0.7;
/** bytes sent to the card in a frame while driving */
const A_FRAME = 200_000;
/** so far round the start (m) all is lit before the loading screen goes, or it has waited so long (ms) */
const FIRST = { near: 90, wait: 4000 };

/**
 * by day: how blue the sky's light in the streets is at most, blue over red of its sum. What is over it is taken out (a street's air and the
 * sunlit walls opposite whiten it): with the dome's own colour every road in the shade was navy, on photographs of streets it is grey, 0.95 to 1.2.
 */
const BLUE = 1.12, GREY = [1.03, 1, 0.95] as const;
/** the share of a light's colour (rgb) to give up for `GREY` so that it is no bluer than `BLUE` */
export function whiten([r, g, b]: readonly number[]): number {
  const over = b - BLUE * r, y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return over <= 0 ? 0 : over / (over + y * (BLUE * GREY[0] - GREY[2]));
}

/**
 * The sun's colour for what sunlit walls and pavements send back. The time of day's own (`PRESETS.dawn`) is that of a sun `LOW` over the
 * land, three times as red as blue. Over the town it stands 26 degrees up, through a little more than a third of that air, and is half
 * as red again as blue there: with the low sun's colour the shade before a brick house was rust on every wall and pavement. As bright as before.
 */
export function sunBack([r, g, b]: readonly number[], up: number): number[] {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b, most = Math.max(r, g, b);
  if (!(y > 0)) return [0, 0, 0];
  const less = Math.min(1, LOW / Math.max(LOW, up)), c = [r, g, b].map((v) => (v / most) ** less), k = y / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
  return c.map((v) => v * k);
}
/** the sine of the height it is meant for (`DAWN_SUN`) */
const LOW = 0.16;

/** how brightly things burn by day and by night (as `City.dress` draws them, 1 = as `shops.ts` says) */
export interface Burning {
  glass: number;
  sign: number;
  rooms: number;
  lamps: number;
}

interface Place {
  tile: Near;
  /** which light it was worked out under; −1: none yet */
  look: number;
  /** its houses' shade is on its way under another sun */
  waits: boolean;
  /** what has come and is not on the card yet, in pieces */
  parts: (() => number)[];
  share: number;
}
interface Card {
  backend: { device?: GPUDevice; get(o: unknown): { texture?: GPUTexture } };
  _textures: { updateTexture(t: THREE.Texture): void };
}

/**
 * The town's finer light (`transport.ts` works it out, `render/townLight.ts` reads it): which tiles have it, when their
 * light is worked out again, and the texture it lies in. Its workers have their own copy of what they need to know of
 * each tile (`LightFacts`), so that asking for one costs the page nothing.
 */
export class TownLight {
  private readonly workers: { worker: Worker; busy: number }[] = [];
  private readonly places = new Map<string, Place>();
  /** by a tile's slot in the texture: whose light lies there */
  private readonly slots: (Place | null)[] = new Array<Place | null>(16).fill(null);
  private readonly asked = new Map<number, { place: Place; look: number }>();
  private serial = 0;
  /** the light everything is to be worked out under; 0: not known yet */
  private look = 0;
  private table: Uint32Array | null = null;
  private wanted = 0;
  private last = 0;
  /** the light everything is worked out under, as the workers were told it: for a probe (`tools/city/light-proof.ts`) */
  told: LightAsk | null = null;
  private readonly stand = new Bystanders();
  /** whether people, vehicles and loose things stand in its light (for a pair of pictures) */
  shades = true;
  readonly stats = { jobs: 0, ms: 0, worst: 0, sent: 0 };

  /** `coming`: whether a tile that is not there is still to come */
  constructor(private readonly coming: (key: string) => boolean) {
    const cores = navigator.hardwareConcurrency || 4;
    for (let k = 0; k < (cores >= 8 ? 2 : 1); k++) {
      const worker = new Worker(new URL('./light.worker.ts', import.meta.url), { type: 'module' }), w = { worker, busy: 0 };
      worker.onmessage = (e: MessageEvent<LightAnswer>) => (w.busy--, this.take(e.data));
      this.workers.push(w);
    }
    void smearTable().then((t) => (this.table = t));
    townLight.tiles.elements.fill(0);
    townLight.on = 1;
  }

  private tell(m: LightAsk) {
    for (const { worker } of this.workers) worker.postMessage(m);
  }

  add(tile: Near) {
    const { facts, light } = tile.data;
    if (!facts) return;
    this.tell({ job: 'tile', key: tile.key, facts, shade: light.shade });
    tile.data.facts = null;
    this.places.set(tile.key, { tile, look: -1, waits: false, parts: [], share: 0 });
  }
  drop(tile: Near) {
    const p = this.places.get(tile.key);
    if (!p) return;
    this.tell({ job: 'gone', key: tile.key });
    this.places.delete(tile.key);
    for (const [i, s] of this.slots.entries()) if (s === p) this.free(i);
  }
  /** its houses' shade under another sun */
  shade(tile: Near) {
    const p = this.places.get(tile.key);
    if (!p) return;
    this.tell({ job: 'shade', key: tile.key, shade: tile.data.light.shade });
    p.waits = false;
  }

  /**
   * Another light: the sky as it is drawn now (with the hemisphere light, which is part of it), the sun and what burns.
   * The light that was there goes at once, the new one comes tile by tile. `sun`: as it comes back from what it lights (`sunBack`). `open`: how much of its light the sky gives
   * the streets (the picture of it stays). `turned`: the sun stands elsewhere, the
   * tiles' shade is asked for again.
   */
  async dress(hemi: THREE.HemisphereLight, key: THREE.Vector3, sun: readonly number[], burn: Burning, open: number, turned: boolean) {
    const mine = ++this.wanted, renderer = LightAtlas.renderer?.() as Renderer | undefined;
    if (!renderer) return;
    for (const p of this.places.values()) p.waits ||= turned;
    this.look = 0;
    const sky = await skyTable(renderer, SKY_WIDE, SKY_HIGH), { color: c, intensity: i } = hemi;
    if (mine !== this.wanted) return;
    // (by day the sky's light in a street comes through the town's own haze: whiter than the open sky overhead. With the dome's
    // colour as it is every road in the shade was navy; on photographs of streets it is grey, blue over red about 1 there)
    const wide = SKY_WIDE * SKY_HIGH, light = [c.r, c.g, c.b].map((v, n) => (v * i) / Math.PI + sky.reduce((s, x, k) => (k % 3 === n ? s + x : s), 0) / wide);
    const haze = sun.some((v) => v > 0) ? whiten(light) : 0;
    for (let k = 0; k < sky.length; k += 3) {
      const [r, g, b] = [c.r, c.g, c.b].map((v, n) => open * (sky[k + n] + (v * i) / Math.PI)), grey = haze * (0.2126 * r + 0.7152 * g + 0.0722 * b);
      (sky[k] = r * (1 - haze) + GREY[0] * grey), (sky[k + 1] = g * (1 - haze) + GREY[1] * grey), (sky[k + 2] = b * (1 - haze) + GREY[2] * grey);
    }
    this.tell((this.told = { job: 'look', sky, key: key.toArray(), sun, burn }));
    this.look = mine;
    // (beside a day's light a shop's or a sign's counts a few metres before it)
    const day = sun.some((v) => v > 0);
    townLight.least = day ? 0.05 : 0.012;
    if (day) townLight.white.setScalar(1);
    else townLight.white.copy(BY_NIGHT);
  }

  /** Behind a loading screen: ends when the light round the start is there. */
  async first(eye: THREE.Vector3) {
    for (const end = performance.now() + FIRST.wait; performance.now() < end && !this.lit(eye.x, eye.z, FIRST.near); ) {
      this.update(eye, this.last, true);
      await new Promise((r) => setTimeout(r, 30));
    }
  }
  /** whether all that is to be lit within `r` of a place is */
  lit(x: number, z: number, r: number) {
    for (const p of this.places.values()) if (distance(p.tile, x, z) < r && (p.look !== this.look || p.parts.length)) return false;
    return this.look > 0 && !!this.table && !this.table.length;
  }

  /** Per frame. `rush`: behind a loading screen, all that has come at once */
  update(eye: THREE.Vector3, time: number, rush = false) {
    townLight.frame.x = eye.x, townLight.frame.y = eye.z;
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    let left = rush ? Infinity : A_FRAME;
    if (this.table?.length && this.card()) (left -= this.send(this.table, TOWN_LIGHT.rects, TOWN_LIGHT.table, 64, 64)), (this.table = new Uint32Array(0));
    for (const [i, p] of this.slots.entries()) {
      if (!p) continue;
      while (p.parts.length && left > 0) left -= p.parts.shift()!();
      // (no longer the light there is: out at once, not faded, for by day the night's light is wrong)
      const there = p.look === this.look && !p.waits && !p.parts.length;
      p.share = there ? (rush ? 1 : Math.min(1, p.share + dt / FADE)) : p.look === this.look ? p.share : 0;
      townLight.tiles.elements[slotAt(i)] = p.share;
    }
    if (!this.look) return;
    // the next one: the nearest that has none, when all round it are there
    for (const w of this.workers) {
      if (w.busy >= 1) continue;
      let best: Place | null = null, least = WITHIN;
      for (const p of this.places.values()) {
        if (p.look === this.look || p.waits) continue;
        const d = distance(p.tile, eye.x, eye.z);
        if (d < least && this.round(p.tile)) (best = p), (least = d);
      }
      if (!best) return;
      const id = ++this.serial;
      (best.look = this.look), w.busy++;
      this.asked.set(id, { place: best, look: this.look });
      w.worker.postMessage({ job: 'light', id, round: this.round(best.tile)! } satisfies LightAsk);
    }
  }

  private stoodAt = 0;
  /**
   * When everybody is where the picture has him: who throws a shade in the light of the fronts. Asked per frame, worked out
   * at most fifty times a second (every other frame at sixty: a step at a walk is 5 cm, and the shades are soft).
   */
  stood(eye: THREE.Vector3, ground: (x: number, z: number) => number | null, ...[walkers, cars, players, things]: Standing) {
    const now = performance.now();
    if (!this.look || now - this.stoodAt < 20) return;
    this.stoodAt = now;
    if (this.shades) this.stand.update(eye, ground, walkers, cars, players, things);
    else this.stand.update(eye, ground, [], [], []);
    this.send(this.stand.grid, TOWN_LIGHT.stand, TOWN_LIGHT.table, (STAND.side * STAND.words) / 4, STAND.side);
  }

  /** the tiles about one, or null while one of them is still to come (or its shade is) */
  private round(t: Near): (string | null)[] | null {
    const out: (string | null)[] = [], i = Math.round(t.x / TILE), j = Math.round(t.z / TILE);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const key = keyOf(i + a, j + b), p = this.places.get(key);
      if (!p && this.coming(key)) return null;
      if (p?.waits) return null;
      out.push(p ? key : null);
    }
    return out;
  }

  private take(answer: LightAnswer) {
    const job = this.asked.get(answer.id);
    this.asked.delete(answer.id);
    this.stats.jobs++, (this.stats.ms += answer.ms), (this.stats.worst = Math.max(this.stats.worst, answer.ms));
    // (the light has changed meanwhile, or the tile is gone)
    if (!job || job.look !== this.look || !answer.volume.length || this.places.get(job.place.tile.key) !== job.place) return;
    const { place } = job, x = Math.round(place.tile.x / TILE) & 3, z = Math.round(place.tile.z / TILE) & 3, slot = z * 4 + x;
    if (this.slots[slot] !== place) this.free(slot);
    this.slots[slot] = place;
    const { volume, lists, rects } = answer, n = CELLS * CELLS * 4;
    place.parts = [];
    for (let k = 0; k < LEVELS; k++) place.parts.push(() => this.send(volume.subarray(k * n, (k + 1) * n), (k & 3) * 256 + x * CELLS, (k >> 2) * 256 + z * CELLS, CELLS, CELLS));
    for (let h = 0; h < 2; h++) place.parts.push(() => this.send(lists.subarray(h * 2 * n, (h + 1) * 2 * n), x * 2 * CELLS, TOWN_LIGHT.lists + (2 * z + h) * CELLS, 2 * CELLS, CELLS));
    // (whole rows of 512 rectangles)
    const rows = Math.ceil(rects.length / (512 * RECT_WORDS));
    if (rows) place.parts.push(() => {
      const whole = new Uint32Array(rows * 512 * RECT_WORDS);
      whole.set(rects);
      return this.send(whole, TOWN_LIGHT.rects, TOWN_LIGHT.rects + slot * 4, 512, rows);
    });
  }

  private free(slot: number) {
    const p = this.slots[slot];
    if (p) (p.look = -1), (p.parts = []), (p.share = 0);
    this.slots[slot] = null;
    townLight.tiles.elements[slotAt(slot)] = 0;
  }

  /** the texture on the card, made if it is not yet */
  private card(): { device: GPUDevice; texture: GPUTexture } | null {
    const r = LightAtlas.renderer?.() as unknown as Card | undefined, t = townTexture();
    if (!r?.backend.device) return null;
    if (!r.backend.get(t).texture) r._textures.updateTexture(t);
    const texture = r.backend.get(t).texture;
    return texture ? { device: r.backend.device, texture } : null;
  }
  private send(words: Uint32Array, x: number, y: number, w: number, h: number): number {
    const card = words.length ? this.card() : null;
    if (!card) return 0;
    card.device.queue.writeTexture({ texture: card.texture, origin: { x, y } }, words as Uint32Array<ArrayBuffer>, { bytesPerRow: w * 16, rowsPerImage: h }, { width: w, height: h });
    this.stats.sent += words.byteLength;
    return words.byteLength;
  }

  dispose() {
    for (const { worker } of this.workers) worker.terminate();
    townLight.on = 0;
    townLight.tiles.elements.fill(0);
    this.wanted++;
  }
}

/** by its slot (z & 3) · 4 + (x & 3) the number of a matrix that the shader reads as [x & 3][z & 3] */
const slotAt = (slot: number) => 4 * (slot & 3) + (slot >> 2);
const distance = (t: Near, x: number, z: number) => Math.hypot(Math.max(t.x - x, 0, x - t.x - TILE), Math.max(t.z - z, 0, z - t.z - TILE));
/** a tile's key by where it lies in the whole town (`CityStream`) */
const keyOf = (i: number, j: number) => {
  const si = Math.floor(i / PER), sj = Math.floor(j / PER);
  return `${si}_${sj}_${(j - sj * PER) * PER + i - si * PER}`;
};
