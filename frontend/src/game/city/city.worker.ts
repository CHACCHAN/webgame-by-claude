// A worker of the city: fetches sheets, keeps the last few unpacked and makes tiles and far sheets from them.
import { buildFar, buildNear } from './build';
import { decodeRoads, decodeSheet, decodeTops, type Roads, type Sheet, type Tops } from './format';
import { withStations } from './stations';
import { tileOf } from './ground';
import { tileShade } from './light';
import { buffersOf } from './mesh';
import { decodeParks, withParks, type Parks } from './parks';
import type { Answer, Ask, Hello } from './protocol';

let hello: Hello;
/** unpacked sheets, the one used longest ago first */
const sheets = new Map<string, Promise<Sheet>>();
const KEEP = 14;

/** a gzipped file's content (a server may already have unpacked it) */
export async function unpack(res: Response): Promise<Uint8Array> {
  if (!res.ok) throw new Error(`${res.url}: ${res.status}`);
  const b = new Uint8Array(await res.arrayBuffer());
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

function sheet(name: string) {
  let s = sheets.get(name);
  if (s) sheets.delete(name);
  else {
    s = fetch(`${hello.base}/${name}.bin?v=${hello.stamp}`).then(unpack).then(async (b) => withStations(withParks(decodeSheet(b), await parks())));
    // (a failed download is asked for again the next time)
    s.catch(() => sheets.delete(name));
  }
  sheets.set(name, s);
  if (sheets.size > KEEP) sheets.delete(sheets.keys().next().value!);
  return s;
}

const life = (town: number) => hello.life[town] ?? 0.3;

/** the roofs of the whole city, for the light in the streets; without them each sheet's own houses do (and the next one asks again) */
let tops: Promise<Tops | null> | null = null;
const roofs = () => (tops ??= fetch(`${hello.base}/tops.bin?v=${hello.stamp}`).then(unpack).then(decodeTops).catch(() => (tops = null)));
/** the town's streets, for the ground's lanes; without them it has none */
let streets: Promise<Roads | null> | null = null;
const roads = () => (streets ??= fetch(`${hello.base}/roads.bin?v=${hello.stamp}`).then(unpack).then(decodeRoads).catch(() => (streets = null)));

/** the ways through its parks; without them these are woods and lawns alone */
let walks: Promise<Parks | null> | null = null;
const parks = () => (walks ??= !hello.parks ? Promise.resolve(null) : fetch(`${hello.base}/parks.bin?v=${hello.parks}`).then(unpack).then(decodeParks).catch(() => (walks = null)));

self.onmessage = async (e: MessageEvent<Hello | Ask>) => {
  const m = e.data;
  if (m.job === 'hello') {
    hello = m;
    void roofs(), hello.floors && void roads();
    return;
  }
  const answer: Answer = { id: m.id, ms: 0 };
  let move: ArrayBufferLike[] = [];
  try {
    const s = await sheet(m.sheet), high = m.job === 'near' || m.job === 'shade' ? await roofs() : null, ways = m.job === 'near' && hello.floors ? { roads: await roads() } : undefined, t0 = performance.now();
    if (m.job === 'near') {
      const t = (answer.near = buildNear(s, m.k, life, { tops: high, key: hello.key, depths: hello.depths, finer: hello.finer }, hello.boards, hello.planted, hello.strewn, hello.relieved, ways));
      if (t) move = [t.ground, t.walls, t.solids, t.tall, t.little, t.wires].flatMap(buffersOf).concat([t.stops, t.kinds, t.raise, t.lamps, t.posts, t.feet, t.gates, t.things, t.sights, ...t.floors.map((f) => f.y), ...(t.depths ? [t.depths] : []), ...(t.fronts ? [t.fronts] : []), ...(t.loose ? [t.loose] : []), ...(t.relief ? [t.relief] : []), ...(t.facts ? Object.values(t.facts) : []), ...(t.shine ? [t.shine] : []), ...(t.nearness ? [t.nearness] : []), ...Object.values(t.light)].map((a) => a.buffer));
    } else if (m.job === 'shade') {
      const { tile, h } = tileOf(s, m.k);
      answer.shade = tile ? tileShade(s, m.k, h, high, hello.key) : null;
      if (answer.shade) move = [answer.shade.buffer];
    } else if (m.job === 'far') {
      const f = (answer.far = buildFar(s, life, hello.planted));
      move = [...buffersOf(f.ground), ...buffersOf(f.walls), ...buffersOf(f.solids), f.things.buffer, f.reds.buffer];
    } else answer.land = { y: s.y.slice() }, (move = [answer.land.y.buffer]);
    answer.ms = performance.now() - t0;
  } catch (err) {
    answer.error = String(err);
  }
  self.postMessage(answer, { transfer: [...new Set(move)] as Transferable[] });
};
