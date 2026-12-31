// Run from frontend with node ../tools/blender/fitdata/l0/tools/check.cjs before.glb after.glb.
// Exercise packed, meshopt-decoded triangles. All measurements are in the
// local frame of the car, including the backward-facing cab.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const lib = require('node:module').createRequire(path.resolve(__dirname, '../../../../../frontend/package.json'));
const { NodeIO } = lib('@gltf-transform/core');
const { ALL_EXTENSIONS } = lib('@gltf-transform/extensions');
const { MeshoptDecoder } = lib('meshoptimizer');
const { dequantize } = lib('@gltf-transform/functions');
const { pathToFileURL } = require('node:url');
let Vector3, Matrix4, Triangle, Ray;
const TIP = 20.583;

async function read(io, file) {
  const doc = await io.read(file);
  await doc.transform(dequantize());
  const root = doc.getRoot(), layout = {}, shapes = new Set(), cars = [];
  const sizes = {};
  for (const t of root.listTextures()) sizes[t.getName()] = t.getSize();
  for (const parent of root.listNodes().filter(n => /^car[012]$/.test(n.getName()))) {
    const tag = parent.getName(), mats = new Set(), faces = [];
    layout[tag] = parent.getWorldMatrix();
    let width = 0, plainWidth = 0, height = 0, tip = 0, shellTip = 0;
    for (const node of parent.listChildren()) {
      const name = node.getName(), mesh = node.getMesh();
      assert(name.startsWith(tag + '_') && mesh && !shapes.has(mesh), 'unique car mesh ' + name);
      shapes.add(mesh);
      const matrix = new Matrix4().fromArray(node.getMatrix());
      const names = [];
      for (const prim of mesh.listPrimitives()) {
        const mat = prim.getMaterial().getName(), pos = prim.getAttribute('POSITION');
        const ix = prim.getIndices(), points = [];
        names.push(mat);
        mats.add(mat);
        assert.equal(prim.getMode(), 4);
        for (let j = 0; j < pos.getCount(); ++j) {
          const p = new Vector3().fromArray(pos.getElement(j, [])).applyMatrix4(matrix);
          assert(Number.isFinite(p.x + p.y + p.z));
          width = Math.max(width, Math.abs(p.x));
          if (mat !== 'l0_logo') plainWidth = Math.max(plainWidth, Math.abs(p.x));
          if (mat === 'l0_body') shellTip = Math.max(shellTip, p.z);
          height = Math.max(height, p.y);
          tip = Math.max(tip, p.z);
          points.push(p);
        }
        for (let i = 0; i < ix.getCount(); i += 3) {
          const [p, q, r] = [0, 1, 2].map(k => points[ix.getScalar(i+k)]);
          faces.push({ p, q, r, mat });
        }
      }
      layout[name] = { parent: tag, materials: names.sort() };
    }
    cars[Number(tag[3])] = { faces, slots: mats.size, width, plainWidth, height, shellTip, tip };
  }
  assert.equal(cars.length, 3);
  assert.equal(root.listNodes().length, Object.keys(layout).length);
  return { layout, cars, sizes, tris: cars.reduce((n, c) => n + c.faces.length, 0), bytes: fs.statSync(file).size };
}

// Index just the region being probed in the plane perpendicular to the
// ray. Cast along both sides. No surface is filtered by material.
function probe(faces, axis, sign, u0, u1, v0, v1) {
  const dim = axis === 'z' ? 'x' : 'z';
  const bins = new Map(), index = x => Math.floor(x/.04), key = (i, j) => i*4096+j;
  for (const f of faces) {
    const { p, q, r } = f;
    if (Math.max(sign*p[axis], sign*q[axis], sign*r[axis]) < 0) continue;
    const a = Math.max(u0, Math.min(p[dim], q[dim], r[dim])), b = Math.min(u1, Math.max(p[dim], q[dim], r[dim]));
    const c = Math.max(v0, Math.min(p.y, q.y, r.y)), d = Math.min(v1, Math.max(p.y, q.y, r.y));
    if (a > b || c > d) continue;
    for (let i = index(a); i <= index(b); ++i) for (let j = index(c); j <= index(d); ++j) {
      const k = key(i, j);
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k).push(f);
    }
  }
  const ray = new Ray(), hit = new Vector3();
  ray.direction.set(0, 0, 0)[axis] = -sign;
  ray.origin[axis] = 30*sign;
  return (u, v) => {
    assert(u >= u0 && u <= u1 && v >= v0 && v <= v1);
    ray.origin[dim] = u;
    ray.origin.y = v;
    let dist = Infinity, best;
    for (const f of bins.get(key(index(u), index(v))) ?? []) {
      if (!ray.intersectTriangle(f.p, f.q, f.r, false, hit)) continue;
      const t = 30 - sign*hit[axis];
      if (t < dist) {
        best = f;
        dist = t;
      }
    }
    return { face: best, depth: 30-dist };
  };
}

// Follows the game's fitLamps, using the existing TrainInfo values and
// the first visible face. Check a disk inside each optic, and whether
// any part of the 72 mm game lens would cross the packed body.
function lamps(car) {
  const front = probe(car.faces, 'z', 1, -.64, .64, .49, .90);
  let sampled = 0, covered = 0, clearance = Infinity;
  const centres = [];
  for (const sign of [-1, 1]) for (const x of [.407, .543]) {
    const { face, depth } = front(sign*x, .8);
    const name = x === .407 ? 'l0_tail' : 'l0_lamp';
    assert.equal(face?.mat, name);
    const n = Triangle.getNormal(face.p, face.q, face.r, new Vector3());
    if (n.z < 0) n.negate();
    assert(n.z > .97);
    const c = new Vector3(sign*x, .8, depth).addScaledVector(n, .015);
    centres.push([sign*x, +(1000*(TIP-depth)).toFixed(2)]);
    for (let i = -18; i <= 18; ++i) for (let j = -18; j <= 18; ++j) {
      const a = .002*i, b = .002*j;
      if (i*i+j*j <= 16**2) {
        sampled++;
        if (front(sign*x+a, .8+b).face?.mat === name) covered++;
      }
      const z = -(a*n.x+b*n.y)/n.z;
      if (a*a+b*b+z*z <= .036**2) clearance = Math.min(clearance, c.z+z-front(c.x+a, c.y+b).depth);
    }
  }
  for (const y of [.807, .564]) assert.equal(front(0, y).face?.mat, 'l0_lens');
  console.log('lamps', centres, 'mm behind tip, disk hits', covered, '/', sampled, 'clearance mm', (1000*clearance).toFixed(2));
  return covered === sampled && clearance > .010;
}

function slots(car) {
  let dark = 0, count = 0, maxWidth = 0;
  for (const sign of [-1, 1]) {
    const hit = probe(car.faces, 'x', sign, 8.5, 9.4, 1.60, 1.98);
    for (const [y0, y1, w] of [[1.620, 1.672, .095], [1.693, 1.790, .113],
         [1.809, 1.903, .113], [1.923, 1.958, .091]]) {
      // Leave 8 mm vertically and 15% laterally for the bevel.
      for (let j = 0; j <= 20; ++j) {
        const y = y0+.008+(y1-y0-.016)*j/20;
        const d = 11.795-.696*(y-1.623);
        for (let i = -45; i <= 45; ++i) {
          count++;
          const { face, depth } = hit(TIP-d+w*.85*i/45, y);
          maxWidth = Math.max(depth, maxWidth);
          if (face?.mat === 'l0_camera') dark++;
        }
      }
    }
  }
  console.log('vent floors', dark, '/', count, 'outermost x', maxWidth.toFixed(4));
  return dark === count;
}

function openings(car) {
  // Probe inside the two turned edges, away from the folded top and
  // bottom. The forward bay has a pale return bent into the black well.
  // Any white body outside its silhouette indicates a gap in the liner.
  let leaks = 0, total = 0;
  const elbows = [];
  for (const sign of [-1, 1]) {
    const hit = probe(car.faces, 'x', sign, 8.0, 13.5, .80, 1.19);
    let elbow = 0;
    for (const [a, b, bottom, top] of [[7.17, 7.78, .930, 1.156], [12.155, 12.422, .819, 1.047]]) {
      for (let i = 0; i <= 150; ++i) {
        const d = a+(b-a)*i/150;
        for (let j = 0; j <= 64; ++j) {
          const y = bottom+(top-bottom)*j/64;
          const { face, depth } = hit(TIP-d, y);
          total++;
          if (face?.mat === 'l0_body' && d < 7.57 && y > 1.007 && y < 1.093) {
            elbow++;
          } else if (face?.mat !== 'l0_camera' || depth > 1.333) {
            if (leaks++ < 3) console.warn('backing', { sign, d, y, mat:face?.mat, depth });
          }
        }
      }
    }
    elbows.push(elbow);
  }
  console.log('bay liner leaks', leaks, '/', total, 'pale elbow', elbows);
  return leaks === 0 && elbows.every(n => n > 750 && n < 1800);
}

function writeCap(dir, name, car) {
  // The current and old exports have different ring counts and corner
  // diagonals. Give cap.py every edge of the delivered white shell.
  const triangles = [];
  for (const { p, q, r, mat } of car.faces) {
    if (mat === 'l0_body' && Math.max(p.z, q.z, r.z) >= TIP-2.85)
      triangles.push(p.toArray(), q.toArray(), r.toArray());
  }
  assert(triangles.length > 0);
  fs.mkdirSync(dir, { recursive:true });
  fs.writeFileSync(path.join(dir, name+'.json'), JSON.stringify(triangles));
}

async function compare(a, b, out) {
  const three = path.join(path.dirname(lib.resolve('three')), 'three.module.js');
  ({ Vector3, Matrix4, Triangle, Ray } = await import(pathToFileURL(three).href));
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const before = await read(io, a), after = await read(io, b);
  const { bytes, tris, cars, sizes } = after;
  console.log('bytes', bytes, 'ratio', bytes/before.bytes, 'triangles', tris, 'ratio', tris/before.tris, sizes);
  assert.deepEqual(after.layout, before.layout);
  assert.deepEqual(Object.keys(sizes).sort(), Object.keys(before.sizes).sort());
  for (const size of Object.values(sizes)) assert(size && Math.max(...size) <= 2048);
  const errors = [];
  for (const [idx, car] of cars.entries()) {
    const { slots: mats, width, plainWidth, height, shellTip, tip } = car;
    console.log(idx, mats, 'materials', { width, plainWidth, height, shellTip, tip });
    // 14-bit quantisation on a 27.83 m cab has a half-step of 0.85 mm.
    // Keep the pre-existing, raised logo separate from the new fittings.
    if (mats > 30 || plainWidth > 1.451 || width > before.cars[idx].width + .001 ||
        Math.abs(height-3.10) > .001) errors.push('envelope ' + idx);
    if (idx === 1) {
      assert.equal(car.faces.length, before.cars[idx].faces.length);
      continue;
    }
    // The moulding ends at the fitted tip. The camera has its own
    // forward lip (up to 1.2 cm), inside the published end at 20.75.
    if (Math.abs(shellTip-TIP) > .001 || tip-shellTip > .013 || tip > 20.75) errors.push('tip ' + idx);
    if (!lamps(car)) errors.push('lamps ' + idx);
    if (!slots(car)) errors.push('vents ' + idx);
    if (!openings(car)) errors.push('openings ' + idx);
  }
  if (bytes > before.bytes*1.5 || tris > before.tris*1.5) errors.push('delivery budget');
  assert.deepEqual(errors, []);
  if (out) {
    writeCap(out, 'before', before.cars[0]);
    writeCap(out, 'after', after.cars[0]);
  }
}

compare(...process.argv.slice(2)).catch(e => { console.error(e); process.exitCode = 1; });
