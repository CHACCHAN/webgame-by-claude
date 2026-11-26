/**
 * A twin-engined fighter's sound, synthesised (no recordings), DOM-free: the same code runs in the AudioWorklet 'jet'
 * (jet.worklet.ts) and in Node (tools/jet-wav.ts renders and measures it).
 *
 * Heard from behind and a little above, where the game's camera is. Per engine, each with its own noise and a
 * fraction of a percent apart in speed so that the two beat:
 *   - the fan's whine: its blade-passing tone (and 2nd/3rd harmonics) following the low-pressure spool, which runs
 *     from about a fifth of its speed at idle; a fainter, higher compressor tone and a hollow intake-duct resonance.
 *     They carry the sound at idle and on the taxiway and are drowned by the exhaust at power;
 *   - "buzz-saw" tones of the shaft's orders once the fan's tips are supersonic (above ~78 % fan speed);
 *   - the core's hiss (high-passed noise);
 *   - the exhaust: deep sub-bass plume rumble (40–65 Hz), mixing roar around the Strouhal peak of the jet
 *     (150–260 Hz dry), ragged shear-layer tearing (750–1400 Hz), and broadband shock-associated noise (BBSAN,
 *     2.0–3.4 kHz at high nozzle pressure ratios), stirred by two-timescale turbulence (slow plume billow + fast rip);
 *   - the afterburner: heavier sub-bass & core roar, an explosive ignition boom/gas-bloom as it lights, and
 *     supersonic crackle (asymmetric steep positive shock N-waves with slight rarefaction undershoot — strongly
 *     positive skewness only in afterburner).
 * `distance` (m from the listener: the take-off after the finish) takes level and treble away.
 * Estimates throughout: blade counts and speeds are those of an engine of the F100's class, the levels are set
 * against the measurements `tools/jet-wav.ts` prints (idle ≈ −33, military ≈ −23, afterburner ≈ −17 dBFS RMS).
 */
export interface JetSoundParams {
  /** thrust at idle and at military power as shares of the thrust in full afterburner */
  idle: number;
  dry: number;
  /** fan blade-passing frequency at full speed (Hz) and the compressor tone's */
  fan: number;
  compressor: number;
  /** exhaust: the mixing noise's peak at military power (Hz) */
  peak: number;
}

export const JET_SOUND: JetSoundParams = { idle: 0.04, dry: 0.62, fan: 4600, compressor: 9300, peak: 250 };

/** overall level: full afterburner at the camera ≈ −17 dBFS RMS */
const MASTER = 0.48;

class Noise {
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
class Svf {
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

const TAU = Math.PI * 2;
/** the buzz-saw's shaft orders and their (fixed, uneven) strengths */
const SAW_ORDER = [7, 9, 10, 12, 13, 15];
const SAW_GAIN = [0.9, 0.65, 1.0, 0.55, 0.78, 0.42];
/** a sine by table (phases are kept in turns): `Math.sin` per tone and sample cost a tenth of a core */
const TABLE = 4096;
const SIN = new Float32Array(TABLE);
for (let i = 0; i < TABLE; i++) SIN[i] = Math.sin((i / TABLE) * TAU);
const sin = (turns: number) => SIN[((turns - Math.floor(turns)) * TABLE) | 0];
/** the slow walks (the tones' wander, the flutter, the exhaust's turbulence) are stepped every this many samples */
const SLOW = 16;

class Engine {
  private noise: Noise;
  private detune: number;
  private pFan = 0;
  private pComp = 0;
  private pShaft = 0;
  private wander = 0;
  private flutter = 0;
  private turbSlow = 0;
  private turbFast = 0;
  private shockPos = 0;
  private shockNeg = 0;
  private boomEnv = 0;
  private boomPhase = 0;
  private boomGas = 0;
  private lit = false;
  private tick = 0;
  private duct = new Svf();
  private hiss = new Svf();
  private roar = new Svf();
  private rumble = new Svf();
  private tear = new Svf();
  private bbsan = new Svf();
  private crack = new Svf();
  private boomFilt = new Svf();
  // per block
  private gFan = 0;
  private gComp = 0;
  private gDuct = 0;
  private gSaw = 0;
  private gHiss = 0;
  private gRoar = 0;
  private gRumble = 0;
  private gTear = 0;
  private gBbsan = 0;
  private gCrack = 0;
  private fFan = 0;
  private fComp = 0;
  private fShaft = 0;
  private crackRate = 0;

  constructor(private p: JetSoundParams, private rate: number, seed: number, side: number) {
    this.noise = new Noise(seed);
    this.detune = 1 + side * 0.0042;
    this.pFan = Math.abs(this.noise.next());
    this.boomFilt.set(220, 0.7, rate);
  }

  /** once per block: spool 0 = idle … 1 = military power, afterburner 0…1 */
  set(spool: number, ab: number) {
    const p = this.p, rate = this.rate;
    // the fan idles at about a fifth of its speed, the core at two thirds
    const n1 = (0.21 + 0.79 * Math.pow(spool, 1.25)) * this.detune;
    const n2 = (0.65 + 0.35 * spool) * this.detune;
    const thrust = p.idle + (p.dry - p.idle) * spool + (1 - p.dry) * ab;
    this.fFan = (p.fan * n1) / rate;
    this.fComp = (p.compressor * n2) / rate;
    this.fShaft = ((p.fan / 30) * n1) / rate;
    // the whine + metallic intake duct resonance: crisp from idle, buried under the exhaust at military/AB
    this.gFan = 0.095 * (0.55 + 0.9 * n1) * (1 - 0.84 * spool) * (1 - 0.55 * ab);
    this.gComp = 0.024 * (0.6 + 0.4 * spool) * (1 - 0.65 * ab);
    this.gDuct = 0.045 * (1 - 0.75 * spool) * (1 - 0.6 * ab);
    this.gSaw = 0.042 * smooth(0.76, 0.96, n1) * (1 - 0.42 * ab);
    this.gHiss = 0.055 + 0.12 * spool * spool;
    this.gRoar = 0.14 + 4.3 * Math.pow(thrust, 1.5);
    this.gRumble = 4.6 * thrust * thrust * (0.65 + 0.85 * ab);
    this.gTear = 1.35 * Math.pow(thrust, 1.35) * (1 + 0.2 * ab);
    // broadband shock-associated noise (BBSAN): rises once the exhaust goes supersonic (high dry & afterburner)
    this.gBbsan = 0.36 * smooth(0.48, 0.95, thrust) * (0.6 + 0.65 * ab);
    this.gCrack = 0.72 * ab;
    this.crackRate = (210 * ab * ab) / rate;

    this.duct.set((1450 + 850 * spool) * this.detune, 4.2, rate);
    this.hiss.set(3400 + 2800 * spool, 0.7, rate);
    // hotter, wider supersonic plume in AB pushes the Strouhal roar peak deeper while BBSAN screams above 2 kHz
    this.roar.set(p.peak * (0.54 + 0.46 * spool) * (1 - 0.34 * ab) * this.detune, 0.62, rate);
    this.rumble.set(66 - 18 * ab, 0.75, rate);
    this.tear.set((840 + 480 * spool) * (1 - 0.14 * ab), 0.52, rate);
    this.bbsan.set((2200 + 1100 * spool) * (1 - 0.12 * ab) * this.detune, 1.15, rate);
    this.crack.set(2900, 0.75, rate);

    if (ab > 0.08 && !this.lit) {
      this.lit = true;
      this.boomEnv = 1;
      this.boomGas = 1;
      this.boomPhase = 0;
    } else if (ab < 0.02) this.lit = false;
  }

  /** one sample */
  run() {
    const n = this.noise, rate = this.rate;
    const w = n.next();
    // multi-timescale turbulence: slow billowing plume (≈4.5 Hz) + fast tearing eddy flutter (≈28 Hz)
    if (++this.tick >= SLOW) {
      this.tick = 0;
      this.wander += (w - this.wander) * ((180 * SLOW) / rate);
      this.flutter += (n.next() - this.flutter) * ((65 * SLOW) / rate);
      this.turbSlow += (n.next() - this.turbSlow) * ((28 * SLOW) / rate);
      this.turbFast += (n.next() - this.turbFast) * ((175 * SLOW) / rate);
    }
    const bend = 1 + this.wander * 0.0055;
    this.pFan += this.fFan * bend;
    this.pComp += this.fComp * bend;
    this.pShaft += this.fShaft;
    if (this.pFan > 1) this.pFan -= 1;
    if (this.pComp > 1) this.pComp -= 1;
    if (this.pShaft > 4096) this.pShaft -= 4096;

    const fanWave = sin(this.pFan) + 0.36 * sin(2 * this.pFan) + 0.14 * sin(3 * this.pFan);
    let out = fanWave * this.gFan * (1 + this.flutter * 1.1) + sin(this.pComp) * this.gComp;
    if (this.gDuct > 1e-4) {
      this.duct.run(w);
      out += this.duct.bp * this.gDuct * (1 + 0.6 * this.flutter);
    }
    if (this.gSaw > 1e-4) {
      let saw = 0;
      for (let k = 0; k < SAW_ORDER.length; k++) saw += sin(this.pShaft * SAW_ORDER[k]) * SAW_GAIN[k];
      out += saw * this.gSaw;
    }
    this.hiss.run(w);
    out += this.hiss.hp * this.gHiss;

    // turbulent jet mixing & supersonic shear layer
    const billow = 1 + this.turbSlow * 1.45;
    const rip = 1 + this.turbFast * 1.25;
    const x = n.next();
    this.roar.run(x);
    this.rumble.run(x);
    this.tear.run(w);
    out += (this.roar.bp * this.gRoar + this.rumble.lp * this.gRumble) * billow + this.tear.bp * this.gTear * rip;

    if (this.gBbsan > 1e-4) {
      this.bbsan.run(n.next());
      out += this.bbsan.bp * this.gBbsan * (0.75 + 0.55 * rip);
    }

    if (this.gCrack > 1e-4) {
      // authentic supersonic crackle: steep positive shock spikes with slower rarefaction recovery (skewness > 0.35)
      if (x * 0.5 + 0.5 < this.crackRate) {
        const amp = 0.65 + 1.35 * w * w;
        this.shockPos += amp;
        this.shockNeg += amp * 0.36;
      }
      this.shockPos *= 1 - 920 / rate;
      this.shockNeg *= 1 - 220 / rate;
      this.crack.run(w);
      const nWave = this.shockPos - this.shockNeg * 0.48;
      out += (nWave * 1.15 + this.shockPos * this.crack.bp * 0.55) * this.gCrack;
    }

    if (this.boomEnv > 1e-3 || this.boomGas > 1e-3) {
      // afterburner light-off "WHUMP": downward-sweeping pressure wave + turbulent combustion gas bloom
      const fBoom = 34 + 48 * this.boomEnv;
      this.boomPhase += fBoom / rate;
      if (this.boomPhase > 1) this.boomPhase -= 1;
      this.boomFilt.run(x);
      out += Math.tanh(sin(this.boomPhase) * 1.4) * this.boomEnv * 0.34 + this.boomFilt.lp * this.boomGas * 0.65;
      this.boomEnv *= 1 - 6.8 / rate;
      this.boomGas *= 1 - 3.6 / rate;
    }
    return out;
  }
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
}

export class JetSynth {
  /** inputs, read once per block: spool 0…1, afterburner 0…1, level 0…1, distance to the listener (m) */
  spool = 0;
  afterburner = 0;
  level = 1;
  distance = 0;

  private engines: [Engine, Engine];
  private sp = 0;
  private ab = 0;
  private lv = 0;
  private far = 0;
  private lpL = 0;
  private lpR = 0;
  private dcL = 0;
  private dcR = 0;

  constructor(private rate: number, seed: number, params: JetSoundParams = JET_SOUND) {
    this.engines = [new Engine(params, rate, seed * 2 + 1, 1), new Engine(params, rate, seed * 2 + 7919, -1)];
  }

  process(L: Float32Array, R: Float32Array) {
    const n = L.length, rate = this.rate;
    // (the inputs come per frame of the game: eased over a few blocks)
    const ease = 1 - Math.exp(-n / (0.06 * rate));
    this.sp += (this.spool - this.sp) * ease;
    this.ab += (this.afterburner - this.ab) * ease;
    this.lv += (this.level - this.lv) * ease;
    this.far += (this.distance - this.far) * ease;
    const [a, b] = this.engines;
    a.set(this.sp, this.ab);
    b.set(this.sp, this.ab);
    // away from the listener: 1 / distance beyond the first 160 m, and the air takes the treble first
    const gain = (MASTER * this.lv) / (1 + this.far / 160);
    const cut = 1 - Math.exp((-TAU * (16000 / (1 + this.far / 220))) / rate);
    if (gain < 1e-5) {
      L.fill(0);
      if (R !== L) R.fill(0);
      return;
    }
    for (let i = 0; i < n; i++) {
      const l = a.run(), r = b.run();
      // the left engine a little to the left, the right one to the right
      this.lpL += ((l * 0.64 + r * 0.36) * gain - this.lpL) * cut;
      this.lpR += ((r * 0.64 + l * 0.36) * gain - this.lpR) * cut;
      // (no standing offset from the one-sided crackle)
      this.dcL += (this.lpL - this.dcL) * (20 / rate);
      this.dcR += (this.lpR - this.dcR) * (20 / rate);
      L[i] = Math.tanh((this.lpL - this.dcL) * 1.15) / 1.15;
      if (R !== L) R[i] = Math.tanh((this.lpR - this.dcR) * 1.15) / 1.15;
    }
  }
}
