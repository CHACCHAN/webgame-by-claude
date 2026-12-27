async page => {
  // playwright-cli run-code --filename=check-review.js on the offline review page.
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('requestfailed', r => errors.push(r.url()));
  const jr = (await page.title()).startsWith('JR');
  const prefix = jr ? '' : 'tobu';
  const photos = jr ? {
    e231: ['hood', 'reference', 'e231-sobu/casing'],
    e233: ['hood', 'reference', 'e233-saikyo/casing', 'e233-keiyo/keiyo'],
    jr209: ['hood', 'reference'],
  } : {
    30000: ['reference', 'cooler', 'overhead'],
    50000: ['reference', 'cooler', 'overhead', '50000-isesaki/vent',
            '50000-isesaki/hatch', '50000-isesaki/reference'],
    80000: ['reference', 'deck', 'canal', 'end'],
    90000: ['reference', 'wide', 'narrow'],
  };
  const variants = {
    30000: ['isesaki'], 50000: ['isesaki','tj'],
    e231: ['joban','sobu','tozai','kinkou'], e233: ['keihin','keiyo','saikyo'], jr209: ['nambu'],
  };
  const modes = {
    model: jr ? ['detail', 'roof', 'chase', 'joint'] : ['detail', 'roof', 'chase'],
    photo: null,
    game: ['chase', 'offset', 'detail', 'joint'],
    motion: ['road', ...Array.from({length: 10}, (_,i) => 'frame'+i), 'curve'],
  };
  if (!jr) modes.quality = modes.game;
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

  const decoded = new Set();
  async function checkLink(link, file) {
    if (await link.getAttribute('href') !== file) throw Error('Expected '+file);
    if (decoded.has(file)) return;
    await link.evaluate(async a => {
      const img = new Image();
      img.src = a.href;
      await img.decode();
    });
    decoded.add(file);
  }

  for (const width of [1366, 390]) {
    await page.setViewportSize({width, height: width === 390 ? 844 : 960});
    for (const file of jr ? ['casings-review.jpg','keiyo-review.jpg'] : ['pinholes.png','seams.png','guard.png']) {
      await checkLink(page.locator('a[href="'+file+'"]'), file);
    }
    for (const [id, photoKeys] of Object.entries(photos)) {
      const series = id.replace(/^jr/,'').toUpperCase()+'系';
      await page.getByRole('button', {name: series, exact: true}).click();
      await ready();
      await checkLink(el('sheet'), prefix+id+'-review.jpg');
      await checkLink(el('gameIndex'), 'game-comparison.jpg');
      for (const [mode, keys] of Object.entries(modes)) {
        await select('mode', mode);
        const lines = [id];
        if (mode === 'game') for (const code of variants[id] || []) lines.push(id+'-'+code);
        if (mode === 'motion' && id === 'e233') lines.push('e233-keiyo');
        if ((await el('line').isVisible()) !== (lines.length > 1)) throw Error('Livery selector');
        for (const line of lines) {
          if (lines.length > 1) await select('line', line);
          if (mode === 'motion') await checkLink(el('motionSheet'), prefix+line+'-motion.jpg');
          for (const view of keys || photoKeys) {
            const {pair, w, h} = await select('view', view);
            const size = mode === 'model' && view !== 'chase' ? 1280 : 1920;
            if (pair !== (mode !== 'motion') || !w || !h ||
                (mode !== 'photo' && (w !== size || h !== size*9/16)))
              throw Error([id, mode, view, pair, w, h].join(' '));
            if (pair) await checkSplit();
            else await checkStep(view);
            const name = await el('after').getAttribute('src');
            const path = view.includes('/') ? view : id+'/'+view;
            const prev = await el('before').getAttribute('src');
            if (mode === 'photo' && (name !== 'aligned/'+path+'-model.png' ||
                prev !== 'aligned/'+path+'-photo.jpg')) throw Error('Photo layers '+name);
            if (mode === 'model' && (name !== 'after/'+path+'.png' || prev !== 'before/'+path+'.png'))
              throw Error('Model '+name);
            if (mode === 'game') {
              const frame = '/'+line+'/edwards-dawn-';
              const base = view === 'offset' ? 'game-final'+frame+'chase.jpg' : 'game-base'+frame+view+'.jpg';
              if (name !== 'game-final'+frame+view+'.jpg' || prev !== base) throw Error('Livery '+name);
            }
            if (mode === 'quality') {
              const frame = '/'+line+'/edwards-dawn-'+view+'.jpg';
              if (name !== 'game-ultra'+frame || prev !== 'game-medium'+frame)
                throw Error('Quality '+name);
              const tags = await el('stage').locator('span').allTextContents();
              if (tags.join('/') !== '中画質/最高画質') throw Error('Quality labels '+tags);
            }
            if (mode === 'motion' && name !== 'motion/'+prefix+line+'-'+view.replace(/^frame/,'')+'.png')
              throw Error('Motion '+name);
            views++;
          }
        }
      }
    }
  }
  if (views !== (jr ? 226 : 240)) throw Error('Unexpected count '+views);
  if (errors.length) throw Error(errors.join(' '));
  return {views, errors};
}
