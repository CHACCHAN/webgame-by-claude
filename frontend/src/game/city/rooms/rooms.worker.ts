// Fetches the shops' rooms and painted pictures beside the page and makes of them what the card reads: `files.ts` asks, `shop_pack.py` wrote the rooms.
import { levels, type Level } from './blocks';
import { unpackRooms } from './unpack';

export interface Asked {
  /** '': pictures only */
  rooms: string;
  /** a picture each; `sheet`: squares one under the other, from one file after the next; `fine`: with what covers them, twice the size (BC7) */
  pictures: { urls: string[]; sheet: boolean; fine?: boolean }[];
}
export type Told = { error: string } | { rooms: ReturnType<typeof unpackRooms> | null; pictures: Level[][] };

const scope = self as unknown as { onmessage: ((e: MessageEvent<Asked>) => void) | null; postMessage(data: Told, transfer?: Transferable[]): void };
const got = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res;
};

async function make({ rooms, pictures }: Asked): Promise<Told> {
  const [raw, ...painted] = await Promise.all([rooms ? got(rooms).then((r) => r.arrayBuffer()) : null, ...pictures.map(async ({ urls, sheet, fine }) => {
    const from = await Promise.all(urls.map(async (url) => createImageBitmap(await (await got(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))), { width } = from[0], height = from.reduce((h, p) => h + p.height, 0);
    const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    let y = 0;
    for (const p of from) pen.drawImage(p, 0, y), (y += p.height), p.close();
    return levels(pen.getImageData(0, 0, width, height).data, width, height, sheet ? width : height, fine);
  })]);
  if (!raw) return { rooms: null, pictures: painted };
  let bytes = new Uint8Array(raw);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  return { rooms: unpackRooms(bytes), pictures: painted };
}
scope.onmessage = ({ data }) => void make(data).then(
  (told) => scope.postMessage(told, 'error' in told ? [] : [...(told.rooms ? [told.rooms.faces.buffer] : []), ...told.pictures.flat().map((l) => l.data.buffer)]),
  (e: unknown) => scope.postMessage({ error: String(e) }),
);
