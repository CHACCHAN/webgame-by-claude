// Run from frontend with node ../tools/blender/fitdata/e233/check.cjs before-dir after-dir stock-dir [measurements-dir] [filename].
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
        if (mat === 'e3_cab_glass') {
          assert.equal(prim.getMaterial().getAlphaMode(), 'BLEND');
          assert.equal(prim.getMaterial().getDoubleSided(), false);
          assert(Math.abs(prim.getMaterial().getBaseColorFactor()[3]-.40) < .001);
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
// ray. Cast along both sides. The optional predicate excludes a layer.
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

const GLASS = 'e3_cab_glass';
const normal = f => Triangle.getNormal(f.p, f.q, f.r, new Vector3());
const min = a => a.reduce((x, y) => Math.min(x,y), Infinity);
const max = a => a.reduce((x, y) => Math.max(x,y), -Infinity);

// The current game and the recommendations for integration. The external
// lens follows the same first hit and 15 mm lift as TrainModel.measureLenses.
// Test the bounding rectangle, including the corners around the round lamp.
function lamps(front, revised) {
  const pairs = revised ? [[.94, 3.32, .130, .130], [.697, 3.325, .1, .138]]
    : [[.94, 3.32, .16, .1], [.745, 3.32, .15, .1]];
  let count = 0, clearance = Infinity;
  for (const s of [-1, 1]) for (const [x, y, w, h] of pairs) {
    const { face, depth } = front(s*x, y);
    assert.equal(face?.mat, GLASS);
    const n = normal(face);
    assert(n.z > .94, 'shield faces away or tilted too far');
    const c = new Vector3(s*x, y, depth).addScaledVector(n, .015);
    for (let i = -24; i <= 24; ++i) for (let j = -24; j <= 24; ++j) {
      const a = w*i/48, b = h*j/48, z = -(a*n.x+b*n.y)/n.z;
      const r = front(c.x+a, c.y+b);
      assert(r.depth > 9.38, 'lost panel under lamp');
      clearance = Math.min(clearance, c.z+z-r.depth);
      count++;
    }
  }
  assert(clearance > .010, 'lens intersects shield');
  return { count, mm: +(clearance*1000).toFixed(2) };
}

function frontEnd(car, rear) {
  const front = probe(car.faces, 'z', 1, -1.48, 1.48, .1, 3.65);
  const original = lamps(front, false), revised = lamps(front, true);
  const pane = probe(car.faces.filter(f => f.mat === GLASS), 'z', 1, -1.3, 1.3, 2.05, 3.45);
  const outerFace = f => normal(f).z > 0;
  let samples = 0, thinnest = Infinity, thickest = 0;
  for (let i = -290; i <= 290; ++i) for (let j = 0; j < 235; ++j) {
    const x = .004*i+.00015, y = 2.086+.005*j;
    const surface = pane(x, y), backing = pane(x, y, outerFace);
    assert(surface.depth > 9.45 && surface.depth < 9.84);
    const d = surface.depth-backing.depth;
    thinnest = Math.min(thinnest, d);
    thickest = Math.max(thickest, d);
    samples++;
  }
  console.log('glass', samples, 'z thickness (mm)', (1000*thinnest).toFixed(2), (1000*thickest).toFixed(2),
    'lamp clearance', {original, revised});
  assert(thinnest > .011 && thickest < .015);
  // Probe the whole opening, its surround, corners and lower valance.
  // Count as a miss even a hole small enough to hit an internal panel.
  const skin = probe(car.faces.filter(f => ['e3_face','e3_roof','e3_black',GLASS].includes(f.mat) ||
    (f.mat==='e3_frame' && Math.abs(f.p.x)>1.15 && f.p.y<1.08 && f.p.z>9.33)),
    'z', 1, -1.46, 1.46, .92, 3.62);
  let holes = 0, rays = 0;
  for (let i = -690; i <= 690; ++i) for (let j = 0; j < 1180; ++j) {
    const x = .002*i+.00023, y = .936+j*.0022;
    if (y<1.094 && Math.abs(x)<.411) continue;
    if (y>3.26 && y>3.55-.16*x*x) continue;
    if (skin(x, y).depth < 9.295) {
      if (holes < 3) console.log('shell gap', x, y);
      holes++;
    }
    rays++;
  }
  console.log('shell', {holes,rays});
  if (holes) process.exitCode = 1; // finish the other diagnostic passes too
  // Separate the thin wall from objects visible through the ventilation
  // slots. Compare the capsule interior with a ring in solid sheet.
  const plate = probe(car.faces.filter(f => f.mat.startsWith('e3_skirt_')),
    'z', 1, -1.20, 1.20, .152, .668);
  let slots = 0, land = 0;
  for (const y of [.476, .535]) for (let i = -143; i <= 143; ++i) for (let j = -24; j <= 24; ++j) {
    const x = .9265+i*.001 + .00003;
    const r = Math.hypot(Math.max(0, Math.abs(x-.9265)-.1135), j*.001);
    const z = plate(x,y+j*.001).depth;
    if (r < .013) {
      assert(z < 9.54 && plate(-x,y+j*.001).depth > 9.64, 'blocked or mirrored ventilation slot');
      slots++;
    } else if (r > .018) {
      assert(z > 9.64, 'unexpected hole in slotted plate');
      land++;
    }
  }
  assert(plate(rear ? -.969 : .969, .619).depth < 9.54, 'missing equipment notch');
  assert(plate(rear ? .969 : -.969, .619).depth > 9.64, 'extra equipment notch');
  for (const sign of [-1, 1]) {
    assert(front(.286*sign, 1.010).depth < 9.80, 'coupler opening blocked');
    assert(front(.43*sign, 1.010).depth > 9.84, 'missing sill');
  }
  console.log('slots', slots, 'land', land);

  // Extract points from the compressed mesh separately for each end. Use the
  // expected neighbourhood to find the feature, never substitute nominal
  // coordinates. The images in survey.py are measured in the end's own frame.
  const points = {}, vertices = car.faces.flatMap(f => [f.p, f.q, f.r].map(v => ({v,mat:f.mat})));
  const find = (key, mats, x, y, z, tolerance=.008) => {
    const near = vertices.filter(({mat,v}) => mats.includes(mat) && Math.abs(v.x-x) < tolerance &&
      Math.abs(v.y-y) < tolerance && Math.abs(v.z-z) < tolerance);
    assert(near.length, 'missing '+key);
    points[key] = near.reduce((a,b) => a.v.z>b.v.z ? a : b).v.toArray();
  };
  const centre = (key, mat, accept) => {
    const a = vertices.filter(({mat:m,v}) => m === mat && accept(v)).map(({v}) => v);
    assert(a.length, 'missing '+key);
    points[key] = ['x','y','z'].map(k => (min(a.map(v=>v[k]))+max(a.map(v=>v[k])))/2);
  };
  const f = ['e3_face'], w = ['e3_skirt_white'];
  find('arch', f, 0, 3.516, 9.520);
  find('lip', f, 0, 1.165, 9.917, .004);
  for (const [side,s] of [['R',-1], ['L',1]]) {
    find('brow'+side, f, s*1.345, 3.306, 9.547, .014);
    find('top'+side, f, s*1.326, 3.145, 9.588, .009);
    find('base'+side, f, s*1.233, 2.36, 9.752);
    find('waist'+side, f, s*1.121, 1.42, 9.818);
    find('notch'+side, f, s*.323, 1.085, 9.877, .005);
    find('foot'+side, f, s*.402, .924, 9.852);
    find('step'+side, w, s*.703, .637, 9.802);
    find('bar'+side, w, s*.52, .451, 9.83);
    find('skirt'+side, w, s*.366, .305, 9.938);
    find('heel'+side, w, s*.366, .157, 9.889);
    centre('tail'+side, 'e3_tail', p => s*p.x>0 && p.z>9.3);
    centre('beam'+side, 'e3_head', p => s*p.x>0 && p.z>9.3);
  }
  find('slotIn', w, .797, .535, 9.782, .004);
  find('slotOut', w, 1.056, .535, 9.704, .004);
  for (const [key, x, z] of [['a', .797, 9.782], ['b', 1.056, 9.704]]) find(key,w,x,.476,z,.004);
  points.slotLow = points.a.map((x,k) => (x + points.b[k])/2);
  for (const [key, x, z] of [['a', .904, 9.750], ['b', 1.034, 9.711]]) find(key,w,rear?-x:x,.590,z,.004);
  points.sensor = points.a.map((x,k) => (x+points.b[k])/2);
  delete points.a;
  delete points.b;
  for (const [key,x] of Object.entries({pivot1:.19, spare:.41, pivot2:.813, pivot3:.925})) {
    centre(key, 'e3_frame', p => Math.abs(p.x-x)<.015 && Math.abs(p.y-2.072)<.015 && p.z>9.84);
  }
  for (const [key,x,y] of [['rub1',-.733,2.313],['tip1',-.179,2.287],['rub2',-.116,2.298],
                           ['tip2',.426,2.291],['bladeLow',1.215,2.447],['bladeHigh',1.270,2.904]]) {
    centre(key, 'e3_black', p => Math.abs(p.x-x)<.007 && Math.abs(p.y-y)<.007 && p.z>9.61);
  }
  // The diagonal terminates where the arm meets the almost
  // vertical blade. The two other points mark the ends of the rubber.
  centre('tip3', 'e3_frame', p=>Math.abs(p.x-1.228)<.013 && Math.abs(p.y-2.558)<.013 &&
        Math.abs(p.z-9.749)<.013);
  return points;
}

// Shear the mesh along the viewing direction, then use the same
// index as the frontal test. Sweep a 32 mm strip all around the nominal
// seal. A ray reaching the inside of the cab has missed the closure.
// Exclude the lamp panel, seating and dashboard from the candidate faces.
function oblique(car) {
  let rays = 0, holes = 0;
  const skin = car.faces.filter(f =>
    [GLASS,'e3_face','e3_roof','e3_black'].includes(f.mat)
    && Math.max(f.p.z,f.q.z,f.r.z)>9.31 && Math.max(f.p.y,f.q.y,f.r.y)>1.90);
  for (const [sx, sy] of [[1.25,0],[-1.25,0],[0,.65],[0,-.65]]) {
    const shift = v => new Vector3(v.x-sx*(v.z-9.65), v.y-sy*(v.z-9.65), v.z);
    const test = probe(skin.map(f=>({p:shift(f.p),q:shift(f.q),r:shift(f.r),mat:f.mat})),
      'z',1,-1.93,1.93,1.65,3.90);
    function across(x,y,dx,dy) {
      const d = y-2.015;
      const z = 9.830-d*(.139+.045*d)-.016*x*x-.002;
      const p = shift({x,y,z});
      for (let j=-64; j<=64; j++) {
        const w = j*.00025+.000033;
        const res = test(p.x+w*dx,p.y+w*dy);
        if (res.depth<z-.035) {
          if (holes<4) console.log('oblique gap',{sx,sy,x,y,z,w,hit:res.face?.mat,depth:res.depth});
          holes++;
        }
        rays++;
      }
    }
    for (let i=0; i<433; ++i) {
      const t = (i+.37)/433, u = 2*t-1;
      const y = 2.031+(3.29-2.031)*t;
      const span = h => 1.121+.119*(h-1.42)-.016;
      across(span(y), y, 1, 0);
      across(-span(y), y, 1, 0);
      across(u*span(2.031), 2.031, 0, 1);
      across(u*span(3.306), 3.50-.175*u*u-.035*u**4, 0, 1);
    }
  }
  console.log('oblique', {holes,rays});
  if (holes) process.exitCode = 1;
}

// Test the delivered strips. At night a dark line on e3_side is a window.
// The first visible face across all 72 seals must be non-emissive and
// outward facing. The middle of each pane must remain on e3_side.
function doors(car, motor) {
  let n = 0, lights = 0, skin = 0, rise = Infinity;
  const positions = motor ? [-7.41,-2.47,2.47,7.41] : [-7.41,-2.47,2.47,6.09];
  for (const side of [-1,1]) {
    const ray = probe(car.faces,'x',side,-8.1,8.1,1.205,2.844);
    for (const z of positions) {
      for (let j = 0; j <= 163; ++j) {
        const y = 1.20913+.01*j;
        for (const [mid,width] of [[-.641,.0017],[0,.003],[.641,.0017]]) {
          for (const d of [-width,.00017,width]) {
            const {face,depth} = ray(z+mid+d,y);
            assert(face?.mat === 'e3_black' && side*normal(face).x > .62,
                   'lit seam '+[side,z,y,mid,d,face?.mat]);
            if (y>1.8 && mid===0) rise = Math.min(rise,depth-1.453);
            ++n;
          }
        }
        if (y>2.03 && y<2.80) for (const d of [-.325,.325]) {
          assert.equal(ray(z+d,y).face?.mat,'e3_side');
          ++lights;
        }
      }
      // Sweep both sides of the joints between the strips, leaf and jamb.
      for (const pos of [-.65,-.638,-.008,.008,.638,.65]) {
        for (let j=0; j<80; ++j) for (let i=-15; i<=15; ++i) {
          const {face,depth} = ray(z+pos+i*.00021+.0000061, 1.2193+j*.0203);
          assert(face && depth>1.38, 'door opening '+[side,z,pos,i,j,depth]);
          ++skin;
        }
      }
    }
  }
  console.log('door seals, panes, joins',n,lights,skin,'minimum stile projection mm',rise*1000);
  assert(rise>.0045 && rise<.009);
}

// Check that the cab and crew openings carry two faces of glass and
// are clear all the way to the interior. A dark door texture would
// light up through the saloon shader, especially at its rearmost edge.
function sideGlass(side,s) {
  let count = 0, minDepth = Infinity, maxDepth = -Infinity;
  for (const [a,b,lo,hi] of [[7.898,8.312,2.055,2.890],[8.56,9.275,2.40,2.973]]) {
    for (let i=0; i<64; ++i) for (let j=0; j<80; ++j) {
      const z = a+.055+(b-a-.11)*(i+.43)/64, y = lo+.055+(hi-lo-.11)*(j+.53)/80;
      const outside = side(z,y), inside = side(z,y,f=>f.mat!==GLASS || s*normal(f).x>0);
      assert.equal(outside.face?.mat,GLASS,'crew window obstructed '+[s,z,y,outside.face?.mat]);
      assert(s*normal(outside.face).x>.995 && s*normal(inside.face).x<-.995);
      const mm = 1000*(outside.depth-inside.depth);
      minDepth = Math.min(minDepth,mm);
      maxDepth = Math.max(maxDepth,mm);
      assert(mm>7 && mm<11);
      assert(side(z,y,f=>f.mat===GLASS).depth<1.39,'crew window closed off at '+[s,z,y]);
      ++count;
    }
  }
  console.log('side glass',s,count,'mm',minDepth,maxDepth);
}

function sideCheck(car, driving) {
  // The cab divider is close to the body. In the first trial it broke
  // through the curved sheet under the stripe at both sides.
  let total = 0;
  for (const s of [-1, 1]) {
    const side = probe(car.faces, 'x', s, -9.69, 9.69, .99, 3.25);
    if (driving) {
      sideGlass(side,s);
      for (let i=0; i<102; ++i) for (let j=0; j<400; ++j) {
        const h = side(7.09+i*.0012,1.193+j*.005);
        assert.equal(h.face?.mat,'e3_side','cab partition breaks through skin');
        total++;
      }
      // The stock first door is 870 mm further forward. Test both the
      // recess and the two lands beside it in the actual packed mesh.
      for (const dz of [-1, 1]) {
        assert(Math.abs(side(6.09+dz*.326,2.57).depth-1.453)<.003);
        assert(Math.abs(side(6.09+dz*.694,2.57).depth-1.475)<.003);
      }
    }
    for (let i=0; i<2410; ++i) for (let j=0; j<182; ++j) {
      const z = -9.59+i*.0078, y = 1.012+j*.012;
      const h = side(z, y);
      assert(h.depth > 1.331, 'side gap '+[s,z,y,h.depth]);
      total++;
    }
  }
  return total;
}

function sections(car) {
  return Object.fromEntries(['e3_face','e3_skirt_white','e3_skirt_dark'].map(m => [m, car.faces.filter(f => f.mat === m)
    .map(({p,q,r}) => [p.toArray(),q.toArray(),r.toArray()])]));
}

// Compare the highest point of each mounting to the underside of
// the car in the packed file. Swap the x and y axes for the side probe.
function mounts(car, motor) {
  const heights = mat => {
    const turn = ({x,y,z})=>new Vector3(y,x,z);
    const faces = car.faces.filter(f=>f.mat===mat && Math.min(f.p.y,f.q.y,f.r.y)<1.04);
    return probe(faces.map(f=>({p:turn(f.p),q:turn(f.q),r:turn(f.r)})),
                 'x',1,-8.55,8.55,-1.28,1.28);
  };
  // The height-control valves retain bogie paint. The central pin, air
  // spring seats, cable anchors use the dark frame material.
  const support = heights('e3_frame'), valve = heights('eb_frame'), underside = heights('e3_under');
  const gaps = [];
  for (const end of [-1,1]) {
    const points = [[0,0]];
    for (const sign of [-1,1]) {
      points.push([sign*.93,0],[sign*.995,-sign*.535,valve]);
      if (!motor) points.push([sign*.981,sign*1.452]);
    }
    for (const [x,u,seat=support] of points) {
      const z = end*(6.9+u);
      const low = seat(z,x).depth, high = underside(z,x).depth;
      assert(Math.abs(high-.99)<.002);
      const d = (high-low)*1000;
      assert(d<0 && d>-4, 'truck mount gap '+[end,x,z,high,low,d]);
      gaps.push(d);
    }
  }
  console.log('mounted',gaps.length,'min/max gap mm',Math.min(...gaps),Math.max(...gaps));
}

async function decoder() {
  const three = path.join(path.dirname(lib.resolve('three')), 'three.module.js');
  ({ Vector3, Matrix4, Triangle, Ray } = await import(pathToFileURL(three).href));
  await MeshoptDecoder.ready;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
}

async function compare(a, b, stock, out, filter) {
  const io = await decoder();
  let bytesSum = 0, trisSum = 0, sides = 0;
  const files = ['e233.glb', 'e233-keihin.glb', 'e233-keiyo.glb', 'e233-saikyo.glb'];
  if (filter) assert(files.includes(filter));
  if (out) fs.mkdirSync(out, { recursive:true });
  for (const file of files) {
    if (filter && file !== filter) continue;
    const before = await read(io, path.join(a, file)), after = await read(io, path.join(b, file));
    const { bytes, tris, cars, sizes } = after;
    const first = await read(io, path.join(stock, file));
    console.log(file, 'bytes', bytes, 'ratios', bytes/before.bytes, bytes/first.bytes,
      'triangles', tris, 'ratios', tris/before.tris, tris/first.tris);
    bytesSum += bytes;
    trisSum += tris;
    for (const [name, previous] of Object.entries(before.layout)) {
      const actual = after.layout[name];
      if (Array.isArray(previous)) assert.deepEqual(actual, previous);
      else {
        assert.equal(actual.parent, previous.parent);
        for (const m of previous.materials) {
          // Packing groups a shared material at its first node in a car.
          // The new polished trim now uses the same chrome as the hardware.
          if (name === 'car1_gear' && m === 'e3_chrome') {
            assert(after.layout.car1_body.materials.includes(m), 'missing chrome');
          } else assert(actual.materials.includes(m), name+' lost '+m);
        }
      }
    }
    assert.deepEqual(Object.keys(before.layout).sort(), Object.keys(after.layout).sort());
    assert.deepEqual(sizes, before.sizes);
    assert(bytes <= first.bytes*1.5 && tris <= first.tris*1.5);
    assert(bytes <= before.bytes*1.5 && tris <= before.tris*1.5);
    const ends = {};
    for (const [i,car] of cars.entries()) {
      const { slots, width, height, tip } = car;
      console.log(i, slots, 'materials', car.faces.length, 'triangles', {width,height,tip});
      assert(slots <= 30 && width <= before.cars[i].width+.002);
      if (i !== 1) assert(Math.abs(width-1.515) < .002); // ends of the crew handles
      // PS33D rubs at the specified 5 m. The old PS33B model put
      // the top of the shoe 10 mm above the requested height.
      assert(Math.abs(height-(i===1 ? 5 : before.cars[i].height)) < .002);
      assert(Math.abs(tip-before.cars[i].tip) < .002);
      doors(car, i===1);
      mounts(car, i===1);
      sides += sideCheck(car, i !== 1);
      if (i === 1) continue;
      oblique(car);
      ends[i] = { points:frontEnd(car, i===2), before:sections(before.cars[i]), after:sections(car) };
    }
    if (out) fs.writeFileSync(path.join(out,file+'.json'), JSON.stringify(ends));
  }
  console.log('total', {bytesSum,trisSum,sides});
}
module.exports = { decoder, read, probe };
if (require.main === module) compare(...process.argv.slice(2)).catch(e => { console.error(e); process.exitCode = 1; });
