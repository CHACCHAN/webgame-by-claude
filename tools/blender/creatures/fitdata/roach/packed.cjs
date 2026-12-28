// node packed.cjs <before.glb> [after.glb] in the models container.
// Exercise the delivered (resampled and quantised) skin with Three's own loader and mixer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('node:module').createRequire(path.resolve(__dirname, '../../../../../frontend/package.json'));
const sharp = lib('sharp');
sharp.cache(false);
sharp.concurrency(1);

// Cross-sections through the delivered shell, in the source's real millimetres.
// Use all triangle edges to interpolate the silhouette between the mesh's own stations.
function widths(mesh, THREE) {
  const ref = require('./observations.json');
  const pixels = (ref.apexY - ref.headY) / ref.bodyMM;
  const { attributes: a, index: ix } = mesh.geometry;
  const vertices = Array.from({length: a.position.count}, (_, j) => {
    const pos = mesh.getVertexPosition(j, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
    return { p: pos.multiplyScalar(38 / 3.4), name: mesh.skeleton.bones[a.skinIndex.getX(j)].name };
  });
  const result = {};
  for (const [part, group] of [['pronotum', /^thorax$/], ['tegmina', /^wing_[LR]$/]]) {
    const points = vertices.filter(v => group.test(v.name));
    const limits = new THREE.Box3().setFromPoints(points.map(v => v.p));
    const errors = ref[part].map(([row, start, end]) => {
      const z = -(row - ref.headY) / pixels, target = (end - start) / pixels;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < ix.count; i += 3) {
        if (!group.test(vertices[ix.getX(i)].name)) continue;
        for (let j = 0; j < 3; j++) {
          const u = vertices[ix.getX(i + j)].p, v = vertices[ix.getX(i + (j+1)%3)].p;
          if ((u.z > z) === (v.z > z)) continue;
          const x = u.x + (v.x - u.x) * ((z - u.z) / (v.z - u.z));
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
        }
      }
      assert(hi > lo, part + ' missing cross-section at ' + z);
      return hi - lo - target;
    });
    result[part] = { z: [limits.max.z, limits.min.z], diameter: limits.max.x - limits.min.x,
      errors: errors.map(e => +e.toFixed(3)), rms: Math.sqrt(errors.reduce((s,d) => s + d*d, 0)/errors.length),
      peak: Math.max(...errors.map(Math.abs)) };
  }
  return result;
}

async function load(file) {
  const THREE = await import(lib.resolve('three').replace(/three\.cjs$/, 'three.module.js'));
  const data = fs.readFileSync(file);
  const end = 20 + data.readUInt32LE(12);
  const json = JSON.parse(data.toString('utf8', 20, end));
  assert.equal(json.images.length, 9);
  for (const image of json.images) {
    const v = json.bufferViews[image.bufferView];
    const start = end + 8 + (v.byteOffset || 0);
    const pixels = sharp(data.subarray(start, start + v.byteLength));
    const { width, height, format } = await pixels.metadata();
    assert.deepEqual([width, height, format], [2048, 2048, 'webp']);
  }
  // No DOM in Node. Only skip image binding. Keep the original buffer, geometry, skin and clip.
  json.materials = json.materials.map(({name}) => ({name}));
  data.fill(32, 20, end);
  assert(data.write(JSON.stringify(json), 20, end - 20) < end - 20);
  const { GLTFLoader } = await import(lib.resolve('three/examples/jsm/loaders/GLTFLoader.js'));
  const { MeshoptDecoder } = await import(lib.resolve('three/examples/jsm/libs/meshopt_decoder.module.js'));
  const { scene, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '');
  assert.equal(animations.length, 1);
  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(animations[0]).play();
  const meshes = {};
  scene.traverse(o => {
    if (!o.isMesh) return;
    assert(o.isSkinnedMesh && !meshes[o.material.name]);
    meshes[o.material.name] = o;
  });
  assert.deepEqual(Object.keys(meshes).sort(), ['roach_body','roach_legs','roach_shell']);
  const bones = meshes.roach_body.skeleton.bones;
  const names = bones.map(b => b.name);
  for (const name of ['head_eyes', 'wing_L', 'wing_R', 'hind_L', 'hind_R']) assert(names.includes(name), name);
  const pose = phase => {
    mixer.setTime(phase * animations[0].duration);
    scene.updateMatrixWorld(true);
  };
  scene.updateMatrixWorld(true);
  console.log('shell widths in mm', JSON.stringify(widths(meshes.roach_shell, THREE)));
  pose(0);
  const extent = new THREE.Box3().setFromObject(scene, true);
  const scale = 6.76 / (extent.max.z - extent.min.z);
  const pos = new THREE.Vector3();
  const eyes = [new THREE.Vector3(), new THREE.Vector3()];
  const count = [0, 0];
  let tris = 0;
  const sample = [], body = new THREE.Box3();
  for (const mesh of Object.values(meshes)) {
    const { attributes: a, index: ix } = mesh.geometry;
    const at = i => mesh.skeleton.bones[a.skinIndex.getX(i)].name;
    const pt = i => mesh.getVertexPosition(i, pos).applyMatrix4(mesh.matrixWorld);
    tris += ix.count / 3;
    for (let i = 0; i < a.position.count; i++) {
      const n = at(i);
      const len = pos.fromBufferAttribute(a.normal, i).length();
      assert(Math.abs(len - 1) < .025, 'non-unit normal ' + len);
      assert(pt(i).toArray().every(Number.isFinite));
      if (mesh === meshes.roach_shell) body.expandByPoint(pos);
      if (/^leg_.\d_tarsus2$/.test(n)) sample.push([i, n.slice(4,6)]);
    }
    if (mesh !== meshes.roach_body) continue;
    // Same UV centroid rule and vertex average as lightEyes().
    const eye = new Set();
    for (let i = 0; i < ix.count; i += 3) {
      const tri = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
      if (tri.reduce((s,j) => s + a.uv.getX(j), 0) > .75 * 3 &&
          tri.reduce((s,j) => s + a.uv.getY(j), 0) > .85 * 3)
        for (const j of tri) eye.add(j);
    }
    for (const j of eye) {
      assert.equal(at(j), 'head', 'foreign bone in EYE_UV');
      const side = pt(j).x > 0 ? 0 : 1;
      eyes[side].add(pos);
      count[side]++;
    }
    for (let i = 0; i < 2; i++) {
      assert(count[i] > 50);
      eyes[i].divideScalar(count[i]);
      eyes[i].y -= extent.min.y;
      eyes[i].z -= (extent.max.z + extent.min.z) * .5;
      eyes[i].multiplyScalar(scale);
    }
  }
  const track = [];
  const legs = meshes.roach_legs;
  // Foot heights after RoachModel's ground offset. Also sample between the 48 source keys.
  let deepest = Infinity, highest = -Infinity;
  const lifted = new Set();
  for (let i = 0; i <= 192; i++) {
    pose(i / 192);
    for (const b of bones) track.push(...b.matrixWorld.elements);
    const feet = {};
    for (const [j, n] of sample) {
      const h = (legs.getVertexPosition(j, pos).applyMatrix4(legs.matrixWorld).y - extent.min.y) * scale;
      feet[n] = Math.min(feet[n] ?? Infinity, h);
    }
    assert.equal(Object.keys(feet).length, 6);
    deepest = Math.min(deepest, ...Object.values(feet));
    highest = Math.max(highest, Math.min(...Object.values(feet)));
    for (const [n, h] of Object.entries(feet)) if (h > .08) lifted.add(n);
  }
  assert.equal(lifted.size, 6);
  const bytes = data.length;
  const stats = { file: path.basename(file), tris, bytes, bones: names.length, seconds: animations[0].duration,
    scale, body: body.getSize(pos).multiplyScalar(scale).toArray(), eyes: eyes.map(e => e.toArray()),
    eyeVertices: count, feet: [deepest, highest] };
  console.log(JSON.stringify(stats));
  return { names, eyes, tris, bytes, track, stats };
}

(async () => {
  const a = await load(process.argv[2]);
  if (!process.argv[3]) return;
  const b = await load(process.argv[3]);
  assert.deepEqual(b.names, a.names);
  assert.equal(b.stats.seconds, a.stats.seconds);
  const trackDelta = b.track.reduce((m,v,i) => Math.max(m, Math.abs(v - a.track[i])), 0);
  const eyesDelta = b.eyes.map((p,i) => p.distanceTo(a.eyes[i]));
  console.log({ triangleRatio: b.tris/a.tris, byteRatio: b.bytes/a.bytes, trackDelta, eyesDelta });
  assert(b.tris <= a.tris * 1.5 && b.bytes <= a.bytes * 1.5);
  assert(trackDelta < 1e-5);
  assert(Math.abs(b.stats.scale - a.stats.scale) < .005);
  assert(Math.max(...eyesDelta) < .015);
  assert(b.stats.feet[0] >= a.stats.feet[0] - .002 && b.stats.feet[1] <= a.stats.feet[1] + .002);
})();
