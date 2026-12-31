// Count the indices actually referenced by the train nodes. No decoder is
// needed for GLB accessor metadata, including with EXT_meshopt_compression.
// The ceiling is always relative to the trains before the roof work.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const files = ['e235.glb', 'e235-chuosobu.glb', 'e235-sobu.glb'];
function cost(dir, file) {
  const buf = fs.readFileSync(path.join(dir, file));
  assert.equal(buf.toString('ascii', 0, 4), 'glTF');
  assert.equal(buf.readUInt32LE(4), 2);
  assert.equal(buf.readUInt32LE(8), buf.length);
  assert.equal(buf.toString('ascii', 16, 20), 'JSON');
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
  const counts = Array(3).fill(0);
  const materials = counts.map(() => new Set());
  function count(i, car) {
    const node = gltf.nodes[i];
    if (/^car[012]$/.test(node.name)) car = Number(node.name.slice(3));
    if (node.mesh !== undefined) {
      assert(car !== undefined && !node.extensions?.EXT_mesh_gpu_instancing);
      for (const p of gltf.meshes[node.mesh].primitives) {
        assert.equal(p.mode ?? 4, 4);
        const n = gltf.accessors[p.indices ?? p.attributes.POSITION].count;
        assert.equal(n % 3, 0);
        counts[car] += n / 3;
        materials[car].add(p.material);
      }
    }
    for (const j of node.children || []) count(j, car);
  }
  for (const i of gltf.scenes[gltf.scene ?? 0].nodes) count(i);
  assert(counts.every(x => x > 0));
  return { tris: counts.reduce((n, m) => n + m, 0), bytes: buf.length,
    slots: materials.map(s => s.size), cars: counts };
}

function compare(beforeRoof, proposed) {
  for (const file of files) {
    const stock = cost(beforeRoof, file);
    assert.equal(stock.tris, 121902, 'expected original f36028db E235, before the roof');
    const next = cost(proposed, file);
    const slots = next.slots;
    console.log(file, next.cars, 'materials', slots);
    assert(Math.max(...slots) <= 30);
    for (const k of ['tris', 'bytes']) {
      const limit = Math.floor(stock[k] * 1.5);
      console.log(' ', k, stock[k], '->', next[k], 'ratio', (next[k]/stock[k]).toFixed(6),
                  'limit', limit, 'remaining', limit-next[k]);
      assert(next[k] <= limit, file + ' exceeds ' + k + ' budget');
    }
  }
}
if (require.main === module) compare(...process.argv.slice(2));
module.exports = { cost, compare };
