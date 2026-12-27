// node check.cjs <before/> <after/>. Compare the actual quantised, packed delivery files.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const lib = require('node:module').createRequire(path.resolve(__dirname, '../../../../frontend/package.json'));
const { NodeIO } = lib('@gltf-transform/core');
const { ALL_EXTENSIONS } = lib('@gltf-transform/extensions');
const { MeshoptDecoder } = lib('meshoptimizer');
const { dequantize } = lib('@gltf-transform/functions');

async function measure(io, file) {
  const doc = await io.read(file);
  await doc.transform(dequantize());
  const names = {}, heights = [], slotCounts = [], p = [];
  let tris = 0;
  for (const n of doc.getRoot().listNodes()) {
    if (!n.getMesh()) names[n.getName()] = n.getWorldMatrix();
  }
  for (let car = 0; car < 3; car++) {
    const tag = 'car' + car, top = [], slots = new Set();
    for (const n of doc.getRoot().listNodes()) {
      if (!n.getName().startsWith(tag + '_') || !n.getMesh()) continue;
      const m = n.getWorldMatrix();
      names[n.getName()] = n.getParentNode().getName();
      for (const prim of n.getMesh().listPrimitives()) {
        const mat = prim.getMaterial().getName();
        slots.add(mat);
        tris += prim.getIndices().getCount() / 3;
        const pos = prim.getAttribute('POSITION');
        for (let j = 0; j < pos.getCount(); j++) {
          const [x, y, z] = pos.getElement(j, p);
          const h = m[1]*x + m[5]*y + m[9]*z + m[13];
          assert(Number.isFinite(h));
          // Isolate the AC on cab cars. The radio aerial is higher than the AU737.
          const dz = m[2]*x + m[6]*y + m[10]*z + m[14] - names[tag][14];
          if (h > 3 && (car === 1 || Math.abs(dz) < 3.05)) top.push(h);
        }
      }
    }
    names[tag + ':materials'] = [...slots].sort();
    slotCounts.push(slots.size);
    heights.push(top.reduce((a, b) => Math.max(a, b)));
  }
  return { names, tris, slots: Math.max(...slotCounts), heights, bytes: fs.statSync(file).size };
}

async function compare(before, after) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const file of ['e235.glb', 'e235-sobu.glb', 'e235-chuosobu.glb', 'keikyu1000.glb']) {
    const a = await measure(io, path.join(before, file)), b = await measure(io, path.join(after, file));
    const { tris, bytes, slots, heights } = b;
    console.log(file, { tris, bytes, slots, heights }, 'ratios', tris / a.tris, bytes / a.bytes);
    // Only the two Keikyu cabs consolidate finishes. The trailer still carries every shared name.
    if (file === 'keikyu1000.glb') {
      for (const i of [0, 2]) {
        const key = 'car' + i + ':materials';
        for (const mat of ['cp_rubber', 'uf_dark', 'cp_dark', 'uf_steel', 'uf_body']) {
          assert(b.names['car1:materials'].includes(mat));
          assert(a.names[key].includes(mat));
          a.names[key] = a.names[key].filter(m => m !== mat);
        }
      }
    }
    assert.deepEqual(b.names, a.names);
    assert(slots <= 30 && tris <= a.tris * 1.5 && bytes <= a.bytes * 1.5);
    assert(Math.abs(heights[1] - a.heights[1]) < .002, 'pantograph');
    const roof = file.startsWith('keikyu') ? 4.0265 : 3.936;  // AU737 includes the 6 mm lid seams.
    for (const i of [0, 2]) assert(Math.abs(heights[i] - roof) < .003, 'cab roof');
  }
}
compare(...process.argv.slice(2));
