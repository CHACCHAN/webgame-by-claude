// What a full street scene of the free mode costs: 24 games without a browser on the Bun API and WebSocket relay (the
// throwaway stack of tools/roam-stack.ts). They all come in at the same moment (one world, 24 different seats), then
// drive in three ways, and for each the relay is measured: messages a second, the time from one game to another, the
// CPU the server uses. About a minute.
//
//   bun tools/roam-load.ts [key=value …]
//     clients=24 seconds=10    a 25th and further ones open another world
//     budget=3600              messages a second the rates are shared out from (net/roamRate.ts RELAY_BUDGET)
//     procs=4                  processes the games are spread over (one would be busy enough to blur the times)
//
//   crowd     everybody on a circle of 50 m across: nobody further than 60 m from all the others
//   streets   groups of four, a few hundred metres from each other
//   battles   the same places, every group racing (30 states a second each): the most that can be asked of it
//
//   in / out  states handed to WebSocket, and passed on by it, per second (all worlds)
//   delay     ms from a game's send to another game's receive: median / 95 % / 99 % / worst
//   cpu       of one core, the Bun server; `loop` = how late this tool's own timers were (99 %): what it adds to `delay`
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RELAY_BUDGET } from '../src/game/net/roamRate';
import type { NetTransport } from '../src/game/net/transport';
import type { CarId } from '../src/game/vehicle/carSpecs';
import { now, quantile, RoamClient, sleep, startStack, until, type Stack, type Way } from './roam-stack';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const CLIENTS = Number(args.clients ?? 24), SECONDS = Number(args.seconds ?? 10), PROCS = Math.min(CLIENTS, Number(args.procs ?? 4));
const BUDGET = Number(args.budget ?? RELAY_BUDGET);
const CARS: CarId[] = ['hayate', 'shiden', 'raijin', 'r34', 'su7', 'nsr250r', 'e231', 'type10'];
type Scene = 'crowd' | 'streets' | 'battles';

/** Everybody on a circle of `r` metres round (cx, cz), at `v` m/s. */
const circle = (cx: number, cz: number, r: number, v: number, phase: number): Way => (t) => {
  const a = phase + (t / 1000) * (v / r);
  return { x: cx + r * Math.cos(a), z: cz + r * Math.sin(a), vx: -v * Math.sin(a), vz: v * Math.cos(a) };
};
const wayOf = (scene: Scene, k: number): Way => {
  if (scene === 'crowd') return circle(0, 0, 25, 9, (k * 2 * Math.PI) / 24);
  const g = Math.floor(k / 4);
  return circle((g % 3) * 400, Math.floor(g / 3) * 400, 20, 12, ((k % 4) * Math.PI) / 2);
};

type Ask = { do: 'enter' } | { do: 'scene'; scene: Scene } | { do: 'measure'; ms: number } | { do: 'leave' };
interface Report {
  joined?: { id: number; code: string | null; slot: number; status: string; ms: number; error: string | null }[];
  measured?: { sent: number; got: number; bytes: number; delays: number[]; loop: number; beats: number[]; seen: number; rate: number };
}

// ------------------------------------------------------------------ some of the games (a process of its own)

async function games(stack: Stack, mine: number[], budget: number) {
  let sent = 0, got = 0, bytes = 0, delays: number[] = [];
  // (each process has a clock of its own; the wall clock they start from is the machine's)
  const stamp = () => Math.round((performance.timeOrigin + now()) * 10) % 1e9;
  const tap = (inner: NetTransport): NetTransport => ({
    get ready() {
      return inner.ready;
    },
    send(data) {
      sent++;
      bytes += JSON.stringify(data).length;
      // (with the moment of sending on the wall clock of all of them, 0.1 ms, at its end; the other side takes it off again)
      inner.send([...data, stamp()]);
    },
    get onReceive() {
      return inner.onReceive;
    },
    set onReceive(f) {
      inner.onReceive = f && ((from, data) => {
        got++;
        delays.push((stamp() - data[data.length - 1]) / 10);
        f(from, data.slice(0, -1));
      });
    },
  });
  const all = mine.map((k) => new RoamClient(stack, `走り屋${k + 1}`, k, CARS[k % CARS.length], tap));
  for (const g of all) g.net.budget = budget;
  let turn = 0;
  // (half of them each time: 30 frames a second are enough here, and the work is spread)
  setInterval(() => {
    turn = 1 - turn;
    for (let k = turn; k < all.length; k += 2) if (all[k].view.status === 'online') all[k].frame();
  }, 1000 / 60);

  process.on('message', async (ask: Ask) => {
    const report: Report = {};
    if (ask.do === 'enter') {
      report.joined = await Promise.all(all.map(async (g) => {
        const from = now(), status = await g.enter(), ms = now() - from;
        await until(() => g.events.some((e) => e.type === 'link' && e.states), 15_000);
        return { id: g.id, code: g.view.code, slot: g.view.members.find((m) => m.id === g.id)?.slot ?? -1, status, ms, error: g.view.error };
      }));
    } else if (ask.do === 'scene') {
      all.forEach((g, i) => (g.way = wayOf(ask.scene, mine[i])));
      for (const g of all) {
        const members = [...g.view.members].sort((a, b) => a.slot - b.slot);
        g.net.setBattles(new Map(ask.scene === 'battles' ? members.map((m) => [m.id, 1 + Math.floor(m.slot / 4)]) : []));
      }
    } else if (ask.do === 'measure') {
      sent = got = bytes = 0;
      delays = [];
      // Sample lateness directly. Bun and Node account for the histogram resolution differently.
      const lateness: number[] = [];
      let tick = now();
      const loop = setInterval(() => {
        const at = now();
        lateness.push(Math.max(0, at - tick - 5));
        tick = at;
      }, 5);
      const beats: number[] = [], from = now();
      // (the requests that go on meanwhile: every game's beat, one after another)
      while (now() - from < ask.ms) {
        const g = all[beats.length % all.length], t = now();
        await (g.session as unknown as { beat(): Promise<void> }).beat();
        beats.push(now() - t);
        await sleep(Math.max(0, Math.min(1000, ask.ms - (now() - from))));
      }
      clearInterval(loop);
      const s = all[0].net.stats();
      report.measured = { sent, got, bytes, delays, loop: quantile(lateness, 0.99), beats, seen: Math.min(...all.map((g) => g.net.peers().length)), rate: s.rate };
    } else {
      for (const g of all) g.leave();
      await sleep(500);
    }
    process.send!(report);
    if (ask.do === 'leave') process.exit(0);
  });
}

// ------------------------------------------------------------------ the measurement

async function main() {
  const stack = await startStack();
  let bad = 0;
  const check = (what: string, ok: boolean, detail = '') => {
    if (!ok) bad++;
    console.log(`${ok ? ' ok ' : 'FAIL'}  ${what}${detail && `   ${detail}`}`);
  };
  const { api, ws, key } = stack;
  const procs = Array.from({ length: PROCS }, (_, p) => {
    const mine = Array.from({ length: CLIENTS }, (_, k) => k).filter((k) => k % PROCS === p);
    return fork(fileURLToPath(import.meta.url), [], { execArgv: process.execArgv, env: { ...process.env, ROAM_LOAD: JSON.stringify({ stack: { api, ws, key }, mine, budget: BUDGET }) } });
  });
  const ask = (what: Ask) => Promise.all(procs.map((p) => new Promise<Report>((resolve, reject) => {
    p.once('message', (m) => resolve(m as Report));
    p.once('exit', (code) => reject(new Error(`a process of the games ended (${code})`)));
    p.send(what);
  })));
  try {
    await sleep(1500);
    const joined = (await ask({ do: 'enter' })).flatMap((r) => r.joined!);
    const worlds = new Map<string | null, typeof joined>();
    for (const j of joined) worlds.set(j.code, [...(worlds.get(j.code) ?? []), j]);
    const ms = joined.map((j) => j.ms);
    check(`${CLIENTS} come in at the same moment`, joined.every((j) => j.status === 'online'), `an answer after ${quantile(ms, 0.5).toFixed(0)} ms (median), ${Math.max(...ms).toFixed(0)} ms (the last) ${joined.find((j) => j.error)?.error ?? ''}`);
    check(`${Math.ceil(CLIENTS / 24)} world(s), nobody on another's seat`, worlds.size === Math.ceil(CLIENTS / 24) && [...worlds.values()].every((w) => w.length <= 24 && new Set(w.map((j) => j.slot)).size === w.length),
      [...worlds].map(([code, w]) => `${code}: ${w.length}`).join(', '));
    console.log(`\n${'scene'.padEnd(9)} ${'in /s'.padStart(7)} ${'out /s'.padStart(8)} ${'out MB/s'.padStart(9)} ${'delay ms: med'.padStart(14)} ${'95 %'.padStart(6)} ${'99 %'.padStart(6)} ${'worst'.padStart(6)} ${'cpu'.padStart(6)} ${'mem MB'.padStart(7)} ${'beat ms'.padStart(8)} ${'loop ms'.padStart(8)} ${'seen'.padStart(5)}`);
    for (const scene of ['crowd', 'streets', 'battles'] as const) {
      await ask({ do: 'scene', scene });
      await sleep(2500);
      const cpu = stack.serverCpu(), at = now();
      const m = (await ask({ do: 'measure', ms: SECONDS * 1000 })).map((r) => r.measured!);
      const s = (now() - at) / 1000, sum = (f: (x: (typeof m)[number]) => number) => m.reduce((a, x) => a + f(x), 0);
      const delays = m.flatMap((x) => x.delays), out = sum((x) => x.got) / s, size = sum((x) => x.bytes) / Math.max(1, sum((x) => x.sent));
      // (what goes over the wire for one: the event's name, the channel, the sender and the data as a string in JSON)
      const mb = (out * (size + 95)) / 1e6;
      console.log(`${scene.padEnd(9)} ${(sum((x) => x.sent) / s).toFixed(0).padStart(7)} ${out.toFixed(0).padStart(8)} ${mb.toFixed(2).padStart(9)} ${quantile(delays, 0.5).toFixed(1).padStart(14)} ${quantile(delays, 0.95).toFixed(1).padStart(6)} ${quantile(delays, 0.99).toFixed(1).padStart(6)} ${quantile(delays, 1).toFixed(1).padStart(6)} ${`${(((stack.serverCpu() - cpu) / s) * 100).toFixed(0)} %`.padStart(6)} ${stack.serverMemory().toFixed(0).padStart(7)} ${quantile(m.flatMap((x) => x.beats), 0.5).toFixed(0).padStart(8)} ${Math.max(...m.map((x) => x.loop)).toFixed(1).padStart(8)} ${String(Math.min(...m.map((x) => x.seen))).padStart(5)}`);
      if (CLIENTS <= 24) check(`${scene}: under ${Math.round(BUDGET / 0.9)} a second, everybody seen`, out < BUDGET / 0.9 && m.every((x) => x.seen === Math.min(24, CLIENTS) - 1));
    }
    await ask({ do: 'leave' });
    const errors = stack.log().split('\n').filter((l) => /\bERROR\b|Exception/i.test(l));
    check('no errors on the server', !errors.length, errors.slice(0, 3).join('\n'));
  } catch (e) {
    check('to the end', false, (e as Error).stack);
  } finally {
    for (const p of procs) p.kill();
    await stack.stop();
  }
  process.exit(bad ? 1 : 0);
}

if (process.env.ROAM_LOAD) {
  const { stack, mine, budget } = JSON.parse(process.env.ROAM_LOAD) as { stack: Stack; mine: number[]; budget: number };
  void games(stack, mine, budget);
} else void main();
