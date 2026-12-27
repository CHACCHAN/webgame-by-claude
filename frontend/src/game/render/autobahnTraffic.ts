import * as THREE from 'three';
import type { Track } from '../track/Track';
import { clamp, rng, smoothstep } from '../util/math';
import { MOTORWAY } from '../city/traffic/fleet';
import type { Car } from '../city/traffic/Traffic';
import type { TownModels, TrafficView } from '../city/traffic/TrafficView';
import type { ShadeBody } from './vehicleShade';
import type { MovingLamps } from './wetRoad';

/**
 * The autobahn's background traffic (no physics, nobody to hit): cars, vans and lorries coming the other way on the
 * opposite carriageway, and tail lights far ahead in our direction that keep their distance (they fade out before
 * the player catches up with them). They are the town's own vehicles (`MOTORWAY` in `city/traffic/fleet.ts`: nobody's sports
 * cars) and drawn as those are in the town, by `city/traffic/TrafficView.ts`: whole near by, as one mesh from afar, their
 * lamps as large as they are, the light of these on the road before them. Moved on the CPU every frame (~90 vehicles).
 */

interface Vehicle {
  s: number;
  /** +1 our direction, −1 oncoming */
  dir: 1 | -1;
  lat: number;
  speed: number;
  cruise: number;
  half: number;
  /** which vehicle (index into MOTORWAY) */
  kind: number;
  /** as the view knows it: another one with every new vehicle */
  car: Car;
}

/** the lanes from the fast one to the right one: of a hundred vehicles in it so many are of each kind of MOTORWAY */
const LANES = [
  { saloon: 46, suv: 32, minivan: 12, hatchback: 10 },
  { saloon: 30, suv: 26, minivan: 14, hatchback: 18, van: 12 },
  { lorry: 46, van: 14, truck: 8, saloon: 10, suv: 8, hatchback: 14 },
] as Record<string, number>[];
/** m/s: a lorry's limiter holds it at 80 to 88 km/h */
const SLOW = 22.2;

let files: { TrafficView: typeof TrafficView; models: TownModels; several: boolean } | null = null;
/**
 * Fetches what the traffic is drawn with (once; the town's files). `several`: the renderer is on WebGPU. Without them the
 * road is empty.
 */
export async function loadMotorway(several: boolean) {
  if (files) return void (files.several = several);
  try {
    const { TrafficView, loadTownModels } = await import('../city/traffic/TrafficView');
    files = { TrafficView, models: await loadTownModels(MOTORWAY), several };
  } catch (e) {
    console.warn('the motorway\'s traffic:', e instanceof Error ? e.message : e);
  }
}

const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _l = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3();

export class AutobahnTraffic {
  readonly group = new THREE.Group();
  private readonly vehicles: Vehicle[] = [];
  /** Travel order within each fixed lane. The leader is always first. */
  private readonly lanes = new Map<number, Vehicle[]>();
  private readonly r = rng(4711);
  private hint = -1;
  private last = -1;
  private windowS = 0;
  private many = 0;
  /** those there are to see, for the view */
  readonly shown: Car[] = [];
  /** the cars near the camera, for the vehicles' shade (`render/vehicleShade.ts`): set by `update` */
  readonly near: ShadeBody[] = [];
  readonly view: TrafficView | null = null;

  /**
   * `oncomingLanes` / `ourLanes`: lane centres (lateral offsets, + = right of the centreline) of the opposite
   * carriageway and of ours (left to right: the fast lane first).
   */
  constructor(
    private readonly track: Track,
    private readonly oncomingLanes: number[],
    private readonly ourLanes: number[],
    counts = { oncoming: 64, ahead: 22 },
    /** how far ahead a car is drawn (beyond: its lamps only) */
    range = 1000,
    quality = { detail: 0, shadows: false },
  ) {
    this.group.name = 'traffic';
    for (let k = 0; k < counts.oncoming + counts.ahead; k++) {
      const dir: 1 | -1 = k < counts.oncoming ? -1 : 1;
      const v: Vehicle = { s: 0, dir, lat: 0, speed: 0, cruise: 0, half: 0, kind: 0, car: null! };
      this.respawn(v, dir < 0 ? -400 + this.r() * 3600 : 400 + this.r() * 3000, 0, true);
      this.vehicles.push(v);
    }
    if (files) {
      this.view = new files.TrafficView(MOTORWAY, files.models, { ...quality, several: files.several }, this.near);
      this.view.range = range;
      this.group.add(this.view.group);
      for (const v of this.vehicles) v.car = this.newCar(v.kind);
    }
  }

  /** the time of day: lamps, rain */
  dress(p: { lampsOn: number; rain: number }) {
    this.view?.dress(p);
  }

  /** what the view must know of a vehicle; everything else of a car of the town's traffic stays unused */
  private newCar(kind: number): Car {
    return { mode: 0, x: 0, y: NaN, z: 0, heading: 0, pitch: 0, roll: 0, v: 0, spin: 0, steer: 0, brake: false, blink: 0, indoors: false, far: 0, home: null, nod: 0, lean: 0, fade: 1, lay: new Float32Array(6).fill(NaN), type: kind, kind: MOTORWAY[kind], id: ++this.many, epoch: 0, build: this.view?.builds[kind] } as unknown as Car;
  }

  /** a vehicle's lane, speed and kind; at `s` relative to the camera's track distance `base` */
  private respawn(v: Vehicle, s: number, base: number, first = false) {
    const r = this.r;
    if (!first) {
      const lane = this.lanes.get(v.lat)!;
      lane.splice(lane.indexOf(v), 1);
    }
    const lanes = v.dir < 0 ? this.oncomingLanes : this.ourLanes, nth = Math.min(lanes.length - 1, Math.floor(r() * 3)), list = LANES[nth];
    v.lat = lanes[nth];
    let dice = r() * 100;
    v.kind = Math.max(0, MOTORWAY.findIndex((k) => (dice -= list[k.id] ?? 0) < 0));
    const slow = MOTORWAY[v.kind].heavy;
    v.speed = slow ? SLOW + r() * 2.5 : v.dir < 0 ? [41, 34, 28][nth] + r() * 8 : [40, 33, 27][nth] + r() * 7;
    v.cruise = v.speed;
    v.half = MOTORWAY[v.kind].length / 2;
    v.car = this.newCar(v.kind);

    // Find the nearest free interval in the chosen lane. In the signed
    // coordinate below both directions travel towards increasing distance.
    let lane = this.lanes.get(v.lat);
    if (!lane) this.lanes.set(v.lat, lane = []);
    const target = s * v.dir;
    // Do not recycle a vehicle within the span of the rendered cars.
    // A camera cut can replace many at once. Relax spacing in the far
    // stream as needed, always keeping a bumper gap and the window limits.
    const low = base + (first ? (v.dir > 0 ? 500 : -390) : 1200);
    const high = base + 3500;
    const firstS = v.dir > 0 ? low : -high, lastS = v.dir > 0 ? high : -low;
    let best = Infinity, index = 0;
    for (const lookahead of [0.72, 0.35, 0]) {
      const room = v.half + 4 + v.speed * lookahead;
      let upper = lastS;
      for (let i = 0; i <= lane.length; i++) {
        const behind = lane[i];
        const lower = behind ? Math.max(firstS, behind.s * v.dir + behind.half + room) : firstS;
        if (upper >= lower) {
          const at = clamp(target, lower, upper);
          const d = Math.abs(at - target);
          if (d < best) {
            v.s = at * v.dir;
            index = i;
            best = d;
          }
          if (target >= lower) break;
        }
        if (behind) upper = Math.min(lastS, behind.s * v.dir - behind.half - room);
      }
      if (best < Infinity) break;
    }
    lane.splice(index, 0, v);
  }

  private advance(dt: number) {
    for (const lane of this.lanes.values()) {
      for (let i = 0; i < lane.length; i++) {
        const v = lane[i], leader = lane[i - 1];
        let target = v.cruise;
        if (leader) {
          // Start matching speed before reaching one second of headway.
          const gap = (leader.s - v.s) * v.dir - leader.half - v.half;
          target = Math.min(target, leader.speed + (gap - v.speed - 4) * 0.35);
        }
        v.speed = Math.max(0, v.speed + clamp(target - v.speed, -4 * dt, 2 * dt));
        v.s += dt * v.dir * v.speed;
        if (leader) {
          const limit = leader.s * v.dir - leader.half - v.half - 3;
          v.s = v.dir * Math.min(v.s * v.dir, limit);
        }
      }
    }
  }

  /** The lamps that shine along the road near a place, for their images in the wet road (`wetRoad.ts`). */
  readonly movingLamps: MovingLamps = (eye, reach, add) => this.view?.movingLamps(eye, reach, add);

  update(time: number, camera: THREE.Vector3, view?: THREE.Camera) {
    const dt = this.last < 0 ? 0 : clamp(time - this.last, 0, 0.1);
    this.last = time;
    const { track, shown } = this;
    const pr = track.project(camera.x, camera.y, camera.z, this.hint);
    this.hint = pr.index;
    const cs = pr.s, end = track.count - 1;
    // A camera cut to another part of the motorway keeps the lane
    // spacing. Recycling the entire stream at once left the first
    // kilometre empty after a seek to a distant replay position.
    const shift = cs - this.windowS;
    if (Math.abs(shift) > 500) for (const v of this.vehicles) v.s += shift;
    this.windowS = cs;
    this.advance(dt);
    shown.length = 0;
    for (const v of this.vehicles) {
      const d = v.s - cs;
      if (v.dir < 0) {
        // oncoming: recycled behind the camera, far ahead again
        if (d < -450) this.respawn(v, cs + 2600 + this.r() * 700, cs);
        else if (d > 3600) this.respawn(v, cs + 1400 + this.r() * 1900, cs);
      } else if (d < 380 || d > 3600) this.respawn(v, cs + 1800 + this.r() * 1600, cs);
      const dd = v.s - cs, c = v.car;
      // ahead in our direction: faded in far off, faded out before the player is close
      c.fade = v.dir > 0 ? smoothstep(380, 620, dd) * smoothstep(3500, 3100, dd) : 1;
      if (c.fade < 0.05 || v.s < 2 + v.half || v.s > end - 2 - v.half || dd < -250) {
        c.y = NaN;
        continue;
      }
      track.pointAt(v.s, v.lat, _p);
      const i = Math.min(end - 1, Math.floor(v.s));
      // the vehicle's frame on the road: forward (with the grade), up (the road's normal), left
      _f.fromArray(track.fwd, i * 3).multiplyScalar(v.dir);
      _l.crossVectors(_u.fromArray(track.up, i * 3), _f).normalize();
      // … as the angles the traffic goes by
      c.heading = Math.atan2(_f.x, _f.z), c.pitch = Math.asin(clamp(_f.y, -1, 1));
      _n.set(Math.cos(c.heading), 0, -Math.sin(c.heading)), _u.crossVectors(_f, _n);
      c.roll = Math.atan2(_l.dot(_u), _l.dot(_n));
      (c.x = _p.x), (c.y = _p.y), (c.z = _p.z), (c.v = v.speed);
      c.far = _p.distanceTo(camera);
      c.spin = (c.spin + (dt * v.speed) / (MOTORWAY[v.kind].wheel ?? 0.32)) % (2 * Math.PI);
      // (whoever comes up behind a slower one brakes)
      c.brake = v.cruise - v.speed > 4 && c.id % 3 === 0;
      shown.push(c);
    }
    this.view?.update(shown, time, dt, view);
  }
}
