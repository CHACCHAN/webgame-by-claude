import { clamp } from '../util/math';
import type { CarSpec } from '../vehicle/carSpecs';
import { TrainSound } from './TrainSound';
import { BugSound } from './BugSound';
import { EvSound } from './EvSound';
import { kindOf } from '../vehicle/kinds';
import type { TrainVvvf } from '../vehicle/vvvf';
import type { VvvfData } from './vvvf/data';
import { oversampleFor } from './vvvf/engine';
import { trainVvvfAudio } from './vvvf/train';
import type { VvvfProcessorOptions } from './vvvf/vvvf.worklet';
import vvvfWorkletUrl from './vvvf/vvvf.worklet.ts?worker&url';
import { runningParams } from './running';
import type { RunningProcessorOptions } from './running.worklet';
import runningWorkletUrl from './running.worklet.ts?worker&url';
import { JetSound } from './JetSound';
import { JET_SOUND } from './jet';
import type { JetProcessorOptions } from './jet.worklet';
import jetWorkletUrl from './jet.worklet.ts?worker&url';
import { TankSound, tankSoundOf } from './TankSound';
import { gunShot, shellBurst } from './tank';
import type { TankProcessorOptions } from './tank.worklet';
import tankWorkletUrl from './tank.worklet.ts?worker&url';
import type { RainBody } from './rain';
import type { RainProcessorOptions } from './rain.worklet';
import rainWorkletUrl from './rain.worklet.ts?worker&url';
import { asset } from '../../files';

/** the VVVF control patterns (JSON from tools/vvvf-patterns.ts), each loaded when a train needs it */
const VVVF_PATTERNS = import.meta.glob<VvvfData>('./vvvf/patterns/*.json', { import: 'default' });

interface LoopConfig {
  volume: number;
  /** where each repeat starts (s): skip quiet intros */
  loopFrom: number;
  /** where the crossfade into the next repeat begins (s): before fade-outs */
  loopAt?: number;
  xfade: number;
  fadeIn: number;
}
const DEFAULT_LOOP: LoopConfig = { volume: 0.6, loopFrom: 0, xfade: 3, fadeIn: 1.5 };
/**
 * Per-track loop points of the delivered files (all normalised to -15.4 LUFS): pairs of moments whose next
 * seconds sound alike (spectral self-similarity), moved onto the same beat phase so the kicks of both passes
 * coincide during the crossfade. Tracks whose sections never repeat closely get longer crossfades.
 */
const RACE = { volume: 0.5, xfade: 1.5, fadeIn: 0.8 };
const MUSIC: Record<string, Partial<LoopConfig>> = {
  bgm_menu: { volume: 0.6, loopFrom: 55.77, loopAt: 184.62, xfade: 4 },
  bgm_garage: { volume: 0.55, loopFrom: 9.57, loopAt: 141.8, xfade: 2 },
  bgm_online: { volume: 0.6, loopFrom: 23.59, loopAt: 99.38, xfade: 2 },
  bgm_results: { volume: 0.55, loopFrom: 18.76, loopAt: 136.51, xfade: 3, fadeIn: 2 },
  bgm_race: { ...RACE, loopFrom: 59.49, loopAt: 176.79 },
  bgm_race_kirifuri: { ...RACE, loopFrom: 4.5, loopAt: 184.83, xfade: 2 },
  bgm_race_tenrou: { ...RACE, loopFrom: 50.43, loopAt: 185.33 },
  bgm_race_autobahn: { ...RACE, loopFrom: 63.9, loopAt: 140.8 },
  bgm_race_edwards: { ...RACE, loopFrom: 39.45, loopAt: 141.99, xfade: 2 },
  bgm_race_rain: { ...RACE, loopFrom: 49.69, loopAt: 145.98 },
  bgm_race_dawn: { ...RACE, loopFrom: 59.26, loopAt: 159.83, xfade: 2 },
  bgm_rival: { ...RACE, loopFrom: 71.14, loopAt: 163.75, xfade: 2 },
  bgm_ghost: { ...RACE, loopFrom: 73.84, loopAt: 184.94 },
};

/**
 * the plain rain's gain in full rain (filtered noise, where AudioWorklet is missing): −35.8 dB(A), the synthesised
 * rain's level standing over a long time (it was 0.16 = −25.8 dB(A) while that one was 10 dB higher: audio/rain.ts)
 */
const RAIN_PLAIN = 0.05;

/** Synthesised engine/tyre/wind audio built with WebAudio nodes only. */
export class EngineSound {
  private ctx: BaseAudioContext;
  readonly out: GainNode;
  private oscs: OscillatorNode[] = [];
  private oscGains: GainNode[] = [];
  private filter: BiquadFilterNode;
  private shaper: WaveShaperNode;
  private intake: AudioBufferSourceNode;
  private intakeGain: GainNode;
  private intakeFilter: BiquadFilterNode;
  private whistle: OscillatorNode | null = null;
  private whistleGain: GainNode | null = null;
  /** a supercharger's whine: geared to the crank, so it follows the revs at once */
  private whine: OscillatorNode | null = null;
  private whineGain: GainNode | null = null;
  private lastBoost = 0;
  private lastRpm = 0;
  /** firings per turn of the crank per cylinder: ½ for a four-stroke, 1 for a two-stroke */
  private perTurn: number;

  constructor(
    ctx: BaseAudioContext,
    private cylinders: number,
    turbo: boolean,
    noise: AudioBuffer,
    destination: AudioNode,
    extra: { strokes?: 2 | 4; supercharger?: boolean } = {},
  ) {
    this.ctx = ctx;
    const two = extra.strokes === 2;
    this.perTurn = two ? 1 : 0.5;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(destination);
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 2.5;
    this.shaper = ctx.createWaveShaper();
    // a two-stroke: harder clipped, buzzy and raspy (strong upper harmonics, hardly any half order)
    this.shaper.curve = makeDistortion(two ? 22 : cylinders >= 6 ? 6 : 12);
    if (two) this.filter.Q.value = 4;
    this.shaper.connect(this.filter);
    this.filter.connect(this.out);
    // harmonics: half order (lumpy rumble), firing order, 2x, 3x
    const mix = two ? [0.06, 0.6, 0.4, 0.26] : [0.35, 0.55, 0.28, 0.12];
    const types: OscillatorType[] = two ? ['sawtooth', 'square', 'sawtooth', 'square'] : ['sawtooth', 'sawtooth', 'square', 'sawtooth'];
    for (let i = 0; i < 4; i++) {
      const o = ctx.createOscillator();
      o.type = types[i];
      const g = ctx.createGain();
      g.gain.value = mix[i];
      o.connect(g).connect(this.shaper);
      o.start();
      this.oscs.push(o);
      this.oscGains.push(g);
    }
    this.intake = ctx.createBufferSource();
    this.intake.buffer = noise;
    this.intake.loop = true;
    this.intakeFilter = ctx.createBiquadFilter();
    this.intakeFilter.type = 'bandpass';
    this.intakeFilter.Q.value = 0.8;
    this.intakeGain = ctx.createGain();
    this.intakeGain.gain.value = 0;
    this.intake.connect(this.intakeFilter).connect(this.intakeGain).connect(this.out);
    this.intake.start();
    if (turbo) {
      this.whistle = ctx.createOscillator();
      this.whistle.type = 'sine';
      this.whistleGain = ctx.createGain();
      this.whistleGain.gain.value = 0;
      this.whistle.connect(this.whistleGain).connect(destination);
      this.whistle.start();
    }
    if (extra.supercharger) {
      this.whine = ctx.createOscillator();
      this.whine.type = 'triangle';
      this.whineGain = ctx.createGain();
      this.whineGain.gain.value = 0;
      this.whine.connect(this.whineGain).connect(destination);
      this.whine.start();
    }
  }

  update(rpm: number, throttle: number, boost: number, volume: number, redline: number, _brake = 0) {
    const t = this.ctx.currentTime;
    const fire = (rpm / 60) * this.cylinders * this.perTurn;
    const ratios = [0.5, 1, 2, 3];
    this.oscs.forEach((o, i) => o.frequency.setTargetAtTime(fire * ratios[i] * (1 + i * 0.003), t, 0.015));
    const load = 0.35 + throttle * 0.65;
    const rn = rpm / redline;
    this.filter.frequency.setTargetAtTime(400 + rn * 2600 * (0.5 + throttle * 0.6), t, 0.03);
    this.out.gain.setTargetAtTime(volume * (0.16 + load * 0.2) * (0.6 + rn * 0.5), t, 0.03);
    this.intakeFilter.frequency.setTargetAtTime(600 + rn * 2400, t, 0.05);
    this.intakeGain.gain.setTargetAtTime(throttle * rn * 0.55, t, 0.05);
    if (this.whistle && this.whistleGain) {
      this.whistle.frequency.setTargetAtTime(1800 + boost * 3600 + rn * 400, t, 0.05);
      this.whistleGain.gain.setTargetAtTime(volume * boost * throttle * 0.035, t, 0.08);
    }
    if (this.whine && this.whineGain) {
      // the impeller turns ~9× the crank: its whine climbs with the revs to ~5 kHz at the redline
      this.whine.frequency.setTargetAtTime(400 + rpm * 0.34, t, 0.02);
      this.whineGain.gain.setTargetAtTime(volume * rn * rn * (0.012 + 0.03 * throttle), t, 0.04);
    }
    if (throttle > 0.6) {
      this.lastBoost = boost;
      this.lastRpm = rn;
    }
  }

  /** True when a blow-off "pssh" should play (throttle lifted on boost; a supercharger's chirp high in the revs). */
  blowOff(lifted: boolean, boost: number) {
    if (this.whine) return lifted && this.lastRpm > 0.55;
    return !!this.whistle && lifted && this.lastBoost > 0.6 && boost > 0.5;
  }

  dispose() {
    this.oscs.forEach((o) => o.stop());
    this.intake.stop();
    this.whistle?.stop();
    this.whine?.stop();
    this.out.disconnect();
  }
}

function makeDistortion(k: number) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

export class AudioEngine {
  /** the page's context, or an OfflineAudioContext to render sounds (tools: the `__renderTrainSound` hook) */
  readonly ctx: AudioContext | OfflineAudioContext;
  readonly master: GainNode;
  readonly sfx: GainNode;
  readonly music: GainNode;
  /** the weather's rain: a volume of its own (settings 雨音) under the effects' */
  readonly rain: GainNode;
  /** everything but a spoken line: it steps back while one is said */
  private bed: GainNode;
  private voice: GainNode;
  private speaking: AudioBufferSourceNode | null = null;
  private noise: AudioBuffer;
  private squeal: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode };
  private wind: { gain: GainNode; filter: BiquadFilterNode };
  private engines = new Map<string, (EngineSound | TrainSound | BugSound | EvSound | JetSound | TankSound) & { kind: string }>();
  private musicNodes: AudioNode[] = [];

  constructor(offline?: OfflineAudioContext) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = offline ?? new Ctx();
    this.master = this.ctx.createGain();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ctx.destination);
    this.bed = this.ctx.createGain();
    this.bed.connect(this.master);
    this.sfx = this.ctx.createGain();
    this.sfx.connect(this.bed);
    this.rain = this.ctx.createGain();
    this.rain.connect(this.sfx);
    this.music = this.ctx.createGain();
    this.music.gain.value = 0.5;
    this.music.connect(this.bed);
    // a spoken line: without the rumble below a voice, a little presence so that it stands over an engine
    this.voice = this.ctx.createGain();
    const cut = this.ctx.createBiquadFilter();
    cut.type = 'highpass';
    cut.frequency.value = 110;
    const presence = this.ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 3200;
    presence.Q.value = 0.8;
    presence.gain.value = 3;
    this.voice.connect(cut).connect(presence).connect(this.master);
    this.noise = this.makeNoise();

    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1300;
    filter.Q.value = 7;
    const peak = this.ctx.createBiquadFilter();
    peak.type = 'peaking';
    peak.frequency.value = 2600;
    peak.gain.value = 9;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(peak).connect(gain).connect(this.sfx);
    src.start();
    this.squeal = { src, gain, filter };

    const wsrc = this.ctx.createBufferSource();
    wsrc.buffer = this.noise;
    wsrc.loop = true;
    const wf = this.ctx.createBiquadFilter();
    wf.type = 'lowpass';
    wf.frequency.value = 500;
    const wg = this.ctx.createGain();
    wg.gain.value = 0;
    wsrc.connect(wf).connect(wg).connect(this.sfx);
    wsrc.start();
    this.wind = { gain: wg, filter: wf };
  }

  private makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  resume() {
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }

  /** the sounds of the world stand still (`hold`), and how loud they are when they do not */
  private held = false;
  private loudness = 1;

  /**
   * The world stands still (a race is paused): its sounds are not heard, whatever they were at. The interface's own and the
   * music go on. (The page sets the volumes twice a second: set there as well, the engine droned on half a second later.)
   */
  hold(still: boolean) {
    this.held = still;
    this.sfx.gain.setTargetAtTime(still ? 0 : this.loudness, this.ctx.currentTime, 0.03);
    if (still) this.silenceDriving();
  }

  setVolumes(master: number, sfx: number, music: number, rain = 1) {
    this.master.gain.value = master;
    this.loudness = sfx;
    if (!this.held) this.sfx.gain.value = sfx;
    this.music.gain.value = music;
    this.voice.gain.value = sfx;
    this.rain.gain.value = rain;
    // (turned all the way down, the rain is not made at all; turned up again while it rains, it starts)
    if (rain > 0 !== this.rainWanted) {
      this.rainWanted = rain > 0;
      this.setRain(this.rainLevel);
    }
  }

  /**
   * A spoken line (the rival's voice, audio/speech): played over the rest, which steps back for as long as it lasts.
   * The samples are brought to one level (the model's lines come out at very different ones). Returns its length in seconds.
   */
  say(pcm: Float32Array<ArrayBuffer>, rate: number): number {
    if (!pcm.length) return 0;
    let peak = 1e-3;
    for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]));
    const buf = this.ctx.createBuffer(1, pcm.length, rate);
    buf.copyToChannel(pcm, 0);
    this.hush();
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const level = this.ctx.createGain();
    level.gain.value = Math.min(4, 0.8 / peak);
    src.connect(level).connect(this.voice);
    const t = this.ctx.currentTime;
    this.bed.gain.cancelScheduledValues(t);
    this.bed.gain.setTargetAtTime(0.4, t, 0.06);
    this.bed.gain.setTargetAtTime(1, t + buf.duration, 0.3);
    src.onended = () => {
      if (this.speaking === src) this.speaking = null;
    };
    src.start(t + 0.03);
    this.speaking = src;
    return buf.duration;
  }

  /** Cut a spoken line short (a new race, a new line). */
  hush() {
    const src = this.speaking;
    if (!src) return;
    this.speaking = null;
    src.onended = null;
    try {
      src.stop();
    } catch {
      // (never started)
    }
    const t = this.ctx.currentTime;
    this.bed.gain.cancelScheduledValues(t);
    this.bed.gain.setTargetAtTime(1, t, 0.15);
  }

  /** The running sound of a vehicle: a synthesised engine or electric drive, a train's traction equipment or a creature's legs. */
  engine(id: string, spec: CarSpec): EngineSound | TrainSound | BugSound | EvSound | JetSound | TankSound {
    const e = this.engines.get(id);
    // (a train on another line may run another inverter: a sound of its own)
    const kind = spec.train?.vvvf ? `${spec.id}|${spec.train.vvvf.pattern}` : spec.id;
    if (e && e.kind === kind) return e;
    if (e) this.removeEngine(id);
    const sound = this.newSound(spec);
    this.engines.set(id, Object.assign(sound, { kind }));
    return sound;
  }

  private newSound(spec: CarSpec) {
    const kind = kindOf(spec);
    if (kind === 'train') return this.trainSound(spec);
    if (kind === 'creature') return new BugSound(this.ctx, this.noise, this.sfx);
    if (spec.engine.electric) return new EvSound(this.ctx, this.noise, this.sfx);
    if (spec.jet) return this.jetSound(spec);
    if (spec.tank) return this.tankSound(spec);
    const e = spec.engine;
    return new EngineSound(this.ctx, e.cylinders, e.turbo, this.noise, this.sfx, { strokes: e.strokes, supercharger: e.supercharger });
  }

  /** A train's traction sound; its VVVF calculation (if any) and the synthesised running noise join once loaded. */
  private trainSound(spec: CarSpec) {
    const t = spec.train!;
    const sound = new TrainSound(this.ctx, t.sound, this.noise, this.sfx, t.vmax);
    const v = t.vvvf;
    if (v) this.loading.push(this.vvvfNode(v).then((n) => n && sound.setVvvf(n.node, n.ir, v, t.wheel)));
    this.loading.push(this.runningNode(t).then((node) => node && sound.setRunning(node)));
    return sound;
  }

  private jetReady: Promise<boolean> | null = null;

  /**
   * A fighter's engines (AudioWorklet 'jet', audio/jet.ts); where AudioWorklet is missing or until the module is
   * in, `JetSound`'s plain stand-in sounds.
   */
  private jetSound(spec: CarSpec) {
    const sound = new JetSound(this.ctx, this.noise, this.sfx);
    const e = spec.jet!.engines;
    this.jetReady ??= this.ctx.audioWorklet ? this.ctx.audioWorklet.addModule(jetWorkletUrl).then(() => true, () => false) : Promise.resolve(false);
    this.loading.push(
      this.jetReady.then((ok) => {
        if (!ok) return;
        const processorOptions: JetProcessorOptions = { seed: (Math.random() * 2 ** 31) >>> 0, params: { ...JET_SOUND, idle: e.idle / e.ab, dry: e.dry / e.ab } };
        sound.setNode(new AudioWorkletNode(this.ctx, 'jet', { numberOfInputs: 0, outputChannelCount: [2], processorOptions }));
      }),
    );
    return sound;
  }

  private tankReady: Promise<boolean> | null = null;

  /**
   * A tank's engine and tracks (AudioWorklet 'tank', audio/tank.ts); where AudioWorklet is missing or until the
   * module is in, the plain engine sound stands in (a turbine as six smooth cylinders).
   */
  private tankSound(spec: CarSpec) {
    const e = spec.engine;
    const sound = new TankSound(this.ctx, this.sfx, (out) => new EngineSound(this.ctx, e.cylinders || 6, e.turbo, this.noise, out));
    this.tankReady ??= this.ctx.audioWorklet ? this.ctx.audioWorklet.addModule(tankWorkletUrl).then(() => true, () => false) : Promise.resolve(false);
    this.loading.push(
      this.tankReady.then((ok) => {
        if (!ok) return;
        const processorOptions: TankProcessorOptions = { seed: (Math.random() * 2 ** 31) >>> 0, params: tankSoundOf(spec) };
        sound.setNode(new AudioWorkletNode(this.ctx, 'tank', { numberOfInputs: 0, outputChannelCount: [2], processorOptions }));
      }),
    );
    return sound;
  }

  private shots = new Map<string, AudioBuffer>();

  /** a one-shot made in audio/tank.ts, kept as a buffer */
  private shotBuffer(key: string, make: (rate: number) => Float32Array) {
    let b = this.shots.get(key);
    if (!b) {
      const x = make(this.ctx.sampleRate);
      b = this.ctx.createBuffer(1, x.length, this.ctx.sampleRate);
      b.getChannelData(0).set(x);
      this.shots.set(key, b);
    }
    return b;
  }

  /**
   * A one-shot heard from `distance` m: later by the sound's travel (at most 3 s), fainter, and duller (the air
   * takes the top first).
   */
  private far(buffer: AudioBuffer, distance: number, gain: number) {
    const t = this.ctx.currentTime + Math.min(3, distance / 343);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 16000 / (1 + distance / 70);
    const g = this.ctx.createGain();
    g.gain.value = gain / (1 + distance / 45);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t);
  }

  /** A tank gun's shot (`calibre` mm), `distance` m from the listener (0: the player's own). */
  gunShot(calibre: number, distance: number) {
    this.far(this.shotBuffer(`shot${calibre}`, (rate) => gunShot(rate, calibre)), distance, 0.8);
  }

  /** A shell's end on the ground or on a vehicle (`metal`), `distance` m from the listener. */
  shellImpact(distance: number, metal: boolean) {
    this.far(this.shotBuffer(metal ? 'plate' : 'earth', (rate) => shellBurst(rate, metal)), distance, 0.7);
  }

  private runningReady: Promise<boolean> | null = null;

  /**
   * A train's running noise (AudioWorklet 'train-running', audio/running.ts: wheels, rail joints, wind, hum; about
   * 1 % of a desktop core); null where AudioWorklet is missing (the train keeps its simple rumble).
   */
  private async runningNode(t: NonNullable<CarSpec['train']>) {
    this.runningReady ??= this.ctx.audioWorklet ? this.ctx.audioWorklet.addModule(runningWorkletUrl).then(() => true, () => false) : Promise.resolve(false);
    if (!(await this.runningReady)) return null;
    const processorOptions: RunningProcessorOptions = { params: runningParams(t), seed: (Math.random() * 2 ** 32) >>> 0 };
    return new AudioWorkletNode(this.ctx, 'train-running', { numberOfInputs: 0, outputChannelCount: [1], processorOptions });
  }

  private loading: Promise<unknown>[] = [];

  /** Once the sounds' files asked for so far are in (offline renders wait for it). */
  async loaded() {
    while (this.loading.length) await Promise.all(this.loading.splice(0));
  }

  private vvvfReady: Promise<boolean> | null = null;
  private vvvfIr: Promise<AudioBuffer | null> | null = null;

  /**
   * A train's VVVF calculation (AudioWorklet 'vvvf-sim', audio/vvvf/vvvf.worklet.ts) and the simulator's impulse
   * response; null where AudioWorklet is missing or a file fails (the train keeps its simple synthesis). About
   * 192 kHz of calculation (~10 % of a desktop core); phones calculate at half that.
   */
  private async vvvfNode(v: TrainVvvf) {
    this.vvvfReady ??= this.ctx.audioWorklet ? this.ctx.audioWorklet.addModule(vvvfWorkletUrl).then(() => true, () => false) : Promise.resolve(false);
    this.vvvfIr ??= fetch(asset('/audio/vvvf-filter.wav'))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => this.ctx.decodeAudioData(b))
      .catch(() => null);
    const load = VVVF_PATTERNS[`./vvvf/patterns/${v.pattern}.json`];
    const [ok, ir, data] = await Promise.all([this.vvvfReady, this.vvvfIr, load ? load().catch(() => null) : null]);
    if (!ok || !ir || !data) return null;
    // the CHM / SHE switching-angle tables the pattern uses (public/audio/vvvf-tables/)
    const tables: Record<string, ArrayBuffer> = {};
    for (const [name, bin] of await Promise.all(data.CustomPwm.map(async (name) => [name, await this.vvvfTable(name)] as const))) {
      if (!bin) return null;
      tables[name] = bin;
    }
    const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const processorOptions: VvvfProcessorOptions = { data, audio: trainVvvfAudio(v), oversample: oversampleFor(this.ctx.sampleRate, phone ? 2 : 4), tables };
    const node = new AudioWorkletNode(this.ctx, 'vvvf-sim', { numberOfInputs: 0, outputChannelCount: [1], processorOptions });
    return { node, ir };
  }

  private vvvfTables = new Map<string, Promise<ArrayBuffer | null>>();

  private vvvfTable(name: string) {
    let p = this.vvvfTables.get(name);
    if (!p) {
      p = fetch(asset(`/audio/vvvf-tables/${name}.bin`))
        .then((r) => (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html') ? r.arrayBuffer() : null))
        .catch(() => null);
      this.vvvfTables.set(name, p);
    }
    return p;
  }

  removeEngine(id: string) {
    this.engines.get(id)?.dispose();
    this.engines.delete(id);
  }

  removeAllEngines() {
    for (const id of [...this.engines.keys()]) this.removeEngine(id);
  }

  updateTyres(skid: number, speed: number) {
    const t = this.ctx.currentTime;
    const amt = clamp(skid, 0, 1) * clamp(speed / 8, 0, 1);
    this.squeal.gain.gain.setTargetAtTime(amt * 0.32, t, 0.04);
    this.squeal.filter.frequency.setTargetAtTime(1000 + amt * 700 + Math.sin(t * 13) * 60, t, 0.05);
  }

  updateWind(speed: number) {
    const t = this.ctx.currentTime;
    this.wind.gain.gain.setTargetAtTime(clamp(speed / 60, 0, 1) ** 2 * 0.22, t, 0.1);
    this.wind.filter.frequency.setTargetAtTime(300 + speed * 18, t, 0.1);
  }

  private rainNode: AudioWorkletNode | null = null;
  /** the plain filtered noise, where AudioWorklet is missing */
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainLevel = 0;
  private rainBody: RainBody = 'none';
  private rainStarting: Promise<void> | null = null;
  private rainReady: Promise<boolean> | null = null;
  /** false while the rain's volume is 0: then no rain sound runs */
  private rainWanted = true;

  /**
   * The weather's rain, 0…1 (Game.applyTimeOfDay): the AudioWorklet 'rain' (audio/rain.ts: the hillside's wash, the
   * drops around and on the body, the spray), made the first time it rains and kept; it eases in and out by itself
   * and costs next to nothing while it is dry. With the rain's volume at 0 (`setVolumes`) it is taken down: no
   * worklet runs for a sound nobody hears.
   */
  setRain(level: number) {
    this.rainLevel = level;
    if (!this.rainWanted) this.stopRain();
    else if (this.rainNode) this.rainNode.parameters.get('level')!.setValueAtTime(level, this.ctx.currentTime);
    else if (this.rainGain) this.rainGain.gain.setTargetAtTime(level * RAIN_PLAIN, this.ctx.currentTime, 0.5);
    else if (level > 0 && !this.rainStarting) {
      this.rainStarting = this.startRain();
      this.loading.push(this.rainStarting);
    }
  }

  /** Where the rain is heard from: speed (m/s), share under a roof (`coverShare`) and what it falls on (`rainBodyOf`). */
  updateRain(speed: number, cover: number, body: RainBody) {
    const n = this.rainNode;
    if (body !== this.rainBody) {
      this.rainBody = body;
      n?.port.postMessage({ body });
    }
    if (!n) return;
    const t = this.ctx.currentTime;
    n.parameters.get('speed')!.setValueAtTime(speed, t);
    n.parameters.get('cover')!.setValueAtTime(cover, t);
  }

  /** the rain's source (probes: is one running?), null before the first rain and while the rain's volume is 0 */
  get rainOutput(): AudioNode | null {
    return this.rainNode ?? this.rainGain;
  }

  private async startRain() {
    this.rainReady ??= this.ctx.audioWorklet ? this.ctx.audioWorklet.addModule(rainWorkletUrl).then(() => true, () => false) : Promise.resolve(false);
    const ok = await this.rainReady;
    this.rainStarting = null;
    // (turned all the way down while the module was loading)
    if (!this.rainWanted) return;
    if (ok) {
      const processorOptions: RainProcessorOptions = { seed: (Math.random() * 2 ** 32) >>> 0 };
      const node = new AudioWorkletNode(this.ctx, 'rain', { numberOfInputs: 0, outputChannelCount: [2], processorOptions });
      node.port.postMessage({ body: this.rainBody });
      node.connect(this.rain);
      this.rainNode = node;
    } else {
      // the old rain: hiss from filtered noise
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 5200;
      bp.Q.value = 0.5;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 9000;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      src.connect(bp).connect(lp).connect(this.rainGain).connect(this.rain);
      src.start();
      this.rainSource = src;
    }
    this.setRain(this.rainLevel);
  }

  private stopRain() {
    if (this.rainNode) {
      this.rainNode.port.postMessage('stop');
      this.rainNode.disconnect();
      this.rainNode = null;
    }
    if (this.rainGain) {
      this.rainSource?.stop();
      this.rainGain.disconnect();
      this.rainGain = this.rainSource = null;
    }
  }

  silenceDriving() {
    const t = this.ctx.currentTime;
    this.squeal.gain.gain.setTargetAtTime(0, t, 0.05);
    this.wind.gain.gain.setTargetAtTime(0, t, 0.1);
    this.scrapeGain?.gain.setTargetAtTime(0, t, 0.05);
  }

  private scrapeGain: GainNode | null = null;

  /** Continuous metal-on-metal scrape while two cars rub (0 = silent). */
  scrape(level: number) {
    if (!this.scrapeGain) {
      if (level <= 0) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600;
      bp.Q.value = 0.9;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(bp).connect(g).connect(this.sfx);
      src.start();
      this.scrapeGain = g;
    }
    this.scrapeGain.gain.setTargetAtTime(level * 0.3, this.ctx.currentTime, 0.04);
  }

  /** Noise burst + low thump. */
  impact(strength: number) {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.8 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t, Math.random(), 0.4);
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(35, t + 0.25);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.7 * strength, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.32);
  }

  /** Exhaust backfire: a sharp crack and a short low pop. */
  backfire(strength: number) {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1300 + Math.random() * 500;
    f.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.9 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t, Math.random(), 0.12);
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.08);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.55 * strength, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(og).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.12);
  }

  blowOff() {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t, Math.random(), 0.5);
  }

  /** Short UI tone. */
  beep(freq: number, dur = 0.12, type: OscillatorType = 'sine', vol = 0.25) {
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** A UI tone that glides from one pitch to another (the interface's power-ons, stamps and refusals). */
  sweep(from: number, to: number, dur = 0.16, type: OscillatorType = 'triangle', vol = 0.1) {
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** A breath of filtered noise whose band glides (a screen wiped away under the scan line). */
  hiss(from: number, to: number, dur = 0.22, vol = 0.08) {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random(), dur + 0.05);
  }

  /**
   * A car's horn: the two notes of a twin horn (a major third apart), bright and a little rough, cut off as a
   * horn is. `short` = a tap, `long` = held, `double` = two taps. `level`: how near it is (0…1).
   */
  horn(style: 'short' | 'long' | 'double' = 'short', level = 1, pitch = 1) {
    const blasts = style === 'long' ? [[0, 0.95]] : style === 'double' ? [[0, 0.13], [0.24, 0.3]] : [[0, 0.2]];
    const t0 = this.ctx.currentTime + 0.01;
    const out = this.ctx.createGain();
    out.gain.value = 0.34 * Math.min(1, Math.max(0, level));
    const tone = this.ctx.createBiquadFilter();
    tone.type = 'bandpass';
    tone.frequency.value = 1700;
    tone.Q.value = 0.5;
    tone.connect(out).connect(this.sfx);
    for (const [at, len] of blasts) {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0, t0 + at);
      env.gain.linearRampToValueAtTime(1, t0 + at + 0.012);
      env.gain.setValueAtTime(1, t0 + at + len);
      env.gain.linearRampToValueAtTime(0, t0 + at + len + 0.035);
      env.connect(tone);
      for (const f of [405, 510]) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f * pitch;
        o.connect(env);
        o.start(t0 + at);
        o.stop(t0 + at + len + 0.05);
      }
    }
  }

  /** Pace-note beeps before a bend: one for a medium corner, two for a tight one, three for a hairpin. */
  cornerWarning(kind: 'hairpin' | 'tight' | 'medium') {
    const n = kind === 'hairpin' ? 3 : kind === 'tight' ? 2 : 1;
    const freq = kind === 'medium' ? 784 : 988;
    const t0 = this.ctx.currentTime + 0.01;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.13;
      const o = this.ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = freq;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2400;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.008);
      g.gain.setValueAtTime(0.16, t + 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      o.connect(lp).connect(g).connect(this.sfx);
      o.start(t);
      o.stop(t + 0.13);
    }
  }

  chime(notes: number[], spacing = 0.09) {
    notes.forEach((n, i) => setTimeout(() => this.beep(n, 0.35, 'triangle', 0.18), i * spacing * 1000));
  }

  private tracks = new Map<string, Promise<AudioBuffer | null>>();
  private current: { name: string; voices: { src: AudioBufferSourceNode; gain: GainNode }[]; timer: number } | null = null;
  /** counts what is asked of the music: a track that was still loading when something else was asked for never starts */
  private musicTurn = 0;

  /** Load an optional audio file from /audio; resolves to null when it is not shipped. */
  private loadTrack(name: string): Promise<AudioBuffer | null> {
    let p = this.tracks.get(name);
    if (!p) {
      p = (async () => {
        try {
          const res = await fetch(asset(`/audio/${name}.mp3`));
          const type = res.headers.get('content-type') ?? '';
          if (!res.ok || type.includes('text/html')) return null;
          return await this.ctx.decodeAudioData(await res.arrayBuffer());
        } catch {
          return null;
        }
      })();
      this.tracks.set(name, p);
    }
    return p;
  }

  /** Warm the decode cache (call during loading screens). */
  preload(...names: string[]) {
    for (const n of names) void this.loadTrack(n);
  }

  /**
   * Play a looping music track. Instead of a hard loop, each pass crossfades into
   * the next one at the track's loop point, which hides intros, fade-outs and MP3
   * padding. Falls back to the synthesised pad for menus when no file exists. `delay` (s) leaves room
   * for a jingle before the track fades in.
   */
  async playMusic(name: string | null, { fallback, delay = 0 }: { fallback?: string; delay?: number } = {}) {
    if (this.current?.name === name) return;
    this.stopMusic(1.2);
    if (!name) return;
    const turn = this.musicTurn;
    // a decoded 3-minute track takes ~75 MB: keep only the one asked for (the stopped one plays out its fade)
    for (const k of this.tracks.keys()) if (k.startsWith('bgm_') && k !== name && k !== fallback) this.tracks.delete(k);
    let track = name;
    let buf = await this.loadTrack(name);
    if (!buf && fallback) buf = await this.loadTrack((track = fallback));
    if (turn !== this.musicTurn) return; // another track, or silence, was asked for meanwhile
    if (!buf) {
      if (name.startsWith('bgm_menu')) this.startAmbient();
      return;
    }
    this.stopAmbient();
    const cfg = { ...DEFAULT_LOOP, ...MUSIC[track] };
    const loopAt = Math.min(cfg.loopAt ?? buf.duration - 3, buf.duration - cfg.xfade);
    const state = { name, voices: [] as { src: AudioBufferSourceNode; gain: GainNode }[], timer: 0 };
    this.current = state;
    const voice = (when: number, offset: number, fadeIn: number) => {
      const src = this.ctx.createBufferSource();
      src.buffer = buf!;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(cfg.volume, when + fadeIn);
      src.connect(gain).connect(this.music);
      src.start(when, offset);
      state.voices.push({ src, gain });
      // schedule the crossfade into the next pass
      const passEnd = when + (loopAt - offset);
      const lead = Math.max(0.1, passEnd - this.ctx.currentTime - 1.5);
      state.timer = window.setTimeout(() => {
        if (this.current !== state) return;
        gain.gain.setValueAtTime(cfg.volume, passEnd);
        gain.gain.linearRampToValueAtTime(0, passEnd + cfg.xfade);
        src.stop(passEnd + cfg.xfade + 0.05);
        state.voices = state.voices.filter((v) => v.src !== src);
        voice(passEnd, cfg.loopFrom, cfg.xfade);
      }, lead * 1000);
    };
    voice(this.ctx.currentTime + 0.05 + delay, 0, cfg.fadeIn);
  }

  stopMusic(fade = 1) {
    this.musicTurn++;
    const cur = this.current;
    if (!cur) {
      this.stopAmbient();
      return;
    }
    this.current = null;
    clearTimeout(cur.timer);
    const t = this.ctx.currentTime;
    for (const v of cur.voices) {
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setValueAtTime(v.gain.gain.value, t);
      v.gain.gain.linearRampToValueAtTime(0, t + fade);
      v.src.stop(t + fade + 0.05);
    }
  }

  /** One-shot music sting (e.g. crossing the finish line). Resolves to its length (s), 0 when not shipped. */
  async playJingle(name: string, volume = 0.8) {
    const buf = await this.loadTrack(name);
    if (!buf) return 0;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g).connect(this.music);
    src.start();
    return buf.duration;
  }

  /** Slow evolving pad for menus (no assets needed). */
  startAmbient() {
    if (this.musicNodes.length) return;
    const t = this.ctx.currentTime;
    const chord = [110, 164.81, 207.65, 246.94, 329.63];
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 3);
    filter.connect(g).connect(this.music);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 400;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
    this.musicNodes.push(lfo, g);
    for (const f of chord) {
      for (const det of [-6, 6]) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = det;
        const og = this.ctx.createGain();
        og.gain.value = 0.12;
        o.connect(og).connect(filter);
        o.start();
        this.musicNodes.push(o);
      }
    }
  }

  stopAmbient() {
    const t = this.ctx.currentTime;
    for (const n of this.musicNodes) {
      if (n instanceof GainNode) n.gain.setTargetAtTime(0, t, 0.5);
    }
    const nodes = this.musicNodes;
    this.musicNodes = [];
    setTimeout(() => nodes.forEach((n) => (n instanceof OscillatorNode ? n.stop() : n.disconnect())), 2500);
  }
}
