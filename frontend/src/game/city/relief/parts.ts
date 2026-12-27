// The parts that stick out of the town's houses (`tools/blender/city/relief.py`), by name in the order of the model file, and
// how one that stands somewhere is written down: PUT whole numbers of 32 bits. Written by the city's workers (`relieve.ts`),
// read by the graphics card as they are (`ReliefView.ts`). DOM-free.
import { linear } from '../mesh';
import type { Plane } from '../shops';
import { GALLERY } from '../fronts';

/** the order of `ALL` in `relief.py`: a number a record keeps (the loader compares) */
export const PARTS = [
  'ac', 'ac2', 'bracket', 'duct', 'ductend', 'lagged', 'hood', 'vent', 'pipe', 'clamp', 'swan', 'shoe', 'meter', 'gas', 'pull', 'conduit', 'cables', 'grate', 'sillrail', 'ornate', 'rail', 'halfrail', 'glassrail', 'slatrail', 'screen', 'arm', 'pole',
  'wash1', 'wash2', 'wash3', 'futon', 'hatch', 'stairs', 'landing', 'tank', 'tankr', 'tower', 'vrf', 'cubicle', 'aerial', 'dish', 'rod', 'cell', 'mushroom', 'boxes', 'post', 'canopy', 'eaves', 'lamp', 'camera', 'gutter', 'tiles', 'ridge', 'hook', 'heater',
  'door1', 'door2', 'door3', 'bell', 'fence', 'gate', 'shed', 'case', 'shutters', 'sill', 'swing', 'shaft', 'tube',
  'iron', 'elbow', 'cowl', 'fan', 'bottles', 'hose', 'loops', 'bundle', 'tin', 'louvre', 'broom', 'closure',
] as const;
export type Part = (typeof PARTS)[number];
export const PART = Object.fromEntries(PARTS.map((p, i) => [p, i])) as Record<Part, number>;

/** what stands on the roofs and up whole houses: seen over the street as far as the near tiles go */
const FAR = new Set<number>((['tank', 'tankr', 'tower', 'vrf', 'cubicle', 'aerial', 'rod', 'cell', 'stairs', 'landing'] as const).map((p) => PART[p]));

/** how high over the street a small part is still worth its place (m): nobody comes nearer to it than that */
const HIGH: Partial<Record<Part, number>> = {};
for (const [y, list] of [[24, 'clamp shoe bell post camera arm cables conduit pull boxes loops tin bottles hose broom'], [36, 'sill vent ductend lagged bracket meter gas hatch lamp hook shaft tube fan bundle louvre'], [60, 'pipe duct ac wash1 wash2 wash3 pole hood grate case shutters eaves dish futon sillrail canopy screen']] as const) for (const p of list.split(' ')) HIGH[p as Part] = y;

/**
 * What rain, rust and soot leave on a wall: cells of the stains' picture, laid on a wall as a thin sheet that darkens it.
 * `drip`: runs under a sill or a slab; `rust`: under steel; `soot`: over and under a hood; `damp`: at a wall's foot;
 * `edge`: the dark where something meets the wall, all round it; `patch`: mortar of another day; `crack`; `algae`: green at
 * the foot of what never dries; `bills`: the glue of torn-off paper.
 */
export const STAIN = { drip: 192, drip2: 193, rust: 194, rust2: 195, soot: 196, damp: 197, edge: 198, under: 199, patch: 200, crack: 201, algae: 202, bills: 203 } as const;
/** rows of four cells its picture has (`relief-pictures.cjs`) */
export const STAIN_ROWS = 3;
/** a slot nobody uses */
export const NONE = 255;

/** numbers a record: x, y, z (m, as floats); part + turn; its size across and up; its size outwards + its lean; colour + dirt; its own beat + where the lamp over it is */
export const PUT = 8;
/** steps a unit of size has */
export const SCALE = 4096;

const TURN = 65536 / (2 * Math.PI);
export interface Put {
  /** sizes against the model's own, across, up, out of the wall */
  sx?: number;
  sy?: number;
  sz?: number;
  /** its own colour, '#rrggbb' or linear */
  tint?: string | readonly number[];
  /** how dirty it is over what its picture shows, 0 … 1 */
  dirt?: number;
  /** turned about the vertical beside the way the wall faces; leant about its own way out (rad) */
  turn?: number;
  lean?: number;
}

/** the share of the sky an upright face sees up to an edge that stands `t` times as high over it as it is away (`facade.ts` `recessed` works it out the same way) */
export const skyUnder = (t: number) => (t <= 0 ? 0 : (Math.atan(t) + t / (1 + t * t)) * (2 / Math.PI));
/** how high over its place the middle of an upright part is (m) */
const MIDDLE: Partial<Record<Part, number>> = { ac: 0.35, door3: 1, screen: 0.95, pipe: 0.5, lagged: 0.5, shaft: 1, heater: -0.3, gas: 0.2, wash1: -0.4, wash2: -0.4, wash3: -0.3 };

/** a gallery's lamps: one a bay of `bay` m, `level` 0 … 1 as bright as they come, all warm or all cold (`gallery` in `facade.ts` lights the wall by the same) */
export interface Lamps {
  bay: number;
  level: number;
  warm: boolean;
}
/** where such a lamp is from a part (m: along the wall, up, out of the wall), in the 22 bits over its beat; `ReliefView.ts` reads it */
const lampBits = ({ bay, level, warm }: Lamps, u: number, up: number, o: number) => {
  const whole = (v: number, n: number) => Math.min((1 << n) - 1, Math.max(0, Math.round(v))), along = Math.floor(u / bay) * bay + GALLERY.lamp - u;
  return ((1 << 10) | (+warm << 11) | (whole(level * 7, 3) << 12) | (whole((along + 4) * 8, 6) << 15) | (whole(up * 20, 6) << 21) | (whole((GALLERY.out - o + 0.9) * 20, 5) << 27)) >>> 0;
};

const size = (v: number) => Math.min(65535, Math.round(v * SCALE)), root = (v: number) => Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, v))));
const packed = (c: readonly number[]) => root(c[0]) | (root(c[1]) << 8) | (root(c[2]) << 16);
/** the colours told as words, packed: a tile asks for the same few thousands of times */
const known = new Map<string, number>();
function tinted(tint: string | readonly number[]): number {
  if (typeof tint !== 'string') return packed(tint);
  let c = known.get(tint);
  if (c === undefined) {
    if (known.size > 2000) known.clear();
    known.set(tint, (c = packed(linear(tint))));
  }
  return c;
}
/** the records of a tile, growing */
export class Relief {
  private a = new Uint32Array(1 << 14);
  private f = new Float32Array(this.a.buffer);
  n = 0;
  /** the balcony or gallery what comes next stands in, if it does: its floor and the board over it (m over the building's zero), how deep, how high its breast wall */
  recess: { floor: number; lid: number; deep: number; rim: number; lamps?: Lamps } | null = null;
  private covered = 0;
  private lit = 0;
  /** `x0`, `z0`: the tile's corner in the world (the records are the world's) */
  constructor(private readonly x0 = 0, private readonly z0 = 0) {}
  /** a part at a place (m, from the tile's corner), its front turned to `heading` (rad, 0 = +z) */
  put(part: number, x: number, y: number, z: number, heading: number, { sx = 1, sy = 1, sz = 1, tint = '#ffffff', dirt = 0, lean = 0 }: Put = {}) {
    if (!(sx > 0.004 && sy > 0.004 && sz > 0.004)) return;
    if ((this.n + 1) * PUT > this.a.length) {
      const b = new Uint32Array(this.a.length * 2);
      b.set(this.a), (this.a = b), (this.f = new Float32Array(b.buffer));
    }
    const o = this.n++ * PUT, { a, f } = this;
    (f[o] = x + this.x0), (f[o + 1] = y), (f[o + 2] = z + this.z0);
    a[o + 3] = part | (this.covered << 8) | ((Math.round(heading * TURN) & 65535) << 16);
    a[o + 4] = size(sx) | (size(sy) << 16);
    a[o + 5] = size(sz) | ((Math.round(lean * TURN) & 65535) << 16);
    a[o + 6] = tinted(tint) | (Math.round(255 * Math.min(1, dirt)) << 24);
    a[o + 7] = (((Math.imul(this.n, 0x9e3779b1) ^ Math.round(x * 100) ^ (Math.round(z * 100) << 8)) & 1023) | this.lit) >>> 0;
  }
  /** a part on a wall as one stands before it: `u` from its left end, `y` over the building's zero, `o` out of the wall */
  on(f: Plane, part: Part, u: number, y: number, o = 0, p: Put = {}) {
    if (y > (HIGH[part] ?? 160)) return;
    const q = this.recess;
    if (q) {
      const h = y + (MIDDLE[part] ?? 0.1) * (p.sy ?? 1) - q.floor, d = Math.max(q.deep - o, 0.08);
      this.covered = o > q.deep - 0.02 ? 0 : Math.round(255 * 0.72 * (1 - Math.min(1, Math.max(0, skyUnder((q.lid - q.floor - h) / d) - skyUnder((q.rim - h) / d)))));
      if (q.lamps && part !== 'tube') this.lit = lampBits(q.lamps, u, q.lid - y, o);
    }
    this.put(PART[part], f.x(u, o), f.zero + y, f.z(u, o), Math.atan2(f.nx, f.nz) + (p.turn ?? 0), p), (this.covered = this.lit = 0);
  }
  /** a stain on a wall: `u`, `y` its middle, `w` × `h` m */
  stain(f: Plane, kind: number, u: number, y: number, w: number, h: number, strength: number, o = 0) {
    if (y > 60) return;
    this.put(kind, f.x(u, o), f.zero + y, f.z(u, o), Math.atan2(f.nx, f.nz), { sx: w, sy: h, dirt: strength });
  }
  /** all of them, those seen from far off first; `afar`: how many those are */
  finish(): { relief: Uint32Array; afar: number } {
    const out = new Uint32Array(this.n * PUT), a = this.a.subarray(0, this.n * PUT);
    let afar = 0, k = 0;
    for (const far of [true, false]) {
      for (let o = 0; o < a.length; o += PUT) if (FAR.has(a[o + 3] & 255) === far) for (let j = 0, q = PUT * k++; j < PUT; j++) out[q + j] = a[o + j];
      if (far) afar = k;
    }
    return { relief: out, afar };
  }
}
