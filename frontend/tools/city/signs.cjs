// Draws what is written on the city's shop fronts, projecting signs, roof boards and traffic signs, and what is stuck on
// its glass.
//   FONTS=<dir> node tools/city/signs.cjs [out dir]     (default public/textures/city) → <sheet>.webp for each sheet of
//   `signs/` (signs, names, more, print, side, glass, big; ONLY=<names> draws some of them), each also at half its size (-1k), and src/game/city/signs.json (per cell: its
//   colours, for the light it throws, and how such a sign is built; those of `big` in bigSigns.json)
// Every shop, bank, hotel and drink here is invented; what is not a name is the plain word for the trade. The traffic
// signs follow the Japanese order on road signs (道路標識令): shapes, colours, figures.
// FONTS holds the unpacked npm packages of the fonts below (SIL Open Font License 1.1, used only to draw these pictures):
//   for f in <names>; do npm pack @fontsource/$f; done, each unpacked into its own folder.
// FOOD=<dir> holds the dishes for the menus, posters and big boards (`tools/blender/city/dishes.py`; for `big` 640 px); without it `print`, `side` and `big` keep their old pictures.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { chromium, executablePath } = require('../browser.cjs');

const FONTS = process.env.FONTS, OUT = process.argv[2] || path.join(__dirname, '../../public/textures/city'), CELLS = path.join(__dirname, '../../src/game/city'), lists = [{ file: path.join(CELLS, 'signs.json'), cells: [] }, { file: path.join(CELLS, 'bigSigns.json'), cells: [] }];
if (!FONTS) {
  console.error('FONTS=<folder of unpacked @fontsource packages> node tools/city/signs.cjs [out dir]');
  process.exit(1);
}
const FAMILIES = {
  'zen-kaku-gothic-new': ['700', '900'], 'shippori-mincho': ['700', '800'], 'dela-gothic-one': ['400'], 'reggae-one': ['400'], 'potta-one': ['400'], 'yusei-magic': ['400'], 'kaisei-decol': ['700'],
  'yuji-syuku': ['400'], 'mochiy-pop-one': ['400'], 'zen-antique': ['400'], 'm-plus-rounded-1c': ['800'], 'rocknroll-one': ['400'],
  'biz-udpgothic': ['400', '700'], 'noto-sans-jp': ['500', '900'], 'noto-serif-jp': ['600', '900'], 'yuji-boku': ['400'], 'zen-maru-gothic': ['700'], 'kaisei-tokumin': ['800'], dotgothic16: ['400'], oswald: ['400', '600'], 'barlow-condensed': ['600'],
};
const SHEETS = ['signs', 'names', 'more', ...(process.env.FOOD ? ['print', 'side', 'glass', 'big'] : [])].filter((s) => !process.env.ONLY || process.env.ONLY.split(',').includes(s));

(async () => {
  const css = Object.entries(FAMILIES).flatMap(([f, weights]) => {
    const dir = fs.readdirSync(FONTS).find((d) => d.startsWith(`fontsource-${f}-`)) ?? f, root = path.resolve(FONTS, dir, fs.existsSync(path.join(FONTS, dir, 'package')) ? 'package' : '.');
    return weights.map((w) => `<link rel="stylesheet" href="file://${root}/${w}.css">`);
  });
  const page0 = path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'signs-')), 'signs.html');
  fs.writeFileSync(page0, `<!doctype html><meta charset="utf-8">${css.join('')}<body></body>`);
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => (console.error(e.stack), (process.exitCode = 1)));
  await page.goto(`file://${page0}`);
  const scripts = ['kit', 'fronts', 'again', 'station', 'names', 'more', 'print', 'side', 'glass', 'big'].map((f) => path.join(__dirname, 'signs', `${f}.js`)).filter((f) => fs.existsSync(f));
  for (const s of scripts) await page.addScriptTag({ path: s });
  // every glyph that is drawn has to be there before (the fonts come in pieces by range of characters)
  const all = [...new Set(scripts.map((s) => fs.readFileSync(s, 'utf8')).join('').match(/[^\x00-\x7f]/g))].join('') + Array.from({ length: 95 }, (_, k) => String.fromCharCode(32 + k)).join('');
  const missing = await page.evaluate(async ([chars, families]) => {
    const name = (f) => [...document.fonts].map((x) => x.family.replace(/["']/g, '')).find((x) => x.toLowerCase().replace(/ /g, '-') === f);
    const none = [];
    for (const [f, weights] of families) for (const w of weights) {
      const n = name(f);
      if (!n || !(await document.fonts.load(`${w} 40px "${n}"`, chars)).length) none.push(`${f} ${w}`);
    }
    return none;
  }, [all, Object.entries(FAMILIES)]);
  if (missing.length) throw new Error(`no font for ${missing.join(', ')}`);
  if (process.env.FOOD) {
    const dishes = Object.fromEntries(fs.readdirSync(process.env.FOOD).filter((f) => f.endsWith('.png')).map((f) => [f.slice(0, -4), `data:image/png;base64,${fs.readFileSync(path.join(process.env.FOOD, f)).toString('base64')}`]));
    await page.evaluate(async (list) => {
      window.DISHES = {};
      for (const [k, url] of Object.entries(list)) {
        const i = new Image();
        i.src = url, await i.decode(), (window.DISHES[k] = i);
      }
    }, dishes);
    // (the travel boards show the game's own courses)
    const own = Object.fromEntries(['kirifuri', 'tenrou', 'autobahn'].map((n) => [n, `data:image/webp;base64,${fs.readFileSync(path.join(__dirname, `../../public/img/courses/${n}.webp`)).toString('base64')}`]));
    await page.evaluate(async (list) => {
      window.OWN = {};
      for (const [k, url] of Object.entries(list)) {
        const i = new Image();
        i.src = url, await i.decode(), (window.OWN[k] = i);
      }
    }, own);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const bytes = (url) => Buffer.from(url.split(',')[1], 'base64');
  // (a sheet with an alpha comes as two pictures: a canvas loses the colours where it is thin)
  const both = async ([rgb, alpha]) => {
    const { data, info } = await sharp(bytes(rgb)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), a = await sharp(bytes(alpha)).removeAlpha().raw().toBuffer();
    for (let k = 0; k < info.width * info.height; k++) data[4 * k + 3] = a[3 * k];
    return sharp(data, { raw: info }).webp({ quality: 86, alphaQuality: 90, effort: 6, smartSubsample: true, exact: true }).toBuffer();
  };
  const save = async (name, url) => fs.writeFileSync(path.join(OUT, name), Array.isArray(url) ? await both(url) : bytes(url));
  for (const s of SHEETS) {
    const p = await page.evaluate((n) => window.SHEETS[n](), s);
    await save(`${s}.webp`, p.big), await save(`${s}-1k.webp`, p.small), (lists[s === 'big' ? 1 : 0].cells).push(...p.cells);
    console.log(`${s}: ${p.cells.length} cells, ${(fs.statSync(path.join(OUT, `${s}.webp`)).size / 1e3).toFixed(0)} kB, half ${(fs.statSync(path.join(OUT, `${s}-1k.webp`)).size / 1e3).toFixed(0)} kB`);
  }
  await browser.close();
  fs.rmSync(path.dirname(page0), { recursive: true });
  for (const { file, cells } of lists) {
    if (!cells.length) continue;
    const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [], regions = new Set(cells.map((c) => c.r));
    cells.push(...old.filter((c) => !regions.has(c.r)));
    fs.writeFileSync(file, `[\n${cells.map((c) => `  ${JSON.stringify(c)}`).join(',\n')}\n]\n`);
  }
})();
