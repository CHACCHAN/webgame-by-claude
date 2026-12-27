// Fetches the shops' rooms and painted pictures beside the page and makes of them what the card reads: `files.ts` asks, `shop_pack.py` wrote the rooms.
import { joinSheets, levels, type Level } from './blocks';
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
    const blobs = await Promise.all(urls.map(async (url) => (await got(url)).blob()));
    const pages: Level[][] = [];
    for (const blob of blobs) {
      const p = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      try {
        const { width, height } = p;
        if (width % 4 || height % 4 || (sheet && height % width)) throw new Error('the rooms: incomplete blocks or layers');
        const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
        pen.drawImage(p, 0, 0);
        pages.push(levels(pen.getImageData(0, 0, width, height).data, width, height, sheet ? width : height, fine));
      } finally {
        p.close();
      }
    }
    return joinSheets(pages);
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
