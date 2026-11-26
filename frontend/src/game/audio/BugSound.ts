import { ROACH_INFO } from '../vehicle/roach';

/**
 * Synthesised running sound of the cockroach (joke entry): the patter of six legs (a loop of dry ticks played
 * faster with speed, turning into a rattle), a wing-like buzz that rises with speed and a rush of air. `speed`
 * below is the share of the top speed (motor rpm / redline: one fixed ratio). In the air its wings are out
 * (`flight`): the air they move, chopped by the beat, over a low drone.
 */
export class BugSound {
  private ctx: BaseAudioContext;
  readonly out: GainNode;
  private ticks: AudioBufferSourceNode;
  private tickGain: GainNode;
  private buzz: OscillatorNode;
  private buzzGain: GainNode;
  private buzzFilter: BiquadFilterNode;
  private air: AudioBufferSourceNode;
  private airGain: GainNode;
  private airFilter: BiquadFilterNode;
  private beat: OscillatorNode;
  private drone: OscillatorNode;
  private flutter: AudioBufferSourceNode;
  private flutterGain: GainNode;
  private droneGain: GainNode;
  private flightLevel = 0;
  private distGain = 1;

  constructor(ctx: BaseAudioContext, noise: AudioBuffer, destination: AudioNode) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(destination);
    // one second of footfalls: 12 short clicks, slightly uneven like six legs in two tripods
    const rate = ctx.sampleRate;
    const buf = ctx.createBuffer(1, rate, rate);
    const d = buf.getChannelData(0);
    for (let k = 0; k < 12; k++) {
      const at = Math.floor(((k + (k % 2) * 0.18) / 12) * rate);
      const amp = 0.55 + 0.45 * ((k * 7) % 5) / 4;
      const len = Math.floor(rate * 0.006);
      for (let i = 0; i < len && at + i < d.length; i++) {
        const env = Math.exp(-i / (len * 0.25));
        d[at + i] += (Math.random() * 2 - 1) * env * amp;
      }
    }
    this.ticks = ctx.createBufferSource();
    this.ticks.buffer = buf;
    this.ticks.loop = true;
    const tickFilter = ctx.createBiquadFilter();
    tickFilter.type = 'highpass';
    tickFilter.frequency.value = 1800;
    this.tickGain = ctx.createGain();
    this.tickGain.gain.value = 0;
    this.ticks.connect(tickFilter).connect(this.tickGain).connect(this.out);
    this.ticks.start();
    this.buzz = ctx.createOscillator();
    this.buzz.type = 'sawtooth';
    this.buzz.start();
    this.buzzFilter = ctx.createBiquadFilter();
    this.buzzFilter.type = 'bandpass';
    this.buzzFilter.Q.value = 3;
    this.buzzGain = ctx.createGain();
    this.buzzGain.gain.value = 0;
    this.buzz.connect(this.buzzFilter).connect(this.buzzGain).connect(this.out);
    this.air = ctx.createBufferSource();
    this.air.buffer = noise;
    this.air.loop = true;
    this.airFilter = ctx.createBiquadFilter();
    this.airFilter.type = 'bandpass';
    this.airGain = ctx.createGain();
    this.airGain.gain.value = 0;
    this.air.connect(this.airFilter).connect(this.airGain).connect(this.out);
    this.air.start();
    // the wings: noise through a band, its level swung between nothing and full by the beat, and a drone four
    // times as high as the beat (the wings' own tone, as low as wings of that size would have it)
    const beats = ROACH_INFO.flight.rate;
    this.flutter = ctx.createBufferSource();
    this.flutter.buffer = noise;
    this.flutter.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 520;
    band.Q.value = 0.8;
    const chop = ctx.createGain();
    chop.gain.value = 0.5;
    this.beat = ctx.createOscillator();
    this.beat.frequency.value = beats;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    this.beat.connect(depth).connect(chop.gain);
    this.flutterGain = ctx.createGain();
    this.flutterGain.gain.value = 0;
    this.flutter.connect(band).connect(chop).connect(this.flutterGain).connect(this.out);
    this.drone = ctx.createOscillator();
    this.drone.type = 'sawtooth';
    this.drone.frequency.value = beats * 4;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 420;
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0;
    this.drone.connect(soft).connect(this.droneGain).connect(this.out);
    this.flutter.start();
    this.beat.start();
    this.drone.start();
  }

  /** the wings: 0 folded … 1 out and beating (render/RoachModel.ts) */
  flight(level: number) {
    const t = this.ctx.currentTime;
    const l = Math.max(0, Math.min(1, level));
    this.flightLevel = l;
    this.flutterGain.gain.setTargetAtTime(l * 0.48, t, 0.04);
    this.droneGain.gain.setTargetAtTime(l * 0.09, t, 0.04);
  }

  /** attenuation with distance from the listener (m; 0 = player on the ground, growing during Edwards take-off) */
  distance(m: number) {
    this.distGain = m > 0 ? 1 / (1 + (m / 55) ** 1.45) : 1;
  }

  update(rpm: number, throttle: number, _boost: number, volume: number, redline: number) {
    const t = this.ctx.currentTime;
    const speed = Math.min(1.1, Math.abs(rpm) / (redline || 1));
    this.out.gain.setTargetAtTime(volume * this.distGain, t, 0.05);
    // footfalls: 12 per buffer second at rate 1; up to ~70 a second (a rattle), fading out when flying in mid-air
    const grounded = 1 - this.flightLevel;
    this.ticks.playbackRate.setTargetAtTime(Math.max(0.05, Math.min(6, speed * 14)), t, 0.05);
    this.tickGain.gain.setTargetAtTime(Math.min(1, speed * 25) * (0.18 + 0.12 * throttle) * grounded, t, 0.05);
    // the buzz comes in from ~60 km/h
    const f = 90 + speed * 260;
    this.buzz.frequency.setTargetAtTime(f, t, 0.05);
    this.buzzFilter.frequency.setTargetAtTime(f * 2.5, t, 0.05);
    this.buzzGain.gain.setTargetAtTime(Math.max(0, Math.min(1, (speed - 0.12) * 3)) * (0.025 + 0.025 * throttle), t, 0.08);
    this.airFilter.frequency.setTargetAtTime(400 + speed * 2400, t, 0.1);
    this.airGain.gain.setTargetAtTime(Math.min(1, speed * 2) * 0.1, t, 0.1);
  }

  /** no turbo */
  blowOff() {
    return false;
  }

  dispose() {
    this.ticks.stop();
    this.buzz.stop();
    this.air.stop();
    this.flutter.stop();
    this.beat.stop();
    this.drone.stop();
    this.out.disconnect();
  }
}
