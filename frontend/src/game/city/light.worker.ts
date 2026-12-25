// A worker that says how light travels through a tile's streets (`transport.ts`), for `TownLight`.
import type { LightAnswer, LightAsk } from './protocol';
import { transport, type LightFacts, type TransportAsk } from './transport';

const tiles = new Map<string, { facts: LightFacts; shade: Uint8Array }>();
let look: Pick<TransportAsk, 'sky' | 'key' | 'sun' | 'burn'>;

self.onmessage = (e: MessageEvent<LightAsk>) => {
  const m = e.data;
  if (m.job === 'tile') tiles.set(m.key, m);
  else if (m.job === 'shade') {
    const t = tiles.get(m.key);
    if (t) t.shade = m.shade;
  } else if (m.job === 'gone') tiles.delete(m.key);
  else if (m.job === 'look') look = m;
  else {
    const t0 = performance.now(), round = m.round.map((k) => (k ? (tiles.get(k) ?? null) : null));
    // (the tile itself went meanwhile)
    if (!round[4]) return void self.postMessage({ id: m.id, volume: new Uint32Array(0), lists: new Uint32Array(0), rects: new Uint32Array(0), ms: 0 } satisfies LightAnswer);
    const { volume, lists, rects } = transport({ ...look, facts: round.map((t) => t?.facts ?? null), shade: round.map((t) => t?.shade ?? null) });
    self.postMessage({ id: m.id, volume, lists, rects, ms: performance.now() - t0 } satisfies LightAnswer, { transfer: [volume.buffer, lists.buffer, rects.buffer] });
  }
};
