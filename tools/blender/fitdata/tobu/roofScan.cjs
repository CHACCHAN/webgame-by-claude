// Orthographic rays down through the delivered roof. Positions are already
// dequantised in the car frame, including the rotation of the rear cab.
// Look at triangle winding, not the exported (possibly smoothed) normals.
const assert = require('node:assert/strict');
const scale = 250, width = 600, height = 4800; // 4 mm, x ±1.2 m, z ±9.6 m
const x0 = -1.2 + .53/scale, z0 = -9.6 + .43/scale; // avoid the seam axes

module.exports = function roofScan(series, centres) {
  const top = new Float32Array(width*height);
  const facing = new Int8Array(top.length);
  // Check the two directions of mesh on the inside of the circular guard.
  // At the rim the ends are supposed to bed into the metal. The 30000 has
  // a punched sheet instead of wires.
  const radius = { 50000: .355, 80000: .410, 90000: .604 }[series];
  const half = radius ? Math.floor(.60*radius*scale) : 0;
  const fans = radius ? centres.map(z => ({
    middle: Math.round((z-z0)*scale),
    along: new Float32Array(4*half*half), across: new Float32Array(4*half*half),
  })) : [];

  function add(points, indices, material) {
    const wire = material === 'tu_body' ? 'along' : material === 'tg_dark' ? 'across' : null;
    for (let i=0; i<indices.length; i+=3) {
      const a=indices[i]*3, b=indices[i+1]*3, c=indices[i+2]*3;
      const x=points[a], y=points[a+1], z=points[a+2];
      if (Math.max(y, points[b+1], points[c+1]) < 3.3) continue;
      const dx=points[b]-x, dz=points[b+2]-z, ex=points[c]-x, ez=points[c+2]-z;
      const d = dx*ez - ex*dz;
      if (Math.abs(d) < 1e-10) continue;
      const l=Math.max(0, Math.ceil((Math.min(x, points[b], points[c])-x0)*scale));
      const r=Math.min(width-1, Math.floor((Math.max(x, points[b], points[c])-x0)*scale));
      const t=Math.max(0, Math.ceil((Math.min(z, points[b+2], points[c+2])-z0)*scale));
      const end=Math.min(height-1, Math.floor((Math.max(z, points[b+2], points[c+2])-z0)*scale));
      for (let row=t; row<=end; row++) {
        const v = row/scale+z0-z;
        for (let col=l; col<=r; col++) {
          const u = col/scale+x0-x;
          const p = (u*ez-v*ex)/d, q = (v*dx-u*dz)/d;
          if (p<0 || q<0 || p+q>1) continue;
          const h = y + p*(points[b+1]-y) + q*(points[c+1]-y);
          if (h < 3.30) continue;
          const k = row*width + col;
          if (h > top[k]) {
            top[k] = h;
            facing[k] = d < 0 ? 1 : -1;
          }
          if (!wire || d > 0 || h < 3.90) continue;
          for (const fan of fans) {
            // 51001 has a separate carrier below the centre wire.
            if (series === '50000' && Math.abs(row - fan.middle) <= 4) continue;
            const j = row - fan.middle + half, offset = col - width/2 + half;
            if (j<0 || j>=2*half || offset<0 || offset>=2*half) continue;
            const index = j*2*half + offset;
            fan[wire][index] = Math.max(fan[wire][index], h);
          }
        }
      }
    }
  }

  function check(label) {
    const missing = facing.indexOf(0);
    let reverse = 0;
    for (const dir of facing) if (dir<0) reverse++;
    const faults = [];
    let minimum = Infinity;
    if (missing >= 0) faults.push('open roof at ' + [missing%width/scale+x0, Math.floor(missing/width)/scale+z0]);
    if (reverse) faults.push(reverse + ' rays hit a back face');
    for (const [i, { along, across }] of fans.entries()) {
      let gap = Infinity, count = 0;
      for (let j=0; j<along.length; j++) if (along[j] && across[j]) {
        gap = Math.min(gap, across[j]-along[j]);
        count++;
      }
      if (count < 100 || gap < .001) faults.push('guard ' + i + ' minimum separation in mm ' + (1000*gap).toFixed(3) + ' on ' + count + ' samples');
      minimum = Math.min(minimum, gap);
    }
    assert.equal(faults.length, 0, label + ' / ' + faults.join(', '));
    return minimum;
  }
  return { add, check };
};
