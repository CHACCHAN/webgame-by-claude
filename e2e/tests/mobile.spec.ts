import { expect, test } from '@playwright/test';
import { prepare, waitForTitle } from './helpers';

// a phone held sideways
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

test('phone: menus by taps, back button, a race driven with the touch controls', async ({ page }) => {
  const errors = await prepare(page);
  // (a screen's parts slide in: the place to tap is the one that has stopped moving. Two looks 100 ms apart see the
  // same place while the software renderer has not drawn a frame in between, so the animations are asked first)
  const tap = async (sel: string, text?: string) => {
    const target = page.locator(sel, text ? { hasText: text } : {}).first();
    await target.evaluate(async (el) => {
      for (let n: Element | null = el; n; n = n.parentElement) {
        const running = n.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
        await Promise.all(running.map((a) => a.finished.catch(() => undefined)));
      }
    });
    let box = (await target.boundingBox())!;
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(100);
      const next = (await target.boundingBox())!;
      const still = Math.abs(next.x - box.x) < 0.5 && Math.abs(next.y - box.y) < 0.5;
      box = next;
      if (still) break;
    }
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  };
  await page.goto('/');
  await waitForTitle(page);
  await expect(page.locator('.app')).toHaveClass(/touch/);
  await expect(page.locator('.press-start')).toHaveText('TAP TO START');
  await page.touchscreen.tap(422, 195);
  await expect(page.locator('.menu-list li', { hasText: 'CONTROLS' })).toBeVisible();
  // no Esc key on a phone: the on-screen back button
  await tap('.menu-list li', 'SETTINGS');
  await expect(page.locator('.settings-list')).toBeVisible();
  await tap('.touch-back');
  await expect(page.locator('.menu-list li', { hasText: 'TIME ATTACK' })).toBeVisible();

  await tap('.menu-list li', 'TIME ATTACK');
  await tap('.crs-row');
  await expect(page.locator('.cond-row').first()).toBeVisible({ timeout: 120_000 });
  await tap('.cond-row');
  // the car select: a tab and a tile by taps (a tap on another tile only highlights it), and its button is in view
  // without scrolling
  await expect(page.locator('.cta', { hasText: 'この車に決定' })).toBeInViewport({ timeout: 60_000 });
  await tap('.vp-tab[data-tab="car"]');
  await expect(page.locator('.vp-tab.on')).toHaveAttribute('data-tab', 'car');
  await tap('.vp-tile[data-id="s15"]');
  await expect(page.locator('.car-name')).toHaveText('SILVIA spec-R (S15)');
  await tap('.vp-tile[data-id="hayate"]');
  await expect(page.locator('.car-name')).toHaveText('SPRINTER TRUENO AE86');
  await expect(page.locator('.vp-tabs')).toBeInViewport();
  await expect(page.locator('.cta', { hasText: 'この車に決定' })).toBeInViewport();
  await tap('.cta', 'この車に決定');
  await tap('.choice-card');
  await page.waitForFunction(() => (window as any).__game.phase === 'racing', null, { timeout: 120_000 });
  await expect(page.locator('.tc-pedal.gas')).toBeVisible();

  // hold the accelerator (touch events reach the buttons as pointer events), then steer with a second finger
  const cdp = await page.context().newCDPSession(page);
  const centre = async (sel: string, fx = 0.5) => {
    const b = (await page.locator(sel).first().boundingBox())!;
    return { x: b.x + b.width * fx, y: b.y + b.height / 2 };
  };
  const gas = await centre('.tc-pedal.gas');
  const right = await centre('.tc-steer', 0.8);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gas.x, y: gas.y, id: 1 }] });
  await page.waitForFunction(() => (window as any).__game.player.input.throttle > 0.9, null, { timeout: 10_000 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gas.x, y: gas.y, id: 1 }, { x: right.x, y: right.y, id: 2 }] });
  await page.waitForFunction(() => (window as any).__game.player.input.steer > 0.9, null, { timeout: 10_000 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForFunction(() => (window as any).__game.player.input.throttle === 0, null, { timeout: 10_000 });

  // two fingers on the accelerator: it stays down under the one that is still there
  const one = { ...(await centre('.tc-pedal.gas', 0.3)), id: 1 }, two = { ...(await centre('.tc-pedal.gas', 0.7)), id: 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [one] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [one, two] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [two] });
  expect(await page.evaluate(() => (window as any).__game.input.touch.throttle)).toBe(1);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect(await page.evaluate(() => (window as any).__game.input.touch.throttle)).toBe(0);

  await tap('.tc-btn', 'II');
  await expect(page.locator('.pause-box')).toBeVisible();
  expect(errors).toEqual([]);
});

test('phone: a train begun again from the pause menu has its lever at rest and its reverser forward', async ({ page }) => {
  await prepare(page);
  await page.goto('/');
  await waitForTitle(page);
  await page.evaluate(() => {
    const w = window as any;
    w.__app.setState({ mode: 'time_attack', carId: 'e233', carColor: null });
    w.__game.startRace({ mode: 'time_attack', carId: 'e233' });
    w.__app.setState({ screen: 'race' });
  });
  await expect(page.locator('.tc-lever .mt-board')).toBeVisible({ timeout: 120_000 });
  const asked = () => page.evaluate(() => { const { throttle, brake, way } = (window as any).__game.input.touch; return { throttle, brake, way }; });
  const centre = async (sel: string, fx = 0.5) => {
    const b = (await page.locator(sel).first().boundingBox())!;
    return { x: b.x + b.width * fx, y: b.y + b.height / 2 };
  };
  // backwards at full power (the handle goes from emergency on the left to full power on the right)
  const cdp = await page.context().newCDPSession(page);
  const way = await centre('.tc-pedal.way'), left = await centre('.tc-lever .mt-board', 0.05), right = await centre('.tc-lever .mt-board', 0.95);
  await page.touchscreen.tap(way.x, way.y);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...left, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...right, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect(await asked()).toEqual({ throttle: 1, brake: 0, way: -1 });
  // (it stays there while the pause menu has the controls taken down, on the grid too)
  const menu = async (item: string) => {
    await page.touchscreen.tap(...(Object.values(await centre('.tc-btn[aria-label="pause"]')) as [number, number]));
    await page.locator('.pause li', { hasText: item }).click();
  };
  await menu('レースに戻る');
  await expect.poll(asked).toEqual({ throttle: 1, brake: 0, way: -1 });
  await page.waitForFunction(() => (window as any).__game.phase === 'racing' && (window as any).__game.hud.raceTime > 0.5, null, { timeout: 120_000 });
  await menu('リスタート');
  await page.waitForFunction(() => (window as any).__game.phase === 'countdown', null, { timeout: 120_000 });
  await expect.poll(asked).toEqual({ throttle: 0, brake: 0, way: 1 });
});

test('phone: what an online race in a tank writes on the screen keeps clear of the buttons and of each other', async ({ page }) => {
  await prepare(page);
  await page.goto('/');
  await waitForTitle(page);
  await page.evaluate(() => {
    const w = window as any;
    w.__app.setState({ mode: 'online', carId: 'type10', carColor: null });
    w.__game.startRace({ mode: 'time_attack', carId: 'type10' });
    w.__app.setState({ screen: 'race' });
  });
  await page.waitForFunction(() => (window as any).__game.phase === 'racing' && (window as any).__game.hud.raceTime > 1, null, { timeout: 120_000 });
  // everything at once: five in the race, two sectors behind, a bend ahead
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.paused = true;
    g.hud.online = [0, 1, 2, 3, 4].map((id) => ({ id, slot: id, name: `走り屋 ${id}`, me: id === 1, s: 1500 - id * 230, finMs: null, lost: false }));
    g.hud.splits = [61_234, 122_345];
    g.hud.lastSplitIndex = 1;
    g.hud.lastSplitDelta = null;
    g.hud.corner = { seq: 99, kind: 'hairpin', dir: 1, dist: 120 };
  });
  await expect(page.locator('.corner-note.show')).toBeVisible();
  await expect(page.locator('.online-standings li')).toHaveCount(5);
  await page.waitForTimeout(600);
  const over = await page.evaluate(() => {
    const seen = ['.hud-clock', '.online-standings', '.hud-splits', '.corner-note', '.gun-read', '.hud-br', '.minimap-box', '.tc-top', '.tc-steer', '.tc-gun', '.tc-pedals']
      .map((sel) => ({ sel, el: document.querySelector(sel)! }))
      .filter(({ el }) => Number(getComputedStyle(el).opacity) > 0.05)
      .map(({ sel, el }) => ({ sel, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0);
    return seen.flatMap((a, i) => seen.slice(i + 1)
      .filter((b) => Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 2 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 2)
      .map((b) => `${a.sel} over ${b.sel}`));
  });
  expect(over).toEqual([]);
});

test('phone: the photo mode fits a low screen, and says a picture is saved only when it is', async ({ page }) => {
  await prepare(page);
  await page.goto('/');
  await waitForTitle(page);
  await page.evaluate(() => {
    const w = window as any;
    w.__app.setState({ mode: 'time_attack', carId: 'hayate', carColor: null });
    w.__game.startRace({ mode: 'time_attack', carId: 'hayate' });
    w.__app.setState({ screen: 'race' });
    // the phone's own sheet for a picture: closed again without, then used
    const answers = [() => Promise.reject(new DOMException('closed', 'AbortError')), () => Promise.resolve()];
    w.__sheets = 0;
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: () => answers[w.__sheets++]() });
  });
  await page.waitForFunction(() => (window as any).__game.phase === 'racing', null, { timeout: 120_000 });
  await page.locator('.tc-btn[aria-label="pause"]').click();
  await page.locator('.pause li', { hasText: 'フォトモード' }).click();
  await expect(page.locator('.ph-panel')).toBeVisible({ timeout: 60_000 });
  // (a small phone with the browser's bar over the page)
  await page.setViewportSize({ width: 667, height: 331 });
  await page.waitForTimeout(500);
  const list = (await page.locator('.ph-panel').boundingBox())!;
  expect(list.y).toBeGreaterThanOrEqual(0);
  expect(list.y + list.height).toBeLessThanOrEqual(331);
  const sheets = () => page.evaluate(() => (window as any).__sheets);
  await page.locator('.ph-acts .cta').click();
  await expect.poll(sheets, { timeout: 120_000 }).toBe(1);
  await page.waitForTimeout(500);
  await expect(page.locator('.ph-shot')).toHaveCount(0);
  await page.locator('.ph-acts .cta').click();
  await expect.poll(sheets, { timeout: 120_000 }).toBe(2);
  await expect(page.locator('.ph-shot')).toContainText('保存しました');
});
