// REAR=1 node tools/optics.cjs [pictures]. The same frozen vehicle,
// visible lights and lens effects in a pair. Isolate one return at a time.
const path = require('node:path');
const sharp = require('sharp');

async function exposure({ mode, control }) {
  const g = window.__game, r = g.player, v = r.visual;
  const { outlets } = v.rig.anchors;
  const lit = mode === 'lit', flash = ['flash', 'side', 'film'].includes(mode);
  const film = mode === 'film', side = mode === 'side', back = mode === 'reverse';
  const V = g.camera.position.constructor;
  const shell = v.shell;
  const end = -v.spec.size.length / 2;
  const from = new V(0, 1.68, end - 4.55), at = new V(0, 0.4, end - 0.1);
  if (side) {
    const { position, radius, axis } = outlets[0];
    const scale = Math.max(0.026, radius);
    at.copy(position).addScaledVector(axis, scale * 5);
    from.copy(at).add(new V(Math.sign(position.x) * 33, 6, -8).multiplyScalar(scale));
  }
  g.spy = { from: shell.localToWorld(from), at: shell.localToWorld(at) };
  window.__resumeOptics.call(g, 1 / 60);
  v.setHeadlights(1, true);
  v.setBrakeLights(!lit && !flash && !back, back);
  const fx = g.exhaust;
  fx.clear();
  if (flash && !(side && control)) {
    const pulse = { time: 0, duration: 0.14, seed: 8.2, power: 0.92 };
    const state = { lastThrottle: 0, sinceOpen: Infinity, lifted: false, speed: 0, carry: 0, time: 0.052, pipe: 0 };
    fx.emit(state, outlets, shell.matrixWorld, new V(0, 0, 1).applyQuaternion(v.root.quaternion).multiplyScalar(32),
      0, 0.87, true, 1 / 60, pulse);
    if (fx.flames.mesh.geometry.instanceCount !== outlets.length) throw Error('Missing exhaust');
  }
  const gain = g.rearLight[mode];
  if (control && !side && !film) g.rearLight[mode] = 0;
  try { g.updateBeams(0); } finally { if (gain !== undefined) g.rearLight[mode] = gain; }
  // The flame stays lit in the control. Omit just the entry in the water film.
  const n = fx.flames.mesh.geometry.instanceCount;
  if (film && control) fx.flames.mesh.geometry.instanceCount = 0;
  try { g.updateFilm(); } finally { fx.flames.mesh.geometry.instanceCount = n; }
  g.updateShade(Infinity);
  const images = g.wetImages;
  for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
  return images.tails - images.lamps;
}

module.exports = async function rearOptics(page, id, dest, quality) {
  await page.evaluate(carId => {
    const g = window.__game;
    if (g.timeOfDay !== 'night') g.applyTimeOfDay('night');
    g.startRace({ mode: 'time_attack', carId });
    g.countdownT = 0.01;
  }, id);
  await page.waitForFunction(c => window.__game.phase === 'racing' && window.__game.player?.sim.spec.id === c, id, { timeout: 180000 });
  const rig = await page.evaluate(() => {
    const g = window.__game, r = g.player;
    window.__resumeOptics = g.update;
    window.__grain = g.lens.grain.value;
    g.update = () => {};
    g.lens.grain.value = 0;
    g.setPaused(false);
    r.sim.resetOnTrack(1934, -0.8);
    r.proj.index = -1;
    g.chase.reset();
    for (let i = 0; i < 65; i++) window.__resumeOptics.call(g, 1 / 60);
    g.setPaused(true);
    const v = r.visual;
    if (!v.rig.fromModel) throw Error('Model missing');
    return { reverse: v.reverseLamps.length, outlets: v.rig.anchors.outlets.length };
  });
  const read = async (mode, control) => {
    const tails = await page.evaluate(exposure, { mode, control });
    const file = dest && path.join(dest, id + '-' + mode + (control ? '-control' : '') + '.png');
    const png = await page.screenshot({ path: file, type: 'png' });
    return { tails, ...await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true }) };
  };
  try {
    const modes = ['lit', 'brake'];
    if (rig.reverse) modes.push('reverse');
    if (rig.outlets) modes.push('side', 'flash');
    if (rig.outlets && quality !== 'low') modes.push('film');
    for (const mode of modes) {
      if (mode === 'film') await page.evaluate(() => window.__game.applyTimeOfDay('rain'));
      const a = await read(mode, true), b = await read(mode, false);
      const { width, height } = b.info;
      let brighter = 0, darker = 0, peak = 0;
      const threshold = mode === 'lit' ? 5 : 10;
      for (let k = 3 * width * Math.floor(height * (mode === 'side' ? 0 : 0.55)); k < b.data.length; k += 3) {
        const d = b.data[k] - a.data[k];
        if (d > threshold) brighter++;
        if (d < -threshold) darker++;
        peak = Math.max(peak, d);
      }
      console.log(id, mode, { brighter, darker, peak, added: b.tails - a.tails });
      if (mode === 'film' && b.tails - a.tails !== rig.outlets) throw Error(id + ' wet outlet count');
      if (brighter < 2 * darker + width * height * 0.00002) throw Error(id + ' dark ' + mode);
    }
  } finally {
    await page.evaluate(() => {
      const g = window.__game;
      g.spy = null;
      g.exhaust.clear();
      g.lens.grain.value = window.__grain;
      g.update = window.__resumeOptics;
      g.setPaused(false);
    });
  }
};
