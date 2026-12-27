async page => {
  // playwright-cli run-code --filename=check-review.js on the offline review page.
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('requestfailed', r => errors.push(r.url()));
  const photos = {
    30000: ['reference', 'cooler', 'overhead'],
    50000: ['reference', 'cooler', 'overhead'],
    80000: ['reference', 'deck', 'canal'],
    90000: ['reference', 'wide', 'narrow'],
  };
  const modes = {
    model: ['detail', 'roof', 'chase'],
    photo: null,
    game: ['chase', 'offset', 'detail', 'joint'],
    motion: ['road', ...Array.from({length: 10}, (_,i) => 'frame'+i), 'curve'],
  };
  const el = id => page.locator('#'+id);
  let views = 0;

  async function ready() {
    return page.evaluate(async () => {
      const imgs = [...document.images].filter(i => i.offsetWidth > 0);
      await Promise.all(imgs.map(i => i.decode()));
      const [old, now] = [document.getElementById('before'), document.getElementById('after')];
      const baseline = document.getElementById('baseline');
      const pair = imgs.length === 2;
      if (document.documentElement.scrollWidth > window.innerWidth) throw Error('Horizontal overflow');
      if (document.getElementById('status').textContent) throw Error('Image failed to load');
      if (pair && (old.naturalWidth !== now.naturalWidth || old.naturalHeight !== now.naturalHeight))
        throw Error('Mismatched image sizes');
      if (document.getElementById('original').href !== now.src || pair === baseline.hidden ||
          (pair && baseline.href !== old.src)) throw Error('Wrong original or baseline link');
      return { pair, w: now.naturalWidth, h: now.naturalHeight };
    });
  }

  async function select(id, value) {
    await el(id).selectOption(value);
    return ready();
  }

  async function checkSplit() {
    const slider = page.getByRole('slider');
    await slider.focus();
    await slider.press('End');
    if (await slider.inputValue() !== '100') throw Error('Slider end');
    await slider.press('Home');
    await slider.press('ArrowRight');
    if (await slider.inputValue() !== '1') throw Error('Slider keys');
    await slider.fill('50');
    if (await el('stage').evaluate(e => e.style.getPropertyValue('--split')) !== '50%')
      throw Error('Slider position');
  }

  async function checkStep(view) {
    const prev = el('prev'), next = el('next');
    if (!await prev.isVisible() || !await next.isVisible()) throw Error('Missing step button');
    if ((await prev.isDisabled()) !== (view === 'road')) throw Error('Previous step');
    if ((await next.isDisabled()) !== (view === 'curve')) throw Error('Next step');
    if (view === 'frame5') {
      for (const [button, key] of [[prev, 'frame4'], [next, 'frame5']]) {
        await button.click();
        await ready();
        if (await el('view').inputValue() !== key) throw Error('Step to '+key);
      }
    }
  }

  for (const width of [1366, 390]) {
    await page.setViewportSize({width, height: width === 390 ? 844 : 960});
    for (const [id, photoKeys] of Object.entries(photos)) {
      await page.getByRole('button', {name: id+'系', exact: true}).click();
      await ready();
      const links = {'sheet': 'tobu'+id+'-review.jpg', 'motionSheet': 'tobu'+id+'-motion.jpg',
                     'gameIndex': 'game-comparison.jpg'};
      for (const [name, file] of Object.entries(links)) {
        if (await el(name).getAttribute('href') !== file) throw Error('Expected '+file);
        await el(name).evaluate(async a => {
          const img = new Image();
          img.src = a.href;
          await img.decode();
        });
      }
      for (const [mode, keys] of Object.entries(modes)) {
        await select('mode', mode);
        const lines = [id];
        if (mode === 'game' && ['30000','50000'].includes(id)) lines.push(id+'-isesaki');
        if (mode === 'game' && id === '50000') lines.push(id+'-tj');
        if ((await el('line').isVisible()) !== (lines.length > 1)) throw Error('Livery selector');
        for (const line of lines) {
          if (lines.length > 1) await select('line', line);
          for (const view of keys || photoKeys) {
            const {pair, w, h} = await select('view', view);
            const size = mode === 'model' && view !== 'chase' ? 1280 : 1920;
            if (pair !== (mode !== 'motion') || !w || !h ||
                (mode !== 'photo' && (w !== size || h !== size*9/16)))
              throw Error([id, mode, view, pair, w, h].join(' '));
            if (pair) await checkSplit();
            else await checkStep(view);
            const name = await el('after').getAttribute('src');
            if (mode === 'photo' && (name !== 'aligned/'+id+'/'+view+'-model.png' ||
                await el('before').getAttribute('src') !== 'aligned/'+id+'/'+view+'-photo.jpg'))
              throw Error('Photo layers '+name);
            if (mode === 'game' && !name.startsWith('game-final/'+line+'/')) throw Error('Livery '+name);
            views++;
          }
        }
      }
    }
  }
  if (views !== 200) throw Error('Expected 200 views');
  if (errors.length) throw Error(errors.join(' '));
  return {views, errors};
}
