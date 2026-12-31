// Run against review.py's local output in the browser service.
// No game, network, GPU or database is needed.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, executablePath } = require('../../../../frontend/tools/browser.cjs');

async function main() {
  const dir = path.resolve(process.argv[2]);
  const browser = await chromium.launch({ executablePath, headless:true, args:['--disable-gpu'] });
  try {
    for (const [width, height] of [[1366, 980], [390, 844]]) {
      const page = await browser.newPage({ viewport:{ width, height }, offline:true, hasTouch:width < 400 });
      page.setDefaultTimeout(120000);
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      page.on('requestfailed', r => errors.push([r.url(), r.failure()?.errorText]));
      page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
      await page.goto(pathToFileURL(path.join(dir, 'review.html')).href);
      const pick = page.locator('#view'), split = page.getByRole('slider');
      const button = text => page.getByRole('button', { name:text, exact:true });
      async function ready() {
        await page.evaluate(async () => {
          await Promise.all(Array.from(document.images, img => img.decode()));
          const get = k => document.getElementById(k);
          if (get('status').textContent) throw Error(get('status').textContent);
          if (document.documentElement.scrollWidth > innerWidth) throw Error('Horizontal overflow');
          const a = get('a'), b = get('b');
          if (a.naturalWidth !== b.naturalWidth || a.naturalHeight !== b.naturalHeight)
            throw Error('Image sizes differ');
          if (get('second').href !== b.src) throw Error('Wrong right link');
          if (get('source').hidden ? get('first').href !== a.src : !get('first').href.includes('/ref/'))
            throw Error('Wrong left link');
        });
      }
      await ready();
      const links = await page.locator('header a').evaluateAll(a => a.map(el => el.getAttribute('href')));
      assert.deepEqual(links, ['game.jpg','lamps.jpg','private.jpg','side.jpg','hardware.jpg','profiles.jpg']);
      await page.evaluate(list => Promise.all(list.map(url => {
        const img = new Image();
        img.src = url;
        return img.decode();
      })), links);
      await page.screenshot({ path:path.join(dir, 'review-'+width+'.png'), fullPage:true });
      let count = 0;
      for (const [name, n] of [['実機',51], ['実車',31], ['造形',61], ['画質',51], ['描画方式',51], ['灯火案',14], ['後退',3]]) {
        await button(name).click();
        await ready();
        assert.equal(await pick.locator('option').count(), n);
        for (let i=0; i<n; i++) {
          await pick.selectOption({ index:i });
          await ready();
          assert.equal(await page.locator('#source').isVisible(), name === '実車');
          count++;
        }
        await button('次の画像').click();
        assert.equal(await pick.evaluate(s => s.selectedIndex), 0);
        await ready();
        await button('前の画像').click();
        assert.equal(await pick.evaluate(s => s.selectedIndex), n-1);
        await ready();
      }
      await button('実車').click();
      await ready();
      const points=page.locator('#marks'), dots=page.locator('#overlay circle');
      await pick.selectOption('k04');
      await ready();
      await points.selectOption('max');
      assert.equal(await dots.count(),3);
      assert.match(await page.locator('#readout').innerText(),/44 点.*排障器の外角/);
      await page.screenshot({path:path.join(dir,'residual-'+width+'.png'),fullPage:true});
      await pick.selectOption('c1017a');
      await ready();
      assert.equal(await points.isVisible(),false);
      assert.equal(await dots.count(),0);
      await pick.selectOption('k07');
      await ready();
      await points.selectOption('all');
      assert.equal(await dots.count(),3*51);
      await points.selectOption('leafFoot');
      assert.equal(await dots.count(),3);
      await button('造形').click();
      assert.equal(await pick.inputValue(), 'photo_k07');
      assert.equal(await points.inputValue(),'leafFoot');
      assert.equal(await dots.count(),4);
      await ready();
      await button('実車').click();
      assert.equal(await pick.inputValue(), 'k07');
      assert.equal(await dots.count(),3);
      await ready();
      for (const [key,value] of [['Home','0'], ['End','100']]) {
        await split.press(key);
        assert.equal(await split.inputValue(), value);
        assert.equal(await page.locator('#stage').evaluate(s=>s.style.getPropertyValue('--cut')), value+'%');
      }
      const stage = page.locator('#stage');
      await page.locator('#zoom').selectOption('2');
      await stage.press('ArrowRight');
      assert.equal(await stage.evaluate(s=>s.style.getPropertyValue('--x')), '-48px');
      await stage.scrollIntoViewIfNeeded();
      const box = await stage.boundingBox();
      const x = box.x+box.width*.4, y = box.y+box.height*.5;
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x+77,y+48);
      await page.mouse.up();
      assert.equal(await stage.evaluate(s=>s.style.getPropertyValue('--y')), '48px');
      assert(await stage.evaluate(s=>getComputedStyle(s.querySelector('#overlay')).transform ===
        getComputedStyle(s.querySelector('#a')).transform));
      await points.selectOption('off');
      assert.equal(await dots.count(),0);
      await page.locator('#zoom').selectOption('0');
      assert.equal(await stage.evaluate(s=>s.style.getPropertyValue('--x')), '0px');
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width+' x '+height, count, 'pairs, original links, navigation, zoom and pan OK');
    }
  } finally {
    await browser.close();
  }
}
main().catch(e => { console.error(e); process.exitCode=1; });
