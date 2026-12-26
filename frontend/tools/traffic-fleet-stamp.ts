/** What the town's own vehicles are built from: the kinds in the file's order, the stamp of the scripts, and of one kind as the file has it. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { STRIDE, type Fleet } from '../src/game/city/traffic/fleetFile';

export const FLEET_DIR = path.join(import.meta.dirname, '../../tools/blender/fleet');
export const KINDS = ['taxi', 'cab', 'saloon', 'kei', 'keivan', 'hatchback', 'suv', 'minivan', 'van', 'scooter', 'truck', 'refuse', 'bus', 'lorry'];
export function fleetStamp() {
  const h = createHash('sha256');
  for (const f of fs.readdirSync(FLEET_DIR).filter((n) => n.endsWith('.py') && n !== 'fleet_preview.py').sort()) h.update(f).update(fs.readFileSync(path.join(FLEET_DIR, f)));
  return h.digest('hex');
}
/** … its corners from a dozen metres on, what the numbers in them mean, and the pictures (`atlas`): what its wrap (tools/traffic-wrap.ts) is made from */
export function kindStamp({ corners, head, ranges }: Fleet, kind: number, atlas: Uint8Array) {
  const r = ranges[kind][1];
  return createHash('sha256').update(JSON.stringify(head.looks)).update(new Uint8Array(corners.buffer, corners.byteOffset + r.corner * STRIDE * 2, r.corners * STRIDE * 2)).update(atlas).digest();
}
