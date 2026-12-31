// Run against review.py's local output in the browser service.
// No game, network, GPU or database is needed.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, executablePath } = require('../../../../frontend/tools/browser.cjs');

async function main() {
  const dir = path.resolve(process.argv[2]);
  const changed = process.argv[3] === '--changed';
  const browser = await chromium.launch({ executablePath, headless:true, args:['--disable-gpu'] });
  try {
    for (const [width, height] of [[1366, 980], [390, 844]]) {
      const page = await browser.newPage({ viewport:{ width, height }, offline:true, hasTouch:width < 400 });
      page.setDefaultTimeout(180000);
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
      assert.equal(await pick.inputValue(), 'tobu30000/dawn-beam');
      const links = await page.locator('header a').evaluateAll(a => a.map(el => el.getAttribute('href')));
      assert.deepEqual(links, ['game.jpg','lamps.jpg','private.jpg','side.jpg']);
      await page.evaluate(list => Promise.all(list.map(url => {
        const img = new Image();
        img.src = url;
        return img.decode();
      })), links);
      await page.screenshot({ path:path.join(dir, 'review-'+width+'.png'), fullPage:true });
      let count = 0;
      const sheets = new Set();
      for (const [name, n] of [['実機',190], ['実車',19], ['造形',61], ['画質',190], ['描画方式',190], ['灯火',50], ['後退',6]]) {
        await button(name).click();
        await ready();
        const choices = await pick.evaluate(el => Array.from(el.options, x => x.value));
        assert.equal(choices.length, n);
        for (let i=0; i<n; i++) {
          if (changed && i !== 0 && i !== n-1 && name !== '実車' &&
              !/^(?:photo_(?:sb26|se52|st35)|[^/]+\/dawn-beam)$/.test(choices[i])) continue;
          await pick.selectOption({ index:i });
          await ready();
          assert.equal(await page.locator('#source').isVisible(), name === '実車');
          const sheet = page.locator('#sheet');
          assert.equal(await sheet.isVisible(), name === '実車');
          if (name === '実車') {
            const href = await sheet.getAttribute('href');
            if (!sheets.has(href)) {
              await sheet.evaluate(link => {
                const image = new Image();
                image.src = link.href;
                return image.decode();
              });
              sheets.add(href);
            }
          }
          count++;
        }
        await button('次の画像').click();
        assert.equal(await pick.evaluate(s => s.selectedIndex), 0);
        await ready();
        await button('前の画像').click();
        assert.equal(await pick.evaluate(s => s.selectedIndex), n-1);
        await ready();
      }
      assert.deepEqual([...sheets], ['tobu30000.jpg', 'tobu30000-isesaki.jpg', 'tobu50000.jpg',
        'tobu50000-isesaki.jpg', 'tobu50000-tj.jpg']);
      await button('実車').click();
      await ready();
      await pick.selectOption('b26');
      await ready();
      await button('造形').click();
      assert.equal(await pick.inputValue(), 'photo_b26');
      await ready();
      await button('実車').click();
      assert.equal(await pick.inputValue(), 'b26');
      await ready();
      for (const [key,value] of [['Home','0'], ['End','100']]) {
        await split.press(key);
        assert.equal(await split.inputValue(), value);
        assert.equal(await page.locator('#stage').evaluate(s=>s.style.getPropertyValue('--cut')), value+'%');
        assert.equal(await page.locator('#aName').isVisible(), value==='100');
        assert.equal(await page.locator('#bName').isVisible(), value==='0');
      }
      const stage = page.locator('#stage');
      for (const mag of [1,2]) {
        await page.locator('#zoom').selectOption(String(mag));
        for (const id of ['#a','#b']) {
          const error = await page.locator(id).evaluate((img, m) =>
            Math.abs(img.getBoundingClientRect().width - m*img.naturalWidth), mag);
          assert(error < .1, 'zoom width '+error);
        }
      }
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
