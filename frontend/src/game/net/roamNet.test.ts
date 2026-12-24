import { beforeAll, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { initRapier, RAPIER } from '../vehicle/PhysicsWorld';
import type { CarId } from '../vehicle/carSpecs';
import type { LocalState } from './NetLink';
import { RoamNet, type RoamNetEvent, type RoamSeatInfo } from './RoamNet';
import type { NetTransport } from './transport';

beforeAll(async () => {
  await initRapier();
});

const STEP = 1000 / 120, FRAME = 1000 / 60, DELAY = 40;

/** One player's vehicle: a place and a velocity at every moment (ms). */
type Way = (t: number) => { x: number; z: number; vx: number; vz: number };
const ends = new Map<number, NetTransport>();
const straight = (x: number, z: number, vx = 0, vz = 0): Way => (t) => ({ x: x + (vx * t) / 1000, z: z + (vz * t) / 1000, vx, vz });

/** So many games in one street scene, on a relay that takes 40 ms, all on one clock of the test's. */
class Street {
  t = 0;
  /** packets handed in, and passed on */
  sent = 0;
  relayed = 0;
  readonly games: { id: number; net: RoamNet; world: RAPIER.World; way: Way; car: CarId; events: string[]; hit: boolean; silent: boolean; body: RAPIER.RigidBody; opened: number }[] = [];
  private queue: { at: number; go: () => void }[] = [];
  private battles = new Map<number, number>();

  constructor(ways: Way[], cars: CarId[] = []) {
    ways.forEach((way, k) => this.games.push(this.open(k + 1, way, cars[k] ?? 'hayate')));
    this.members();
  }

  /** a page of a player's, with a clock of its own that starts now */
  private open(id: number, way: Way, car: CarId) {
    const opened = this.t, world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = STEP / 1000;
    const net = new RoamNet(undefined, () => this.t - opened), events: string[] = [];
    const states: NetTransport = {
      ready: true, onReceive: null,
      send: (d) => {
        this.sent++;
        this.queue.push({ at: this.t + DELAY, go: () => this.games.forEach((g) => {
          if (g.id === id) return;
          this.relayed++;
          ends.get(g.id)!.onReceive?.(id, d);
        }) });
      },
    };
    ends.set(id, states);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    net.on((e: RoamNetEvent) => events.push(`${e.type} ${e.peer.id}`));
    net.attach(states);
    net.enablePhysics({ world });
    return { id, net, world, way, car, events, hit: false, silent: false, body, opened };
  }

  /** the player's page is gone without a word, and they come in again from another one */
  reopen(id: number) {
    const g = this.games[id - 1];
    this.games[id - 1] = this.open(id, g.way, g.car);
    this.members();
  }

  seats(): RoamSeatInfo[] {
    return this.games.map((g) => ({ id: g.id, name: `P${g.id}`, slot: g.id - 1, car_id: g.car, color: null, x: null, z: null }));
  }

  members(seats = this.seats()) {
    for (const g of this.games) g.net.setMembers(seats, g.id);
  }

  battle(of: Record<number, number>) {
    this.battles = new Map(Object.entries(of).map(([id, b]) => [Number(id), b]));
    for (const g of this.games) g.net.setBattles(this.battles);
  }

  private state(way: Way, at: number): LocalState {
    const p = way(at), q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(p.vx, p.vz));
    return { at, p: [p.x, 0.5, p.z], q: [q.x, q.y, q.z, q.w], vel: [p.vx, 0, p.vz], w: [0, 0, 0], acc: [0, 0, 0], st: 0, s: 0, br: 0, ep: 0, th: 0, rp: 0 };
  }

  /** frames of 60 a second, two physics steps each, as the engine does them */
  run(ms: number, each?: () => void) {
    for (const until = this.t + ms; this.t < until; ) {
      this.t += FRAME;
      for (;;) {
        const k = this.queue.findIndex((q) => q.at <= this.t);
        if (k < 0) break;
        this.queue.splice(k, 1)[0].go();
      }
      for (const g of this.games) {
        const own = g.way(this.t), now = this.t - g.opened;
        for (const end of [now - STEP, now]) {
          g.net.step(end, now, new Vector3(own.x, 0.5, own.z));
          g.world.step();
        }
        if (!g.silent) g.net.send({ ...this.state(g.way, this.t), at: now }, g.car, g.hit);
        g.hit = false;
        g.net.frame(now, FRAME, { x: own.x, y: 0.5, z: own.z });
      }
      each?.();
    }
  }

  /** how far game `a` draws `b` from where it is */
  error(a: number, b: number) {
    const p = this.games[a - 1].net.peer(b)!.pose.position, w = this.games[b - 1].way(this.t);
    return Math.hypot(p.x - w.x, p.z - w.z);
  }
}

describe('RoamNet', () => {
  it('sends as often as the distance asks for, and shows a car coming up from afar without a jump', () => {
    // 1.4 km apart, 40 m/s each towards the other, passing 4 m to the side
    const s = new Street([straight(0, 0, 40), straight(1400, 4, -40)]);
    const rates: [number, number][] = [];
    let worst = 0, step = 0;
    let last: Vector3 | null = null;
    // (once a second at first: two or three packets until the clocks have been compared)
    s.run(3000);
    s.run(24_000, () => {
      const peer = s.games[0].net.peer(2)!;
      rates.push([peer.distance, s.games[0].net.rate]);
      worst = Math.max(worst, s.error(1, 2));
      if (last) step = Math.max(step, Math.abs(peer.pose.position.distanceTo(last) - 40 * (FRAME / 1000)));
      last = peer.pose.position.clone();
    });
    const at = (from: number, to: number) => [...new Set(rates.filter(([d]) => d > from && d < to).map(([, r]) => r))];
    expect(at(700, 2000)).toEqual([1]);
    expect(at(290, 590)).toEqual([4]);
    expect(at(150, 190)).toEqual([12]);
    expect(at(0, 55)).toEqual([30]);
    // (both drive evenly: whatever error there is would come of the rates)
    expect(worst).toBeLessThan(0.05);
    expect(step).toBeLessThan(0.05);
    // 27 s at the lowest rates that do
    expect(s.sent).toBeLessThan(2 * 24 * 12);
  });

  it('gives a body to who is near, and takes it away again', () => {
    const s = new Street([straight(0, 0, 0), straight(-300, 6, 30)]);
    const net = s.games[0].net, seen: string[] = [];
    s.run(20_000, () => {
      const p = net.peer(2)!;
      seen.push(`${Math.round(p.distance / 20) * 20}:${p.solid}`);
      expect(net.colliders().length).toBe(net.proxyOf(2) ? 1 : 0);
      if (p.distance < 100 && s.t > 1000) expect(net.proxyOf(2)).not.toBeNull();
      if (p.distance > 165) expect(net.proxyOf(2)).toBeNull();
    });
    expect(seen).toContain('100:true');
    expect(seen).not.toContain('200:true');
    expect(s.games[0].world.bodies.len()).toBe(1);
    expect(s.games[0].events).toEqual(['shown 2', 'near 2', 'far 2']);
    expect(net.inRange(2)).toBe(false);
    expect(net.inRange(2, 400)).toBe(true);
    expect(net.inRange(7, 400)).toBe(false);
  });

  it('is solid between the free, and between the racers of one battle only', () => {
    const s = new Street([straight(0, 0), straight(20, 0), straight(0, 20), straight(20, 20)]);
    const solid = (a: number) => [1, 2, 3, 4].filter((id) => id !== a && s.games[a - 1].net.peer(id)!.solid);
    s.run(1000);
    expect([1, 2, 3, 4].map(solid)).toEqual([[2, 3, 4], [1, 3, 4], [1, 2, 4], [1, 2, 3]]);
    s.battle({ 1: 9, 2: 9 });
    s.run(500);
    expect([1, 2, 3, 4].map(solid)).toEqual([[2], [1], [4], [3]]);
    const peers = s.games[0].net.peers();
    expect(peers.map((p) => [p.id, p.inBattle, p.rival])).toEqual(expect.arrayContaining([[2, true, true], [3, false, false], [4, false, false]]));
    s.battle({ 1: 9, 2: 9, 3: 10, 4: 10 });
    s.run(500);
    expect([1, 3].map(solid)).toEqual([[2], [4]]);
    expect(s.games[0].net.peer(3)).toMatchObject({ inBattle: true, rival: false });
    s.battle({});
    s.run(500);
    expect(solid(1)).toEqual([2, 3, 4]);
    // racing each other they send in full, however far apart
    const far = new Street([straight(0, 0, 15), straight(3000, 0, 15)]);
    far.run(1000);
    expect(far.games[0].net.rate).toBe(1);
    far.battle({ 1: 5, 2: 5 });
    far.run(200);
    expect(far.games[0].net.rate).toBe(30);
  });

  it('is not solid to somebody it stands in, until they are clear of each other', () => {
    // the second one comes into being inside the first (a respawn), and drives off
    const s = new Street([straight(0, 0), (t) => (t < 3000 ? { x: 1, z: 0, vx: 0, vz: 0 } : { x: 1 + (t - 3000) / 200, z: 0, vx: 5, vz: 0 })], ['t14', 't14']);
    const p = () => s.games[0].net.peer(2)!;
    s.run(2900);
    expect(s.games[0].net.proxyOf(2)).not.toBeNull();
    expect(p().solid).toBe(false);
    // (two tanks of 8.7 m: 5 m, enough for two cars, would leave them in each other)
    s.run(1500);
    expect(p().distance).toBeGreaterThan(6);
    expect(p().solid).toBe(false);
    s.run(6000);
    expect(p().solid).toBe(true);
    // our own respawn: nobody is solid for a moment
    s.games[0].net.ghostAll(s.t + 1000);
    s.run(500);
    expect(p().solid).toBe(false);
    s.run(1000);
    expect(p().solid).toBe(true);
  });

  it('takes who falls silent off the street, and back on', () => {
    const s = new Street([straight(0, 0), straight(30, 0)]);
    s.run(1000);
    s.games[1].silent = true;
    s.run(2500);
    expect(s.games[0].net.peers()).toHaveLength(1);
    expect(s.games[0].net.peer(2)!.solid).toBe(false);
    s.run(3000);
    expect(s.games[0].net.peers()).toEqual([]);
    expect(s.games[0].world.bodies.len()).toBe(1);
    expect(s.games[0].events).toEqual(['shown 2', 'near 2', 'hidden 2', 'far 2']);
    s.games[1].silent = false;
    s.run(500);
    expect(s.games[0].net.inRange(2)).toBe(true);
    expect(s.games[0].events.slice(4)).toEqual(['shown 2', 'near 2']);
  });

  it('follows the list: gone is gone, and another vehicle is another one', () => {
    const s = new Street([straight(0, 0), straight(30, 0), straight(0, 30)]);
    s.run(500);
    const net = s.games[0].net, two = net.peer(2);
    s.members();
    expect(net.peer(2)).toBe(two);
    s.games[1].car = 'e231';
    s.members();
    expect(net.peer(2)).not.toBe(two);
    expect(net.peers().map((p) => p.id)).toEqual([3]);
    s.run(300);
    expect(net.peer(2)).toMatchObject({ car: 'e231' });
    expect(net.peers()).toHaveLength(2);
    s.members(s.seats().filter((m) => m.id !== 3));
    expect(net.peer(3)).toBeNull();
    s.run(200);
    expect(net.peers().map((p) => p.id)).toEqual([2]);
    net.enablePhysics(null);
    expect(s.games[0].world.bodies.len()).toBe(1);
    net.clear();
    expect(net.peers()).toEqual([]);
    expect(net.place).toBeNull();
  });

  it('shows who comes in again from another page, whose packets and clock begin anew', () => {
    const s = new Street([straight(0, 0), straight(30, 0, 2)]);
    s.run(20_000);
    expect(s.games[0].net.inRange(2, 100)).toBe(true);
    // (same player, vehicle, paint and seat: only the sitting is another)
    s.reopen(2);
    s.run(1000);
    expect(s.games[1].net.peers()).toHaveLength(1);
    expect(s.games[0].net.peers()).toHaveLength(1);
    expect(s.error(1, 2)).toBeLessThan(0.05);
  });

  it('tells a hit at once', () => {
    const s = new Street([straight(0, 0, 10), straight(0, 400, 10)]);
    s.run(2000);
    expect(s.games[0].net.rate).toBe(4);
    const before = s.games[0].net.link.sent;
    s.run(FRAME * 8);
    s.games[0].hit = true;
    const quiet = s.games[0].net.link.sent;
    s.run(FRAME / 2);
    expect(s.games[0].net.link.sent).toBe(quiet + 1);
    expect(quiet - before).toBeLessThanOrEqual(1);
  });

  it('keeps a crowd of 24 within what the relay is to carry, and still shows everybody close to where they are', () => {
    // everyone on a circle of 25 m, at 30 km/h: all of them within 60 m of each other
    const ways = Array.from({ length: 24 }, (_, k): Way => (t) => {
      const a = (k * Math.PI) / 12 + (t / 1000) * (8.3 / 25);
      return { x: 25 * Math.cos(a), z: 25 * Math.sin(a), vx: -8.3 * Math.sin(a), vz: 8.3 * Math.cos(a) };
    });
    const s = new Street(ways);
    s.run(1500);
    s.sent = s.relayed = 0;
    let worst = 0;
    s.run(4000, () => {
      for (const p of s.games[0].net.peers()) worst = Math.max(worst, s.error(1, p.id));
    });
    expect(s.relayed / 4).toBeLessThan(4000);
    expect(s.relayed / 4).toBeGreaterThan(3000);
    expect(s.games[0].net.peers()).toHaveLength(23);
    // (no acceleration in these packets: a bend of 2.8 m/s² missed for a sixth of a second)
    expect(worst).toBeLessThan(0.12);
    const stats = s.games[0].net.stats();
    expect(stats.wanted).toBe(30);
    expect(stats.rate).toBeCloseTo(3600 / 23 / 24, 6);
    expect(stats.relayed).toBeGreaterThan(3000);
    expect(stats.relayed).toBeLessThan(4300);
  });
});
