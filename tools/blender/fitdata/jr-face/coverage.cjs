// Orthographic rays from just outside the footprint, cast through both sides
// of the undercarriage. The sightlines deliberately do not coincide with
// those of the offline visibility pass. A 4 mm grid catches even thin pipes.
const assert = require('node:assert/strict');

const trace = process.env.JR_DEPTH === '1';

function picture(faces, side, yaw, rise, y0, y1, limit) {
  const pitch = .004, width = Math.ceil(2*limit/pitch), height = Math.ceil((y1-y0)/pitch);
  const buffer = new Float32Array(width*height);
  buffer.fill(-20);
  const material = trace && new Uint8Array(width*height);
  const names = ['sky'], keys = new Map();
  const map = p => {
    const depth = p.x*side, gap = 1.55-depth;
    return [(p.z + gap*yaw + limit)/pitch-.31, (p.y+rise*gap-y0)/pitch-.45, depth];
  };
  for (const { p, q, r, mat } of faces) {
    const [u,v,d] = map(p), [a,b,c] = map(q), [e,f,g] = map(r);
    const y = Math.ceil(Math.max(0,Math.min(v,b,f))), end = Math.floor(Math.min(height-1,Math.max(v,b,f)));
    if (end<y) continue;
    const start = Math.ceil(Math.max(0,Math.min(u,a,e))), last = Math.floor(Math.min(width-1,Math.max(u,a,e)));
    if (last<start) continue;
    const det = (a-u)*(f-v) - (b-v)*(e-u);
    if (Math.abs(det)<1e-8) continue;
    if (trace && !keys.has(mat)) keys.set(mat, names.push(mat)-1);
    const color = trace && keys.get(mat);
    for (let j=y; j<=end; j++) for (let i=start; i<=last; i++) {
      const t = ((i-u)*(f-v)-(j-v)*(e-u))/det;
      if (t<0 || t>1) continue;
      const r = ((a-u)*(j-v)-(b-v)*(i-u))/det;
      if (r<0 || r+t>1) continue;
      const k = j*width+i;
      const depth = d+t*(c-d)+r*(g-d);
      if (depth > buffer[k]) {
        buffer[k] = depth;
        if (trace) material[k] = color;
      }
    }
  }
  return { buffer, mat:i=>names[material[i]], column:i=>pitch*(i%width)-limit,
    height:i=>pitch*Math.floor(i/width)+y0 };
}

function compare(before, after, views, y0, y1, limit) {
  let covered=0, miss=0, depth=0, over20=0, over60=0;
  for (const side of [-1,1]) for (const [yaw,rise] of views) {
    const args = [side, yaw, rise, y0, y1, limit];
    const left = picture(before.faces,...args), right = picture(after.faces,...args);
    const a = left.buffer, b = right.buffer;
    const transitions = {}, bins = {};
    for (let i=0; i<a.length; i++) {
      if (a[i]===-20 && b[i]===-20) continue;
      covered++;
      if (a[i]===-20 || b[i]===-20) miss++;
      else {
        const delta = Math.abs(a[i]-b[i]);
        if (delta > .004) depth++;
        if (delta > .020) over20++;
        if (delta > .060) {
          over60++;
          if (trace) {
            const pair = left.mat(i)+'→'+right.mat(i)+(a[i]>b[i] ? ' deeper' : ' closer');
            transitions[pair] = (transitions[pair] ?? 0)+1;
            const band = Math.floor(left.height(i)*50)/50+','+Math.floor(left.column(i)*2)/2;
            bins[band] = (bins[band] ?? 0)+1;
          }
        }
      }
    }
    if (trace) {
      const ranked = obj=>Object.entries(obj).sort((a,b)=>b[1]-a[1]).slice(0,10);
      console.log('depth', JSON.stringify({side,yaw,rise,materials:ranked(transitions),bins:ranked(bins)}));
    }
  }
  return { covered, miss, depth, over20, over60, loss:miss/covered, changed:depth/covered };
}

function coverage(before, after) {
  // Keep clear of the new coupler and pilot. At ±27°, the other side
  // of the car can enter the picture up to 1.6 m away in z.
  const bogies = compare(before, after, [[0,0],[0,.128],[0,-.115]], .02,.975,8.96);
  const oblique = compare(before,after,[[.51,.095],[-.51,-.085],[.51,-.085],[-.51,.095]], .02,.975,7.44);
  for (const st of [bogies,oblique]) {
    assert(st.covered > 1e6);
    console.log('undercarriage',JSON.stringify(st));
    assert(st.loss < .001, 'undercarriage silhouette drift');
    assert(st.changed < .04, 'undercarriage depth drift');
  }
  return [bogies,oblique];
}
module.exports = { coverage };

if (require.main === module) {
  const pair = JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'));
  const car = meshes => ({ faces:meshes.flatMap(({vertices,triangles})=>{
    const v = vertices.map(([x,y,z])=>({x,y,z}));
    return triangles.map(([a,b,c,mat])=>({p:v[a],q:v[b],r:v[c],mat}));
  }) });
  for (const k of [0,1,2]) coverage(car(pair[0][k]),car(pair[1][k]));
}
