// Growing vertex streams for the city's workers, and the few shapes everything is put together from (DOM-free).

/** hash of whole numbers → 0 … 1, the same on every machine */
export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b) ^ Math.imul((c | 0) + 0x2545f491, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
/** a stream of numbers from one seed */
export class Dice {
  private k = 0;
  constructor(private readonly seed: number) {}
  next() {
    return hash(this.seed, ++this.k);
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }
  int(n: number) {
    return Math.min(n - 1, Math.floor(this.next() * n));
  }
  chance(p: number) {
    return this.next() < p;
  }
  pick<T>(l: readonly T[]): T {
    return l[this.int(l.length)];
  }
}

export class Floats {
  a: Float32Array;
  n = 0;
  constructor(size = 1 << 12) {
    this.a = new Float32Array(size);
  }
  private grow(k: number) {
    const b = new Float32Array(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a);
    this.a = b;
  }
  push3(x: number, y: number, z: number) {
    if (this.n + 3 > this.a.length) this.grow(3);
    this.a[this.n++] = x;
    this.a[this.n++] = y;
    this.a[this.n++] = z;
  }
  push4(x: number, y: number, z: number, w: number) {
    if (this.n + 4 > this.a.length) this.grow(4);
    this.a[this.n++] = x;
    this.a[this.n++] = y;
    this.a[this.n++] = z;
    this.a[this.n++] = w;
  }
  get out() {
    return this.a.slice(0, this.n);
  }
}
export class Ints {
  a: Uint32Array;
  n = 0;
  constructor(size = 1 << 12) {
    this.a = new Uint32Array(size);
  }
  push3(x: number, y: number, z: number) {
    if (this.n + 3 > this.a.length) {
      const b = new Uint32Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = x;
    this.a[this.n++] = y;
    this.a[this.n++] = z;
  }
  get out() {
    return this.a.slice(0, this.n);
  }
}

/** four small numbers a vertex */
export class Fours<T extends Uint8Array | Int8Array> {
  private a: T;
  n = 0;
  constructor(private readonly make: new (n: number) => T, size = 1 << 12) {
    this.a = new make(size);
  }
  push(x: number, y: number, z: number, w: number) {
    if (this.n + 4 > this.a.length) {
      const b = new this.make(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    const { a } = this;
    a[this.n++] = x;
    a[this.n++] = y;
    a[this.n++] = z;
    a[this.n++] = w;
  }
  get out(): T {
    return this.a.slice(0, this.n) as T;
  }
}

/** what a worker hands over: plain arrays by attribute name (`:4` marks how many numbers a vertex has) */
export interface Buffers {
  attributes: Record<string, { array: Float32Array | Uint8Array | Int8Array | Uint16Array; size: number; normalized?: boolean }>;
  index: Uint32Array | Uint16Array;
  /** The station stairwell is cut only in the rendered surface. Physics
   * keeps the original index and point order, including under the roof. */
  drawIndex?: Uint32Array | Uint16Array;
}
export const buffersOf = (b: Buffers): ArrayBufferLike[] => [
  ...Object.values(b.attributes).map((a) => a.array.buffer), b.index.buffer,
  ...(b.drawIndex ? [b.drawIndex.buffer] : []),
];
/** 16 bit indices where they reach */
export const small = (index: Uint32Array, vertices: number) => (vertices < 65536 ? Uint16Array.from(index) : index);

const root = (v: number) => Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, v))));

/**
 * Solid parts in one colour each: position, normal, colour, and what they are made of (`STUFF`): 20 bytes a vertex,
 * for there are half a million of them round the player. The colour is kept as the square root of its linear value
 * (`surfaces.ts` squares it again); a signal's lamp and a pole's shaft keep three numbers there instead (`furniture.ts`).
 */
export class Solids {
  readonly pos = new Floats();
  private readonly nor = new Fours(Int8Array);
  /** √r, √g, √b, stuff */
  private readonly look = new Fours(Uint8Array);
  readonly index = new Ints();
  /** `plain`: below quality ultra what is round has two thirds of its sides (a third of what stands in the streets are such triangles) */
  constructor(private readonly plain = false) {}
  sides(n: number) {
    return this.plain && n > 5 ? Math.max(5, Math.ceil(n * 0.65)) : n;
  }
  get count() {
    return this.pos.n / 3;
  }
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: Paint) {
    this.pos.push3(x, y, z);
    this.nor.push(Math.round(127 * nx), Math.round(127 * ny), Math.round(127 * nz), 0);
    if (c[3] === STUFF.signal || c[3] === STUFF.pole) this.look.push(c[0], c[1], c[2], c[3]);
    else this.look.push(root(c[0]), root(c[1]), root(c[2]), c[3]);
    return this.count - 1;
  }
  /** a flat face, its corners counter-clockwise seen from the front */
  quad(a: V3, b: V3, c: V3, d: V3, paint: Paint) {
    this.face(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2], paint);
  }
  /** the same from plain numbers: nearly everything in a tile is made here, so no arrays, and what the corners have in common is worked out once */
  private face(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number, paint: Paint) {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = dx - ax, vy = dy - ay, vz = dz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    (nx = Math.round((127 * nx) / l)), (ny = Math.round((127 * ny) / l)), (nz = Math.round((127 * nz) / l));
    const { pos, nor, look } = this, o = this.count, s = paint[3], own = s === STUFF.signal || s === STUFF.pole;
    const r = own ? paint[0] : root(paint[0]), g = own ? paint[1] : root(paint[1]), b = own ? paint[2] : root(paint[2]);
    pos.push3(ax, ay, az), pos.push3(bx, by, bz), pos.push3(cx, cy, cz), pos.push3(dx, dy, dz);
    for (let k = 0; k < 4; k++) nor.push(nx, ny, nz, 0), look.push(r, g, b, s);
    this.index.push3(o, o + 1, o + 2);
    this.index.push3(o, o + 2, o + 3);
  }
  tri(a: V3, b: V3, c: V3, paint: Paint) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    (nx /= l), (ny /= l), (nz /= l);
    const o = this.count;
    for (const p of [a, b, c]) this.vertex(p[0], p[1], p[2], nx, ny, nz, paint);
    this.index.push3(o, o + 1, o + 2);
  }
  /**
   * A box: its middle on the ground plane (x, z), from y0 to y1, `w` along the direction (dx, dz), `d` across it.
   * `faces`: which to draw (bit 0 +along, 1 −along, 2 left, 3 right, 4 top, 5 bottom).
   */
  box(x: number, z: number, y0: number, y1: number, w: number, d: number, dx: number, dz: number, paint: Paint, faces = 0b011111) {
    const ax = (dx * w) / 2, az = (dz * w) / 2, bx = (-dz * d) / 2, bz = (dx * d) / 2;
    // corners: a −along −across, b +along −across, c +along +across, d −along +across
    const xa = x - ax - bx, za = z - az - bz, xb = x + ax - bx, zb = z + az - bz, xc = x + ax + bx, zc = z + az + bz, xd = x - ax + bx, zd = z - az + bz;
    if (faces & 1) this.face(xc, y0, zc, xb, y0, zb, xb, y1, zb, xc, y1, zc, paint);
    if (faces & 2) this.face(xa, y0, za, xd, y0, zd, xd, y1, zd, xa, y1, za, paint);
    if (faces & 4) this.face(xb, y0, zb, xa, y0, za, xa, y1, za, xb, y1, zb, paint);
    if (faces & 8) this.face(xd, y0, zd, xc, y0, zc, xc, y1, zc, xd, y1, zd, paint);
    if (faces & 16) this.face(xd, y1, zd, xc, y1, zc, xb, y1, zb, xa, y1, za, paint);
    if (faces & 32) this.face(xa, y0, za, xb, y0, zb, xc, y0, zc, xd, y0, zd, paint);
  }
  /** an upright round thing of `n` sides */
  tube(x: number, z: number, y0: number, y1: number, r0: number, r1: number, n: number, paint: Paint, cap = true) {
    n = this.sides(n);
    const o = this.count, s = (r0 - r1) / Math.max(0.01, y1 - y0), l = Math.hypot(1, s);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
      this.vertex(x + c * r0, y0, z + q * r0, c / l, s / l, q / l, paint);
      this.vertex(x + c * r1, y1, z + q * r1, c / l, s / l, q / l, paint);
    }
    for (let i = 0; i < n; i++) {
      const k = o + 2 * i;
      this.index.push3(k, k + 1, k + 2);
      this.index.push3(k + 1, k + 3, k + 2);
    }
    if (!cap) return;
    const m = this.vertex(x, y1, z, 0, 1, 0, paint);
    const first = this.count;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.vertex(x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1, 0, 1, 0, paint);
    }
    for (let i = 0; i < n; i++) this.index.push3(m, first + i + 1, first + i);
  }
  buffers(): Buffers {
    const n = this.count;
    return { attributes: { position: { array: this.pos.out, size: 3 }, normal: { array: this.nor.out, size: 4, normalized: true }, look: { array: this.look.out, size: 4, normalized: true } }, index: small(this.index.out, n) };
  }
}
export type V3 = [number, number, number];

/** m: the radius of a wire whose number in the attribute `wire` is 1 */
export const WIRE = 0.064;
/** Overhead lines as ribbons that turn to the eye (`render/wireMaterial.ts`): two points for every place along one. */
export class Wires {
  readonly pos = new Floats();
  /** the line's direction, ± its radius */
  private readonly way = new Fours(Int8Array);
  private readonly index = new Ints();
  /** through these places, `r` m thick to either side */
  line(p: readonly V3[], r: number) {
    const n = p.length, w = Math.max(1, Math.round((127 * r) / WIRE));
    for (let i = 0; i < n; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], k = 127 / (Math.hypot(dx, dy, dz) || 1), o = this.pos.n / 3;
      for (const s of [-w, w]) this.pos.push3(p[i][0], p[i][1], p[i][2]), this.way.push(Math.round(dx * k), Math.round(dy * k), Math.round(dz * k), s);
      if (i) this.index.push3(o - 2, o, o + 1), this.index.push3(o + 1, o - 1, o - 2);
    }
  }
  buffers(): Buffers {
    return { attributes: { position: { array: this.pos.out, size: 3 }, wire: { array: this.way.out, size: 4, normalized: true } }, index: small(this.index.out, this.pos.n / 3) };
  }
}
/** linear r, g, b and the layer of STUFF */
export type Paint = [number, number, number, number];
/** the surfaces solid parts are made of */
export const STUFF = {
  concrete: 0, tile: 1, siding: 2, metal: 3, plaster: 4, roofTile: 5, membrane: 6, wood: 7, glass: 8, stone: 9, brick: 10, rust: 11,
  /** glossy paint on steel; leaves; a block wall; a wire net (cut out) */
  paint: 12, leaf: 13, block: 14, net: 15,
  /** what shines: a street lamp's lens, a lit board, a signal's lamp (colour: controller, phase, which lamp and the place on it: `furniture.ts`) */
  lamp: 16, board: 17, signal: 18,
  /** the outermost leaves of a hedge or a plant, a finger's width over it: cut out leaf by leaf (`outer`) */
  sprig: 19,
  /** a condenser's fan behind its wires, on a square (colour: the place on it, 0 … 1 each way) */
  fan: 20,
  /** a tunnel's lining (what stands in place of its colour: `tunnels.ts`); the pane of a light in there */
  lining: 21, tube: 22,
  /** roofs of cement slates, of coated steel sheets with ribs (`roofing.ts`) */
  slate: 23, seam: 24,
  /** in the street (`furnitureLook.ts`): a concrete pole (colour: height, a number, `SHAFT`), zinc on steel, paint on steel that has seen some years */
  pole: 25, galv: 26, worn: 27,
  /** a thin wooden bar before a window: gone where it is thinner than a pixel or so (`glazing.ts` `BARS`) */
  bars: 28,
} as const;
/** the paint of a plant's outermost leaves */
export const outer = (c: Paint): Paint => [c[0], c[1], c[2], STUFF.sprig];

/** '#rrggbb' → linear */
export const linear = (hex: string): [number, number, number] => {
  const v = parseInt(hex.slice(1), 16), f = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return [f((v >> 16) / 255), f(((v >> 8) & 255) / 255), f((v & 255) / 255)];
};
export const paint = (hex: string, stuff: number, shade = 1): Paint => {
  const c = linear(hex);
  return [c[0] * shade, c[1] * shade, c[2] * shade, stuff];
};

/** twice the signed area of a ring (x, z): > 0 = clockwise on the map, the way buildings run */
export const area2 = (r: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0, n = r.length; i < n; i += 2) {
    const j = (i + 2) % n;
    s += r[i] * r[j + 1] - r[j] * r[i + 1];
  }
  return s;
};

/** Cuts a simple ring (clockwise on the map) into triangles: indices into its points, clockwise too. */
export function ears(r: ArrayLike<number>): number[] {
  const n = r.length / 2, out: number[] = [];
  if (n < 3) return out;
  const left = Array.from({ length: n }, (_, i) => i);
  const cross = (a: number, b: number, c: number) => (r[2 * b] - r[2 * a]) * (r[2 * c + 1] - r[2 * a + 1]) - (r[2 * b + 1] - r[2 * a + 1]) * (r[2 * c] - r[2 * a]);
  let guard = n * n;
  while (left.length > 3 && guard-- > 0) {
    let best = -1, size = -Infinity;
    for (let i = 0; i < left.length; i++) {
      const a = left[(i + left.length - 1) % left.length], b = left[i], c = left[(i + 1) % left.length], s = cross(a, b, c);
      if (s <= 0) {
        if (s === 0) {
          best = i;
          size = Infinity;
          break;
        }
        continue;
      }
      let free = true;
      for (const p of left) {
        if (p === a || p === b || p === c) continue;
        if (cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0) {
          free = false;
          break;
        }
      }
      if (!free) continue;
      // (the ear with the best corners first: fewer splinters)
      const e = Math.hypot(r[2 * c] - r[2 * a], r[2 * c + 1] - r[2 * a + 1]), q = s / (e * e + 1);
      if (q > size) (size = q), (best = i);
    }
    if (best < 0) break;
    if (size !== Infinity) out.push(left[(best + left.length - 1) % left.length], left[best], left[(best + 1) % left.length]);
    left.splice(best, 1);
  }
  if (left.length === 3 && cross(left[0], left[1], left[2]) > 0) out.push(left[0], left[1], left[2]);
  return out;
}
