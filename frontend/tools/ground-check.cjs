// Called by shots.cjs with a stationary camera. Compare the visible subset of each
// index buffer to all its triangles in the same frame. A swap can leave the unused
// end stale on the GPU, so republish the entire CPU array for the reference.
const fs = require('node:fs');
const sharp = require('sharp');

function reference(enabled) {
  if (!enabled) {
    for (const [m, draw, before] of window.groundDraws) {
      m.intersectsFrustum = draw;
      if (before) m.onBeforeRender = before;
    }
    delete window.groundDraws;
    return;
  }
  const watched = window.groundDraws = [];
  let total = 0, drawn = 0, scenery = 0, meshes = 0;
  window.__game.scenery.group.traverse(m => {
    if (!m.geometry) return;
    if (!['terrain-near', 'terrain-far', 'road'].includes(m.name)) {
      // A structure can have tighter per-site bounds. Draw every such batch, including shadow passes.
      if (!m.isMesh || !Object.hasOwn(m, 'intersectsFrustum')) return;
      const steel = m.name === 'roadside-steel-far';
      watched.push([m, m.intersectsFrustum, steel && m.onBeforeRender]);
      if (steel) {
        // Inactive LODs remain hidden. The index contains the active sections including those outside the view.
        m.geometry.index.clearUpdateRanges();
        m.geometry.index.needsUpdate = true;
        m.onBeforeRender = () => {};
      }
      m.intersectsFrustum = () => true;
      scenery++;
      return;
    }
    meshes++;
    const g = m.geometry, i = g.index;
    watched.push([m, m.intersectsFrustum]);
    total += i.count / 3;
    drawn += Math.min(i.count, g.drawRange.count) / 3;
    i.clearUpdateRanges();
    i.needsUpdate = true;
    g.setDrawRange(0, i.count);
    m.intersectsFrustum = () => true;
  });
  return { meshes, scenery, total, drawn };
}

module.exports = async function checkGround(page, frames, file) {
  const snap = async () => {
    const png = await page.screenshot({ type: 'png' });
    const data = await sharp(png).removeAlpha().raw().toBuffer();
    return { png, data };
  };
  // The art review screenshot has already been saved with normal grain. Disable only the changing grain for
  // this comparison. Static dither stays on. Most frozen scenes then support a byte-for-byte comparison.
  const grain = await page.evaluate(() => {
    const n = window.__game.lens.grain, old = n.value;
    n.value = 0;
    return old;
  });
  await frames(page, 3);
  const initial = await snap(), repeat = await snap();
  const { meshes, scenery, total, drawn } = await page.evaluate(reference, true);
  await frames(page, 3);
  const full = await snap();
  await page.evaluate(reference, false);
  await frames(page, 3);
  const restored = await snap();
  await page.evaluate(old => { window.__game.lens.grain.value = old; }, grain);
  // Measure the noise first. Atmospheric shafts and the exposure of a
  // moving light can cause an occasional bright pixel even on frozen geometry.
  const diff = ({ data }) => {
    let pixels = 0, changed = 0, peak = 0, sum = 0;
    const ref = repeat.data;
    for (let i = 0; i < data.length; i += 3) {
      const d = Math.max(Math.abs(data[i] - ref[i]), Math.abs(data[i+1] - ref[i+1]), Math.abs(data[i+2] - ref[i+2]));
      if (d) pixels++;
      if (d >= 28) changed++;
      sum += d;
      peak = Math.max(peak, d);
    }
    return { pixels, changed, peak, mean: sum * 3 / data.length };
  };
  const noise = diff(initial), check = diff(full), resume = diff(restored);
  const result = { meshes, scenery, total, drawn, noise, check, resume };
  const limit = Math.max(6, Math.ceil(repeat.data.length / 3 / 150000)) + noise.changed * 2;
  result.ok = meshes === 3 && total > 0 && drawn <= total &&
    [check, resume].every(d => noise.pixels === 0 ? d.pixels === 0 : d.changed <= limit && d.mean <= noise.mean * 1.3 + 0.14);
  if (!result.ok) {
    for (const [key, shot] of Object.entries({ initial, repeat, full, restored }))
      fs.writeFileSync(file.replace(/\.jpg$/, '.' + key + '.png'), shot.png);
  }
  fs.writeFileSync(file.replace(/\.jpg$/, '.ground.json'), JSON.stringify(result, null, 1));
  return result;
};
