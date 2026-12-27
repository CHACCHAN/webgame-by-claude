// The vehicles that stand parked near the player, out of what `parking.ts` found on each sheet (the worker tells it once),
// and the lines painted between the bays round him. The vehicles are among the traffic's (`Traffic.parked`): drawn,
// shaded, solid and pushed about like those that drive. No renderer here.
import type * as THREE from 'three';
import { SHEET } from '../format';
import type { Kind } from './fleet';
import { BAY, BUS, HOW, STAND, STRIPE } from './parking';
import { wanted } from './schedule';
import { Car, MODE, type Build, type Ground, type Traffic } from './Traffic';

/** m: a vehicle is there from here on, and until it is so far away; the lines between the bays up to here */
const NEAR = 215, FAR = 240, LINES = 95;
/** s, and m the eye moves, between two looks round; lines drawn at once */
const EVERY = 0.5, STEP = 14, MOST = 320;
/** m: a longer vehicle does not go into a bay */
const LONG = 5.1;

interface Told {
  /** the sheet's corner (m) */
  x: number;
  z: number;
  stands: Float32Array;
  stripes: Float32Array;
  cars: (Car | null)[];
}

export class Parked {
  /** the lines to be drawn: x, y, z of both ends; how many; goes up when they change */
  readonly lines = new Float32Array(MOST * 6);
  count = 0;
  stamp = 0;

  private readonly sheets = new Map<string, Told>();
  /** which kinds there are, by the dice */
  private readonly pick: { type: number; upTo: number }[] = [];
  /** … and of those that stop at a kerb for a moment */
  private readonly drops: { type: number; upTo: number }[] = [];
  /** … and of those that wait at the kerbs for a fare */
  private readonly taxis: { type: number; upTo: number }[] = [];
  /** what stands at its terminal, −1 = none */
  private readonly bus: number;
  private last = -1e9;
  private x = NaN;
  private z = NaN;

  constructor(private readonly traffic: Traffic, private readonly fleet: readonly Kind[], private readonly builds: readonly Build[], private readonly ground: Ground) {
    const fit = fleet.map((k) => (k.heavy || k.length > LONG ? 0 : (k.parks ?? k.share))), sum = fit.reduce((a, b) => a + b, 0) || 1;
    const calls = fleet.reduce((a, k) => a + (k.drops ?? 0), 0) || 1, cabs = fleet.reduce((a, k) => a + (k.waits ? k.share : 0), 0) || 1;
    let upTo = 0, till = 0, rank = 0;
    fleet.forEach((k, type) => k.waits && this.taxis.push({ type, upTo: (rank += k.share / cabs) }));
    fleet.forEach((k, type) => k.drops && this.drops.push({ type, upTo: (till += k.drops / calls) }));
    this.bus = fleet.findIndex((k) => k.heavy?.calls);
    fit.forEach((s, type) => s && this.pick.push({ type, upTo: (upTo += s / sum) }));
  }

  tell(name: string, stands: Float32Array, stripes: Float32Array) {
    const [i, j] = name.split('_').map(Number);
    if (this.sheets.has(name)) return;
    this.sheets.set(name, { x: i * SHEET, z: j * SHEET, stands, stripes, cars: Array.from({ length: stands.length / STAND }, () => null) });
    this.last = -1e9;
  }

  /** The player went somewhere else at once: the traffic has dropped them all. */
  clear() {
    for (const s of this.sheets.values()) s.cars.fill(null);
    (this.last = -1e9), (this.x = NaN);
  }

  update(time: number, eye: THREE.Vector3) {
    if (time - this.last < EVERY && Math.hypot(eye.x - this.x, eye.z - this.z) < STEP) return;
    (this.last = time), (this.x = eye.x), (this.z = eye.z);
    const { traffic } = this;
    this.count = 0;
    for (const s of this.sheets.values()) {
      if (Math.hypot(Math.max(0, Math.abs(eye.x - s.x - SHEET / 2) - SHEET / 2), Math.max(0, Math.abs(eye.z - s.z - SHEET / 2) - SHEET / 2)) > FAR + STEP) continue;
      for (let k = 0, i = 0; i < s.stands.length; k++, i += STAND) {
        const x = s.stands[i], z = s.stands[i + 1], d = Math.hypot(x - eye.x, z - eye.z), c = s.cars[k];
        if (c) {
          // (one that was pushed away stays as long as it is seen)
          if (d > FAR && (c.mode === MODE.parked || !traffic.seen(c.x, c.y, c.z))) traffic.drop(c), (s.cars[k] = null);
          continue;
        }
        if (d > NEAR) continue;
        const dice = s.stands[i + 3], id = Math.floor(dice * 8192), how = Math.floor(dice), bus = dice >= BUS, waits = bus || how === HOW.waits, stops = how === HOW.stops, list = waits ? this.taxis : stops ? this.drops : this.pick, type = bus ? this.bus : ((list.find((p) => dice % 1 < p.upTo) ?? list[list.length - 1])?.type ?? -1);
        if (type < 0) continue;
        // (nobody sees it come: a sheet may be told late)
        if (!wanted(id, traffic.share) || (d < NEAR - 2 * STEP && !traffic.fresh && traffic.seen(x, NaN, z))) continue;
        // (in a bay it has come back, or up, to the stops: its tyres touch them, or nearly)
        const b = this.builds[type], heading = s.stands[i + 2], bay = how === 0 || how === HOW.ahead, axle = BAY.stop + 0.05 + Math.sqrt(Math.max(0, b.radius ** 2 - (b.radius - 0.125) ** 2)) + 0.05 * (((id * 7) % 8) / 8), on = !bay ? 0 : how ? BAY.middle - axle - b.front : axle - b.rear - BAY.middle;
        const car = new Car(-1, -1, id, type, this.fleet[type], b, { x: x + Math.sin(heading) * on, z: z + Math.cos(heading) * on, heading, waits, stops });
        if (stops) car.blink = 2;
        (s.cars[k] = car), traffic.parked.add(car);
      }
      for (let i = 0; i < s.stripes.length && this.count < MOST; i += STRIPE) {
        const ax = s.stripes[i], az = s.stripes[i + 1], bx = s.stripes[i + 2], bz = s.stripes[i + 3];
        if (Math.hypot(ax - eye.x, az - eye.z) > LINES) continue;
        this.lines.set([ax, this.ground.heightAt(ax, az) ?? eye.y - 99, az, bx, this.ground.heightAt(bx, bz) ?? eye.y - 99, bz], 6 * this.count++);
      }
    }
    this.stamp++;
  }
}
