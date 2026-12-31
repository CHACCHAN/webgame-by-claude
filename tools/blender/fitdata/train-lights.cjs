// Read back what is being rendered, including the three cars separately.
// Game.applyTimeOfDay changes the environment. The caller is responsible
// for the train's own switches. A night sky alone is insufficient.
const assert = require('node:assert/strict');

async function trainLights(page, label) {
  const result = await page.evaluate(() => {
    const g = window.__game;
    const visual = g.phase === 'garage' ? g.garageCar : g.player.visual;
    const glow = visual.rig.train.cars.map(car => {
      const levels = new Set();
      car.traverse(o => {
        const windows = o.userData.trainWindows;
        if (windows) levels.add(windows.train.glow);
      });
      if (levels.size !== 1) throw Error('Missing or inconsistent saloon lighting');
      return [...levels][0];
    });
    return {
      head: visual.lightLevel, tail: visual.tailBase,
      rear: visual.rearLights.z, glow,
    };
  });
  const night = label.startsWith('night-');
  assert.deepEqual(result, {
    head: night ? 1 : label === 'garage' ? .5 : .6,
    tail: night ? 3.4 : .9, rear: night ? 1 : 0,
    glow: Array(3).fill(night ? 1.5 : 0),
  }, label);
  return result;
}

module.exports = { trainLights };
