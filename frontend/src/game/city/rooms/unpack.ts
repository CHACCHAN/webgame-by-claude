/**
 * The shops' rooms as `tools/blender/city/shop_pack.py` writes them (its head says how), made into what the card reads: `WORDS` whole
 * numbers of 32 bits a face:
 *   0–5    corners 0 … 3: x to the right, y into the room, z up as (m + 2) · 8192 (x: + 4), 16 bits each
 *   6–9    their places in the picture: u, v, 65535ths
 *   10–13  the light under the ceiling's lamps there, 14–17 that of what else shines: three mantissas and an exponent
 *   18     how much of a white sky before the window each corner sees, 255ths
 *   19     its colour, what its picture is
 *   20     the way it faces, its finish, its group
 * DOM-free.
 */
export const WORDS = 21;
/** a room's faces lie in so many parts, first those one sees most of */
export const THIRDS = 3;
const BYTES = 76;

export interface RoomFaces {
  /**
   * by the room's number (`SHOP`, `HALL`): its first face and how many it has; how often each of the people in it is there (his faces are group 1, 2, …;
   * `STAFF` is always there); first face and number of each of the sets of things that may stand at its window (their pieces: groups from `DISPLAY.group` on)
   */
  readonly rooms: ReadonlyMap<number, { name: string; first: number; count: number; size: readonly [number, number, number]; who: readonly number[]; sets: readonly (readonly [number, number])[] }>;
  readonly faces: Uint32Array<ArrayBuffer>;
}

/** how strong a light is and how red and blue against that (`shop_pack.py` `light`), as three mantissas and an exponent */
function light(strong: number, red: number, blue: number): number {
  if (!strong) return 0;
  const y = 2 ** ((strong - 215) / 14), r = (red / 80) ** 2 * 4.8 * y, b = (blue / 110) ** 2 * 13.9 * y, g = Math.max(0, (y - 0.2126 * r - 0.0722 * b) / 0.7152), e = Math.ceil(Math.log2(Math.max(r, g, b)) + 1e-6), k = 255 / 2 ** e;
  return (Math.round(r * k) | (Math.round(g * k) << 8) | (Math.round(b * k) << 16) | ((e + 128) << 24)) >>> 0;
}

/** the file: a line of JSON, then a byte of all faces after the other */
export function unpackRooms(bytes: Uint8Array): RoomFaces & { surfaces: string[] } {
  const end = bytes.indexOf(10) + 1, head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))) as { rooms: { name: string; cell: number; size: [number, number, number]; first: number; count: number; who: number[]; sets: [number, number][] }[]; surfaces: string[] };
  const n = (bytes.length - end) / BYTES, faces = new Uint32Array(n * WORDS);
  if (!Number.isInteger(n)) throw new Error('the rooms: another format');
  const col = (k: number) => end + k * n;
  /** numbers of two bytes: `per` a corner, from column `from` on, into the halves of the words from `word` on */
  const halves = (from: number, per: number, word: number) => {
    const was = new Int32Array(per), v = new Int32Array(per);
    for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) for (let k = 0; k < per; k++) {
      const h = c * per + k, at = col(from + 2 * h) + i, d = bytes[at] | (bytes[at + n] << 8);
      v[k] = ((c ? v[k] : was[k]) + d) & 65535;
      if (!c) was[k] = v[k];
      faces[i * WORDS + word + (h >> 1)] |= v[k] << (16 * (h & 1));
    }
  };
  halves(0, 3, 0), halves(24, 2, 6);
  const known = new Map<number, number>(), was = new Int32Array(6);
  for (let i = 0; i < n; i++) {
    const to = i * WORDS;
    for (let half = 0; half < 2; half++) for (let c = 0, a = 0, r = 0, b = 0; c < 4; c++) {
      const k = 4 * half + c, w = 3 * half;
      (a = ((c ? a : was[w]) + bytes[col(40 + k) + i]) & 255), (r = ((c ? r : was[w + 1]) + bytes[col(48 + k) + i]) & 255), (b = ((c ? b : was[w + 2]) + bytes[col(56 + k) + i]) & 255);
      if (!c) (was[w] = a), (was[w + 1] = r), (was[w + 2] = b);
      const id = a | (r << 8) | (b << 16);
      let word = known.get(id);
      if (word === undefined) known.set(id, (word = light(a, r, b)));
      faces[to + 10 + k] = word;
    }
  }
  for (let i = 0, first = 0; i < n; i++) {
    let v = 0, sky = 0;
    for (let c = 0; c < 4; c++) {
      v = ((c ? v : first) + bytes[col(64 + c) + i]) & 255;
      if (!c) first = v;
      sky |= Math.round((v * 255) / 31) << (8 * c);
    }
    faces[i * WORDS + 18] = sky;
    for (let k = 0; k < 8; k++) faces[i * WORDS + 19 + (k >> 2)] |= bytes[col(68 + k) + i] << (8 * (k & 3));
  }
  return { rooms: new Map(head.rooms.map((r) => [r.cell, r])), faces, surfaces: head.surfaces };
}
