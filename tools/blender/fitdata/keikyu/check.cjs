// Run from frontend with node ../tools/blender/fitdata/keikyu/check.cjs before-dir after-dir stock-dir [measurements-dir].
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


async function read(io, file, revised=false) {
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
          assert(Math.abs(prim.getMaterial().getBaseColorFactor()[3]-.369) < .001);
        }
        const tex=prim.getAttribute('TEXCOORD_0');
        if (tex) {
          const range=uv[mat]??=[Infinity,-Infinity];
          // Adjacent primitives can share a single accessor containing tiled UVs.
          for (let j=0; j<ix.getCount();++j) {
            const [u,v]=tex.getElement(ix.getScalar(j),[]);
            range[0]=Math.min(range[0],u,v);
            range[1]=Math.max(range[1],u,v);
          }
        }
        if (revised && mat==='kb_side_cab') {
          // The plaque has its own upright UVs. Its U coordinate must
          // increase to the right when either side is seen from outside.
          let badges=0;
          for (let i=0;i<ix.getCount();++i) {
            const j=ix.getScalar(i);
            const v=new Vector3().fromArray(pos.getElement(j,[])).applyMatrix4(matrix);
            if (Math.abs(v.z-4.55)>.081 || Math.abs(v.y-2.804)>.090) continue;
            const [u,t]=tex.getElement(j,[]);
            const r=v.z-4.55;
            assert((u-17.256/17.70)*Math.sign(v.x)*r<0,'mirrored access sign');
            assert((t-(1-(2.632-.95)/2.43))*(v.y-2.804)<0,'inverted access sign');
            badges++;
          }
          assert.equal(badges,12,'both access signs');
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
function lamps(front, revised) {
  // Same 15 mm offset and basis as TrainModel.measureLenses / Object3D.lookAt.
  // Sweep the real disc where round, not a horizontal screen-space rectangle.
  const pairs = revised
    ? [[1.100, 3.201, .166, .113], [.833,1.354,.170,.120]]
    : [[1.085, 3.16, .10, .10, true], [.844,1.39,.17,.12]];
  let rays = 0, clearance = Infinity, clipped = 0;
  for (const s of [-1, 1]) for (const [lamp, [x,y,w,h,round,count=1,gap=0]] of pairs.entries()) {
    for (let i=0; i<count; ++i) {
      const u = s*(x+i*gap);
      const { face, depth } = front(u,y);
      assert(depth > 8.15);
      assert(face.mat.endsWith('_cab_glass'),'exposed lamp at '+[u,y,face.mat]);
      if (revised) {
        for (const dy of lamp ? [-.028,.028] : [0]) {
          const o = front(u,y+dy), h = front(u,y+dy,f=>f.mat.endsWith('_cab_glass'));
          assert.equal(h.face.mat,lamp ? 'kb_tail' : 'kb_lamp');
          assert(o.depth-h.depth>.014 && o.depth-h.depth<.033,'lamp well depth '+(o.depth-h.depth));
        }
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


function panes(car) {
  const glass=car.faces.filter(f=>f.mat==='kb_cab_glass');
  const depth=probe(glass,'z',1,-1.4,1.4,1.20,3.57);
  const exterior=f=>normal(f).z>0;
  for (const [lo,hi,l,r,mm] of [
    [2.075,3.30,-1.156,-.544,13],[2.064,3.30,-.414,1.232,13],
    [1.304,1.404,.738,1.076,6],[1.304,1.404,-1.076,-.738,6]
  ]) {
    let nearest=Infinity,farthest=0,samples=0;
    for (let j=0; j<149; ++j) {
      const y=lo+.006+(hi-lo-.012)*(j+.55)/149;
      for (let i=0; i<193; ++i) {
        const x=l+.006+(r-l-.012)*(i+.37)/193;
        const a=depth(x,y), b=depth(x,y,exterior), thickness=1000*(a.depth-b.depth);
        assert(a.face && exterior(a.face) && b.face && !exterior(b.face), 'glass winding '+[x,y]);
        assert(thickness>0,'inside-out pane at '+[x,y]);
        samples++;
        nearest=Math.min(nearest,thickness);
        farthest=Math.max(farthest,thickness);
      }
    }
    console.log('glazing',{l,samples,mm,nearest,farthest});
    if (nearest<mm-.7 || farthest>mm+.7) process.exitCode=1;
  }
}

// Test directly across the decoded glass rim, plus two steep slopes
// and from above and below. Glass edge faces are identified by their
// mixed front/back orientation (same x,y but on the two sheets).
function edgeCheck(car) {
  const skin=car.faces.filter(f=>
    /^kb_(cab_glass|letter|bellows|under|red|face|frame)$/.test(f.mat) &&
    Math.min(f.p.z,f.q.z,f.r.z)>8.03 && Math.max(f.p.y,f.q.y,f.r.y)>1.15);
  const exterior=new Map(), xy=v=>v.x+','+v.y;
  for (const f of skin) if (f.mat==='kb_cab_glass') {
    for (const v of [f.p,f.q,f.r]) {
      const k=xy(v);
      if (!exterior.has(k) || exterior.get(k).z<v.z) exterior.set(k,v);
    }
  }
  const edges=[];
  for (const f of skin) {
    if (f.mat!=='kb_cab_glass') continue;
    const v=[f.p,f.q,f.r];
    for (let i=0;i<3;++i) {
      const a=v[i],b=v[(i+1)%3],c=v[(i+2)%3];
      if (a.x===b.x && a.y===b.y && Math.abs(a.z-b.z)>.003 && Math.max(a.z,b.z)>8.1) {
        const p=a.z>b.z?a:b;
        // The two triangles of a wall have opposite edges. Keep
        // just the one which brings the other front vertex.
        if (exterior.get(xy(c)).z===c.z) edges.push([p,c]);
        break;
      }
    }
  }
  assert(edges.length>100,'missing rim strips '+edges.length);
  let rays=0,holes=0;
  for (const [sx,sy] of [[0,0],[1.1,0],[-1.1,0],[0,.7],[0,-.7]]) {
    const shift=v=>new Vector3(v.x-sx*(v.z-8.5),v.y-sy*(v.z-8.5),v.z);
    const test=probe(skin.map(f=>({p:shift(f.p),q:shift(f.q),r:shift(f.r),mat:f.mat})),
      'z',1,-2.,2.,.9,3.99);
    for (const [a,b] of edges) {
      const p=shift(a),q=shift(b),dx=q.y-p.y, dy=p.x-q.x, span=Math.hypot(dx,dy);
      if (span<.0001) continue;
      const n=Math.ceil(span/.0037);
      for (let i=0;i<n;++i) {
        const t=(i+.21)/n,x=p.x-dy*t,y=p.y+dx*t,z=p.z+(q.z-p.z)*t;
        for (let j=-42;j<=42;++j) {
          const w=(j+.18)*.00029/span;
          const r=test(x+dx*w,y+dy*w);
          if (r.depth<z-.063) {
            if (holes<4) console.log('seal gap',{sx,sy,x,y,w,hit:r.face?.mat,depth:r.depth,z});
            holes++;
          }
          rays++;
        }
      }
    }
  }
  console.log('seals',{rims:edges.length,rays,holes});
  if (holes) process.exitCode=1;
}

function sideCheck(car, driving) {
  let total=0, holes=0;
  for (const s of [-1,1]) {
    const serial=car.faces.filter(f=>f.mat==='kb_sill').flatMap(f=>[f.p,f.q,f.r])
      .filter(v=>v.x*s>1.414 && v.y>1.20 && v.y<1.35 && Math.abs(Math.abs(v.z)-2.70)<.37);
    assert(serial.length>40,'missing car number');
    assert(serial.every(v=>v.z*s>0),'number below the wrong bay');
    const side=probe(car.faces,'x',s,-8.7,8.7,.99,3.38);
    const limit=driving?8.118:8.672;
    for (let z=-8.672117;z<limit;z+=.00483) for (let y=1.01523;y<3.335;y+=.00617) {
      const h=side(z,y);
      if (h.depth<1.332) {
        if (holes<3) console.log('side gap',[s,z,y,h.depth,h.face?.mat]);
        holes++;
      }
      total++;
    }
    for (const z of [-5.405,0,5.405]) for (const k of [-1,1]) {
      assert(Math.abs(side(z+k*.335,2.58).depth-1.380)<.002);
      assert(Math.abs(side(z+k*.708,2.58).depth-1.415)<.002);
    }
    if (driving) {
      for (const [z,x] of [[7.711,1.374],[6.945,1.405]]) {
        const crew=side(z,2.53);
        assert(crew.face.mat==='kb_cab_glass' && Math.abs(crew.depth-x)<.002);
      }
    }
  }
  console.log('sides',{total,holes});
  if (holes) process.exitCode=1;
  return total;
}

// The vent counters exist in the cover itself. Do not mistake the
// black paint or the wiper gear seen behind them for a missing hole.
function covers(car) {
  const plate=probe(car.faces.filter(f=>f.mat==='kb_face'),'z',1,.09,1.26,1.69,2.035);
  let samples=0;
  for (const [dy,expected] of [[.128,4],[.0385,7],[-.0385,7],[-.128,4]]) {
    for (const jitter of [-.005,-.002,0,.002,.005]) {
      let width=0;
      const spans=[];
      for (let x=.101617;x<1.255;x+=.000417) {
        const {depth}=plate(x,1.873+dy+jitter);
        if (depth<8.35) width+=.000417;
        else if (width) {
          spans.push(width);
          width=0;
        }
        ++samples;
      }
      assert.equal(width,0,'unclosed vent');
      assert.equal(spans.length,expected,'moulded 1000 '+dy+' '+spans.join(' '));
      assert(spans.every(w=>w>.04 && w<.202),'vent width '+spans.join(' '));
    }
  }
  const skirt=probe(car.faces.filter(f=>f.mat==='kb_skirt'),'z',1,-1.3,1.3,.2,.96);
  let low=Infinity,high=0,apron=0,open=0;
  for (let u=-.93823;u<.94;u+=.0032) {
    const x=Math.abs(u);
    // Up the clear, rolled lower lip below each flush hatch.
    const y=.238;
    const h=skirt(u,y),inside=skirt(u,y,f=>normal(f).z>0);
    assert(h.face && inside.face && normal(h.face).z>0,'skirt winding');
    const mm=1000*(h.depth-inside.depth);
    low=Math.min(low,mm); high=Math.max(high,mm);
    apron++;
    if (x<.619) for (let v=.456;v<.941;v+=.0043) {
      assert(!skirt(u,v).face,'blocked tight-lock aperture');
      open++;
    }
  }
  console.log('vents and skirt',{samples,apron,low,high,open});
  assert(low>8.1 && high<9.9);
}

function frontEnd(car) {
  const test=probe(car.faces,'z',1,-1.44,1.44,.16,3.644);
  console.log('current lenses',lamps(test,false),'aligned lenses',lamps(test,true));
  let rays=0, holes=0;
  for (let x=-1.3347;x<1.335;x+=.0021) for (let y=1.09349;y<3.335;y+=.00183) {
    const h=test(x,y);
    if (h.depth < 8.12) {
      if (holes<4) console.log('front gap',{x,y,depth:h.depth,material:h.face?.mat});
      holes++;
    }
    rays++;
  }
  console.log('front',{rays,holes});
  covers(car);
  panes(car);
  edgeCheck(car);
  if (holes) process.exitCode=1;
}

// Old painted fiducials in body_n1000.paint_face and LEDS at 3efc3496.
// Their depth is read from the decoded triangles, never from the new car.
function original(car) {
  const skin=probe(car.faces.filter(f=>f.mat==='kb_face'),'z',1,-1.42,1.42,.95,3.60);
  const rolls=car.faces.filter(f=>f.mat==='kb_led').flatMap(f=>[f.p,f.q,f.r]).filter(v=>v.z>8);
  const out={};
  function at(key,x,y) {
    const h=skin(x,y === .985 ? .986 : y);
    assert(h.depth>8,'old fiducial '+key);
    out[key]=[x,y,h.depth];
  }
  at('brow',0,3.44);
  at('edge',0,3.41);
  at('leafMid',-.455,2.05);
  at('leafMark',-.455,1.67);
  at('leafFoot',-.455,1.20);
  at('hingeTop',-1.285,2.05);
  at('hingeFoot',-1.285,1.20);
  for (const [name,x] of [['glass',-.500],['pane',-.405]]) {
    at(name+'Top',x,3.41);
    at(name+'Bottom',x,2.075);
  }
  for (const s of [-1,1]) {
    const k=s===-1?'R':'L';
    at('bandBase'+k,s*1.32,1.67);
    at('outside'+k,s*1.13,1.39);
    at('notchTop'+k,s*.34,1.165);
    at('notchEnd'+k,s*.34,.985);
  }
  for (const [name,x,w,h] of [['duty',-.725,.35,.205],['type',-.185,.29,.205],['route',.505,.67,.21]]) {
    for (const i of [-1,1]) {
      const sample=rolls.find(v=>Math.hypot(x+i*w/2-v.x,3.20-i*h/2-v.y)<.001);
      assert(sample,'old roller '+name);
      out[name+(i===-1?'A':'B')]=sample.toArray();
    }
  }
  return out;
}

function positions(car) {
  const result={};
  for (const f of car.faces) for (const v of [f.p,f.q,f.r]) {
    if (v.z<7.981 || v.y<.1 || v.y>3.8) continue;
    const bucket=result[f.mat]??=new Set();
    bucket.add(JSON.stringify(v.toArray()));
  }
  return Object.fromEntries(Object.entries(result).map(([m,pts])=>[m,[...pts].map(p=>JSON.parse(p))]));
}

// Keep the vehicle-frame checks from silently passing with the rear
// car's electrical apparatus reversed. Stations are measured looking at
// the sea side in gear.py, with the centre pivot as zero on each car.
function runningGear(car, i) {
  const motor=i!==1, sign=i===2?-1:1;
  const candidates=car.faces.filter(f=>/^(uf_|bg_|cp_|rf_)/.test(f.mat));
  function extent(name, test, expected, tolerance=.0012, axis='z') {
    let lo=Infinity,hi=-Infinity;
    for (const f of candidates) for (const v of [f.p,f.q,f.r]) if (test(f.mat,v)) {
      lo=Math.min(lo,v[axis]);
      hi=Math.max(hi,v[axis]);
    }
    console.log('extent',name,lo,hi);
    assert(Math.max(Math.abs(lo-expected[0]),Math.abs(hi-expected[1]))<tolerance,name+' '+[lo,hi]);
  }
  extent('cooler',(m,v)=>m==='rf_ac' && v.y>3.83 && Math.abs(v.z)<2.60 && Math.abs(v.x)<.20,
    [-2.45,1.05],.002);
  if (motor) {
    extent('long loop',(m,v)=>m==='rf_insul' && v.y>3.91 && v.z>5.5,[5.719,7.201]);
    extent('short loop',(m,v)=>m==='rf_insul' && v.y>3.91 && v.z<4.5,[2.751,3.375]);
  } else {
    for (const d of [-1,1]) {
      extent('shoes '+d,(m,v)=>m==='rf_dark' && v.y>4.998 && v.z*d>5.5,
        [5.97*d-.132,5.97*d+.132],.002);
      extent('shoe height '+d,(m,v)=>m==='rf_dark' && v.y>4.98 && v.z*d>5.5 && Math.abs(v.x)<.56,
        [4.986,5.000],.001,'y');
    }
  }
  // Four axles per car. The flanges run below the rail head, the outer
  // portion clears it. Test local radii and both sides separately.
  let treadVertices=0, maxOffset=0;
  for (const x of [-1,1]) for (const z of [-7.05,-4.95,4.95,7.05]) {
    let root=Infinity,top=-Infinity,maxR=0,n=0;
    for (const f of candidates) {
      if (f.mat!=='bg_tread') continue;
      for (const v of [f.p,f.q,f.r]) {
        if (v.x*x<.65 || Math.abs(v.z-z)>.5) continue;
        const r=Math.hypot(v.z-z,v.y-.43);
        assert(r>.422 && r<.461);
        root=Math.min(root,v.y);
        top=Math.max(top,v.y);
        maxR=Math.max(maxR,r);
        n++;
      }
    }
    assert(n>50, 'wheel missing');
    maxOffset=Math.max(maxOffset,Math.abs(.459-maxR),Math.abs(.43-(top+root)/2));
    treadVertices+=n;
  }
  assert(maxOffset<.001,'wheel radius/height '+maxOffset);
  console.log('treads',{treadVertices,maxOffset});
  // The ribbed boots, the spindle heads, the lower pivot and the
  // narrow gap between adjusters should survive packing on all 24 units.
  let brakes=0, relief=Infinity, maxBrakeError=0;
  for (const x of [-1,1]) for (const pivot of [-6,6]) {
    const side=probe(candidates.filter(f=>f.mat.startsWith('bg_')), 'x',x,pivot-.52,pivot+.52,.25,.27);
    for (const d of [-1,1]) {
      const at=t=>side(pivot+d*t,.2583);
      // The 76 mm gap at the centre keeps an opening up to the drive.
      assert(at(.032).depth<.55,'brake centre occluded');
      for (const [t,outside,mat] of [
        [.052,.761+.033*Math.cos(Math.PI/6),'bg_wheel'], [.115,.761+.023*Math.cos(Math.PI/6),'bg_wheel'],
        [.219,.843,'bg_dark'], [.493,.822,'bg_wheel']
      ]) {
        const hit=at(t);
        assert.equal(hit.face?.mat,mat,'brake detail at '+[i,pivot,x,d,t]);
        assert(x*normal(hit.face).x>.99,'inverted actuator');
        maxBrakeError=Math.max(maxBrakeError,Math.abs(hit.depth-outside));
      }
      const ribs=[.317,.332,.347,.362,.376].map(t=>{
        const hit=at(t);
        assert.equal(hit.face?.mat,'bg_rubber','missing dust boot');
        assert(x*normal(hit.face).x>0,'backwards rib');
        return hit.depth;
      });
      for (let k=1; k<ribs.length; ++k) {
        const step=(ribs[k-1]-ribs[k])*(k%2?1:-1);
        relief=Math.min(relief,step);
      }
      ++brakes;
    }
  }
  console.log('brake gear',{brakes,relief,maxBrakeError});
  assert.equal(brakes,8);
  assert(relief>.006 && maxBrakeError<.0018);
  // Count both layers of the screen over each inlet, with a separate
  // ray through the centre of every aperture. The SIV has a divider.
  let rods=0, cells=0;
  function screen(s, z0, z1, y0, y1, cols, rows, bodyX, depth) {
    const mesh=probe(candidates,'x',s,-2,2,y0,y1);
    const dx=(z1-z0)/cols, dy=(y1-y0)/rows;
    const wire=motor?'bg_dark':'uf_steel', back=motor?'bg_rubber':'uf_dark';
    const hidden=z=>!motor && Math.abs(z-(z0+z1)/2)<.012;
    function sample(z,y,offset,mat) {
      const hit=mesh(sign*z,y);
      assert.equal(hit.face?.mat,mat,'screen '+[i,s,z,y]);
      assert(normal(hit.face).x*s>.99,'screen normal '+[i,s,z,y]);
      assert(Math.abs(hit.depth-bodyX-offset)<.0015,'screen depth '+[hit.depth,bodyX,offset]);
    }
    for (let k=1; k<cols; k++) {
      const z=z0+dx*k;
      if (!hidden(z)) { sample(z,y0+dy*.5,depth-.002,wire); rods++; }
    }
    for (let k=1; k<rows; k++) {
      sample(z0+dx*.5,y0+dy*k,depth-.006,wire);
      rods++;
    }
    for (let j=0; j<cols; j++) {
      const z=z0+dx*(j+.5);
      if (!hidden(z)) for (let k=0; k<rows; k++) {
        sample(z,y0+dy*(k+.5),.003,back);
        cells++;
      }
    }
  }
  if (motor) for (const s of [-1,1]) screen(s,-.753,-.302,.415,.793,28,24,1.219,.043);
  else for (const a of [.373,1.087]) screen(-1,a+.024,a+.654,.506,.846,37,20,1.218,.05);
  console.log('inlet screens',{rods,cells});
  // Detect the outside face of each case halfway up the box. Exclude
  // small leads, apparatus further inboard and all roof and side parts.
  const side=probe(candidates,'x',sign,-4.4,4.4,.5,.7);
  const runs=[];
  let inside=false;
  for (let k=-4380; k<=4380; ++k) {
    const z=(k+.23)/1000;
    const hit=side(sign*z,.5623).depth>1.085;
    if (inside!==hit) {
      runs.push(z-.0005);
      inside=hit;
    }
  }
  const edges=motor ? [871,830,818,774,762,712,701,686,651,434,417,390,377,340,334,321]
                    : [864,831,821,779,748,731,655,520,514,477,466,421,347,334];
  const actual=runs.map(t=>+t.toFixed(4));
  console.log('sea side',actual);
  assert.equal(runs.length,edges.length,'wrong number of case edges');
  const deviations=edges.map((px,j)=>Math.abs((600-px)*12/778-runs[j]));
  const rms=Math.sqrt(deviations.reduce((s,v)=>s+v*v,0)/edges.length);
  console.log('case edges',edges.length,'RMS mm',rms*1000,'max mm',Math.max(...deviations)*1000);
  assert(Math.max(...deviations)<.012,'case position');
  const other=probe(candidates,'x',-sign,-4.4,4.4,.5,.7);
  if (motor) {
    for (const z of [-3.097,-2.705,-2.265,-1.927]) {
      assert.equal(other(sign*z,.581).face?.mat,'bg_frame','missing SL-22');
    }
  } else {
    for (const z of [.573,1.373]) assert(other(z,.587).depth>1.2,'SIV');
    assert.equal(side(-.395,.518).face?.mat,'uf_light','missing battery box');
  }
}

async function compare(a,b,stock,out) {
  const three=path.join(path.dirname(lib.resolve('three')),'three.module.js');
  ({ Vector3,Matrix4,Triangle,Ray }=await import(pathToFileURL(three).href));
  await MeshoptDecoder.ready;
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  let bytesSum=0,trisSum=0,sides=0;
  if (out) fs.mkdirSync(out,{ recursive:true });
  const file='keikyu1000.glb';
  {
    const before=await read(io,path.join(a,file)),after=await read(io,path.join(b,file),true);
    const { bytes,tris,cars,sizes }=after;
    const first=await read(io,path.join(stock,file));
    console.log(file, 'bytes',bytes,'ratios',bytes/before.bytes,bytes/first.bytes,
      'triangles',tris,'ratios',tris/before.tris,tris/first.tris);
    console.log('textures',sizes);
    const repeat=d=>Object.keys(d.uv).filter(k=>d.uv[k][0]<-.00001 || d.uv[k][1]>1.00001);
    console.log('tiled before',repeat(before),'after',repeat(after));
    if (out) fs.writeFileSync(path.join(out,file+'.json'),
      JSON.stringify([0,2].map(i=>({before:original(before.cars[i]),after:positions(cars[i])}))));
    for (const [k,v] of Object.entries(after.uv)) {
      console.log(k,v);
      if (/_(side_cab|side_middle|led)$/.test(k)) assert(v[0]>=-.0001 && v[1]<=1.0001, 'atlas wrap '+k+' '+v);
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
      else assert(w<=2048 && h<=2048);
    }
    assert(bytes<=first.bytes*1.5 && tris<=first.tris*1.5);
    assert(bytes<=before.bytes*1.5 && tris<=before.tris*1.5);
    for (const [i,car] of cars.entries()) {
      const {slots,width,height,tip}=car;
      console.log(i,slots,'materials',car.faces.length,'triangles',{width,height,tip});
      const widest=car.faces.find(f=>[f.p,f.q,f.r].some(v=>Math.abs(v.x)===width));
      console.log('outermost',widest.mat,widest.p.toArray(),'before',before.cars[i].width);
      assert(slots<=30 && width<1.46); // body 1.415 plus grab rails
      assert(Math.abs(height-before.cars[i].height)<.002);
      const skin=car.faces.filter(f=>f.mat==='kb_roof');
      const top=skin.reduce((v,f)=>Math.max(v,f.p.y,f.q.y,f.r.y),0);
      console.log('roof skin',top);
      assert(Math.abs(top-3.645)<.001);
      if (i!==1) {
        assert(tip>9 && tip<=9.2);
        frontEnd(car);
      }
      runningGear(car,i);
      sides+=sideCheck(car,i!==1);
    }
  }
  console.log('total',{bytesSum,trisSum,sides});
}

compare(...process.argv.slice(2)).catch(e=>{ console.error(e); process.exitCode=1; });
