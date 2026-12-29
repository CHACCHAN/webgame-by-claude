// Values a built shader reads where they were never set: three.js (0.186) puts a node that is used more than once into a
// variable at its first use, and when that first use is inside an `If`, the branch next to it (or what comes after it)
// reads the variable as 0. No error, no warning: a sign is plain red, a puddle dry. This collects the WGSL of every
// shader the game builds on the way through the places named and lists such reads.
//   URL=http://127.0.0.1:4173/ PLACES=garage,oboro-downhill,shinjuku [TOD=night,rain,dawn] [CAR=r34] node tools/shader-branches.cjs [out dir]
// PLACES: `garage`, a course's id (a race's start on it; `shinjuku`: the free mode's town). With an out dir the shaders
// found faulty are written there. Exit 1 when there is one.
// The cure in the TSL: `.toVar()` before the `If` for whatever two branches share; what is used only by `.grad(…)` is not
// seen by three.js' analysis and must be set by `.assign(…)` there.
// It also finds the sums of the light (`directDiffuse`, `irradiance`, …) that a branch begins anew at 0: three.js sets such a sum
// to 0 where it is first used, and in a branch it does so again in each one after it, without what the lights before gave
// (`madeBefore` in `render/coatGlint.ts` touches them all before the first branch).
// It also counts what WebGPU allows a fragment shader sixteen of: things handed on from the vertices (every `varying` of
// the TSL is one, however small, and `front_facing` another) and textures. With one more nothing is drawn, and only a line
// on the console says so. The same with the samplers (16) and the uniform buffers (12: every `uniformArray` is one).
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2], URL_ = process.env.URL || 'http://127.0.0.1:4173/';
const PLACES = (process.env.PLACES || 'garage,oboro-downhill,shinjuku').split(','), TODS = (process.env.TOD || 'night').split(','), CAR = process.env.CAR || 'r34';

/** the reads of a shader's variables that no write leads to, and the sums a branch begins anew: [variable, line, text] */
function strayReads(code) {
  const lines = code.split('\n'), vars = new Set();
  for (const l of lines) {
    const m = /^\s*var<private>\s+(\w+)\s*:/.exec(l);
    if (m) vars.add(m[1]);
  }
  const start = lines.findIndex((l) => /^@(fragment|vertex|compute)/.test(l.trim()));
  if (start < 0) return [];
  // a block: what is set in it; `other`: what the branch before an `else` set
  const blocks = [{ set: new Set(), kind: 'main' }], found = [], told = new Set(), written = new Set();
  const known = (v) => blocks.some((b) => b.set.has(v));
  const close = (chain) => {
    const b = blocks.pop(), up = blocks[blocks.length - 1];
    if (!up) return null;
    if (chain) return { set: b.other ? new Set([...b.set].filter((v) => b.other.has(v))) : b.set, had: true };
    if (b.kind === 'plain') for (const v of b.set) up.set.add(v);
    if (b.kind === 'else' && b.other) for (const v of b.set) if (b.other.has(v)) up.set.add(v);
    // (a loop that never runs sets nothing, but three.js' loops here always do)
    if (b.kind === 'loop') for (const v of b.set) up.set.add(v);
    return null;
  };
  let body = false;
  for (let i = start; i < lines.length; i++) {
    const text = lines[i].trim();
    if (!body) {
      if (/->\s*\w[\w<>]*\s*\{$|\)\s*\{$/.test(text)) body = true;
      continue;
    }
    if (!text || text.startsWith('//')) continue;
    const reads = (s) => {
      for (const m of s.matchAll(/(?<![\w.])([A-Za-z_]\w*)/g)) {
        const v = m[1];
        if (!vars.has(v) || known(v) || told.has(v)) continue;
        told.add(v), found.push([v, i + 1, text.slice(0, 200)]);
      }
    };
    let m;
    if ((m = /^\}\s*else\s+if\s*\((.*)\)\s*\{$/.exec(text))) {
      const last = close(true);
      reads(m[1]);
      blocks.push({ set: new Set(), kind: 'else', other: last && last.set, chain: true });
    } else if (/^\}\s*else\s*\{$/.test(text)) {
      const last = close(true);
      blocks.push({ set: new Set(), kind: 'else', other: last && last.set });
    } else if ((m = /^if\s*\((.*)\)\s*\{$/.exec(text))) reads(m[1]), blocks.push({ set: new Set(), kind: 'if' });
    else if ((m = /^(?:for|while)\s*\((.*)\)\s*\{$/.exec(text))) reads(m[1]), blocks.push({ set: new Set(), kind: 'loop' });
    else if (/^loop\s*\{$/.test(text)) blocks.push({ set: new Set(), kind: 'loop' });
    else if (text === '{') blocks.push({ set: new Set(), kind: 'plain' });
    else if (/^\}[;,]?$/.test(text)) close(false);
    else if ((m = /^([A-Za-z_]\w*)((?:\.\w+|\[[^\]]*\])*)\s*=(?!=)\s*(.*)$/.exec(text))) {
      reads(m[3]);
      const [, v, part, value] = m;
      if (!part && !/^nodeVar\d/.test(v) && /^(?:vec[234]<f32>\( 0\.0(?:, 0\.0)* \)|0\.0);$/.test(value) && blocks.length > 1 && written.has(v) && !blocks.some((b) => b.other && b.other.has(v))) found.push([v, i + 1, `begun anew: ${text}`]);
      if (vars.has(v)) blocks[blocks.length - 1].set.add(v), written.add(v);
    } else reads(text);
    if (!blocks.length) break;
  }
  return found;
}

/** what a fragment shader is handed by the vertices, and how many textures it reads (WebGPU: 16 of each at most) */
function fragmentInputs(code) {
  const main = /@fragment\s*\nfn\s+\w+\s*\(([\s\S]*?)\)\s*->/.exec(code);
  if (!main) return null;
  return { handed: (main[1].match(/@location\(|@builtin\(\s*(?:front_facing|sample_index|sample_mask)\s*\)/g) || []).length, textures: (code.match(/var\s+\w+\s*:\s*texture_(?!storage)\w+/g) || []).length, samplers: (code.match(/var\s+\w+\s*:\s*sampler/g) || []).length, uniforms: (code.match(/var<uniform>/g) || []).length };
}
/** what every WebGPU machine gives a fragment shader; more textures and values from the vertices are asked for (`render/gpuRoom.ts`), of the others there are no more anywhere */
const ALLOWED = { handed: 16, textures: 16, samplers: 16, uniforms: 12 };

async function main() {
  const { chromium, executablePath } = require('./browser.cjs');
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
  const page = await ctx.newPage();
  await page.addInitScript((s) => {
    localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 }));
    window.__wgsl = [];
    if (!window.GPUDevice) return;
    const make = GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule = function (d) {
      window.__wgsl.push([d.label || '', d.code]);
      return make.call(this, d);
    };
  }, { quality: process.env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: TODS[0], masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: 'oboro-downhill', ...(process.env.SET ? JSON.parse(process.env.SET) : {}) });
  await page.goto(URL_);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  for (const place of PLACES) {
    await page.evaluate(async ([p, tods, carId]) => {
      const g = window.__game, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      if (p === 'garage') return g.showGarage(carId), wait(3000);
      await g.switchCourse(p);
      if (p === 'shinjuku') g.startRoam({ carId });
      else g.startRace({ mode: 'free', carId, timeOfDay: tods[0] });
      for (let i = 0; i < 600 && !['roam', 'countdown', 'racing'].includes(g.phase); i++) await wait(200);
      for (const t of tods) g.applyTimeOfDay(t), await wait(3500);
    }, [place, TODS, CAR]);
    console.log(place, await page.evaluate(() => [window.__game.phase, window.__wgsl.length]));
  }
  const all = await page.evaluate(() => window.__wgsl);
  await browser.close();
  const seen = new Set(), most = { handed: [0, ''], textures: [0, ''], samplers: [0, ''], uniforms: [0, ''] };
  let bad = 0, over = 0;
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  for (const [label, code] of all) {
    if (seen.has(code)) continue;
    seen.add(code);
    const counts = fragmentInputs(code) || {};
    for (const [what, n] of Object.entries(counts)) {
      if (n > most[what][0]) most[what] = [n, label];
      if (n > ALLOWED[what]) over++, console.log(`\n${label || '(no name)'}: ${n} ${what}, ${ALLOWED[what]} are ${what === 'handed' || what === 'textures' ? 'promised' : 'allowed'}`);
    }
    const found = strayReads(code);
    if (!found.length) continue;
    bad++;
    console.log(`\n${label || '(no name)'}: ${found.length} read before they are set, or begun anew`);
    for (const [v, line, text] of found.slice(0, 8)) console.log(`  ${v} line ${line}: ${text}`);
    if (OUT) fs.writeFileSync(path.join(OUT, `${bad}-${(label || 'shader').replace(/[^\w-]+/g, '_').slice(0, 60)}.wgsl`), code);
  }
  console.log(`\n${seen.size} different shaders, ${bad} with stray reads; at most ${most.handed[0]} of 16 things from the vertices (${most.handed[1]}), ${most.textures[0]} of 16 textures (${most.textures[1]}), ${most.samplers[0]} of 16 samplers (${most.samplers[1]}), ${most.uniforms[0]} of 12 uniform buffers (${most.uniforms[1]})`);
  process.exitCode = bad || over ? 1 : 0;
}

module.exports = { strayReads, fragmentInputs };
if (require.main === module) main().catch((e) => {
  console.error(e);
  process.exit(1);
});
