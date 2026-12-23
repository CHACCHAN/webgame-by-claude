import type { Vector3 } from 'three';
import { CAR_SPECS, type CarId } from '../vehicle/carSpecs';
import type { PhysicsWorld, RAPIER } from '../vehicle/PhysicsWorld';
import { NetLink, type LocalState } from './NetLink';
import { newPose, type TrackPose } from './PeerTrack';
import type { PeerNetStats } from './PeerReceiver';
import { ProxyCar } from './ProxyCar';
import { RemoteBody } from './RemoteBody';
import { fairRate, Pacer, RANGE, RELAY_BUDGET, wantedRates, type Placed } from './roamRate';
import type { NetTransport } from './transport';

/** Who is in the street scene (App\Models\RoamMember; `store/roam.ts` passes the server's list on). */
export interface RoamSeatInfo {
  id: number;
  name: string;
  slot: number;
  car_id: CarId;
  color: string | null;
  /** where the server last heard of them (to 10 m; null: nowhere), good for the map until their own packets come */
  x: number | null;
  z: number | null;
}

/** Another player's vehicle, as the engine draws it. The object stays the same as long as they sit in it. */
export interface RoamPeer {
  readonly id: number;
  readonly name: string;
  /** their seat, 0 … 23 (its colour) */
  readonly slot: number;
  readonly car: CarId;
  readonly color: string | null;
  /** where to draw it this frame, with what `RemoteRacers` needs besides (steer, brake, engine, gun); of `frame` */
  readonly pose: TrackPose;
  /** metres from our own vehicle */
  distance: number;
  /** racing against somebody; `rival`: against us */
  inBattle: boolean;
  rival: boolean;
  /** can be touched right now */
  solid: boolean;
  /** ms since they were last heard */
  silent: number;
  /** in a battle: metres come along its route, and their time once they are home (their own word: the HUD's order; the server has the result) */
  s: number;
  fin: number | null;
}

export type RoamNetEvent =
  /** came within reach (60 m), or went out of it again */
  | { type: 'near' | 'far'; peer: RoamPeer }
  /** can be drawn from now on, or not any more (not heard for a while, or gone from the world) */
  | { type: 'shown' | 'hidden'; peer: RoamPeer };

/** in reach for a word or a battle request up to here (m), out of it again from there */
export const REACH = RANGE.near;
const REACH_END = 75;
/** a vehicle has a body to bump into as long as it is within this distance (m); it loses it further away */
const BODY_AT = 120;
const BODY_END = 160;
/** not heard for so long (ms): it is not there on its own screen either */
const HIDE_MS = 5000;
/** how often (ms) it is worked out anew how much to send */
const RATE_EVERY = 100;

interface Entry {
  peer: RoamPeer;
  body: RemoteBody;
  shown: boolean;
  near: boolean;
}

const _scratch = newPose();
/** metres round a vehicle's middle in which another one's body would stand in it */
const radius = (car: CarId) => Math.hypot(CAR_SPECS[car].size.length, CAR_SPECS[car].size.width) / 2;

/**
 * The other vehicles of a street scene in the free mode: up to 23 on one channel, through the same receive code as an
 * online race (`NetLink` → `PeerReceiver` → `RemoteBody` / `ProxyCar`), so a touch is seen by both at the same moment
 * here too. What is different: a vehicle sends only as often as somebody needs it (`roamRate.ts`), only those near
 * have a body, and who is in a battle is solid only to those in the same one.
 *
 * The engine's order, as with `RemoteRacers`: `step` before each physics step, `send` once after them, `frame` once
 * per drawn frame, then `peers()`. No DOM and no scene in it (`tools/roam-*.ts` and `roamNet.test.ts` run it in Node).
 */
export class RoamNet {
  readonly link: NetLink;
  private entries = new Map<number, Entry>();
  private battles: ReadonlyMap<number, number> = new Map();
  private physics: Pick<PhysicsWorld, 'world'> | null = null;
  private listeners = new Set<(e: RoamNetEvent) => void>();
  private pacer = new Pacer();
  private own: { car: CarId; x: number; z: number; vx: number; vz: number } | null = null;
  private ratedAt = -Infinity;
  /** states a second we send now, what the nearest of the others is worth, and the crowd's limit */
  rate = 0;
  wanted = 0;
  cap = Infinity;
  /** what that limit is shared out from (messages a second; tools/roam-load.ts tries others: everybody has to use the same) */
  budget = RELAY_BUDGET;

  /** `link`: the game's own (`Game.net`), so that its readout (N key) and its impairment (`?netsim=`) work here too */
  constructor(link?: NetLink, private now: () => number = () => performance.now()) {
    this.link = link ?? new NetLink(now);
    this.link.favour = (id) => {
      const e = this.entries.get(id);
      return !!e && (e.peer.rival || e.peer.distance <= RANGE.mid);
    };
  }

  // ------------------------------------------------------------------ who is there (store/roam.ts)

  /** Everybody in the world, ourselves included. Whoever has changed the vehicle is another one from now on. */
  setMembers(members: readonly RoamSeatInfo[], selfId: number | null) {
    this.link.selfId = selfId ?? 0;
    for (const [id, e] of this.entries) {
      const m = members.find((x) => x.id === id);
      if (!m || id === selfId || m.car_id !== e.peer.car || m.color !== e.peer.color || m.name !== e.peer.name || m.slot !== e.peer.slot) this.drop(id, e);
    }
    for (const m of members) {
      if (m.id === selfId || this.entries.has(m.id)) continue;
      const pose = newPose();
      if (m.x !== null && m.z !== null) pose.position.set(m.x, 0, m.z);
      const peer: RoamPeer = {
        id: m.id, name: m.name, slot: m.slot, car: m.car_id, color: m.color, pose,
        distance: m.x !== null && m.z !== null && this.own ? Math.hypot(m.x - this.own.x, m.z - this.own.z) : Infinity,
        inBattle: false, rival: false, solid: false, silent: Infinity, s: 0, fin: null,
      };
      this.entries.set(m.id, { peer, body: new RemoteBody(this.link.peer(m.id), _scratch), shown: false, near: false });
    }
    this.markBattles();
    this.ratedAt = -Infinity;
  }

  /** Who is racing whom: player → the battle they are under way in (neither home nor out). */
  setBattles(battles: ReadonlyMap<number, number>) {
    this.battles = battles;
    this.markBattles();
    this.ratedAt = -Infinity;
  }

  private markBattles() {
    const ours = this.battles.get(this.link.selfId) ?? 0;
    for (const { peer } of this.entries.values()) {
      const theirs = this.battles.get(peer.id) ?? 0;
      peer.inBattle = theirs > 0;
      peer.rival = theirs > 0 && theirs === ours;
    }
  }

  /** What the states go over (null: nothing; the others coast to a stop and are hidden after a while). */
  attach(states: NetTransport | null) {
    this.link.attach(states);
    this.pacer.reset();
  }

  /** The end of a stay in the world: nobody is there any more. */
  clear() {
    this.setMembers([], null);
    this.battles = new Map();
    this.own = null;
    this.pacer.reset();
  }

  // ------------------------------------------------------------------ the engine

  /** The world the vehicles bump into each other in (null: none; call it before that world is freed). */
  enablePhysics(physics: Pick<PhysicsWorld, 'world'> | null) {
    if (physics === this.physics) return;
    if (this.physics) for (const e of this.entries.values()) this.unbody(e);
    this.physics = physics;
  }

  /** Physics step: every body goes where its vehicle is at `at` (ms, our clock; see `RemoteBody.step`). */
  step(at: number, now: number, localCar: Vector3 | null, timeScale = 1) {
    for (const { peer, body } of this.entries.values()) {
      if (!body.proxy) continue;
      // (free with free, a battle's racers among themselves)
      if ((this.battles.get(peer.id) ?? 0) !== (this.battles.get(this.link.selfId) ?? 0)) body.proxy.ghost(now + 100);
      body.step(at, now, localCar, timeScale);
    }
  }

  /**
   * Our own vehicle's state, handed in every frame after the physics; it goes out when it is due. `urgent`: it was hit
   * just now, which nobody can foresee. True when it was sent.
   */
  send(state: LocalState, car: CarId, urgent = false) {
    this.own = { car, x: state.p[0], z: state.p[2], vx: state.vel[0], vz: state.vel[2] };
    if (!this.entries.size) return false;
    const now = this.now();
    if (now - this.ratedAt >= RATE_EVERY) this.work(now);
    if (!this.link.connected) return false;
    const gap = this.pacer.due(now, this.rate, urgent);
    return gap > 0 && this.link.send({ ...state, gap });
  }

  /** How often our states are worth sending: to the closest of the others, and in this crowd. */
  private work(now: number) {
    this.ratedAt = now;
    const own = this.own!;
    const all: Placed[] = [{ ...own, battle: this.battles.get(this.link.selfId) ?? 0 }];
    for (const { peer } of this.entries.values()) {
      const p = peer.pose;
      // (whom we have not heard, and the server neither: far away until we know better)
      const known = peer.silent < Infinity || peer.distance < Infinity;
      all.push({ x: known ? p.position.x : 1e6, z: known ? p.position.z : 1e6, vx: p.velocity.x, vz: p.velocity.z, battle: this.battles.get(peer.id) ?? 0 });
    }
    const wants = wantedRates(all);
    this.wanted = wants[0];
    this.cap = fairRate(wants, this.budget);
    this.rate = Math.min(this.wanted, this.cap);
  }

  /**
   * Per drawn frame: everybody where they are at `at` (ms, our clock: the moment our own vehicle is drawn at),
   * `wallMs` after the last frame. `own`: where that is (null: nowhere yet).
   */
  frame(at: number, wallMs: number, own: { x: number; y: number; z: number } | null) {
    const now = this.now();
    for (const e of this.entries.values()) {
      const { peer, body } = e;
      const heard = body.frame(at, wallMs, peer.pose);
      peer.silent = heard ? Math.max(0, now - body.rx.lastHeard) : Infinity;
      const newest = body.rx.track.newest;
      peer.s = newest?.s ?? 0;
      peer.fin = newest?.fin ?? null;
      const p = peer.pose.position;
      peer.distance = own && (heard || p.x || p.z) ? Math.hypot(p.x - own.x, heard ? p.y - own.y : 0, p.z - own.z) : Infinity;

      const shown = heard && peer.silent < HIDE_MS;
      if (this.physics) {
        if (!body.proxy && shown && peer.distance < BODY_AT) {
          body.proxy = new ProxyCar(this.physics, CAR_SPECS[peer.car], p, peer.pose.quaternion);
          // (it may have come into being inside us: not solid until it is clear)
          body.proxy.clearance = Math.max(5, radius(peer.car) + (this.own ? radius(this.own.car) : 0));
          body.proxy.ghost(now);
        } else if (body.proxy && (!shown || peer.distance > BODY_END)) this.unbody(e);
      }
      peer.solid = !!body.proxy?.collider.isEnabled();

      if (shown !== e.shown) {
        e.shown = shown;
        this.emit({ type: shown ? 'shown' : 'hidden', peer });
      }
      const near = shown && peer.distance <= (e.near ? REACH_END : REACH);
      if (near !== e.near) {
        e.near = near;
        this.emit({ type: near ? 'near' : 'far', peer });
      }
    }
  }

  /** The others' vehicles to draw: everybody heard of lately, the nearest first. */
  peers(): RoamPeer[] {
    return [...this.entries.values()].filter((e) => e.shown).map((e) => e.peer).sort((a, b) => a.distance - b.distance);
  }

  /** A player of this world by id, drawn or not (null: not here). */
  peer(id: number): RoamPeer | null {
    return this.entries.get(id)?.peer ?? null;
  }

  /** Near enough for a word or a battle request (`metres`: another distance). */
  inRange(id: number, metres: number = REACH) {
    const e = this.entries.get(id);
    return !!e?.shown && (metres === REACH ? e.near : e.peer.distance <= metres);
  }

  /** The bodies of the others (what the contact sounds, the camera and a shell ask for). */
  colliders(): RAPIER.Collider[] {
    const out: RAPIER.Collider[] = [];
    for (const { body } of this.entries.values()) if (body.proxy) out.push(body.proxy.collider);
    return out;
  }

  proxyOf(id: number): { body: RAPIER.RigidBody; collider: RAPIER.Collider } | null {
    return this.entries.get(id)?.body.proxy ?? null;
  }

  /** Our own vehicle was put somewhere: nobody is solid until clear of it (`until`: ms, our clock, at the earliest). */
  ghostAll(until: number) {
    for (const { body } of this.entries.values()) body.proxy?.ghost(until);
  }

  /** Where our vehicle was last (for the beat; `RoamIO.place`). */
  get place(): { x: number; z: number } | null {
    return this.own && { x: this.own.x, z: this.own.z };
  }

  on(f: (e: RoamNetEvent) => void) {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }

  /** For the readout: what goes out, what the whole world's states come to when they are passed on (messages a second), every link. */
  stats(): { rate: number; wanted: number; cap: number; relayed: number; peers: PeerNetStats[] } {
    const peers = this.link.stats();
    const others = this.entries.size;
    return { rate: this.rate, wanted: this.wanted, cap: this.cap, relayed: (this.rate + peers.reduce((s, p) => s + (p.received ? p.rate : 0), 0)) * others, peers };
  }

  private emit(e: RoamNetEvent) {
    for (const f of this.listeners) f(e);
  }

  private unbody(e: Entry) {
    e.body.proxy?.dispose();
    e.body.proxy = null;
    e.peer.solid = false;
  }

  private drop(id: number, e: Entry) {
    this.unbody(e);
    this.entries.delete(id);
    this.link.drop(id);
    if (e.near) this.emit({ type: 'far', peer: e.peer });
    if (e.shown) this.emit({ type: 'hidden', peer: e.peer });
  }
}
