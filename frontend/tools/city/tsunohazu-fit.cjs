// Compare marks from 柳通り (800×600) and the wall by 角筈ガード
// (1214×971) against an actual city-look camera. Same usable vertical
// field, wider sides in the game. No photographs are read or copied.
// Add --ramp to a passage capture log for the new level at the foot
// of the wall. The four tops and the upper wall are still at the same
// measured height as in the original (closed passage) check.
const { readFileSync } = require('node:fs');
const views = require('../../../docs/realism/views/tsunohazu.json');

const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const round=x=>+x.toFixed(2);
function projected({view,size,fov},[x,y,z,u,v],w,h) {
  const p=[x-view[12],y-view[13],z-view[14]];
  const scale=h/(2*Math.tan(fov*Math.PI/360)*-dot(p,view.slice(8,11)));
  const dx=w/2+scale*dot(p,view)-u, dy=h/2-scale*dot(p,view.slice(4,7))-v;
  return [dx*size[1]/h,dy*size[1]/h];
}

const wall=(u,h,d)=>[-937.42+(2.36*u-15.79*d)/Math.hypot(2.36,15.79),
  h,742.31+(15.79*u+2.36*d)/Math.hypot(2.36,15.79)];
// All reference pairs are measured by hand. The guard photograph has
// four fence posts below the upper net. The axis of the last post is
// not the concrete corner. Their coordinates are in metres on the
// straight stretch ending at (-916.71, 838.37).
const post=i=>{
  const l=Math.hypot(0.30,5.11), u=0.292+0.921*i;
  return [-917.01+(0.30*u-5.11*0.066)/l,
    36.19+0.01*u/l+1.727-0.075*i,833.26+(5.11*u+0.30*0.066)/l];
};
const checks={
  // Ladder stiles, then the two visible corners of the rain cap.
  // Frosted metal, cables and a parked motorcycle obscure the foot.
  festoons: {w:800,h:600,marks:[
    [...wall(1.697,35.09737,0.081),161,286],
    [...wall(2.209,35.09737,0.081),205,280],
    [...wall(2.332,35.13818,0.087),214,294],
    [...wall(3.775,35.13818,0.087),308,305],
  ]},
  // Foot of the wall, top of the concrete, line of the top rail,
  // and the lower fence from the near to the far end.
  steel: {w:1214,h:971,marks:[
    [-916.71,36.20,838.37,450,695],
    [-916.71,38.394,838.37,451,356],
    [-916.71,39.015,838.37,451,258],
    [...post(1),132,434], [...post(2),249,453],
    [...post(3),330,462], [...post(4),394,478],
  ]},
};

const file=process.argv[2];
const ramp=process.argv.includes('--ramp');
for (const [name,{w,h,marks}] of Object.entries(checks)) {
  if (ramp && name !== 'steel') continue;
  if (ramp) marks[0][1] = 35.03 + .061 * (73.60 - 70.37);
  if (!views.find(([label])=>label===name)) throw Error('Missing view '+name);
  if (!file) {
    console.log(name,'reference size',w,h,'marks',marks.length);
    continue;
  }
  const records=readFileSync(file,'utf8').split('\n').filter(line=>new RegExp('^(night|dawn) '+name+' ').test(line));
  if (records.length!==2) throw Error('Need both hours of '+name);
  for (const record of records) {
    const c=JSON.parse(record.slice(record.indexOf('{')));
    const errors=marks.flatMap(m=>projected(c,m,w,h));
    console.log(name,c.hour,'rms',round(Math.hypot(...errors)/Math.sqrt(errors.length)),
      'max',round(Math.max(...errors.map(Math.abs))),'offsets',errors.map(round));
  }
}
