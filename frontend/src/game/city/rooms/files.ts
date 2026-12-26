import * as THREE from 'three';
import { asset } from '../../../files';
import type { GameRenderer } from '../../render/RenderHost';
import { picture, surfaceSheet } from '../pictures';

/**
 * The shops' rooms as `tools/blender/city/shop_pack.py` writes them (its head says what the words of a face are): the faces of all rooms one
 * after the other, those most often seen first in each, and the painted pictures they share.
 */
export const WORDS = 21;

export interface RoomFiles {
  /** by the room's cell in `rooms.json`: its first face and how many it has */
  readonly rooms: ReadonlyMap<number, { name: string; first: number; count: number; size: readonly [number, number, number] }>;
  readonly faces: Uint32Array;
  readonly goods: THREE.Texture;
  readonly prints: THREE.Texture;
  /** what floors, walls and furniture are made of, a layer each, half as bright as it is on average */
  readonly surfaces: THREE.Texture;
}

/** the file: a line of JSON, then the faces word by word */
export function unpackRooms(bytes: Uint8Array): Pick<RoomFiles, 'rooms' | 'faces'> & { surfaces: string[] } {
  const end = bytes.indexOf(10) + 1, head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))) as { rooms: { name: string; cell: number; size: [number, number, number]; first: number; count: number }[]; surfaces: string[] };
  const words = new Uint32Array(bytes.buffer, bytes.byteOffset + end, (bytes.byteLength - end) >> 2), n = words.length / WORDS, faces = new Uint32Array(words.length);
  if (!Number.isInteger(n)) throw new Error('the rooms: another format');
  for (let w = 0; w < WORDS; w++) for (let i = 0, from = w * n, to = w; i < n; i++, to += WORDS) faces[to] = words[from + i];
  return { rooms: new Map(head.rooms.map((r) => [r.cell, r])), faces, surfaces: head.surfaces };
}

let held: Promise<RoomFiles | null> | null = null;
/** kept for the page's life; null where they cannot be had: the fronts then show the rooms' pictures from near, too */
export const roomFiles = (renderer: GameRenderer): Promise<RoomFiles | null> => (held ??= load(renderer).catch((e) => (console.warn('the rooms behind the shop windows:', e), null)));

async function load(renderer: GameRenderer): Promise<RoomFiles> {
  const url = (name: string) => asset(`/city/shops/${name}`);
  const [res, goods, prints, surfaces] = await Promise.all([fetch(url('rooms.bin.gz')), picture(url('goods.webp'), 8), picture(url('prints.webp'), 8), surfaceSheet(renderer, 'city-room-surfaces', url('surfaces.webp'), 4)]);
  if (!res.ok) throw new Error(`${res.url}: ${res.status}`);
  let bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const { rooms, faces } = unpackRooms(bytes);
  return { rooms, faces, goods, prints, surfaces };
}
