// Run from frontend with node ../tools/blender/fitdata/jr-roofs/check.cjs BASELINE_DIR.
// Measure the actual decoded delivery geometry, including the node quantisation transform.
const { realpathSync, statSync } = require('node:fs');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const { match, roofScan } = require('../roofs/surface.cjs');
const fromClient = createRequire(resolve('package.json'));
const { NodeIO } = fromClient('@gltf-transform/core');
const { ALL_EXTENSIONS } = fromClient('@gltf-transform/extensions');
const { MeshoptDecoder } = fromClient('meshoptimizer');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

// Count disconnected depressions in the top of the delivered sheet. A 4 mm grid
// resolves the narrow strips between adjacent holes. The end ribs, bright lid
// and the plates between fields should all be at least 15 mm above the liner.
function openings(scan, centre, direction, unit, x1, x2, low, high, sign) {
  const { heightAt, step } = scan;
  const width = Math.ceil((x2-x1)/step), height = Math.ceil((high-low)/step);
  const data = new Uint8Array((width+2)*(height+2)), stride = width+2;
  for (let i=0; i<width; i++) {
    const x = sign*(x1+step*i);
    const level = unit.top - .008 - unit.drop*(x/unit.half)**2;
    for (let j=0; j<height; j++) {
      const y = heightAt(x, centre+direction*(low+step*j));
      if (level-y < .014) continue;
      assert(level-y < .027, 'missing liner at ' + [x, low+step*j, y]);
      data[(j+1)*stride+i+1] = 1;
    }
  }
  let count = 0;
  const stack = [];
  for (let k=stride+1; k<data.length-stride; k++) {
    if (!data[k]) continue;
    stack.push(k);
    data[k] = 0;
    let size = 0;
    while (stack.length) {
      const p = stack.pop();
      size++;
      for (const q of [p-1,p+1,p-stride,p+stride]) {
        if (data[q]) { stack.push(q); data[q] = 0; }
      }
    }
    assert(size >= 8, 'fragment of a vent, area = ' + size + ' samples');
    count++;
  }
  return count;
}

// A vertical ray can only see the liner directly beneath a hole. Looking
// down and across a row, it can pass beneath the web between two holes.
// Shear the geometry into the frame of each parallel beam so we can reuse
// the 4 mm rasteriser. Keep y unchanged for the depth comparison.
function oblique(unit, centre, direction, window, side) {
  const scan = roofScan(), crown = unit.top - .008;
  const dx = side * .7, dz = direction * 1.25;
  return {
    add(points, indices) {
      const projected = points.slice();
      for (let k = 0; k < points.length; k += 3) {
        const depth = crown - points[k+1];
        projected[k] -= dx * depth;
        projected[k+2] -= dz * depth;
      }
      // Longitudinal joins are checked in the original, unsheared frame.
      scan.add(projected, indices, '');
    },
    check(label) {
      let missed = 0, samples = 0, first;
      // Aim 27 mm under the arched lid. The liner is 21 mm down.
      // Allow for quantisation and rounding to the nearest raster cell.
      // The open fan has its own, much deeper well.
      for (let col = -220; col <= 220; col++) {
        const x = col * scan.step;
        if (window && Math.abs(x) < .45) continue;
        const depth = unit.drop * (x / unit.half)**2 + .027;
        for (let u = .09; u < unit.length/2 - .09; u += scan.step) {
          const z = centre + direction * u;
          samples++;
          if (scan.heightAt(x - dx * depth, z - dz * depth) < crown - depth) {
            first ??= [x, z].map(v => v.toFixed(3));
            missed++;
          }
        }
      }
      assert.equal(missed, 0, label+' side '+side+': '+missed+'/'+samples+' rays through liner, first x,z '+first);
      return samples;
    },
  };
}

const coolers = {
  short: { length: 3.30, half: 1.04, top: 4.0515, drop: .249, low: -.055, vents: 110, shoulder: 312 },
  old: { length: 3.34, half: 1.00, top: 4.086, drop: .267, low: .203, vents: 110, shoulder: 256 },
  long: { length: 4.092, half: 1.07, top: 4.0165, drop: .259, low: .146, vents: 168, shoulder: 130 },
};

function profile(series, car, id, useOblique = process.argv.includes('--oblique')) {
  const motor = car === 1, direction = motor ? 1 : -1;
  const old = series === 'jr209', wide = series === 'e233';
  const long = wide || /-(kinkou|tozai)$/.test(id);
  const window = id === 'e231-sobu' && motor;
  const slots = (id === 'e231-kinkou' && !motor) || (motor && ['e231-tozai', 'e233-keihin'].includes(id)) ||
    (id === 'e233-saikyo' && car === 0);
  const unit = long ? { ...coolers.long, top: wide ? 4.0165 : 4.0515 } :
    window ? { ...coolers.short, low: .037, shoulder: 160 } : old ? coolers.old : coolers.short;
  if (slots) Object.assign(unit, { length: 4.10, low: .033, shoulder: 300 });
  const keiyo = id === 'e233-keiyo';
  const pitch = keiyo ? .125 : wide ? .081 : old ? .070 : .076;
  const crests = keiyo ? [-7.5,-6.5,-5.5,-4.5,-3.5,-2,-1,0,1,2,3.5,4.5,5.5,6.5,7.5] :
    Array.from({length:27}, (_,i) => i-13);
  const centre = direction*(long ? .81 : old ? .40 : motor ? .44 : .46);
  const ends = [centre-unit.length/2, centre+unit.length/2];
  const stations = [], aerials = [], wall = new Map();
  const expected = motor ? [] : keiyo ? [8.86, 5.70] : id === 'e233-saikyo' ? [8.70, 5.63, 4.96, 3.60, ...(car===2?[-6.26]:[])] :
    wide ? [8.70, 5.63] : old ? [8.77] : id === 'e231-kinkou' ? [7.96] : id === 'e231-tozai' ? [4.94] : [8.36];
  let scan;
  let beams = [];
  return {
    surface(positions, indices, mat) {
      if (!scan && useOblique)
        beams = [-1, 1].map(s => oblique(unit, centre, direction, window, s));
      scan ??= roofScan();
      scan.add(positions, indices, mat);
      // The dark liners share the underframe's material on each livery.
      for (const beam of beams) beam.add(positions, indices);
    },
    point(x, y, z, mat) {
      if (old && mat === 'er_ac' && Math.abs(x) > .990 && y > 3.66 && y < 3.78)
        wall.set([x,y,z].join(), [x,y,z]);
      if (mat === 'er_ac' && Math.abs(x) < .003 && Math.abs(y-unit.top+.008) < .003)
        stations.push(z);
      if (!motor && mat === 'er_light' && y > 3.83 && Math.abs(z) > 3.33) aerials.push(z);
    },
    check(file) {
      const label = file+' car'+car;
      for (const z of ends)
        assert(stations.some(u => Math.abs(u-z)<.003), label+' missing AC end '+z);
      for (const z of expected)
        assert(aerials.some(u => Math.abs(u-z)<.003), label+' missing aerial '+z);
      for (const u of aerials)
        assert(expected.some(z => Math.abs(u-z)<.077), label+' unexpected aerial '+u);
      if (beams.length) console.log(label, 'oblique samples', beams.reduce((n, b) => n+b.check(label), 0));
      scan.check(label);
      if (keiyo) {
        const box = scan.heightAt(0, motor ? 7.85 : -8.55);
        assert(Math.abs(box-3.848)<.003, label+' low case '+box);
        if (!motor) {
          for (const x of [-.60,.60]) {
            const tip = scan.heightAt(x,-6.41);
            assert(Math.abs(tip-3.805)<.004, label+' short fitting '+[x,tip]);
          }
          for (const z of [-6.41,5.70,8.74]) {
            for (const i of crests) {
              const x = i*pitch;
              if (z < 0 ? Math.abs(Math.abs(x)-.60) < .12 : x > .29 && x < .76) continue;
              const error = scan.heightAt(x,z) - (3.62-6.29+Math.sqrt(6.29**2-x*x));
              assert(Math.abs(error)<.0025, label+' interrupted bead '+[x,z,error]);
            }
          }
        }
      }
      for (const i of crests) {
        // Count all ribs at two cross sections outside the equipment pads.
        for (const z of [-4.31, 4.31]) {
          const x = i*pitch;
          const h = scan.heightAt(x, z) - (scan.heightAt(x-.029, z)+scan.heightAt(x+.029, z))/2;
          assert(h > .007 && h < .014, label+' rib '+[i,z]+' height '+h);
        }
      }
      for (const z of [-4.31, 4.31]) {
        // Compare four bare valleys on each side with a 6.29 m arc.
        // The samples are on facets, then quantised on both axes.
        const crown = old ? 3.67 : wide ? 3.62 : 3.655;
        for (const side of [-1, 1]) for (const i of keiyo ? [.5, 2.75, 5, 7] : [.5, 4.5, 8.5, 12.5]) {
          const x = i*pitch*side;
          const target = crown-6.29+Math.sqrt(6.29**2-x*x);
          const error = scan.heightAt(x, z)-target;
          assert(Math.abs(error) < .0025, label+' arch '+[x,z]+' error '+error);
        }
      }
      // Pick the half-height of the ramp, independently of the vertex order
      // or the material assigned to a small sliver of the foot.
      const gap = long ? .15 : old ? .23 : .28;
      for (const side of [-1,1]) {
        const end = ends[side === 1 ? 1 : 0];
        for (const i of crests) {
          const x = i*pitch;
          const bare = scan.heightAt(x, end+.067*side);
          let at = .067;
          while (at < gap+.090 && scan.heightAt(x, end+at*side) < bare+.005) at += scan.step;
          assert(Math.abs(at-gap-.036) < .017, label+' rib end '+[side,i]+' at '+at);
        }
      }
      if (old) {
        // AU720A: along each side, two columns on the curved sheet
        // and three staggered rows in the vertical wall. Pick the inner
        // corners of the 6 mm returns to avoid counting the flat edges.
        for (const side of [-1,1]) {
          for (const [a,b,n] of [[.884,.916,21],[.917,.949,20]])
            assert.equal(openings(scan, centre, direction, unit, a, b, -1.605, 1.65, side),
              n, label+' upper side slots '+[side,a]);
          for (const [v, first, count] of [
            [3.678, [-1.535,-.026,.343,1.112], [4,3,8,6]],
            [3.706, [-1.4925,-.0685,.3855,1.0695], [4,3,7,6]],
            [3.734, [-1.535,-.026,.343,1.112], [4,3,8,6]],
          ]) {
            const at = [...wall.values()].filter(([x,y]) =>
              Math.abs(side*x-.994) < .0025 && Math.abs(Math.abs(y-v)-.01) < .003);
            assert.equal(at.length, 4*count.reduce((sum,n) => sum+n), label+' side row '+[side,v]);
            for (const [i,n] of count.entries()) for (let k=0; k<n; k++) {
              const u = first[i]+k*.085;
              assert.equal(at.filter(([,,z]) => Math.abs(Math.abs(direction*(z-centre)-u)-.033) < .003).length,
                4, label+' lower side slot '+[side,v,u]);
            }
          }
          for (const u of [-.93,-.379]) for (const dz of [-.008,.008]) {
            assert([...wall.values()].some(([x,y,z]) => Math.abs(side*x-1.012) < .003 &&
              Math.abs(y-3.764) < .003 && Math.abs(direction*(z-centre)-u-dz) < .003),
            label+' side latch '+[side,u,dz]);
          }
        }
      }
      const count = (x1, x2, sign) => openings(scan, centre, direction, unit, x1, x2, unit.low, unit.length/2-.048, sign);
      if (window) {
        // Through the single screen check the blades and the open space
        // behind them. The wire crossings are not individual sheet punches.
        let open = 0, blades = 0;
        for (let x=-70; x<=70; x++) for (let j=-70; j<=70; j++) {
          const depth = unit.top-.008 - scan.heightAt(x*scan.step, centre+.779+j*scan.step);
          if (depth>.14) open++;
          if (depth>.06 && depth<.11) blades++;
        }
        assert(open > 800 && blades > 800, label+' screened fan '+[open,blades]);
      }
      for (const sign of [-1,1]) {
        if (!window) assert.equal(count(0, .444, sign), unit.vents, label+' central slots '+sign);
        assert.equal(count(.448, slots ? .917 : old ? .842 : .878, sign), unit.shoulder, label+' shoulder slots '+sign);
      }
      return 2*((window ? 0 : unit.vents)+unit.shoulder);
    }
  };
}

async function measure(path, id, candidate = false) {
  const series = id.split('-')[0];
  const root = (await io.read(path)).getRoot();
  const nodes = root.listNodes();
  const materials = [new Set(), new Set(), new Set()];
  let triangles = 0;
  const peak = [-Infinity, -Infinity, -Infinity];
  const skin = [-Infinity, -Infinity, -Infinity];
  let contact = -Infinity;
  const outside = new Map(), neighbours = new Map();
  const profiles = [0, 1, 2].map(i => profile(series, i, id));
  for (const node of nodes) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const name = node.getName(), i = Number(name[3]);
    const m = node.getWorldMatrix();
    for (const part of mesh.listPrimitives()) {
      const material = part.getMaterial().getName();
      materials[i].add(material);
      triangles += part.getIndices().getCount()/3;
      const id = name + '/' + material;
      const pos = part.getAttribute('POSITION');
      const localPoints = candidate ? new Float32Array(pos.getCount()*3) : null;
      const point = [];
      for (let j = 0; j < pos.getCount(); j++) {
        const [x, y, z] = pos.getElement(j, point);
        const side = m[0]*x + m[4]*y + m[8]*z + m[12];
        const up = m[1]*x + m[5]*y + m[9]*z + m[13];
        const station = m[2]*x + m[6]*y + m[10]*z + m[14];
        assert(Number.isFinite(side+up+station), path);
        const local = (station+20*i) * (i === 2 ? -1 : 1);
        const along = Math.abs(local);
        if (candidate) {
          localPoints[j*3] = i === 2 ? -side : side;
          localPoints[j*3+1] = up;
          localPoints[j*3+2] = local;
        }
        if (candidate && up > 3.42) profiles[i].point(localPoints[j*3], up, local, material);
        if (along < 3.6) peak[i] = Math.max(peak[i], up);
        if (material.endsWith('_roof') && along < 7 && Math.abs(side) < .01)
          skin[i] = Math.max(skin[i], up);
        if (i === 1) contact = Math.max(contact, up);
        // Include the whole lamp and the exposed collector in the comparison.
        const light = name.endsWith('_em') || /_(head|tail|lamp|sidelamp|led)$/.test(material);
        // Test every point outside the work band. Quantisation can place
        // its counterpart just inside that band. Include up to 3 mm on
        // the search side only, retaining match()'s strict distance test.
        if (up < 3.418 || up > 4.097 || light) {
          if (!neighbours.has(id)) neighbours.set(id, []);
          const vertex = [side, up, station];
          neighbours.get(id).push(vertex);
          if (up < 3.415 || up > 4.10 || light) {
            if (!outside.has(id)) outside.set(id, []);
            outside.get(id).push(vertex);
          }
        }
      }
      if (candidate) profiles[i].surface(localPoints, part.getIndices().getArray(), material);
    }
  }
  const holes = candidate ? profiles.map(p => p.check(path)) : [];
  const textures = root.listTextures().map(t => Buffer.from(t.getImage())).sort(Buffer.compare);
  return { peak, skin, contact, outside, neighbours, triangles, textures, holes,
    nodes: nodes.map(n => n.getName()).sort(),
    materials: materials.map(names => [...names].sort()),
    bytes: statSync(path).size,
  };
}

module.exports = { profile };

if (require.main === module) (async () => {
  await MeshoptDecoder.ready;
  const crowns = { e231: 4.0515, e233: 4.0165, jr209: 4.086 };
  const roof = { e231: 3.655, e233: 3.620, jr209: 3.670 };
  const mm = h => (1000*h).toFixed(1);
  const ids = ['e231','e231-sobu','e231-joban','e231-kinkou','e231-tozai',
    'e233','e233-keihin','e233-keiyo','e233-saikyo','jr209','jr209-nambu'];
  const selected = process.argv.slice(3).filter(arg => arg !== '--oblique');
  for (const id of selected.length ? selected : ids) {
    const file = id + '.glb', series = id.split('-')[0];
    const reference = resolve(process.argv[2], file), delivery = resolve('public/models/trains', file);
    assert.notEqual(realpathSync(reference), realpathSync(delivery), 'Use the v3.9.0 baseline, not the output: ' + file);
    const old = await measure(reference, id);
    const next = await measure(delivery, id, true);
    const { peak, skin, contact, outside, triangles, bytes, materials, textures, holes } = next;
    console.log(file, 'mm', skin.map(mm), 'AC', peak.map(mm), 'contact', mm(contact), 'holes', holes);
    assert.deepEqual(next.nodes,old.nodes, file+' nodes');
    assert.deepEqual(materials,old.materials, file+' material names');
    assert.equal(textures.length,old.textures.length, file+' images');
    assert(textures.every((data,i) => data.equals(old.textures[i])), file+' texture contents');
    assert(materials.every(m => m.length <= 30), file+' materials');
    assert(triangles <= old.triangles*1.5 && bytes <= old.bytes*1.5, file+' budget');
    const error = Math.max(match(old.outside, next.neighbours), match(outside, old.neighbours));
    assert(Math.abs(contact-old.contact) < .002, file+' pantograph');
    assert(peak.every(h => Math.abs(h-crowns[series]) < .003), file+' crown');
    assert(skin.every(h => Math.abs(h-roof[series]) < .003), file+' roof');
    console.log(JSON.stringify({ file, oldTriangles: old.triangles, triangles, oldBytes: old.bytes, bytes,
      materials: materials.map(m => m.length), textures: textures.length, errorMM: +(error*1000).toFixed(3) }));
  }
})();
