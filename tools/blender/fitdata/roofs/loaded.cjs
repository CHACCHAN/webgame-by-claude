// Inspect the paused player in a development preview. No modifications to game state.
// Call await page.evaluate(require('./loaded.cjs'), 'tobu50000-isesaki') after startRace.
// Count the GLB meshes alone: the game adds lights on siblings of the named pieces.
// The 30000 has the same triangle count in both liveries, but distinct LED artwork.
module.exports = async function loaded(key) {
  if (!/^[a-z][a-z0-9]+(-[a-z0-9]+)?$/.test(key)) throw Error('Unexpected train id');
  const g = window.__game;
  const cars = g.player.visual.rig.train.cars;
  let drawn = 0, shadow = 0;
  const counts = cars.map(() => 0);
  const signs = new Set();
  for (const [i, car] of cars.entries()) {
    const piece = car.getObjectByName('car' + i);
    if (!piece) throw Error('car' + i + ' missing');
    piece.traverse(o => {
      if (!o.isMesh) return;
      const triangles = (o.geometry.index || o.geometry.attributes.position).count / 3;
      // addShadowHulls attaches a shadow-only mesh to the same car. Its
      // geometry can duplicate every triangle in the visible GLB.
      if (o.userData.shadowHull) {
        shadow += triangles;
        return;
      }
      drawn += triangles;
      counts[i] += triangles;
      if (o.material.name.endsWith('_led')) signs.add(o.material.emissiveMap.image);
    });
  }
  if (!signs.size) throw Error('Train LED texture missing');
  // Use the standalone GLB from the development server. A production build
  // separates livery files from a common body; trainDelivery.test covers that.
  const response = await fetch('/models/trains/' + key + '.glb');
  if (!response.ok) throw Error('Missing ' + key + ' GLB');
  const raw = await response.arrayBuffer();
  const length = new DataView(raw).getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 20, length)));
  let expected = 0;
  const originals = [0, 0, 0];
  for (const node of gltf.nodes) {
    if (node.mesh == null) continue;
    if (!/^car[012]_/.test(node.name)) throw Error('Unexpected train node '+node.name);
    for (const p of gltf.meshes[node.mesh].primitives) {
      const triangles = gltf.accessors[p.indices].count / 3;
      originals[Number(node.name[3])] += triangles;
      expected += triangles;
    }
  }
  const led = gltf.images.find(m => m.name === 'led');
  const view = gltf.bufferViews[led.bufferView];
  const blob = new Blob([new Uint8Array(raw, 28+length+(view.byteOffset||0), view.byteLength)], {type:led.mimeType});
  const image = await createImageBitmap(blob, {colorSpaceConversion:'none'});
  const {width:w, height:h} = image;
  const ctx = new OffscreenCanvas(w, h).getContext('2d', {willReadFrequently:true});
  function decode(im) {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(im, 0, 0);
    return ctx.getImageData(0, 0, w, h).data;
  }
  const reference = decode(image);
  image.close();
  let diff = 0;
  for (const sign of signs) {
    if (sign.width !== w || sign.height !== h) throw Error('Wrong LED dimensions');
    const actual = decode(sign);
    for (let i=0; i<actual.length; i++) if (actual[i] !== reference[i]) diff++;
  }
  const { width, height } = g.renderer.domElement;
  const car = g.player.sim.spec.id;
  const ok = cars.length===3 && car===key.split('-')[0] && expected===drawn &&
    counts.every((n,i) => n>0 && n===originals[i]) && diff===0 && width===1920 && height===1080;
  return { key, car, expected, drawn, originals, counts, shadow, led:[w,h], differentChannels:diff, width, height, ok };
};
