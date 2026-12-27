/**
 * The town's own vehicles from Blender's arrays into the one file the game loads (src/game/city/traffic/fleetFile.ts).
 *   BLENDER=<bin> npx tsx tools/traffic-fleet.ts [ids] [--work <dir>] [--pack]
 * Draws the atlas (python3: PIL, numpy), builds the vehicles named (default: all; `--pack`: none, only what is in the work folder) with
 * tools/blender/fleet/fleet.py, and writes public/models/traffic/fleet.bin and fleet.webp. Then `npx tsx tools/traffic-wrap.ts town`.
 * A partial build may seed an empty work folder. Only a complete set may replace the game's fleet.
 * The file holds the stamp of the scripts it was made from; a vitest fails when they have changed without it.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { HAULIER, PLACE, SEAM, STRIDE, packFleet, type FleetHead, type FleetKind, type Look } from '../src/game/city/traffic/fleetFile';
import { FLEET_DIR, KINDS, fleetStamp } from './traffic-fleet-stamp';

const OUT = path.join(import.meta.dirname, '../public/models/traffic');

/** numpy's `.npz` (stored, not packed) */
function npz(file: string): Record<string, Float32Array | Uint32Array | number> {
  const b = fs.readFileSync(file), out: Record<string, Float32Array | Uint32Array | number> = {};
  let at = 0;
  while (b.readUInt32LE(at) === 0x04034b50) {
    const nameLength = b.readUInt16LE(at + 26), extra = b.readUInt16LE(at + 28), name = b.toString('utf8', at + 30, at + 30 + nameLength);
    let size = b.readUInt32LE(at + 18);
    if (size === 0xffffffff) size = Number(b.readBigUInt64LE(at + 30 + nameLength + 4 + 8));
    const start = at + 30 + nameLength + extra, headLength = b.readUInt16LE(start + 8), head = b.toString('latin1', start + 10, start + 10 + headLength), type = /'descr': '([^']+)'/.exec(head)![1], data = b.subarray(start + 10 + headLength, start + size), copy = new Uint8Array(data).buffer;
    out[name.replace('.npy', '')] = /\(\s*\)/.test(head) ? Number(type === '<i8' ? new BigInt64Array(copy)[0] : new Float64Array(copy)[0]) : type === '<f4' ? new Float32Array(copy) : new Uint32Array(copy);
    at = start + size;
  }
  return out;
}

const PICK_SALT: Record<string, [cell: string | number, many: number, salt: number, first?: number]> = {
  none: [0, 1, 0], d1: ['digit_white', 9, 17.31, 1], d2: ['digit_white', 10, 131.7], d3: ['digit_white', 10, 977.3], d4: ['digit_white', 10, 7331.9], area: ['area_white', 8, 53.17], kana: ['kana_white', 8, 611.3], cls: [0, 1, 0],
  dress: [1, 6, 29.3], dress2: [1, 6, 211.7], dress3: [1, 6, 1777.1], board: ['board', 4, 53.9], fare: ['fare', 2, -1], firm: ['firm', 4, 7.13], trade: ['trade', 6, 91.3], haul: ['haul', 3, HAULIER], line: ['dest', 3, 41.9], line2: ['aside', 3, 41.9], sped: ['sped', 3, HAULIER],
};

/** what a vehicle may have at each level (one over ten metres twice that: twenty people behind its panes, twelve tyres) */
const MOST_TRIANGLES = { f: 44_600, r: 13_800 };
async function main() {
  const args = process.argv.slice(2), flag = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined), work = flag('--work') ?? path.join(os.tmpdir(), 'fleet'), only = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--work');
  fs.mkdirSync(work, { recursive: true });
  execFileSync('python3', [path.join(FLEET_DIR, 'fleet_atlas.py'), work], { stdio: 'inherit' });
  if (!args.includes('--pack')) execFileSync(process.env.BLENDER ?? 'blender', ['-b', '-t', '4', '--python-exit-code', '1', '-P', path.join(FLEET_DIR, 'fleet.py'), '--', ...(only.length ? only : KINDS), '--out', work], { stdio: ['ignore', 'inherit', 'inherit'] });
  const missing = KINDS.filter((id) => !['npz', 'json'].every((ext) => fs.existsSync(path.join(work, `${id}.${ext}`))));
  if (missing.length) {
    const message = `Fleet unchanged. Build the missing vehicles first: ${missing.join(', ')}`;
    if (args.includes('--pack') || !only.length || only.some((id) => missing.includes(id))) throw new Error(message);
    console.warn(message);
    return;
  }
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const atlas = JSON.parse(fs.readFileSync(path.join(work, 'atlas.json'), 'utf8')) as Record<string, [number, number, number, number, number]>, table = JSON.parse(fs.readFileSync(path.join(work, 'looks.json'), 'utf8')) as { names: string[]; looks: Record<string, Look>; picks: Record<string, number> };
  const white: [number, number] = [(atlas.white[0] + atlas.white[2]) / 2, (atlas.white[1] + atlas.white[3]) / 2], picks: FleetHead['picks'] = [];
  for (const [name, i] of Object.entries(table.picks)) {
    const [cell, many, salt, first = 0] = PICK_SALT[name];
    picks[i] = [typeof cell === 'string' ? atlas[cell][4] : cell, many, salt, first];
  }
  const mirrors = table.looks, kinds: FleetKind[] = [], blocks: Uint8Array[] = [];
  for (const id of KINDS) {
    const file = path.join(work, `${id}.npz`);
    const a = npz(file), info = JSON.parse(fs.readFileSync(path.join(work, `${id}.json`), 'utf8')) as Pick<FleetKind, 'id' | 'wheel' | 'box'>, side = info.wheel.at[0][0] > 0.1 ? 0.05 : -1e-6, lods: FleetKind['lods'] = [], sum: Record<string, number[]> = {};
    if (info.id !== id) throw new Error(`Expected ${id}.json, got the description of ${info.id}`);
    for (const level of ['f', 'r']) {
      const P = a[`${level}_P`] as Float32Array, N = a[`${level}_N`] as Float32Array, U = a[`${level}_U`] as Float32Array, sky = a[`${level}_sky`] as Float32Array, T = a[`${level}_T`] as Uint32Array, panes = 3 * (a[`${level}_panes`] as number), n = P.length / 3, v = new Int16Array(n * STRIDE), s16 = (x: number, by = 1) => Math.max(-32767, Math.min(32767, by * Math.round((Math.max(-1, Math.min(1, x)) * 32767) / by)));
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE, name = table.names[U[6 * i + 4]], printed = U[6 * i] + U[6 * i + 1] > 0;
        for (let k = 0; k < 3; k++) (v[o + k] = Math.round(P[3 * i + k] * PLACE)), (v[o + 4 + k] = s16(N[3 * i + k], 32));
        // (no finer than one can see: the file is a third smaller)
        (v[o + 3] = U[6 * i + 4]), (v[o + 7] = s16(sky[i], 256)), (v[o + 8] = s16(printed ? U[6 * i] : white[0])), (v[o + 9] = s16(printed ? U[6 * i + 1] : white[1])), (v[o + 10] = s16(U[6 * i + 2] / SEAM, 128)), (v[o + 11] = U[6 * i + 5] + 8 * U[6 * i + 3]);
        // (where the lamps are: the middle of what burns, on the left; a scooter's are in its middle)
        const q = level === 'f' && P[3 * i] > side ? ({ bulb: 'head', lens: 'head', red_on: 'tail', amber: P[3 * i + 2] > 0 ? 'turn' : 'turnback' } as Record<string, string>)[name] : undefined;
        if (q) for (const [k, x] of [P[3 * i], P[3 * i + 1], P[3 * i + 2], 1].entries()) (sum[q] ??= [0, 0, 0, 0])[k] += x;
      }
      // (a long vehicle takes its rough level from farther off, as the page does it: `Slot.from`)
      const size = Math.max(...[0, 1, 2].map((k) => info.box[k + 3] - info.box[k])), afar = Math.max(1, size / 4.7), most = 3 * MOST_TRIANGLES[level as 'f' | 'r'] * (size > 10 ? 2 : 1);
      const spot = (c: number) => [0, 1, 2].map((k) => Math.round(P[3 * c + k] * 1e5)).join();
      const thin = (index: Uint32Array, more: number, held?: Set<string>) => fewer(index, { P, N, U, sky }, (i) => mirrors[table.names[U[6 * i + 4]]], more * (level === 'f' ? 0.0006 : 0.0025 * afar), more * (level === 'f' ? 0.03 : 0.12 * Math.sqrt(afar)), size, level === 'f' ? 30 : 12, held);
      const write = (all: Uint32Array, seen: number) => {
        // (panes stay last: each part is put into the cache's order by itself)
        const glass = thin(all.subarray(all.length - seen), 1);
        let solid: Uint32Array = thin(all.subarray(0, all.length - seen), 1), more = 1;
        // (what is over its share comes off what does not mirror: a millimetre more on a flank, and the street in it is torn)
        if (solid.length + glass.length > most) {
          const shines = (t: number) => table.looks[table.names[U[6 * solid[t] + 4]]].paint > 0, half = (is: boolean) => solid.filter((_, i) => shines(i - (i % 3)) === is), paint = half(true), other = half(false), held = new Set(Array.from(paint, spot));
          let rest: Uint32Array = other;
          while (paint.length + rest.length + glass.length > most && more < 4) (more *= 1.15), (rest = thin(other, more, held));
          solid = new Uint32Array(paint.length + rest.length);
          solid.set(paint), solid.set(rest, paint.length);
          console.log(`  ${id} ${level}: what is not paint thinned ${more.toFixed(1)} times as hard as wished for`);
        }
        const join = new Uint32Array(solid.length + glass.length), panes = glass.length;
        join.set(cache(solid, n), 0), join.set(cache(glass, n), solid.length);
        const [remap, unique] = MeshoptEncoder.reorderMesh(join, false, false), sorted = new Int16Array(unique * STRIDE);
        for (let i = 0; i < n; i++) if (remap[i] !== undefined && remap[i] !== 0xffffffff) sorted.set(v.subarray(i * STRIDE, (i + 1) * STRIDE), remap[i] * STRIDE);
        const vb = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(sorted.buffer), unique, STRIDE * 2), ib = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(join.buffer), join.length, 4);
        lods.push({ corners: unique, indices: join.length, panes, bytes: [vb.length, ib.length] });
        blocks.push(vb, ib);
      };
      write(new Uint32Array(T), panes);
      // (from afar only the lamp on its roof is drawn: a level of its own)
      const lamp = table.names.indexOf('roof_lamp'), only = T.filter((_, i) => U[6 * T[i - (i % 3)] + 4] === lamp);
      if (level === 'r' && only.length) write(new Uint32Array(only), 0);
    }
    const at = (k: string, or: [number, number, number]): [number, number, number] => (sum[k] ? (sum[k].slice(0, 3).map((x) => Math.round((1000 * x) / sum[k][3]) / 1000) as [number, number, number]) : or), z1 = info.box[5], z0 = info.box[2];
    const head = at('head', [0.6, 0.7, z1 - 0.15]), tail = at('tail', [0.65, 0.9, z0 + 0.1]), left = [head, tail, at('turn', [head[0] + 0.12, head[1], head[2] - 0.08]), at('turnback', [tail[0], tail[1] - 0.12, tail[2]])];
    kinds.push({ ...info, box: info.box.map((x) => Math.round(x * 1000) / 1000), glare: left.flatMap(([x, y, z]) => [[x, y, z], [-x, y, z]] as [number, number, number][]), lods });
    console.log(`${id}: ${lods.map((l) => `${l.corners} corners, ${l.indices / 3} triangles (${l.panes / 3} glass), ${((l.bytes[0] + l.bytes[1]) / 1024).toFixed(0)} kB`).join(' · ')}`);
  }
  const looks = table.names.map((k) => table.looks[k]), head: FleetHead = { stamp: fleetStamp(), names: table.names, looks, picks, white, kinds }, bytes = packFleet(head, blocks);
  const packed = gzipSync(bytes, { level: 9 });
  const picture = await sharp(path.join(work, 'atlas.png')).webp({ quality: 88, alphaQuality: 100, exact: true, effort: 6, smartSubsample: true }).toBuffer();
  fs.writeFileSync(path.join(OUT, 'fleet.bin'), packed);
  fs.writeFileSync(path.join(OUT, 'fleet.webp'), picture);
  console.log(`fleet: ${kinds.length} kinds, ${(packed.length / 1024).toFixed(0)} kB + ${(fs.statSync(path.join(OUT, 'fleet.webp')).size / 1024).toFixed(0)} kB`);
}
/**
 * As few triangles as say the same: no place moves by more than `off` (m), no normal by more than `turn` (rad; `sharp` times less where the look mirrors: a flank thinned as hard as a seat has dents),
 * nor the shade, the lines' distance or a picture by what one could see. Corners of two looks, wheels or dice stay where they are, and so does what is `held`.
 */
function fewer(index: Uint32Array, { P, N, U, sky }: Record<'P' | 'N' | 'U' | 'sky', Float32Array>, look: (corner: number) => Look, off: number, turn: number, size: number, sharp: number, held?: Set<string>): Uint32Array {
  if (!index.length) return index;
  // (the corners in use only: a panel's stand there once more for each tone that others of its triangles have, and hold it fast)
  const used = [...new Set(index)], at = new Map(used.map((c, i) => [c, i])), n = used.length, place = new Float32Array(3 * n), says = new Float32Array(7 * n), keep = new Uint8Array(n), first = new Map<string, number>();
  const where = (i: number) => [0, 1, 2].map((k) => Math.round(place[3 * i + k] * 1e5)).join();
  used.forEach((c, i) => {
    const { g, m, r, paint, see } = look(c), k = (paint || see || (r < 0.3 && (g > 0.5 || m > 0.5)) ? sharp : 1) / turn;
    place.set(P.subarray(3 * c, 3 * c + 3), 3 * i);
    says.set([N[3 * c] * k, N[3 * c + 1] * k, N[3 * c + 2] * k, Math.min(1, U[6 * c + 2] / SEAM) / 0.1, sky[c] / 0.1, U[6 * c] / 5e-4, U[6 * c + 1] / 5e-4], 7 * i);
    const o = first.get(where(i)), q = o === undefined ? -1 : used[o];
    if (o === undefined) first.set(where(i), i);
    else if ([3, 4, 5].some((j) => U[6 * q + j] !== U[6 * c + j]) || Math.hypot(U[6 * q] - U[6 * c], U[6 * q + 1] - U[6 * c + 1]) > 1e-4) keep[o] = 2;
  });
  for (let i = 0; i < n; i++) keep[i] = held?.has(where(i)) ? 1 : keep[first.get(where(i))!];
  // (a shut line is two millimetres in a strip of forty: what is reckoned by area would eat it, so the strip stays as it was drawn)
  const near = (i: number) => U[6 * used[i] + 2] < 0.999 * SEAM, list = Uint32Array.from(index, (c) => at.get(c)!);
  for (let t = 0; t < list.length; t += 3) if ([0, 1, 2].some((k) => near(list[t + k]))) for (let k = 0; k < 3; k++) keep[list[t + k]] = 1;
  const [out] = MeshoptSimplifier.simplifyWithAttributes(list, place, 3, says, 7, Array<number>(7).fill(off / size), keep, 0, off, ['ErrorAbsolute', 'Permissive']);
  return Uint32Array.from(out, (i) => used[i]);
}
/** triangles in an order the card's cache likes */
function cache(index: Uint32Array, corners: number) {
  // (the encoder's own `reorderMesh` does it for one list at a time and renames the corners: here only the order is wanted)
  const copy = new Uint32Array(index);
  if (!copy.length) return copy;
  const [remap] = MeshoptEncoder.reorderMesh(copy, true, false), back = new Uint32Array(corners).fill(0);
  remap.forEach((to, from) => to !== 0xffffffff && (back[to] = from));
  return copy.map((i) => back[i]);
}
void main();
