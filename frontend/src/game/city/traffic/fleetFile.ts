// The town's own vehicles in one file (public/models/traffic/fleet.bin, gzipped; written by tools/traffic-fleet.ts from what
// tools/blender/fleet builds): what they are made of, each kind's corners and triangles from near and from a dozen metres on.
// Used by the game, the tool and the tests: no DOM here.

/** numbers a corner (16 bits each): x, y, z (÷ `PLACE` m), material · normal, share of the sky it sees · place in the atlas, m to the nearest shut line (÷ `SEAM`), node + 8 × dice */
export const STRIDE = 12, PLACE = 2500, SEAM = 0.02;
/** the dice by which a truck's haulier is chosen (one can tell it from afar too: `Wrap.looks`) */
export const HAULIER = 67.7;
export interface Look {
  c: [number, number, number];
  r: number;
  m: number;
  g: number;
  /** head, tail, brake, indicator */
  lamp: [number, number, number, number];
  /** by night, always, a taxi that is free */
  glow: [number, number, number];
  see: number;
  paint: number;
}
export interface Lod {
  corners: number;
  /** indices, the panes' last */
  indices: number;
  panes: number;
  /** bytes of each block in the file, one after the other */
  bytes: [corners: number, indices: number];
}
export interface FleetKind {
  id: string;
  wheel: { R: number; w: number; at: [number, number, number][] };
  /** x0, y0, z0, x1, y1, z1 */
  box: number[];
  /** where its lamps are, left and right: head, tail, indicators before and behind */
  glare: [number, number, number][];
  lods: Lod[];
}
export interface FleetHead {
  stamp: string;
  names: string[];
  looks: Look[];
  /** by a corner's dice: how far its next picture lies in the atlas (or, for clothes, in the list of materials), of how many, which salt, the first one */
  picks: [step: number, many: number, salt: number, first: number][];
  /** a white place in the atlas */
  white: [number, number];
  /** numbers a corner of the normal block: 4 for `STRIDE` 12 */
  kinds: FleetKind[];
}
export interface Decoder {
  decodeVertexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array): void;
  decodeIndexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array): void;
}
export interface Fleet {
  head: FleetHead;
  /** all corners of all kinds, `STRIDE` numbers each */
  corners: Int16Array;
  index: Uint32Array;
  /** by kind and level: the first index, how many, and how many of them (the last ones) are panes */
  ranges: { first: number; count: number; panes: number; corner: number; corners: number }[][];
}

export function packFleet(head: FleetHead, blocks: readonly Uint8Array[]): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(head)), start = 8 + ((text.length + 3) & ~3), out = new Uint8Array(start + blocks.reduce((s, b) => s + b.length, 0)), view = new DataView(out.buffer);
  view.setUint32(0, 0x31544c46, true), view.setUint32(4, text.length, true);
  out.set(text, 8);
  let at = start;
  for (const b of blocks) out.set(b, at), (at += b.length);
  return out;
}
export function readHead(b: Uint8Array): { head: FleetHead; start: number } {
  const view = new DataView(b.buffer, b.byteOffset), n = view.getUint32(4, true);
  if (view.getUint32(0, true) !== 0x31544c46) throw new Error('not a fleet file');
  return { head: JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))) as FleetHead, start: 8 + ((n + 3) & ~3) };
}
export function readFleet(b: Uint8Array, decoder: Decoder): Fleet {
  const { head, start } = readHead(b), lods = head.kinds.flatMap((k) => k.lods), corners = new Int16Array(STRIDE * lods.reduce((s, l) => s + l.corners, 0)), index = new Uint32Array(lods.reduce((s, l) => s + l.indices, 0));
  let at = start, corner = 0, first = 0;
  const ranges = head.kinds.map((k) => k.lods.map((l) => {
    const part = new Uint8Array(corners.buffer, corner * STRIDE * 2, l.corners * STRIDE * 2), ix = index.subarray(first, first + l.indices), r = { first, count: l.indices, panes: l.panes, corner, corners: l.corners };
    decoder.decodeVertexBuffer(part, l.corners, STRIDE * 2, b.subarray(at, (at += l.bytes[0])));
    decoder.decodeIndexBuffer(new Uint8Array(index.buffer, first * 4, l.indices * 4), l.indices, 4, b.subarray(at, (at += l.bytes[1])));
    for (let i = 0; i < ix.length; i++) ix[i] += corner;
    (corner += l.corners), (first += l.indices);
    return r;
  }));
  return { head, corners, index, ranges };
}
