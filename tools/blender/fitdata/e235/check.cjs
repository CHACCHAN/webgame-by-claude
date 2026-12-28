// Run from frontend with node ../tools/blender/fitdata/e235/check.cjs before-dir after-dir [measurements.json].
// Exercise packed, meshopt-decoded triangles. All measurements are in the
// local frame of the car, including the backward-facing cab.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const lib = require('node:module').createRequire(path.resolve(__dirname, '../../../../frontend/package.json'));
const { NodeIO } = lib('@gltf-transform/core');
const { ALL_EXTENSIONS } = lib('@gltf-transform/extensions');
const { MeshoptDecoder } = lib('meshoptimizer');
const { dequantize } = lib('@gltf-transform/functions');
const { pathToFileURL } = require('node:url');
let Vector3, Matrix4, Triangle, Ray;


async function read(io, file) {
  const doc = await io.read(file);
  await doc.transform(dequantize());
  const root = doc.getRoot(), layout = {}, shapes = new Set(), cars = [];
  const sizes = {};
  for (const t of root.listTextures()) sizes[t.getName()] = t.getSize();
  for (const parent of root.listNodes().filter(n => /^car[012]$/.test(n.getName()))) {
    const tag = parent.getName(), mats = new Set(), faces = [];
    layout[tag] = parent.getWorldMatrix();
    let width = 0, height = 0, tip = 0;
    for (const node of parent.listChildren()) {
      const name = node.getName(), mesh = node.getMesh();
      assert(name.startsWith(tag + '_') && mesh && !shapes.has(mesh), 'unique car mesh ' + name);
      shapes.add(mesh);
      const matrix = new Matrix4().fromArray(node.getMatrix());
      const names = [];
      for (const prim of mesh.listPrimitives()) {
        const mat = prim.getMaterial().getName(), pos = prim.getAttribute('POSITION');
        const ix = prim.getIndices(), points = [];
        if (mat === 'e_cab_glass') {
          assert.equal(prim.getMaterial().getAlphaMode(), 'BLEND');
          assert.equal(prim.getMaterial().getDoubleSided(), false);
          assert(Math.abs(prim.getMaterial().getBaseColorFactor()[3]-.32) < .001);
        }
        names.push(mat);
        mats.add(mat);
        assert.equal(prim.getMode(), 4);
        for (let j = 0; j < pos.getCount(); ++j) {
          const p = new Vector3().fromArray(pos.getElement(j, [])).applyMatrix4(matrix);
          assert(Number.isFinite(p.x + p.y + p.z));
          width = Math.max(width, Math.abs(p.x));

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
    cars[Number(tag[3])] = { faces, slots: mats.size, width, height, tip };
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
  return (u, v, skip) => {
    assert(u >= u0 && u <= u1 && v >= v0 && v <= v1);
    ray.origin[dim] = u;
    ray.origin.y = v;
    let dist = Infinity, best;
    for (const f of bins.get(key(index(u), index(v))) ?? []) {
      if (skip && skip(f)) continue;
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

const GLASS = 'e_cab_glass';
const normal = f => Triangle.getNormal(f.p, f.q, f.r, new Vector3());
const min = a => a.reduce((x, y) => Math.min(x,y), Infinity);
const max = a => a.reduce((x, y) => Math.max(x,y), -Infinity);

// Use the same four first hits and 15 mm standoff as TrainModel.measureLenses.
// Test the plane across the entire lens, including the edge of each recess.
function lamps(front) {
  let count = 0, clearance = Infinity;
  for (const s of [-1, 1]) for (const [x, y, w, h] of [[.914, 3.37, .135, .12], [.62, 3.35, .1, .16]]) {
    const { face, depth } = front(s*x, y);
    assert.equal(face?.mat, GLASS);
    const n = normal(face);
    assert(n.z > .98, 'inward or sloping lens');
    const c = new Vector3(s*x, y, depth).addScaledVector(n, .015);
    for (let i = -24; i <= 24; ++i) for (let j = -24; j <= 24; ++j) {
      const a = w*i/48, b = h*j/48, z = -(a*n.x+b*n.y)/n.z;
      const r = front(c.x+a, c.y+b);
      assert(r.depth > 9.71);
      clearance = Math.min(clearance, c.z+z-r.depth);
      count++;
    }
  }
  assert(clearance > .010, 'lens intersects shield');
  return { count, clearance: +(clearance*1000).toFixed(2) };
}

function cab(car, electric) {
  const front = probe(car.faces, 'z', 1, -1.48, 1.48, .1, 3.65);
  const light = lamps(front);
  const pane = probe(car.faces.filter(f => f.mat === GLASS), 'z', 1, -1.315, 1.315, 2.223, 3.133);
  const rearFace = f => normal(f).z > 0;
  let g = 0, minThickness = Infinity, maxThickness = 0;
  for (let i = -325; i <= 325; i++) for (let j = 0; j < 180; j++) {
    const x = .004*i+.00015, y = 2.228+.005*j;
    const surface = pane(x, y), backing = pane(x, y, rearFace);
    assert(surface.depth > 9.70 && surface.depth < 9.80);
    const d = surface.depth-backing.depth;
    minThickness = Math.min(minThickness, d);
    maxThickness = Math.max(maxThickness, d);
    g++;
  }
  assert(minThickness > .010 && maxThickness < .014);
  // Look for holes around the aperture and into the crown. A miss would reach the cab or sky.
  let holes = 0, rays = 0;
  for (let i=-683; i<=683; ++i) for (let j=0; j<688; ++j) {
    if (Math.abs(i)>535 && j>553) continue;
    if (front(.002*i+.00023, 2.078+j*.0022).depth < 9.60) holes++;
    rays++;
  }
  assert(!holes, 'cab shell gaps '+holes+'/'+rays);
  const fixed = {};
  const vertices = car.faces.flatMap(f => [f.p, f.q, f.r].map(v => ({v,mat:f.mat})));
  // Extract the glazing corners, spindles, throat and skirt from vertices on the delivered geometry.
  for (const [side,s] of [['R', -1], ['L', 1]]) {
    const match = (key, accept, score) => {
      const a = vertices.filter(({v,mat}) => s*v.x > 0 && accept(v, mat)).map(({v}) => v);
      assert(a.length, 'no '+key);
      fixed[key+side] = a.reduce((u, v) => score(v) > score(u) ? v : u).toArray();
    };
    for (const [key,t] of [['top', 1], ['foot', -1]]) {
      match(key, (v,m) => m === GLASS && v.y < 3.18, v => s*v.x + t*v.y + .1*v.z);
    }
    match('notch', (v,m) => m === 'e_under' && v.z > 9.73 && Math.abs(v.x) < .50 && v.y < 1.12,
          v => v.y*20 + s*v.x + .2*v.z);
    if (electric) {
      for (const [key,t] of [['boxTop', 1], ['boxLow', -1]]) {
        match(key, (v,m) => m === 'eb_wheel' && v.z > 9.9 && v.y < .69 && v.y > .25,
              v => s*v.x+t*v.y+.15*v.z);
      }
    } else {
      // Fit the intersections of the vertical cut and the lip, away from the plate's bent edges.
      match('step', (v,m) => m === 'ec_skirt' && v.z > 9.68 && v.y > .654, v => -s*v.x+v.z*.1);
      match('skirt', (v,m) => m === 'ec_skirt' && v.z > 9.745 && v.y > .47 && v.y < .481,
            v => s*v.x+v.y*.2+v.z*.1);
    }
  }
  for (const [key, x] of Object.entries({pivot1:.20, spare:.40, pivot2:.80, pivot3:.90})) {
    const p = vertices.filter(({mat,v}) => mat === 'e_frame' && Math.abs(v.x-x)<.030 &&
      Math.abs(v.y-2.07)<.03 && v.z>9.815).map(({v}) => v);
    assert(p.length);
    const centre = dim => (min(p.map(v=>v[dim]))+max(p.map(v=>v[dim])))/2;
    fixed[key] = [centre('x'), centre('y'), centre('z')];
  }
  for (const y of [.39, .556]) {
    const z = front(.04, y).depth;
    if (electric) assert(z > 9.994 && z < 10.03);
    else assert(z < 9.93, 'unexpected lid');
  }
  console.log('cab', { electric, light, rays, holes, glass:g, thicknessMM:[minThickness,maxThickness].map(x=>+(x*1000).toFixed(2)) });
  return fixed;
}

function sections(car) {
  // Only the cap and pressed skirt. The 11-car photographs and the three-car game
  // consist do not have comparable whole-train silhouettes.
  return Object.fromEntries(['e_face','ec_skirt'].map(m => [m, car.faces.filter(f => f.mat === m)
    .map(({p,q,r}) => [p.toArray(),q.toArray(),r.toArray()])]));
}

async function compare(a, b, out, contours) {
  const three = path.join(path.dirname(lib.resolve('three')), 'three.module.js');
  ({ Vector3, Matrix4, Triangle, Ray } = await import(pathToFileURL(three).href));
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const points = {};
  for (const file of ['e235.glb', 'e235-sobu.glb', 'e235-chuosobu.glb']) {
    const before = await read(io, path.join(a, file)), after = await read(io, path.join(b, file));
    const { bytes, tris, cars, sizes } = after;
    if (contours && file !== 'e235-chuosobu.glb') {
      const idx = file === 'e235.glb' ? 0 : 2;
      const shape = { before:sections(before.cars[idx]), after:sections(after.cars[idx]) };
      fs.writeFileSync(path.join(contours, file + '.json'), JSON.stringify(shape));
    }
    console.log(file, 'bytes', bytes, 'ratio', bytes/before.bytes, 'triangles', tris, 'ratio', tris/before.tris);
    for (const [name, previous] of Object.entries(before.layout)) {
      const actual = after.layout[name];
      if (Array.isArray(previous)) assert.deepEqual(actual, previous);
      else {
        assert.equal(actual.parent, previous.parent);
        for (const m of previous.materials) assert(actual.materials.includes(m), name+' lost '+m);
      }
    }
    assert.deepEqual(Object.keys(before.layout).sort(), Object.keys(after.layout).sort());
    assert.deepEqual(sizes, before.sizes);
    for (const [i,car] of cars.entries()) {
      const { slots, width, height, tip } = car;
      console.log(i, slots, 'materials', car.faces.length, 'triangles', {width,height,tip});
      assert(slots <= 30 && width <= before.cars[i].width+.002);
      assert(Math.abs(height-before.cars[i].height) < .002);
      assert(Math.abs(tip-before.cars[i].tip) < .002);
      if (i === 1) continue;
      const electric = file === 'e235-sobu.glb' && i === 2;
      points[file+'/'+i] = cab(car, electric);
    }
    assert(bytes <= before.bytes*1.5 && tris <= before.tris*1.5);
  }
  if (out) fs.writeFileSync(out, JSON.stringify(points));
}

compare(...process.argv.slice(2)).catch(e => { console.error(e); process.exitCode = 1; });
