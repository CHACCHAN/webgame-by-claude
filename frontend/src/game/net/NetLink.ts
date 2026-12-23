import { decodeState, encodeState, SEQ_MOD, type NetState } from './codec';
import { isGunEvent } from './gunEvents';
import { PeerReceiver, type LagMode, type PeerNetStats } from './PeerReceiver';
import { ImpairedTransport, type ImpairConfig, type NetTransport, type Timers } from './transport';

/** What the game fills in of a packet; the link adds the sequence number, the stamps and the clock echo. */
export type LocalState = Omit<NetState, 'seq' | 't' | 'age' | 'echo'> & {
  /** the moment of the pose on our clock (ms) */
  at: number;
};

/**
 * The engine's end of the car-state exchange of an online race: numbers the outgoing packets, answers the
 * peers' clock exchanges, and hands each incoming packet to its sender's `PeerReceiver`. It runs on any
 * `NetTransport` and has no DOM in it (the replay tool drives it on a simulated clock).
 */
export class NetLink {
  /** our player id (echoes addressed to it are ours) */
  selfId = 0;
  /** how the peers' cars are timed (see `LagMode`) */
  mode: LagMode = 'present';
  sent = 0;
  /** packets that were not one of ours (another build, garbage) */
  rejected = 0;
  /**
   * What is not a car state but an event of the race (a tank's shot or hit, `gunEvents.ts`), from a member of the
   * race: the game's to judge. Events travel on the same transport as the states, told apart by their first number.
   */
  onEvent: ((from: number, data: number[]) => void) | null = null;
  /**
   * Whose clock matters most right now (the free mode: who is near, or raced against): every second clock answer is
   * for one of those. A packet carries one answer, and with 23 others each would wait 23 packets for the next.
   */
  favour: ((id: number) => boolean) | null = null;
  private inner: NetTransport | null = null;
  private transport: NetTransport | null = null;
  private impairment: ImpairConfig | null = null;
  private peers = new Map<number, PeerReceiver>();
  private seq = 0;
  /** whose clock is answered next: of all, of the favoured, and whether it is their turn */
  private turn = 0;
  private turnFirst = 0;
  private first = false;

  constructor(
    private now: () => number = () => performance.now(),
    private timers?: Timers,
    private random?: () => number,
  ) {}

  /** The receiving end for a player of the race (made on first use). */
  peer(id: number) {
    let p = this.peers.get(id);
    if (!p) {
      p = new PeerReceiver(id);
      p.mode = this.mode;
      this.peers.set(id, p);
    }
    return p;
  }

  drop(id: number) {
    this.peers.delete(id);
  }

  clear() {
    this.peers.clear();
  }

  /** The transport to use from now on (null: none; the peers' cars then coast to a stop). */
  attach(transport: NetTransport | null) {
    if (this.transport) this.transport.onReceive = null;
    if (this.inner) this.inner.onReceive = null;
    this.inner = transport;
    this.transport = transport && this.impairment ? new ImpairedTransport(transport, this.impairment, this.timers, this.random) : transport;
    if (this.transport) this.transport.onReceive = (from, data) => this.receive(from, data);
  }

  /** Makes the network worse on purpose (testing; null: as it is). Also `?netsim=` and `window.__game.net.impair`. */
  impair(config: ImpairConfig | null) {
    this.impairment = config;
    this.attach(this.inner);
  }

  get impaired() {
    return this.impairment;
  }

  setMode(mode: LagMode) {
    this.mode = mode;
    for (const p of this.peers.values()) p.mode = mode;
  }

  /** there is something to send on right now */
  get connected() {
    return !!this.transport?.ready;
  }

  /** Sends our car's state. False when there was nothing to send it on. */
  send(state: LocalState) {
    const transport = this.transport;
    if (!transport?.ready) return false;
    const t = this.now();
    const { at, ...rest } = state;
    const st: NetState = { ...rest, seq: this.seq, t, age: Math.max(0, t - at) };
    this.seq = (this.seq + 1) % SEQ_MOD;
    // one peer's clock exchange per packet, in turn: with four peers each still gets an answer six times a second
    const heard = [...this.peers.values()].filter((p) => p.lastHeard > 0 && t - p.lastHeard < 2000);
    if (heard.length) {
      const first = this.favour && (this.first = !this.first) ? heard.filter((p) => this.favour!(p.id)) : [];
      const p = first.length ? first[this.turnFirst++ % first.length] : heard[this.turn++ % heard.length];
      st.echo = { id: p.id, t: p.lastStamp, hold: t - p.lastHeard };
    }
    transport.send(encodeState(st));
    this.sent++;
    return true;
  }

  /** Sends an event of the race (an array of whole numbers, `gunEvents.ts`). False when there was nothing to send it on. */
  sendEvent(data: number[]) {
    if (!this.transport?.ready) return false;
    this.transport.send(data);
    return true;
  }

  stats(): PeerNetStats[] {
    return [...this.peers.values()].map((p) => p.stats());
  }

  private receive(from: number, data: unknown) {
    const peer = from === this.selfId ? undefined : this.peers.get(from);
    if (!peer) return;
    if (isGunEvent(data)) {
      this.onEvent?.(from, data);
      return;
    }
    const st = decodeState(data);
    if (!st) {
      this.rejected++;
      return;
    }
    peer.receive(st, this.now(), this.selfId);
  }
}
