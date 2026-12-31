// Compare two plant-audit.ts runs on -3_0 -4_0 -4_1. These removals
// are outside the walls on purpose. See docs/realism/door-beds.md.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';

type Plant = [park: number, x: number, z: number, width: number, y: number];
type Row = [sheet: string, k: number, physics: string, building: string, low: number, things: number, roots: Plant[]];

function read(file: string) {
  const rows = new Map<string, Row>();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.startsWith('tile ')) continue;
    const r: Row = JSON.parse(line.slice(5));
    rows.set(r[0] + '/' + r[1], r);
  }
  assert.equal(rows.size, 48, file);
  return rows;
}

const [, , quality, before, after] = process.argv;
assert(['low','medium','high','ultra'].includes(quality), 'Usage: bun tools/city/door-beds.ts <quality> <before.jsonl> <after.jsonl>');
const old = read(before), now = read(after);
let total = 0, removed = 0;
for (const [name, a] of old) {
  const b = now.get(name)!;
  assert.deepEqual(a.slice(0,4), b.slice(0,4), name);
  total += a[6].length;
  const door = name === '-3_0/8' && quality === 'ultra';
  if (!door && name !== '-4_0/14') {
    assert.deepEqual(a, b, name);
    continue;
  }

  // Measure from the first end of the opening to the other in the
  // game's world frame. Independent of the worker's local wall origin.
  const [ax,az,bx,bz,x0,z0] = door
    ? [-1519.192,321.363,-1519.672,323.056,-1536,256]
    : [-1682.899,511.838,-1678.408,501.342,-1792,384];
  const length = Math.hypot(bx-ax,bz-az), dx = (bx-ax)/length, dz = (bz-az)/length;
  const kept = a[6].filter(([park,x,z,width]) => {
    const u = dx*(x+x0-ax) + dz*(z+z0-az), d = dx*(z+z0-az) - dz*(x+x0-ax);
    if (d < 0 || d > 7 || u < -1.17 || u > length + 1.17) return true;
    assert.equal(park,0);
    assert(.58 * width <= 1.17);
    return false;
  });
  assert.deepEqual(kept, b[6], name);
  const cut = a[6].length - kept.length;
  assert.equal(cut, door ? 3 : quality === 'low' || quality === 'medium' ? 16 : 19);
  assert.equal(a[5]-b[5],cut);
  assert.equal(a[4]-b[4],door ? 612 : 0);
  removed += cut;
}
console.log({ quality, tiles:now.size, total, removed });
