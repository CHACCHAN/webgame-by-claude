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
  // Raster the two closed leaves at 0.05 mm pitch. The upper one's lowest
  // surface must remain above the lower one's highest, including the curled edges.
  const upper = new Map(), lower = new Map();
  for (let i = 0; i < ix.count; i += 3) {
    const {p: u, name} = vertices[ix.getX(i)];
    if (!/^wing_[LR]$/.test(name)) continue;
    const v = vertices[ix.getX(i+1)].p, w = vertices[ix.getX(i+2)].p;
    const det = (v.x-u.x)*(w.z-u.z) - (w.x-u.x)*(v.z-u.z);
    if (Math.abs(det) < 1e-8) continue;
    const xmin = Math.ceil(Math.min(u.x, v.x, w.x)*20), xmax = Math.max(u.x, v.x, w.x)*20;
    const zmin = Math.ceil(Math.min(u.z, v.z, w.z)*20), zmax = Math.max(u.z, v.z, w.z)*20;
    for (let x = xmin; x <= xmax; x++) for (let z = zmin; z <= zmax; z++) {
      const a = x/20 - u.x, b = z/20 - u.z;
      const t = (a*(w.z-u.z) - b*(w.x-u.x)) / det;
      const r = (b*(v.x-u.x) - a*(v.z-u.z)) / det;
      if (t < 0 || r < 0 || t+r > 1) continue;
      const y = u.y + t*(v.y-u.y) + r*(w.y-u.y), key = z*1024 + x;
      if (name === 'wing_L') upper.set(key, Math.min(upper.get(key) ?? Infinity, y));
      if (name === 'wing_R') lower.set(key, Math.max(lower.get(key) ?? -Infinity, y));
    }
  }
  let sampleCount = 0, minGap = Infinity, seamHits = 0;
  for (const [k,y] of lower) if (upper.has(k)) {
    sampleCount++;
    const gap = upper.get(k) - y;
    minGap = Math.min(minGap, gap);
    if (gap < 0) seamHits++;
  }
  assert(sampleCount > 10000);
  const result = { sampleCount, minGap, seamHits };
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

// Save rigid triangles and sampled transforms for posture.py. Local files only.
// The transform here is inverted once, then each pose is evaluated by Blender's BVH checker.
function writePoses(directory, meshes, bones, track, restWings, THREE) {
  const parts = {};
  const inv = Object.fromEntries(bones.map(b => [b.name, b.matrixWorld.clone().invert()]));
  const pos = new THREE.Vector3();
  for (const mesh of [meshes.roach_legs, meshes.roach_shell, meshes.roach_body]) {
    const { attributes: a, index: ix } = mesh.geometry;
    const names = [], indices = [];
    for (let i = 0; i < a.position.count; i++) {
      const name = mesh.skeleton.bones[a.skinIndex.getX(i)].name;
      if (mesh === meshes.roach_body ? !/^hind_[LR]$/.test(name) : !/^(leg_.+|wing_[LR]|thorax|head)$/.test(name)) continue;
      assert.equal(a.skinWeight.getX(i), 1, name + ' must be rigid');
      mesh.getVertexPosition(i, pos).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv[name]);
      const part = (parts[name] ??= { xyz: [], faces: [] });
      names[i] = name;
      indices[i] = part.xyz.push(pos.toArray()) - 1;
    }
    for (let i = 0; i < ix.count; i += 3) {
      const tri = [ix.getX(i), ix.getX(i+1), ix.getX(i+2)];
      const name = names[tri[0]];
      if (!name) continue;
      assert(tri.every(j => names[j] === name));
      parts[name].faces.push(tri.map(j => indices[j]));
    }
  }
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, 'rig.json'), JSON.stringify({ names: bones.map(b => b.name), parts, track, restWings }));
}

// The game advances 1.6 m per cycle. Measure the pad end of each tarsus
// relative to the ground with the same size correction used at load time.
function stride(names, track, scale) {
  const peak = [0, 0, 0];
  for (const [j,name] of names.entries()) {
    const id = /^leg_([LR][123])_tarsus2$/.exec(name)?.[1];
    if (!id) continue;
    // Tarsomeres 2–5 in roach_anatomy.LEGS, converted from specimen mm to model metres.
    const length = [0, 3.05, 3.6, 5.2][Number(id[1])] * 3.4 / 38;
    const offset = ['L1','R2','L3'].includes(id) ? 0 : .5;
    const coords = [[], [], []];
    for (let p = 0; p < 192; p++) {
      const t = (p / 192 + offset) % 1;
      if (t >= .52) continue;
      const base = 16 * (p * names.length + j);
      for (let i = 0; i < 3; i++) {
        const x = track[base+12+i] + length * track[base+4+i];
        coords[i].push(x * scale + (i === 2 ? 1.6*t : 0));
      }
    }
    for (const [axis, values] of coords.entries())
      peak[axis] = Math.max(peak[axis], Math.max(...values) - Math.min(...values));
  }
  return peak;
}

async function maps(json, data, end) {
  assert.equal(json.images.length, 9);
  let mrCount = 0;
  for (const [k, image] of json.images.entries()) {
    const v = json.bufferViews[image.bufferView];
    const start = end + 8 + (v.byteOffset || 0);
    const pixels = sharp(data.subarray(start, start + v.byteLength));
    const { width, height, format } = await pixels.metadata();
    const isMr = json.materials.some(m => {
      const i = m.pbrMetallicRoughness?.metallicRoughnessTexture?.index;
      const t = json.textures?.[i];
      return (t?.extensions?.EXT_texture_webp?.source ?? t?.source) === k;
    });
    if (isMr) {
      mrCount++;
      // B carries a constant one before WebP encoding. Inspect the decoded texture too.
      const blue = (await pixels.stats()).channels[2];
      console.log('metalness', image.name, 'blue min/mean', blue.min, +blue.mean.toFixed(2));
      assert(blue.mean > 250, 'metalness channel lost in ' + image.name);
    }
    assert.deepEqual([width, height, format], [2048, 2048, 'webp']);
  }
  assert.equal(mrCount, 3);
}

async function load(file, tag, raw = false) {
  const THREE = await import(lib.resolve('three').replace(/three\.cjs$/, 'three.module.js'));
  const data = fs.readFileSync(file);
  const end = 20 + data.readUInt32LE(12);
  const json = JSON.parse(data.toString('utf8', 20, end));
  if (!raw) await maps(json, data, end);
  // No DOM in Node. Only skip image binding. Keep the original buffer, geometry, skin and clip.
  json.materials = json.materials.map(({name}) => ({name}));
  data.fill(32, 20, end);
  assert(data.write(JSON.stringify(json), 20, end - 20) < end - 20);
  const { GLTFLoader } = await import(lib.resolve('three/examples/jsm/loaders/GLTFLoader.js'));
  const { MeshoptDecoder } = await import(lib.resolve('three/examples/jsm/libs/meshopt_decoder.module.js'));
  const { scene, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '');
  assert.equal(animations.length, 1);
  // setTime(duration) loops to zero, hiding a mismatched closing key.
  // Examine the actual track values. The sign of a quaternion is arbitrary.
  let closure = 0, peakTurn = 0;
  const spins = [];
  for (const track of animations[0].tracks) {
    const { values: v } = track;
    const n = track.getValueSize(), last = v.length - n;
    const dot = (a, b) => v[a]*v[b] + v[a+1]*v[b+1] + v[a+2]*v[b+2] + v[a+3]*v[b+3];
    const rotating = track.name.endsWith('.quaternion');
    const sign = rotating && dot(0, last) < 0 ? -1 : 1;
    for (let j = 0; j < n; j++) closure = Math.max(closure, Math.abs(v[j] - v[last+j] * sign));
    if (rotating) {
      // Choose the shorter arc at each key. Returning to -q after one
      // stride means this joint made an entire revolution, even if the
      // endpoints would otherwise project to identical poses.
      let winding = sign;
      for (let j = 0; j < last; j += n) if (dot(j, j+n) < 0) winding *= -1;
      if (winding < 0) spins.push(track.name);
      // The packer can drop intermediate keys, so compare equal time intervals.
      const lerp = track.createInterpolant();
      const q = new THREE.Quaternion().fromArray(lerp.evaluate(0)).normalize();
      const next = new THREE.Quaternion();
      for (let j = 1; j <= 48; j++) {
        next.fromArray(lerp.evaluate(animations[0].duration * j / 48)).normalize();
        peakTurn = Math.max(peakTurn, q.angleTo(next) * 180 / Math.PI);
        q.copy(next);
      }
    }
  }
  console.log(tag, raw ? 'source' : 'delivered', { closure, peakTurn, spins });
  assert(closure < 1e-5 && peakTurn < 40);
  assert.deepEqual(spins, []);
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
  if (raw) {
    const track = [];
    for (let i = 0; i <= 192; i++) {
      pose(i / 192);
      for (const b of bones) track.push(...b.matrixWorld.elements);
    }
    return { names, track };
  }
  scene.updateMatrixWorld(true);
  const restWings = Object.fromEntries(bones.filter(b => /^(hind|wing)_[LR]$/.test(b.name))
    .map(b => [b.name, b.matrixWorld.toArray()]));
  const shell = widths(meshes.roach_shell, THREE);
  console.log('shell widths in mm', JSON.stringify(shell));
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
      if (mesh === meshes.roach_legs) sample.push([i, n]);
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
  let deepest = Infinity, highest = -Infinity, legMin = Infinity, lowBone;
  const lifted = new Set();
  for (let i = 0; i <= 192; i++) {
    pose(i / 192);
    for (const b of bones) track.push(...b.matrixWorld.elements);
    const feet = {};
    for (const [j, n] of sample) {
      const h = (legs.getVertexPosition(j, pos).applyMatrix4(legs.matrixWorld).y - extent.min.y) * scale;
      if (h < legMin) { legMin = h; lowBone = n; }
      if (n.endsWith('_tarsus2')) feet[n] = Math.min(feet[n] ?? Infinity, h);
    }
    assert.equal(Object.keys(feet).length, 6);
    deepest = Math.min(deepest, ...Object.values(feet));
    highest = Math.max(highest, Math.min(...Object.values(feet)));
    for (const [n, h] of Object.entries(feet)) if (h > .08) lifted.add(n);
  }
  assert.equal(lifted.size, 6);
  if (process.env.ROACH_POSES)
    writePoses(path.join(process.env.ROACH_POSES, tag), meshes, bones, track, restWings, THREE);
  const bytes = data.length;
  const stats = { file: path.basename(file), tris, bytes, bones: names.length, seconds: animations[0].duration,
    scale, plantedDrift: stride(names, track, scale), body: body.getSize(pos).multiplyScalar(scale).toArray(), eyes: eyes.map(e => e.toArray()),
    eyeVertices: count, feet: [deepest, highest], legMin, lowBone };
  console.log(JSON.stringify(stats));
  return { names, eyes, tris, bytes, track, stats, shell };
}

function motionDelta(a, b) {
  assert.deepEqual(b.names, a.names);
  // The poles of all six knees can move. Their foot targets cannot.
  // Measure world transforms at authored keys and between keys separately.
  let fixedTrack = 0, footKeys = 0, footInterp = 0, footPlanted = 0;
  for (let phase = 0; phase <= 192; phase++) {
    for (const [j,name] of b.names.entries()) {
      const base = (phase * b.names.length + j) * 16;
      const diff = i => Math.abs(b.track[base+i] - a.track[base+i]);
      if (!/^leg_[LR][123]_(femur|tibia|tarsus[12])$/.test(name)) {
        for (let i = 0; i < 16; i++) fixedTrack = Math.max(fixedTrack, diff(i));
      }
      if (name.endsWith('_tarsus2')) {
        const delta = Math.hypot(diff(12), diff(13), diff(14));
        if (phase % 4 === 0) footKeys = Math.max(footKeys, delta);
        else footInterp = Math.max(footInterp, delta);
        // Alternating tripod from roach_anatomy, phase 0 through DUTY.
        const offset = /^leg_(L1|R2|L3)_/.test(name) ? 0 : .5;
        if ((phase / 192 + offset) % 1 < .52) footPlanted = Math.max(footPlanted, delta);
      }
    }
  }
  return { fixedTrack, footKeys, footInterp, footPlanted };
}

(async () => {
  const a = await load(process.argv[2], 'before');
  if (!process.argv[3]) return;
  const b = await load(process.argv[3], 'after');
  assert.equal(b.stats.seconds, a.stats.seconds);
  const delta = motionDelta(a, b);
  const eyesDelta = b.eyes.map((p,i) => p.distanceTo(a.eyes[i]));
  console.log({ triangleRatio: b.tris/a.tris, byteRatio: b.bytes/a.bytes, ...delta, eyesDelta });
  assert(b.tris <= a.tris * 1.5 && b.bytes <= a.bytes * 1.5);
  assert(delta.fixedTrack < 1e-5);
  assert(delta.footKeys < .001 && delta.footPlanted < .001);
  if (process.env.ROACH_POSES) {
    const source = tag => load(path.join(process.env.ROACH_POSES, tag, 'roach.glb'), tag, true);
    const srcA = await source('before'), srcB = await source('after');
    const authored = motionDelta(srcA, srcB);
    const originalLoss = motionDelta(srcA, a), revisedLoss = motionDelta(srcB, b);
    console.log({ authored, originalLoss, revisedLoss });
    // Test the authored targets before the packer quantises transforms.
    // Keep deviations in stance below the original clip's packing error.
    assert(authored.footKeys < .00001 && authored.footPlanted < .0002);
    assert(delta.footPlanted < originalLoss.footPlanted);
    assert(revisedLoss.footPlanted <= originalLoss.footPlanted);
  }
  assert(Math.abs(b.stats.scale - a.stats.scale) < .005);
  assert(b.shell.minGap > 0);
  assert(Math.max(...eyesDelta) < .015);
  assert(b.stats.legMin >= -.002);
  assert(b.stats.feet[0] >= a.stats.feet[0] - .002 && b.stats.feet[1] <= a.stats.feet[1] + .002);
})();
