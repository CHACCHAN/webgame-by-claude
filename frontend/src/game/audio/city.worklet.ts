/**
 * AudioWorklet processor 'city': the town around the listener (city.ts), stereo, bundled by Vite (`?worker&url`,
 * city/traffic/TownSound.ts). Options: { seed }. Messages: a `Scene` (what there is to hear now), 'stop'.
 */
import { CitySynth, type Scene } from './city';

// the AudioWorkletGlobalScope (not in TypeScript's DOM library)
declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

export interface CityProcessorOptions {
  seed: number;
}

class CityProcessor extends AudioWorkletProcessor {
  private readonly synth: CitySynth;
  private alive = true;

  constructor(options: { processorOptions: CityProcessorOptions }) {
    super();
    this.synth = new CitySynth(sampleRate, options.processorOptions.seed);
    this.port.onmessage = (e: MessageEvent<'stop' | Scene>) => {
      if (e.data === 'stop') this.alive = false;
      else this.synth.tell(e.data);
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const out = outputs[0];
    if (out?.[0] && this.alive) this.synth.process(out[0], out[1] ?? out[0]);
    return this.alive;
  }
}

registerProcessor('city', CityProcessor);
