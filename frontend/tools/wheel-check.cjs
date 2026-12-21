// Loaded from optics.cjs with WHEELS=1. Two cars of the same kind must not pick up
// each other's steering or spin. Render the actual wheels, their batched equivalent
// and a negative control at the same camera pose, with no simulation between.
const sharp = require('sharp');
const path = require('node:path');

function prepare() {
  const g = window.__game, a = g.garageCar;
  const b = new a.constructor(a.spec, { headlights: false, shadows: g.quality.shadows, rideHeight: 0 });
  const V = g.camera.position.constructor;
  const gap = a.spec.size.length + 0.4;
  b.root.quaternion.copy(a.root.quaternion);
  b.root.position.set(0, 0, gap).applyQuaternion(a.root.quaternion).add(a.root.position);
  a.root.parent.add(b.root);
  const orig = [], batch = [], occluders = [], hulls = [];
  for (const car of [a, b]) {
    for (const [i, { pivot, spin }] of car.rig.wheels.entries()) {
      pivot.position.y += Math.cos(i + (car === a ? 0 : 1)) * 0.035;
      if (i < 2) pivot.rotation.y = car === a ? -0.31 : 0.32;
      spin.rotation.x = (i + 1) * (car === a ? 1.65 : -0.57);
      pivot.traverse(m => {
        if (!m.isMesh) return;
        if (!m.userData.shadowHull) orig.push([m, m.layers.mask]);
        if (m.userData.shadowHull || m.parent === pivot) occluders.push(m);
      });
    }
    car.moveWheels();
    car.root.traverse(m => { if (m.userData.wheelMatrices) (m.userData.shadowHull ? hulls : batch).push(m); });
  }
  if (orig.length !== 24 || batch.length !== 4) throw Error('Expected 24 source and 4 wheel draws');
  if (g.quality.shadows && (occluders.length !== 16 || hulls.length !== 2)) throw Error('Expected 16 source and 2 batched casters');
  const grain = g.lens.grain.value;
  g.lens.grain.value = 0;
  const point = (x, y, z) => a.root.localToWorld(new V(x, y, gap / 2 + z));
  g.spy = { from: point(4.9, 0.82, -0.13), at: point(0, 0.54, 0) };
  const update = g.update;
  update.call(g, 1 / 60);
  g.update = () => {};
  window.__wheelView = async view => {
    for (const [m, mask] of orig) m.layers.mask = view === 'original' ? 1 : mask;
    for (const m of batch) m.visible = view === 'batch';
    if (hulls.length) {
      for (const m of hulls) m.visible = view !== 'original';
      for (const m of occluders) {
        m.layers.mask = view === 'original' ? (m.userData.shadowHull ? hulls[0].layers.mask : 1) : 0;
        m.castShadow = view === 'original';
      }
      // Refresh even if one of the maps is held between garage frames.
      for (const light of [g.lights.key, g.lights.showroom]) {
        if (light.castShadow) light.shadow.needsUpdate = true;
      }
    }
    if (view === 'end') {
      for (const m of batch) m.visible = true;
      b.root.removeFromParent();
      b.dispose();
      g.update = update;
      g.lens.grain.value = grain;
      g.spy = null;
      return;
    }
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame);
  };
}

module.exports = async function checkWheels(page, id, dest) {
  await page.evaluate(prepare);
  const capture = async view => {
    await page.evaluate(v => window.__wheelView(v), view);
    const file = dest && path.join(dest, id + '-wheel-' + view + '.png');
    const png = await page.screenshot({ path: file, type: 'png' });
    return sharp(png).removeAlpha().raw().toBuffer();
  };
  const a = await capture('original'), b = await capture('batch'), c = await capture('missing');
  await page.evaluate(() => window.__wheelView('end'));
  let signal = 0, error = 0, outside = 0, pixels = 0;
  for (let i = 0; i < a.length; i += 3) {
    let d = 0, fg = 0;
    for (let j = i; j < i + 3; j++) {
      d += Math.abs(a[j] - b[j]);
      fg += Math.abs(a[j] - c[j]);
    }
    if (fg >= 24) {
      signal += fg;
      error += d;
      pixels++;
    } else if (d > 60) outside++;
  }
  console.log(id, 'wheels', pixels, 'relative error', (error / signal).toFixed(4), 'extra pixels', outside);
  if (pixels < a.length * 0.001 || error / signal > 0.06 || outside > pixels * 0.01) throw Error(id + ' wheel mismatch');
};
