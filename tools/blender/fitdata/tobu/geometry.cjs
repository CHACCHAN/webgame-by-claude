// Run from frontend with node ../tools/blender/fitdata/tobu/geometry.cjs BASELINE_DIR.
// Measure the actual decoded delivery geometry, including the node quantisation transform.
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const fromClient = createRequire(resolve('package.json'));
const { NodeIO } = fromClient('@gltf-transform/core');
const { ALL_EXTENSIONS } = fromClient('@gltf-transform/extensions');
const { MeshoptDecoder } = fromClient('meshoptimizer');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

// compare each material on each carriage in world coordinates. The optimizer
// can weld or split vertices, so require bidirectional coverage instead of
// identical indices. Only the roof work band is allowed to change.
function match(source, target) {
  let worst = 0;
  const key = (x, y, z) => (x*2048+y)*32768+z;
  for (const [name, points] of source) {
    assert(target.has(name), name);
    const cells = new Map();
    for (const p of target.get(name)) {
      const k = key(...p.map(x => Math.floor(x*200)));
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(p);
    }
    for (const [x,y,z] of points) {
      const a = Math.floor(x*200), b = Math.floor(y*200), c = Math.floor(z*200);
      let best = Infinity;
      for (let i = a-1; i <= a+1; i++) for (let j = b-1; j <= b+1; j++) {
        for (let k = c-1; k <= c+1; k++) {
          const bucket = cells.get(key(i,j,k));
          if (!bucket) continue;
          for (const [u,v,w] of bucket) best = Math.min(best, (x-u)**2+(y-v)**2+(z-w)**2);
        }
      }
      assert(best < .003**2, name + ' near ' + [x,y,z] + ' error ' + Math.sqrt(best));
      worst = Math.max(best, worst);
    }
  }
  return Math.sqrt(worst);
}

async function measure(path) {
  const nodes = (await io.read(path)).getRoot().listNodes();
  const peak = [-Infinity, -Infinity, -Infinity];
  let contact = -Infinity;
  const outside = new Map();
  for (const node of nodes) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const name = node.getName(), i = Number(name[3]);
    const m = node.getWorldMatrix();
    for (const part of mesh.listPrimitives()) {
      const material = part.getMaterial().getName();
      const id = name + '/' + material;
      const pos = part.getAttribute('POSITION');
      const point = [];
      for (let j = 0; j < pos.getCount(); j++) {
        const [x, y, z] = pos.getElement(j, point);
        const side = m[0]*x + m[4]*y + m[8]*z + m[12];
        const up = m[1]*x + m[5]*y + m[9]*z + m[13];
        const station = m[2]*x + m[6]*y + m[10]*z + m[14];
        assert(Number.isFinite(side+up+station), path);
        if (Math.abs(station+20*i) < 3.6) peak[i] = Math.max(peak[i], up);
        if (i === 1) contact = Math.max(contact, up);
        if (up < 3.33 || up > 4.10 || name.endsWith('_em')) {
          if (!outside.has(id)) outside.set(id, []);
          outside.get(id).push([side, up, station]);
        }
      }
    }
  }
  return { peak, contact, outside };
}

(async () => {
  await MeshoptDecoder.ready;
  const crowns = { 30000: 4.045, 50000: 4, 80000: 4.005, 90000: 4.06 };
  const ids = ['30000', '30000-isesaki', '50000', '50000-isesaki', '50000-tj', '80000', '90000'];
  for (const id of process.argv.length > 3 ? process.argv.slice(3) : ids) {
    const file = 'tobu' + id + '.glb';
    const old = await measure(resolve(process.argv[2], file));
    const { peak, contact, outside } = await measure(resolve('public/models/trains', file));
    console.log(file, 'mm', peak.map(h => Math.round(h*1000)), 'contact', Math.round(contact*1000));
    const error = Math.max(match(old.outside, outside), match(outside, old.outside));
    console.log('outside roof max vertex distance (mm)', (error*1000).toFixed(3));
    assert(Math.abs(contact-old.contact) < .002, file + ' pantograph');
    assert(peak.every(h => Math.abs(h-crowns[id.slice(0, 5)]) < .003), file + ' crown');
  }
})();
