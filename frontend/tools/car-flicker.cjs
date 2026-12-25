// Do a car's thin parts hold still on the move? Shut lines, seals and rolled edges are thinner than a pixel from a few
// metres on; whatever is drawn there by its middle point alone comes and goes as dots while the camera moves.
//   URL=http://127.0.0.1:4173/ node tools/car-flicker.cjs r34 <out.jpg>
// The camera goes round the standing car, a hundredth of a metre a frame; PICTURES frames in a row (8) are photographed at
// 1920×1080, and the same places are cut out of each, 1:1 (drawn at twice the size): one row a place, one column a frame.
// A line must look the same in all columns. The numbers count what is wrong over the whole car: `dots` = pixels at
// least T (24 of 255) brighter or darker than all but one of the eight round them, per picture (a line of three pixels
// or more counts nothing; a broken one counts its ends).
// Env: MODELS (default `now`): comma list of `now` (the file the game loads) or `<name>@<file.glb>` (the page gets that file
// instead), one block of rows each; SET (JSON merged into the settings, e.g.
// '{"upscale":true,"upscaleMode":"quality"}'), ONLY (view labels), RAW=<dir> (keeps the whole pictures), QUALITY,
// PICTURES, URL, CHROME, PW_MODULE. Serve with `API_PROXY=http://127.0.0.1:9 npx vite preview`.
const { chromium, executablePath } = require('./browser.cjs');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const [id, out] = process.argv.slice(2);
if (!id || !out) {
  console.error('usage: node tools/car-flicker.cjs <car id> <out.jpg>');
  process.exit(1);
}
const URL_ = process.env.URL || 'http://127.0.0.1:4173/';
const N = +(process.env.PICTURES || 8), ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const W = 1920, H = 1080, CW = 118, CH = 74, ZOOM = 2, T = 24;
const STEP = 0.1 * Math.PI / 180;                       // round the car per frame: ~1 cm at 5 m, half a metre a second

/** the places looked at, in the car's frame (left, up, forward; metres from the ground between the axles) */
const PLACES = {
  r34: {
    front34: [['サイドステップとリアフェンダー', 0.81, 0.33, -0.72], ['窓のゴム', 0.60, 1.26, -0.25], ['フロントガラス上端', 0.30, 1.30, 0.12], ['ボンネットとフェンダー', 0.71, 0.87, 1.25], ['ドア前の合わせ目', 0.84, 0.66, 0.74]],
    'night-rear': [['ドア前の合わせ目', 0.84, 0.66, 0.74], ['ドア後ろの合わせ目', 0.84, 0.66, -0.60], ['サイドステップ', 0.83, 0.28, -0.35], ['バンパーの角', 0.78, 0.36, -2.12], ['ウイングの端', 0.70, 1.16, -2.05], ['リアガラスの縁', 0.55, 1.10, -1.15]],
    rear34: [['ドア後ろの合わせ目', 0.84, 0.66, -0.60], ['トランクの合わせ目', 0.45, 0.93, -2.15], ['リアガラスの縁', 0.55, 1.10, -1.15]],
  },
  s15: {
    front34: [['段差線とサイドシル', 0.82, 0.38, -0.45], ['窓のゴム', 0.58, 1.20, -0.25], ['フロントガラス上端', 0.30, 1.235, 0.16], ['ボンネットとフェンダー', 0.71, 0.82, 1.20], ['ドア前の合わせ目', 0.83, 0.62, 0.69]],
    'night-rear': [['ドア前の合わせ目', 0.83, 0.62, 0.69], ['ドア後ろの合わせ目', 0.83, 0.62, -0.59], ['サイドシル', 0.81, 0.26, -0.35], ['バンパーの角', 0.76, 0.49, -2.00], ['トランクの合わせ目', 0.61, 0.90, -1.90], ['リアガラスの縁', 0.56, 1.10, -1.15]],
    rear34: [['ドア後ろの合わせ目', 0.83, 0.62, -0.59], ['トランクの合わせ目', 0.61, 0.90, -1.90], ['リアガラスの縁', 0.56, 1.10, -1.15]],
  },
  u9: {
    front34: [['黒いブレードとサイドシル', 0.95, 0.40, -0.30], ['窓の柱', 0.64, 1.10, -0.38], ['フロントガラス上端', 0.40, 1.20, 0.45], ['ボンネットの合わせ目', 0.80, 0.86, 1.30], ['ヘッドランプ', 0.88, 0.66, 2.05]],
    'night-rear': [['ドア前の合わせ目', 0.97, 0.71, 0.93], ['ドア後ろの合わせ目', 0.90, 0.90, -0.55], ['サイドシル', 0.95, 0.24, -0.20], ['バンパーの角', 0.85, 0.47, -2.09], ['テールランプ', 0.70, 0.84, -2.15]],
    rear34: [['ドア後ろの合わせ目', 0.90, 0.90, -0.55], ['デッキの合わせ目', 0.62, 0.96, -1.96], ['エンジンカバーの縁', 0.50, 1.08, -1.20], ['ディフューザー', 0.60, 0.42, -2.28]],
  },
  su7: {
    front34: [['サイドシル', 0.93, 0.22, -0.20], ['窓の柱', 0.79, 1.17, -0.35], ['フロントガラス上端', 0.40, 1.345, 0.32], ['ボンネットの合わせ目', 0.78, 0.90, 1.65], ['グリルの桟', 0.20, 0.34, 2.46], ['フェンダーの出口', 0.95, 0.69, 1.03]],
    'night-rear': [['ドア前の合わせ目', 0.94, 0.60, 0.88], ['ドア後ろの合わせ目', 0.95, 0.60, -1.12], ['サイドシル', 0.93, 0.22, -0.20], ['バンパーの角', 0.80, 0.42, -2.28], ['テールランプの合わせ目', 0.62, 0.84, -2.40]],
    rear34: [['ドア後ろの合わせ目', 0.95, 0.60, -1.12], ['トランクの合わせ目', 0.60, 1.02, -2.10], ['リアガラスの縁', 0.57, 1.20, -1.55], ['塗装の枠', 0.52, 0.47, -2.44]],
  },
  cybertruck: {
    front34: [['サイドシル', 1.02, 0.36, -0.20], ['窓の縁', 0.86, 1.52, 0.60], ['ボンネットの合わせ目', 1.00, 1.07, 2.10], ['ライトバー', 0.40, 0.97, 2.56], ['グリルの桟', 0.30, 0.46, 2.61]],
    'night-rear': [['ドア前の合わせ目', 1.01, 0.80, 0.09], ['ドア後ろの合わせ目', 1.01, 0.80, -0.92], ['フェンダーの縁', 1.03, 0.90, -1.40], ['バンパーの角', 0.90, 0.60, -3.02], ['テールランプの線', 0.30, 1.30, -2.97]],
    rear34: [['ドア後ろの合わせ目', 1.01, 0.80, -0.92], ['荷台のシャッター', 0.40, 1.52, -1.90], ['荷台の縁', 0.86, 1.46, -2.20], ['後ろの灯りの角', 0.94, 1.28, -2.97]],
  },
  supra: {
    front34: [['ドアのくぼみと取り入れ口', 0.86, 0.42, -0.60], ['窓のゴム', 0.62, 1.12, -0.25], ['フロントガラス上端', 0.30, 1.215, 0.04], ['ボンネットとフェンダー', 0.74, 0.84, 1.10], ['ドア前の合わせ目', 0.87, 0.62, 0.53]],
    'night-rear': [['ドア前の合わせ目', 0.87, 0.62, 0.53], ['ドア後ろの合わせ目', 0.89, 0.60, -0.68], ['サイドシル', 0.85, 0.25, -0.20], ['バンパーの角', 0.72, 0.42, -2.10], ['ウイングの端', 0.50, 1.10, -2.12], ['リアガラスの縁', 0.58, 1.08, -1.20]],
    rear34: [['ドア後ろの合わせ目', 0.89, 0.60, -0.68], ['ハッチの合わせ目', 0.66, 0.90, -1.65], ['リアガラスの縁', 0.58, 1.08, -1.20]],
  },
  hayate: {
    front34: [['ドア前の合わせ目', 0.82, 0.72, 0.74], ['窓のゴム', 0.62, 1.18, -0.05], ['フロントガラス上端', 0.30, 1.292, 0.10], ['ボンネットとフェンダー', 0.68, 0.90, 1.05]],
    'night-rear': [['ドア前の合わせ目', 0.82, 0.72, 0.74], ['ドア後ろの合わせ目', 0.83, 0.70, -0.68], ['サイドモール', 0.82, 0.52, -0.20], ['バンパーの角', 0.76, 0.52, -2.05]],
    rear34: [['ドア後ろの合わせ目', 0.83, 0.70, -0.68], ['ハッチの合わせ目', 0.69, 0.92, -1.82], ['リアガラスの縁', 0.53, 1.12, -1.48]],
  },
  raijin: {
    front34: [['ドアの間の合わせ目', 0.846, 0.62, -0.21], ['窓のゴム', 0.589, 1.343, -0.28], ['フロントガラス上端', 0.30, 1.347, 0.257], ['ボンネットとフェンダー', 0.744, 0.89, 1.20], ['ドア前の合わせ目', 0.845, 0.62, 0.82]],
    'night-rear': [['ドアの間の合わせ目', 0.846, 0.62, -0.21], ['後ろのドアの合わせ目', 0.863, 0.65, -1.07], ['サイドステップ', 0.84, 0.24, -0.35], ['バンパーの角', 0.80, 0.56, -2.02], ['ウイングの端', 0.62, 1.12, -2.12], ['リアガラスの縁', 0.60, 1.17, -1.26]],
    rear34: [['後ろのドアの合わせ目', 0.863, 0.65, -1.07], ['トランクの合わせ目', 0.62, 0.98, -1.78], ['リアガラスの縁', 0.60, 1.17, -1.26]],
  },
  shiden: {
    front34: [['ドア前の合わせ目', 0.86, 0.60, 0.42], ['窓のゴム', 0.62, 1.05, -0.25], ['フロントガラス上端', 0.30, 1.212, 0.08], ['ボンネットとフェンダー', 0.71, 0.82, 1.00], ['ライトのふた', 0.66, 0.70, 1.70]],
    'night-rear': [['ドア後ろの合わせ目', 0.867, 0.62, -0.72], ['サイドシル', 0.83, 0.24, -0.30], ['バンパーの角', 0.75, 0.45, -1.95], ['ウイングの端', 0.50, 0.99, -2.09], ['テールの帯', 0.20, 0.85, -2.10]],
    rear34: [['ドア後ろの合わせ目', 0.867, 0.62, -0.72], ['ハッチの合わせ目', 0.655, 0.86, -1.70], ['リアガラスの縁', 0.61, 0.94, -1.25]],
  },
};
const BIKES = {
  hayabusa: {
    front34: [['二色の境目', 0.255, 0.76, 0.42], ['スクリーンの縁', 0.13, 1.10, 0.52], ['ミラーの縁', 0.36, 1.09, 0.56], ['ホイールのリム', 0.05, 0.52, 0.72], ['グローブとレバー', 0.27, 0.90, 0.40]],
    rear34: [['シートカウルの合わせ目', 0.16, 0.86, -0.62], ['チェーン', 0.11, 0.38, -0.45], ['革の縫い目', 0.10, 1.12, -0.20], ['ナンバーの縁', 0.10, 0.62, -0.98]],
    'night-rear': [['シートカウルの合わせ目', 0.16, 0.86, -0.62], ['サイレンサーの継ぎ目', 0.25, 0.50, -0.95], ['革の縫い目', 0.10, 1.12, -0.20], ['ヘルメットの縁', 0.10, 1.22, 0.12], ['ブーツ', 0.27, 0.45, -0.38]],
  },
};
const BIKE = fs.existsSync(path.join(__dirname, `../public/models/bikes/${id}.glb`));
const DEFAULT = BIKE ? BIKES.hayabusa : {
  front34: [['ドア前の合わせ目', 0.84, 0.60, 0.72], ['窓のゴム', 0.60, 1.18, -0.2], ['ステップ', 0.82, 0.26, -0.3], ['ボンネットとフェンダー', 0.70, 0.84, 1.2]],
  'night-rear': [['ドア後ろの合わせ目', 0.84, 0.60, -0.6], ['ステップ', 0.82, 0.26, -0.3], ['バンパーの角', 0.76, 0.40, -2.1], ['リアガラスの縁', 0.55, 1.08, -1.2]],
  rear34: [['ドア後ろの合わせ目', 0.84, 0.60, -0.6], ['トランクの合わせ目', 0.45, 0.93, -2.1]],
};
const VIEWS = [
  ['front34', '朝 前3/4', 'dawn', 2270, [2.7, 1.2, 4.3], [0, 0.55, 0.35]],
  ['rear34', '朝 後ろ3/4', 'dawn', 2270, [2.7, 1.3, -4.3], [0, 0.6, -0.35]],
  ['night-rear', '夜 後ろ3/4', 'night', 2360, [2.7, 1.3, -4.3], [0, 0.6, -0.35]],
].filter(([l]) => !ONLY || ONLY.includes(l));
// (a bike is looked at from nearer: it is half as long)
if (BIKE) for (const v of VIEWS) [v[4], v[5]] = v[0] === 'front34' ? [[1.75, 1.2, 2.9], [0, 0.66, 0.05]] : [[1.75, 1.35, -2.9], [0, 0.70, -0.05]];
const places = (view) => (PLACES[id] || BIKES[id] || DEFAULT)[view] || [];

/** dots over the car: counted where `mask` holds (the car, a pixel in from its outline) */
function dots(rgb, mask) {
  const L = new Float32Array(W * H);
  for (let i = 0; i < L.length; i++) L[i] = 0.2126 * rgb[3 * i] + 0.7152 * rgb[3 * i + 1] + 0.0722 * rgb[3 * i + 2];
  let bright = 0, dark = 0;
  const v = new Float32Array(9);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (!mask[i]) continue;
    let k = 0;
    for (let b = -W; b <= W; b += W) for (let a = -1; a <= 1; a++) v[k++] = L[i + b + a];
    v.sort();
    if (L[i] - v[6] > T) bright++;
    else if (v[2] - L[i] > T) dark++;
  }
  return [bright, dark];
}

function carMask(a, b) {
  let m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = Math.abs(a[3 * i] - b[3 * i]) + Math.abs(a[3 * i + 1] - b[3 * i + 1]) + Math.abs(a[3 * i + 2] - b[3 * i + 2]) > 30 ? 1 : 0;
  // closed over three pixels (panels as bright as what is behind them), then two in from the rim
  const pass = (src, want) => {
    const o = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const n = src[i] + src[i - 1] + src[i + 1] + src[i - W] + src[i + W];
      o[i] = want ? +(n > 0) : +(n === 5);
    }
    return o;
  };
  for (let k = 0; k < 3; k++) m = pass(m, 1);
  for (let k = 0; k < 5; k++) m = pass(m, 0);
  return m;
}

async function run(browser, [name, file]) {
  const tods = [...new Set(VIEWS.map((v) => v[2]))];
  return (await Promise.all(tods.map((tod) => views(browser, name, file, tod)))).flat();
}

async function views(browser, name, file, tod) {
  const rows = [];
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
  if (file) await ctx.route((url) => /^\/models\/(cars|bikes)\/[^/]+$/.test(url.pathname) && url.pathname.endsWith(`/${id}.glb`), (r) => r.fulfill({ path: file, contentType: 'model/gltf-binary' }));
  const page = await ctx.newPage();
  const fail = (m) => { console.error(name, tod, m.slice(0, 400)); process.exitCode = 1; };
  require('./asset-errors.cjs')(page, fail);
  page.on('pageerror', (e) => fail('PAGE ERROR ' + e.message));
  page.on('console', (m) => {
    if (/net::ERR_FAILED|Failed to load resource/.test(m.text())) return;
    if (m.type() === 'error' || /validation error|invalid shader|async render pipeline creation failed/i.test(m.text())) fail(m.text());
  });
  const settings = { quality: process.env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: tod, masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: 'kirifuri-lakeside', controlsGuide: false, cornerGuide: false, showFps: false, ...JSON.parse(process.env.SET || '{}') };
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
  await page.goto(URL_);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains, .fs-toggle { display: none !important; }' });
  await page.evaluate((car) => {
    const g = window.__game;
    g.startRace({ mode: 'time_attack', carId: car });
    g.countdownT = 0.01;
  }, id);
  await page.waitForFunction(() => window.__game.phase === 'racing', null, { timeout: 180000 });
  for (const [label, , , station, from, to] of VIEWS.filter((v) => v[2] === tod)) {
    await page.evaluate(([s, f, a, step]) => {
      const g = window.__game;
      g.setPaused(true);
      g.player.sim.resetOnTrack(s, 0);
      g.player.proj.index = -1;
      g.chase.reset();
      g.setPaused(false);
      for (let i = 0; i < 45; i++) g.update(1 / 60);
      g.setPaused(true);
      g.update(1 / 60);
      const V = g.camera.position.constructor, root = g.player.visual.root;
      const place = (q) => new V(q[0], q[1] - g.player.sim.rideHeight, q[2]).applyQuaternion(root.quaternion).add(root.position);
      // n frames of the path from frame k on, then the loop stands still for the picture
      window.__path = (k, n) => new Promise((res) => {
        const loop = window.__loop ??= g.renderer.getAnimationLoop();
        let i = 0;
        g.renderer.setAnimationLoop((ms) => {
          const t = (k + i) * step, r = [f[0] - a[0], f[2] - a[2]];
          g.spy = { from: place([a[0] + r[0] * Math.cos(t) + r[1] * Math.sin(t), f[1], a[2] - r[0] * Math.sin(t) + r[1] * Math.cos(t)]), at: place(a) };
          loop(ms);
          if (++i < n) return;
          g.renderer.setAnimationLoop(null);
          res();
        });
      });
      window.__pixel = (q) => {
        const p = place(q).project(g.camera);
        return [(p.x * 0.5 + 0.5) * innerWidth, (0.5 - p.y * 0.5) * innerHeight];
      };
    }, [station, from, to, STEP]);
    // (an upscaler's history and the lamps' pool need some frames on the move)
    await page.evaluate((k) => window.__path(-k, k), 90);
    const shots = [];
    for (let k = 0; k < N; k++) {
      await page.evaluate((j) => window.__path(j, 1), k);
      const at = await page.evaluate((ps) => ps.map((p) => window.__pixel(p.slice(1))), places(label));
      shots.push({ png: await page.screenshot({ type: 'png' }), at });
    }
    // the same frames without the car: which pixels are it
    let bright = 0, dark = 0;
    await page.evaluate(() => { window.__game.player.visual.root.visible = false; });
    for (let k = 0; k < N; k++) {
      await page.evaluate((j) => window.__path(j - 2, 3), k);
      const bare = await sharp(await page.screenshot({ type: 'png' })).removeAlpha().raw().toBuffer();
      const rgb = await sharp(shots[k].png).removeAlpha().raw().toBuffer();
      const [b, d] = dots(rgb, carMask(rgb, bare));
      bright += b / N;
      dark += d / N;
      if (process.env.RAW) fs.writeFileSync(path.join(process.env.RAW, `${id}-${name}-${label}-${k}.png`), shots[k].png);
    }
    await page.evaluate(() => {
      window.__game.player.visual.root.visible = true;
      window.__game.renderer.setAnimationLoop(window.__loop);
    });
    console.log(`${name} ${label}: dots per picture, bright ${bright.toFixed(1)}, dark ${dark.toFixed(1)}`);
    for (const [i, p] of places(label).entries()) {
      const cuts = [];
      for (const s of shots) {
        const left = Math.min(Math.max(Math.round(s.at[i][0]) - CW / 2, 0), W - CW), top = Math.min(Math.max(Math.round(s.at[i][1]) - CH / 2, 0), H - CH);
        cuts.push(await sharp(s.png).extract({ left, top, width: CW, height: CH }).resize(CW * ZOOM, CH * ZOOM, { kernel: 'nearest' }).png().toBuffer());
      }
      rows.push({ name, label, text: p[0], cuts, dots: [bright, dark] });
    }
  }
  await ctx.close();
  return rows;
}

(async () => {
  if (process.env.RAW) fs.mkdirSync(process.env.RAW, { recursive: true });
  const args = ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'];
  const browser = await chromium.launch({ executablePath, headless: true, args });
  const rows = [];
  try {
    const models = (process.env.MODELS || 'now').split(',').map((m) => m.split('@'));
    for (let i = 0; i < models.length; i += 2) rows.push(...(await Promise.all(models.slice(i, i + 2).map((m) => run(browser, m)))).flat());
  } finally {
    await browser.close();
  }
  const GAP = 4, HEAD = 26, cw = CW * ZOOM, ch = CH * ZOOM, width = N * (cw + GAP) + GAP, height = rows.length * (ch + HEAD + GAP) + GAP;
  const layers = [];
  let svg = '';
  rows.forEach((r, j) => {
    const top = GAP + j * (ch + HEAD + GAP), view = VIEWS.find((v) => v[0] === r.label)[1];
    svg += `<text x="${GAP + 4}" y="${top + 19}" font-family="Noto Sans CJK JP, IPAGothic, sans-serif" font-size="16" fill="#e9edf5">${r.name}　${view}　${r.text}　（車全体の点: 明 ${r.dots[0].toFixed(1)}・暗 ${r.dots[1].toFixed(1)} 個/枚）</text>`;
    r.cuts.forEach((c, i) => layers.push({ input: c, left: GAP + i * (cw + GAP), top: top + HEAD }));
  });
  layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${svg}</svg>`), left: 0, top: 0 });
  await sharp({ create: { width, height, channels: 3, background: '#0b111c' } }).composite(layers).jpeg({ quality: 88, mozjpeg: true }).toFile(out);
  console.log(`${out}: ${width}×${height}, ${rows.length} places × ${N} frames`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
