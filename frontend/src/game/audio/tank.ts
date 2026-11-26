/**
 * A tank's sound, synthesised (no recordings), DOM-free: the same code runs in the AudioWorklet 'tank'
 * (tank.worklet.ts) and in Node (tools/tank-wav.ts renders and measures it), and the gun's shot and a shell's
 * burst are made here as plain sample arrays (`gunShot`, `shellBurst`: AudioEngine plays them from buffers).
 *
 * The running sound, heard from behind and above (the chase camera) or from the hatch:
 *   - a diesel (`engine: 'diesel'`): one pressure pulse per firing, the cylinders a little unequal (the half
 *     orders that make a big diesel lumpy), through the exhaust's low resonance; the combustion's knock, a burst of
 *     noise with every firing, strongest at idle; the gear train's and fans' broadband mechanical noise; the
 *     turbochargers' whistle with the load;
 *   - the M1's gas turbine (`'turbine'`): the compressor's whine (two tones that beat, and the tone an octave
 *     below), the hiss of the intake and the low roar of the exhaust through the recuperator: it hardly changes
 *     with the load, only with the gas generator's speed, and has no firing order at all;
 *   - tracks: every link meets the ground and the sprocket, `speed / pitch` times a second (60–130 Hz at speed), as
 *     clanks of the two tracks left and right, each with its own phase; the road wheels' rumble; in a turn the
 *     squeal of pins and pads;
 *   - wheels (the 16式): the block tread's hum and the tyres' roar.
 * `distance` (m from the listener) takes level and treble away.
 * Estimates throughout: resonances, link pitches and levels are set by ear and against the measurements
 * `tools/tank-wav.ts` prints (idle ≈ −31, full power at speed ≈ −20 dBFS RMS); they are not figures of the vehicles.
 */
export interface TankSoundParams {
  engine: 'diesel' | 'turbine';
  /** a diesel's cylinders */
  cylinders: number;
  /** engine speed at idle and at its rated power (rpm) */
  idle: number;
  rated: number;
  /** a track link's length (m); 0 = wheels */
  pitch: number;
}

/** overall level */
const MASTER = 0.42;
const TAU = Math.PI * 2;

export class Noise {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  /** white, −1…1 */
  next() {
    let x = this.s;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.s = x >>> 0;
    return this.s / 2147483648 - 1;
  }
}

/** a state-variable filter (trapezoidal): stays stable while its frequency moves */
export class Svf {
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private k = 1;
  private ic1 = 0;
  private ic2 = 0;
  lp = 0;
  bp = 0;
  hp = 0;
  set(f: number, q: number, rate: number) {
    const g = Math.tan((Math.PI * Math.min(f, rate * 0.45)) / rate);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  run(x: number) {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2;
    this.bp = v1;
    this.hp = x - this.k * v1 - v2;
  }
}

/** one track: its links' clanks */
class Track {
  phase: number;
  private a = new Svf();
  private b = new Svf();
  constructor(private noise: Noise, rate: number, f1: number, f2: number) {
    this.phase = (noise.next() + 1) / 2;
    this.a.set(f1, 5, rate);
    this.b.set(f2, 7, rate);
  }
  /** `step`: links per sample; `gain`: how hard they land */
  run(step: number, gain: number) {
    this.phase += step;
    let x = 0;
    if (this.phase >= 1) {
      this.phase -= 1;
      // (no two links land alike)
      // (one sample wide: it takes this much to ring the two resonances to a clank's level)
      x = gain * 7 * (0.65 + 0.35 * this.noise.next());
    }
    this.a.run(x);
    this.b.run(x);
    return this.a.bp * 1.6 + this.b.bp;
  }
}

/** the filters' frequencies are set anew every this many samples */
const SLOW = 32;

export class TankSynth {
  /** engine speed (rpm), the load (0…1: the throttle), the speed over the ground (m/s), how hard it turns (0…1) */
  rpm: number;
  load = 0;
  speed = 0;
  turn = 0;
  /** 0…1 */
  level = 1;
  /** m from the listener */
  distance = 0;

  private noise: Noise;
  private gains: number[] = [];
  private cyc = 0;
  private rev = 0;
  private boost = 0;
  private loadS = 0;
  private speedS = 0;
  private turnS = 0;
  private levelS = 0;
  private tick = 0;
  private exhaust = new Svf();
  private knock = new Svf();
  private mech = new Svf();
  private pWhistle = 0;
  private pWhine = 0;
  private pWhine2 = 0;
  private pSub = 0;
  private hiss = new Svf();
  private roar = new Svf();
  private wander = 0;
  private left: Track;
  private right: Track;
  private rumble = new Svf();
  private pSqueal = 0;
  private squealF = 2100;
  private pTread = 0;
  private tyre = new Svf();
  private farL = new Svf();
  private farR = new Svf();
  private dc = 0;

  constructor(private rate: number, seed: number, private p: TankSoundParams) {
    this.noise = new Noise(seed);
    this.rpm = p.idle;
    // each cylinder a little different from the next (fixed for the engine's life)
    for (let i = 0; i < Math.max(1, p.cylinders); i++) this.gains.push(1 + 0.22 * this.noise.next());
    this.left = new Track(this.noise, rate, 410, 1320);
    this.right = new Track(this.noise, rate, 440, 1240);
    this.rumble.set(85, 0.7, rate);
    this.mech.set(650, 0.6, rate);
    this.knock.set(1900, 0.9, rate);
    this.tyre.set(800, 0.7, rate);
  }

  process(L: Float32Array, R: Float32Array) {
    const { rate, p, noise } = this;
    const n = L.length;
    const dt = 1 / rate;
    for (let i = 0; i < n; i++) {
      if (this.tick-- <= 0) {
        this.tick = SLOW;
        const k = 1 - Math.exp((-SLOW * dt) / 0.06);
        this.rev += (Math.min(1.1, Math.max(0, (this.rpm - p.idle) / Math.max(1, p.rated - p.idle))) - this.rev) * k;
        this.loadS += (Math.min(1, Math.max(0, this.load)) - this.loadS) * k;
        this.speedS += (Math.abs(this.speed) - this.speedS) * k;
        this.turnS += (Math.min(1, Math.max(0, this.turn)) - this.turnS) * (1 - Math.exp((-SLOW * dt) / 0.25));
        this.levelS += (this.level / (1 + this.distance / 50) - this.levelS) * k;
        // the chargers take their time to come up
        this.boost += (this.loadS * (0.3 + 0.7 * this.rev) - this.boost) * (1 - Math.exp((-SLOW * dt) / 0.6));
        this.wander += (noise.next() - this.wander) * 0.02;
        this.exhaust.set(150 + 330 * this.loadS + 120 * this.rev, 1.1, rate);
        this.hiss.set(2600 + 3800 * this.rev, 0.6, rate);
        this.roar.set(260 + 420 * this.rev, 0.6, rate);
        const far = 15000 / (1 + this.distance / 45);
        this.farL.set(far, 0.7, rate);
        this.farR.set(far, 0.7, rate);
        if (noise.next() > 0.96) this.squealF = 1700 + 900 * (noise.next() + 1) * 0.5;
      }
      const rev = this.rev, load = this.loadS, v = this.speedS;
      const w = noise.next();
      let eng = 0;
      if (p.engine === 'diesel') {
        const rpm = p.idle + rev * (p.rated - p.idle);
        this.cyc += (rpm / 120) * dt;
        if (this.cyc >= 1) this.cyc -= 1;
        const ph = this.cyc * p.cylinders;
        const cyl = Math.floor(ph);
        const fr = ph - cyl;
        const g = this.gains[cyl % this.gains.length];
        // the firing's pressure pulse, then its ringing down until the next
        const pulse = g * Math.exp(-fr * 5) - 0.2;
        this.exhaust.run(pulse);
        this.knock.run(w * g * Math.exp(-fr * 14));
        this.mech.run(w);
        this.pWhistle += (3200 + 8200 * this.boost) * dt;
        if (this.pWhistle >= 1) this.pWhistle -= 1;
        eng =
          this.exhaust.lp * (0.5 + 0.75 * load) * (0.6 + 0.4 * rev) +
          this.knock.bp * (0.34 - 0.16 * load) * (0.7 + 0.5 * rev) +
          this.mech.bp * (0.05 + 0.16 * rev) +
          Math.sin(this.pWhistle * TAU) * 0.035 * this.boost * this.boost;
      } else {
        // the gas generator idles at about two thirds of its speed: the whine never goes away
        const f = 2300 + 4300 * rev + 60 * this.wander;
        this.pWhine += f * dt;
        if (this.pWhine >= 1) this.pWhine -= 1;
        this.pWhine2 += f * 1.013 * dt;
        if (this.pWhine2 >= 1) this.pWhine2 -= 1;
        this.pSub += f * 0.5 * dt;
        if (this.pSub >= 1) this.pSub -= 1;
        this.hiss.run(w);
        this.roar.run(noise.next());
        eng =
          (Math.sin(this.pWhine * TAU) + 0.8 * Math.sin(this.pWhine2 * TAU) + 0.5 * Math.sin(this.pSub * TAU)) * 0.045 * (0.55 + 0.45 * rev) +
          this.hiss.hp * (0.055 + 0.11 * rev) +
          this.roar.lp * (0.5 + 1.9 * rev * (0.6 + 0.4 * load)) * (1 + 0.25 * this.wander);
      }
      let l = eng, r = eng;
      if (p.pitch > 0) {
        // the tracks: clanks from each side, the wheels' rumble under them, the squeal in a turn
        const step = (v / p.pitch) * dt;
        const gain = Math.min(1, v / 5) * (0.35 + 0.65 * Math.min(1, v / 18));
        const tl = this.left.run(step * (1 - 0.06 * this.turnS), gain);
        const tr = this.right.run(step * (1 + 0.06 * this.turnS), gain);
        this.rumble.run(noise.next());
        const rum = this.rumble.lp * 1.6 * Math.min(1, v / 14);
        this.pSqueal += this.squealF * dt;
        if (this.pSqueal >= 1) this.pSqueal -= 1;
        const sq = Math.sin(this.pSqueal * TAU) * 0.02 * this.turnS * Math.min(1, v / 3) * (0.6 + 0.4 * this.wander);
        l += tl * 0.5 + tr * 0.12 + rum + sq;
        r += tr * 0.5 + tl * 0.12 + rum + sq * 0.7;
      } else {
        // eight big tyres: the tread blocks' hum and the roar
        this.pTread += (v / 0.11) * dt;
        if (this.pTread >= 1) this.pTread -= 1;
        this.tyre.run(noise.next());
        const hum = (Math.sin(this.pTread * TAU) + 0.4 * Math.sin(this.pTread * 2 * TAU)) * 0.05 * Math.min(1, v / 12);
        const roar = this.tyre.bp * 0.22 * Math.min(1, v / 22);
        l += hum + roar;
        r += hum + roar;
      }
      // (no standing offset: the pulse train has one)
      const mid = (l + r) / 2;
      this.dc += (mid - this.dc) * 0.0006;
      this.farL.run((l - this.dc) * MASTER * this.levelS);
      this.farR.run((r - this.dc) * MASTER * this.levelS);
      L[i] = Math.tanh(this.farL.lp);
      R[i] = Math.tanh(this.farR.lp);
    }
  }
}

/**
 * A tank gun's shot as heard beside the vehicle (mono, `seconds` long at `rate`):
 *   - Friedlander supersonic muzzle shockwave N-wave (instantaneous overpressure + negative rarefaction phase);
 *   - crisp high-frequency supersonic dart crack & propellant snap;
 *   - chest-crushing nonlinear sub-bass propellant blast & expanding fireball gas rush;
 *   - heavy metallic gun-cradle recoil slam, hydraulic buffer thud & faint breech/stub-case clink;
 *   - smooth mountain-pass rolling thunder reflections progressively darkened by distance.
 * `calibre` (mm): a 105 sits higher and crisper than a 120 or 125.
 */
export function gunShot(rate: number, calibre: number, seed = 1, seconds = 2.6) {
  const n = Math.round(rate * seconds);
  const dry = new Float32Array(n);
  const out = new Float32Array(n);
  const noise = new Noise(seed);
  const k = 120 / calibre;
  const body = new Svf(), tail = new Svf(), crack = new Svf(), subNoise = new Svf(), mech = new Svf();
  crack.set(3100 * k, 0.55, rate);
  tail.set(145 * k, 0.65, rate);
  subNoise.set(72 * k, 0.85, rate);
  mech.set(520, 2.2, rate);

  let ph = 0;
  let ph2 = 0;
  // metallic breech / recoil modes (Hz, decay s, amp)
  const breechModes: [number, number, number][] = [
    [168, 0.095, 0.22],
    [435, 0.065, 0.14],
    [985, 0.048, 0.09],
    [1740, 0.036, 0.06],
    [2890, 0.024, 0.04],
  ];
  const tRecoil = 0.058;
  const tCase = 0.34;

  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const w = noise.next();
    const w2 = noise.next();

    // 1. Friedlander supersonic muzzle shockwave N-wave: steep rise + positive shock + negative rarefaction
    const tauN = 0.0085 / k;
    const friedlander = t < 0.08 ? (1 - t / tauN) * Math.exp(-t / (tauN * 1.15)) * Math.min(1, t / 0.00018) : 0;

    // 2. Supersonic blast crack & high-pressure propellant tear (0–28 ms)
    crack.run(w);
    const snap = (crack.hp * 1.15 + w * 0.55) * Math.exp(-t / (0.011 / k)) * Math.min(1, t / 0.00022);

    // 3. Nonlinear chest-shaking sub-bass propellant blast (no clean sine beep: saturated dual-sweep + sub turbulence)
    ph += ((31 + 58 * Math.exp(-t / (0.048 / k))) * k) / rate;
    ph2 += ((54 + 92 * Math.exp(-t / (0.025 / k))) * k) / rate;
    subNoise.run(w2);
    const blastTone = Math.tanh((Math.sin(ph * TAU) * 1.35 + Math.sin(ph2 * TAU) * 0.45) * 1.4) * Math.exp(-t / (0.21 / k)) * Math.min(1, t / 0.0014);
    const blastTurb = subNoise.lp * 2.1 * Math.exp(-t / (0.29 / k)) * Math.min(1, t / 0.003);

    // 4. Expanding fireball & muzzle-brake gas rush sweeping down from 3.6 kHz to 140 Hz
    if ((i & 7) === 0) body.set((140 + 3450 * Math.exp(-t / (0.058 / k))) * k, 0.68, rate);
    body.run(w);
    const rush = (body.lp * 1.15 + body.bp * 0.55) * Math.exp(-t / (0.28 / k)) * Math.min(1, t / 0.0006);

    // 5. Low atmospheric roll from the expanding pressure dome
    tail.run(w2);
    const roll = tail.lp * 1.35 * Math.exp(-t / 0.72) * Math.min(1, t / 0.055);

    // 6. Heavy turret recoil slam (t ≈ 58 ms) + faint ejected stub-case metallic clink (t ≈ 340 ms)
    let hardware = 0;
    if (t >= tRecoil && t < tRecoil + 0.35) {
      const tr = t - tRecoil;
      mech.run(w * Math.exp(-tr / 0.018));
      hardware += mech.bp * 0.85;
      for (const [f, tau, g] of breechModes) hardware += Math.sin(TAU * f * tr) * Math.exp(-tr / tau) * g;
    }
    if (t >= tCase && t < tCase + 0.22) {
      const tc = t - tCase;
      hardware += (Math.sin(TAU * 1420 * tc) * 0.04 + Math.sin(TAU * 2380 * tc) * 0.032 + Math.sin(TAU * 3640 * tc) * 0.02) * Math.exp(-tc / 0.045) * Math.min(1, tc / 0.0008);
    }

    dry[i] = friedlander * 1.35 + snap * 1.35 + blastTone * 1.05 + blastTurb + rush + roll + hardware;
  }

  // Smooth mountain-pass / valley rolling thunder reflections (each tap individually low-pass damped — zero step artifact!)
  out.set(dry);
  const taps: [number, number, number][] = [
    [0.19, 0.28, 1200],
    [0.33, 0.24, 780],
    [0.51, 0.19, 520],
    [0.74, 0.15, 360],
    [1.02, 0.11, 250],
    [1.36, 0.08, 180],
    [1.76, 0.055, 135],
  ];
  for (const [sec, gain, cutHz] of taps) {
    const at = Math.round((sec + 0.025 * noise.next()) * rate);
    const a = 1 - Math.exp((-TAU * cutHz) / rate);
    let lp1 = 0, lp2 = 0;
    for (let i = 0; i + at < n; i++) {
      lp1 += (dry[i] - lp1) * a;
      lp2 += (lp1 - lp2) * a;
      out[i + at] += lp2 * gain;
    }
  }

  const end = Math.round(0.32 * rate);
  for (let i = 0; i < n; i++) {
    const fade = i > n - end ? (n - i) / end : 1;
    out[i] = Math.tanh(out[i] * 1.45) * 0.84 * fade;
  }
  return out;
}

/**
 * A shell's end as heard near it (mono): on the ground a supersonic dart snap, deep earth thud and granular
 * gravel/stone debris scatter; on a vehicle (`metal`) a brutal hypervelocity armor-plate strike with inharmonic
 * steel ring and ricochet zing. (These rounds are APFSDS darts: kinetic impact, not HE.)
 */
export function shellBurst(rate: number, metal: boolean, seed = 2, seconds = 1.2) {
  const n = Math.round(rate * seconds);
  const out = new Float32Array(n);
  const noise = new Noise(seed);
  const dirt = new Svf(), snap = new Svf(), debris = new Svf();
  dirt.set(metal ? 1150 : 340, 0.65, rate);
  snap.set(metal ? 4200 : 2800, 0.65, rate);
  debris.set(metal ? 2600 : 1450, 1.3, rate);
  const partials: [number, number, number][] = metal
    ? [
        [390, 0.36, 0.95],
        [742, 0.28, 0.85],
        [1195, 0.22, 0.72],
        [1890, 0.16, 0.58],
        [2960, 0.11, 0.42],
        [4320, 0.065, 0.28],
      ]
    : [];
  let ph = 0, zing = 0;
  let gritEnv = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const w = noise.next();
    const w2 = noise.next();
    snap.run(w);
    dirt.run(w2);
    ph += (38 + 82 * Math.exp(-t / 0.032)) / rate;
    // granular stone/dirt scatter or metallic spall pings after impact
    if (t > 0.025 && t < (metal ? 0.25 : 0.62) && noise.next() > (metal ? 0.996 : 0.992)) {
      gritEnv += (0.35 + 0.65 * Math.abs(w)) * Math.exp(-t / (metal ? 0.14 : 0.32));
    }
    gritEnv *= 1 - 140 / rate;
    debris.run(w * gritEnv);

    let x =
      (snap.hp * 1.1 + w * 0.45) * Math.exp(-t / (metal ? 0.0045 : 0.008)) * (metal ? 1.45 : 0.85) +
      Math.tanh(Math.sin(ph * TAU) * 1.4) * Math.exp(-t / (metal ? 0.11 : 0.17)) * (metal ? 0.65 : 1.15) +
      dirt.lp * Math.exp(-t / (metal ? 0.09 : 0.32)) * (metal ? 0.9 : 1.35) +
      debris.bp * (metal ? 0.45 : 0.75);

    if (metal) {
      // slight downward pitch bend right on strike + high-Q inharmonic armor modes + brief ricochet zing
      const bend = 1 + 0.035 * Math.exp(-t / 0.015);
      for (const [f, tau, g] of partials) x += Math.sin(TAU * f * bend * t) * Math.exp(-t / tau) * g * 0.36;
      zing += (3200 - 1100 * Math.min(1, t / 0.22)) / rate;
      x += Math.sin(zing * TAU) * Math.exp(-t / 0.085) * 0.14;
    }

    const fade = i > n - 2400 ? (n - i) / 2400 : 1;
    out[i] = Math.tanh(x * 1.25) * 0.76 * fade * Math.min(1, t / 0.00025);
  }
  return out;
}
