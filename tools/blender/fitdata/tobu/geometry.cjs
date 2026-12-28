// Run from frontend with node ../tools/blender/fitdata/tobu/geometry.cjs BASELINE_DIR.
// Measure the actual decoded delivery geometry, including the node quantisation transform.
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const { match, roofScan } = require('../roofs/surface.cjs');
const fromClient = createRequire(resolve('package.json'));
const { NodeIO } = fromClient('@gltf-transform/core');
const { ALL_EXTENSIONS } = fromClient('@gltf-transform/extensions');
const { MeshoptDecoder } = fromClient('meshoptimizer');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

// Check the actual colour accessor and relief together. The darkest
// unmodified sky-occlusion vertex is 0.28. The additional self-shadow
// on the fold takes its centre below 0.23 even under an open sky.
function checkLids(label, series, centres, half, samples) {
  const compact = series === '30000';
  const [width, top, drop, spacing] = {
    30000: [.83, 4.039, .158, 0], 50000: [.90, 4.041, .166, .990],
    80000: [.865, 4.056, .261, 1.10], 90000: [.94, 4.0993, .238, .115],
  }[series];
  function expect(x, z, lift, shadow) {
    const y = top - drop*(x/width)**2 + lift;
    const found = samples.some(([a,b,c,v]) => Math.max(
      Math.abs(a-x), Math.abs(b-y), Math.abs(c-z)) < .0025 &&
      (shadow ? v > .02 && v < .24 : v > .25 && v <= 1));
    assert(found, label + (shadow ? ' seam shade ' : ' seam lip ') + [x,y,z]);
  }
  function head(x, z, lift) {
    // The top octagon is tilted with the barrel. Check its radius and
    // relief, independent of duplicated vertices at the edge of the cap.
    const rim = new Set();
    for (const [a, b, c] of samples) {
      if (Math.abs(a-x) > .01 || Math.abs(c-z) > .01) continue;
      const rise = b - (top-drop*(a/width)**2);
      const radius = Math.hypot(a-x, b-(top-drop*(x/width)**2+lift), c-z);
      if (Math.abs(rise-lift) < .0018 && Math.abs(radius-.007) < .0018)
        rim.add([a,b,c].join(','));
    }
    assert(rim.size >= 8, label+' seam fastener '+[x,z]+' rim '+rim.size);
  }
  const facing = series === '90000' ? -1 : 1;
  for (const centre of centres) {
    const offsets = compact ? [-1.322, centre > 4 ? .155 : -.155, 1.322]
      : [half-.185, spacing, -spacing, .185-half];
    for (const dz of offsets) {
      const z = centre+dz;
      // The shoulder of the roll is set in from the outside edge.
      // A vertical return appears as a broken second line in chase.
      expect(0, z-facing*(compact ? .014 : .023), .004, false);
      expect(0, z-facing*(compact ? .004 : .006), .004, true);
      expect(0, z+facing*(compact ? .004 : .003), .004, true);
      expect(0, z+facing*(compact ? .014 : .017), compact ? .004 : .009, false);
      if (compact) {
        for (const x of [-.486, 0, .486]) head(x, z+Math.sign(dz)*.023, .006);
      } else expect(0, z+facing*.026, .009, false);
      if (series === '50000') {
        for (const x of [-.760, -.380, 0, .380, .760]) head(x, z, .009);
      }
    }
    if (series === '50000') {
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        for (const dz of [.283, .853, 1.116, 1.901, 2.295])
          head(side*.831, centre+end*dz, .009);
        const z = centre+end*(half-.006);
        for (const x of [.812, .816]) expect(side*x, z, .002, true);
        expect(side*.820, z, .002, false);
        // Check the crest just in from both rolled ends of each blade.
        for (const start of [1.052, 1.522]) for (let i=0; i<7; i++) {
          for (const d of [.018, .416]) {
            const t = centre+end*(start+d);
            expect(side*(.534+i*.038), t, .012, false);
            expect(side*(.528+i*.038), t, .003, true);
          }
        }
      }
    }
    if (compact || series === '80000') {
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        const z = centre+end*(half-(compact ? .040 : .034));
        const x = compact ? .7215 : .7385;
        expect(side*(x-.002), z, .002, true);
        expect(side*(x+.002), z, .002, true);
        expect(side*(x+.017), z, .002, false);
      }
    }
  }
}

// Each cover has a pair of symmetrical banks of through slots. Check
// the interior, both ends of each aperture and the skin outside it.
function punchedCover(scan, fans, label, modern) {
  const spans = modern
    ? [422,422,422,422,422,422,422,422,422,394,394,394,355,355,330,330,252,252,252,236,202,170,144]
    : [370,370,370,370,345,345,345,325,325,300,280,255,230,180,100];
  const pitch = modern ? .3845/23 : .0233;
  const crown = modern ? 4.056 : 4.039;
  let holes = 0;
  for (const z of fans) for (const sign of [-1,1]) for (const side of [-1,1]) {
    for (let i=0; i<spans.length; i++) {
      const x = side*((modern ? .0115 : .0155)+(i+.5)*pitch-.0025);
      const h = crown-(modern ? .261*(x/.865)**2 : .158*(x/.83)**2);
      const at = mm => scan.heightAt(x, z+sign*mm/1000);
      const name = label+' punched cover '+[z,sign,side,i];
      const sectors = modern && spans[i]>252 ? [[17,252],[284,spans[i]]] : [[modern ? 17 : 13.5, spans[i]]];
      if (sectors.length===2)
        for (let t=256;t<=280;t+=4) assert(at(t)>h-.004, name+' outer bar at '+t);
      for (const [a,b] of sectors) {
        assert(at(a-6)>h-.004 && at(b+7)>h-.004, name+' cross or tip '+a);
        for (const station of [a+7, (a+b)/2, b-7])
          assert(at(station)<h-.025, name+' blocked at '+station);
        if (i > 0) {
          // The strip between neighbouring slots is 5 mm wide. Accept
          // either of the two closest 4 mm rays after mesh quantisation.
          const web = x-side*pitch/2, t = z+sign*(a+b)/2000;
          const solid = [-.001, .001].some(offset => scan.heightAt(web+offset,t)>h-.004);
          assert(solid, name+' missing web at '+t);
        }
        holes++;
      }
    }
    assert(scan.heightAt(side*.007,z+sign*.06)>crown-.004, label+' centre bar');
  }
  assert.equal(holes,(modern ? 156 : 60)*fans.length, label);
  console.log(label, 'open slots', holes);
}

// Welded vertices join the 5 mm strips to the solid plate. The finish
// must change at the edge, even at exactly coincident vertices. Check
// every triangle of the thin strips, and the plate between and beyond.
function punchedFinish(xyz, faces, colour, fans) {
  const rgba = [];
  for (const z of fans) {
    let webs = 0, plate = 0, missing = 0, bleed = 0, ends = 0, sides = 0, nearPlate = 0;
    const cuts = new Map();
    for (let i = 0; i < faces.length; i += 3) {
      const k = 3*faces[i];
      if (Math.abs(xyz[k]) > .40 || Math.abs(xyz[k+2]-z) > .50) continue;
      const ids = [faces[i], faces[i+1], faces[i+2]];
      if (ids.some(j => Math.abs(xyz[3*j]) > .40)) continue;
      const relief = ids.map(j => xyz[3*j+1]-(4.056-.261*(xyz[3*j]/.865)**2));
      if (relief.some(h => Math.abs(h) > .006)) continue;
      const xx = ids.map(j => xyz[3*j]), tt = ids.map(j => Math.abs(xyz[3*j+2]-z));
      if (Math.max(...tt) > .50) continue;
      const width = Math.max(...xx)-Math.min(...xx);
      const start = Math.min(...tt), length = Math.max(...tt)-start;
      if (relief.some(h => Math.abs(h) > .0018)) {
        // One lip is on the deck, one 4 mm below. Each of the 156 slots
        // has two long sides and two short ends in the sheet finish.
        if (Math.abs(Math.min(...relief)+.004)<.002 && Math.abs(Math.max(...relief))<.002) {
          if (width < .003 && length > .04) {
            // The opening widens on the back by one or two quantisation steps.
            const top = Math.abs(xx[relief.indexOf(Math.max(...relief))]);
            const lower = Math.abs(xx[relief.indexOf(Math.min(...relief))]);
            const pitch = .3845/23;
            const centre = .009 + (Math.floor((top-.009)/pitch)+.5)*pitch;
            assert(width > .001 && Math.abs(lower-centre) > Math.abs(top-centre),
              '80000 flare '+[z, top, lower]);
            const end = Math.sign(xyz[k+2]-z), side = Math.sign(xx[0]);
            const key = [side,end,start < .1 ? 'inner' : 'outer'].join();
            if (!cuts.has(key)) cuts.set(key, []);
            cuts.get(key).push(lower);
            sides++;
          }
          if (length < .001) {
            // Each short end is now a trapezoid. One triangle spans
            // the top opening, the other the wider lower opening.
            const top = xx.filter((_,j) => relief[j] > -.002);
            const bottom = xx.filter((_,j) => relief[j] <= -.002);
            assert(top.length === 1 || top.length === 2, '80000 tip depth '+relief);
            const [a,b] = top.length === 2 ? top : bottom;
            const expected = top.length === 2 ? .01172 : .01432;
            assert(Math.abs(Math.abs(a-b)-expected)<.0014, '80000 tip '+[z,a,b,expected]);
            if (top.length === 2) nearPlate++;
            ends++;
          }
        }
        continue;
      }
      const thin = Math.abs(width-.005)<.002 && length > .04 &&
        (Math.abs(start-.017)<.002 || Math.abs(start-.284)<.002);
      const values = ids.map(j => colour.getElement(j, rgba)[0]);
      if (thin) {
        webs++;
        if (Math.max(...values) > .65) missing++;
      } else {
        plate++;
        if (Math.min(...values) < .70) bleed++;
      }
    }
    console.log('guard finish', z, 'webs', webs, 'missing', missing, 'plate', plate, 'bleed', bleed,
      'ends', ends, 'sides', sides);
    assert.equal(webs, 2*4*(22+15), 'thin strip triangles');
    assert.equal(plate, 816, 'guard plate triangles');
    assert.equal(ends, 156*4, 'punched slot ends');
    assert.equal(nearPlate, 156*2, 'punched slot ends at top');
    assert.equal(cuts.size, 8, 'all bands on the underside');
    let minWidth = Infinity, maxWidth = 0;
    for (const [band, edges] of cuts) {
      // Two triangles per side. The trailing cab is rotated. The two
      // ends of a straight edge can differ by 2e-8 m in car coordinates.
      edges.sort((a,b) => a-b);
      assert.equal(edges.length, band.endsWith('inner') ? 92 : 64, '80000 slot sides '+band);
      for (let j = 0; j < edges.length; j += 2) {
        assert(edges[j+1]-edges[j] < 1e-6, '80000 slot pair '+[band,j]);
      }
      for (let j = 4; j < edges.length; j += 4) {
        // Consecutive openings leave a 2.4 mm web. Keep at least
        // one position between their lower corners after export.
        const width = edges[j]-edges[j-1];
        minWidth = Math.min(minWidth,width);
        maxWidth = Math.max(maxWidth,width);
        assert(width > .001 && width < .004, '80000 lower web '+[band, j, width]);
      }
    }
    console.log('lower web mm', (minWidth*1000).toFixed(3), (maxWidth*1000).toFixed(3));
    assert.equal(sides, 156*4, 'punched slot sides');
    assert.equal(missing, 0, 'unshaded strip');
    assert.equal(bleed, 0, 'strip finish on solid plate');
  }
}

function check50000(label, centre, boxes, dark, vent, hasHatch) {
  function expect(x, y, z) {
    assert(boxes.some(([a,b,c]) =>
      Math.max(Math.abs(a-x), Math.abs(b-y), Math.abs(c-z)) < .0025),
    label+' ventilator or hatch at '+[x,y,z]);
  }
  // Identify the enclosure by its slope, the ten pressed blades per
  // side and both ends of its crown. No such crown on the two later sets.
  const peaks = boxes.filter(([x,y,z]) => Math.abs(x)<.003 && Math.abs(y-4.04)<.003 && z > -5.3);
  assert.equal(peaks.length !== 0, !!vent, label+' emergency ventilator');
  const covers = boxes.filter(([,y,z]) => Math.abs(y-3.865)<.003 && z < -7.7);
  assert.equal(covers.length !== 0, hasHatch, label+' end hatch');
  for (const side of [-1,1]) {
    if (vent) {
      for (const end of [-1,1]) {
        const z = vent+end*.415;
        expect(0, 4.040, z);
        expect(side*.590, 3.930, z);
        expect(side*.505, 3.620, z);
        for (let j=0; j<5; j++) {
          const h = 3.686+.048*j;
          const w = .505+.085*(h-3.620)/.310+.009;
          for (const edge of [.022,.362]) expect(side*w, h, vent+end*edge);
        }
      }
    }
    if (hasHatch) for (const end of [-1,1]) {
      expect(side*.500, 3.631, -8.465+end*.735);
      expect(side*.335, 3.865, -8.465+end*.548);
      expect(side*.313, 3.865, -8.465+end*.570);
    }

    // The casing is 900 mm from the centreline. All the dark floors
    // must be 12 mm inside it, with separate groups of one and eight.
    const panel = dark.filter(([x,,z]) => Math.abs(side*x-.888)<.0025 && Math.abs(z-centre)<2.61);
    assert.equal(panel.length, 78*4, label+' side apertures on '+side);
    const positions = [1.065, ...Array.from({ length:8 }, (_,i) => 1.230+.090*i), 2.487, 2.572];
    for (const end of [-1,1]) for (const p of positions) {
      const levels = p>2 ? 6 : 3;
      for (let j=0; j<levels; j++) {
        const h = 3.875-(levels===3 ? .052 : .031)-.029*j;
        const corners = panel.filter(([,y,z]) => Math.abs(Math.abs(y-h)-.005)<.0025 &&
          Math.abs(Math.abs(z-centre-end*p)-.030)<.0025);
        assert.equal(corners.length, 4, label+' side recess '+[side,end,p,h]);
      }
    }
  }
}

// The old disc and the wall were tessellated separately. At grazing
// angles a gap along just one chord was visible through the perforations.
// Every wall edge must now have its exact opposite on the floor in the
// decoded mesh, including when the two faces use different materials.
function wellFloor(series, centre) {
  const [height, radius, count] = {
    30000: [3.884,.394,48], 50000: [3.868,.366,64],
    80000: [3.883,.424,48], 90000: [3.9263,.599,64],
  }[series];
  const sides = [], floor = new Set();
  let faces = 0;
  return {
    add(p, indices) {
      const ends = new Map();
      for (let i = 0; i < p.length; i += 3) {
        if (Math.abs(p[i+1]-height) < .0025 && Math.abs(Math.hypot(p[i], p[i+2]-centre)-radius) < .0025)
          ends.set(i/3, [p[i], p[i+1], p[i+2]].join());
      }
      if (ends.size < 2) return;
      for (let i = 0; i < indices.length; i += 3) {
        const a = ends.get(indices[i]), b = ends.get(indices[i+1]), c = ends.get(indices[i+2]);
        if (a && b && c) {
          faces++;
          for (const [u,v] of [[a,b],[b,c],[c,a]]) {
            if (!floor.delete(v+'/'+u)) floor.add(u+'/'+v);
          }
        } else if (a && b) sides.push(b+'/'+a);
        else if (b && c) sides.push(c+'/'+b);
        else if (c && a) sides.push(a+'/'+c);
      }
    },
    check(label) {
      const at = label+' fan floor at '+centre;
      assert.equal(sides.length, count, at+' wall');
      assert.equal(faces, count-2, at+' triangles');
      assert.equal(floor.size, count, at+' rim');
      for (const edge of sides) assert(floor.delete(edge), at+' missing '+edge);
    },
  };
}

function checkWell80000(station, points, label) {
  // There are twelve intervals on each side. At the junction of
  // the two finishes both sets of faces must reach the same ring.
  function point(x, h, dz, material) {
    const z = station+dz;
    assert(points.some(([a,b,c,m]) => material===m &&
      Math.max(Math.abs(x-a), Math.abs(h-b), Math.abs(z-c)) < .0025),
    label+' fan lining '+[x,h,z,material]);
  }
  for (let i=-6; i<6; i++) {
    const u = i/6;
    for (const [x,z] of [[u,-1], [1,u], [-u,1], [-1,-u]]) {
      const top = .428/(1+u**4)**.25;
      const floor = .424/Math.hypot(x,z), mid = (top+floor)/2;
      const h = 4.052-.261*(x*top/.865)**2;
      point(x*top, h, z*top, 'tg_frame');
      point(x*mid, (h+3.883)/2, z*mid, 'tg_frame');
      // The lower six segments across the centre stay matte.
      // Both finishes meet at the two ends of this section.
      if (Math.abs(i) <= 3) point(x*floor, 3.883, z*floor, 'tg_frame');
      if (Math.abs(i) >= 3) {
        point(x*mid, (h+3.883)/2, z*mid, 'tmr_ac');
        point(x*floor, 3.883, z*floor, 'tmr_ac');
      }
    }
  }
}

function checkMesh90000(z, samples, label) {
  function point(x, y, u, material) {
    assert(samples.some(([a,b,c,m]) => m===material && Math.max(
      Math.abs(a-x),Math.abs(b-y),Math.abs(c-z-u)) < .002),
    label+' guard '+[x,y,u,material]);
  }
  for (let k=-29; k<=29; k++) {
    const x = k*.604/30;
    const y = 4.0993-.238*(x/.94)**2+(k ? -.0075 : .002);
    const half = Math.sqrt(.604**2-x*x);
    for (const dx of [-1,1]) for (const end of [-1,1])
      point(x+dx*(k ? .0025 : .011), y, end*half, k ? 'tu_light' : 'tmr_ac');
  }
  for (let k=-17; k<=17; k++) {
    const rib = k%7===0;
    for (const sign of [-1,1]) point(0,4.0993+(rib ? .006 : -.003),
      k*.604/17.5+sign*(rib ? .014 : .0025), rib ? 'tmr_ac' : 'tu_body');
  }
}

// In the local car frame the trailing cab faces forwards as well. Check
// both ends of each unit after compression, independent of vertex order.
function profile(series, car, id) {
  const tj = id === '50000-tj';
  const centre = series === '90000' ? -.98 :
    series === '50000' && car !== 1 ? (tj ? -.125 : -.24) : 0;
  const centres = series === '30000' ? [-4.95, .295, 4.945] : [centre];
  const half = { 30000: 1.370, 50000: 2.63, 80000: 2.62, 90000: 2.39 }[series];
  const ends = centres.flatMap(z => [z-half, z+half]);
  const posts = car === 1 ? [] : series === '80000' ? [7.38, 5.37] : series === '90000' ? [6.92, 3.62] : [];
  const fans = series === '30000' ? centres.map((z, i) => z + (i === 2 ? -.790 : .790)) : {
    50000: [centre-1.48, centre+1.48],
    80000: [-1.820, 1.820],
    90000: [centre-1.30],
  }[series];
  const floors = fans.map(z => wellFloor(series, z));
  const hubHeight = { 30000: 3.994, 50000: 3.961, 80000: 3.993, 90000: 4.0363 }[series];
  const caps = new Set(), crests = new Set(), stations = [], tips = [], hubs = [], wells = new Map();
  const boxes = [];
  const folds = [], latches = [];
  const rims = [], brace = [], lids = [], bars = [], lining = [];
  let scan;
  const shoulder = [[], []], returns = [], mounts = [], body = [], aerials = [];
  return {
    centre,
    surface(positions, indices, mat, colour) {
      if (series === '80000' && mat === 'tmr_ac') punchedFinish(positions, indices, colour, fans);
      if (series === '90000' && car !== 1) {
        if (mat === 't9_roof') body.push([positions, indices]);
        if (mat === 'tmr_ac') {
          // Inspect the encoded colour *after* occlusion and compression.
          // The same aluminium material is neutral on the white caps.
          for (let i=0; i<positions.length; i+=3) {
            const x=positions[i], y=positions[i+1], z=positions[i+2];
            if (Math.abs(x) < .056 && y > 3.86 && z > 3) {
              const [r,g,b] = colour.getElement(i/3, []);
              assert(r < g*.26 && g < b*.68 && b > .10, id+' blue aerial');
              aerials.push([x,y,z]);
            }
            if (Math.abs(z-5.27) < .10 && Math.abs(Math.abs(x)-.73) < .10 && y > 3.55 && y < 3.61) {
              const [r,g,b] = colour.getElement(i/3, []);
              assert(Math.max(r,g,b)-Math.min(r,g,b) < .012, id+' mounting ring tint');
              mounts.push([x,y,z]);
            }
          }
        }
      }
      scan ??= roofScan({
        radius: { 50000: .387, 90000: .604 }[series],
        centres: fans, along: 'tu_light', across: series === '90000' ? 'tu_body' : 'tg_dark',
        // Ignore the curved brace below the fine wires of the 50000.
        wireFloor: series === '50000' ? x => 4.041 - .166*(x/.9)**2 - .015
          : x => 4.0993 - .238*(x/.94)**2 - .015,
      });
      scan.add(positions, indices, mat);
      for (const floor of floors) floor.add(positions, indices);
    },
    point(x, y, z, mat, shade) {
      if (mat.endsWith('_ac') && (Math.abs(x) < .012 || (series === '30000' && Math.abs(Math.abs(x)-.486) < .012) ||
          (Math.abs(x) > .7 && Math.abs(x) < .76) ||
          (series === '50000' && y > 3.86 && Math.abs(x) < .85)))
        lids.push([x,y,z,shade]);
      if (series === '90000' && Math.abs(z-fans[0]) < .61 && Math.abs(x) < .61 && y > 3.97)
        brace.push([x,y,z,mat]);
      // tobu90000.py folds the casing hardware into tg_dark on export.
      if (series === '90000' && mat === 'tg_dark' && Math.abs(z-centre) < .10)
        bars.push([x,y,z]);
      if (series === '30000' && mat === 'tr_ac' && Math.abs(z) > 6.35) boxes.push([x,y,z]);
      if (series === '30000' && mat === 'tr_ac' && Math.abs(Math.abs(x)-.596) < .003)
        folds.push([x,y,z]);
      if (series === '30000' && mat === 'tg_dark' && y > 3.90)
        latches.push([x,y,z]);
      if (series === '30000' && mat === 'tr_ac' && Math.abs(Math.abs(x)-.380) < .002 && y > 4.0)
        rims.push([x,y,z]);
      if (series === '50000' && (mat === 'tmr_ac' || mat === 'tu_light') && y > 3.98 &&
          Math.abs(x) < .4 && fans.some(t => Math.abs(t-z) < .022)) brace.push([x,y,z,mat]);
      if (series === '50000' && mat === 'tg_dark' && Math.abs(x) < .003 && Math.abs(y-4.047) < .003)
        rims.push([x,y,z]);
      if (series === '50000' && mat === 'tmr_ac' && z < -3.8 && Math.abs(x) < .65) boxes.push([x,y,z]);
      if (mat.endsWith('_ac') && Math.abs(x) < .015 && y > 4.01 && Math.abs(z) < 6.45)
        stations.push(z);
      if (mat.endsWith('_ac') && Math.abs(x) < .003 && Math.abs(y-hubHeight) < .003)
        hubs.push(z);
      if (mat.endsWith('_black') && Math.abs(x) > .43 && y > 3.60)
        wells.set([x,y,z].join(), [x,y,z]);
      if (series === '30000' && mat === 'tb_roof') {
        // Two top edges per crest. Compare with the semicircular sheet of
        // the 30000 (r = 15.035 m), including the 16 mm raised section.
        const j = Math.round(x / .078);
        const dx = x - j*.078;
        const height = 3.696 - 15.035 + Math.sqrt(15.035**2 - x*x);
        if (Math.abs(Math.abs(dx)-.012) < .003 && Math.abs(y-height) < .003)
          crests.add(2*j + Number(dx > 0));
      }
      if (series === '80000' && y > 3.87 && Math.abs(x)<.44 && Math.abs(Math.abs(z)-1.82)<.44 &&
          (mat==='tg_frame' || mat==='tmr_ac')) lining.push([x,y,z,mat]);
      // On the gangway ends, the blue shoulder stops inside the silver
      // flashing. A painted first fillet leaves 15 mm of blue beyond it.
      if (series === '80000' && mat === 't8_side' && (car === 1 || z < 0))
        assert(Math.abs(z) < 9.693, id+' car'+car+' blue beyond flashing '+[x,y,z]);
      if (series === '80000' && Math.abs(z) > 9.68 && mat === 't8_roof')
        returns.push([x,y,z]);
      if (series === '80000' && Math.abs(z) < 8.5 && (mat === 't8_side' || mat === 't8_roof'))
        shoulder[Number(x > 0)].push([Math.abs(x),y,mat]);
      if (car === 1 || z < 3) return;
      // Rounded tips have their foremost and aftmost points at x=0.
      if (Math.abs(x) < .003 && Math.abs(y-(series === '80000' ? 3.915 : 4.000)) < .003)
        tips.push(z);
      if (series === '90000' && Math.abs(z-5.27) < .03 && Math.abs(Math.abs(x)-.73) < .03 && y > 3.91)
        caps.add(Math.sign(x));
    },
    check(file) {
      const label = file + ' car' + car;
      checkLids(label, series, centres, half, lids);
      for (const floor of floors) floor.check(label);
      const dark = [...wells.values()];
      // Distinguish a recessed panel from black marks on the surface. Count
      // each column independently on both shoulders, including the far cab.
      function bank(side, z, low, high, width, pitch, columns, arch) {
        for (const [i, n] of columns.entries()) {
          const corners = dark.filter(([x,y,u]) => Math.abs(side*x-(width+i*pitch)) < .023 &&
            u-z > low && u-z < high && Math.abs(y-arch(x)) < .003);
          assert.equal(corners.length, 4*n, label + ' vent corners ' + [side,z,i]);
        }
      }
      for (const z of ends)
        assert(stations.some(u => Math.abs(u-z) < .003), label + ' AC end at ' + z);
      for (const z of fans)
        assert(hubs.some(u => Math.abs(u-z) < .003), label + ' fan hub at ' + z);
      for (const z of fans) for (const s of [-1, 1]) {
        if (series === '30000') assert(rims.some(([x,,t]) => s*x > 0 && Math.abs(t-z-.415) < .003),
          label + ' punched cover at ' + z);
        if (series === '50000') assert(rims.some(([,,t]) => Math.abs(t-z-s*.387) < .003),
          label + ' aperture at ' + z);
      }
      if (series === '50000') {
        // Compare the crest, both shoulders and all twelve corners of the
        // three fixing plates, independently of the vanes and wire layers.
        function point(x, z, depth, material) {
          const y = 4.041 - .166*(x/.9)**2 - depth;
          assert(brace.some(([a,b,c,m]) => m === material && Math.max(
            Math.abs(a-x), Math.abs(b-y), Math.abs(c-z)) < .003),
          label + ' fan crossbar ' + [x,y,z]);
        }
        for (const z of fans) for (const side of [-1,1]) {
          for (const x of [-.3, 0, .3]) point(x, z+side*.013, .023, 'tu_light');
          for (const x of [-.258, 0, .258]) for (const dx of [-.016,.016])
            point(x+dx, z+side*.016, .016, 'tmr_ac');
        }
      }
      const cap = series === '80000' ? [-.247, .031] : [-.274, .041];
      for (const z of posts) for (const offset of cap)
        assert(tips.some(u => Math.abs(u-z-offset) < .003), label + ' post at ' + z);
      if (series === '30000') {
        punchedCover(scan, fans, label, false);
        const cover = boxes.filter(([x,y,z]) => Math.abs(Math.abs(x)-.42) < .003 &&
          Math.abs(y-3.865) < .003 && z < -6.4);
        if (car === 0) {
          for (const end of [-8.64, -7.52])
            assert(cover.some(([,,z]) => Math.abs(z-end) < .003), label + ' short box');
        } else assert.equal(cover.length, 0, label + ' unexpected short box');
        if (car === 1) for (const sign of [-1, 1]) {
          // The two 60 cm junction boxes must clear the adjacent ACs.
          for (const edge of [6.39, 6.99]) for (const x of [-.62, -.28])
            assert(boxes.some(([a,h,z]) => Math.hypot(a-x,h-3.803,z-sign*edge) < .003),
              label + ' junction edge ' + [x,sign*edge]);
        }
        for (let k = -26; k <= 27; k++) assert(crests.has(k), label + ' missing rib edge ' + k);
        assert.equal(crests.size, 54, label + ' rib edges');
        for (const side of [-1, 1]) {
          for (const end of ends) {
            assert(folds.some(([x,y,z]) => Math.hypot(x-side*.596, y-3.715, z-end) < .003),
              label + ' relief at ' + [side,end]);
          }
          for (const centre of centres) {
            const sign = centre > 4 ? -1 : 1;
            for (const x of [.534,.652]) for (const u of [.586,.704]) {
              const y = 4.039-.158*(x/.83)**2-.028, z = centre+sign*(u-half);
              assert(latches.some(([a,b,c]) => Math.hypot(a-side*x, b-y, c-z) < .003),
                label + ' service handle recess at ' + [side*x,z]);
            }
          }
        }
        for (const z of centres) for (const s of [-1, 1])
          bank(s, z, -1.31, 1.31, .4685, .060, [18,18,12,12], x => 4.039-.158*(x/.83)**2-.017);
      }
      if (series === '50000') {
        const vent = id === '50000-isesaki' ? (car === 1 ? -4.48 : -4.73) : null;
        check50000(label, centre, boxes, dark, vent, car === (tj ? 2 : 0));
        // The vertical end plates have chamfered slots, 13 mm back from
        // either face. Each polygon has eight vertices on its dark floor.
        for (const side of [-1, 1]) for (const end of [-1, 1]) {
          for (const [i, n] of [9,8,7].entries()) {
            const corners = dark.filter(([x,,z]) => Math.abs(side*x-(.645+i*.089)) < .036 &&
              Math.abs(end*(z-centre)-2.617) < .003);
            assert.equal(corners.length, 8*n, label + ' end corners ' + [side,end,i]);
          }
        }
      }
      if (series === '80000') {
        punchedCover(scan, fans, label, true);
        for (const z of fans) checkWell80000(z, lining, label);
        // Height of the tangent projected to the centre below the rear
        // aerial. slope = 0.234 from the Tone Canal view (shoulder.py).
        for (const points of shoulder) {
          const tangent = points.reduce((h,[x,y]) => Math.max(h,y+.234*x), 0);
          assert(Math.abs(tangent-3.806) < .003, label + ' tangent ' + tangent);
          assert(points.some(([x,y,m]) => m === 't8_side' &&
            Math.abs(x-1.215) < .003 && Math.abs(y-3.520) < .003), label + ' blue cantrail');
        }
        // End cap over the blue cantrail. Both ends of the middle car,
        // only the gangway end of either cab. The last point lies below
        // the main shoulder sample, just above the paint line.
        for (const end of car === 1 ? [-1,1] : [-1]) for (const plane of [9.686,9.705]) {
          for (const [width,h] of [[0,3.642],[1.215,3.582],[1.313,3.511],[1.389,3.420],[1.393,3.360]]) {
            for (const side of [-1,1])
              assert(returns.some(([x,y,z]) => Math.max(Math.abs(x-side*width), Math.abs(y-h),
                Math.abs(z-end*plane)) < .003), label + ' silver return ' + [side*width,h,end*plane]);
          }
        }
        for (const end of car === 1 ? [-1,1] : [-1]) for (const sign of [-1,1])
          assert(returns.some(([x,y,z]) => sign*x > 1.23 && y > 3.42 && Math.abs(z-end*9.720) < .003),
            label + ' silver fillet ' + [end, sign]);
        // Check all four corners at the bottom of each 19 mm recess, against
        // the continuous arch (the mesh approximates it with 24 strips).
        for (const side of [-1, 1]) for (const end of [-1, 1]) {
          for (let col = 0; col < 6; col++) for (let row = 0; row < 4; row++) {
            for (const dx of [.468, .485]) for (const dz of [1.311, 1.501]) {
              const x = side * (dx + col*.041), z = end * (dz + row*.257);
              const y = 4.056 - .261*(x/.865)**2 - .019;
              assert(dark.some(([a,b,c]) => Math.hypot(a-x,b-y,c-z) < .003),
                label + ' missing recessed corner near ' + [x,y,z]);
            }
          }
        }
      }
      if (series === '90000') {
        checkMesh90000(fans[0], brace, label);
        assert.equal(caps.size, car === 0 ? 2 : 0, label + ' white caps');
        for (const post of posts) for (const side of [-1, 1]) {
          assert(aerials.some(([x,y,z]) => Math.hypot(x-side*.048,y-3.917,z-post) < .003),
            label+' tapered post '+[post,side]);
        }
        if (car === 0) {
          // Bed each entire flange into the actual roof mesh. A constant
          // depth from its centre can leave the outboard edge in the air.
          const ring = new Set();
          for (const [x,y,z] of mounts) {
            assert(Math.abs(Math.hypot(Math.abs(x)-.73,z-5.27)-.095) < .002, label+' mounting radius');
            let top = -Infinity;
            for (const [pts,ix] of body) for (let i=0; i<ix.length; i+=3) {
              const a=3*ix[i], b=3*ix[i+1], c=3*ix[i+2];
              const dx=pts[b]-pts[a], dz=pts[b+2]-pts[a+2], ex=pts[c]-pts[a], ez=pts[c+2]-pts[a+2];
              const det=dx*ez-dz*ex;
              if (Math.abs(det)<1e-9) continue;
              const u=((x-pts[a])*ez-(z-pts[a+2])*ex)/det, v=((z-pts[a+2])*dx-(x-pts[a])*dz)/det;
              if (u>=-1e-5 && v>=-1e-5 && u+v<=1.00001)
                top=Math.max(top,(1-u-v)*pts[a+1]+u*pts[b+1]+v*pts[c+1]);
            }
            assert(top-y>.003 && top-y<.037, label+' flange depth '+[x,top-y,z]);
            ring.add([x,z].join(','));
          }
          assert.equal(ring.size,40,label+' mounting points');
        }
        // Two rises per bar. At each bend, vertices on the transverse
        // diameter of the tube remain at the centreline height.
        for (const x of [-.83, -.55, .55, .83]) for (const end of [-1, 1]) {
          const y = 4.0993-.238*(x/.94)**2;
          for (const [z,h] of [[.087,.018],[.074,.031]]) {
            assert(bars.some(([a,b,c]) => Math.max(Math.abs(a-x-.009), Math.abs(b-y-h),
              Math.abs(c-centre-end*z)) < .003), label + ' bar at ' + [x,end*z,h]);
          }
        }
        for (const s of [-1, 1])
          bank(s, centre, -2.14, -.45, .647, .0385, Array(8).fill(4), x => 4.0993-.238*(x/.94)**2-.015);
      }
      const gap = scan.check(label);
      if (Number.isFinite(gap))
        console.log(id, 'car' + car, 'guard top separation min (mm)', (gap*1000).toFixed(3));
    },
  };
}

async function measure(path, id, candidate = false) {
  const series = id.slice(0, 5);
  const nodes = (await io.read(path)).getRoot().listNodes();
  const peak = [-Infinity, -Infinity, -Infinity];
  const skin = [-Infinity, -Infinity, -Infinity];
  const cab = [-Infinity, -Infinity, -Infinity];
  let contact = -Infinity;
  const outside = new Map();
  const profiles = [0, 1, 2].map(i => profile(series, i, id));
  for (const node of nodes) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const name = node.getName(), i = Number(name[3]);
    const m = node.getWorldMatrix();
    for (const part of mesh.listPrimitives()) {
      const material = part.getMaterial().getName();
      const id = name + '/' + material;
      const pos = part.getAttribute('POSITION');
      const localPoints = candidate ? new Float32Array(pos.getCount()*3) : null;
      const colour = candidate && material.endsWith('_ac') ? part.getAttribute('COLOR_0') : null;
      const point = [], rgba = [];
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
        if (candidate && (up > 3.42 || (material === 't8_roof' && up > 3.34)))
          profiles[i].point(side, up, local, material, colour?.getElement(j, rgba)[0]);
        if (along < 3.6) peak[i] = Math.max(peak[i], up);
        if (material.endsWith('_roof') && along < 7 && Math.abs(side) < .01)
          skin[i] = Math.max(skin[i], up);
        if (along > 9.2 && Math.abs(side) < .2 && /_(roof|face)$/.test(material))
          cab[i] = Math.max(cab[i], up);
        if (i === 1) contact = Math.max(contact, up);
        // Only the 90000 fan crown exceeds 4.10 m. Keep checking the arms
        // and collector of the pantograph at the end of the middle car.
        const fan = series === '90000' && Math.abs(local-profiles[i].centre) < 2.40 &&
          Math.abs(side) < 1 && up < 4.112;
        // Both t9_head and t9_tail start exactly on the 3.33 m cut.
        // Quantisation can round that edge to either side. Check the entire
        // light, including non-emissive lenses in the body mesh.
        const light = name.endsWith('_em') || /_(head|tail|lamp|sidelamp|led)$/.test(material);
        if (up < 3.33 || (up > 4.10 && !fan) || light) {
          if (!outside.has(id)) outside.set(id, []);
          outside.get(id).push([side, up, station]);
        }
      }
      if (candidate) profiles[i].surface(localPoints, part.getIndices().getArray(), material, colour);
    }
  }
  if (candidate) for (const p of profiles) p.check(path);
  return { peak, skin, cab, contact, outside };
}

(async () => {
  await MeshoptDecoder.ready;
  const crowns = { 30000: 4.045, 50000: 4.050, 80000: 4.065, 90000: 4.1083 };
  const roof = { 30000: 3.68, 50000: 3.620, 80000: 3.620, 90000: 3.635 };
  const mm = x => Math.round(x*1000);
  const ids = ['30000', '30000-isesaki', '50000', '50000-isesaki', '50000-tj', '80000', '90000'];
  for (const id of process.argv.length > 3 ? process.argv.slice(3) : ids) {
    const file = 'tobu' + id + '.glb';
    const series = id.slice(0, 5);
    const old = await measure(resolve(process.argv[2], file), id);
    const { peak, skin, cab, contact, outside } = await measure(resolve('public/models/trains', file), id, true);
    console.log(file, 'mm', skin.map(mm), 'AC', peak.map(mm), 'contact', mm(contact));
    const error = Math.max(match(old.outside, outside), match(outside, old.outside));
    console.log('outside roof max vertex distance (mm)', (error*1000).toFixed(3));
    assert(Math.abs(contact-old.contact) < .002, file + ' pantograph');
    assert(peak.every(h => Math.abs(h-crowns[series]) < .003), file + ' crown');
    assert(skin.every(h => Math.abs(h-roof[series]) < .003), file + ' roof');
    if (series === '90000') {
      console.log('cab brow (mm)', mm(cab[0]), mm(cab[2]));
      assert([0,2].every(i => Math.abs(cab[i]-3.6542) < .003), file + ' cab');
    }
  }
})();
