import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { prepare, waitForTitle } from './helpers';

/** A key that stays down as the browser tells it: its press, then the press repeated 30 times a second. */
async function hold(page: Page, key: string, until: () => Promise<boolean>) {
  for (let i = 0; i < 20 || !(await until()); i++) {
    await page.keyboard.down(key);
    await page.waitForTimeout(33);
  }
}
/** A race as the menus start it, without the way through them. */
async function race(page: Page, carId: string) {
  await page.evaluate((carId) => {
    const w = window as any;
    w.__app.setState({ mode: 'time_attack', carId, carColor: null, paused: false });
    w.__game.startRace({ mode: 'time_attack', carId });
    w.__app.setState({ screen: 'race' });
  }, carId);
  await page.waitForFunction(() => (window as any).__game.phase === 'racing', null, { timeout: 180_000 });
}

test('boots to the title screen and renders the 3D world without errors', async ({ page }) => {
  const errors = await prepare(page);
  await page.goto('/');
  await expect(page.locator('.boot')).toBeVisible();
  await waitForTitle(page);
  const stats = await page.evaluate(() => {
    const g = (window as any).__game;
    return { lamps: g.scenery.lamps.length, trackLength: g.track.length };
  });
  expect(stats.lamps).toBeGreaterThan(30);
  expect(stats.trackLength).toBeGreaterThan(3000);
  // the canvas actually draws something (not a blank frame)
  const shot = await page.locator('.game-canvas canvas').screenshot();
  expect(shot.byteLength).toBeGreaterThan(20_000);
  expect(errors).toEqual([]);
});

test('menu navigation, settings persistence and controls screen', async ({ page }) => {
  await prepare(page);
  await page.goto('/');
  await waitForTitle(page);
  // fullscreen on and off: the button, then the F key
  await page.locator('.fs-toggle').click();
  await page.waitForFunction(() => !!document.fullscreenElement);
  await expect(page.locator('.fs-toggle')).toHaveText('全画面終了');
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => !document.fullscreenElement);
  await page.keyboard.press('Enter');
  await expect(page.locator('.menu-list li.active')).toContainText('TIME ATTACK');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.menu-list li.active')).toContainText('RIVAL BATTLE');

  await page.locator('.menu-list li', { hasText: 'SETTINGS' }).click();
  // conditions and gearbox are chosen before each race now, not here
  await expect(page.locator('.settings-list')).not.toContainText('時間帯');
  await expect(page.locator('.settings-list')).not.toContainText('トランスミッション');
  const corner = page.locator('.settings-list li', { hasText: 'コーナー予告' });
  await expect(corner).toContainText('オン');
  await corner.locator('button[aria-label="increase"]').click();
  await expect(corner).toContainText('オフ');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('touge-settings')!).state.cornerGuide);
  expect(stored).toBe(false);
  // the interface's motion can be switched off: the app then only fades (and takes it back on again)
  const motion = page.locator('.settings-list li', { hasText: 'UI アニメーション' });
  await expect(motion).toContainText('オン');
  await expect(page.locator('.app')).not.toHaveClass(/motion-off/);
  await motion.locator('button[aria-label="increase"]').click();
  await expect(motion).toContainText('オフ');
  await expect(page.locator('.app')).toHaveClass(/motion-off/);
  await motion.locator('button[aria-label="increase"]').click();
  await expect(page.locator('.app')).not.toHaveClass(/motion-off/);
  // the rain has a volume of its own: full by default, a step down is kept
  const rain = page.locator('.settings-list li', { hasText: '雨音' });
  await expect(rain).toContainText('100%');
  await rain.locator('button[aria-label="decrease"]').click();
  await expect(rain).toContainText('90%');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('touge-settings')!).state.rainVolume)).toBe(0.9);
  // the shell: the trail says where this is, its back button is the Esc key
  await expect(page.locator('.shell-top .trail li.now')).toContainText('設定');
  await page.locator('.shell-nav .touch-back').click();
  await expect(page.locator('.menu-list')).toBeVisible();
  // back in the menu, the focus is on the row left through, not on the top again
  await expect(page.locator('.menu-list li.active')).toContainText('SETTINGS');
  await expect(page.locator('.shell-top .trail li.now')).toContainText('メインメニュー');
  await page.locator('.menu-list li', { hasText: 'CONTROLS' }).click();
  await expect(page.locator('.controls-table').first()).toContainText('サイドブレーキ');
  // each kind of vehicle has its own rows, under its tab (the keys walk them)
  await page.locator('.controls [role=tab]', { hasText: '戦車' }).click();
  await expect(page.locator('.controls-table').first()).toContainText('射撃');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.controls [role=tab][aria-selected=true]')).not.toHaveText('戦車');
  // (a screen on its way out is not in the document any more: one screen at a time for every selector)
  await page.keyboard.press('Escape');
  await expect(page.locator('.overlay > .screen')).toHaveCount(1);

  // car list: figures of every car, dragging turns the camera around it
  await page.locator('.menu-list li', { hasText: 'CAR LIST' }).click();
  await expect(page.locator('.cars .car-name')).toHaveText('SPRINTER TRUENO AE86');
  await expect(page.locator('.spec-table')).toContainText('最高出力');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.cars .car-name')).toHaveText('SILVIA spec-R (S15)');
  // (the car stands there a moment after its name: a view dragged before that is the title's, not the garage's)
  await expect.poll(() => page.evaluate(() => { const g = (window as any).__game; return g.phase === 'garage' && g.garageCar?.spec.id; }), { timeout: 60_000 }).toBe('s15');
  await page.mouse.move(300, 300);
  await page.mouse.down();
  await page.mouse.move(380, 320, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => (window as any).__game.garageOrbit !== null)).toBe(true);
  // the joke entries follow the cars and bikes: two to the left of the S15 is the last one, the cockroach, then the L0
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.cars .car-name')).toHaveText('ゴキブリ');
  await expect(page.locator('.spec-table')).toContainText('6本脚');
  await expect.poll(() => page.evaluate(() => !!(window as any).__game.garageCar?.rig.creature), { timeout: 60_000 }).toBe(true);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.cars .car-name')).toHaveText('L0系');
  await expect(page.locator('.train-badge')).toBeVisible();
  await expect(page.locator('.spec-table')).toContainText('起動加速度');
  await expect.poll(() => page.evaluate(() => !!(window as any).__game.garageCar?.rig.train), { timeout: 60_000 }).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu-list')).toBeVisible();
});

test('a click during a screen wipe acts at once', async ({ page }) => {
  await prepare(page);
  await page.goto('/');
  await waitForTitle(page);
  await page.waitForTimeout(1500); // (the wipe from the boot screen is over)
  // the wipe slowed twenty times (4.8 s): a click by coordinates, which waits for nothing, falls inside it
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.05 });
  await page.keyboard.press('Enter');
  const row = (await page.locator('.menu-list li', { hasText: 'SETTINGS' }).boundingBox())!;
  // the row's right end is the last part the wipe uncovers: the screen is under the pointer there already
  const x = row.x + row.width - 6, y = row.y + row.height / 2;
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.menu-list'), [x, y])).toBe(true);
  // (the wipe really is still running when the click is made: else this test would pass with nothing to show)
  const wiping = () => page.evaluate(() => document.querySelector('.wipe-scan')!.getAnimations().some((a) => a.playState === 'running'));
  expect(await wiping()).toBe(true);
  await page.mouse.click(x, y);
  await expect(page.locator('.settings-list')).toBeVisible({ timeout: 3000 });
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
});

test('ranking shows the seeded CPU drivers from the Laravel API', async ({ page }) => {
  await prepare(page);
  await page.goto('/');
  await waitForTitle(page);
  await page.keyboard.press('Enter');
  await page.locator('.menu-list li', { hasText: 'RANKING' }).click();
  await expect(page.locator('.lb-table tbody tr').first()).toBeVisible();
  await expect(page.locator('.lb-table')).toContainText('朧');
  await page.locator('.tabs button', { hasText: 'IMPREZA WRX STI' }).click();
  await expect(page.locator('.lb-table tbody tr td:nth-child(3)').first()).toHaveText('IMPREZA WRX STI');
});

test('ranking without the server: says what happened, and a retry brings the list back', async ({ page }) => {
  await prepare(page);
  await page.route('**/leaderboard**', (route) => route.abort());
  await page.goto('/');
  await waitForTitle(page);
  await page.keyboard.press('Enter');
  await page.locator('.menu-list li', { hasText: 'RANKING' }).click();
  await expect(page.locator('.lb-msg.error')).toContainText('ランキングを取得できませんでした');
  await expect(page.locator('.lb-table')).toHaveCount(0);
  await page.unroute('**/leaderboard**');
  await page.locator('.lb-msg.error button', { hasText: '再試行' }).click();
  await expect(page.locator('.lb-table tbody tr').first()).toBeVisible();
  await expect(page.locator('.lb-msg.error')).toHaveCount(0);
});

test('time attack: full autodriven run, results and online submission', async ({ page }) => {
  // (a frame takes over a second on the software renderer, and a frame carries at most 0.67 s of the race at this
  // timescale: the lap of 1:54 then takes three to four minutes. The same build took 3 minutes on 11-10 and over 4
  // on 11-11 on the same machine)
  test.setTimeout(600_000);
  await prepare(page);
  await page.goto('/?autodrive=1&timescale=10');
  await waitForTitle(page);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter'); // TIME ATTACK
  await expect(page.locator('.crs-row.active')).toContainText('OBORO PASS');
  await page.keyboard.press('Enter'); // default course
  await expect(page.locator('.cond-row.active')).toContainText('深夜・晴れ');
  await page.keyboard.press('Enter'); // conditions as last time
  await expect(page.locator('.car-name')).toHaveText('SPRINTER TRUENO AE86');
  await page.locator('.cta', { hasText: 'この車に決定' }).click();
  await expect(page.locator('.choice-card.active')).toContainText('AT');
  await page.keyboard.press('Enter'); // gearbox as last time
  await expect(page.locator('.hud')).toBeVisible();
  await page.waitForFunction(() => (window as any).__game.phase === 'racing', null, { timeout: 120_000 });
  // the camera goes with the car (it once stayed where the garage had it, and every other check still passed)
  await page.waitForFunction(() => (window as any).__game.hud.progress > 0.04, null, { timeout: 240_000 });
  expect(await page.evaluate(() => { const g = (window as any).__game; return g.camera.position.distanceTo(g.player.sim.position); })).toBeLessThan(60);
  await expect(page.locator('.results-time')).toBeVisible({ timeout: 480_000 });
  const time = await page.locator('.results-time').textContent();
  expect(time).toMatch(/^[1-3]:\d\d\.\d{3}$/);
  // first submission asks for a name
  const name = `E2E-${Date.now() % 100000}`;
  await page.locator('.name-form input').fill(name);
  await page.locator('.name-form button[type="submit"]').click();
  await expect(page.locator('.online-msg.ok')).toContainText('ONLINE RANK');
  // the replay goes round the car by itself; the photo mode holds it still, and it goes on where it was
  await page.locator('.results-actions button', { hasText: 'リプレイ' }).click();
  await expect(page.locator('.replay-tag')).toBeVisible();
  const replay = () => page.evaluate(() => { const g = (window as any).__game; return { t: g.replayTime as number, photo: !!g.photo, fov: g.camera.fov as number }; });
  await expect.poll(async () => (await replay()).t, { timeout: 120_000 }).toBeGreaterThan(1);
  await page.keyboard.press('k');
  await expect(page.locator('.ph-panel')).toBeVisible({ timeout: 60_000 });
  const held = await replay();
  expect(held.photo).toBe(true);
  await page.waitForTimeout(1500);
  expect((await replay()).t).toBe(held.t);
  // (what will be printed on it: the course and the car of the run)
  await expect(page.locator('.ph-letters')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.ph-panel')).toHaveCount(0);
  await expect(page.locator('.replay-tag')).toBeVisible();
  await expect.poll(async () => (await replay()).t, { timeout: 60_000 }).toBeGreaterThan(held.t);
  expect((await replay()).photo).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.locator('.results-time')).toBeVisible({ timeout: 60_000 });
  // and the run appears in the ranking
  await page.locator('.results-actions button', { hasText: 'ランキング' }).click();
  await expect(page.locator('.lb-table')).toContainText(name);
});

test('ghost battle against a CPU ghost', async ({ page }) => {
  await prepare(page);
  await page.goto('/?autodrive=1&timescale=4');
  await waitForTitle(page);
  await page.keyboard.press('Enter');
  await page.locator('.menu-list li', { hasText: 'GHOST BATTLE' }).click();
  await page.locator('.crs-row', { hasText: 'OBORO PASS' }).click();
  await page.locator('.cond-row', { hasText: '深夜・晴れ' }).click();
  const row = page.locator('.lb-table tbody tr', { hasText: '朧' });
  await row.locator('button', { hasText: '挑戦' }).click();
  await page.locator('.cta', { hasText: 'この車に決定' }).click();
  await page.locator('.choice-card', { hasText: 'オートマチック' }).click();
  // (the race starts once the ghost is fetched and its car built: over 30 s on the software renderer at times)
  await expect(page.locator('.ghost-tag')).toContainText('朧', { timeout: 90_000 });
  await page.waitForFunction(() => (window as any).__game.phase === 'racing', null, { timeout: 120_000 });
  await page.waitForFunction(() => (window as any).__game.hud.ghostProgress > 0.05, null, { timeout: 120_000 });
});

test('rival battle starts with an AI opponent and can be paused', async ({ page }) => {
  await prepare(page);
  await page.goto('/?autodrive=1&timescale=4');
  await waitForTitle(page);
  await page.keyboard.press('Enter');
  await page.locator('.menu-list li', { hasText: 'RIVAL BATTLE' }).click();
  await page.locator('.crs-row', { hasText: 'OBORO PASS' }).click();
  // rain, manual gearbox: both reach the race
  await page.locator('.cond-row', { hasText: '深夜・雨' }).click();
  await page.locator('.cta', { hasText: 'この車に決定' }).click();
  await page.locator('.choice-card', { hasText: 'マニュアル' }).click();
  await page.locator('.rival-card.ace').click();
  await expect(page.locator('.versus')).toContainText('高嶺 遼');
  // the rival says something before the start (no model on the test stack: one of the game's own lines)
  await expect(page.locator('.vs-line')).toHaveText(/^「.+」$/, { timeout: 120_000 });
  const setup = await page.evaluate(() => {
    const g = (window as any).__game;
    return { tod: g.timeOfDay, auto: g.player.sim.autoShift, wet: g.weatherGrip < 1 };
  });
  expect(setup).toEqual({ tod: 'rain', auto: false, wet: true });
  await page.waitForFunction(() => (window as any).__game.phase === 'racing', null, { timeout: 120_000 });
  await page.waitForFunction(() => (window as any).__game.hud.rivalProgress > 0.02, null, { timeout: 120_000 });
  expect(await page.evaluate(() => { const g = (window as any).__game; return g.camera.position.distanceTo(g.player.sim.position); })).toBeLessThan(60);
  // (paused at 180 km/h, with the speed lines along the edges)
  await page.evaluate(() => { const g = (window as any).__game; g.player.sim.resetOnTrack(g.player.proj.s, 0, 50); });
  await page.waitForFunction(() => { const g = (window as any).__game, fast = g.hud.speedKmh > 140; if (fast) g.setPaused(true); return fast; });
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-title')).toBeVisible();
  const still = () => page.evaluate(() => ({ time: (window as any).__game.hud.raceTime, lines: (document.querySelector('.speedlines') as HTMLCanvasElement).toDataURL() }));
  await page.waitForTimeout(300);
  const before = await still();
  await page.waitForTimeout(1500);
  expect(await still()).toEqual(before);
  // the photo mode out of the pause: another lens, a picture that lies in a file, and back into the same pause
  const view = () => page.evaluate(() => { const g = (window as any).__game, p = g.photo; return { mm: p?.mm ?? null, fov: g.camera.fov, paused: g.paused, time: g.hud.raceTime }; });
  await page.locator('.pause li', { hasText: 'フォトモード' }).click();
  await expect(page.locator('.ph-panel')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.pause-title')).toBeHidden();
  const first = await view();
  expect(first).toMatchObject({ mm: 50, paused: true });
  // (what the mouse and the keys do stands inside the list's frame)
  expect(await page.locator('.ph-hints').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.ph-rows li').first()).toContainText('70 mm');
  await expect.poll(async () => (await view()).fov, { timeout: 60_000 }).toBeLessThan(first.fov - 4);
  // (with each copy made of the game's picture: through which lens it was seen)
  await page.evaluate(() => {
    const w = window as any, draw = CanvasRenderingContext2D.prototype.drawImage as (...a: unknown[]) => void;
    w.__through = [];
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
      if (a[0] === w.__game.renderer.domElement) w.__through.push(w.__game.photo?.mm ?? 'the race\'s own');
      draw.apply(this, a);
    };
  });
  const file = page.waitForEvent('download', { timeout: 120_000 });
  // (left at once: what is saved is still what was in the frame)
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  const taken = await file, head = fs.readFileSync(await taken.path());
  expect(await page.evaluate(() => (window as any).__through)).toEqual([70, 70]);
  expect(taken.suggestedFilename()).toMatch(/^touge-nocturne-\d{8}-\d{6}\.jpg$/);
  // (a JPEG with a picture in it: one colour all over would be a few kilobytes)
  expect(head.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  expect(head.length).toBeGreaterThan(20_000);
  await expect(page.locator('.ph-panel')).toHaveCount(0);
  await expect(page.locator('.pause-title')).toBeVisible();
  expect(await view()).toMatchObject({ mm: null, paused: true, time: before.time });
  // in again and out by the gamepad in the hands, the second of two: the first only lies there
  await page.evaluate(() => {
    const pads = [0, 1].map((index) => ({ index, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }));
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
    (window as any).__pad = pads[1];
  });
  const button = async (k: number) => {
    for (const pressed of [true, false]) {
      await page.evaluate(([k, on]) => { (window as any).__pad.buttons[k as number] = { pressed: on, value: Number(on) }; }, [k, pressed]);
      await page.waitForTimeout(200);
    }
  };
  await page.waitForTimeout(200);
  await button(0);
  await expect(page.locator('.ph-panel')).toBeVisible({ timeout: 60_000 });
  await button(1);
  await expect(page.locator('.ph-panel')).toHaveCount(0);
  await expect(page.locator('.pause-title')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-title')).toBeHidden();
});

test('a key held down acts once: one screen further, the pause menu opened and not closed again', async ({ page }) => {
  await prepare(page);
  await page.goto('/?autodrive=1&timescale=4');
  await waitForTitle(page);
  const always = async () => true;
  await hold(page, 'Enter', always);
  await page.keyboard.up('Enter');
  await expect(page.locator('.shell-top .trail li.now')).toContainText('メインメニュー');
  await expect(page.locator('.menu-list li.active')).toContainText('TIME ATTACK');
  // (along a list it does move on)
  const passed = page.evaluate(() => new Promise<number>((done) => {
    const seen = new Set<string>(), list = document.querySelector('.menu-list')!;
    new MutationObserver(() => {
      seen.add(list.querySelector('li.active')?.textContent ?? '');
      if (seen.size > 3) done(seen.size);
    }).observe(list, { subtree: true, attributes: true });
  }));
  await hold(page, 'ArrowDown', always);
  await page.keyboard.up('ArrowDown');
  expect(await passed).toBe(4);
  await race(page, 'hayate');
  await page.evaluate(() => {
    const w = window as any;
    let was = false;
    w.__turns = 0;
    w.__app.subscribe((s: { paused: boolean }) => {
      if (s.paused !== was) w.__turns++;
      was = s.paused;
    });
  });
  await hold(page, 'Escape', always);
  await page.keyboard.up('Escape');
  expect(await page.evaluate(() => (window as any).__turns)).toBe(1);
  await expect(page.locator('.pause-title')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-title')).toBeHidden();
  // an online race goes on behind its menu: W is the vehicle's and leaves the selection alone, the arrows are the menu's
  await page.evaluate(() => (window as any).__app.setState({ mode: 'online' }));
  const panel = () => page.evaluate(() => (window as any).__game.input.panel);
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause li.active')).toHaveText('レースに戻る');
  expect(await panel()).toBe(true);
  for (const key of ['KeyS', 'KeyW', 'KeyS']) await page.keyboard.press(key);
  await expect(page.locator('.pause li.active')).toHaveText('レースに戻る');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.pause li.active')).toHaveText('リタイアしてルームを出る');
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-title')).toBeHidden();
  expect(await panel()).toBe(false);
});

test('the instruments are whole after the window has changed its size', async ({ page }) => {
  await prepare(page);
  await page.goto('/');
  await waitForTitle(page);
  await race(page, 'su7');
  await page.evaluate(() => (window as any).__game.setPaused(true));
  // (what moves is on canvases, and what lies over it: they are made anew for another size)
  const fresh = page.locator('.mt-stage:not([data-seen])');
  const painted = async () => {
    await expect(fresh).not.toHaveCount(0, { timeout: 30_000 });
    return fresh.evaluateAll((all) => all.reduce((n, c) => {
      const { width, height, dataset } = c as HTMLCanvasElement;
      dataset.seen = '1';
      return n + (c as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, width, height).data.filter((v, i) => i % 4 === 3 && v > 8).length;
    }, 0));
  };
  const before = await painted();
  await page.setViewportSize({ width: 1100, height: 660 });
  await painted();
  await page.setViewportSize({ width: 1280, height: 720 });
  expect(await painted()).toBeGreaterThan(before * 0.98);
});

test('with motion reduced READY stands on the grid', async ({ page }) => {
  await prepare(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await waitForTitle(page);
  const seen = page.evaluate(() => new Promise<number[]>((done) => {
    const shown: number[] = [];
    const look = () => {
      const count = document.querySelector<HTMLElement>('.countdown');
      if (count?.dataset.n === 'READY') shown.push(Number(getComputedStyle(count.querySelector('b')!).opacity));
      else if (shown.length) return done(shown);
      requestAnimationFrame(look);
    };
    look();
  }));
  await race(page, 'hayate');
  expect(Math.min(...(await seen))).toBe(1);
});

test('a start pressed twice begins one race, and leaving the screen takes it back', async ({ page }) => {
  await prepare(page);
  await page.goto('/');
  await waitForTitle(page);
  await page.evaluate(() => {
    const w = window as any, g = w.__game, prepareRace = g.prepareRace.bind(g), startRace = g.startRace.bind(g);
    // (preparing takes as long as on a machine that has not seen the vehicles yet)
    g.prepareRace = async (cfg: unknown) => {
      await new Promise((r) => setTimeout(r, 1500));
      return prepareRace(cfg);
    };
    w.__starts = 0;
    g.startRace = (cfg: unknown) => {
      w.__starts++;
      startRace(cfg);
    };
    w.__app.setState({ mode: 'time_attack', carId: 'hayate', carColor: null, screen: 'transmission' });
  });
  const starts = () => page.evaluate(() => (window as any).__starts);
  await expect(page.locator('.choice-card.active')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await expect(page.locator('.cta', { hasText: 'この車に決定' })).toBeVisible();
  await page.waitForTimeout(4000);
  expect(await starts()).toBe(0);
  await page.locator('.cta', { hasText: 'この車に決定' }).click();
  await expect(page.locator('.choice-card.active')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.busy-mark')).toContainText('スタートの準備');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.phase === 'countdown', null, { timeout: 120_000 });
  await page.waitForTimeout(2500);
  expect(await starts()).toBe(1);
});

test('the accelerator held over the finish line writes nothing into the name field', async ({ page }) => {
  await prepare(page);
  await page.goto('/?autodrive=1&timescale=4');
  await waitForTitle(page);
  await race(page, 'hayate');
  // 60 m before the line
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.hud.splits = g.track.sectorSplits.map((_: number, i: number) => 60_000 + i * 1000);
    g.player.sim.resetOnTrack(g.track.finishS - 60, 0, 30);
    g.player.proj.index = -1;
  });
  const field = page.locator('.results.in .name-form input');
  await hold(page, 'KeyW', async () => (await field.count()) > 0);
  await hold(page, 'KeyW', async () => true);
  await page.keyboard.up('KeyW');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await page.keyboard.type('TK');
  await expect(field).toHaveValue('TK');
});

test('a member\'s results: the last taps of the race begin nothing, later ones do', async ({ page }) => {
  await prepare(page);
  // (a member is asked for no name, so the keys go to the card's buttons; the first of them is リトライ)
  await page.route('**/api/auth/me', (r) => r.fulfill({ json: { enabled: true, member: { id: 1, name: 'TK' } } }));
  await page.route('**/api/players/me/save', (r) => r.fulfill({ json: { rev: 1, save: null } }));
  await page.route('**/api/runs', (r) => r.fulfill({ status: 201, json: { rank: 1, total_players: 1, is_personal_best: true, previous_best_ms: null } }));
  await page.goto('/?autodrive=1&timescale=4');
  await waitForTitle(page);
  await race(page, 'hayate');
  await page.evaluate(() => {
    const g = (window as any).__game, w = window as any;
    g.hud.splits = g.track.sectorSplits.map((_: number, i: number) => 60_000 + i * 1000);
    g.player.sim.resetOnTrack(g.track.finishS - 60, 0, 30);
    g.player.proj.index = -1;
    // the handbrake is tapped for a second and more behind the line, whatever the machine's pace
    w.__taps = new Promise<string>((done) => {
      let from = 0, taps = 0;
      const tap = () => {
        const screen = w.__app.getState().screen;
        if (screen === 'results') from ||= performance.now();
        if (from && performance.now() - from > 1300) return done(`${screen}, ${taps > 5 ? 'tapped' : 'not tapped'}`);
        if (from) {
          taps++;
          for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'Space', key: ' ', bubbles: true }));
        }
        setTimeout(tap, 100);
      };
      tap();
    });
  });
  expect(await page.evaluate(() => (window as any).__taps)).toBe('results, tapped');
  await expect(page.locator('.results.in .results-actions .focus')).toHaveText('リトライ');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Enter');
  await expect(page.locator('.results')).toHaveCount(0, { timeout: 60_000 });
  await page.waitForFunction(() => ['countdown', 'racing'].includes((window as any).__game.phase), null, { timeout: 120_000 });
});

test('course select switches to another mountain and its own rivals', async ({ page }) => {
  const errors = await prepare(page);
  await page.goto('/');
  await waitForTitle(page);
  await page.keyboard.press('Enter');
  await page.locator('.menu-list li', { hasText: 'RIVAL BATTLE' }).click();
  // the three passes, the motorway and, last, Edwards AFB
  await expect(page.locator('.crs-row')).toHaveCount(5);
  await expect(page.locator('.crs-row').last()).toContainText('EDWARDS AFB');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.crs-row.active')).toContainText('KIRIFURI LAKESIDE');
  await page.keyboard.press('Enter');
  // the world is rebuilt behind the course loading screen, then the conditions open
  await expect(page.locator('.cond-row.active')).toBeVisible({ timeout: 180_000 });
  const world = await page.evaluate(() => {
    const g = (window as any).__game;
    return { id: g.course.id, length: g.track.length, lamps: g.scenery.lamps.length };
  });
  expect(world.id).toBe('kirifuri-lakeside');
  expect(world.length).toBeGreaterThan(2500);
  expect(world.lamps).toBeGreaterThan(20);
  await page.keyboard.press('Enter');
  await page.locator('.cta', { hasText: 'この車に決定' }).click();
  await page.keyboard.press('Enter');
  await expect(page.locator('.rival-card.rookie')).toContainText('椎名 ほのか');
  // the choice is remembered for the next session
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('touge-settings')!).state.courseId);
  expect(stored).toBe('kirifuri-lakeside');
  expect(errors).toEqual([]);
});

test('car select: tabs by kind, pictures, sorting, favourites, grid keys', async ({ page }) => {
  const errors = await prepare(page);
  await page.goto('/');
  await waitForTitle(page);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter'); // TIME ATTACK
  await expect(page.locator('.crs-row.active')).toContainText('OBORO PASS');
  await page.keyboard.press('Enter');
  await expect(page.locator('.cond-row.active')).toContainText('深夜・晴れ');
  await page.keyboard.press('Enter');
  // every vehicle on the first tab, each with its picture (no fallback tile)
  await expect(page.locator('.vp-tab.on')).toHaveAttribute('data-tab', 'all');
  const all = await page.locator('.vp-tile').count();
  expect(all).toBeGreaterThanOrEqual(18);
  await expect(page.locator('.vp-tab.on i')).toHaveText(String(all));
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.vp-thumb img')].every((i) => i.complete && i.naturalWidth > 0));
  await expect(page.locator('.vp-thumb img')).toHaveCount(all);
  await expect(page.locator('.vp-thumb-none')).toHaveCount(0);
  // measured figures of the highlighted car
  await expect(page.locator('.vp-tile.on')).toHaveAttribute('data-id', 'hayate');
  await expect(page.locator('.vp-bar')).toHaveCount(5);
  await expect(page.locator('.vp-bar').first()).toContainText('秒');
  // ← → step through the list as the old car select did, ↓ ↑ by a row; the garage shows the highlighted one
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.car-name')).toHaveText('SILVIA spec-R (S15)');
  await expect.poll(() => page.evaluate(() => (window as any).__game.garageCar?.spec.id), { timeout: 60_000 }).toBe('s15');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.vp-tile.on')).toHaveAttribute('data-id', 's15');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.car-name')).toHaveText('ゴキブリ');
  // E / Q change the tab: the next one holds the cars only, and the cursor goes to its first
  await page.keyboard.press('KeyE');
  await expect(page.locator('.vp-tab.on')).toHaveAttribute('data-tab', 'car');
  await expect(page.locator('.car-name')).toHaveText('SPRINTER TRUENO AE86');
  await expect(page.locator('.vp-tile[data-id="e5"]')).toHaveCount(0);
  await page.locator('.vp-tab[data-tab="train"]').click();
  await expect(page.locator('.vp-tile').first()).toHaveAttribute('data-id', 'jr209');
  await expect(page.locator('.vp-badge')).toBeVisible();
  // sorted by top speed: the maglev first, its figure on the tile
  await page.locator('.vp-sort[data-sort="speed"]').click();
  await expect(page.locator('.vp-tile').first()).toHaveAttribute('data-id', 'l0');
  await expect(page.locator('.vp-tile[data-id="l0"] .vp-tile-fig')).toHaveText('500 km/h');
  await page.keyboard.press('KeyR'); // the next order
  await expect(page.locator('.vp-sort.on')).toHaveAttribute('data-sort', 'corner');
  await page.locator('.vp-sort[data-sort="default"]').click();
  // favourites: X stars the highlighted vehicle, a tile's star another; they are kept and have their own tab
  await page.keyboard.press('KeyX');
  await page.locator('.vp-tile[data-id="e5"] .vp-star').click();
  await expect(page.locator('.vp-star.on')).toHaveCount(2);
  // (a guest's stars live in the page only: nothing of them is stored; a member's follow the account)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('touge-garage')!).state.favourites)).toEqual([]);
  await page.keyboard.press('KeyE');
  await page.keyboard.press('KeyE'); // その他 → ★
  await expect(page.locator('.vp-tab.on')).toHaveAttribute('data-tab', 'fav');
  await expect(page.locator('.vp-tile')).toHaveCount(2);
  await page.locator('.vp-tile[data-id="e5"] .vp-star').click();
  await expect(page.locator('.vp-tile')).toHaveCount(1);
  // a click highlights, a second one on the same tile confirms
  await page.locator('.vp-tab[data-tab="car"]').click();
  await page.locator('.vp-tile[data-id="shiden"]').click();
  await expect(page.locator('.car-name')).toHaveText('RX-7 (FD3S)');
  await page.locator('.vp-tile[data-id="shiden"]').click();
  await expect(page.locator('.choice-card.active')).toContainText('AT');
  await expect.poll(() => page.evaluate(() => (window as any).__game.garageCar?.spec.id), { timeout: 60_000 }).toBe('shiden');
  // Esc from the gearbox: back in the car select, on the tab and the car left
  await page.keyboard.press('Escape');
  await expect(page.locator('.vp-tab.on')).toHaveAttribute('data-tab', 'car');
  await expect(page.locator('.vp-tile.on')).toHaveAttribute('data-id', 'shiden');
  await page.keyboard.press('Escape');
  await expect(page.locator('.cond-row.active')).toContainText('深夜・晴れ');
  expect(errors).toEqual([]);
});
