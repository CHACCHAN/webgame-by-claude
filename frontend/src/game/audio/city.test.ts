import { describe, expect, it } from 'vitest';
import { SCENES, car, loudness, render, train } from '../../../tools/city-wav';
import { levels } from '../../../tools/rain-wav';
import { AT, CitySynth, PER, SCENE } from './city';

const RATE = 48000, BLOCK = 128;
/** `seconds` of what is told 33 times a second (`tell` null: nothing is) */
function play(seconds: number, plan: (t: number, s: Float32Array) => boolean | void, synth = new CitySynth(RATE, 5)) {
  const n = Math.floor((seconds * RATE) / BLOCK) * BLOCK, L = new Float32Array(n), R = new Float32Array(n), s = new Float32Array(SCENE);
  for (let o = 0, k = 0; o < n; o += BLOCK, k++) {
    if (k % 11 === 0) {
      s.fill(0);
      if (plan(o / RATE, s) !== false) synth.tell(s);
    }
    synth.process(L.subarray(o, o + BLOCK), R.subarray(o, o + BLOCK));
  }
  return { L, R };
}
const rms = (x: Float32Array, from = 0, to = x.length / RATE) => Math.sqrt(x.subarray(from * RATE, to * RATE).reduce((a, v) => a + v * v, 0) / ((to - from) * RATE));

describe('the town as it is heard', () => {
  it('stays under the vehicle one drives, whatever comes together', () => {
    // (dB(A) in the same bus, tools/rain-mix.ts: a car under power −23 … −25, coasting −27 … −31)
    const most: Record<string, [number, number]> = { quiet: [-62, -54], avenue: [-46, -40], pass: [-36, -31], 'pass-wet': [-35, -29.5], idling: [-57, -50], truck: [-36, -31], bus: [-36, -31], 'bus-halts': [-39, -33], 'idling-truck': [-51, -44], 'idling-bus': [-51, -44], 'train-beside': [-45, -38], 'train-bridge': [-37, -30], cuckoo: [-53, -45], piyo: [-54, -45], bell: [-39, -33], 'bell-down': [-43, -37], horn: [-37, -31], all: [-33, -28.5] };
    for (const name of Object.keys(SCENES)) {
      const { L, R } = render(name), { peak } = loudness(L, R);
      expect(L.every(Number.isFinite) && R.every(Number.isFinite), name).toBe(true);
      expect(peak, name).toBeGreaterThan(most[name][0]);
      expect(peak, name).toBeLessThan(most[name][1]);
    }
  });

  it('is silent until it is told something, and again when nobody tells it any more', () => {
    const synth = new CitySynth(RATE, 5), before = play(0.5, () => false, synth);
    expect(before.L.every((v) => v === 0)).toBe(true);
    play(2, (_, s) => void (s[AT.murmur] = 0.7), synth);
    const after = play(3, () => false, synth);
    expect(rms(after.L, 0, 0.3)).toBeGreaterThan(1e-3);
    expect(rms(after.L, 2.5, 3)).toBe(0);
  });

  it('has a vehicle on its side, higher as it comes than as it goes', () => {
    const { L, R } = play(6, (t, s) => car(s, 0, t, 3, 60, 4));
    expect(rms(L, 2.2, 2.6) / rms(R, 2.2, 2.6)).toBeGreaterThan(1.5);
    expect(rms(R, 3.4, 3.8) / rms(L, 3.4, 3.8)).toBeGreaterThan(1.5);
    // (the engine alone: how often it goes through zero)
    const tone = (closing: number) => {
      const x = play(3, (_, s) => s.set([1, 3, 0, 0.1, closing, 1], AT.cars)).L;
      let low = 0, n = 0, was = 0;
      for (let i = RATE; i < x.length; i++) {
        low += (x[i] - low) * 0.004;
        if (low > 0 && was <= 0) n++;
        was = low;
      }
      return n;
    };
    expect(tone(20)).toBeGreaterThan(tone(-20) * 1.05);
  });

  it('knows a truck and a bus from a car: louder, deeper, and air leaves their brakes when they halt', () => {
    const idle = (engine: number) => {
      const { L, R } = play(4, (_, s) => s.set([1, 5, 0, 0, 0, engine], AT.cars));
      return levels(L.subarray(RATE), R.subarray(RATE)).dBA;
    };
    expect(idle(2) - idle(1)).toBeGreaterThan(4);
    expect(idle(3) - idle(1)).toBeGreaterThan(4);
    // braking to a stand 5 m away at t = 3: how much louder the hiss is in that quarter of a second than a second later
    const sigh = (engine: number) => {
      const { L } = play(5, (t, s) => s.set([1, 5, 0, Math.max(0, 1.6 * (3 - t)), 0, engine], AT.cars));
      let was = 0;
      const high = L.map((x) => { const y = x - was; was = x; return y; });
      return rms(high, 2.8, 3.05) / rms(high, 4, 4.25);
    };
    expect(sigh(1)).toBeLessThan(1.5);
    expect(sigh(2)).toBeGreaterThan(2);
    expect(sigh(3)).toBeGreaterThan(2);
  });

  it('has the joints of the rails under every axle, and a bridge that sounds', () => {
    const { L } = play(5, (t, s) => train(s, t, 0, 60, 15, 0));
    // blows: a short time after which it is much louder than before
    let slow = 0, fast = 0, blows = 0, rest = 0;
    for (let i = RATE; i < L.length; i++) {
      const e = L[i] * L[i];
      (slow += (e - slow) * 0.0002), (fast += (e - fast) * 0.004);
      if (--rest < 0 && fast > 2.2 * slow) blows++, (rest = RATE * 0.05);
    }
    // 60 km/h: a car a 1.2 s, four axles each
    expect(blows).toBeGreaterThan(6);
    const dBA = (bridge: number) => {
      const { L: l, R: r } = play(6, (t, s) => train(s, t, 1, 70, 12, bridge));
      return levels(l.subarray(3 * RATE), r.subarray(3 * RATE));
    };
    expect(dBA(1).dBA - dBA(0).dBA).toBeGreaterThan(4);
    expect(dBA(1).octaves[1] - dBA(0).octaves[1]).toBeGreaterThan(6);
  });

  it('sounds each horn once, and none from before it was there', () => {
    const horn = (id: number, s: Float32Array) => void s.set([id, 10, 0, 1], AT.horns);
    const { L } = play(4, (t, s) => horn(t < 2 ? 7 : 8, s));
    expect(rms(L, 0.1, 0.4)).toBeLessThan(rms(L, 2, 2.3) / 4);
    expect(rms(L, 2, 2.3)).toBeGreaterThan(rms(L, 3, 3.3) * 4);
  });

  it('takes no number that is none', () => {
    const { L } = play(2, (t, s) => ((s[AT.murmur] = 0.6), void (t > 0.5 && t < 0.6 && s.fill(NaN, AT.cars, AT.cars + PER.car))));
    expect(L.every(Number.isFinite)).toBe(true);
  });
});
