/**
 * The town's sound (audio/city.ts, the same code as the game's AudioWorklet 'city') rendered in Node, to listen to and
 * to hold against the vehicles':
 *   npx tsx tools/city-wav.ts [<dir for the WAVs>]
 * Scenes: a quiet quarter, a big street, a car passing at 3 m (dry, wet), a truck and a bus, one that halts, a train beside one and on the bridge overhead,
 * the crossings' birds, a level crossing's bell, a horn, and all of it at once. For each the level over its whole length and of its loudest
 * quarter of a second, dB(A) re full scale as tools/rain-wav.ts has them: they compare with the figures of
 * tools/rain-mix.ts (same bus: a car under power −23 … −25, coasting −27 … −31, a commuter train's cab at 60 km/h −35.5,
 * the rain −36.6). Nothing here may come near a car under power.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AT, CitySynth, PER, SCENE, type Scene } from '../src/game/audio/city';
import { levels } from './rain-wav';

const RATE = 48000, BLOCK = 128;

/** what there is to hear at a moment (s) */
type Plan = (t: number, scene: Scene) => void;
const put = (s: Scene, kind: keyof typeof PER, k: number, v: number[]) => s.set(v, AT[`${kind}s` as 'cars'] + k * PER[kind]);

/** something that goes past on a straight line `away` m off, at 0 when t = `at` */
const past = (t: number, at: number, v: number, away: number) => {
  const z = (t - at) * v, d = Math.hypot(z, away);
  return { d, side: 0.9 * (z / d), closing: (-v * z) / d };
};
export const car = (s: Scene, k: number, t: number, at: number, kmh: number, away: number, engine = 1) => {
  const v = kmh / 3.6, p = past(t, at, v, away);
  if (p.d < 60) put(s, 'car', k, [k + 1, p.d, p.side, v, p.closing, engine]);
};
/** one that brakes and stands 4 m away from t = `at` on */
const halt = (s: Scene, t: number, at: number, engine: number) => {
  const v = Math.max(0, 1.6 * (at - t)), z = -0.8 * Math.max(0, at - t) ** 2, d = Math.hypot(z, 4);
  if (d < 60) put(s, 'car', 0, [1, d, 0.6 * (z / d), v, (-v * z) / d, engine]);
};
/** eleven cars that go by, their front beside one when t = `at` */
export const train = (s: Scene, t: number, at: number, kmh: number, away: number, bridge: number) => {
  const v = kmh / 3.6, front = (t - at) * v, long = 220, near = Math.min(front, Math.max(front - long, 0)), d = Math.hypot(near, away);
  if (d < 500) put(s, 'train', 0, [1, d, 0.9 * (near / d), v, Math.abs(near) < 30 ? bridge : 0, front - 25 * Math.round(near / 25), 11]);
};

export const SCENES: Record<string, { seconds: number; plan: Plan }> = {
  quiet: { seconds: 8, plan: () => undefined },
  avenue: { seconds: 12, plan: (_, s) => (s[AT.murmur] = 0.45) },
  pass: { seconds: 8, plan: (t, s) => car(s, 0, t, 4, 50, 3) },
  'pass-wet': { seconds: 8, plan: (t, s) => ((s[AT.wet] = 1), car(s, 0, t, 4, 50, 3)) },
  truck: { seconds: 8, plan: (t, s) => car(s, 0, t, 4, 45, 3, 2) },
  bus: { seconds: 8, plan: (t, s) => car(s, 0, t, 4, 40, 3, 3) },
  'bus-halts': { seconds: 9, plan: (t, s) => halt(s, t, 6, 3) },
  idling: { seconds: 5, plan: (_, s) => put(s, 'car', 0, [1, 5, -0.5, 0, 0, 1]) },
  'train-beside': { seconds: 24, plan: (t, s) => train(s, t, 8, 80, 30, 0) },
  'train-bridge': { seconds: 24, plan: (t, s) => train(s, t, 8, 80, 8, 1) },
  cuckoo: { seconds: 6, plan: (t, s) => put(s, 'bird', 0, [1, 14, 0.4, t, 1]) },
  piyo: { seconds: 6, plan: (t, s) => put(s, 'bird', 0, [1, 14, -0.4, t, 0]) },
  'idling-truck': { seconds: 5, plan: (_, s) => put(s, 'car', 0, [1, 5, -0.5, 0, 0, 2]) },
  'idling-bus': { seconds: 5, plan: (_, s) => put(s, 'car', 0, [1, 5, -0.5, 0, 0, 3]) },
  bell: { seconds: 8, plan: (t, s) => put(s, 'bell', 0, [1, 6, -0.3, t, 0]) },
  'bell-down': { seconds: 8, plan: (t, s) => put(s, 'bell', 0, [1, 6, -0.3, t, 1]) },
  horn: { seconds: 4, plan: (t, s) => t > 2 && put(s, 'horn', 0, [1, 8, 0.3, 1]) },
  all: {
    seconds: 24, plan: (t, s) => {
      s[AT.murmur] = 0.45;
      for (let k = 0; k < 5; k++) car(s, k, t % 6, 1 + k, 40 + 5 * k, 3 + 1.5 * k);
      train(s, t, 8, 80, 8, 1), put(s, 'bird', 0, [1, 14, 0.4, t, 1]);
      if (t > 5) put(s, 'horn', 0, [1, 8, 0.3, 1]);
    },
  },
};

export function render(name: string, seed = 7) {
  const { seconds, plan } = SCENES[name], synth = new CitySynth(RATE, seed), n = Math.floor((seconds * RATE) / BLOCK) * BLOCK, L = new Float32Array(n), R = new Float32Array(n), scene = new Float32Array(SCENE);
  let told = -1;
  const from = performance.now();
  for (let o = 0; o < n; o += BLOCK) {
    if (o / RATE - told >= 1 / 30) (told = o / RATE), scene.fill(0), plan(told, scene), synth.tell(scene);
    synth.process(L.subarray(o, o + BLOCK), R.subarray(o, o + BLOCK));
  }
  return { L, R, load: (performance.now() - from) / 1000 / seconds };
}
/** dB(A) after the first second (it fades in), and of the loudest quarter of a second */
export function loudness(L: Float32Array, R: Float32Array) {
  let peak = -200;
  for (let o = RATE; o + RATE / 4 <= L.length; o += RATE / 8) peak = Math.max(peak, levels(L.subarray(o, o + RATE / 4), R.subarray(o, o + RATE / 4)).dBA);
  const all = levels(L.subarray(RATE), R.subarray(RATE));
  return { dBA: all.dBA, peak, octaves: all.octaves };
}

function wav(L: Float32Array, R: Float32Array) {
  const n = L.length, b = Buffer.alloc(44 + 4 * n);
  b.write('RIFF', 0), b.writeUInt32LE(36 + 4 * n, 4), b.write('WAVEfmt ', 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(2, 22), b.writeUInt32LE(RATE, 24), b.writeUInt32LE(4 * RATE, 28), b.writeUInt16LE(4, 32), b.writeUInt16LE(16, 34), b.write('data', 36), b.writeUInt32LE(4 * n, 40);
  for (let i = 0; i < n; i++) for (const [k, x] of [L, R].entries()) b.writeInt16LE(Math.round(32767 * Math.max(-1, Math.min(1, x[i]))), 44 + 4 * i + 2 * k);
  return b;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (out) mkdirSync(out, { recursive: true });
  console.log('scene            dB(A)   loudest ¼ s   octaves 63 … 16k Hz (dBFS)                          of a core');
  for (const name of Object.keys(SCENES)) {
    const { L, R, load } = render(name), l = loudness(L, R);
    console.log(`${name.padEnd(14)} ${l.dBA.toFixed(1).padStart(7)} ${l.peak.toFixed(1).padStart(9)}      ${l.octaves.map((o) => o.toFixed(0).padStart(4)).join(' ')}   ${(100 * load).toFixed(1)} %`);
    if (out) writeFileSync(join(out, `${name}.wav`), wav(L, R));
  }
}
