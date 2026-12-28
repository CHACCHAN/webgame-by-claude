// Run from frontend with node ../tools/blender/fitdata/jr-face/check.cjs before-dir after-dir measurements-dir [variant].
// NodeIO reader and ray index shared with the E233 front-end review.
// Exercise packed, meshopt-decoded triangles. All measurements are in the
// local frame of the car, including the backward-facing cab.
const path = require('node:path');
const { match } = require('../roofs/surface.cjs');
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
    const equipment = new Map();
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
        if (/_(?:cab_glass|cover)$/.test(mat)) {
          assert.equal(prim.getMaterial().getAlphaMode(), 'BLEND');
          assert.equal(prim.getMaterial().getDoubleSided(), false);
          assert(Math.abs(prim.getMaterial().getBaseColorFactor()[3]-(mat.endsWith("_cover") ? .128 : .343)) < .001);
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
        if (/^(er|eb|eu)_/.test(mat)) {
          const k = name + '/' + mat;
          if (!equipment.has(k)) equipment.set(k,[]);
          for (const p of points) equipment.get(k).push(p.toArray());
        }
        for (let i = 0; i < ix.getCount(); i += 3) {
          const [p, q, r] = [0, 1, 2].map(k => points[ix.getScalar(i+k)]);
          faces.push({ p, q, r, mat });
        }
      }
      layout[name] = { parent: tag, materials: names.sort() };
    }
    cars[Number(tag[3])] = { faces, slots: mats.size, equipment, width, height, tip };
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

const variants = {
  musashino: ['e231', 'low'], sobu: ['e231-sobu', 'low'], joban: ['e231-joban', 'low'],
  tozai: ['e231-tozai', 'tozai'], kinkou: ['e231-kinkou', 'kinkou'],
  boso: ['jr209', '209'], nambu: ['jr209-nambu', '209'],
};
const lamps = {
  low: [[.790, 1.367, .2, .16], [1.05, 1.367, .19, .15]],
  tozai: [[.80, 1.439, .205, .175], [1.085, 1.439, .205, .175]],
  kinkou: [[.92, 3.325, .08, .08], [.92, 1.335, .2, .115]],
  209: [[.67, 1.450, .19, .13], [.91, 1.450, .161, .126]],
  old209: [[.695, 1.37, .19, .12], [.91, 1.37, .16, .12]],
};
const prefix = type => type === '209' ? 'j9_' : type === 'kinkou' ? 'kn_' : 'ek_';
const normal = f => Triangle.getNormal(f.p, f.q, f.r, new Vector3());
const max = a => a.reduce((x,y) => Math.max(x,y), -Infinity);
const min = a => a.reduce((x,y) => Math.min(x,y), Infinity);
const midpoint = v => (max(v)+min(v))/2;
const centre = pts => ['x','y','z'].map(k => midpoint(pts.map(p=>p[k])));
const xyz = f => [f.p, f.q, f.r];
const round = n => Number(n.toFixed(3));

function lensClearance(front, key) {
  // The game places a rectangular lens 15 mm off the first intersection.
  // Use an orthonormal basis following the measured triangle normal.
  let low = Infinity, taps = 0;
  for (const [x,y,w,h] of lamps[key]) for (const sign of [-1,1]) {
    const { depth, face } = front(sign*x, y);
    assert(face && depth>9.4, 'lamp misses body');
    if (key !== 'old209') assert(face.mat.endsWith('_cover'), key + ' first hits ' + face.mat);
    const n = normal(face);
    if (n.z<0) n.negate();
    assert(n.z>.90, 'misoriented first hit');
    const c = new Vector3(sign*x,y,depth).addScaledVector(n,.015);
    const u = new Vector3(0,1,0).cross(n).normalize(), v = n.clone().cross(u);
    for (let i=-20; i<=20; ++i) for (let j=-20; j<=20; ++j) {
      const t = c.clone().addScaledVector(u,w*i/40).addScaledVector(v,h*j/40);
      const z = front(t.x,t.y).depth;
      assert(z > 9.46);
      low = Math.min(low,t.z-z);
      ++taps;
    }
  }
  console.log('lamp', key, taps, 'samples, min clearance mm', round(1000*low));
  if (key !== 'old209') assert(low > .004);
}

function glazing(car, type, spec) {
  const mat = prefix(type), glass = mat+'cab_glass';
  const panes = spec.lights[type];
  const frontFaces = car.faces.filter(f => xyz(f).some(p => p.z>9.37));
  const surface = probe(frontFaces, 'z', 1, -1.47, 1.47, .11, 3.63);
  lensClearance(surface,type);
  if (type==='209') lensClearance(surface,'old209');
  const window = probe(frontFaces.filter(f=>f.mat===glass), 'z', 1, -1.47, 1.47, 2, 3.38);
  const painted = probe(frontFaces.filter(f=>f.mat===mat+'face'), 'z', 1, -1.47, 1.47, 2, 3.38);
  let tests=0, dmin=Infinity, dmax=0, thin, thick;
  for (const [a,b,c,d] of panes) {
    for (let x=a+.0021; x<b-.001; x+=.005) for (let y=c+.0021; y<d-.001; y+=.005) {
      const outside = window(x,y);
      assert(outside.depth>9.42 && outside.depth<9.83 && normal(outside.face).z>.70, 'glass gap '+[x,y,outside.depth]);
      const inside = window(x,y,f=>normal(f).z>=0);
      const t = outside.depth-inside.depth;
      if (t<dmin) thin=[x,y];
      if (t>dmax) thick=[x,y];
      dmin=Math.min(dmin,t);
      dmax=Math.max(dmax,t);
      assert(painted(x,y).depth<outside.depth-.014,'painted wall in windscreen');
      tests++;
    }
  }
  console.log('glazing mm', tests, round(1000*dmin), round(1000*dmax));
  if (!(dmin>.0105 && dmax<.0135)) {
    console.log('glass thickness outside target', thin, thick);
    process.exitCode=1;
  }
  const skin = frontFaces.filter(f => f.mat === mat+'face' || f.mat===glass || f.mat===mat+'black' || f.mat===mat+'frame');
  let gaps=0, samples=0;
  for (const [sx,sy] of [[0,0],[1.,0],[-1.,0],[0,.65],[0,-.65]]) {
    const shift = v => new Vector3(v.x-sx*(v.z-9.68), v.y-sy*(v.z-9.68), v.z);
    const cast = probe(skin.map(f=>({p:shift(f.p), q:shift(f.q), r:shift(f.r), mat:f.mat})),
      'z',1,-1.91,1.91,1.65,3.91);
    for (const [a,b,c,d] of panes) {
      const edge = (x,y,dx,dy) => {
        const z = window(x,y).depth;
        const centre = shift({x,y,z});
        for (let k=-64; k<=64; ++k) {
          const off=k*.00025+.000033;
          const v = cast(centre.x+dx*off,centre.y+dy*off);
          if (v.depth < z-.085) {
            if (gaps<4) console.log('corner gap', {sx,sy,x,y,z,off,depth:v.depth});
            gaps++;
          }
          samples++;
        }
      };
      for (let i=0; i<296; ++i) {
        const t=(i+.5)/296, x=a+(b-a)*t, y=c+(d-c)*t;
        edge(a+.002,y,1,0); edge(b-.002,y,1,0);
        edge(x,c+.002,0,1); edge(x,d-.002,0,1);
      }
    }
  }
  console.log('oblique', {gaps,samples});
  if (gaps) process.exitCode=1;
}

function sides(car, type, driving) {
  const doors = [-7.41,-2.47,2.47, driving && type!=='209' ? (type==='kinkou'?6.08:6.96) : 7.41];
  const edge = type==='209' ? 1.40 : type==='tozai' ? 1.387 : 1.475;
  let tests=0;
  for (const sign of [-1,1]) {
    const side = probe(car.faces, 'x', sign, -9.6, 9.6, .98, 3.23);
    for (let z=-9.51; z<9.40; z+=.016) for (let y=1.028; y<3.184; y+=.016) {
      const h = side(z,y);
      assert(h.depth > 1.319,'gap on side '+[sign,z,y,h.depth]);
      assert(!h.face.mat.endsWith('_cab_panel'),'cab protrudes through body');
      tests++;
    }
    for (const z of doors) for (const step of [-1,1]) {
      const door = side(z+step*.312,2.50).depth;
      const post = side(z+step*.721,2.50).depth;
      assert(door<edge-.018 && Math.abs(post-edge)<.004,'bad door recess '+[sign,z,door,post,edge]);
    }
  }
  return tests;
}

function exam(car, type, variant, rear, data) {
  const p = prefix(type), points = {};
  const members = new Map();
  for (const f of car.faces) if (Math.max(f.p.z,f.q.z,f.r.z)>9.2) {
    if (!members.has(f.mat)) members.set(f.mat,new Set());
    for (const v of xyz(f)) members.get(f.mat).add(v);
  }
  const verts = name => [...(members.get(p+name) ?? [])];
  function group(key,mat,filter) {
    const found = verts(mat).filter(filter);
    assert(found.length>1, 'missing group '+key+' '+mat);
    points[key]=centre(found);
  }
  function find(key,mat,x,y,tolerance=.019) {
    const sample = verts(mat).filter(v=>v.z>9.42);
    let best=Infinity, closest;
    for (const v of sample) {
      const d=Math.hypot(v.x-x,v.y-y);
      if (d<best) { best=d; closest=v; }
    }
    assert(best<tolerance, 'missing '+key+' at '+[mat,x,y,best]);
    points[key]=closest.toArray();
  }
  const [,base,crown] = data.mask[type];
  find('top','frame',0,crown);
  find('bottom','frame',0,base);
  const [x0,x1,y0,y1] = data.lights[type].at(-1);
  const middle = (x0+x1)/2;
  for (const [key,y] of [['visor',y1],['desk',y0]]) {
    group(key,'cab_glass',a=>Math.abs(a.y-y)<.002 && Math.abs(a.x-middle)<.041);
  }
  group('run','led',a=>type==='kinkou'? a.y<2.45 : a.x<-.56);
  group('dest','led',a=>a.x>-.54 && a.y>3.);
  // Only the set numbers use the atlas below the sunband. The Sobu
  // and Joban cabs also have a white number along the bottom edge.
  const [left,, lo, hi] = data.lights[type][0];
  const dual = variant==='sobu' || variant==='joban';
  const card = a => a.x<-.67 && a.x>left+.004 && a.y>lo+.004 && a.y<hi-.10;
  group('tag','face',a=>card(a) && (!dual || a.y>2.7));
  if (dual) group('lowerTag','face',a=>card(a) && a.y<2.7);
  if (type==='tozai') {
    find('door','black',-.549,1.177);
    find('doorbar','frame',-.554,3.103);
  }
  if (type==='kinkou') find('foot','face',0,1.107,.01);
  else find('foot','black',0,type==='tozai'?1.137:1.118,.03);
  const lineTop = type==='209'?1.890 : type==='tozai'?1.637 : type==='kinkou'?1.83 : variant==='joban'?1.835:1.845;
  // Band edge encoded in the painted atlas. Use skin depth at that y.
  const cover=probe(car.faces.filter(f=>f.mat===p+'face'),'z',1,-.020,.020,1.59,1.91);
  points.band=[0,lineTop,cover(0,lineTop).depth];

  const sk = variant==='nambu' ? 'skirt_dark' : variant==='boso' ? 'skirt_white' : 'skirt';
  const cut = variant==='nambu' ? [.892,.399,.204] :
    variant==='boso' ? [.394,.318,.172] :
    variant==='kinkou' ? [.351,.312,.172] :
    variant==='tozai' ? [.559,.559,.172] :
    variant==='joban' && !rear ? [.342,.326,.172] : [.541,.513,.172];
  find('fold',sk,0,cut[2]);
  for (const s of [-1,1]) {
    const i=s<0?1:2;
    find('notch'+i,sk,s*cut[0],cut[1]);
    if (type==='kinkou') find('shoulder'+i,sk,s*.694,.661);
    find('tip'+i,sk,s*(variant==='nambu' ? .892 : type==='tozai' ? 1.076 : 1.059),cut[2],.051);
    const [pivot,link,tip] = (data.wipers[variant] ?? data.wipers[type])[i-1];
    const near = (anchor, radius) => a=>Math.hypot(a.x-anchor[0],a.y-anchor[1])<radius;
    group('pivot'+i,'sill',near(pivot,.015));
    group('arm'+i,type==='209'?'jamb':'end',near(link,.008));
    group('blade'+i,'black',a=>a.z>9.72 && near(tip,.011)(a));
    group('tail'+i,'tail',v=>s*v.x>0);
    group('beam'+i,type==='209'?'head':'lamp',v=>s*v.x>0);
  }
  return points;
}

function outline(car) {
  return Object.fromEntries(['face','skirt'].map(key => [key, car.faces.filter(f =>
    f.mat.includes('_'+key) && Math.max(...xyz(f).map(v=>v.z))>9.08)
    .map(f=>xyz(f).map(v=>v.toArray()))]));
}

// Eaves and the crown share longitudinal subdivisions with the door
// edges. Moving the doors therefore changes the roof's vertex stations.
// Check the distance to the actual triangles in both directions.
function roofDistance(source, target, joint) {
  const shell = car => car.faces.filter(f=>f.mat.endsWith('_roof'));
  const stations = new Map();
  const section = z => Math.floor(z*20);
  for (const { p, q, r } of shell(target)) {
    const tri = new Triangle(p,q,r);
    const lo = section(Math.min(p.z,q.z,r.z)-.003);
    const hi = section(Math.max(p.z,q.z,r.z)+.003);
    for (let i=lo; i<=hi; i++) {
      if (!stations.has(i)) stations.set(i,[]);
      stations.get(i).push(tri);
    }
  }
  let worst = 0;
  const foot = new Vector3();
  const pts = new Set(shell(source).flatMap(xyz).filter(p=>p.z<joint+.001));
  assert(pts.size>100);
  for (const p of pts) {
    let best = Infinity;
    for (const tri of stations.get(section(p.z)) ?? []) {
      const d = tri.closestPointToPoint(p,foot).distanceToSquared(p);
      if (d<best) best=d;
    }
    assert(best<.003**2,'roof at '+p.toArray()+' shifted '+Math.sqrt(best));
    worst = Math.max(worst,best);
  }
  return Math.sqrt(worst);
}

async function compare(a,b,out,filter) {
  const three = path.join(path.dirname(lib.resolve('three')), 'three.module.js');
  ({ Vector3, Matrix4, Triangle, Ray } = await import(pathToFileURL(three).href));
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const data = require('./sections.json');
  assert(!filter || variants[filter]);
  fs.mkdirSync(out,{recursive:true});
  const summary = [];
  for (const [id,[name,type]] of Object.entries(variants)) {
    if (filter && filter!==id) continue;
    const file = name+'.glb';
    const before = await read(io, path.join(a,file)), after = await read(io, path.join(b,file));
    const { bytes, tris, cars, sizes } = after;
    const record = { id, before: [before.tris, before.bytes], after: [tris,bytes],
      ratios: [round(tris/before.tris), round(bytes/before.bytes)], slots: cars.map(c=>c.slots) };
    console.log(JSON.stringify(record));
    summary.push(record);
    assert(bytes<=1.5*before.bytes && tris<=1.5*before.tris);
    assert.deepEqual(Object.keys(before.layout).sort(),Object.keys(after.layout).sort());
    assert.deepEqual(sizes,before.sizes);
    const result = { record };
    for (const [i,car] of cars.entries()) {
      const key = 'car'+i, prev = before.cars[i];
      assert.deepEqual(before.layout[key],after.layout[key]);
      // The other rooftop, bogie and underfloor parts retain their own vertices.
      const delta = Math.max(match(prev.equipment,car.equipment), match(car.equipment,prev.equipment));
      console.log('equipment mm',round(delta*1000));
      // Check through the old cab joint. The 209 joint now extends a further 130 mm.
      const joint = i===1 ? Infinity : type==='209' ? 9.34 : 9.30;
      const skin = Math.max(roofDistance(prev,car,joint),roofDistance(car,prev,joint));
      console.log('roof mm',round(skin*1000));
      assert(car.slots<=30);
      if (car.width>(type==='209'||type==='tozai'?1.48:1.54)) {
        console.log('oversize', id, i, car.width);
        process.exitCode=1;
      }
      assert(Math.abs(car.height-prev.height)<.002 && Math.abs(car.tip-prev.tip)<.002);
      // A shared material is packed into the first object of each car
      // that uses it. Preserve each material, including the light nodes.
      const current = new Set(car.faces.map(f=>f.mat));
      for (const mat of new Set(prev.faces.map(f=>f.mat))) assert(current.has(mat),key+' lost '+mat);
      for (const suffix of ['_body','_body_em','_gear']) {
        const n = key+suffix;
        assert.equal(after.layout[n].parent,key);
        // train_kit puts glass alongside LEDs so it receives no baked AO.
        if (suffix==='_body_em') {
          const preserved = after.layout[n].materials.filter(m=>!m.endsWith('_cab_glass'));
          assert.deepEqual(preserved,before.layout[n].materials);
        }
      }
      console.log('car',i,car.slots,car.faces.length,'envelope',car.width,car.height,car.tip,
        'side rays',sides(car,type,i!==1));
      if (i===1) continue;
      glazing(car,type,data);
      result[i]={ before:outline(prev), after:outline(car), points:exam(car,type,id,i===2,data) };
    }
    fs.writeFileSync(path.join(out,id+'.json'),JSON.stringify(result));
  }
  console.log('checked',summary.length,'consists');
}
compare(...process.argv.slice(2)).catch(e => { console.error(e); process.exitCode=1; });
