// node driver_check.cjs <proof-folder> [car ...]   Compare the actual meshopt GLBs, in millimetres.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('node:module').createRequire(path.resolve(__dirname, '../../../frontend/package.json'));
const { NodeIO } = lib('@gltf-transform/core');
const { dequantize } = lib('@gltf-transform/functions');
const { ALL_EXTENSIONS } = lib('@gltf-transform/extensions');
const { MeshoptDecoder } = lib('meshoptimizer');
const { Matrix4, Box3, Vector3, Triangle } = lib('three/src/Three.Core.js');

// Each side of the lamp is located at its surface centroid (CarModel.deriveAnchors).
async function inspect(io, file) {
  const doc = await io.read(file);
  await doc.transform(dequantize());
  const eyes = [], hands = new Box3(), groups = [];
  const side = [0, 1].map(() => ({ area: 0, sum: new Vector3() }));
  const triangle = new Triangle(), p = new Vector3(), tmp = [];
  let tris = 0, driver = 0;
  for (const node of doc.getRoot().listNodes()) {
    const name = node.getName();
    if (!node.getMesh()) continue;
    if (name.startsWith('driver_')) groups.push(name);
    const matrix = new Matrix4().fromArray(node.getWorldMatrix());
    for (const part of node.getMesh().listPrimitives()) {
      const pos = part.getAttribute('POSITION'), ix = part.getIndices();
      const count = ix ? ix.getCount() : pos.getCount();
      tris += count / 3;
      if (name.startsWith('driver_')) driver += count / 3;
      const xyz = (i, target) => target.fromArray(pos.getElement(i, tmp)).applyMatrix4(matrix).multiplyScalar(1000);
      if (name === 'driver_eyes' || name === 'driver_hand') {
        for (let i = 0; i < pos.getCount(); i++) {
          xyz(i, p);
          if (name === 'driver_eyes') eyes.push(p.x);
          else hands.expandByPoint(p);
        }
      }
      if (part.getMaterial()?.getName() !== 'taillight') continue;
      const point = (i, target) => xyz(ix ? ix.getScalar(i) : i, target);
      for (let i = 0; i < count; i += 3) {
        point(i, triangle.a);
        point(i + 1, triangle.b);
        point(i + 2, triangle.c);
        const area = triangle.getArea();
        const half = side[Number(triangle.getMidpoint(p).x < 0)];
        half.sum.addScaledVector(p, area);
        half.area += area;
      }
    }
  }
  assert(!hands.isEmpty() && eyes.length > 1, file);
  // Left/right extents of the eye openings, independent of the simplifier's vertex density.
  const mid = a => (Math.max(...a) + Math.min(...a)) / 2;
  const x = mid(eyes);
  const spacing = mid(eyes.filter(v => v > x)) - mid(eyes.filter(v => v < x));
  const lamps = side.map(({ sum, area }) => sum.divideScalar(area));
  return { bytes: fs.statSync(file).size, tris, driver, groups: groups.sort(), spacing, hands, lamps };
}

async function run(folder, ...cars) {
  if (!cars.length) cars = ['r34', 'raijin', 's15', 'supra', 'hayate', 'shiden', 'cybertruck', 'su7', 'u9'];
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  console.log('car | tris | driver tris | bytes | delta B | eye spacing mm | hand box drift mm | lamp drift mm | +X lamp xyz mm');
  for (const id of cars) {
    const load = stage => inspect(io, path.join(folder, stage, id + '.glb'));
    const a = await load('before'), b = await load('after');
    const lamp = Math.max(...a.lamps.map((p, i) => p.distanceTo(b.lamps[i])));
    const hand = Math.max(...['min', 'max'].map(k => a.hands[k].distanceTo(b.hands[k])));
    console.log(id, b.tris, b.driver, b.bytes, b.bytes - a.bytes, b.spacing.toFixed(2), hand.toFixed(2),
      lamp.toFixed(2), b.lamps[0].toArray().map(v => v.toFixed(1)).join(','));
    assert.deepEqual(b.groups, a.groups, id);
    assert(b.tris <= 200000 && b.bytes <= 3000000 && b.bytes - a.bytes <= 100000, id + ' budget');
    assert(Math.abs(b.spacing - 64) <= 2, id + ' eye openings');
    assert(hand < 10 && lamp < 10, id + ' fittings moved by 1 cm or more');
  }
}
run(...process.argv.slice(2)).catch(e => { console.error(e); process.exitCode = 1; });
