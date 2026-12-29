// Run from frontend: node ../tools/blender/fitdata/tobu/guard-pixels.cjs GAME_DIR [standard Tobu train GLB]
// Append --coverage after the model path to check for gaps instead.
// Which surface is beneath each isolated dark pixel? Geometry and camera
// only. Grain, JPEG and postprocessing can move apparent edges.
const { readFileSync } = require('node:fs');
const { resolve, basename, dirname } = require('node:path');
const assert = require('node:assert/strict');
const client = require('node:module').createRequire(resolve('package.json'));
const { NodeIO } = client('@gltf-transform/core');
const { ALL_EXTENSIONS } = client('@gltf-transform/extensions');
const { MeshoptDecoder } = client('meshoptimizer');
const three = import(resolve(dirname(client.resolve('three')), 'three.module.js'));
const sharp = client('sharp');

// The leading cab, standard livery. Vertical coordinates are in metres.
// lo and hi select the outer part of the opening away from the viewer.
const wells = {
  tobu30000: {top:4.039, drop:.158, width:.83, centre:-4.16, lo:.235, hi:.305, first:755, radius:.394},
  tobu50000: {top:4.041, drop:.166, width:.90, centre:-1.72, lo:.235, hi:.305, first:570, radius:.382},
  tobu80000: {top:4.056, drop:.261, width:.865, centre:-1.82, lo:.310, hi:.380, first:580},
  tobu90000: {top:4.0993, drop:.238, width:.94, centre:-2.28, lo:.330, hi:.430, first:590, radius:.599},
};

async function guard(path, {centre, radius}) {
  const { Matrix4, Vector3 } = await three;
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
  const tris = [];
  for (const node of (await io.read(path)).getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || !node.getName().startsWith('car0')) continue;
    const world = new Matrix4().fromArray(node.getWorldMatrix());
    for (const part of mesh.listPrimitives()) {
      const p = part.getAttribute('POSITION'), q = [];
      const vertices = Array.from({length: p.getCount()}, (_, i) =>
        new Vector3(...p.getElement(i, q)).applyMatrix4(world));
      const ids = part.getIndices().getArray();
      for (let i = 0; i < ids.length; i += 3) {
        const pts = [vertices[ids[i]], vertices[ids[i+1]], vertices[ids[i+2]]];
        if (!pts.some(v => v.y > 3.80 && Math.abs(v.x)<.65 && Math.abs(v.z-centre)<.85)) continue;
        const range = k => Math.max(...pts.map(v => v[k]))-Math.min(...pts.map(v => v[k]));
        let label = part.getMaterial().getName();
        const cylinder = r => pts.every(v => Math.abs(Math.hypot(v.x,v.z-centre)-r)<.003);
        if (radius && range('y') > .04 && cylinder(radius)) label += '/wall';
        if (radius === .382 && range('y') > .09 && cylinder(.366)) label += '/lower';
        // The 80000 well has a squarer top opening and a round foot.
        if (!radius && range('y') > .04) {
          // A linear taper between the two contours. Include previous
          // one-piece wells to compare the same projected pixel centres.
          const levels = pts.map(v => {
            const dz = v.z-centre, r = Math.hypot(v.x, dz);
            const top = .428*r/(v.x**4+dz**4)**.25;
            const h = 4.052-.261*(v.x*top/r/.865)**2;
            return [0, .5, 1].findIndex(k =>
              Math.abs(r-top*(1-k)-.424*k) < .003 && Math.abs(v.y-h*(1-k)-3.883*k) < .003);
          });
          if (!levels.includes(-1))
            label += levels.includes(0) ? '/wall' : '/lower';
        }
        if (!radius && pts.every(v => Math.abs(v.y-4.056+.261*(v.x/.865)**2)<.006)) {
          if (range('z') < .001 && range('x') < .016) label += '/end';
          if (range('x') < .003 && range('y') > .002 && range('z') > .04) label += '/side';
        }
        tris.push({pts, label});
      }
    }
  }
  return tris;
}

function pixelRay(inv, x, y, ray) {
  const u = (x+.5)/960-1, v = 1-(y+.5)/540;
  ray.origin.set(u,v,-1).applyMatrix4(inv);
  ray.direction.set(u,v,0).applyMatrix4(inv).sub(ray.origin).normalize();
}

function atDeck(ray, top, drop, width, deck) {
  let h = top;
  for (let k = 0; k < 5; k++) {
    ray.at((h-ray.origin.y)/ray.direction.y, deck);
    h = top-drop*(deck.x/width)**2;
  }
}

// A missing chord may only appear through one slot at a particular
// subpixel alignment. Check all pixel centres inside the opening, not
// just the two rectangular bands used for the brightness comparisons.
async function coverage(camera, view, tris, {top, drop, width, centre, radius}) {
  const { Box3, Matrix4, Ray, Vector3 } = await three;
  const matrix = new Matrix4().fromArray(camera.matrix), inv = matrix.clone().invert();
  const ray = new Ray(), hit = new Vector3(), deck = new Vector3();
  const r = (radius ?? .428)-.005;
  const box = new Box3(new Vector3(-r, top-drop*(r/width)**2, centre-r),
                       new Vector3(r, top, centre+r)).applyMatrix4(matrix);
  const low = top-(radius === .394 ? .155 : .173)-.0025;
  // Do not count the body underneath the casing as closing a hole.
  const faces = tris.filter(t => t.pts.every(p => p.y >= low));
  let pixels = 0;
  const misses = [];
  for (let y = Math.floor((1-box.max.y)*540); y < (1-box.min.y)*540; y++) {
    for (let x = Math.floor((1+box.min.x)*960); x < (1+box.max.x)*960; x++) {
      pixelRay(inv, x, y, ray);
      atDeck(ray, top, drop, width, deck);
      const dz = deck.z-centre;
      if (radius ? Math.hypot(deck.x,dz) > r : deck.x**4+dz**4 > r**4) continue;
      pixels++;
      if (!faces.some(t => ray.intersectTriangle(...t.pts, true, hit))) misses.push([x,y]);
    }
  }
  assert(pixels > 2000);
  console.log(view, 'opening pixels', pixels, 'misses', misses.length, misses.slice(0,8));
  return misses.length;
}

async function inspect(base, camera, view, tris) {
  const {data, info} = await sharp(base+'-'+view+'.jpg').removeAlpha().raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width, info.height, info.channels], [1920, 1080, 3]);
  const { Matrix4, Ray, Vector3 } = await three;
  const inv = new Matrix4().fromArray(camera.matrix).invert();
  const ray = new Ray(), hit = new Vector3();
  const luma = i => Math.round(.299*data[3*i]+.587*data[3*i+1]+.114*data[3*i+2]);
  const counts = {};
  let isolated = 0;
  // Same four neighbours and luma thresholds as pinholes.py. Select
  // the near fan in car coordinates to exclude the shoulder vents.
  for (let y = 580; y < 670; y++) for (let x = 890; x < 1030; x++) {
    const i = y*1920+x, c = luma(i);
    const diff = [-1,1,-1920,1920].map(d => luma(i+d)-c);
    if (Math.min(...diff) <= 12 || diff.reduce((a,b)=>a+b) <= 52*4) continue;
    pixelRay(inv, x, y, ray);
    let nearest = Infinity, label, point;
    for (const tri of tris) {
      if (!ray.intersectTriangle(...tri.pts, true, hit)) continue;
      const d = hit.distanceToSquared(ray.origin);
      if (d < nearest) { nearest = d; label = tri.label; point = hit.clone(); }
    }
    if (!point || Math.abs(point.x)>.412 || Math.abs(point.z+1.82)>.442) continue;
    isolated++;
    counts[label] = (counts[label] || 0)+1;
  }
  console.log(view, 'isolated, projected on fan', isolated, counts);
}

// Sample actual pixel centres for each well. Include the dark pixels too.
async function wall(base, camera, view, tris, region, band = view) {
  const { Matrix4, Ray, Vector3 } = await three;
  const {data, info} = await sharp(base+'-'+view+'.jpg').removeAlpha().raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width, info.height, info.channels], [1920, 1080, 3]);
  const inv = new Matrix4().fromArray(camera.matrix).invert();
  const ray = new Ray(), hit = new Vector3(), deck = new Vector3();
  const groups = new Map(), depths = [];
  const {top, drop, width, centre, lo, hi, first} = region;
  for (let y = first; y < first+95; y++) for (let x = 900; x < 1020; x++) {
    pixelRay(inv, x, y, ray);
    atDeck(ray, top, drop, width, deck);
    const across = region.rightOnly ? deck.x : Math.abs(deck.x);
    if (across < (region.minX ?? .055) || across > (region.maxX ?? .192) ||
        deck.z-centre < lo || deck.z-centre > hi) continue;
    let nearest = Infinity, label = 'none', depth;
    for (const tri of tris) {
      if (!ray.intersectTriangle(...tri.pts, true, hit)) continue;
      const d = hit.distanceToSquared(ray.origin);
      if (d < nearest) {
        nearest = d;
        label = tri.label;
        depth = top-drop*(hit.x/width)**2-hit.y;
      }
    }
    if (label.endsWith('/wall') || label.endsWith('/lower')) depths.push(depth*1000);
    if (!groups.has(label)) groups.set(label, []);
    const i = 3*(y*1920+x);
    groups.get(label).push(.299*data[i]+.587*data[i+1]+.114*data[i+2]);
  }
  for (const [label, pixels] of groups) {
    const mean = pixels.reduce((a,b)=>a+b)/pixels.length;
    console.log(band, label, 'pixels', pixels.length, 'mean', mean.toFixed(1));
  }
  if (depths.length)
    console.log(band, 'depths mm', depths.length, Math.min(...depths).toFixed(1), Math.max(...depths).toFixed(1));
  assert(groups.size > 1 && !groups.has('none'));
}

(async () => {
  const model = process.argv[3] || 'public/models/trains/tobu80000.glb';
  const key = basename(model, '.glb');
  const region = wells[key];
  assert(region, 'Use the standard livery for a calibrated fan centre');
  const base = resolve(process.argv[2], key.slice(4), 'edwards-dawn');
  const {id, cameras} = JSON.parse(readFileSync(base+'.json'));
  assert.equal(id, key);
  const tris = await guard(model, region);
  assert(tris.length > 2000);
  if (process.argv.includes('--coverage')) {
    let missed = 0;
    for (const view of ['chase','offset']) missed += await coverage(cameras[view], view, tris, region);
    assert.equal(missed, 0, key+' rays through fan well');
    return;
  }
  for (const view of ['chase','offset']) {
    if (key === 'tobu80000') await inspect(base, cameras[view], view, tris);
    await wall(base, cameras[view], view, tris, region);
    if (key === 'tobu80000') {
      await wall(base, cameras[view], view, tris, {
        ...region, rightOnly: true, minX: .150, maxX: .320, lo: .070, hi: .190,
      }, view+' centre-right');
      await wall(base, cameras[view], view, tris, {
        ...region, minX: .045, maxX: .151, lo: .070, hi: .230,
      }, view+' inner');
    }
    if (key === 'tobu50000') {
      // The bright flange separates two bands of liner on 51001.
      // Keep the lower wall distinct from the guard and the silver lip.
      for (const side of [-1, 1]) {
        const tag = side > 0 ? 'far-inner' : 'near-inner';
        const [lo, hi] = side > 0 ? [.060, .175] : [-.175, -.060];
        await wall(base, cameras[view], view, tris, { ...region, lo, hi }, view+' '+tag);
      }
    }
  }
})();
