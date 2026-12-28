// Run from frontend with node ../tools/blender/fitdata/tobu-face/check.cjs before-dir after-dir stock-dir [measurements-dir] [filename].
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
  const sizes = {}, uv = {};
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
        if (mat.endsWith('_cab_glass')) {
          assert.equal(prim.getMaterial().getAlphaMode(), 'BLEND');
          assert.equal(prim.getMaterial().getDoubleSided(), false);
          assert(Math.abs(prim.getMaterial().getBaseColorFactor()[3]-.48) < .001);
        }
        const tex=prim.getAttribute('TEXCOORD_0');
        if (tex) {
          const range=uv[mat]??=[Infinity,-Infinity];
          for (let j=0; j<tex.getCount();++j) {
            const [u,v]=tex.getElement(j,[]);
            range[0]=Math.min(range[0],u,v);
            range[1]=Math.max(range[1],u,v);
          }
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
  return { layout, cars, sizes, uv, tris: cars.reduce((n, c) => n + c.faces.length, 0), bytes: fs.statSync(file).size };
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

const normal = f => Triangle.getNormal(f.p, f.q, f.r, new Vector3());
const min = a => a.reduce((x, y) => Math.min(x,y), Infinity);
const max = a => a.reduce((x, y) => Math.max(x,y), -Infinity);

function lamps(front, art, revised) {
  // Same 15 mm offset and basis as TrainModel.measureLenses / Object3D.lookAt.
  // Sweep the real disc where round, not a horizontal screen-space rectangle.
  const pairs = revised
    ? art ? [[1.035, 3.321, .09, .09, true], [.83, 3.321, .163, .064]]
      : [[.122, 3.353, .038, .038, true, 4, .055], [.852, 3.353, .037, .037, true, 4, .056]]
    : art ? [[.94, 3.235, .16, .11], [.74, 3.235, .16, .11]]
      : [[.19, 3.358, .22, .055], [.89, 3.358, .26, .055]];
  let rays = 0, clearance = Infinity, clipped = 0;
  for (const s of [-1, 1]) for (const [lamp, [x,y,w,h,round,count=1,gap=0]] of pairs.entries()) {
    for (let i=0; i<count; ++i) {
      const u = s*(x+i*gap);
      const { face, depth } = front(u,y);
      assert(depth > 9.49);
      assert(face.mat.endsWith('_cab_glass'),'exposed lamp at '+[u,y,face.mat]);
      if (revised) {
        const h=front(u,y,f=>f.mat.endsWith('_cab_glass'));
        assert(h.face.mat.endsWith(lamp ? '_tail' : '_head'), 'incorrect lamp target '+h.face.mat);
        assert(depth-h.depth>.009 && depth-h.depth<.023,'lamp well depth');
      }
      const n = normal(face);
      if (n.z < 0) n.negate();
      const c = new Vector3(u,y,depth).addScaledVector(n,.015);
      const a = new Vector3(n.z,0,-n.x).normalize();
      const b = new Vector3().crossVectors(n,a);
      for (let j=-24; j<=24; ++j) for (let k=-24; k<=24; ++k) {
        if (round && j*j+k*k>24*24) continue;
        const p = c.clone().addScaledVector(a,j*w/48).addScaledVector(b,k*h/48);
        const d = p.z-front(p.x,p.y).depth;
        if (d<=0) clipped++;
        clearance = Math.min(clearance,d);
        rays++;
      }
    }
  }
  const report = {rays,clipped,mm:+(clearance*1000).toFixed(3)};
  if (clearance <= 0) process.exitCode=1;
  return report;
}

function shellZ(x,y,art) {
  if (!art) return 10.087+.092*(y-2.07)-.092*x*x;
  const h=y-1.43, t=Math.abs(x)-.535;
  return 10.155-.046*h-.009*h*h-.021*x*x-.1625*(t+Math.hypot(t,.047));
}

// Nominal glass boundaries in the front elevation. Each pane may
// have a different rake and border at the two ends.
function windows(art) {
  const l=y=>1.088+.099*(y-1.656);
  const w=y=>1.282-.018*(y-2.07);
  return art ? [
    [1.785,3.099,y=>-l(y)+.032,()=>-.582],
    [2.021,3.099,()=>-.476,y=>l(y)-.046],
  ] : [
    [2.07,2.906,y=>-w(y)+.042,()=>-.764],
    [2.07,2.944,()=>-.654,()=>-.052],
    [2.07,2.906,()=>.052,y=>w(y)-.038],
  ];
}

function glazings(car, art) {
  const glass = car.faces.filter(f => f.mat.endsWith('_cab_glass'));
  const depth = probe(glass,'z',1,-1.3,1.3,1.7,3.2);
  const exterior = f=>normal(f).z>0;
  let samples=0, nearest=Infinity, farthest=0;
  for (const [lo,hi,left,right] of windows(art)) {
    for (let j=0; j<149; ++j) {
      const y=lo+.02+(hi-lo-.04)*(j+.55)/149;
      for (let i=0; i<193; ++i) {
        const x=left(y)+.025+(right(y)-left(y)-.05)*(i+.37)/193;
        const a=depth(x,y), b=depth(x,y,exterior), thickness=a.depth-b.depth;
        assert(a.face && exterior(a.face) && b.face && !exterior(b.face), 'glass winding '+[x,y]);
        assert(thickness>0,'inside-out pane at '+[x,y]);
        samples++;
        nearest=Math.min(nearest,thickness);
        farthest=Math.max(farthest,thickness);
      }
    }
  }
  console.log('front glazing',{samples,nearest,farthest});
  if (nearest<.011 || farthest>.015) process.exitCode=1;
}

function oblique(car, art) {
  let rays=0, holes=0;
  // Test only the glass, rubber, frame, paint and return into the roof.
  // No positive hits from the console, wipers or interior partitions.
  const skin=car.faces.filter(f =>
    /_(cab_glass|face|frame|rubber|roof)$/.test(f.mat) &&
    Math.min(f.p.z,f.q.z,f.r.z)>9.38 && Math.max(f.p.y,f.q.y,f.r.y)>1.65);
  for (const [sx,sy] of [[0,0],[1.1,0],[-1.1,0],[0,.7],[0,-.7]]) {
    const shift=v=>new Vector3(v.x-sx*(v.z-10),v.y-sy*(v.z-10),v.z);
    const test=probe(skin.map(f=>({p:shift(f.p),q:shift(f.q),r:shift(f.r),mat:f.mat})),
      'z',1,-2.,2.,1.50,3.75);
    function across(x,y,dx,dy) {
      const z=shellZ(x,y,art);
      const p=shift({x,y,z});
      for (let j=-76;j<=76;++j) {
        const w=j*.00025+.000037;
        const r=test(p.x+w*dx,p.y+w*dy);
        if (r.depth<z-.081) {
          if (holes<4) console.log('seal gap',{sx,sy,x,y,w,hit:r.face?.mat,depth:r.depth,z});
          holes++;
        }
        rays++;
      }
    }
    for (const [lo,hi,left,right] of windows(art)) {
      for (let i=0;i<411;++i) {
        const t=(i+.17)/411, y=lo+(hi-lo)*t;
        across(left(y),y,1,0);
        across(right(y),y,1,0);
        across(left(lo)+(right(lo)-left(lo))*t,lo,0,1);
        across(left(hi)+(right(hi)-left(hi))*t,hi,0,1);
      }
    }
  }
  console.log('seals',{rays,holes});
  if (holes) process.exitCode=1;
}

function sideCheck(car, driving) {
  let total=0, holes=0;
  for (const s of [-1,1]) {
    const side=probe(car.faces,'x',s,-9.7,9.7,.99,3.38);
    const limit=driving?9.385:9.683;
    for (let z=-9.68117;z<limit;z+=.00483) for (let y=1.01523;y<3.335;y+=.00617) {
      const h=side(z,y);
      if (h.depth<1.328) {
        if (holes<3) console.log('side gap',[s,z,y,h.depth,h.face?.mat]);
        holes++;
      }
      total++;
    }
    for (const z of [-7.23,-2.41,2.41,7.23]) for (const k of [-1,1]) {
      assert(Math.abs(side(z+k*.335,2.58).depth-1.353)<.002);
      assert(Math.abs(side(z+k*.708,2.58).depth-1.385)<.002);
    }
    if (driving) {
      const crew=side(8.903,2.419);
      assert(crew.face.mat.endsWith('_cab_glass') && Math.abs(crew.depth-1.357)<.002);
    }
  }
  console.log('sides',{total,holes});
  if (holes) process.exitCode=1;
  return total;
}

function frontEnd(car, art) {
  const test=probe(car.faces,'z',1,-1.44,1.44,.16,3.644);
  console.log('current lenses',lamps(test,art,false),'aligned lenses',lamps(test,art,true));
  glazings(car,art);
  let rays=0, holes=0, hits=0;
  for (let x=-1.3347;x<1.335;x+=.0021) for (let y=1.12349;y<3.335;y+=.00183) {
    const h=test(x,y);
    if (h.depth < 9.49) {
      if (holes<4) console.log('front gap',{x,y,depth:h.depth,material:h.face?.mat});
      holes++;
    }
    if (h.face?.mat.endsWith('_under')) hits++;
    rays++;
  }
  console.log('front',{rays,holes,hits});
  if (holes || hits) process.exitCode=1;
  oblique(car,art);
}

function positions(car) {
  const result={};
  for (const f of car.faces) for (const v of [f.p,f.q,f.r]) {
    if (v.z<9.31 || v.y<.1 || v.y>3.8) continue;
    const bucket=result[f.mat]??=new Set();
    bucket.add(JSON.stringify(v.toArray()));
  }
  return Object.fromEntries(Object.entries(result).map(([m,pts])=>[m,[...pts].map(p=>JSON.parse(p))]));
}

async function compare(a,b,stock,out,filter) {
  const three=path.join(path.dirname(lib.resolve('three')),'three.module.js');
  ({ Vector3,Matrix4,Triangle,Ray }=await import(pathToFileURL(three).href));
  await MeshoptDecoder.ready;
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  let bytesSum=0,trisSum=0,sides=0;
  const files=['tobu80000.glb','tobu90000.glb'];
  if (filter) assert(files.includes(filter));
  if (out) fs.mkdirSync(out,{recursive:true});
  for (const file of files) {
    if (filter && file!==filter) continue;
    const art=file==='tobu80000.glb';
    const before=await read(io,path.join(a,file)),after=await read(io,path.join(b,file));
    const { bytes,tris,cars,sizes }=after;
    const first=await read(io,path.join(stock,file));
    console.log(file, 'bytes',bytes,'ratios',bytes/before.bytes,bytes/first.bytes,
      'triangles',tris,'ratios',tris/before.tris,tris/first.tris);
    console.log('textures',sizes);
    const repeat=d=>Object.keys(d.uv).filter(k=>d.uv[k][0]<-.00001 || d.uv[k][1]>1.00001);
    console.log('tiled before',repeat(before),'after',repeat(after));
    if (out) fs.writeFileSync(path.join(out,file+'.json'),
      JSON.stringify([0,2].map(i=>({before:positions(before.cars[i]),after:positions(cars[i])}))));
    for (const [k,v] of Object.entries(after.uv)) {
      if (/_(side|face|led)$/.test(k)) assert(v[0]>=-.0001 && v[1]<=1.0001, 'atlas wrap '+k+' '+v);
    }
    bytesSum+=bytes;
    trisSum+=tris;
    const all=d=>new Set(Object.values(d.layout).flatMap(x=>x.materials??[]));
    const mats=all(after);
    for (const m of all(before)) if (!mats.has(m)) {
      console.error(file+' lost '+m);
      process.exitCode=1;
    }
    for (const [name,previous] of Object.entries(before.layout)) {
      const actual=after.layout[name];
      if (Array.isArray(previous)) assert.deepEqual(actual,previous);
      else assert.equal(actual.parent,previous.parent);
    }
    assert.deepEqual(Object.keys(before.layout).sort(),Object.keys(after.layout).sort());
    for (const [id,[w,h]] of Object.entries(sizes)) {
      if (id.includes('side')) assert(w<=4096 && h<=1100);
      else if (id==='led') {
        assert.deepEqual([w,h],before.sizes[id]); // pre-existing long route display
        assert(w<=4096 && w*h<=2048**2);
      } else assert(w<=2048 && h<=2048);
    }
    assert(bytes<=first.bytes*1.5 && tris<=first.tris*1.5);
    assert(bytes<=before.bytes*1.5 && tris<=before.tris*1.5);
    for (const [i,car] of cars.entries()) {
      const {slots,width,height,tip}=car;
      console.log(i,slots,'materials',car.faces.length,'triangles',{width,height,tip});
      const widest=car.faces.find(f=>[f.p,f.q,f.r].some(v=>Math.abs(v.x)===width));
      console.log('outermost',widest.mat,widest.p.toArray(),'before',before.cars[i].width);
      assert(slots<=30 && width<1.45); // body 1.385 + handles and tilted lens
      assert(Math.abs(height-before.cars[i].height)<.002);
      if (i!==1) {
        assert(Math.abs(tip-10.575)<.002);
        frontEnd(car,art);
      }
      sides+=sideCheck(car,i!==1);
    }
  }
  console.log('total',{bytesSum,trisSum,sides});
}

compare(...process.argv.slice(2)).catch(e=>{ console.error(e); process.exitCode=1; });
