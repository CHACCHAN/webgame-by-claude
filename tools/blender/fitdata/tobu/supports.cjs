// The weathered skin in the body node, after quantisation. Do not use
// ribs and seams with the same material in the gear node for this test.
const assert = require('node:assert/strict');

function skinAt(body, x, z) {
  let top = -Infinity;
  for (const [pts, ix] of body) for (let i = 0; i < ix.length; i += 3) {
    const a = 3*ix[i], b = 3*ix[i+1], c = 3*ix[i+2];
    const dx = pts[b]-pts[a], dz = pts[b+2]-pts[a+2], ex = pts[c]-pts[a], ez = pts[c+2]-pts[a+2];
    const det = dx*ez-dz*ex;
    if (Math.abs(det) < 1e-9) continue;
    const u = ((x-pts[a])*ez-(z-pts[a+2])*ex)/det;
    const v = ((z-pts[a+2])*dx-(x-pts[a])*dz)/det;
    if (u >= -1e-5 && v >= -1e-5 && u+v <= 1.00001)
      top = Math.max(top, (1-u-v)*pts[a+1]+u*pts[b+1]+v*pts[c+1]);
  }
  assert(Number.isFinite(top), 'no skin at '+[x,z]);
  return top;
}

function supports(body, gear, series, label) {
  const twin = series === '30000';
  const shaft = twin ? 8.05 : 7.60;
  const pipe = series === '90000' ? -1.125 : -1.07;
  const ac = twin ? 'tr_ac' : 'tmr_ac';
  const depths = [];

  function corners(x, z, w, length, mat = 'rf_metal') {
    for (const u of [x-w,x+w]) for (const v of [z-length,z+length]) {
      const points = gear.filter(([px,,pz,m]) => mat === m && Math.hypot(px-u,pz-v) < .0025);
      assert(points.length, label+' no mount '+[u,v,mat]);
      points.sort((a,b) => a[1]-b[1]);
      const [a,h,b] = points[0], y = skinAt(body, a, b);
      assert(y-h > .001 && y-h < .04 && points.at(-1)[1] > y+.0005,
        label+' footing depth '+[a,y-h,b,mat]);
      depths.push(y-h);
    }
  }
  for (const sign of twin ? [-1,1] : [-1]) {
    const z = u => sign*(shaft+u);
    for (const x of [-.5,.5]) for (const u of [-.70,.40]) corners(x, z(u), .09, .055);
    corners(.73, z(-.40), .08, .05);
    corners(-.68, z(-.95), .07, .07);
    const box = twin ? -.45 : -.62, station = z(twin ? -1.36 : -2.30);
    corners(box, station, .17, .30, ac);
    // Test both hexagonal rings inside the solids, not just their centres.
    // The pipe has a 24 mm radius (inscribed radius over 22 mm).
    const entry = z(twin ? -1.67 : -2.55);
    for (const [x,y,v,atPipe] of [
      [box-.156,skinAt(body,box,station)+.070,station,false],
      [pipe,skinAt(body,pipe,entry)+.045,entry,true],
    ]) {
      const ring = new Set();
      for (const [a,b,c,m] of gear) {
        if (!m.endsWith('_black') || Math.abs(Math.hypot(a-x,b-y,c-v)-.011) > .002) continue;
        assert(atPipe ? Math.hypot(a-x,b-y) < .015 : a > box-.160, label+' exposed cable end');
        ring.add([a,b,c].join(','));
      }
      assert.equal(ring.size, 6, label+' cable at '+[x,y,v]);
    }
    for (const u of [.1,.9]) corners(-.74, z(u), .04, .02);
    for (let i = 0; i < 5; i++) {
      const t = z(-1.75-1.2*i);
      corners(pipe, t, .032, .020);
      const h = skinAt(body, pipe, t);
      for (const s of [-1,1])
        assert(gear.some(([x,y,p,m]) => m === 'rf_metal' && Math.hypot(x-pipe,y-h-.077,p-t-s*.02) < .003),
          label+' clamp over conduit at '+t);
    }
  }
  if (!twin) {
    // Eight vertices around the open end of the tube, below the skin.
    const skinHeight = skinAt(body, pipe, 0)-.060;
    const end = gear.filter(([x,y,z,m]) => m === ac && Math.abs(y-skinHeight) < .003 &&
      Math.abs(Math.hypot(x-pipe,z)-.024) < .002);
    assert.equal(new Set(end.map(([x,,z]) => [x,z].join(','))).size, 8, label+' conduit end');
    assert(end.every(([x,y,z]) => skinAt(body,x,z)-y > .05), label+' exposed conduit end');
  }
  const mm = v => (v*1000).toFixed(2);
  console.log(label.split('/').at(-1), 'roof mounts', depths.length, 'depth (mm)', mm(Math.min(...depths)), mm(Math.max(...depths)));
}

module.exports = { skinAt, supports };
