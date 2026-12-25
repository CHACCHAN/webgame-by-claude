// What is heard when a loose thing of the streets is knocked over (`Shoves.ts`): short knocks by what the thing is made
// of, worked out here (no recordings) and played through the game's effects bus.
//
// A knock is what a real one is: a blow (a pulse as long as the two touch, a little noise with it), once and then as the
// thing rocks and rolls, into the few notes its body has, each dying away at its own pace. Plastic is hollow and dead,
// steel rings, a bicycle is a handful of clanks one after another, a crate with bottles rattles. Frequencies and times are
// estimates by what such bodies are (their size, their walls), not measurements. How loud they come out against the
// vehicles: `npx tsx tools/city/knocks-wav.ts`; nothing here may come near a car under power.
import * as THREE from 'three';
import type { AudioEngine } from '../../audio/AudioEngine';
import { Noise, Svf } from '../../audio/tank';
import { KINDS, MADE, THING } from './kinds';

/** Hz, s until a third of it is left, how loud */
type Note = readonly [f: number, tau: number, a: number];
interface Voice {
  /** s */
  long: number;
  /** s the two touch: the shorter, the brighter */
  touch: number;
  notes: readonly Note[];
  /** when it knocks (s) and how hard: the first is the blow */
  blows: readonly (readonly [at: number, a: number])[];
  /** noise that goes with each blow: Hz in the middle, how narrow, s, how loud */
  hiss: readonly [f: number, q: number, tau: number, a: number];
  /** small bright knocks strewn over it (shards, bottles, film): how many a second at first, over how long (s), their notes, how loud */
  rattle?: readonly [n: number, tau: number, notes: readonly Note[], a: number];
  /** brings every voice to about the same loudness (dB, by `tools/city/knocks-wav.ts`) */
  level: number;
}
/** `MADE`, and what a crate full of bottles is besides */
export const BOTTLES = 9;
const VOICES: Record<number, Voice> = {
  [MADE.plastic]: {
    long: 0.4, touch: 0.0007, hiss: [1700, 0.6, 0.012, 1.7], blows: [[0, 1], [0.095, 0.4], [0.17, 0.2]], level: 7,
    notes: [[155, 0.04, 1], [280, 0.034, 0.85], [455, 0.027, 0.65], [715, 0.019, 0.5], [1140, 0.012, 0.35], [1900, 0.008, 0.22]],
  },
  [MADE.steel]: {
    long: 0.8, touch: 0.00025, hiss: [3000, 0.6, 0.006, 1.4], blows: [[0, 1], [0.13, 0.42], [0.215, 0.22], [0.27, 0.1]], level: -1,
    notes: [[405, 0.13, 0.8], [865, 0.15, 1], [1315, 0.12, 0.7], [1985, 0.1, 0.55], [2760, 0.075, 0.4], [3910, 0.05, 0.25]],
  },
  [MADE.wood]: {
    // (its two leaves clap together)
    long: 0.35, touch: 0.0005, hiss: [2100, 0.6, 0.007, 1.6], blows: [[0, 1], [0.052, 0.65], [0.13, 0.28], [0.19, 0.12]], level: 1,
    notes: [[205, 0.034, 1], [470, 0.025, 0.85], [925, 0.016, 0.6], [1680, 0.01, 0.4], [2900, 0.006, 0.22]],
  },
  [MADE.sack]: {
    long: 0.45, touch: 0.006, hiss: [780, 0.45, 0.07, 1.5], blows: [[0, 1], [0.11, 0.35]], level: 2,
    notes: [[72, 0.04, 1], [128, 0.03, 0.55], [240, 0.02, 0.25]],
    rattle: [260, 0.13, [[3300, 0.0025, 1], [5200, 0.002, 0.7], [1900, 0.012, 0.35]], 0.055],
  },
  [MADE.cycle]: {
    // (frame, wheels, stand, basket: none of them at the same moment; its bell last)
    long: 0.9, touch: 0.0003, hiss: [2600, 0.6, 0.014, 1.2], blows: [[0, 1], [0.034, 0.55], [0.075, 0.75], [0.128, 0.4], [0.2, 0.6], [0.262, 0.28], [0.35, 0.3], [0.44, 0.12]], level: -3,
    notes: [[330, 0.05, 0.55], [605, 0.06, 0.65], [975, 0.06, 0.75], [1470, 0.055, 0.65], [2240, 0.05, 0.6], [3290, 0.04, 0.42], [4650, 0.028, 0.25], [2660, 0.32, 0.05]],
  },
  [MADE.clay]: {
    long: 0.5, touch: 0.0005, hiss: [1300, 0.5, 0.01, 1.5], blows: [[0, 1], [0.1, 0.35], [0.165, 0.18]], level: 3,
    notes: [[88, 0.035, 0.9], [235, 0.022, 0.8], [560, 0.017, 1], [1240, 0.012, 0.65], [2310, 0.007, 0.35]],
    rattle: [46, 0.1, [[2700, 0.009, 1], [4100, 0.007, 0.8], [5300, 0.005, 0.5]], 0.1],
  },
  [MADE.foam]: {
    long: 0.22, touch: 0.0015, hiss: [950, 0.5, 0.025, 1.8], blows: [[0, 1], [0.08, 0.35]], level: 4,
    notes: [[185, 0.02, 0.8], [320, 0.015, 0.7], [610, 0.01, 0.4]],
  },
  [MADE.rubber]: {
    long: 0.3, touch: 0.003, hiss: [1100, 0.5, 0.016, 1.6], blows: [[0, 1], [0.062, 0.3]], level: 4,
    notes: [[92, 0.05, 1], [168, 0.036, 0.6], [305, 0.022, 0.35]],
  },
  [MADE.sheet]: {
    // (a thin box: many notes close together)
    long: 0.6, touch: 0.0004, hiss: [2400, 0.5, 0.012, 1.4], blows: [[0, 1], [0.047, 0.5], [0.125, 0.38], [0.21, 0.2]], level: -1,
    notes: [[178, 0.06, 0.8], [262, 0.07, 0.85], [391, 0.075, 0.9], [566, 0.07, 0.8], [802, 0.06, 0.65], [1130, 0.05, 0.5], [1585, 0.04, 0.4], [2240, 0.03, 0.3], [3180, 0.02, 0.2]],
  },
  [BOTTLES]: {
    long: 0.7, touch: 0.0006, hiss: [1700, 0.6, 0.012, 1.3], blows: [[0, 1], [0.09, 0.4], [0.17, 0.2]], level: -1,
    notes: [[170, 0.036, 0.9], [300, 0.03, 0.8], [495, 0.024, 0.55], [820, 0.016, 0.35]],
    rattle: [85, 0.17, [[2350, 0.03, 1], [3870, 0.022, 0.8], [5450, 0.014, 0.5], [1620, 0.02, 0.4]], 0.17],
  },
};

const TAU = Math.PI * 2, { max, min, sin, cos, exp, hypot, round } = Math;
/** x through a body with one note, onto out */
function ring(x: Float32Array, out: Float32Array, rate: number, f: number, tau: number, a: number) {
  if (f > rate * 0.45) return;
  const r = exp(-1 / (tau * rate)), w = (TAU * f) / rate, b = 2 * r * cos(w), c = r * r, g = a * sin(w);
  let y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = x[i] * g + b * y1 - c * y2;
    (out[i] += y), (y2 = y1), (y1 = y);
  }
}

/** One knock: `made` as in `MADE` or `BOTTLES`; every `seed` sounds a little different. At its loudest about 1. */
export function knock(made: number, seed: number, rate: number): Float32Array {
  const v = VOICES[made], n = round(v.long * rate), blows = new Float32Array(n), small = new Float32Array(n), out = new Float32Array(n), noise = new Noise(7919 * (made + 1) + 104729 * seed), any = (by: number) => 1 + by * noise.next(), size = any(0.07);
  /** a blow: a hump as long as the two touch, of area 1 */
  const blow = (x: Float32Array, at: number, touch: number, a: number) => {
    const m = max(2, round(touch * rate)), i0 = round(at * rate);
    for (let i = 0; i < m && i0 + i < n; i++) x[i0 + i] += (a * (1 - cos((TAU * (i + 0.5)) / m))) / m;
  };
  const hits = v.blows.map(([at, a], i) => [i ? at * any(0.25) : 0, i ? a * any(0.35) : a] as const);
  for (const [at, a] of hits) blow(blows, at, v.touch * any(0.2), a);
  for (const [f, tau, a] of v.notes) ring(blows, out, rate, (f / size) * any(0.035), tau * any(0.2), a * any(0.35));
  const [hf, hq, ht, ha] = v.hiss, band = new Svf();
  band.set(hf, hq, rate);
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (const [at, a] of hits) {
      const t = i / rate - at;
      if (t >= 0) e += a * exp(-t / ht) * min(1, t / (0.3 * v.touch + 1e-4));
    }
    band.run(noise.next() * e);
    out[i] += band.bp * ha;
  }
  if (v.rattle) {
    const [many, tau, notes, a] = v.rattle;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      if ((noise.next() + 1) / 2 < (many / rate) * exp(-t / tau) * min(1, t / 0.004)) blow(small, t, 0.00015, (0.35 + 0.65 * Math.abs(noise.next())) * a);
    }
    const bright = new Float32Array(n);
    for (const [f, t, b] of notes) for (const by of [0.93, 1.06]) ring(small, bright, rate, f * by * any(0.05), t * any(0.2), b);
    for (let i = 0; i < n; i++) out[i] += bright[i];
  }
  let top = 1e-9;
  for (let i = 0; i < n; i++) {
    // (its end is no click)
    out[i] *= min(1, (n - i) / (0.02 * rate));
    top = max(top, Math.abs(out[i]));
  }
  for (let i = 0; i < n; i++) out[i] /= top;
  return out;
}

/** how loud a knock is (0 … 1): kg, m/s in an instant */
export const loudness = (kg: number, hard: number) => min(1, 0.2 * (kg / 5) ** 0.25 * (hard / 3) ** 0.7);
/** dB on the effects bus of the loudest knock beside one's ear; by voice, so that a sack is no louder than a keg */
const LEVEL = 0.5, EVEN = (made: number) => 10 ** (VOICES[made].level / 20);
/** m at which half is left; versions of each; knocks begun in a frame, heard at once; what is fainter is not made */
const HALF = 12, VERSIONS = 3, A_FRAME = 4, AT_ONCE = 14, FAINT = 0.012;
const RATE = 44100;
/** what a knock is played at, `d` m away */
export const gainOf = (made: number, kg: number, hard: number, d: number) => (loudness(kg, hard) * LEVEL * EVEN(made)) / (1 + d / HALF);
/** what is heard when such a thing is knocked: a crate that is not empty rattles */
export const voiceOf = (kind: number, look: number) => (kind === THING.crate && look < 3 ? BOTTLES : KINDS[kind].made);

interface Knock {
  made: number;
  gain: number;
  d: number;
  side: number;
}

export class Knocks {
  /** live numbers for a probe */
  readonly count = { made: 0, dropped: 0, now: 0 };
  private readonly waves = new Map<number, Float32Array[]>();
  private readonly buffers = new Map<Float32Array, AudioBuffer>();
  private readonly due: { made: number; kg: number; hard: number; x: number; y: number; z: number }[] = [];
  private n = 0;
  private readonly right = new THREE.Vector3(1, 0, 0);

  constructor(private readonly audio: () => AudioEngine | null) {
    // (behind the loading screen: 30 short waves)
    for (const made of Object.keys(VOICES)) this.waves.set(+made, Array.from({ length: VERSIONS }, (_, k) => knock(+made, k + 1, RATE)));
  }

  /** a thing was knocked: which kind, whether something is in it, how hard (m/s), where */
  hear(kind: number, look: number, kg: number, hard: number, x: number, y: number, z: number) {
    this.due.push({ made: voiceOf(kind, look), kg, hard, x, y, z });
  }

  /** Per frame: the loudest of what was knocked since the last, heard from the camera. */
  update(eye: THREE.Vector3, camera?: THREE.Camera) {
    const { due } = this, audio = due.length ? this.audio() : null;
    if (!due.length) return;
    if (camera) this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    if (audio && audio.ctx.state === 'running') {
      const all: Knock[] = due.map((k) => {
        const dx = k.x - eye.x, dy = k.y - eye.y, dz = k.z - eye.z, d = hypot(dx, dy, dz);
        return { made: k.made, gain: gainOf(k.made, k.kg, k.hard, d), d, side: (dx * this.right.x + dz * this.right.z) / (d || 1) };
      }).sort((a, b) => b.gain - a.gain);
      all.forEach((k, i) => (i < A_FRAME && this.count.now < AT_ONCE && k.gain > FAINT ? this.play(audio, k) : this.count.dropped++));
    }
    due.length = 0;
  }

  private play({ ctx, sfx }: AudioEngine, k: Knock) {
    const waves = this.waves.get(k.made)!, wave = waves[this.n++ % waves.length];
    let buffer = this.buffers.get(wave);
    if (!buffer) (buffer = ctx.createBuffer(1, wave.length, RATE)), buffer.getChannelData(0).set(wave), this.buffers.set(wave, buffer);
    const src = ctx.createBufferSource(), dull = ctx.createBiquadFilter(), level = ctx.createGain();
    (src.buffer = buffer), (src.playbackRate.value = 0.92 + 0.16 * ((this.n * 0.618034) % 1));
    (dull.type = 'lowpass'), (dull.frequency.value = 15000 / (1 + k.d / 45)), (level.gain.value = k.gain);
    let out: AudioNode = src.connect(dull).connect(level);
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      (pan.pan.value = 0.8 * k.side), (out = out.connect(pan));
    }
    out.connect(sfx);
    this.count.now++, this.count.made++;
    src.onended = () => void (this.count.now--, out.disconnect());
    src.start(ctx.currentTime + k.d / 343);
  }
}
