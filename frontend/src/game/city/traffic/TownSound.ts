// What is heard of the town: picked here from what moves round the camera, made in the AudioWorklet 'city'
// (`audio/city.ts`). Traffic, trains and signals go by the clock everybody shares, and their sound with them. No DOM.
import * as THREE from 'three';
import type { AudioEngine } from '../../audio/AudioEngine';
import { AT, BELLS, BIRDS, CARS, HORNS, PER, SCENE, TRAINS } from '../../audio/city';
import type { CityProcessorOptions } from '../../audio/city.worklet';
import cityWorkletUrl from '../../audio/city.worklet.ts?worker&url';
import { HOLD, type Roads } from '../format';
import { walk } from '../signals';
import type { LevelCrossings } from './crossings';
import type { Kind } from './fleet';
import type { Heard } from './rails';
import type { Car, Traffic } from './Traffic';
import type { Trains } from './Trains';

/** s from one word to the worklet to the next; m up to which a vehicle, a train, a crossing, a horn, a level crossing's bell is heard by itself */
const EVERY = 0.03, NEAR = 70, TRAIN = 480, CALLS = 75, HONK = 160, BELL = 170;
/** lanes of a street whose crossings call */
const BIG = 4;

/** a big crossing with signals: its middle (m), its controller, and whether the people of either phase walk east or west */
export interface Crossing {
  x: number;
  z: number;
  controller: number;
  eastward: [boolean, boolean];
}
/** The crossings that call: those of the streets with four lanes and more. */
export function crossingsOf(roads: Roads): Crossing[] {
  const by = new Map<number, { x: number; z: number; n: number; lanes: number; along: [number, number] }>();
  for (const { x, z, signal } of roads.nodes) if (signal) {
    let c = by.get(signal);
    if (!c) by.set(signal, (c = { x: 0, z: 0, n: 0, lanes: 0, along: [0, 0] }));
    (c.x += x / 10), (c.z += z / 10), c.n++;
  }
  for (const s of roads.streets) for (const h of s.holds) {
    const c = h.kind === HOLD.signal ? by.get(h.signal) : undefined, { line } = s;
    if (!c) continue;
    // (how the street runs at that end: people cross beside the vehicles that have green with them)
    const o = h.back ? 0 : line.length - 4, dx = Math.abs(line[o + 2] - line[o]), dz = Math.abs(line[o + 3] - line[o + 1]);
    (c.along[h.phase] += (dx - dz) / (dx + dz || 1)), (c.lanes = Math.max(c.lanes, s.fwd + s.back));
  }
  return [...by].filter(([, c]) => c.lanes >= BIG).map(([controller, c]) => {
    // (no stop line of a phase: it is the one across the other)
    const [a, b] = c.along;
    return { x: c.x / c.n, z: c.z / c.n, controller, eastward: [(a || -b) > 0, (b || -a) > 0] };
  });
}

/**
 * how loud a vehicle's tyres are against one at 50 km/h; its share in the murmur, where it stands for four (the real
 * streets carry more, and heavier ones), with houses in between further off
 */
const rolling = (v: number) => (v / 13.9) * Math.sqrt(v / 13.9);
const share = (c: Car) => ((c.kind.heavy ? 1.6 : 1) * 30 * rolling(c.v)) / Math.max(30, c.far) / (1 + c.far / 150);
/** `audio/city.ts` ENGINES */
const engine = ({ electric, heavy, length }: Kind) => (electric ? 0 : !heavy ? 1 : length < 8 ? 2 : 3);

export class TownSound {
  /** what was told last (`audio/city.ts`: `AT`, `PER`) */
  readonly scene = new Float32Array(SCENE);
  /** the worklet, once there is one */
  node: AudioWorkletNode | null = null;
  readonly crossings: Crossing[];
  private started = false;
  private over = false;
  private due = 0;
  /** who has which voice; the loudest at this moment, and how loud */
  private readonly voices: (Car | null)[] = Array.from({ length: CARS }, () => null);
  private readonly loudest: (Car | null)[] = Array.from({ length: CARS }, () => null);
  private readonly loud = new Float64Array(CARS);
  private readonly trains: Heard[] = [];
  private readonly ringing: { k: number; d: number }[] = [];
  private horns = 0;
  /** the listener: where it was, how fast it goes (m/s), what is on its right */
  private readonly at = new THREE.Vector3(NaN, 0, 0);
  private readonly going = new THREE.Vector3();
  private readonly right = new THREE.Vector3();

  constructor(private readonly roads: Roads | null) {
    this.crossings = roads ? crossingsOf(roads) : [];
  }

  /** without AudioWorklet the town is still */
  private async start({ ctx, sfx }: AudioEngine) {
    this.started = true;
    if (!ctx.audioWorklet) return;
    try {
      await ctx.audioWorklet.addModule(cityWorkletUrl);
      if (this.over) return;
      const processorOptions: CityProcessorOptions = { seed: (Math.random() * 2 ** 32) >>> 0 };
      this.node = new AudioWorkletNode(ctx, 'city', { numberOfInputs: 0, outputChannelCount: [2], processorOptions });
      this.node.connect(sfx);
    } catch (e) {
      console.warn('no sound of the town', e);
    }
  }

  /** Per frame, after everything has moved: `now` = s of the shared clock, `dt` = s since the last frame. */
  update(audio: AudioEngine | null, now: number, dt: number, eye: THREE.Vector3, camera: THREE.Camera, traffic: Traffic | null, trains: Trains | null, sky: { lampsOn: number; rain: number }, rails: LevelCrossings | null = null) {
    if (!audio) return;
    if (!this.started) void this.start(audio);
    if (!this.node) return;
    const { scene: s, at, going } = this;
    if (dt > 1e-4) {
      // (a cut to somewhere else is no speed)
      const k = at.distanceToSquared(eye) < 100 ? Math.min(1, dt / 0.15) : 0;
      (going.x = k && going.x + ((eye.x - at.x) / dt - going.x) * k), (going.z = k && going.z + ((eye.z - at.z) / dt - going.z) * k);
    }
    at.copy(eye);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    if (traffic) for (const h of traffic.horns) {
      const d = Math.hypot(h.x - eye.x, h.z - eye.z), i = AT.horns + (this.horns % HORNS) * PER.horn;
      if (d > HONK) continue;
      this.horns++;
      (s[i] = this.horns), (s[i + 1] = d), (s[i + 2] = this.side(h.x, h.z)), (s[i + 3] = 0.94 + 0.12 * ((h.car.id * 0.618034) % 1));
    }
    if ((this.due -= dt) > 0) return;
    this.due = EVERY;
    s.fill(0, 0, AT.horns);
    s[AT.wet] = sky.rain;
    if (traffic) this.vehicles(traffic);
    const n = trains ? Math.min(TRAINS, trains.heard(eye, TRAIN, this.trains)) : 0;
    for (let k = 0; k < n; k++) {
      const t = this.trains[k], i = AT.trains + k * PER.train;
      (s[i] = t.id), (s[i + 1] = t.d), (s[i + 2] = this.side(t.x, t.z)), (s[i + 3] = t.v), (s[i + 4] = t.bridge), (s[i + 5] = t.past), (s[i + 6] = t.cars);
    }
    // (they are switched off in the small hours, and dawn is one)
    if (sky.lampsOn > 0.5) this.calls(now);
    if (rails) this.bells(rails, now);
    this.node.port.postMessage(s);
  }

  /** a place seen from the camera: −1 left … 1 right */
  private side(x: number, z: number) {
    const dx = x - this.at.x, dz = z - this.at.z;
    return (dx * this.right.x + dz * this.right.z) / (Math.hypot(dx, dz) || 1);
  }

  /** The loudest few by themselves, all the others as the murmur. */
  private vehicles(traffic: Traffic) {
    const { voices, loudest, loud, scene: s, at, going } = this;
    loudest.fill(null), loud.fill(0);
    let murmur = 0;
    for (const c of traffic.shown) {
      if (c.home || Number.isNaN(c.y)) continue;
      murmur += share(c) ** 2;
      // (one that stands is heard next to one: its engine idles)
      const by = c.far < NEAR ? ((c.kind.heavy ? 1.8 : 1) * (0.12 + rolling(c.v))) / Math.max(2.5, c.far) : 0;
      let k = CARS;
      for (; k > 0 && by > loud[k - 1]; k--) if (k < CARS) (loud[k] = loud[k - 1]), (loudest[k] = loudest[k - 1]);
      if (k < CARS) (loud[k] = by), (loudest[k] = c);
    }
    // each keeps its voice as long as it is among them
    for (let k = 0; k < CARS; k++) if (voices[k] && !loudest.includes(voices[k])) voices[k] = null;
    for (const c of loudest) if (c && !voices.includes(c)) voices[voices.indexOf(null)] = c;
    for (let k = 0; k < CARS; k++) {
      const c = voices[k], i = AT.cars + k * PER.car;
      if (!c) continue;
      const dx = c.x - at.x, dz = c.z - at.z, closing = -((Math.sin(c.heading) * c.v - going.x) * dx + (Math.cos(c.heading) * c.v - going.z) * dz) / (Math.hypot(dx, dz) || 1);
      murmur -= share(c) ** 2;
      (s[i] = 1 + (c.key % 4194304)), (s[i + 1] = c.far), (s[i + 2] = this.side(c.x, c.z)), (s[i + 3] = c.v), (s[i + 4] = closing), (s[i + 5] = engine(c.kind));
    }
    // (where fewer are shown, the town is no quieter)
    s[AT.murmur] = Math.sqrt(Math.max(0, murmur) / traffic.share);
  }

  /** the birds of the nearest crossings while people have green there */
  private calls(now: number) {
    const { at, scene: s } = this;
    let n = 0;
    for (const c of this.crossings) {
      const d = Math.hypot(c.x - at.x, c.z - at.z);
      if (d > CALLS) continue;
      const g = this.roads!.controllers[c.controller], t = (((now + g.offset) % g.cycle) + g.cycle) % g.cycle;
      for (let phase = 0; phase < 2 && n < BIRDS; phase++) {
        if (walk(g, phase as 0 | 1, now) !== 'walk') continue;
        const i = AT.birds + n++ * PER.bird;
        // (from the nearest corner, not from the middle of the crossing)
        (s[i] = 1 + 2 * c.controller + phase), (s[i + 1] = Math.max(6, d - 10)), (s[i + 2] = this.side(c.x, c.z) * Math.min(1, d / 25)), (s[i + 3] = phase ? t - g.cycle * g.split : t), (s[i + 4] = c.eastward[phase] ? 1 : 0);
      }
    }
  }

  /** the bells of the level crossings that are shut: they ring until the last train is clear, lower once the arms are down */
  private bells(rails: LevelCrossings, now: number) {
    const { at, scene: s, ringing } = this;
    ringing.length = 0;
    for (let k = 0; k < rails.list.length; k++) {
      const c = rails.list[k], d = Math.hypot(c.x - at.x, c.z - at.z);
      if (d < BELL && !c.still && rails.shut(k, now)) ringing.push({ k, d });
    }
    // (more of them than voices: the nearest)
    if (ringing.length > BELLS) ringing.sort((a, b) => a.d - b.d);
    for (let n = 0; n < Math.min(BELLS, ringing.length); n++) {
      const { k, d } = ringing[n], c = rails.list[k], i = AT.bells + n * PER.bell;
      // (it hangs at the posts, not in the middle of the crossing)
      (s[i] = 1 + k), (s[i + 1] = Math.max(3, d - c.deep)), (s[i + 2] = this.side(c.x, c.z) * Math.min(1, d / 12)), (s[i + 3] = now - rails.when(k, now).from), (s[i + 4] = rails.arm(k, now, true) >= 1 ? 1 : 0);
    }
  }

  dispose() {
    this.over = true;
    this.node?.port.postMessage('stop');
    this.node?.disconnect();
    this.node = null;
  }
}
