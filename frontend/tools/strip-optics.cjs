// Sweep the camera through one internal pixel in the two chase views.
// Moving both switches between frames isolates the narrow reverse emitters
// from the tail lamps, sky and reflections. Compare both sides separately.
const sharp = require('sharp');
const path = require('node:path');

function settle(mode) {
  const g = window.__game, r = g.player;
  g.setPaused(false);
  g.lens.grain.value = 0;
  r.sim.resetOnTrack(g.track.startS, -1);
  r.proj.index = -1;
  g.chase.mode = mode;
  g.chase.reset();
  for (let i = 0; i < 90; i++) window.stepCamera.call(g, 1 / 60);
  g.setPaused(true);
  g.camera.updateMatrixWorld(true);
  r.visual.root.updateMatrixWorld(true);
  window.cameraBase = g.camera.position.clone();
  const canvas = g.renderer.domElement;
  if (!r.visual.reverseLamps.length) throw Error('No reverse lenses');
  return [canvas.width, canvas.height];
}

async function frame({ on, fraction }) {
  const g = window.__game, visual = g.player.visual;
  visual.setBrakeLights(false, on);
  const matrix = visual.shell.matrixWorld;
  const dist = visual.reverseLamps[0].clone().applyMatrix4(matrix).distanceTo(window.cameraBase);
  const dy = fraction * 2 * dist * Math.tan(g.camera.fov * Math.PI / 360) / g.renderer.domElement.height;
  g.camera.position.copy(window.cameraBase).addScaledVector(g.camera.up, dy);
  g.camera.updateMatrixWorld(true);
  for (let j = 0; j < 4; j++) await new Promise(requestAnimationFrame);
  return visual.reverseLamps.map(p => p.clone().applyMatrix4(matrix).project(g.camera).toArray());
}

module.exports = async function stripOptics(page, id, dest, phases) {
  await page.evaluate(carId => {
    const g = window.__game;
    g.startRace({ mode: 'time_attack', carId });
    g.countdownT = 0.01;
  }, id);
  await page.waitForFunction(id => window.__game.phase === 'racing' && window.__game.player.sim.spec.id === id, id, { timeout: 180000 });
  await page.evaluate(() => {
    const g = window.__game;
    window.stepCamera = g.update;
    window.previousGrain = g.lens.grain.value;
    g.update = () => {};
  });
  try {
    for (const mode of ['chase', 'near']) {
      const size = await page.evaluate(settle, mode);
      const peaks = [];
      for (let i = 0; i < phases; i++) {
        const read = async on => {
          const lamps = await page.evaluate(frame, { on, fraction: i / phases });
          const file = dest && !i ? path.join(dest, id + '-' + mode + '-' + (on ? 'lit' : 'off') + '.png') : undefined;
          const png = await page.screenshot({ type: 'png', path: file });
          return { lamps, ...await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true }) };
        };
        const base = await read(false), lit = await read(true);
        const { width, height } = base.info;
        for (const [px, py] of lit.lamps) {
          const x = Math.round((px * 0.5 + 0.5) * width), y = Math.round((0.5 - py * 0.5) * height);
          const d = Math.ceil(height * 0.028);
          let peak = 0;
          if (x < d || y < d || x + d >= width || y + d >= height) throw Error('Lamp outside frame');
          for (let v = y - d; v < y + d; v++) for (let u = x - d; u < x + d; u++) {
            const k = (v * width + u) * 3;
            peak = Math.max(peak, Math.min(lit.data[k + 1] - base.data[k + 1], lit.data[k + 2] - base.data[k + 2]));
          }
          peaks.push(peak);
        }
      }
      const misses = peaks.filter(p => p < 20).length;
      console.log(id, mode, size, { minimum: Math.min(...peaks), misses, samples: peaks.length });
      if (misses) throw Error(id + ' ' + mode + ' reverse strip disappeared');
    }
  } finally {
    await page.evaluate(() => {
      const g = window.__game;
      g.update = window.stepCamera;
      g.lens.grain.value = window.previousGrain;
      g.setPaused(false);
    });
  }
};
