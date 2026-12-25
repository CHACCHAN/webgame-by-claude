/**
 * The knocks of Shinjuku's loose things (`src/game/city/things/knocks.ts`, the code the game plays) in Node, to listen
 * to and to hold against the vehicles' own sound:
 *   npx tsx tools/city/knocks-wav.ts [<dir for the WAVs>]
 * First each voice by itself, as played for a hard knock right beside the ear: the level of its loudest quarter of a
 * second, dB(A) re full scale as tools/rain-wav.ts has them, its octaves, and how long it is heard. Then whole accidents, heard from the chase camera: these compare with the figures of tools/rain-mix.ts on the
 * same bus (a car under power −23 … −25, coasting −27 … −31).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { THING, KINDS } from '../../src/game/city/things/kinds';
import { gainOf, knock, voiceOf } from '../../src/game/city/things/knocks';
import { levels } from '../rain-wav';

const RATE = 48000;
const NAMES = ['plastic', 'steel', 'wood', 'sack', 'cycle', 'clay', 'foam', 'rubber', 'sheet', 'bottles'];

/** the loudest stretch of `s` seconds, dB(A) */
export function loudest(x: Float32Array, s: number) {
  const n = Math.round(s * RATE);
  let best = -200;
  for (let o = 0; o + n <= x.length + n / 2; o += Math.round(n / 4)) {
    const part = new Float32Array(n);
    part.set(x.subarray(o, Math.min(x.length, o + n)));
    best = Math.max(best, levels(part).dBA);
  }
  return best;
}

type Hit = readonly [t: number, kind: number, look: number, hard: number, d: number];
/** what the camera hears of a list of knocks */
export function mix(hits: readonly Hit[], seconds: number) {
  const out = new Float32Array(Math.round(seconds * RATE));
  hits.forEach(([t, kind, look, hard, d], i) => {
    const made = voiceOf(kind, look), x = knock(made, 1 + (i % 3), RATE), g = gainOf(made, KINDS[kind].kg, hard, d), at = Math.round((t + d / 343) * RATE);
    for (let k = 0; k < x.length && at + k < out.length; k++) out[at + k] += x[k] * g;
  });
  return out;
}
const T = THING;
/** as the headless trials have them: the blow, then what falls and rolls */
export const ACCIDENTS: Record<string, readonly Hit[]> = {
  'a cone at 45 km/h': [[0.2, T.cone, 0, 13, 8.5], [0.42, T.cone, 0, 2.5, 11], [0.6, T.cone, 0, 1.4, 13]],
  'a bicycle at 20 km/h': [[0.2, T.bicycle, 0, 5.5, 8.5], [0.55, T.bicycle, 0, 2.2, 9], [0.8, T.bicycle, 0, 1, 10]],
  'twelve bicycles at 50': Array.from({ length: 30 }, (_, i): Hit => [0.2 + 0.055 * i + 0.03 * Math.sin(7 * i), T.bicycle, i, i % 3 ? 1.5 + 2.5 * Math.abs(Math.sin(i * 2.1)) : 10, 8 + 0.1 * i]),
  'crates at 30 km/h': Array.from({ length: 16 }, (_, i): Hit => [0.2 + 0.07 * i + 0.03 * Math.sin(5 * i), T.crate, 0, i < 3 ? 8 : 1 + 2.5 * Math.abs(Math.sin(i * 1.7)), 8 + 0.2 * i]),
  'refuse bags at 30': Array.from({ length: 12 }, (_, i): Hit => [0.2 + 0.06 * i, T.sack, 0, i < 4 ? 8 : 2, 8 + 0.2 * i]),
  'a lit stand at 40': [[0.2, T.lit, 0, 11, 8.5], [0.6, T.lit, 0, 4, 10], [0.85, T.lit, 0, 2, 11], [1.1, T.lit, 0, 1, 12]],
};

function wav(x: Float32Array) {
  const n = x.length, b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF', 0), b.writeUInt32LE(36 + 2 * n, 4), b.write('WAVEfmt ', 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(1, 22), b.writeUInt32LE(RATE, 24), b.writeUInt32LE(2 * RATE, 28), b.writeUInt16LE(2, 32), b.writeUInt16LE(16, 34), b.write('data', 36), b.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(32767 * Math.max(-1, Math.min(1, x[i]))), 44 + 2 * i);
  return b;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (dir) mkdirSync(dir, { recursive: true });
  const f = (v: number) => v.toFixed(1).padStart(7);
  console.log('voice      loudest ¼ s, dB(A)   octaves 63 … 16k Hz (dBFS)                    heard for (s)');
  NAMES.forEach((name, made) => {
    const x = Float32Array.from(knock(made, 1, RATE), (v) => v * gainOf(made, 40, 12, 0)), l = levels(x), top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    let last = 0;
    x.forEach((v, i) => Math.abs(v) > top / 30 && (last = i));
    console.log(`${name.padEnd(9)} ${f(loudest(x, 0.25))}               ${l.octaves.map((o) => o.toFixed(0).padStart(4)).join(' ')}    ${(last / RATE).toFixed(2)}`);
    if (dir) {
      const all = [1, 2, 3].flatMap((s) => [...knock(made, s, RATE), ...new Float32Array(RATE / 4)]);
      writeFileSync(join(dir, `${name}.wav`), wav(Float32Array.from(all, (v) => v * 0.7)));
    }
  });
  console.log('\naccident, from the camera    loudest ¼ s   whole');
  for (const [name, hits] of Object.entries(ACCIDENTS)) {
    const x = mix(hits, 2.5);
    console.log(`${name.padEnd(28)} ${f(loudest(x, 0.25))}     ${f(loudest(x, 2.4))}`);
    if (dir) writeFileSync(join(dir, `${name.replace(/[^a-z0-9]+/g, '-')}.wav`), wav(x));
  }
}
