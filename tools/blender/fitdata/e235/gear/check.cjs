// Decode both models with the same meshopt reader as the cab test.
// All dimensions below are measured from delivered, car-local triangles.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { decoder, read, probe } = require('../check.cjs');

const span = pts => [Math.min(...pts),Math.max(...pts)];
const rms = xs => Math.sqrt(xs.reduce((n,x) => n+x*x,0)/xs.length);
// In both deliveries the lid, box and beam materials can share names
// with the car and trucks. Count their triangles only between the bogies
// or behind them at the non-driving ends. Keep one mask for both models.
function hardware({mat,p,q,r}, motor) {
  if (/^uf_|^eu_/.test(mat)) return true;
  if (mat!=='e_dark' && mat!=='e_frame') return false;
  return [p,q,r].every(v=> Math.abs(v.z)<5.25 ||
    (Math.abs(v.z)>8.42 && Math.abs(v.z)<9.55 && (v.z<0 || motor)));
}

function equipment(faces,side,reference) {
  const sample = probe(faces.filter(f=>hardware(f,reference.motor)),'x',side,-9.7,9.7,.12,.89);
  // At 10 mm in plan and 20 mm in height. Use exactly the same region
  // and depth cutoff on both models, including old cars with missing
  // cabinets. Fraction of overlap with the bounding panels, not IoU of
  // the whole underframe. Do not count far-side gear visible behind it.
  let both = 0, union = 0, missed = 0, extra = 0;
  for (let i=-960; i<960; ++i) for (let j=0; j<37; ++j) {
    const z = i*.01+.005, y = .14+j*.02+.010;
    const expect = reference.boxes.some(([a,b,d]) => a <= z && z <= b && d <= y);
    const found = sample(z,y).depth>.62;
    if (expect || found) ++union;
    if (expect && found) ++both;
    if (expect && !found) ++missed;
    if (!expect && found) ++extra;
  }
  return { both, union, missed, extra };
}

function measure(faces,side,reference) {
  // Get the 1D connected components of the cross sections. Restrict to
  // below the frame and beyond the central members, but include front
  // faces and the support rail of the open trays.
  const pts = [];
  for (const f of faces) {
    if (!hardware(f,reference.motor)) continue;
    const vertices = [f.p,f.q,f.r].filter(p => p.y < .585 && p.x*side > .62);
    if (!vertices.length) continue;
    const [a,b] = span(vertices.map(v=>v.z));
    const low = Math.min(...vertices.map(v=>v.y));
    pts.push([a,b,low]);
  }
  const runs = [];
  for (const [a,b,low] of pts.sort(([a],[b])=>a-b)) {
    const last = runs.at(-1);
    if (!last || a>last[1]+.002) runs.push([a,b,low]);
    else {
      last[1] = Math.max(last[1],b);
      last[2] = Math.min(last[2],low);
    }
  }
  const boxes = [...reference.boxes].sort(([a],[b])=>a-b);
  assert.equal(runs.length,boxes.length, JSON.stringify([runs,boxes]));
  return runs.map((run,i)=>run.map((m,j)=>(m-boxes[i][j])*1000));
}

async function main(oldDir,newDir,gear) {
  const scans = JSON.parse(fs.readFileSync(gear));
  const io = await decoder();
  const errors = [], ac = [];
  const totals = [0,1].map(()=>({both:0,union:0}));
  for (const rapid of [false,true]) {
    const file = rapid?'e235-sobu.glb':'e235.glb';
    const before = await read(io,path.join(oldDir,file));
    const after = await read(io,path.join(newDir,file));
    for (const [i,car] of after.cars.entries()) {
      const prefix = ['tc','m','td'][i]+(rapid?'1':i===1?'88':'30');
      for (const s of ['a','b']) {
        const name = prefix+s, scan = {...scans[name],motor:i===1};
        const results = [before.cars[i],car].map((m,j)=>{
          const {both,union} = equipment(m.faces,scan.side,scan);
          totals[j].both += both;
          totals[j].union += union;
          return (100*both/union).toFixed(2);
        });
        console.log(name,'overlap %',...results);
        const deltas = measure(car.faces,scan.side,scan);
        console.log(name,'edges & bottom, mm',deltas.map(v=>v.map(Math.round).join('/')).join(' '));
        errors.push(...deltas);
        // The silver material also covers the shoulder walkways,
        // antennas and collector fittings. The central upper crown
        // of the unit alone reaches this height between the trucks.
        const hood = car.faces.filter(f=>f.mat==='er_ac').flatMap(f=>[f.p,f.q,f.r])
          .filter(p=>p.y>3.89 && Math.abs(p.z)<5).map(p=>p.z);
        assert(hood.length>10);
        const ends = span(hood);
        ac.push(...ends.map((z,k)=>1000*(z-scan.cooler[k])));
      }
    }
  }
  console.log('total, 12 sides × 71040 samples',totals.map(v=>100*v.both/v.union));
  assert.equal(errors.length,77);
  for (const [label,vs] of [['edges',errors.flatMap(row=>row.slice(0,2))],
                             ['bottom',errors.map(row=>row[2])], ['cooler',ac]]) {
    console.log(label, vs.length, 'mm, RMS',rms(vs),'range',span(vs));
  }
  assert(ac.every(x=>Math.abs(x)<45));
  assert(totals[1].both/totals[1].union>.915);
  assert(errors.every(row=>Math.max(...row.map(Math.abs))<55));
}
main(...process.argv.slice(2)).catch(e=>{ console.error(e); process.exitCode=1; });
