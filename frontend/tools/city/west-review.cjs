// node tools/city/west-review.cjs <private directory> [--cocoon | --chuo | --tocho | --kita | --kita-garden | --l-tower | --l-deck | --l-stairs | --halc | --halc-north | --halc-cycles] [--views] [--webgl] [--sheets]
// For --halc, add --walk for the medium footway views and --detail for the high doorway views.
// For --halc-north, --detail checks the six additional high-quality frames.
// Logs live beside review/{before,after,gl2,ref}. Only the game goes on the sheets.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const west = {
  views: require('../../../docs/realism/views/west.json'),
  base: '491a1d0e', title: '新宿駅西口　地上と地下の広場', stem: 'west', folder: '',
  names: {
    aerial: ['地上と地下の広場', 'w01'], rim: ['防護柵と仮桁', 'w42'], forecourt: ['西口から中央通りへ', 'w01'],
    islands: ['バス乗り場', 'w01'], lookdown: ['仮囲い越し', 'w42'], balcony: ['工区と地下の接続', 'w21'],
    open: ['天開口', 'w00'], photo: ['駅側から見上げる開口', 'w21'], bays: ['地下の乗り場', 'sw30-13'],
    eye: ['タクシー広場から西へ', 'w21', 'w22'], night: ['開口と高層街', 'w26', 'w00'],
    arrive: ['北坑口から広場へ', 'w21'], north: ['北坑口', 'w21'], loop: ['地下広場を南へ', 'w21'],
    south: ['南坑口', 'w21'], leave: ['南坑口から坑内へ', 'w21'], between: ['仮設の横桁', 'w21'],
    concourse: ['駅側の照明と養生', 'w43', 'w44'],
  },
  sheets: [
    ['west-rotary', '西口広場　吹き抜けと仮設桁', ['dawn-west-photo', 'night-west-night', 'dawn-west-balcony', 'dawn-west-rim']],
    ['west-b1', '西口地下　中央通りと車寄せ', ['night-west-north', 'dawn-west-south', 'dawn-west-concourse', 'rain-west-loop']],
  ],
};
const { views, base, title: heading, stem, folder, names, sheets: plates, checkExtra, detail, pageName = stem, supplement = 'rain' } =
  process.argv.includes('--halc-cycles') ? require('./halc-cycle-review.cjs') :
  process.argv.includes('--halc-north') ? require('./halc-north-review.cjs') :
  process.argv.includes('--halc') ? require('./halc-review.cjs') :
  process.argv.includes('--l-stairs') ? require('./l-stairs-review.cjs') :
  process.argv.includes('--l-deck') ? require('./l-deck-review.cjs') :
  process.argv.includes('--l-tower') ? require('./l-tower-review.cjs') :
  process.argv.includes('--kita-garden') ? require('./kita-review.cjs').garden :
  process.argv.includes('--kita') ? require('./kita-review.cjs').towers :
  process.argv.includes('--tocho') ? require('./tocho-review.cjs') :
  process.argv.includes('--chuo') ? require('./chuo-review.cjs') :
  process.argv.includes('--cocoon') ? require('./cocoon-review.cjs') : west;
const short = label => label.slice(stem.length + 1);
const rain = new Set(['rim', 'photo', 'north', 'arrive', 'loop', 'south', 'concourse', 'bays', 'night']);
const hours = { night: '夜', dawn: '夜明け', rain: '雨' };
if (!process.argv[2]) throw Error('Pass the private directory');
const root = path.resolve(process.argv[2]), output = path.join(root, 'review');
const times = (label) => stem !== 'west'
  ? views.find(([id]) => id === label)[3].tod ?? ['night', 'dawn', 'rain']
  : rain.has(short(label)) ? ['night', 'dawn', 'rain'] : ['night', 'dawn'];
assert.deepEqual(views.map(([label]) => short(label)).sort(), Object.keys(names).sort());
if (process.argv.includes('--views')) {
  for (const view of views) view[3].tod = times(view[0]);
  fs.writeFileSync(path.join(root, stem + '.json'), JSON.stringify(views));
  process.exit(0);
}
function index(side, prefix = stem) {
  const found = new Map();
  for (const log of fs.readdirSync(root)) {
    if (!log.startsWith(folder + side) || !log.endsWith('.log')) continue;
    let backend;
    for (const line of fs.readFileSync(path.join(root, log), 'utf8').split('\n')) {
      const start = /^the town stands after .* s (webgpu|webgl2)$/.exec(line);
      if (start) backend = start[1];
      const match = /^(night|dawn|rain) ([a-z]+-[a-z0-9]+(?:-[a-z0-9]+)*) (\{.*\})$/.exec(line);
      if (!match || !match[2].startsWith(prefix + '-')) continue;
      const m = JSON.parse(match[3]);
      found.set(match[1] + '-' + match[2] + '-' + m.sha256, { ...m, backend });
    }
  }
  return (key) => {
    const file = path.join(output, folder + side, key + '.jpg');
    const digest = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    const m = found.get(key + '-' + digest);
    assert.ok(m && !m.errors && !m.streetErrors.length && m.near > 0 && m.far > 0, file);
    assert.ok(m.cars > 0 && m.walkers > 0 && m.draws > 0 && m.triangles > 0, file);
    assert.equal(m.backend, side === 'gl2' ? 'webgl2' : 'webgpu', file);
    assert.deepEqual(m.size, [1280, 720], file);
    return m;
  };
}
function checkCamera(key, a, time, from, at, opt, detail = 1) {
  assert.ok(a.hour === time && a.detail === detail && a.fov === opt.fov && a.clock === (opt.clock ?? 1798099792), key);
  assert.ok(a.view.length === 16 && a.view.every(Number.isFinite), key);
  assert.deepEqual(a.view.slice(12, 15), from.map(Number), key + ' origin');
  const direction = at.map((v, i) => from[i] - v);
  direction.forEach((d, i) => assert.ok(Math.abs(d / Math.hypot(...direction) - a.view[8 + i]) < 1e-6, key + ' aim'));
}
const before = index('before'), after = index('after'), gl2 = process.argv.includes('--webgl') && index('gl2');
const rows = [], cameras = {};
for (const [label, from, at, opt] of views) {
  const [title, ...refs] = names[short(label)];
  for (const time of times(label)) {
    const key = time + '-' + label;
    const a = before(key), b = after(key);
    checkCamera(key, a, time, from, at, opt, detail);
    for (const m of gl2 ? [b, gl2(key)] : [b]) for (const field of ['hour', 'detail', 'size', 'at', 'view', 'fov', 'clock'])
      assert.deepEqual(a[field], m[field], key + ' ' + field);
    rows.push({
      key, title, label, time, hour: hours[time], fov: b.fov, at: b.at, renderer: 'WebGPU',
      quality: ['低画質', '中画質', '高画質', '最高画質'][b.detail], second: opt.clock,
      refs: refs.map((id) => 'ref/' + id + '.jpg').filter((f) => fs.existsSync(path.join(output, f))),
    });
    cameras[key] = { fov: b.fov, view: b.view };
  }
}
checkExtra?.(index, checkCamera);
const html = fs.readFileSync(path.join(__dirname, 'entrance-review.html'), 'utf8')
  .replace("side + '/' + row.key", JSON.stringify(folder) + " + side + '/' + row.key");
// The slider needs all its times of day available for every place on a page.
const pages = [[pageName, 1366], [pageName + '-' + supplement, 390]];
for (const [page] of pages) {
  const list = rows.filter(({ time }) => (time === supplement) === (page !== pageName));
  const manifest = JSON.stringify({ title: heading, previous: base, rows: list }).replaceAll('<', '\\u003c');
  fs.writeFileSync(path.join(output, page + '.html'), html.replace('<!--manifest-->', () => manifest));
}
fs.writeFileSync(path.join(output, folder + 'cameras.json'), JSON.stringify(cameras));
console.log(rows.length, 'paired viewpoints on WebGPU', gl2 ? 'also checked against WebGL 2' : '');

// Draw side-by-side sheets from game frames only. Open the two private
// references through ordinary links, never incorporating them into a sheet.
async function sheets() {
  const { chromium } = require('../browser.cjs');
  const { pathToFileURL } = require('node:url');
  const browser = await chromium.launch({ headless: true, executablePath: chromium.executablePath() });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', r => errors.push(r.url()));
    for (const [name, width] of pages) {
      await page.setViewportSize({ width, height: 884 });
      await page.goto(pathToFileURL(path.join(output, name + '.html')).href);
      const count = await page.evaluate(async () => {
        const el = id => document.getElementById(id);
        const decode = () => Promise.all([el('before').decode(), el('after').decode()]);
        const { rows: list } = JSON.parse(el('images').textContent);
        for (const row of list) {
          await decode();
          if (el('place').value !== row.label) {
            el('place').value = row.label;
            el('place').dispatchEvent(new Event('change'));
            await decode();
          }
          el(row.time).click();
          await decode();
          if (!row.quality || el('quality').textContent !== row.quality) throw Error('Quality mismatch ' + row.key);
          if (row.second !== undefined && !el('info').textContent.includes(String(row.second))) throw Error('Clock mismatch ' + row.key);
          for (const side of ['before', 'after']) {
            const image = el(side);
            if (image.naturalWidth !== 1280 || image.naturalHeight !== 720 || !image.src.endsWith('/' + row.key + '.jpg'))
              throw Error('Frame mismatch ' + row.key);
          }
          if (document.documentElement.scrollWidth > innerWidth) throw Error('Review width');
        }
        el('split').value = 25;
        el('split').dispatchEvent(new Event('input'));
        if (!el('before').style.clipPath.includes('75%')) throw Error('Split failed');
        return list.length;
      });
      console.log(name, count, 'checked at', width);
    }
    const out = path.resolve(__dirname, '../../../docs/visuals/city');
    for (const [name, title, keys] of plates) {
      // The slider opens ordinary local image links. The canvas gets only
      // the selected game frames as bytes, since local files have opaque origins.
      const list = keys.map(key => {
        const frame = side => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(output, folder + side, key + '.jpg')).toString('base64');
        const { title, hour, fov } = rows.find(row => row.key === key);
        return { title, hour, fov, before: frame('before'), after: frame('after') };
      });
      const data = await page.evaluate(async ({ title, list, base }) => {
        const c = document.createElement('canvas'), g = c.getContext('2d');
        const w = 816, h = 459, margin = 24, gap = 16, head = 98, step = h + 55;
        c.width = w * 2 + margin * 2 + gap;
        c.height = head + list.length * step + margin;
        const paper = '#111a21', ink = '#edf0ed', faint = '#b0bfc7', newInk = '#97eed2';
        const type = (size, weight = 500) => { g.font = weight + ' ' + size + 'px "Noto Sans CJK JP",sans-serif'; };
        const label = (text, x, y, fill = ink) => { g.fillStyle = fill; g.fillText(text, x, y); };
        g.fillStyle = paper;
        g.fillRect(0, 0, c.width, c.height);
        g.imageSmoothingQuality = 'high';
        type(15, 700);
        label('SHINJUKU     /     WEST     /     01    —    04', margin, 30, newInk);
        type(32, 700);
        label(title, margin, 77);
        type(17);
        label('WebGPU   ·   1280 × 720   ·   同一視点', c.width - 358, 76, faint);
        for (const [n, row] of list.entries()) {
          const top = head + n * step;
          g.fillStyle = '#33444d';
          g.fillRect(margin, top, c.width - margin * 2, 1);
          for (const [i, side] of ['before', 'after'].entries()) {
            const image = new Image();
            image.src = row[side];
            await image.decode();
            const x = margin + i * (w + gap);
            type(19, 700);
            label('0' + (n + 1) + '　' + row.title, x, top + 34);
            type(17);
            label(row.hour + '　｜　' + row.fov + '°', x + 411, top + 34, faint);
            label(i ? '変更後' : base, x + w - 100, top + 34, i ? newInk : faint);
            g.drawImage(image, x, top + 55, w, h);
          }
        }
        return c.toDataURL('image/jpeg', 0.94).split(',')[1];
      }, { title, list, base });
      fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(data, 'base64'));
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
if (process.argv.includes('--sheets')) sheets().catch(e => { console.error(e); process.exitCode = 1; });
