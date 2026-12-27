// The traffic from thirty metres on: one body for every kind of vehicle. A box of `LONG` × `HIGH` × `WIDE` squares is
// shrunk onto each model from outside, and what the rays met on the way (colour, paint, glass, lamps) is a small
// picture. All of them have the same corners in the same order, so a street of ten kinds is one draw call: the vertex
// looks its place up in a texture by the kind (`TrafficView.ts`). Made by `tools/traffic-wrap.ts` from the models in
// public/models/traffic; it also throws the shadows, and with every fourth corner it is the vehicle in the distance.
//
// Used by the game and by that tool: no DOM here.

/** squares of the box along the length, up a side, across */
export const LONG = 16, HIGH = 8, WIDE = 8;
/** texels of a kind's picture: the left side, the right side, the top (each `PX` × `PY`), front and back (half of that each) */
export const PX = 192, PY = 64;
/** kinds side by side in the picture; its right half holds paint, glass and lamps as red, green and blue */
export const COLUMNS = 4;
export const FACES = 5;

/** corners before each face, and all of them */
const long = (LONG + 1) * (HIGH + 1), across = (LONG + 1) * (WIDE + 1), end = (WIDE + 1) * (HIGH + 1);
export const FIRST = [0, long, 2 * long, 2 * long + across, 2 * long + across + end];
export const CORNERS = 2 * long + across + 2 * end;
/** squares of a face: u along it, v across */
export const size = (face: number): [number, number] => (face < 2 ? [LONG, HIGH] : face === 2 ? [LONG, WIDE] : [WIDE, HIGH]);
export const corner = (face: number, u: number, v: number) => FIRST[face] + v * (size(face)[0] + 1) + u;

/**
 * Where a place on a face (u, v 0 … 1) lies on the box round a vehicle (half width w, height h, from z0 to z1): x (+ =
 * left), y, z. u goes from the back to the front on the sides and the top, from the left to the right on front and back;
 * v upwards, on the top from the left to the right.
 */
export function onBox(face: number, u: number, v: number, b: { w: number; h: number; z0: number; z1: number }): [number, number, number] {
  const z = b.z0 + (b.z1 - b.z0) * u;
  if (face === 0) return [b.w, b.h * v, z];
  if (face === 1) return [-b.w, b.h * v, z];
  if (face === 2) return [b.w * (1 - 2 * v), b.h, z];
  return [b.w * (1 - 2 * u), b.h * v, face === 3 ? b.z1 : b.z0];
}

/** the texel a place on a face has in its kind's picture (from its corner) */
export function texel(face: number, u: number, v: number): [number, number] {
  const wide = face < 3 ? PX : PX / 2, x = face === 4 ? PX / 2 : 0, y = Math.min(face, 3) * PY;
  return [x + 0.5 + u * (wide - 1), y + 0.5 + v * (PY - 1)];
}

/** the triangles, seen from outside; `step`: only every so many corners */
export function triangles(step = 1): Uint16Array {
  const out: number[] = [];
  for (let f = 0; f < FACES; f++) {
    const [n, m] = size(f), s = Math.min(step, n, m);
    for (let v = 0; v < m; v += s) for (let u = 0; u < n; u += s) {
      const a = corner(f, u, v), b = corner(f, u + s, v), c = corner(f, u + s, v + s), d = corner(f, u, v + s);
      // (seen from outside u and v run the other way round on the left, the top and the front than on the right and the back)
      if (f === 0 || f === 2 || f === 3) out.push(a, c, b, a, d, c);
      else out.push(a, b, c, a, c, d);
    }
  }
  return Uint16Array.from(out);
}

export interface Wrap {
  /** the kinds in their order in the picture */
  ids: string[];
  /** 6 × CORNERS a kind: x, y, z (mm), the normal (÷ 30000) */
  shape: Int16Array;
  /** kinds of which several can be told apart from afar (whose truck it is, by `HAULIER`): where the pictures of all but the first begin, and how many there are */
  looks: Record<string, [first: number, n: number]>;
}

export function packWrap(w: Wrap, stamp: string): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify({ ids: w.ids, stamp, looks: w.looks })), out = new Uint8Array(4 + ((head.length + 3) & ~3) + w.shape.byteLength);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4), out.set(new Uint8Array(w.shape.buffer, w.shape.byteOffset, w.shape.byteLength), 4 + ((head.length + 3) & ~3));
  return out;
}
export function readWrap(b: Uint8Array): Wrap & { stamp: string } {
  const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true), { ids, stamp, looks } = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as Pick<Wrap, 'ids'> & { stamp: string; looks?: Wrap['looks'] };
  const shape = new Int16Array(b.slice(4 + ((n + 3) & ~3)).buffer);
  if (shape.length !== ids.length * CORNERS * 6) throw new Error('the wrapped vehicles are of another version: run tools/traffic-wrap.ts');
  return { ids, stamp, shape, looks: looks ?? {} };
}
