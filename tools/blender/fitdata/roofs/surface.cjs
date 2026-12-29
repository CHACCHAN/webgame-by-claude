// Orthographic rays down through the delivered roof. Positions are already
// dequantised in the car frame, including the rotation of the rear cab.
// Look at triangle winding, not the exported (possibly smoothed) normals.
const assert = require('node:assert/strict');
const scale = 250, width = 600, height = 4800; // 4 mm, x ±1.2 m, z ±9.6 m
const x0 = -1.2 + .53/scale, z0 = -9.6 + .43/scale; // avoid the seam axes

// In the compressed model, two neighbouring panels must split a common
// longitudinal edge at the same stations. Looking straight down on a grid
// would miss subpixel cracks produced by the rasteriser at a T-junction.
function unmatchedEdges(points, indices) {
  const lines = new Map();
  for (let i=0; i<indices.length; i+=3) for (let j=0; j<3; j++) {
    const a = indices[i+j]*3, b = indices[i+(j+1)%3]*3;
    const x = points[a], y = points[a+1];
    if (y < 3.78 || Math.abs(x) > .965 || Math.abs(points[b]-x) > 1e-5 || Math.abs(points[b+1]-y) > 1e-5) continue;
    const u = points[a+2], v = points[b+2];
    if (Math.abs(u-v) < .002) continue;
    const key = Math.round(x*1e5)*1000000+Math.round(y*1e5);
    if (!lines.has(key)) lines.set(key, { x, y, stops: new Set(), edges: [] });
    const line = lines.get(key);
    line.stops.add(u).add(v);
    if (Math.abs(u-v) > .050) line.edges.push([Math.min(u,v), Math.max(u,v)]);
  }
  const bad = [];
  for (const { x, y, stops, edges } of lines.values()) {
    for (const z of stops) if (edges.some(([a,b]) => a+.002 < z && z < b-.002)) bad.push([x,y,z]);
  }
  return bad;
}

function roofScan({ radius, centres = [], along, across, wireFloor } = {}) {
  const joins = [];
  const top = new Float32Array(width*height);
  const facing = new Int8Array(top.length);
  // Check the two directions of mesh on the inside of the circular guard.
  // At the rim the ends are supposed to bed into the metal. Omit the
  // radius to check just the coverage and winding (e.g. a punched sheet).
  const half = radius ? Math.floor(.60*radius*scale) : 0;
  const fans = radius ? centres.map(z => ({
    middle: Math.round((z-z0)*scale),
    along: new Float32Array(4*half*half), across: new Float32Array(4*half*half),
  })) : [];

  function add(points, indices, material) {
    if (material.endsWith('_ac') || material === 'er_light')
      joins.push(...unmatchedEdges(points, indices));
    const wire = radius && material === along ? 'along' : radius && material === across ? 'across' : null;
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
          // Other parts below the mesh can share its material.
          if (!wire || d > 0 || h < (wireFloor ? wireFloor(x+u) : 3.90)) continue;
          for (const fan of fans) {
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
    if (joins.length) faults.push(joins.length+' T-junctions, first at '+joins[0].map(v => v.toFixed(5)));
    let minimum = Infinity;
    function location(k) {
      return [k%width/scale+x0, Math.floor(k/width)/scale+z0].map(a => a.toFixed(5)).join(', ');
    }
    if (missing >= 0) faults.push('open roof at ' + location(missing));
    if (reverse) faults.push(reverse + ' rays hit a back face, first at ' + location(facing.indexOf(-1)));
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
  // Nearest vertical ray to the requested point in the local car frame.
  // Use an integer number of grid steps between neighbouring queries.
  function heightAt(x, z) {
    const col = Math.round((x-x0)*scale), row = Math.round((z-z0)*scale);
    assert(col >= 0 && col < width && row >= 0 && row < height, 'outside roof scan');
    return top[row*width+col];
  }
  return { add, check, heightAt, step: 1/scale };
}

// Compare each material on each carriage in world coordinates. The optimizer
// can weld or split vertices, so require bidirectional coverage instead of
// identical indices. Only the roof work band is allowed to change.
function match(source, target) {
  let worst = 0;
  const key = (x, y, z) => (x*2048+y)*32768+z;
  for (const [name, points] of source) {
    assert(target.has(name), name);
    const cells = new Map();
    for (const p of target.get(name)) {
      const k = key(...p.map(x => Math.floor(x*200)));
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(p);
    }
    for (const [x,y,z] of points) {
      const a = Math.floor(x*200), b = Math.floor(y*200), c = Math.floor(z*200);
      let best = Infinity;
      for (let i = a-1; i <= a+1; i++) for (let j = b-1; j <= b+1; j++) {
        for (let k = c-1; k <= c+1; k++) {
          const bucket = cells.get(key(i,j,k));
          if (!bucket) continue;
          for (const [u,v,w] of bucket) best = Math.min(best, (x-u)**2+(y-v)**2+(z-w)**2);
        }
      }
      assert(best < .003**2, name + ' near ' + [x,y,z] + ' error ' + Math.sqrt(best));
      worst = Math.max(best, worst);
    }
  }
  return Math.sqrt(worst);
}

module.exports = { match, roofScan };
