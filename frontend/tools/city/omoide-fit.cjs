// In frontend, run node tools/city/omoide-fit.cjs. Give it a
// city-look.cjs log as argv[2] to measure the rendered views too.
// The three 800 x 600 pictures stay with their photographer.
// See docs/realism/omoide.md for their dates and which corners we used.
const { readFileSync } = require('node:fs');
const rad = Math.PI / 180;
const cases = {
  cross: {
    prior: [-980,693,152,10,635,34.3], sigma: [7,7,6,4,85,0.32],
    marks: [
      [-945.46,55.32,730.2,199,105],
      [-952.84,55.32,729.05,292,81],
      [-952.84,46.88,729.05,287,191],
      [-952.25,53.14,745.5,398,152],
      [-944.68,37.46,729.49,152,348],
      [-954.11,37.46,725.23,261,334],
      [-971.3,38.24,741.79,657,347],
      [-955.47,36.04,731.55,356,387],
      [-957,32.83,733.15,376,437],
      [-954.17,32.59,730.53,329,438],
    ],
  },
  entry: {
    prior: [-956.16,726.01,171,8,600,34.2], sigma: [0.48,0.85,5,6,80,0.24],
    marks: [
      [-954.35,36.46,731.1,285,130],
      [-954.35,35.73,731.1,286,207],
      [-956.9,36.46,731.93,539,125],
      [-956.9,35.73,731.93,545,201],
      [-954.17,32.59,730.53,251,535],
      [-957,32.825,733.15,630,503],
      [-955.59,37.06,731.74,427,56],
    ],
  },
  front: {
    prior: [-964.44,814,22,7,520,37.94], sigma: [1.4,2.5,8,4,85,0.3],
    marks: [
      [-963.32,39.91,806.26,195,146],
      [-963.32,39.13,806.26,197,207],
      [-960.74,39.91,807.18,359,106],
      [-960.74,39.13,807.18,360,175],
      [-959.18,39.91,807.72,504,99],
      [-959.18,39.13,807.72,504,170],
      [-959.18,36.05,807.72,504,524],
    ],
  },
};

// Parameters are east, south, azimuth from north, inclination (degrees),
// focal length (pixels) and elevation (m). Each mark is X,Y,Z,u,v.
function residual([x,z,az,tilt,f,y], [X,Y,Z,u,v]) {
  const a = az*rad, b = tilt*rad, dx = X-x, h = Y-y, dz = Z-z;
  const along = dx*Math.sin(a)-dz*Math.cos(a), right = dx*Math.cos(a)+dz*Math.sin(a);
  const depth = along*Math.cos(b)+h*Math.sin(b), up = h*Math.cos(b)-along*Math.sin(b);
  return [400+f*right/depth-u, 300-f*up/depth-v];
}

const dot = (a,b) => a.reduce((t,x,i) => t+x*b[i],0);
const round = x => +x.toFixed(3);
function fit({prior,sigma,marks}) {
  // The rows from the camera prior carry 10 pixels per stated deviation.
  function errors(p) {
    return [...marks.flatMap(m => residual(p,m)), ...p.map((x,i) => (x-prior[i])*10/sigma[i])];
  }
  let p = prior.slice();
  for (let j = 0; j < 18; j++) {
    const e = errors(p);
    const g = p.map((_,k) => {
      const q = p.slice();
      q[k] += 1e-4;
      return errors(q).map((v,i) => (v-e[i])*1e4);
    });
    // One Gauss–Newton step in six unknowns.
    const n = g.map(v => [...g.map(y => dot(v,y)), -dot(e,v)]);
    for (let k = 0; k < 6; k++) {
      const pivot = n[k][k];
      if (!(pivot > 1e-8)) throw Error('Undefined camera');
      n[k] = n[k].map(v => v/pivot);
      for (let t = 0; t < 6; t++) if (t !== k) {
        const r = n[t][k];
        n[t] = n[t].map((v,i) => v-n[k][i]*r);
      }
    }
    p = p.map((v,i) => v+n[i][6]);
  }
  const [x,z,a,b,f,y] = p;
  const from = [round(x),String(round(y)),round(z)];
  const at = [round(x+50*Math.sin(a*rad)),String(round(y+50*Math.tan(b*rad))),round(z-50*Math.cos(a*rad))];
  return { from, at, fov: round(2*Math.atan(300/f)/rad), p };
}

function frame({view,size,fov}, [x,y,z,u,v]) {
  const d = [x-view[12],y-view[13],z-view[14]];
  const along = -dot(d,view.slice(8,11)), right = dot(d,view), up = dot(d,view.slice(4,7));
  const f = 300/Math.tan(fov*rad*0.5), k = size[1]/600;
  return [(400+f*right/along-u)*k,(300-f*up/along-v)*k];
}

const statistics = e => ({
  rms: round(Math.hypot(...e)/Math.sqrt(e.length)),
  max: round(Math.max(...e.map(Math.abs))),
});
function report(views, file = process.argv[2]) {
  const records = file ? readFileSync(file,'utf8').split('\n') : [];
  for (const [label, spec] of Object.entries(views)) {
    const { from, at, fov, p } = fit(spec);
    const fitError = statistics(spec.marks.flatMap(m => residual(p,m)));
    console.log(label, JSON.stringify({p:p.map(round), from, at, fov, fitError}));
    for (const line of records) {
      const row = /^(dawn|night) (\w+) (\{.*\})$/.exec(line);
      if (!row || row[2] !== label) continue;
      const cam = JSON.parse(row[3]);
      console.log(row[1],label,statistics(spec.marks.flatMap(m => frame(cam,m))));
    }
  }
}

if (require.main === module) report(cases);
module.exports = { report };
