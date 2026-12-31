// Run from frontend with node ../tools/blender/fitdata/tobu-early-face/check.cjs before-dir after-dir stock-dir [measurements-dir] [filename].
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
let Vector3, Matrix4, Triangle, Ray, Box3;


async function read(io, file, current=false) {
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
        if (current && mat.endsWith('_cab_glass')) {
          assert.equal(prim.getMaterial().getAlphaMode(), 'BLEND');
          assert.equal(prim.getMaterial().getDoubleSided(), false);
          assert(Math.abs(prim.getMaterial().getBaseColorFactor()[3]-(mat.startsWith('tb_') ? .385 : .59)) < .001);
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
          // Solid swatches in tobu35_paint, first UV of the face.
          // The 50000 saves only the lower half. glTF v runs down.
          let lining = false, stripe;
          if (current && mat.endsWith('_face') && tex) {
            const [u,v] = tex.getElement(ix.getScalar(i),[]);
            if (mat==='tb_face' && Math.max(p.z,q.z,r.z)>9.39 && Math.min(p.y,q.y,r.y)<1.85) {
              stripe=v<.5?'enamel':Math.abs(16*u-1.5)<.02?'front':Math.abs(16*u-2.5)<.02?'claret':'other';
            }
            const t = mat==='tb_face' ? 1 : 2;
            lining = Math.abs(16*(1-v)-1.5*t)<.02 &&
              [4.5,5.5,7.5].some(x=>Math.abs(16*u-x)<.02);
          }
          faces.push({ p, q, r, mat, lining, stripe });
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
// Local to each cab. The saved side positions are queried directly even
// on car2, which is turned around by the root node.
function model(file) {
  const old = file.startsWith('tobu3'), tj = file.includes('-tj');
  return {
    old, extension: tj ? .13 : 0, hw: old || file.includes('isesaki') ? 1.385 : 1.4,
    initial: old ? [[.825,1.435,.196,.116], [1.065,1.435,.2,.14]]
      : [[.80,1.335,.14,.11,true], [1.02,1.335,.16,.11]],
    proposed: old ? [file.includes('isesaki') ? [.824,1.455,.089,.089,true] : [.824,1.455,.12,.095],
                      [1.055,1.455,.13,.087]]
      : [[.846,1.331,.095,.095,true], [1.066,1.331,.128,.071]],
  };
}

function lamps(front, config, revised) {
  // Same 15 mm lift and local basis as TrainModel.measureLenses.
  const pairs = revised ? config.proposed : config.initial;
  let rays=0, clearance=Infinity, clipped=0;
  const target=[];
  for (const s of [-1,1]) for (const [lamp,[x,y,w,h,round]] of pairs.entries()) {
    const u = s*x;
    const { face, depth } = front(u,y);
    assert(depth > 9.45);
    const exposed = face.mat.endsWith('_cab_glass');
    const behind = front(u,y,f=>f.mat.endsWith('_cab_glass'));
    target.push([u,y,face.mat,behind.face?.mat,+(1000*(depth-behind.depth)).toFixed(1)]);
    if (revised) {
      assert(exposed,'lamp cover '+[u,y,face.mat]);
      assert(behind.face.mat.endsWith(lamp ? '_tail' : '_head'), 'lamp target '+target.at(-1));
      assert(depth-behind.depth>.009 && depth-behind.depth<.079,'lamp well depth');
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
  const report = {rays,clipped,mm:+(clearance*1000).toFixed(3), target};
  if (revised && clearance <= 0) process.exitCode=1;
  return report;
}

// Rectangles lying wholly inside the physical panes, including the
// through-door window. Oblique rays also run beyond the rubber below.
function windows(old) {
  return old ? [
    [-1.218,-.546,2.077,3.245],[-.166,.166,2.078,2.862],[.546,1.218,2.077,3.245],
  ] : [
    [-1.174,-.722,2.144,3.246],[-.487,1.158,2.144,3.246],
  ];
}

function glazings(car, config) {
  const glass = car.faces.filter(f => f.mat.endsWith('_cab_glass'));
  const depth = probe(glass,'z',1,-1.3,1.3,1.7,3.55);
  const exterior = f=>normal(f).z>0;
  let samples=0, nearest=Infinity, farthest=0;
  for (const [left,right,lo,hi] of windows(config.old)) {
    for (let j=0; j<149; ++j) {
      const y=lo+(hi-lo)*(j+.55)/149;
      for (let i=0; i<193; ++i) {
        const x=left+(right-left)*(i+.37)/193;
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
  if (nearest<.011 || farthest>.0175) process.exitCode=1;
}

function oblique(car, config) {
  let rays=0, holes=0;
  // Probe the edge of every window, the full frame, the reveal and
  // painted body. Exclude the interior and fittings behind the glass.
  const {old,extension}=config;
  const skin=car.faces.filter(f =>
    /_(cab_glass|face|sill|jamb|black|chrome|frame|rubber|roof)$/.test(f.mat) &&
    Math.min(f.p.z,f.q.z,f.r.z)>9.335+extension && Math.max(f.p.y,f.q.y,f.r.y)>1.65);
  for (const [sx,sy] of [[0,0],[.8,0],[-.8,0],[0,.54],[0,-.54]]) {
    const shift=v=>new Vector3(v.x-sx*(v.z-10),v.y-sy*(v.z-10),v.z);
    const test=probe(skin.map(f=>({p:shift(f.p),q:shift(f.q),r:shift(f.r),mat:f.mat})),
      'z',1,-2.,2.,1.50,3.95);
    function across(x,y,dx,dy) {
      const z=old ? 9.789-.029*x*x : 9.789-.059*x*x-.014*Math.max(y-2,0)+extension;
      const p=shift({x,y,z});
      for (let j=-62;j<=62;++j) {
        const w=j*.00083+.000037;
        const r=test(p.x+w*dx,p.y+w*dy);
        if (r.depth<z-.091) {
          if (holes<4) console.log('seal gap',{sx,sy,x,y,w,hit:r.face?.mat,depth:r.depth,z});
          holes++;
        }
        rays++;
      }
    }
    for (const [left,right,lo,hi] of windows(old)) {
      for (let i=0;i<283;++i) {
        const t=(i+.17)/283, y=lo+(hi-lo)*t, x=left+(right-left)*t;
        across(left-.032,y,1,0);
        across(right+.032,y,1,0);
        across(x,lo-.037,0,1);
        across(x,hi+.061,0,1);
      }
    }
  }
  console.log('seals',{rays,holes});
  if (holes) process.exitCode=1;
}

function sideCheck(car, driving, config) {
  let total=0, holes=0;
  const {hw, extension, old}=config;
  for (const s of [-1,1]) {
    const side=probe(car.faces,'x',s,-9.7,9.7,.99,3.38);
    const limit=driving?9.355+extension:9.683;
    for (let z=-9.68117;z<limit;z+=.00483) for (let y=1.01523;y<3.335;y+=.00617) {
      const h=side(z,y);
      if (h.depth<hw-.049) {
        if (holes<3) console.log('side gap',[s,z,y,h.depth,h.face?.mat]);
        holes++;
      }
      total++;
    }
    const pitch=old?4.82:4.835;
    // Use the painted glass on the exposed face. The frame's dimensions
    // include polished metal and rubber, which do not light the saloon.
    function aperture(z, inset, limits) {
      const heights = [];
      for (let k=0; k<=2320; ++k) {
        const y=1.85+k*.0005;
        const hit=side(z,y);
        if (hit.face?.mat.endsWith('_side') && Math.abs(hit.depth-hw+inset)<.0015) heights.push(y);
      }
      assert(heights.length > 1250, 'saloon glass '+z);
      const measured = [heights[0],heights.at(-1)];
      for (let i=0; i<2; ++i) assert(Math.abs(measured[i]-limits[i])<.0015,
        'aperture '+[s,z,...measured]);
      return measured;
    }
    const bay = [-pitch,0,pitch].map(z=>aperture(z-.35,.023,old?[1.949,2.94]:[1.931,2.889]));
    const leaves = [-1.5,-.5,.5,1.5].map(k=>aperture(k*pitch-.335,.042,old?[1.978,2.842]:[1.951,2.842]));
    if (s===1) console.log('glass mm', [bay,leaves].map(values=>
      [Math.round(1000*Math.min(...values.flat())), Math.round(1000*Math.max(...values.flat()))]));
    for (const z of [-1.5,-.5,.5,1.5].map(i=>i*pitch)) for (const k of [-1,1]) {
      assert(Math.abs(side(z+k*.335,2.633).depth-hw+.042)<.002);
      assert(Math.abs(side(z+k*.708,2.58).depth-hw)<.003);
    }
    if (driving) {
      const crew=side(8.903+extension,2.419);
      assert(crew.face.mat.endsWith('_cab_glass') && Math.abs(crew.depth-hw+.033)<.002);
    }
  }
  console.log('sides',{total,holes});
  if (holes) process.exitCode=1;
  return total;
}

// A flat ceiling or floor spanning the full width is visible outside
// the cab at the rolled corners. Test the wall, doors and desk from
// both axes. Include edge samples so a long chord cannot cut the turn.
function insideCab(car) {
  const outside=car.faces.filter(f=>!f.lining);
  const front=probe(outside,'z',1,-1.46,1.46,.99,3.49);
  const sides=[-1,1].map(s=>probe(outside,'x',s,8.3,10.1,.99,3.49));
  let n=0, minX=Infinity, minZ=Infinity, first;
  function verify(p) {
    const x=Math.abs(p.x);
    if (x<1.15 || p.z<8.3 || p.y<1 || p.y>3.48) return;
    const dx=sides[Number(p.x>0)](p.z,p.y).depth-x;
    const dz=front(p.x,p.y).depth-p.z;
    if (!first && Math.min(dx,dz)<.004) first={xyz:p.toArray(),dx,dz};
    minX=Math.min(dx,minX);
    minZ=Math.min(dz,minZ);
    n++;
  }
  for (const f of car.faces) if (f.lining) {
    for (const [a,b] of [[f.p,f.q],[f.q,f.r],[f.r,f.p]])
      for (let i=0;i<8;++i) verify(a.clone().lerp(b,i/8));
  }
  console.log('cabin', {n, minX, minZ});
  assert(n>150 && minX>.004 && minZ>.004, 'cabin outside '+JSON.stringify(first));
}

function partition(car, {old, extension}) {
  // The 1 mm colour layers used behind the glazing originally collapsed
  // to a shared plane. Probe the clear parts between the vertical bars.
  const z=(old?8.59:8.64+extension)-.068;
  const boards=car.faces.filter(f=>f.mat.endsWith('_face') &&
    [f.p,f.q,f.r].every(v=>v.z>=z-.003 && v.z<=z+.095));
  const ray=new Ray(new Vector3(),new Vector3(0,0,-1)), hit=new Vector3();
  let count=0, min=Infinity, bad=0;
  const door = old ? 0 : -.895;
  const fixed = old ? -.848 : -.036, scale = old ? 1 : .74;
  for (const layers of [1,2,3]) for (let i=0; i<28; ++i) for (let j=0;j<19;++j) {
    const sample=i<14 ? .6113+i*.0091 : .832+(i-14)*.0157;
    const x=layers===3 ? door-.1151+i*.0075 : layers===2 ? fixed+scale*(.848-sample) : sample;
    ray.origin.set(x,2.2487+j*.02183,z+.12);
    const at=[];
    for (const f of boards)
      if (ray.intersectTriangle(f.p,f.q,f.r,false,hit)) at.push(hit.z-z);
    at.sort((a,b)=>a-b);
    for (let k=1;k<at.length;++k) min=Math.min(min,at[k]-at[k-1]);
    // The driver sits against a solid wall. One extra finished panel
    // behind the fixed window, plus a steel backing for the passage door.
    if (at.length!==layers) bad++;
    count++;
  }
  // Check the volume between the inner door and the escape hatch.
  // The fixed controls and the seat must be clear of that corridor.
  const volume = (x0,x1,y0,y1,d0,d1) => {
    const box=new Box3(new Vector3(x0,y0,d0),new Vector3(x1,y1,d1));
    return car.faces.filter(f=>box.intersectsTriangle(new Triangle(f.p,f.q,f.r))).length;
  };
  const passage = volume(old ? -.329 : -1.199, old ? .329 : -.671, 1.216,2.902,z+.097,9.443+extension);
  const controls = volume(.646,.883,2.05,2.168,9.069+extension,9.185+extension);
  console.log('partition', {count,bad,min,passage,controls});
  assert(!bad && min>.009, 'partition layers');
  assert(!passage && controls>0, 'missing controls or blocked passage');
}

// The upper and lower 30000 bands change level near the cab. Count
// layers on either side, then compare the colour against each sloping
// boundary, leaving 1.5 mm tolerance for the quantized break line.
function cabStripe(car) {
  const ray=new Ray(), hit=new Vector3();
  let n=0, missing=0, overlap=0, wrong=0, checked=0, min=Infinity;
  for (const hand of [-1,1]) {
    const faces=car.faces.filter(f=>f.stripe && [f.p,f.q,f.r].some(v=>v.x*hand>1.375));
    ray.direction.set(-hand,0,0);
    for (const [lo,hi,base,top,aft,fore] of [
      [1.294,1.641,.165,.012,'enamel','front'], [1.661,1.843,.224,.133,'claret','enamel']
    ]) {
      for (let y=lo+.00167;y<hi-.001;y+=.002) for (let z=9.39143;z<9.629;z+=.002) {
        ray.origin.set(3*hand,y,z);
        const delta=z-9.39-base-(top-base)*(y-lo)/(hi-lo);
        let count=0, first=0;
        for (const f of faces) {
          if (!ray.intersectTriangle(f.p,f.q,f.r,false,hit) || hand*hit.x<1.375) continue;
          if (count++) min=Math.min(min,Math.abs(first-hit.x));
          else first=hit.x;
          if (Math.abs(delta)>.0015) {
            checked++;
            if (f.stripe!==(delta<0?aft:fore)) wrong++;
          }
        }
        if (!count) missing++;
        if (count>1) overlap++;
        n++;
      }
    }
  }
  console.log('stripe', {n,missing,overlap,wrong,checked,min});
  assert(checked>59000 && !missing && !overlap && !wrong,'cab stripe');
}

function frontEnd(car, config) {
  if (config.old) cabStripe(car);
  insideCab(car);
  partition(car,config);
  const test=probe(car.faces,'z',1,-1.44,1.44,.16,3.644);
  console.log('current lenses',lamps(test,config,false),'aligned lenses',lamps(test,config,true));
  glazings(car,config);
  let rays=0, holes=0, hits=0;
  for (let x=-1.30847;x<1.308;x+=.0021) for (let y=1.12349;y<3.327;y+=.00183) {
    const h=test(x,y);
    if (h.depth < 9.49+config.extension) {
      if (holes<4) console.log('front gap',{x,y,depth:h.depth,material:h.face?.mat});
      holes++;
    }
    if (h.face?.mat.endsWith('_under')) hits++;
    rays++;
  }
  console.log('front',{rays,holes,hits});
  if (holes || hits) process.exitCode=1;
  oblique(car,config);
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
  ({ Vector3,Matrix4,Triangle,Ray,Box3 }=await import(pathToFileURL(three).href));
  await MeshoptDecoder.ready;
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  let bytesSum=0,trisSum=0,sides=0;
  const files=['tobu30000.glb','tobu30000-isesaki.glb','tobu50000.glb','tobu50000-isesaki.glb','tobu50000-tj.glb'];
  if (filter) assert(files.includes(filter));
  if (out) fs.mkdirSync(out,{recursive:true});
  for (const file of files) {
    if (filter && file!==filter) continue;
    const config=model(file);
    const before=await read(io,path.join(a,file)),after=await read(io,path.join(b,file),true);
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
      if (/_(side|face|led|decal)$/.test(k) && (v[0]<-.0001 || v[1]>1.0001)) {
        console.error('atlas wrap',k,v);
        process.exitCode=1;
      }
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
    if (bytes>first.bytes*1.5 || tris>first.tris*1.5) {
      console.error(file, "over budget", {bytes, tris, base:[first.bytes,first.tris]});
      process.exitCode=1;
    }
    assert(bytes<=before.bytes*1.5 && tris<=before.tris*1.5);
    for (const [i,car] of cars.entries()) {
      const {slots,width,height,tip}=car;
      console.log(i,slots,'materials',car.faces.length,'triangles',{width,height,tip});
      const widest=car.faces.find(f=>[f.p,f.q,f.r].some(v=>Math.abs(v.x)===width));
      console.log('outermost',widest.mat,widest.p.toArray(),'before',before.cars[i].width);
      assert(slots<=30 && width<config.hw+.06);
      assert(Math.abs(height-before.cars[i].height)<.002);
      if (i!==1) {
        assert(Math.abs(tip-10.10-config.extension)<.002);
        frontEnd(car,config);
      }
      sides+=sideCheck(car,i!==1,config);
    }
  }
  console.log('total',{bytesSum,trisSum,sides});
}

compare(...process.argv.slice(2)).catch(e=>{ console.error(e); process.exitCode=1; });
