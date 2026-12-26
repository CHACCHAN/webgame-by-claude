/**
 * The shops' rooms as `tools/blender/city/shop_pack.py` writes them (its head says what the words of a face are): the faces of all rooms one
 * after the other, those most often seen first in each. DOM-free.
 */
export const WORDS = 21;

export interface RoomFaces {
  /** by the room's number (`SHOP`, `HALL`): its first face and how many it has; how often each of the people in it is there (his faces are group 1, 2, …; `STAFF` is always there) */
  readonly rooms: ReadonlyMap<number, { name: string; first: number; count: number; size: readonly [number, number, number]; who: readonly number[] }>;
  readonly faces: Uint32Array<ArrayBuffer>;
}

/** the file: a line of JSON, then the faces word by word */
export function unpackRooms(bytes: Uint8Array): RoomFaces & { surfaces: string[] } {
  const end = bytes.indexOf(10) + 1, head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))) as { rooms: { name: string; cell: number; size: [number, number, number]; first: number; count: number; who: number[] }[]; surfaces: string[] };
  const words = new Uint32Array(bytes.buffer, bytes.byteOffset + end, (bytes.byteLength - end) >> 2), n = words.length / WORDS, faces = new Uint32Array(words.length);
  if (!Number.isInteger(n)) throw new Error('the rooms: another format');
  for (let w = 0; w < WORDS; w++) for (let i = 0, from = w * n, to = w; i < n; i++, to += WORDS) faces[to] = words[from + i];
  return { rooms: new Map(head.rooms.map((r) => [r.cell, r])), faces, surfaces: head.surfaces };
}
