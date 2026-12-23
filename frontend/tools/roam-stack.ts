// What the free mode's checks share (tools/roam-smoke.ts, tools/roam-load.ts): a throwaway server and games without a
// browser that play on it.
//
// `startStack` runs this repository's Laravel and Reverb on ports of their own with a database, a cache and keys made
// for the occasion, and removes all of it at the end. Nothing of `backend/.env` is used and no other database is
// touched: every setting that matters is given in the environment, which goes before that file.
//   DB=sqlite            (default) a file in the temporary directory; one PHP worker (sqlite takes one writer)
//   DB=pgsql:<name>      a PostgreSQL database of that name on the server of DB_HOST / DB_USERNAME / DB_PASSWORD, as in
//                        production; it has to exist and its name has to contain "test"
//   API_PORT=8011 WS_PORT=8091 WORKERS=8
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    if (init.body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const failed = (message: string, status: number) => reject(Object.assign(new Error(message), { status }));
    const req = http.request(`${base}/api${path}`, { method: init.method ?? 'GET', headers, localAddress: address, agent: false }, (res) => {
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
  /** seconds of CPU Reverb has used so far */
  reverbCpu(): number;
  /** MB of memory it has */
  reverbMemory(): number;
  kill(which: 'api' | 'reverb'): Promise<void>;
  start(which: 'api' | 'reverb'): Promise<void>;
  stop(): Promise<void>;
  /** what the two have printed */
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

  const [kind, name] = (process.env.DB ?? 'sqlite').split(':');
  if (kind === 'pgsql' ? !name?.includes('test') : kind !== 'sqlite') throw new Error('DB=sqlite or DB=pgsql:<a name with "test" in it>');
  const dir = mkdtempSync(join(tmpdir(), 'roam-'));
  const secret = () => randomBytes(16).toString('hex');
  const key = secret(), logFile = join(dir, 'log');
  if (kind === 'sqlite') writeFileSync(join(dir, 'db.sqlite'), '');
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    APP_ENV: 'local', APP_DEBUG: 'false', APP_KEY: `base64:${randomBytes(32).toString('base64')}`, APP_CONFIG_CACHE: join(dir, 'config.php'), APP_ROUTES_CACHE: join(dir, 'routes.php'),
    LOG_CHANNEL: 'stderr', CACHE_STORE: 'database', SESSION_DRIVER: 'array', QUEUE_CONNECTION: 'sync', BROADCAST_CONNECTION: 'reverb', DB_URL: '',
    ...(kind === 'sqlite' ? { DB_CONNECTION: 'sqlite', DB_DATABASE: join(dir, 'db.sqlite') } : { DB_CONNECTION: 'pgsql', DB_DATABASE: name }),
    REVERB_APP_ID: 'roam-test', REVERB_APP_KEY: key, REVERB_APP_SECRET: secret(), REVERB_HOST: '127.0.0.1', REVERB_PORT: String(wsPort), REVERB_SCHEME: 'http',
    REVERB_SERVER_HOST: '127.0.0.1', REVERB_SERVER_PORT: String(wsPort), REVERB_APP_RATE_LIMITING_ENABLED: 'false', REVERB_SCALING_ENABLED: 'false',
    LLM_API_URL: '', LLM_API_KEY: '', AUTHENTIK_BASE_URL: '', AUTHENTIK_CLIENT_ID: '', AUTHENTIK_CLIENT_SECRET: '',
    PHP_CLI_SERVER_WORKERS: kind === 'sqlite' ? '1' : process.env.WORKERS ?? '8',
  };
  execFileSync('php', ['artisan', 'migrate', '--force'], { cwd: BACKEND, env, stdio: ['ignore', 'ignore', 'inherit'] });

  const running = new Map<'api' | 'reverb', ChildProcess>();
  const commands = {
    // (what `artisan serve` runs, without the parent in between that would have to be stopped too)
    api: { port: apiPort, cwd: join(BACKEND, 'public'), args: ['-S', `127.0.0.1:${apiPort}`, join(BACKEND, 'vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php')] },
    reverb: { port: wsPort, cwd: BACKEND, args: ['artisan', 'reverb:start', '--host=127.0.0.1', `--port=${wsPort}`] },
  };
  const start = async (which: 'api' | 'reverb') => {
    const { port, cwd, args } = commands[which], out = openSync(logFile, 'a');
    // (a group of its own: PHP's workers are its children and go with it)
    const child = spawn('php', args, { cwd, env, detached: true, stdio: ['ignore', out, out] });
    closeSync(out);
    running.set(which, child);
    for (const end = now() + 20_000; !(await listening(port)); await sleep(50)) {
      if (now() > end || child.exitCode !== null) throw new Error(`${which} does not start:\n${readFileSync(logFile, 'utf8').slice(-2000)}`);
    }
  };
  const kill = async (which: 'api' | 'reverb') => {
    const child = running.get(which);
    running.delete(which);
    if (!child?.pid || child.exitCode !== null) return;
    const gone = new Promise<void>((r) => child.once('exit', () => r()));
    process.kill(-child.pid, 'SIGKILL');
    await gone;
  };
  const end = () => {
    for (const child of running.values()) {
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        /* (gone already) */
      }
    }
    running.clear();
    rmSync(dir, { recursive: true, force: true });
  };
  process.once('exit', end);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit(130));

  await Promise.all([start('api'), start('reverb')]);
  const stat = () => readFileSync(`/proc/${running.get('reverb')!.pid}/stat`, 'utf8').replace(/^.*\) /, '').split(' ');
  return {
    api: `http://127.0.0.1:${apiPort}`, ws: { host: '127.0.0.1', port: wsPort, tls: false }, key,
    reverbCpu: () => (Number(stat()[11]) + Number(stat()[12])) / TICKS,
    reverbMemory: () => (Number(stat()[21]) * 4096) / 1e6,
    kill, start,
    stop: async () => {
      await Promise.all([kill('api'), kill('reverb')]);
      end();
    },
    log: () => readFileSync(logFile, 'utf8'),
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
