/**
 * The people's file (`public/models/people/people.bin`, made by `tools/blender/people/people.py`) as the drawing needs it.
 * Everybody is made of the same tubes (head, hair, trunk, sleeves, hands, trousers, skirt, shoes, bag …), so one list of
 * triangles a level draws any figure; which shape lies in a slot is a number of the person's look (`looks.ts`), and the
 * places of all shapes stand in one texture. No renderer here: `PeopleView.ts` makes textures and meshes of it.
 */

export const LEVELS = 4;
/** the slots a look fills, in the order of its texels; the two hands are the same shapes, left and right */
export const SLOTS = ['head', 'hair', 'top', 'hand_l', 'hand_r', 'bottom', 'skirt', 'shoes', 'bag', 'face', 'thing'] as const;
export type Slot = (typeof SLOTS)[number];
export type Sex = 'm' | 'w';
/** texels a row of the texture of places */
export const WIDE = 1024;
/** numbers a vertex: where its place stands (of shape 0), how far on the next shape's is, its slot, its side; its place on its square, the square's row */
export const STRIDE = 8;

interface Header {
  atlas: [number, number];
  step: number;
  clip: [number, number];
  body: number;
  arm: number;
  head: number;
  /** each a net of rows (`v`: where they lie on its square) and columns (`u`), a list a level; `pairs`: strips of two columns each, side by side */
  tubes: { name: string; slot: string; mirrored: boolean; pairs: boolean; flip: number; u: number[][]; v: number[][] }[];
  slots: string[];
  shapes: Record<string, string[]>;
  squares: Record<string, Record<string, [number, number, number, number]>[]>;
  figures: Record<Sex, { high: number; eye: number; grip: [number, number, number] }>;
  clips: { sex: Sex; name: string; stride: number; speed: number; at: number }[];
  overs: { sex: Sex; part: 'arm' | 'head'; name: string; at: number }[];
  over: Record<string, Over>;
  blocks: { name: string; type: string; at: number; count: number; of: number }[];
}

/** what a top does to what lies under it: the height of its hem (m; 0: tucked in), by how much each skirt is narrower under it, m a shoulder bag and a pack's straps are held further out */
export interface Over {
  hem: number;
  skirts: Record<string, number>;
  hip: number;
  pack: number;
}

export interface Clip {
  /** m a cycle takes one on (0: on the spot), and the speed it was made for */
  stride: number;
  speed: number;
  /** its first column in the texture of the clips */
  at: number;
}

export interface Figures {
  atlas: [number, number];
  /** every shape's vertices (two texels each), then the squares of the atlas: RGBA, `WIDE` a row */
  places: Float32Array;
  rows: number;
  /** per level the vertices (`STRIDE` numbers each, the last: 1 = the inner side of a strip of hair) and the triangles */
  levels: { vertices: Float32Array; index: Uint32Array }[];
  /** half floats, RGBA: a column a row of a bone's matrix, a row a frame (the first once more at the end) */
  clips: Uint16Array;
  columns: number;
  frames: number;
  /** columns from a clip's first to its left arm's; from a left arm's to the right one's; from a clip's first to its head's */
  arms: number;
  right: number;
  neck: number;
  clip(sex: Sex, name: string): Clip;
  /** the column of what an arm (both sides one after the other) or a head does whatever the legs do */
  over(sex: Sex, part: 'arm' | 'head', name: string): number;
  /** a shape's number in its slot (0 = nothing) */
  shape(slot: Slot, name: string): number;
  /** by the top's name (`people.py` `layers`) */
  layers: Record<string, Over>;
  figures: Header['figures'];
}

const store = (slot: string) => (slot === 'hand_l' || slot === 'hand_r' ? 'hand' : slot);

export function readFigures(bytes: Uint8Array): Figures {
  const long = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + long))) as Header, from = bytes.byteOffset + 4 + long;
  const raw = (name: string) => {
    const b = h.blocks.find((q) => q.name === name);
    if (!b) throw new Error(`people.bin: no ${name}`);
    const at = from + b.at, wide = b.type.endsWith('2') ? 2 : 1;
    // (the file may lie at any byte of its buffer)
    const q = (bytes.buffer as ArrayBuffer).slice(at, at + b.count * wide);
    if (b.type === 'i2') return new Int16Array(q);
    if (b.type === 'i1') return new Int8Array(q);
    if (b.type === 'u1') return new Uint8Array(q);
    if (b.type === 'u2' || b.type === 'f2') return new Uint16Array(q);
    throw new Error(`people.bin: ${name} of type ${b.type}`);
  };
  // ---- where everything lies: level by level, slot by slot, shape by shape (one more in front: nothing)
  const tubes = h.tubes, of = (slot: string) => tubes.filter((t) => t.slot === slot), size = (t: Header['tubes'][number], l: number) => t.v[l].length * t.u[l].length;
  const start: Record<string, number>[] = [], many: Record<string, number>[] = [];
  let total = 0;
  for (let l = 0; l < LEVELS; l++) {
    (start[l] = {}), (many[l] = {});
    for (const slot of h.slots) {
      const n = of(slot).reduce((s, t) => s + size(t, l), 0);
      (start[l][slot] = total), (many[l][slot] = n);
      total += n * (h.shapes[slot].length + 1);
    }
  }
  // the squares: per tube a row of as many texels as its slot has shapes (and nothing)
  const squareAt: Record<string, number> = {};
  let end = total * 2;
  for (const t of tubes) (squareAt[t.name] = end), (end += h.shapes[t.slot].length + 1);
  const rows = Math.ceil(end / WIDE), places = new Float32Array(rows * WIDE * 4);
  for (let l = 0; l < LEVELS; l++) {
    const p = raw(`place${l}`), n = raw(`normal${l}`), b = raw(`bones${l}`), c = raw(`class${l}`), w = raw(`share${l}`), all = p.length / 3;
    let i = 0;
    for (const slot of h.slots) for (let s = 1; s <= h.shapes[slot].length; s++) for (let k = 0; k < many[l][slot]; k++, i++) {
      const o = 8 * (start[l][slot] + s * many[l][slot] + k);
      for (let q = 0; q < 3; q++) places[o + q] = p[q * all + i] / h.step;
      places[o + 3] = b[i] + 32768 * c[i];
      (places[o + 4] = n[i] / 127), (places[o + 5] = n[all + i] / 127), (places[o + 6] = w[i] / 255), (places[o + 7] = w[all + i] / 255);
    }
    if (i !== all) throw new Error(`people.bin: level ${l} has ${all} vertices, not ${i}`);
  }
  for (const t of tubes) h.squares[t.slot].forEach((q, i) => q[t.name] && places.set(q[t.name], 4 * (squareAt[t.name] + i + 1)));
  // ---- one list of triangles a level
  const levels = Array.from({ length: LEVELS }, (_, l) => {
    const vertices: number[] = [], index: number[] = [];
    for (const [slotNo, slot] of SLOTS.entries()) {
      const name = store(slot);
      let inside = 0;
      for (const t of of(name)) {
        const n = size(t, l), sides = !t.mirrored ? [1] : slot === 'hand_l' ? [1] : slot === 'hand_r' ? [-1] : [1, -1], columns = t.u[l].length, rows = t.v[l].length;
        for (const side of sides) {
          const first = vertices.length / STRIDE;
          for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) vertices.push(start[l][name] + inside + r * columns + c, many[l][name], slotNo, side, t.u[l][c], t.v[l][r], squareAt[t.name], 0);
          for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < columns; c += t.pairs ? 2 : 1) {
            const a = first + r * columns + c, b = a + 1, d = a + columns, e = d + 1;
            if (t.flip * side > 0) index.push(a, b, e, a, e, d);
            else index.push(a, e, b, a, d, e);
          }
          // Hair that hangs is seen from inside as well, or one looks past a woman's neck through the back of her hair: the lower part of the
          // strips once more, turned over (points of their own: they look the other way, and lie behind the outer side for the shadow maps)
          const low = Math.floor(rows * 0.4);
          if (t.pairs && l < 2) for (let c = 0; c + 1 < columns; c += 2) for (let r = low; r < rows; r++) {
            const a = vertices.length / STRIDE, b = a + 1, d = a - 2, e = a - 1;
            for (const k of [c, c + 1]) vertices.push(start[l][name] + inside + r * columns + k, many[l][name], slotNo, side, t.u[l][k], t.v[l][r], squareAt[t.name], 1);
            if (r === low) continue;
            if (t.flip * side > 0) index.push(a, b, e, a, e, d);
            else index.push(a, e, b, a, d, e);
          }
        }
        inside += n;
      }
    }
    return { vertices: new Float32Array(vertices), index: new Uint32Array(index) };
  });
  const find = <T>(list: readonly T[], is: (q: T) => boolean, what: string) => {
    const q = list.find(is);
    if (!q) throw new Error(`people.bin: no ${what}`);
    return q;
  };
  return {
    atlas: h.atlas, places, rows, levels, clips: raw('clips') as Uint16Array, columns: h.clip[0], frames: h.clip[1], arms: 3 * h.body, right: 3 * h.arm, neck: 3 * (h.body + 2 * h.arm), layers: h.over, figures: h.figures,
    clip: (sex, name) => find(h.clips, (q) => q.sex === sex && q.name === name, `clip ${sex} ${name}`),
    over: (sex, part, name) => find(h.overs, (q) => q.sex === sex && q.part === part && q.name === name, `${part} ${sex} ${name}`).at,
    shape: (slot, name) => {
      const i = h.shapes[store(slot)].indexOf(name);
      if (i < 0) throw new Error(`people.bin: no ${slot} ${name}`);
      return i + 1;
    },
  };
}
