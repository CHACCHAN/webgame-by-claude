// Run from frontend: node ../tools/blender/fitdata/tobu/guard-pixels.cjs GAME_DIR [tobu80000.glb]
// Which surface is beneath each isolated dark pixel? Geometry and camera
// only. Grain, JPEG and postprocessing can move apparent edges.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const client = require('node:module').createRequire(resolve('package.json'));
const { NodeIO } = client('@gltf-transform/core');
const { ALL_EXTENSIONS } = client('@gltf-transform/extensions');
const { MeshoptDecoder } = client('meshoptimizer');
const three = import(resolve('node_modules/three/build/three.module.js'));
const sharp = client('sharp');

async function guard(path) {
  const { Matrix4, Vector3 } = await three;
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
  const tris = [];
  for (const node of (await io.read(path)).getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || !node.getName().startsWith('car0')) continue;
    const world = new Matrix4().fromArray(node.getWorldMatrix());
    for (const part of mesh.listPrimitives()) {
      const p = part.getAttribute('POSITION'), q = [];
      const vertices = Array.from({length: p.getCount()}, (_, i) =>
        new Vector3(...p.getElement(i, q)).applyMatrix4(world));
      const ids = part.getIndices().getArray();
      for (let i = 0; i < ids.length; i += 3) {
        const pts = [vertices[ids[i]], vertices[ids[i+1]], vertices[ids[i+2]]];
        if (!pts.some(v => v.y > 3.80 && Math.abs(v.x)<.65 && Math.abs(v.z+1.82)<.85)) continue;
        const range = k => Math.max(...pts.map(v => v[k]))-Math.min(...pts.map(v => v[k]));
        let label = part.getMaterial().getName();
        if (pts.every(v => Math.abs(v.y-4.056+.261*(v.x/.865)**2)<.006)) {
          if (range('z') < .001 && range('x') < .015) label += '/end';
          if (range('x') < .001 && range('z') > .04) label += '/side';
        }
        tris.push({pts, label});
      }
    }
  }
  return tris;
}

async function inspect(base, camera, view, tris) {
  const {data, info} = await sharp(base+'-'+view+'.jpg').removeAlpha().raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width, info.height, info.channels], [1920, 1080, 3]);
  const { Matrix4, Ray, Vector3 } = await three;
  const inv = new Matrix4().fromArray(camera.matrix).invert();
  const ray = new Ray(), hit = new Vector3();
  const luma = i => Math.round(.299*data[3*i]+.587*data[3*i+1]+.114*data[3*i+2]);
  const counts = {};
  let isolated = 0;
  // Same four neighbours and luma thresholds as pinholes.py. Select
  // the near fan in car coordinates to exclude the shoulder vents.
  for (let y = 580; y < 670; y++) for (let x = 890; x < 1030; x++) {
    const i = y*1920+x, c = luma(i);
    const diff = [-1,1,-1920,1920].map(d => luma(i+d)-c);
    if (Math.min(...diff) <= 12 || diff.reduce((a,b)=>a+b) <= 52*4) continue;
    const u = (x+.5)/960-1, v = 1-(y+.5)/540;
    ray.origin.set(u,v,-1).applyMatrix4(inv);
    ray.direction.set(u,v,0).applyMatrix4(inv).sub(ray.origin).normalize();
    let nearest = Infinity, label, point;
    for (const tri of tris) {
      if (!ray.intersectTriangle(...tri.pts, true, hit)) continue;
      const d = hit.distanceToSquared(ray.origin);
      if (d < nearest) { nearest = d; label = tri.label; point = hit.clone(); }
    }
    if (!point || Math.abs(point.x)>.412 || Math.abs(point.z+1.82)>.442) continue;
    isolated++;
    counts[label] = (counts[label] || 0)+1;
  }
  console.log(view, 'isolated, projected on fan', isolated, counts);
}

(async () => {
  const base = resolve(process.argv[2], '80000', 'edwards-dawn');
  const {id, cameras} = JSON.parse(readFileSync(base+'.json'));
  assert.equal(id, 'tobu80000');
  const tris = await guard(process.argv[3] || 'public/models/trains/tobu80000.glb');
  assert(tris.length > 2000);
  for (const view of ['chase','offset']) await inspect(base, cameras[view], view, tris);
})();
