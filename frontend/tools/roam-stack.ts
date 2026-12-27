// What the free mode's checks share (tools/roam-smoke.ts, tools/roam-load.ts): a throwaway server and games without a
// browser that play on it.
//
// Run with the API container's development database settings. The Bun child creates its own PostgreSQL database,
// serves the actual game on two local listeners for the outage checks, then drops only that temporary database.
//   API_PORT=8011 WS_PORT=8091 bun tools/roam-smoke.ts
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StoredPlayer } from '../src/api/client';
import { roamApi, type RoamSeat, type Request } from '../src/api/roam';
import type { LocalState } from '../src/game/net/NetLink';
import { RoamNet } from '../src/game/net/RoamNet';
import type { NetTransport } from '../src/game/net/transport';
import { NOWHERE, RoamSession, underWay, type RoamEvent, type RoamView } from '../src/game/roam/RoamSession';
import type { CarId } from '../src/game/vehicle/carSpecs';
import { openPusher, roamSocket, type SocketAt } from '../src/store/realtime';

const BACKEND = fileURLToPath(new URL('../../backend/', import.meta.url));
const TICKS = 100; // (USER_HZ: what /proc counts CPU time in)

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const now = () => performance.now();

/** Waits until `ok` holds; false when it has not within `ms`. */
export async function until(ok: () => boolean, ms: number) {
  for (const end = now() + ms; now() < end; ) {
    if (ok()) return true;
    await sleep(10);
  }
  return ok();
}

/** Requests as the page's client makes them (`api/client.ts` `request`), from an address of the caller's own. */
export const requester = (base: string, address?: string): Request => <T>(path: string, init: RequestInit = {}, token?: string) =>
  new Promise<T>((resolve, reject) => {
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Touge-Client': '1' };
    if (address) headers['X-Real-IP'] = address;
    if (init.body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const failed = (message: string, status: number) => reject(Object.assign(new Error(message), { status }));
    const req = http.request(`${base}/api${path}`, { method: init.method ?? 'GET', headers, agent: false }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d: string) => (text += d));
      res.on('end', () => {
        let body: { message?: string } | null = null;
        try {
          body = JSON.parse(text);
        } catch {
          /* (no answer of the game's server) */
        }
        const status = res.statusCode ?? 0;
        if (status >= 400) failed(body?.message ?? `HTTP ${status}`, status);
        else resolve(body as T);
      });
      res.on('error', () => failed('サーバーに接続できません', 0));
    });
    req.on('error', () => failed('サーバーに接続できません', 0));
    req.end(init.body as string | undefined);
  });

// ------------------------------------------------------------------ the server

export interface Stack {
  api: string;
  ws: SocketAt;
  key: string;
  /** seconds of CPU the game server has used so far */
  serverCpu(): number;
  /** MB of memory it has */
  serverMemory(): number;
  kill(which: 'api' | 'ws'): Promise<void>;
  start(which: 'api' | 'ws'): Promise<void>;
  stop(): Promise<void>;
  /** server log */
  log(): string;
}

const listening = (port: number) =>
  new Promise<boolean>((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    s.once('connect', () => (s.destroy(), resolve(true)));
    s.once('error', () => resolve(false));
  });

export async function startStack(): Promise<Stack> {
  const apiPort = Number(process.env.API_PORT ?? 8011), wsPort = Number(process.env.WS_PORT ?? 8091);
  for (const p of [apiPort, wsPort]) if (await listening(p)) throw new Error(`port ${p} is taken: API_PORT / WS_PORT name others`);

  if (apiPort === wsPort) throw Error('Use separate ports for the outage tests.');
  const dir = mkdtempSync(join(tmpdir(), 'roam-'));
  const key = randomBytes(16).toString('hex'), logFile = join(dir, 'log');
  const out = openSync(logFile, 'a');
  const child = spawn('bun', ['--no-env-file', 'tests/stack.ts'], {
    cwd: BACKEND,
    env: { ...process.env, TEST_API_PORT: String(apiPort), TEST_WS_PORT: String(wsPort), TEST_KEY: key },
    stdio: ['ignore', out, out, 'ipc'],
  });
  closeSync(out);
  const gone = new Promise<number | null>((resolve) => child.once('exit', resolve));
  const log = () => readFileSync(logFile, 'utf8');
  const stop = async () => {
    if (child.exitCode === null) child.kill('SIGTERM');
    const code = await gone;
    rmSync(dir, { recursive: true, force: true });
    if (code) throw Error(`Test server exited with code ${code}`);
  };
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void stop().finally(() => process.exit(130)));

  type Link = 'api' | 'ws';
  const waitFor = async (which: Link, open: boolean) => {
    const port = which === 'ws' ? wsPort : apiPort;
    for (const end = now() + 20_000; (await listening(port)) !== open; await sleep(50)) {
      if (now() > end || child.exitCode !== null) throw Error(`${which} listener failed:\n${log().slice(-1000)}`);
    }
  };
  try {
    await Promise.all([waitFor('api', true), waitFor('ws', true)]);
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  }
  const stat = () => readFileSync(`/proc/${child.pid}/stat`, 'utf8').replace(/^.*\) /, '').split(' ');
  return {
    api: `http://127.0.0.1:${apiPort}`, ws: { host: '127.0.0.1', port: wsPort, tls: false }, key,
    serverCpu: () => (Number(stat()[11]) + Number(stat()[12])) / TICKS,
    serverMemory: () => (Number(stat()[21]) * 4096) / 1e6,
    async kill(which) {
      child.send(`stop-${which}`);
      await waitFor(which, false);
    },
    async start(which) {
      child.send(`start-${which}`);
      await waitFor(which, true);
    },
    stop, log,
  };
}

// ------------------------------------------------------------------ a game without a browser

/** where a vehicle is, and how fast it goes, at a moment (ms, `now()`) */
export type Way = (at: number) => { x: number; z: number; vx: number; vz: number };
export const parked = (x: number, z: number): Way => () => ({ x, z, vx: 0, vz: 0 });

/** One player: the page's own session and network end (`store/roam.ts` puts the same two together). */
export class RoamClient {
  readonly net = new RoamNet();
  readonly session: RoamSession;
  readonly events: (RoamEvent & { at: number })[] = [];
  view: RoamView = NOWHERE;
  id = 0;
  way: Way = parked(0, 0);
  car: CarId;
  /** metres come along a battle's route, the time once home, and how often the vehicle was put somewhere (as the engine tells the others) */
  s = 0;
  fin: number | undefined;
  epoch = 0;
  private lastFrame = 0;
  private readonly request: Request;
  private pass: string | undefined;

  /** `k`: its number; each has an address of its own (127.0.1.k), as players have: the server's limits go by it */
  constructor(stack: Stack, readonly name: string, k: number, car: CarId, tap: (t: NetTransport) => NetTransport = (t) => t) {
    this.car = car;
    this.request = requester(stack.api, `127.0.1.${k + 1}`);
    let player: Promise<StoredPlayer> | null = null;
    this.session = new RoamSession(
      {
        api: roamApi(this.request),
        player: () => (player ??= this.request<StoredPlayer>('/players', { method: 'POST', body: JSON.stringify({ name }) }).then(
          (p) => ((this.id = p.id), (this.pass = p.token), p),
          (e) => {
            player = null;
            throw e;
          },
        )),
        connect: (channel, p, hears) => Promise.resolve(roamSocket(openPusher(stack.key, stack.ws, (id, ch) =>
          this.request('/broadcasting/auth', { method: 'POST', body: JSON.stringify({ socket_id: id, channel_name: ch }) }, p.token)), channel, hears)),
        place: () => this.net.place,
        now,
        after(ms, fn) {
          const t = setTimeout(fn, ms);
          return () => clearTimeout(t);
        },
      },
      (view) => {
        const before = this.view;
        this.view = view;
        if (view.members !== before.members || view.selfId !== before.selfId) this.net.setMembers(view.members, view.selfId);
        if (view.battles !== before.battles) this.net.setBattles(new Map(view.battles.flatMap((b) => b.racers.filter((r) => underWay(b, r.id)).map((r): [number, number] => [r.id, b.id]))));
      },
      (e) => {
        this.events.push({ ...e, at: now() });
        if (e.type === 'link') this.net.attach(e.states && tap(e.states));
      },
    );
  }

  enter(code?: string) {
    const seat: RoamSeat = { city: 'shinjuku', car_id: this.car, color: null, time_of_day: 'night', ...(code ? { code } : {}) };
    return this.session.enter(seat);
  }

  /** Anything else of the server's, as this player. */
  call<T>(path: string, method = 'GET', body?: object) {
    return this.request<T>(path, { method, body: body && JSON.stringify(body) }, this.pass);
  }

  /** The first event of a kind since `from` (an index into `events`), waited for. */
  async event<T extends RoamEvent['type']>(type: T, from = 0, ms = 5000): Promise<Extract<RoamEvent, { type: T }> & { at: number }> {
    const find = () => this.events.slice(from).find((e) => e.type === type);
    if (!(await until(() => !!find(), ms))) throw new Error(`${this.name}: no "${type}" within ${ms} ms (status ${this.view.status}, error ${this.view.error})`);
    return find() as never;
  }

  /** One frame of the game: our state goes out if it is due, and the others are where they are drawn. */
  frame() {
    const at = now(), p = this.way(at), h = Math.atan2(p.vx, p.vz) / 2;
    const state: LocalState = {
      at, p: [p.x, 0.5, p.z], q: [0, Math.sin(h), 0, Math.cos(h)], vel: [p.vx, 0, p.vz], w: [0, 0, 0], acc: [0, 0, 0],
      st: 0, s: this.s, br: 0, ep: this.epoch & 7, th: 0.5, rp: 0.5, fin: this.fin,
    };
    this.net.send(state, this.car);
    this.net.frame(at, this.lastFrame ? at - this.lastFrame : 16, { x: p.x, y: 0.5, z: p.z });
    this.lastFrame = at;
  }

  leave() {
    this.session.leave();
  }
}

export const quantile = (a: number[], q: number) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : NaN);
