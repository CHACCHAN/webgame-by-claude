// The roof which cuts across the feet of the four aerials of 91003.
// Run from frontend. Read the delivered body, including quantisation. To
// repeat the parameter fit use --sweep with the pre-fit GLB at 97a582cc.
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const fromClient = createRequire(resolve('package.json'));
const { NodeIO } = fromClient('@gltf-transform/core');
const { ALL_EXTENSIONS } = fromClient('@gltf-transform/extensions');
const { MeshoptDecoder } = fromClient('meshoptimizer');
const cameras = require('./cameras.json');

// Pixels on the roof silhouette in the aligned comparison crops
// (two output pixels per pixel measured in cameras.py). At the left the
// silhouette is at the shoulder. The last points lie over the cab brow.
// Use a single central point in each to cancel the residual height error
// of the whole brow. Report the uncorrected error as well.
const views = [
  {name: 'wide', datum: 9, samples: [[478,260],[500,250],[517,243],[546,230],[578,217],[624,209],
    [697,198],[760,190],[847,186],[925,184],[987,186]]},
  {name: 'narrow', datum: 8, samples: [[386,303],[412,290],[473,282],[535,273],[594,265],[652,261],
    [693,259],[748,253],[843,253],[914,254],[986,256],[1091,260]]},
];

async function skin(file) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
  const model = await io.read(file);
  const node = model.getRoot().listNodes().find(n => n.getName() === 'car0_body');
  const m = node.getWorldMatrix(), points = [], edges = [];
  for (const primitive of node.getMesh().listPrimitives()) {
    if (!['t9_face','t9_roof','t9_alum','t9_side'].includes(primitive.getMaterial().getName())) continue;
    const index = primitive.getIndices().getArray(), position = primitive.getAttribute('POSITION'), cache = new Map();
    function at(i) {
      if (!cache.has(i)) {
        const [x,y,z] = position.getElement(i, []);
        const p = [0,1,2].map(k => x*m[k]+y*m[k+4]+z*m[k+8]+m[k+12]);
        if (p[1] < 3.3) cache.set(i, -1);
        else {
          const t = Math.max(0, Math.min(1,(p[1]-3.42)/(3.635-3.42)));
          p.push((p[0]/1.215)**2*t*t*(3-2*t));
          cache.set(i, points.push(p)-1);
        }
      }
      return cache.get(i);
    }
    for (let i=0; i<index.length; i+=3) {
      const p = [at(index[i]),at(index[i+1]),at(index[i+2])];
      for (let j=0; j<3; j++) {
        const a=p[j], b=p[(j+1)%3];
        if (a !== -1 && b !== -1 && Math.max(points[a][2], points[b][2]) > 1) edges.push([a,b]);
      }
    }
  }
  assert(edges.length > 100);
  const gear = model.getRoot().listNodes().find(n => n.getName() === 'car0_gear');
  const transform = gear.getWorldMatrix(), feet = [];
  for (const part of gear.getMesh().listPrimitives()) {
    const mat = part.getMaterial().getName();
    if (!['tmr_ac','tg_dark'].includes(mat)) continue;
    const position = part.getAttribute('POSITION');
    for (let i=0; i<position.getCount(); i++) {
      const [x,y,z] = position.getElement(i, []);
      const p = [0,1,2].map(k => x*transform[k]+y*transform[k+4]+z*transform[k+8]+transform[k+12]);
      if (p[2]>3 && p[1]>3.6) feet.push([...p,mat]);
    }
  }
  return {points,edges,feet};
}

const rms = series => Math.sqrt(series.reduce((s,x) => s+x*x,0)/series.length);
function camera(name) {
  const {size:[w,h],lens,axes,shift,eye} = cameras['90000-'+name];
  const f = lens*w/36, cx = w*(.5-shift[0]), cy = h/2+w*shift[1];
  return (x,y,z) => {
    const [u,v,d] = axes.map(([i,j,k]) => i*(x-eye[0])+j*(y-eye[1])+k*(z-eye[2]));
    return [cx+f*u/d,cy+f*v/d];
  };
}
function errors({points,edges}, {name,samples,datum}, mm) {
  const project = camera(name);
  const projected = points.map(([x,y,z,a]) => project(x,y-.001*mm*a,z));
  // Perspective maps each straight edge to a straight segment. Whichever
  // is highest at this column is what blocks the foot of the antenna.
  const diff = samples.map(([u,v]) => {
    let top = Infinity;
    for (const [a,b] of edges) {
      const [x,y] = projected[a], [p,q] = projected[b];
      if (p === x || (u-x)*(u-p)>0) continue;
      top = Math.min(top, y+(u-x)/(p-x)*(q-y));
    }
    assert(Number.isFinite(top));
    return top-v;
  });
  return {name,mm,offset:diff[datum],raw:rms(diff),shape:rms(diff.map(d => d-diff[datum])),diff};
}

const fmt = x => x.toFixed(2);
function plates(mesh) {
  // Read the upper edges, not the antenna tips. The darker rear plate
  // is visible only at its left edge. In the wide view a bolt is just
  // visible above the roof and much of the white ring is hidden.
  for (const [name, target, mat, x, y, z, least] of [
    ['narrow',230,'tg_dark',-.092,3.790,7.018, 19],
    ['narrow',257,'tg_dark',-.092,3.805,3.718, 1],
    ['narrow',275,'tmr_ac',-.730,3.708,5.362, 3],
    ['wide',257,'tmr_ac',-.822,3.708,5.270, -3],
  ]) {
    const pt = mesh.feet.find(([a,b,c,m]) => mat === m && Math.hypot(a-x,b-y,c-z)<.002);
    assert(pt, name+' missing plate at '+[x,y,z]);
    const project = camera(name);
    const [u,v] = project(...pt);
    const gap = errors(mesh,{name,samples:[[u,v]],datum:0},0).offset;
    const datum = errors(mesh,views.find(view => view.name === name),0).offset;
    const height = correction => {
      let lo = 3.5, hi = 4;
      for (let i=0; i<20; i++) {
        const mid = (lo+hi)/2;
        if (project(x,mid,z)[1] > target+correction) lo=mid;
        else hi=mid;
      }
      return Math.round(lo*1000);
    };
    console.log(name,'plate',z,'height raw/adjusted (mm)',height(0),height(datum),
      'offset/visible (px)',fmt(v-target),fmt(gap));
    assert(gap>least && Math.abs(v-target)<8.5, name+' visibility at '+z);
  }
}
function report({name,mm,offset,raw,shape,diff}) {
  console.log(name,mm,'mm, offset / RMS / relative RMS (px):',fmt(offset),fmt(raw),fmt(shape),'residuals',diff.map(fmt).join(' '));
}
(async () => {
  const file = process.argv.slice(2).find(s => !s.startsWith('--')) || 'public/models/trains/tobu90000.glb';
  const mesh = await skin(resolve(file)), sweep = process.argv.includes('--sweep');
  for (const view of views) {
    const original = errors(mesh,view,0);
    report(original);
    if (!sweep) {
      assert(original.shape < 4 && original.raw < 9, '91003 roof line '+view.name);
      continue;
    }
    const results = Array.from({length:101}, (_,mm) => errors(mesh,view,mm));
    report(results.sort((a,b) => a.shape-b.shape)[0]);
    report(errors(mesh,view,55));
  }
  if (!sweep) plates(mesh);
})().catch(e => {console.error(e);process.exitCode=1;});
