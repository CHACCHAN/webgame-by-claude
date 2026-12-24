import type { StoredPlayer } from '../../api/client';
import type { RoamApi, RoamAsk, RoamBattle, RoamChallenge, RoamLimits, RoamMember, RoamSeat, RoamWorld } from '../../api/roam';
import type { NetTransport } from '../net/transport';
import { readPhrase, ROAM_PHRASES, SAY_EVERY_MS } from './phrases';
import { ServerClock } from './serverClock';
import { WorldBook } from './WorldBook';

/**
 * A player's stay in the free mode: getting a seat in a street scene ("world"), knowing what goes on in it, asking for
 * battles and answering, and staying in it over lost connections. What it knows is one object (`view`), replaced
 * whenever something changes; what just happened is told once (`RoamEvent`).
 *
 * The mode never depends on it: without a server, or without a live channel, the player is `solo` and drives on alone,
 * and it tries again in the background. Free of the DOM: the API, the channel, the clock and the timers are handed in
 * (`RoamIO`; `store/roam.ts` has the page's, `__tests__/fakeStreet.ts` made-up ones, `tools/roam-stack.ts` real ones in Node).
 */

export type RoamStatus =
  /** not in the free mode; after a refusal, or when the seat was taken over: `error` says why */
  | 'off'
  /** asking for a seat (the player can drive already) */
  | 'joining'
  /** in a world */
  | 'online'
  /** in a world, but the channel is lost; it comes back by itself, requests still work */
  | 'reconnecting'
  /** alone: no server, or no channel to be had. It is tried again now and then */
  | 'solo';

export interface RoamView {
  status: RoamStatus;
  /** what the server refused last, or why the stay is over (Japanese, to be shown) */
  error: string | null;
  /** the world's code (friends come in by it) and its city */
  code: string | null;
  city: string | null;
  /** the player's id; `members` has the player too */
  selfId: number | null;
  members: RoamMember[];
  limits: RoamLimits | null;
  /** the request this player has made and waits for an answer to */
  asking: RoamChallenge | null;
  /** the request that waits for this player's answer (the server lets nobody be asked twice at a time) */
  asked: RoamChallenge | null;
  /** the battle this player is in, and then its result, until `dismiss` */
  battle: RoamBattle | null;
  /** all battles that are on in this world */
  battles: RoamBattle[];
  /** a request of the player's is on its way */
  busy: boolean;
}

export type RoamEvent =
  | { type: 'joined' | 'left'; member: RoamMember }
  /** somebody asks this player for a battle */
  | { type: 'asked'; challenge: RoamChallenge }
  /** one of those this player has asked said yes or no, while others have not yet */
  | { type: 'answered'; challenge: RoamChallenge; id: number; accept: boolean }
  /** a request of or to this player is over: `status` says how */
  | { type: 'settled'; challenge: RoamChallenge }
  /** a battle with this player begins: to the grid, the green light is at `start_at_ms` */
  | { type: 'battle'; battle: RoamBattle }
  /** somebody in it is home, or out */
  | { type: 'progress'; battle: RoamBattle }
  /** it is over: `finished` with everybody's place, or `void` */
  | { type: 'result'; battle: RoamBattle }
  /** a battle on a course goes on in this room of the online battles */
  | { type: 'room'; code: string; host: boolean; challenge: RoamChallenge }
  /** a phrase (`ROAM_PHRASES`), also this player's own */
  | { type: 'said'; id: number; phrase: number }
  /** back after a loss, in another world than before (the old one was gone or full) */
  | { type: 'moved'; from: string; to: string }
  /** what the vehicles' states go over from now on (null: nothing) */
  | { type: 'link'; states: NetTransport | null };

/** The world's channel, as the session sees it. */
export interface RoamSocket {
  readonly states: NetTransport;
  /** a client event for the others in the world; false: not connected */
  send(event: string, data: unknown): boolean;
  close(): void;
}

export interface RoamHears {
  /** subscribed, or lost (it comes back by itself) */
  live(on: boolean): void;
  /** the server does not let the player on the channel */
  refused(): void;
  /** the server's news (`from` 0), or a client event of a member; vehicles' states go to `RoamSocket.states` */
  event(name: string, data: unknown, from: number): void;
}

export interface RoamIO {
  api: RoamApi;
  /** who plays (a guest is made when there is none) */
  player(): Promise<StoredPlayer>;
  /** opens a presence channel; null: this server has none */
  connect(channel: string, player: StoredPlayer, hears: RoamHears): Promise<RoamSocket | null>;
  /** where the player's vehicle is (for the beat) */
  place(): { x: number; z: number } | null;
  /** ms, never going back */
  now(): number;
  /** calls `fn` after `ms`; what it gives back takes that back */
  after(ms: number, fn: () => void): () => void;
}

export const NOWHERE: RoamView = {
  status: 'off', error: null, code: null, city: null, selfId: null, members: [], limits: null,
  asking: null, asked: null, battle: null, battles: [], busy: false,
};

/** no live channel for so long after getting a seat, or after losing it: the player is alone */
const FIRST_LINK_MS = 12_000;
const LOST_LINK_MS = 60_000;
/** without a channel the news come with the answers */
const POLL_MS = 4_000;
/** the waits between the tries to get back from `solo` (the last one again and again) */
const AGAIN_MS = [5_000, 15_000, 45_000, 120_000, 300_000];
/** news on their way get so long before the whole is asked for (they overtake each other) */
const MISSING_MS = 400;
/** a request for a seat waits no longer than this for the one before it (that may never be answered) */
const TURN_MS = 5_000;
/** how often a finish is sent again that did not get through */
const FINISH_AGAIN_MS = 2_000;

const NO_SERVER = 'サーバーに接続できません';
const TAKEN_OVER = '別の画面でフリーモードに入ったため、この画面は街から出ました';
const PASS_ENDED = 'ログインまたは名前の登録の期限が切れました。もう一度入り直してください';
const TOO_MANY = '操作が多すぎます。少し待ってから、もう一度お試しください';
const FAILED = 'うまくいきませんでした。もう一度お試しください';

const statusOf = (e: unknown) => {
  const s = (e as { status?: unknown } | null)?.status;
  return typeof s === 'number' ? s : 0;
};
/** the server has looked at it and said no; anything else may go through the next time */
const isRefusal = (e: unknown) => {
  const s = statusOf(e);
  return s >= 400 && s < 500 && s !== 408 && s !== 429;
};
const wordsOf = (e: unknown) => {
  const s = statusOf(e);
  if (!s) return NO_SERVER;
  if (s === 401) return PASS_ENDED;
  if (s === 429) return TOO_MANY;
  // (what does not come from the game's own server code is in English: "Server Error")
  return e instanceof Error && /[ぁ-んァ-ヶ一-龠]/.test(e.message) ? e.message : FAILED;
};

const isOn = (b: RoamBattle) => b.status === 'racing';
const racerOf = (b: RoamBattle, id: number | null) => b.racers.find((r) => r.id === id);
/** still racing: neither home nor out */
export const underWay = (b: RoamBattle, id: number | null) => {
  const r = racerOf(b, id);
  return isOn(b) && !!r && r.finish_ms === null && !r.retired;
};
type SeatChange = Partial<Pick<RoamMember, 'car_id' | 'color' | 'time_of_day' | 'accepts'>>;
const concerns = (c: RoamChallenge, id: number | null) => c.from === id || c.to.some((t) => t.id === id);

export class RoamSession {
  view: RoamView = NOWHERE;
  readonly clock: ServerClock;
  private readonly book = new WorldBook();
  private seat: RoamSeat | null = null;
  private player: StoredPlayer | null = null;
  /** the member's `since_ms` of this sitting */
  private since = 0;
  /** counts the stays: what comes back from an earlier one is dropped */
  private stay = 0;
  private socket: RoamSocket | null = null;
  private live = false;
  /** the player does not wait for this one: it goes on in the background and is shown once it has worked */
  private quiet = false;
  /** a certain world is wanted, or none */
  private strict = true;
  private tries = 0;
  /** a request that takes or gives up a seat is on its way (`inTurn`) */
  private turn: Promise<void> | null = null;
  /** a beat is on its way, and another one is wanted after it (what is asked for may have happened since it left) */
  private beating = false;
  private beatAgain = false;
  /** a change of the seat that is still to be sent */
  private wanted: SeatChange | null = null;
  /** on the way to another world (`move`): the old one's channel says the seat is gone before the new one has answered */
  private moving = false;
  /** its answer never came: a seat elsewhere may be this page's own */
  private astray = false;
  private readonly timers = new Map<string, () => void>();
  /** requests and battles as they were at the last look (id → status), to tell what happened since; null: first look */
  private seen: { members: Map<number, RoamMember>; challenges: Map<number, RoamChallenge>; battles: Map<number, RoamBattle> } | null = null;
  /** course battles whose room has been told, and has been asked for */
  private readonly rooms = new Set<number>();
  private readonly roomsAsked = new Set<number>();
  private dismissed = 0;
  private readonly heardFrom = new Map<number, number>();
  private saidAt = -Infinity;

  constructor(private io: RoamIO, private onView: (v: RoamView) => void = () => undefined, private onEvent: (e: RoamEvent) => void = () => undefined) {
    this.clock = new ServerClock(io.now);
  }

  // ------------------------------------------------------------------ coming and going

  /**
   * Into the free mode: a seat in the world of `seat.code`, else in the fullest one. Resolves once it is known how it
   * stands: `online`, `solo` (no server: it is tried again in the background), or `off` with the reason in
   * `view.error` (no such world, it is full). `strict` false: any world will do when that one cannot be had.
   */
  enter(seat: RoamSeat, strict = true): Promise<RoamStatus> {
    this.end();
    this.seat = seat;
    this.strict = strict;
    this.quiet = false;
    this.tries = 0;
    this.show({ ...NOWHERE, status: 'joining', city: seat.city });
    return this.sitDown(seat.code);
  }

  /**
   * To another world, by its code (a friend's). False: it cannot be had (`view.error` says why), and the player stays
   * where they are; a battle they are in is given up only when it works.
   */
  async move(code: string): Promise<boolean> {
    if (!this.seat || this.view.busy) return false;
    this.patch({ busy: true, error: null });
    // (one that is on its way in the background may still change where the player is)
    await this.earlier();
    const { seat, stay } = this;
    if (!seat) return false;
    this.stop('again');
    this.patch({ busy: true });
    this.moving = true;
    try {
      const player = await this.io.player(), world = await this.askForSeat(stay, player, seat, code);
      if (!world) return false;
      this.end();
      this.player = player;
      this.quiet = false;
      this.tries = 0;
      // (without the old code: a move that was wanted is no news, `moved`)
      this.show({ ...NOWHERE, status: 'joining', city: seat.city });
      this.settleIn(world, player, seat);
      return true;
    } catch (e) {
      if (stay === this.stay) {
        this.moving = false;
        this.patch({ busy: false, error: wordsOf(e) });
        if (this.view.status === 'solo') this.tryAgain();
        else {
          // (the answer may be what got lost, and the old seat with it: then back in, nobody else has taken it)
          this.astray = !isRefusal(e);
          void this.beat();
        }
      }
      return false;
    }
  }

  /** Out of it: the seat is free again. (Also the last thing a page does that is being closed.) */
  leave() {
    this.giveUpSeat();
    this.end();
    this.seat = null;
    this.show(NOWHERE);
  }

  /** What the player sits in, and in which world (null: not in the free mode): enough to come back with. */
  get seatNow(): RoamSeat | null {
    return this.seat;
  }

  /** Asks how things stand now, not at the next beat (the page was in the background). */
  refresh() {
    void this.beat();
  }

  /** Tries at once to get back from `solo` (a button, or the browser says it is online again). */
  retry() {
    if (this.view.status !== 'solo' || !this.timers.has('again')) return;
    this.stop('again');
    void this.sitDown(this.seat?.code);
  }

  /**
   * Another vehicle, paint or sky, or whether requests are welcome. The seat goes by it in the next world too. Picked
   * quickly one after another, the last choice is the one that counts.
   */
  async update(me: SeatChange): Promise<boolean> {
    if (!this.seat) return false;
    // (a paint is the vehicle's it was picked for)
    const change = { ...(me.car_id && me.car_id !== this.seat.car_id ? { color: null } : {}), ...me };
    this.seat = { ...this.seat, ...change };
    // (alone nobody has to know)
    if (!this.book.code) return true;
    this.wanted = { ...this.wanted, ...change };
    return this.tellSeat();
  }

  /**
   * Sends what the server does not know yet of the seat. What does not get through waits for the next beat that does:
   * dropped, the others would go on seeing the old vehicle, or somebody who takes no requests, until the next change.
   */
  private async tellSeat(): Promise<boolean> {
    const stay = this.stay;
    while (this.wanted && this.book.code && stay === this.stay) {
      if (this.view.busy) await new Promise<void>((r) => this.io.after(100, r));
      else {
        const send = this.wanted;
        this.wanted = null;
        const later = () => {
          this.wanted = { ...send, ...this.wanted };
          this.after('beat', POLL_MS, () => void this.beat());
        };
        if (!(await this.act((p, code) => this.io.api.update(p, code, send), later))) return false;
      }
    }
    return true;
  }

  private async sitDown(code: string | undefined): Promise<RoamStatus> {
    const stay = this.stay, seat = this.seat!;
    try {
      const player = await this.io.player();
      if (stay !== this.stay) return this.view.status;
      this.player = player;
      const world = await this.askForSeat(stay, player, seat, code);
      if (world) this.settleIn(world, player, seat);
    } catch (e) {
      if (stay !== this.stay) return this.view.status;
      // (a world one comes back to can be gone or full by now: any other will do)
      if ((this.quiet || !this.strict) && isRefusal(e) && code) {
        this.seat = { ...this.seat!, code: undefined };
        return this.sitDown(undefined);
      }
      if (isRefusal(e) && !this.quiet) {
        this.end();
        this.seat = null;
        this.show({ ...NOWHERE, error: wordsOf(e) });
      } else this.goSolo();
    }
    return this.view.status;
  }

  /**
   * Null: the stay it was for is over. Before it was this request's turn: then it is not sent. While the answer was on
   * its way: then the seat is given back (who has come in again since has moved it).
   */
  private async askForSeat(stay: number, player: StoredPlayer, seat: RoamSeat, code: string | undefined): Promise<RoamWorld | null> {
    const { code: _, ...rest } = seat;
    const world = await this.inTurn(async () => (stay === this.stay ? this.timed(() => this.io.api.join(player, { ...rest, ...(code ? { code } : {}) })) : null));
    if (!world || stay === this.stay) return world;
    if (!this.seat) void this.inTurn(() => this.io.api.leave(player, world.code)).catch(() => undefined);
    return null;
  }

  /** The seat is there: what goes on in this world, and its channel. `asked`: the seat as it was asked for. */
  private settleIn(world: RoamWorld, player: StoredPlayer, asked: RoamSeat) {
    const from = this.view.code, { car_id, color, time_of_day, accepts } = this.seat!;
    const picked = this.seat !== asked;
    this.seen = null;
    this.since = world.members.find((m) => m.id === world.me)?.since_ms ?? 0;
    this.seat = { ...this.seat!, code: world.code };
    this.patch({ selfId: world.me, limits: world.limits ?? this.view.limits, ...(this.quiet ? {} : { status: 'online', error: null }) });
    this.take(world);
    if (from && from !== world.code) this.onEvent({ type: 'moved', from, to: world.code });
    this.after('beat', this.beatMs, () => void this.beat());
    this.after('alone', FIRST_LINK_MS, () => this.goSolo());
    void this.open(world.channel, player);
    // (another vehicle or sky since then: `update` could not tell anybody yet)
    if (picked) void this.update({ car_id, color, time_of_day, ...(accepts === undefined ? {} : { accepts }) });
  }

  /**
   * Requests that take or give up a seat go one after another, also those of an earlier stay: the server would else
   * be free to do the last one first. (At once when none is on its way: a page that is being closed has no later.)
   */
  private inTurn<T>(call: () => Promise<T>): Promise<T> {
    const wait = this.earlier(), run = wait ? wait.then(call) : call();
    const done: Promise<void> = run.then(() => undefined, () => undefined).then(() => {
      if (this.turn === done) this.turn = null;
    });
    this.turn = done;
    return run;
  }

  /** The one before is done, or is not waited for any longer (null: there is none). */
  private earlier(): Promise<void> | null {
    return this.turn && Promise.race([this.turn, new Promise<void>((r) => this.io.after(TURN_MS, r))]);
  }

  private async open(channel: string, player: StoredPlayer) {
    const stay = this.stay;
    const mine = () => stay === this.stay && this.book.code !== null;
    let socket: RoamSocket | null = null;
    try {
      socket = await this.io.connect(channel, player, {
        live: (on) => mine() && this.linked(on),
        refused: () => mine() && void this.beat(),
        event: (name, data, from) => mine() && this.heard(name, data, from),
      });
    } catch {
      /* (as none: alone once the time is up) */
    }
    if (!mine()) {
      socket?.close();
      return;
    }
    this.socket = socket;
    if (!socket) this.goSolo();
    else if (this.live) this.onEvent({ type: 'link', states: socket.states });
  }

  /** The channel is up, or lost. */
  private linked(on: boolean) {
    if (on === this.live) return;
    this.live = on;
    if (on) {
      this.stop('alone');
      this.quiet = false;
      this.tries = 0;
      this.patch({ status: 'online', error: null });
      this.look();
      if (this.socket) this.onEvent({ type: 'link', states: this.socket.states });
    } else {
      this.patch({ status: 'reconnecting' });
      this.onEvent({ type: 'link', states: null });
      this.after('alone', LOST_LINK_MS, () => this.goSolo());
    }
    // what was told while the channel was not there
    void this.beat();
  }

  /** On alone; the seat is given up, so that nobody sees an empty one, and asked for again later. */
  private goSolo() {
    const { view } = this;
    this.giveUpSeat();
    this.end();
    this.quiet = true;
    this.show({ ...NOWHERE, status: 'solo', error: view.error, city: this.seat?.city ?? null, code: view.code });
    this.tryAgain();
  }

  private tryAgain() {
    this.after('again', AGAIN_MS[Math.min(this.tries++, AGAIN_MS.length - 1)], () => void this.sitDown(this.seat?.code));
  }

  private giveUpSeat() {
    const { player } = this, { code } = this.book;
    if (code && player) void this.inTurn(() => this.io.api.leave(player, code)).catch(() => undefined);
  }

  /** The end of a stay: nothing of it goes on. */
  private end() {
    this.stay++;
    for (const cancel of this.timers.values()) cancel();
    this.timers.clear();
    const had = this.live;
    this.live = false;
    this.socket?.close();
    this.socket = null;
    if (had) this.onEvent({ type: 'link', states: null });
    this.book.clear();
    this.seen = null;
    this.heardFrom.clear();
    this.beating = this.beatAgain = this.moving = this.astray = false;
    this.wanted = null;
  }

  /**
   * The server knows no seat of this player any more: it cleared up after a long silence (the machine slept), or the
   * goodbye of an earlier page came late. Back in, to the same world if there is still room.
   */
  private lost() {
    const { code } = this.view;
    this.end();
    this.quiet = true;
    this.show({ ...NOWHERE, status: 'reconnecting', city: this.seat?.city ?? null, code });
    void this.sitDown(code ?? undefined);
  }

  /**
   * The player has come in from another page: that one has the seat, and two pages taking it from each other would go on
   * for ever. (The server says so, 410. How long it is ago that it was heard does not tell: in a sleep most clocks stand
   * still, and who wakes up may find the player on another machine, or nobody at all.)
   */
  private takenOver() {
    if (this.astray) return this.lost();
    this.end();
    this.seat = null;
    this.show({ ...NOWHERE, error: TAKEN_OVER });
  }

  // ------------------------------------------------------------------ what the player does

  /** Asks others for a battle. False: the server refused (`view.error` says why). */
  ask(what: RoamAsk) {
    return this.act((p, code) => this.io.api.ask(p, code, what));
  }

  /** Yes or no to the request that waits (`view.asked`). */
  async answer(accept: boolean) {
    const id = this.view.asked?.id;
    return !!id && (await this.idle()) && this.view.asked?.id === id && this.act((p, code) => this.io.api.answer(p, code, id, accept));
  }

  /** Takes the player's own request back (`view.asking`). */
  async withdraw() {
    const id = this.view.asking?.id;
    return !!id && (await this.idle()) && this.view.asking?.id === id && this.act((p, code) => this.io.api.withdraw(p, code, id));
  }

  /** Gives the battle up. False: it goes on (`view.error` says why), or was over already. */
  async retire() {
    const id = this.view.battle?.id, on = () => !!this.view.battle && this.view.battle.id === id && underWay(this.view.battle, this.view.selfId);
    return on() && (await this.idle()) && on() && this.act((p, code) => this.io.api.retire(p, code, id!));
  }

  /**
   * The player is home (`timeMs`: the race's clock at the finish line). Sent until the server has it: a time must not
   * get lost with a connection. False: the server does not take it.
   */
  async finish(timeMs: number): Promise<boolean> {
    const b = this.view.battle, stay = this.stay;
    if (!b || !underWay(b, this.view.selfId)) return false;
    for (;;) {
      const { player, book } = this;
      if (stay !== this.stay || !player || !book.code) return false;
      try {
        const world = await this.timed(() => this.io.api.finish(player, book.code!, b.id, timeMs));
        if (stay === this.stay) this.take(world);
        return true;
      } catch (e) {
        if (stay !== this.stay) return false;
        if (isRefusal(e) || this.clock.serverNow() > b.ends_at_ms) {
          this.patch({ error: wordsOf(e) });
          void this.beat();
          return false;
        }
        await new Promise<void>((r) => this.io.after(FINISH_AGAIN_MS, r));
      }
    }
  }

  /** The battle, or its result, has been looked at. */
  dismiss() {
    const b = this.view.battle;
    if (!b || underWay(b, this.view.selfId)) return;
    this.dismissed = b.id;
    this.patch({ battle: null });
  }

  clearError() {
    if (this.view.error) this.patch({ error: null });
  }

  /** Says one of `ROAM_PHRASES` to everybody in the world. False: not now. */
  say(phrase: number): boolean {
    const now = this.io.now();
    if (!this.live || !ROAM_PHRASES[phrase] || now - this.saidAt < SAY_EVERY_MS || !this.socket?.send('client-say', [phrase])) return false;
    this.saidAt = now;
    this.onEvent({ type: 'said', id: this.view.selfId!, phrase });
    return true;
  }

  /**
   * What the player did before has its answer. (The channel is often faster than an answer: one's own request is there to
   * be taken back while the one that made it still waits.) False: the stay is over.
   */
  private async idle(): Promise<boolean> {
    const { stay } = this;
    while (this.view.busy && stay === this.stay) await new Promise<void>((r) => this.io.after(50, r));
    return stay === this.stay;
  }

  /** A request of the player's, one at a time. What the server says no to is in `view.error`; `lost`: it had no answer. */
  private async act(call: (p: StoredPlayer, code: string) => Promise<RoamWorld>, lost?: () => void): Promise<boolean> {
    const { player, stay } = this, code = this.book.code;
    if (!player || !code || this.view.busy) return false;
    this.patch({ busy: true, error: null });
    try {
      const world = await this.timed(() => call(player, code));
      if (stay !== this.stay) return false;
      this.patch({ busy: false });
      this.take(world);
      return true;
    } catch (e) {
      if (stay !== this.stay) return false;
      this.patch({ busy: false, error: wordsOf(e) });
      // (it may have been about something that is over, or about a seat that is gone: the beat tells)
      if (isRefusal(e)) void this.beat();
      else lost?.();
      return false;
    }
  }

  // ------------------------------------------------------------------ what is known

  private get beatMs() {
    return this.live ? this.view.limits?.beat_ms ?? 25_000 : POLL_MS;
  }

  /** "Still here", and the whole world as it is for an answer. */
  private async beat() {
    const { player, stay } = this, code = this.book.code;
    if (!player || !code) return;
    if (this.beating) {
      this.beatAgain = true;
      return;
    }
    this.beating = true;
    try {
      const world = await this.timed(() => this.io.api.beat(player, code, this.io.place()));
      if (stay === this.stay) {
        this.take(world);
        if (this.wanted) void this.tellSeat();
      }
    } catch (e) {
      const no = stay === this.stay ? statusOf(e) : 0;
      if (no === 403 || no === 404) this.moving || this.lost();
      else if (no === 410) this.moving || this.takenOver();
      // (401: the pass has ended, nothing to come back with)
      else if (no === 401) {
        this.end();
        this.seat = null;
        this.show({ ...NOWHERE, error: PASS_ENDED });
      }
    } finally {
      if (stay === this.stay) {
        this.beating = false;
        const again = this.beatAgain;
        this.beatAgain = false;
        if (this.book.code) this.after('beat', again ? 0 : this.beatMs, () => void this.beat());
      }
    }
  }

  private async timed(call: () => Promise<RoamWorld>) {
    const sent = this.io.now();
    const world = await call();
    this.clock.sample(sent, world.server_time_ms, this.io.now(), world.server_took_ms);
    return world;
  }

  private take(world: RoamWorld) {
    if (this.book.take(world)) this.look();
  }

  private heard(name: string, data: unknown, from: number) {
    if (name === 'client-say') {
      const phrase = readPhrase(data), now = this.io.now();
      // (a sender who does not keep to the pace is not shown: a game's own never does that)
      if (phrase === null || !from || from === this.view.selfId || now - (this.heardFrom.get(from) ?? -Infinity) < SAY_EVERY_MS * 0.6) return;
      this.heardFrom.set(from, now);
      this.onEvent({ type: 'said', id: from, phrase });
    } else if (!from && this.book.hear(name, data)) this.look();
  }

  /** Something is known that was not before: what it means for the player, and what has to happen next. */
  private look() {
    const { book } = this, me = this.view.selfId, before = this.seen;
    const self = book.members.find((m) => m.id === me);
    if (this.moving && self?.since_ms !== this.since) return;
    // (the channel says that the seat is gone; whether there is another one is what the server answers)
    if (!self) return void this.beat();
    if (self.since_ms !== this.since) return this.takenOver();
    this.astray = false;
    this.seen = {
      members: new Map(book.members.map((m) => [m.id, m])),
      challenges: new Map(book.challenges.map((c) => [c.id, c])),
      battles: new Map(book.battles.map((b) => [b.id, b])),
    };

    const open = book.challenges.filter((c) => c.status === 'open');
    // (the newest one: the one before may still be told as over)
    const mine = book.battles.filter((b) => racerOf(b, me) && b.id !== this.dismissed && (isOn(b) || b.id === this.view.battle?.id)).at(-1) ?? null;
    this.patch({
      code: book.code,
      members: book.members,
      asking: open.find((c) => c.from === me) ?? null,
      asked: open.find((c) => c.to.some((t) => t.id === me && t.accept === null)) ?? null,
      // (a result stays until it has been looked at, also when the server does not tell it any more)
      battle: mine ?? (this.view.battle && !isOn(this.view.battle) ? this.view.battle : null),
      battles: book.battles.filter(isOn),
    });
    this.schedule();
    if (before) this.tell(before);
  }

  /** What has happened since the last look. */
  private tell(before: NonNullable<RoamSession['seen']>) {
    const { book } = this, me = this.view.selfId, stay = this.stay;
    const events: RoamEvent[] = [];
    for (const m of book.members) if (m.id !== me && !before.members.has(m.id)) events.push({ type: 'joined', member: m });
    for (const [id, m] of before.members) if (id !== me && !book.members.some((x) => x.id === id)) events.push({ type: 'left', member: m });
    for (const c of book.challenges) {
      if (!concerns(c, me)) continue;
      const was = before.challenges.get(c.id);
      if (c.status === 'open') {
        if (!was && c.to.some((t) => t.id === me && t.accept === null)) events.push({ type: 'asked', challenge: c });
        if (was && c.from === me) {
          for (const t of c.to) if (t.accept !== null && was.to.find((x) => x.id === t.id)?.accept === null) events.push({ type: 'answered', challenge: c, id: t.id, accept: t.accept });
        }
      } else if (was?.status === 'open' || (!was && c.from === me)) events.push({ type: 'settled', challenge: c });
      // (the room's code is told to those in it only, with an answer)
      if (c.room_code && !this.rooms.has(c.id)) {
        this.rooms.add(c.id);
        events.push({ type: 'room', code: c.room_code, host: c.from === me, challenge: c });
      }
    }
    for (const b of book.battles) {
      if (!racerOf(b, me) && !racerOf(before.battles.get(b.id) ?? b, me)) continue;
      const was = before.battles.get(b.id);
      if (!was) {
        if (underWay(b, me)) events.push({ type: 'battle', battle: b });
      } else if (isOn(was) && !isOn(b)) events.push({ type: 'result', battle: b });
      else if (isOn(b) && JSON.stringify(was.racers) !== JSON.stringify(b.racers)) events.push({ type: 'progress', battle: b });
    }
    // (whoever hears one may leave)
    for (const e of events) if (stay === this.stay) this.onEvent(e);
  }

  /** The server does what time brings about when somebody asks: at those moments this game does. */
  private schedule() {
    const { book } = this, me = this.view.selfId, now = this.clock.serverNow();
    if (book.missing) this.after('missing', MISSING_MS, () => void this.beat());
    else this.stop('missing');
    // a room's code comes with an answer only
    const room = book.challenges.find((c) => c.kind === 'course' && c.status === 'accepted' && !c.room_code && !this.roomsAsked.has(c.id) && (c.from === me || c.to.some((t) => t.id === me && t.accept)));
    if (room) {
      this.roomsAsked.add(room.id);
      this.after('room', 0, () => void this.beat());
    }
    // (the asker first: their request, their question)
    const c = this.view.asking ?? book.challenges.find((x) => x.status === 'open' && concerns(x, me));
    if (c) this.after('expiry', Math.max(0, c.expires_at_ms - now) + (c.from === me ? 250 : 1500), () => void this.beat());
    else this.stop('expiry');
    const b = this.view.battle;
    if (b && isOn(b)) this.after('close', Math.max(0, b.ends_at_ms - now) + 250, () => void this.beat());
    else this.stop('close');
  }

  // ------------------------------------------------------------------ helpers

  private patch(p: Partial<RoamView>) {
    // (coming back in the background: shown once it has worked)
    if (this.quiet && this.view.status === 'solo') {
      const { status: _, members: _m, ...rest } = p;
      p = rest;
    }
    this.show({ ...this.view, ...p });
  }

  private show(v: RoamView) {
    this.view = v;
    this.onView(v);
  }

  private after(name: string, ms: number, fn: () => void) {
    this.stop(name);
    this.timers.set(name, this.io.after(ms, () => {
      this.timers.delete(name);
      fn();
    }));
  }

  private stop(name: string) {
    this.timers.get(name)?.();
    this.timers.delete(name);
  }
}
