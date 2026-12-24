/**
 * The town as it is heard in the free mode, synthesised (no recordings). DOM-free: the game runs it in the AudioWorklet
 * 'city' (city.worklet.ts) and tells it some thirty times a second what there is to hear (city/traffic/TownSound.ts);
 * tools/city-wav.ts renders and measures it in Node.
 *
 *  - the murmur: everything that drives round here at once, and the ward's hum behind it. Dark broadband noise, its own
 *    in each ear over a shared rumble.
 *  - the vehicles next to one: tyres on asphalt (a hiss on a wet one) and a little of the engine, each on its side,
 *    higher as it comes and lower as it goes; a truck's or a bus' diesel, and the air that leaves its brakes when it halts.
 *  - trains: the roar of the wheels and the rails' joints under the axles; on a bridge the girders sound too, low and
 *    much louder.
 *  - the crossings' birds while people have green: one call each way, the two ends of the crossing answering each other.
 *  - the bells of the level crossings that shut: two tones that rub against each other, struck 130 times a minute.
 *  - horns.
 *
 * It is a bed under the own vehicle (`LEVEL`; tools/city-wav.ts holds it against the vehicles' figures of
 * tools/rain-mix.ts, dB(A) in the same bus: a car under power −23 … −25, coasting −27 … −31, a commuter train's cab at
 * 60 km/h −35.5, the rain −36.6): the murmur on a big street −46, in a quiet quarter under −55; for a quarter of a
 * second at most −33 from a car that passes at 3 m with 50 km/h, −32 from a train on the bridge overhead, and −30 from
 * all that can come together (`CEILING`).
 */

/** voices there are of each kind */
export const CARS = 5, TRAINS = 2, BIRDS = 2, BELLS = 2, HORNS = 2;
/**
 * What there is to hear, as numbers (`Scene`): the murmur (its sound pressure in units of one car at 50 km/h, 7.5 m
 * away), how wet the road is, then for each
 *  - car: who it is (0 = nobody), m away, side (−1 left … 1 right), m/s, m/s it comes nearer, its engine (`ENGINES`)
 *  - train: who, m to the nearest part of it, side, m/s, 1 = that part is on a bridge, m its front is past the rail joint
 *    there, how many cars
 *  - bird: which crossing, m, side, s since the people's green began, 1 = カッコー, 0 = ピヨ
 *  - bell: which level crossing, m, side, s since it began to ring, 1 = the arms are down (it rings lower then)
 *  - horn: a number that is new with each, m, side, pitch
 */
export const PER = { car: 6, train: 7, bird: 5, bell: 5, horn: 4 } as const;
export const AT = { murmur: 0, wet: 1, cars: 2, trains: 2 + CARS * PER.car, birds: 2 + CARS * PER.car + TRAINS * PER.train, bells: 2 + CARS * PER.car + TRAINS * PER.train + BIRDS * PER.bird, horns: 2 + CARS * PER.car + TRAINS * PER.train + BIRDS * PER.bird + BELLS * PER.bell } as const;
export const SCENE = AT.horns + HORNS * PER.horn;
export type Scene = Float32Array;

/** what drives it: 0 = no engine that is heard, 1 = a car's, 2 = a truck's diesel, 3 = a bus'. How loud it is and its tyres are, its pitch, m/s from gear to gear, how much it knocks */
const ENGINES = [
  { loud: 0, tyres: 1, pitch: 1, gear: 6.2, knock: 0 },
  { loud: 1, tyres: 1, pitch: 1, gear: 6.2, knock: 0 },
  { loud: 2.2, tyres: 1.4, pitch: 0.84, gear: 4.4, knock: 1 },
  { loud: 2.7, tyres: 1.6, pitch: 0.7, gear: 5, knock: 0.7 },
] as const;

/** m of a train's car, and where its axles are from its front (two bogies 13.8 m apart, 2.1 m between a bogie's axles) */
const CAR_LENGTH = 20, AXLES = [2.05, 4.15, 15.85, 17.95];
/** s between two calls of a crossing's birds */
const CALL = 1.5;
/** a level crossing's bell: its two tones (Hz), s from stroke to stroke */
const BELL = [700, 752], STROKE = 60 / 130;
/** nobody tells it anything for so long (s): the game stands still, or the town is left; it fades */
const DEAF = 0.4;

/** the parts' levels, and what the ward hums by itself in the murmur's units */
const LEVEL = { murmur: 0.034, tyres: 0.036, spray: 0.025, engine: 0.017, air: 0.07, roar: 0.03, bridge: 0.26, joint: 0.9, bird: 0.0105, bell: 0.0125, horn: 0.05 };
const HUM = 0.11;
/** what comes together never comes near the own engine: above this (−32 dB(A)) three more are heard as one */
const CEILING = 0.025, RATIO = 3;

/** a two-pole band-pass (RBJ) */
class Band {
  private b0 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  constructor(private readonly rate: number, f: number, q: number) {
    this.tune(f, q);
  }
  tune(f: number, q: number) {
    const w = (2 * Math.PI * Math.min(f, this.rate * 0.45)) / this.rate, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
    (this.b0 = alpha / a0), (this.a1 = (-2 * Math.cos(w)) / a0), (this.a2 = (1 - alpha) / a0);
  }
  run(x: number) {
    const y = this.b0 * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2;
    (this.x2 = this.x1), (this.x1 = x), (this.y2 = this.y1), (this.y1 = y);
    return y;
  }
}
const onePole = (f: number, rate: number) => 1 - Math.exp((-2 * Math.PI * f) / rate);

/** something at a place: its loudness in both ears, eased */
class Voice {
  id = 0;
  /** the loudness it goes to, and the one it has */
  tl = 0;
  tr = 0;
  l = 0;
  r = 0;
  aim(gain: number, side: number) {
    const a = ((Math.max(-1, Math.min(1, side)) + 1) * Math.PI) / 4;
    (this.tl = gain * Math.cos(a)), (this.tr = gain * Math.sin(a));
  }
  get still() {
    return this.tl + this.tr < 1e-6 && this.l + this.r < 1e-6;
  }
}
class CarVoice extends Voice {
  v = 0;
  engine = 0;
  pitch = 1;
  air = 0.5;
  phase = 0;
  lp = 0;
  wet = 0;
  /** what is left of the air that leaves its brakes */
  sigh = 0;
  readonly hum: Band;
  readonly knock: Band;
  readonly hiss: Band;
  readonly tread: Band;
  readonly spray: Band;
  constructor(rate: number) {
    super();
    (this.hum = new Band(rate, 190, 0.6)), (this.tread = new Band(rate, 950, 0.55)), (this.spray = new Band(rate, 3600, 0.5)), (this.knock = new Band(rate, 1250, 0.8)), (this.hiss = new Band(rate, 4300, 0.6));
  }
}
class TrainVoice extends Voice {
  v = 0;
  cars = 0;
  /** m its front is past the joint; how much of it is on a bridge */
  past = 0;
  bridge = 0;
  onBridge = 0;
  /** what is left of an axle's blow */
  blow = 0;
  readonly roar: Band;
  readonly low: Band;
  readonly girders: Band[];
  readonly rail: Band[];
  constructor(rate: number) {
    super();
    (this.roar = new Band(rate, 820, 0.5)), (this.low = new Band(rate, 240, 0.7));
    this.girders = [[57, 3], [91, 4], [138, 4], [212, 3]].map(([f, q]) => new Band(rate, f, q));
    this.rail = [[118, 5], [265, 6], [640, 4]].map(([f, q]) => new Band(rate, f, q));
  }
}
class BirdVoice extends Voice {
  since = -1;
  cuckoo = false;
  phase = 0;
}
class BellVoice extends Voice {
  since = -1;
  down = 0;
}
class HornVoice extends Voice {
  left = 0;
  pitch = 1;
  p1 = 0;
  p2 = 0;
  readonly tone: Band;
  constructor(rate: number) {
    super();
    this.tone = new Band(rate, 1500, 0.6);
  }
}

/** a call: from (s), how long (s), from which pitch to which (Hz), how loud. One end calls once, the other answers in two. */
type Note = readonly [number, number, number, number, number];
const PIYO: readonly Note[] = [[0, 0.07, 2050, 2950, 1], [0.07, 0.13, 2950, 2250, 0.8]];
const twice = (notes: readonly Note[], by: number): readonly Note[] => [...notes, ...notes.map(([a, l, f, g, v]) => [a + by, l, f, g, v] as Note)];
const SONGS: Record<'piyo' | 'cuckoo', readonly [readonly Note[], readonly Note[]]> = {
  piyo: [PIYO, twice(PIYO, 0.27)],
  cuckoo: [
    [[0, 0.13, 1190, 1180, 1], [0.21, 0.34, 945, 935, 0.95]],
    [[0, 0.09, 1190, 1180, 0.9], [0.16, 0.13, 1190, 1180, 1], [0.37, 0.34, 945, 935, 0.95]],
  ],
};

export class CitySynth {
  private readonly cars: CarVoice[];
  private readonly trains: TrainVoice[];
  private readonly birds: BirdVoice[];
  private readonly bells: BellVoice[];
  private readonly horns: HornVoice[];
  private s: number;
  private murmur = 0;
  private murmurTo = 0;
  private wet = 0;
  private swell = 0;
  private open = 0;
  private quiet = 1e9;
  private heard = false;
  private rumble = 0;
  private readonly bands: Band[];
  /** how loud it all is as the ear has it (the low notes count for little), and what is left of it */
  private loud = 0;
  private gain = 1;
  private lowL = 0;
  private lowR = 0;

  constructor(private readonly rate: number, seed: number) {
    this.s = seed >>> 0 || 0x9e3779b9;
    this.cars = Array.from({ length: CARS }, () => new CarVoice(rate));
    this.trains = Array.from({ length: TRAINS }, () => new TrainVoice(rate));
    this.birds = Array.from({ length: BIRDS }, () => new BirdVoice());
    this.bells = Array.from({ length: BELLS }, () => new BellVoice());
    this.horns = Array.from({ length: HORNS }, () => new HornVoice(rate));
    this.bands = [430, 430, 1100, 1100].map((f, i) => new Band(rate, f, i < 2 ? 0.45 : 0.6));
  }

  /** noise −1 … 1 (xorshift32) */
  private n() {
    let s = this.s;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.s = s;
    return s / 2147483648;
  }

  /** What there is to hear now. (A number that is none would stay in the filters, and silence the whole game.) */
  tell(a: Scene) {
    if (!a.every(Number.isFinite)) return;
    this.quiet = 0;
    this.murmurTo = Math.hypot(a[AT.murmur], HUM);
    this.wet = a[AT.wet];
    this.cars.forEach((c, k) => {
      const i = AT.cars + k * PER.car, id = a[i];
      if (!id) return c.aim(0, 0);
      // (a new one takes the place over: it begins at nothing)
      if (id !== c.id) (c.id = id), (c.l = c.r = 0), (c.v = a[i + 3]), (c.sigh = 0);
      else if (a[i + 5] > 1 && c.v >= 0.3 && a[i + 3] < 0.3) c.sigh = 1;
      const d = a[i + 1];
      c.aim(7.5 / Math.max(2.5, d), a[i + 2] * Math.min(1, d / 5));
      (c.v = a[i + 3]), (c.pitch = 1 / (1 - Math.max(-60, Math.min(60, a[i + 4])) / 343)), (c.engine = a[i + 5]), (c.air = onePole(11000 / (1 + d / 22), this.rate)), (c.wet = this.wet);
      c.tread.tune(950 * c.pitch, 0.55);
    });
    this.trains.forEach((t, k) => {
      const i = AT.trains + k * PER.train, id = a[i];
      if (!id) return t.aim(0, 0);
      const past = a[i + 5];
      if (id !== t.id) (t.id = id), (t.l = t.r = 0), (t.past = past), (t.onBridge = a[i + 4]);
      const d = Math.max(6, a[i + 1]);
      // (a line of sources: 3 dB for twice the distance near it, more beyond its length)
      t.aim(1 / (Math.sqrt(d / 25) * (1 + (d / 220) ** 2)), a[i + 2] * Math.min(1, d / 12));
      (t.v = a[i + 3]), (t.bridge = a[i + 4]), (t.cars = a[i + 6]);
      // (on with its speed between two messages; the next joint is another place)
      const off = past - t.past;
      t.past = Math.abs(off) < 3 ? t.past + off * 0.2 : past;
    });
    this.birds.forEach((b, k) => {
      const i = AT.birds + k * PER.bird, id = a[i];
      if (!id) return void ((b.id = 0), (b.since = -1), b.aim(0, 0));
      if (id !== b.id || Math.abs(b.since - a[i + 3]) > 0.1) (b.id = id), (b.since = a[i + 3]);
      b.cuckoo = a[i + 4] > 0.5;
      b.aim(10 / Math.max(5, a[i + 1]), a[i + 2]);
    });
    this.bells.forEach((b, k) => {
      const i = AT.bells + k * PER.bell, id = a[i];
      if (!id) return void ((b.id = 0), (b.since = -1), b.aim(0, 0), (b.l = b.r = 0));
      if (id !== b.id || Math.abs(b.since - a[i + 3]) > 0.1) (b.id = id), (b.since = a[i + 3]);
      b.down = a[i + 4];
      b.aim(6 / Math.max(3, a[i + 1]), a[i + 2]);
    });
    this.horns.forEach((h, k) => {
      const i = AT.horns + k * PER.horn;
      if (!a[i] || a[i] === h.id) return;
      // (whatever was sounded before the first message is over)
      if (this.heard) h.left = 0.24;
      (h.id = a[i]), (h.pitch = a[i + 3]), h.aim(10 / Math.max(4, a[i + 1]), a[i + 2]), (h.l = h.tl), (h.r = h.tr);
    });
    this.heard = true;
  }

  /** Fill one block (both ears). */
  process(L: Float32Array, R: Float32Array) {
    const n = L.length, { rate } = this, dt = n / rate;
    L.fill(0), R.fill(0);
    this.quiet += dt;
    const open = this.quiet < DEAF ? 1 : 0;
    this.open += (open - this.open) * (1 - Math.exp(-dt / (open ? 0.5 : 0.12)));
    if (!open && this.open < 1e-4) {
      this.open = 0;
      return;
    }
    // ---- the murmur, its swell a slow walk
    this.murmur += (this.murmurTo - this.murmur) * (1 - Math.exp(-dt / 0.5));
    this.swell += -this.swell * (dt / 5) + Math.sqrt((2 * dt) / 5) * (this.n() + this.n() + this.n());
    const m = this.murmur * LEVEL.murmur * 10 ** (Math.max(-2, Math.min(2, this.swell)) * 0.06), [bl, br, hl, hr] = this.bands, ra = onePole(110, rate), hiss = 0.35 + 0.6 * this.wet;
    for (let i = 0; i < n; i++) {
      this.rumble += (this.n() - this.rumble) * ra;
      const low = this.rumble * 4.5, a = this.n(), b = this.n();
      L[i] += m * (low + bl.run(a) * 2.4 + hl.run(a) * hiss);
      R[i] += m * (low + br.run(b) * 2.4 + hr.run(b) * hiss);
    }
    const near = 1 - Math.exp(-1 / (0.035 * rate));
    // ---- the vehicles next to one
    for (const c of this.cars) {
      if (c.still) continue;
      const own = ENGINES[c.engine] ?? ENGINES[1], w = Math.min(2, c.v / 13.9), tyres = LEVEL.tyres * own.tyres * w * Math.sqrt(w), wet = LEVEL.spray * own.tyres * w * w * c.wet, engine = LEVEL.engine * own.loud * (0.45 + 0.55 * Math.min(1, c.v / 9));
      // firing frequency: idling, then up through the gears
      const f = own.pitch * (c.v < 0.7 ? 27 : 38 + 30 * ((c.v % own.gear) / own.gear) + c.v * 0.9), step = (2 * Math.PI * f * c.pitch) / rate, gone = Math.exp(-1 / (0.13 * rate));
      for (let i = 0; i < n; i++) {
        const x = this.n();
        c.lp += (c.tread.run(x) * 2.2 * tyres + c.spray.run(x) * 2 * wet - c.lp) * c.air;
        let y = c.lp + c.hum.run(x) * tyres * 0.9;
        if (engine) {
          c.phase += step;
          const fire = Math.sin(c.phase);
          y += (fire + 0.55 * Math.sin(2 * c.phase + 0.6) + 0.3 * Math.sin(3 * c.phase + 1.9) + 0.22 * Math.sin(4.5 * c.phase)) * engine * (1 + 0.35 * x);
          if (own.knock) y += c.knock.run(fire > 0 ? x * fire * fire * fire * fire : 0) * engine * own.knock * 2.6;
        }
        if (c.sigh > 1e-3) (y += c.hiss.run(x) * c.sigh * LEVEL.air), (c.sigh *= gone);
        c.l += (c.tl - c.l) * near;
        c.r += (c.tr - c.r) * near;
        L[i] += y * c.l;
        R[i] += y * c.r;
      }
      if (c.phase > 1e4) c.phase %= 4 * Math.PI;
    }
    // ---- trains
    for (const t of this.trains) {
      if (t.still) continue;
      t.onBridge += (t.bridge - t.onBridge) * (1 - Math.exp(-dt / 0.35));
      const w = Math.min(1.6, t.v / 22), s = w * Math.sqrt(w), roar = LEVEL.roar * s * (1 + t.onBridge), bridge = LEVEL.bridge * s * t.onBridge, blow = LEVEL.joint * Math.min(1, w) * (0.6 + 0.4 * t.onBridge), length = t.cars * CAR_LENGTH, ring = Math.exp(-1 / (0.0016 * rate));
      for (let i = 0; i < n; i++) {
        const was = t.past, now = (t.past += t.v / rate);
        // an axle on the joint (and on the next ones behind it, further off)
        for (let k = 0; k < 3; k++) {
          const p = now - 25 * k, q = was - 25 * k;
          if (p < 0 || q > length || Math.floor(p / CAR_LENGTH) >= t.cars) continue;
          const at = p % CAR_LENGTH, before = at - (p - q);
          for (const a of AXLES) if (before < a && at >= a) t.blow += (k ? 0.4 / k : 1) * (0.8 + 0.2 * this.n());
        }
        const x = this.n(), hit = t.blow * (0.7 + 0.5 * x);
        t.blow *= ring;
        let y = (t.roar.run(x) * 2 + t.low.run(x) * 1.6) * roar;
        for (const r of t.rail) y += r.run(hit) * blow;
        if (bridge > 1e-6) for (const g of t.girders) y += g.run(x + hit * 1.8) * bridge;
        t.l += (t.tl - t.l) * near;
        t.r += (t.tr - t.r) * near;
        L[i] += y * t.l;
        R[i] += y * t.r;
      }
    }
    // ---- the crossings' birds
    for (const b of this.birds) {
      if (b.since < 0) continue;
      const k = Math.floor(b.since / CALL), at = b.since - k * CALL, notes = SONGS[b.cuckoo ? 'cuckoo' : 'piyo'][k & 1], far = k & 1 ? 0.75 : 1;
      for (const [from, long, f0, f1, loud] of notes) {
        if (at + dt < from || at > from + long) continue;
        for (let i = 0; i < n; i++) {
          const x = (at + i / rate - from) / long;
          if (x < 0 || x > 1) continue;
          b.phase += (2 * Math.PI * (f0 + (f1 - f0) * x)) / rate;
          const y = (Math.sin(b.phase) + 0.12 * Math.sin(2 * b.phase)) * Math.min(1, x * 9, (1 - x) * 5) * loud * far * LEVEL.bird;
          // (the end that answers stands on the other side of the street)
          L[i] += y * (k & 1 ? b.tr * 0.4 + b.tl * 0.6 : b.tl);
          R[i] += y * (k & 1 ? b.tl * 0.4 + b.tr * 0.6 : b.tr);
        }
      }
      b.since += dt;
      if (b.phase > 1e4) b.phase %= 2 * Math.PI;
    }
    // ---- the level crossings' bells
    for (const b of this.bells) {
      if (b.since < 0) continue;
      const loud = LEVEL.bell * (b.down ? 0.6 : 1), w = 2 * Math.PI;
      for (let i = 0; i < n; i++) {
        const t = (b.since + i / rate) % STROKE, env = Math.min(1, t / 0.0015) * Math.exp(-t / 0.15) * Math.min(1, (STROKE - t) / 0.01);
        let y = 0;
        for (const f of BELL) y += Math.sin(w * f * t) + 0.32 * Math.sin(2 * w * f * t + 0.7) + 0.2 * Math.sin(2.76 * w * f * t);
        b.l += (b.tl - b.l) * near, b.r += (b.tr - b.r) * near;
        (L[i] += y * env * loud * b.l), (R[i] += y * env * loud * b.r);
      }
      b.since += dt;
    }
    // ---- horns
    for (const h of this.horns) {
      if (h.left <= 0) continue;
      for (let i = 0; i < n; i++) {
        h.left -= 1 / rate;
        (h.p1 = (h.p1 + (405 * h.pitch) / rate) % 1), (h.p2 = (h.p2 + (510 * h.pitch) / rate) % 1);
        const env = Math.min(1, Math.max(0, h.left) / 0.035, (0.24 - h.left) / 0.012), y = h.tone.run(2 * h.p1 + 2 * h.p2 - 2) * Math.max(0, env) * LEVEL.horn * 2.2;
        L[i] += y * h.l;
        R[i] += y * h.r;
      }
    }
    let sum = 0;
    const k = onePole(420, rate);
    for (let i = 0; i < n; i++) {
      const l = L[i] - (this.lowL += (L[i] - this.lowL) * k), r = R[i] - (this.lowR += (R[i] - this.lowR) * k);
      sum += l * l + r * r;
    }
    sum /= 2 * n;
    this.loud += (sum - this.loud) * (1 - Math.exp(-dt / (sum > this.loud ? 0.012 : 0.25)));
    const from = this.gain, to = (this.gain = this.open * Math.min(1, (Math.sqrt(this.loud) / CEILING) ** (1 / RATIO - 1)));
    for (let i = 0; i < n; i++) {
      const g = from + ((to - from) * i) / n;
      (L[i] *= g), (R[i] *= g);
    }
  }
}
