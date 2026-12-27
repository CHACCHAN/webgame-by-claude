// node --test tools/blender/fit/glb.test.cjs (with frontend packages installed)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const lib = require('node:module').createRequire(path.resolve(__dirname, '../../../frontend/package.json'));
const { Document, NodeIO } = lib('@gltf-transform/core');

test('two instances of an inclined face retain the outward normal and winding in the model frame', async (t) => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'fit-panes-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const doc = new Document(), scene = doc.createScene(), buf = doc.createBuffer();
  const vectors = a => doc.createAccessor().setType('VEC3').setBuffer(buf).setArray(Float32Array.from(a));
  const u = Math.SQRT1_2;
  const face = doc.createPrimitive()
    .setAttribute('POSITION', vectors([0,0,0, 1,1,0, 0,0,1]))
    .setAttribute('NORMAL', vectors([u,-u,0, u,-u,0, u,-u,0]));
  const mesh = doc.createMesh().addPrimitive(face);
  for (const x of [2, -2]) scene.addChild(doc.createNode().setTranslation([7, 4, 0]).setScale([x, 1, 1])
    .addChild(doc.createNode(String(x)).setMesh(mesh)));
  const glb = path.join(dir, 'panes.glb');
  await new NodeIO().write(glb, doc);
  execFileSync(process.execPath, [path.join(__dirname, 'glb.cjs'), glb, dir]);
  const parts = JSON.parse(fs.readFileSync(path.join(dir, 'index.json')));
  assert.equal(parts.length, 2);
  for (const { n, node } of parts) {
    const read = f => fs.readFileSync(path.join(dir, n + '_' + f));
    const p = read('P.f32'), norm = read('N.f32'), ix = read('T.u32');
    const x = Number(node);
    assert.equal(p.readFloatLE(12), 7 + x);
    assert(Math.abs(norm.readFloatLE(0) * x + norm.readFloatLE(4)) < 1e-6, 'normal must be perpendicular to the pane');
    assert(Math.abs(norm.readFloatLE(4) + 2 / Math.sqrt(5)) < 1e-6, 'unit normal');
    const order = [0, 4, 8].map(o => ix.readUInt32LE(o));
    assert.equal((order[1] - order[0] + 3) % 3, x < 0 ? 2 : 1, 'mirrored pane must turn its triangles');
  }
});
