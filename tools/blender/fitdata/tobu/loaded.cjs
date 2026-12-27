// Inspect the paused player in a development preview. No modifications to game state.
// Call await page.evaluate(require('./loaded.cjs'), '50000-isesaki') after startRace.
// Count the GLB meshes alone: the game adds lights on siblings of the named pieces.
// The 30000 has the same triangle count in both liveries, but distinct LED artwork.
module.exports = async function loaded(key) {
  if (!/^(30000(-isesaki)?|50000(-isesaki|-tj)?|80000|90000)$/.test(key)) throw Error('Unexpected train id');
  const g = window.__game;
  const cars = g.player.visual.rig.train.cars;
  let drawn = 0, sign;
  for (const [i, car] of cars.entries()) {
    const piece = car.getObjectByName('car' + i);
    if (!piece) throw Error('car' + i + ' missing');
    piece.traverse(o => {
      if (!o.isMesh) return;
      drawn += (o.geometry.index || o.geometry.attributes.position).count / 3;
      if (o.material.name.endsWith('_led')) sign = o.material.emissiveMap.image;
    });
  }
  if (!sign) throw Error('Train LED texture missing');
  // Use the standalone GLB from the development server. A production build
  // separates livery files from a common body; trainDelivery.test covers that.
  const response = await fetch('/models/trains/tobu' + key + '.glb');
  if (!response.ok) throw Error('Missing ' + key + ' GLB');
  const raw = await response.arrayBuffer();
  const length = new DataView(raw).getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 20, length)));
  let expected = 0;
  for (const mesh of gltf.meshes) {
    for (const p of mesh.primitives) expected += gltf.accessors[p.indices].count / 3;
  }
  const view = gltf.bufferViews[gltf.images.find(m => m.name === 'led').bufferView];
  const blob = new Blob([new Uint8Array(raw, 28+length+(view.byteOffset||0), view.byteLength)], {type:'image/webp'});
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
  const actual = decode(sign);
  let diff = 0;
  for (let i=0; i<actual.length; i++) if (actual[i] !== reference[i]) diff++;
  const { width, height } = g.renderer.domElement;
  const car = g.player.sim.spec.id;
  const ok = cars.length===3 && car==='tobu'+key.split('-')[0] && expected===drawn &&
    sign.width===w && sign.height===h && diff===0 && width===1920 && height===1080;
  return { key, car, expected, drawn, led:[w,h], differentChannels:diff, width, height, ok };
};
