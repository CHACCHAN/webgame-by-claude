import type { StoredPlayer } from '../../../api/client';
import type { RoamApi, RoamAsk, RoamBattle, RoamChallenge, RoamMember, RoamSeat, RoamWorld } from '../../../api/roam';
import type { NetTransport } from '../../net/transport';
import { RoamSession, type RoamEvent, type RoamHears, type RoamIO, type RoamSocket, type RoamView } from '../RoamSession';

/** A clock the test moves, with timers that fire as it passes them; promises settle in between. */
export class FakeTime {
  t = 1000;
  private due: { at: number; n: number; fn: () => void }[] = [];
  private n = 0;

  after = (ms: number, fn: () => void) => {
    const e = { at: this.t + Math.max(0, ms), n: this.n++, fn };
    this.due.push(e);
    return () => void (this.due = this.due.filter((x) => x !== e));
  };
  wait = (ms: number) => new Promise<void>((r) => this.after(ms, r));

  async run(ms: number) {
    const until = this.t + ms;
    await settle();
    for (;;) {
      this.due.sort((a, b) => a.at - b.at || a.n - b.n);
      if (!this.due.length || this.due[0].at > until) break;
      const e = this.due.shift()!;
      this.t = Math.max(this.t, e.at);
      e.fn();
      await settle();
    }
    this.t = until;
  }
}
const settle = () => new Promise<void>((r) => setImmediate(r));

class Refusal extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

interface World {
  code: string;
  rev: number;
  members: RoamMember[];
  challenges: RoamChallenge[];
  battles: RoamBattle[];
  channels: Map<number, RoamHears>;
}

/**
 * The server's part of the free mode in a few lines (the real rules are the backend's, tested there and by
 * `tools/roam-smoke.ts`): seats, requests, battles, numbered news. It can be down, and the channel too; answers and news
 * take `lag` ms, and `drop` loses a piece of news.
 */
export class FakeStreet {
  worlds: World[] = [];
  down = false;
  noChannel = false;
  lag = { answer: 20, news: 15 };
  drop: ((name: string) => boolean) | null = null;
  /** the next answer to a call of this name does not arrive (what it asked for has been done) */
  lost: string | null = null;
  /** the next call that begins so is refused */
  refuse: string | null = null;
  calls: string[] = [];
  /** the server's clock is so far ahead of the games' */
  offset = 5_000_000;
  max = 24;
  private ids = 100;
  private seats = new Map<number, number>();

  constructor(readonly time: FakeTime) {}

  get now() {
    return this.time.t + this.offset;
  }

  world(code: string) {
    return this.worlds.find((w) => w.code === code);
  }

  news(w: World, name: string, data: object) {
    w.rev++;
    const wire = JSON.stringify({ rev: w.rev, ...data });
    if (this.drop?.(name)) return;
    for (const hears of [...w.channels.values()]) this.time.after(this.lag.news, () => [...w.channels.values()].includes(hears) && hears.event(name, JSON.parse(wire), 0));
  }

  /** the seat goes, with or without a word to the player */
  unseat(id: number) {
    for (const w of this.worlds) {
      if (!w.members.some((m) => m.id === id)) continue;
      w.members = w.members.filter((m) => m.id !== id);
      if (!w.members.length) this.worlds = this.worlds.filter((x) => x !== w);
      else this.news(w, 'roam.left', { id });
    }
  }

  private seen(w: World, me: number): RoamWorld {
    const mine = (ids: number[]) => ids.includes(me);
    return JSON.parse(JSON.stringify({
      code: w.code, city: 'shinjuku', channel: `presence-roam.${w.code}`, rev: w.rev, server_time_ms: this.now, server_took_ms: 0, me, members: w.members,
      challenges: w.challenges.filter((c) => c.status === 'open' || mine([c.from, ...c.to.map((t) => t.id)])),
      battles: w.battles.filter((b) => b.status === 'racing' || mine(b.racers.map((r) => r.id))),
      limits: { max_players: this.max, max_asked: 3, beat_ms: 25_000, ask_ms: 25_000, route: { min_m: 400, max_m: 8000, max_points: 200, max_checkpoints: 24 } },
    })) as RoamWorld;
  }

  private tell(w: World, c: RoamChallenge) {
    this.news(w, 'roam.challenge', { challenge: { ...c, room_code: null } });
  }

  private settle(w: World) {
    for (const c of w.challenges) if (c.status === 'open' && c.expires_at_ms <= this.now) this.decide(w, c, true);
    for (const b of w.battles) if (b.status === 'racing' && b.ends_at_ms <= this.now) this.close(w, b);
  }

  private decide(w: World, c: RoamChallenge, late = false) {
    const silent = c.to.some((t) => t.accept === null), yes = c.to.filter((t) => t.accept).map((t) => t.id);
    if (silent && !late) return this.tell(w, c);
    c.status = yes.length ? 'accepted' : silent ? 'expired' : 'refused';
    let battle: RoamBattle | null = null;
    if (yes.length && c.kind === 'course') c.room_code = 'ROOM1';
    else if (yes.length) {
      battle = {
        id: ++this.ids, status: 'racing', seed: 7, time_of_day: c.time_of_day, route: c.route!, start_at_ms: this.now + 9000, ends_at_ms: this.now + 300_000,
        racers: [c.from, ...yes].map((id) => w.members.find((m) => m.id === id)!).map((m) => ({ id: m.id, name: m.name, car_id: m.car_id, color: m.color, slot: m.slot, finish_ms: null, retired: false, place: null })),
      };
      c.battle_id = battle.id;
      w.battles.push(battle);
    }
    this.tell(w, c);
    if (battle) this.news(w, 'roam.battle', { battle });
  }

  private close(w: World, b: RoamBattle) {
    b.status = b.racers.some((r) => r.finish_ms !== null) ? 'finished' : 'void';
    [...b.racers].filter((r) => r.finish_ms !== null).sort((x, y) => x.finish_ms! - y.finish_ms!).forEach((r, k) => (r.place = k + 1));
    this.news(w, 'roam.battle', { battle: b });
  }

  api(): RoamApi {
    const call = async <T>(name: string, f: () => T): Promise<T> => {
      this.calls.push(name);
      await this.time.wait(this.lag.answer / 2);
      if (this.down) throw new Refusal('サーバーに接続できません', 0);
      // (what the server refuses with travels back like an answer)
      let out: T | null = null, no: unknown = null;
      try {
        if (this.refuse && name.startsWith(this.refuse)) throw ((this.refuse = null), new Refusal('それはできません', 422));
        out = f();
      } catch (e) {
        no = e;
      }
      await this.time.wait(this.lag.answer / 2);
      if (this.lost === name) {
        this.lost = null;
        throw new Refusal('サーバーに接続できません', 0);
      }
      if (no) throw no;
      return out as T;
    };
    const change = (name: string, code: string, p: StoredPlayer, f: (w: World, me: RoamMember) => void) =>
      call(name, () => {
        const w = this.world(code), me = w?.members.find((m) => m.id === p.id);
        if (!me && this.worlds.some((x) => x.members.some((m) => m.id === p.id))) throw new Refusal('いまは別の街にいます', 410);
        if (!w) throw new Refusal('この街はもうありません', 404);
        if (!me) throw new Refusal('この街にはもう席がありません', 403);
        this.settle(w);
        f(w, me);
        return this.seen(w, p.id);
      });
    return {
      count: () => call('count', () => ({ players: 0, cities: [] })),
      join: (p: StoredPlayer, seat: RoamSeat) =>
        call('join', () => {
          let w = seat.code ? this.world(seat.code) : this.worlds.find((x) => x.members.length < this.max);
          if (seat.code && !w) throw new Refusal('この街は見つかりません。コードを確認してください', 404);
          if (seat.code && w!.members.length >= this.max && !w!.members.some((m) => m.id === p.id)) throw new Refusal('この街は満員です（最大24人）', 409);
          if (!w) this.worlds.push((w = { code: `W${++this.ids}`, rev: 0, members: [], challenges: [], battles: [], channels: new Map() }));
          for (const x of this.worlds) if (x !== w && x.members.some((m) => m.id === p.id)) this.unseat(p.id);
          w.members = w.members.filter((m) => m.id !== p.id);
          let slot = 0;
          while (w.members.some((m) => m.slot === slot)) slot++;
          this.seats.set(p.id, this.now);
          w.members.push({ id: p.id, name: p.name, slot, car_id: seat.car_id, color: seat.color, time_of_day: seat.time_of_day, accepts: seat.accepts ?? true, x: null, z: null, since_ms: this.now, wins: 0, losses: 0 });
          this.news(w, 'roam.member', { member: w.members.at(-1)! });
          return this.seen(w, p.id);
        }),
      update: (p, code, me) => change(`update ${JSON.stringify(me)}`, code, p, (w, m) => {
        Object.assign(m, me);
        this.news(w, 'roam.member', { member: m });
      }),
      beat: (p, code) => change('beat', code, p, () => undefined),
      leave: (p, code) => call('leave', () => {
        if (this.world(code)?.members.some((m) => m.id === p.id)) this.unseat(p.id);
        return { left: true };
      }),
      ask: (p, code, ask: RoamAsk) => change('ask', code, p, (w) => {
        if (w.battles.some((b) => b.status === 'racing' && b.racers.some((r) => ask.to.includes(r.id)))) throw new Refusal('相手は対戦中です', 409);
        const c: RoamChallenge = {
          id: ++this.ids, from: p.id, to: ask.to.map((id) => ({ id, accept: null })), kind: ask.kind, status: 'open', time_of_day: ask.time_of_day,
          route: ask.kind === 'sprint' ? ask.route : null, track_id: ask.kind === 'course' ? ask.track_id : null, expires_at_ms: this.now + 25_000, battle_id: null, room_code: null,
        };
        w.challenges.push(c);
        this.tell(w, c);
      }),
      answer: (p, code, id, accept) => change('answer', code, p, (w) => {
        const c = w.challenges.find((x) => x.id === id)!;
        if (c.status !== 'open') throw new Refusal('この対戦依頼はもう終わっています', 409);
        c.to.find((t) => t.id === p.id)!.accept = accept;
        this.decide(w, c);
      }),
      withdraw: (p, code, id) => change('withdraw', code, p, (w) => {
        const c = w.challenges.find((x) => x.id === id)!;
        c.status = 'withdrawn';
        this.tell(w, c);
      }),
      finish: (p, code, id, timeMs) => change('finish', code, p, (w) => {
        const b = w.battles.find((x) => x.id === id)!, r = b.racers.find((x) => x.id === p.id)!;
        if (timeMs < 1000) throw new Refusal('このタイムは受け付けられません', 422);
        r.finish_ms ??= timeMs;
        if (b.racers.every((x) => x.finish_ms !== null || x.retired)) this.close(w, b);
        else this.news(w, 'roam.battle', { battle: b });
      }),
      retire: (p, code, id) => change('retire', code, p, (w) => {
        const b = w.battles.find((x) => x.id === id)!;
        b.racers.find((x) => x.id === p.id)!.retired = true;
        if (b.racers.every((x) => x.finish_ms !== null || x.retired)) this.close(w, b);
        else this.news(w, 'roam.battle', { battle: b });
      }),
    };
  }

  /** the channel of a world for one player; `wire.cut()` loses it, `wire.back()` brings it back */
  channel(code: string, player: StoredPlayer, hears: RoamHears) {
    const w = this.world(code)!, street = this;
    const wire = {
      up: false,
      back: () => {
        if (wire.up || street.noChannel || street.down || !w.members.some((m) => m.id === player.id)) return;
        wire.up = true;
        w.channels.set(player.id, hears);
        hears.live(true);
      },
      cut: () => {
        if (!wire.up) return;
        wire.up = false;
        w.channels.delete(player.id);
        hears.live(false);
      },
    };
    this.time.after(30, wire.back);
    const states: NetTransport = { get ready() { return wire.up; }, send: () => undefined, onReceive: null };
    const socket: RoamSocket = {
      states,
      send: (event, data) => {
        if (!wire.up) return false;
        for (const [id, h] of w.channels) if (id !== player.id) this.time.after(this.lag.news, () => h.event(event, JSON.parse(JSON.stringify(data)), player.id));
        return true;
      },
      close: () => {
        wire.up = false;
        if (w.channels.get(player.id) === hears) w.channels.delete(player.id);
      },
    };
    return { socket, wire };
  }
}

/** One player's game: a session on the made-up server, with everything it was told. */
export class Player {
  views: RoamView[] = [];
  events: RoamEvent[] = [];
  wire: { up: boolean; back(): void; cut(): void } | null = null;
  readonly session: RoamSession;
  readonly who: StoredPlayer;

  constructor(readonly street: FakeStreet, id: number, name = `P${id}`, page: Partial<RoamIO> = {}) {
    this.who = { id, name };
    this.session = new RoamSession(
      {
        api: street.api(),
        player: () => (street.down ? Promise.reject(new Refusal('サーバーに接続できません', 0)) : Promise.resolve(this.who)),
        connect: async (channel, player, hears) => {
          await street.time.wait(10);
          const c = street.channel(channel.replace('presence-roam.', ''), player, hears);
          this.wire = c.wire;
          return c.socket;
        },
        place: () => ({ x: 12, z: -34 }),
        now: () => street.time.t,
        after: street.time.after,
        ...page,
      },
      (v) => this.views.push(v),
      (e) => this.events.push(e),
    );
  }

  get view() {
    return this.session.view;
  }

  /** what was told since the last call, by type */
  told() {
    const out = this.events.map((e) => e.type);
    this.events = [];
    return out;
  }

  enter(code?: string) {
    return this.session.enter({ city: 'shinjuku', car_id: 'hayate', color: null, time_of_day: 'night', ...(code ? { code } : {}) });
  }
}
