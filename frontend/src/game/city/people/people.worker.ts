// The worker of the town's people: fetches the sheets of the survey round the player, works out who is where a few
// seconds ahead of the clock (`schedule.ts`) and tells the page (`told.ts`). What it says about somebody is the same on
// every machine. It rests when the page has not said for a while where the player is.
import { decodeRoads, decodeSheet, type CityIndex, type Sheet } from '../format';
import { SHEET } from '../format';
import { LevelCrossings } from '../traffic/crossings';
import { Places } from './places';
import { Cast, Teller } from './schedule';
import type { Ask, Tick, Told } from './told';

/** ms of work at a time, and until it looks again when there is nothing to do; downloads at a time; sheets kept; s after the last word from the page it rests */
const SLICE = 40, LOOK = 150, LOADS = 3, KEPT = 24, PATIENCE = 3;

let open: Extract<Ask, { type: 'open' }> | null = null, teller: Teller | null = null, aim: Extract<Ask, { type: 'at' }> | null = null, since = 0, timer = 0, due = Infinity;
const there = new Set<string>(), sheets = new Map<string, Sheet | null>(), asked = new Set<string>(), wants: string[] = [];

const now = () => aim!.now + (performance.now() - since) / 1000;
/** m from the player to a sheet's middle (the longer of the two ways) */
const away = (name: string) => {
  const [i, j] = name.split('_').map(Number);
  return aim ? Math.max(Math.abs((i + 0.5) * SHEET - aim.x), Math.abs((j + 0.5) * SHEET - aim.z)) : 0;
};

async function bytes(file: string): Promise<Uint8Array> {
  const res = await fetch(`${open!.base}/${file}?v=${open!.stamp}`);
  if (!res.ok) throw new Error(`${res.url}: ${res.status}`);
  const b = new Uint8Array(await res.arrayBuffer());
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** whether a sheet and those round it are here; asks for those that are not */
function ready(i: number, j: number) {
  let all = true;
  for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
    const name = `${i + p}_${j + q}`;
    if (sheets.has(name)) continue;
    if (!there.has(name)) {
      sheets.set(name, null);
      continue;
    }
    all = false;
    if (!asked.has(name)) asked.add(name), wants.push(name);
  }
  if (!all) load();
  return all;
}
let loads = 0;
function load() {
  while (loads < LOADS && wants.length) {
    wants.sort((a, b) => away(b) - away(a));
    const name = wants.pop()!;
    loads++;
    bytes(`${name}.bin`).then(decodeSheet).then((s) => {
      sheets.set(name, s);
      // (the furthest go: a region keeps nothing of its sheets)
      const held = [...sheets].filter(([, q]) => q).map(([n]) => n).sort((a, b) => away(a) - away(b));
      while (held.length > KEPT) {
        const last = held.pop()!;
        sheets.delete(last), asked.delete(last);
      }
    }).catch(() => void setTimeout(() => asked.delete(name), 4000)).finally(() => (loads--, load(), wake(0)));
  }
}

function wake(ms: number) {
  const at = performance.now() + ms;
  if (at >= due) return;
  if (timer) clearTimeout(timer);
  (due = at), (timer = self.setTimeout(work, ms));
}
function work() {
  (timer = 0), (due = Infinity);
  if (!teller || !aim || performance.now() - since > 1000 * PATIENCE) return;
  const { serial } = aim, end = performance.now() + SLICE, ticks: Tick[] = [];
  let some: Tick | true | null = true;
  try {
    while (some && performance.now() < end) {
      some = teller.step(now());
      if (some && some !== true) ticks.push(some);
    }
  } catch (err) {
    // (nothing of the town depends on them: it goes on without)
    (teller = null), say({ type: 'failed', message: String(err) });
    return;
  }
  if (ticks.length) say({ type: 'ticks', serial, ticks });
  wake(some ? 0 : LOOK);
}
function say(m: Told) {
  self.postMessage(m, { transfer: m.type === 'ticks' ? (m.ticks.flatMap((t) => [t.ids.buffer, t.data.buffer]) as Transferable[]) : [] });
}

self.onmessage = async (e: MessageEvent<Ask>) => {
  const m = e.data;
  if (m.type === 'at') {
    (aim = m), (since = performance.now());
    teller?.at(m.x, m.z, m.now, m.serial, m.hour);
    wake(0);
    return;
  }
  open = m;
  try {
    const [index, roads] = await Promise.all([bytes('index.json').then((b) => JSON.parse(new TextDecoder().decode(b)) as CityIndex), bytes('roads.bin').then(decodeRoads)]);
    for (const s of index.sheets) there.add(s);
    teller = new Teller(new Cast(roads, new Places(index, roads), (i, j) => sheets.get(`${i}_${j}`) ?? null, m.crossings.length ? new LevelCrossings(m.crossings) : null), ready);
    if (aim) teller.at(aim.x, aim.z, aim.now, aim.serial, aim.hour), wake(0);
  } catch (err) {
    say({ type: 'failed', message: String(err) });
  }
};
