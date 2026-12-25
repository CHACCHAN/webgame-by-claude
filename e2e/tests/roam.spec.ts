import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { prepare, waitForTitle } from './helpers';

// The free mode (フリーモード) in Shinjuku, with one game and a second player who has no game: straight through the API
// (the game's own channel between vehicles is covered by frontend/tools/roam-smoke.ts and the unit tests). The town's
// data (public/city) are needed for all but the first two tests; a software renderer draws it at about a frame a second.

const CITY = '/city/shinjuku/index.json';

/** into the list of modes, on to フリーモード */
async function freeRoam(page: Page) {
  await page.goto('/?autodrive=1&timescale=4');
  await waitForTitle(page);
  await page.keyboard.press('Enter');
  await page.locator('.menu-list li', { hasText: 'フリーモード' }).click();
  await expect(page.locator('.roam-load')).toBeVisible();
}

/** the free mode as the page has it */
const town = (page: Page) => page.evaluate(() => {
  const g = (window as any).__game, v = (window as any).__roam.store.getState(), h = g.roam?.hud;
  return { phase: g.phase, status: v.status, code: v.code as string, members: v.members.length, asked: !!v.asked, battle: v.battle?.status ?? null, at: h ? [h.x, h.z] as [number, number] : null, race: h?.race?.phase ?? null };
});

/** which parts of the town's loading screen lie over each other, each at the end of its entrance (while the page is busy
    no frame is drawn, and an entrance stands at its first one) */
const overlaps = (page: Page) => page.evaluate(() => {
  const parts = ['.rl-head', '.rl-facts', '.rl-now', '.rl-name', '.boot-console', '.map-credit'].flatMap((name) => {
    const part = document.querySelector(`.roam-load ${name}`);
    part?.getAnimations().forEach((a) => a.finish());
    const box = part?.getBoundingClientRect();
    return box?.width ? [{ name, box }] : [];
  });
  const over = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  return parts.flatMap((p, i) => parts.slice(i + 1).filter((q) => over(p.box, q.box)).map((q) => `${p.name} ${q.name}`));
});

/** A player without a game: in the town, saying where they are, asking and answering. */
async function apiPlayer(request: APIRequestContext, name: string) {
  const { id, token } = await (await request.post('/api/players', { data: { name } })).json();
  const headers = { Authorization: `Bearer ${token}` };
  const call = async (method: 'post' | 'patch' | 'delete', path: string, data: object = {}) => {
    const r = await request[method](`/api/roam${path}`, { data, headers });
    return { status: r.status(), body: await r.json() };
  };
  return {
    id: id as number,
    join: (car: string, code?: string) => call('post', '/join', { city: 'shinjuku', car_id: car, time_of_day: 'night', ...(code ? { code } : {}) }),
    beat: (code: string, x: number, z: number) => call('post', `/${code}/beat`, { x: Math.round(x), z: Math.round(z) }),
    ask: (code: string, to: number, route: object) => call('post', `/${code}/challenges`, { kind: 'sprint', to: [to], time_of_day: 'dawn', route }),
    answer: (code: string, n: number, accept: boolean) => call('post', `/${code}/challenges/${n}/answer`, { accept }),
    finish: (code: string, n: number, ms: number) => call('post', `/${code}/battles/${n}/finish`, { time_ms: ms }),
    leave: (code: string) => call('delete', `/${code}/me`),
  };
}

test('free mode, two players through the API: asked, refused, a sprint, its result', async ({ request }) => {
  const tag = String(Date.now() % 10000);
  const [a, b] = [await apiPlayer(request, `RA${tag}`), await apiPlayer(request, `RB${tag}`)];
  // no fighters in the city
  expect((await a.join('su47')).status).toBe(422);
  const world = await a.join('u9');
  expect(world.status).toBe(200);
  const code = world.body.code as string;
  // (whoever else is on this server drives in the same town)
  expect((await b.join('hayate', code)).body.members.map((m: any) => m.id)).toEqual(expect.arrayContaining([a.id, b.id]));
  await a.beat(code, 0, 900);
  await b.beat(code, 10, 900);
  const route = { start: [0, 900, 0], points: [[0, 900], [0, 1500]], length_m: 600, checkpoints: [], laps: 1 };
  const first = await a.ask(code, b.id, route);
  expect(first.status).toBe(200);
  const asked = first.body.challenges.find((c: any) => c.from === a.id);
  expect(asked).toMatchObject({ kind: 'sprint', status: 'open', time_of_day: 'dawn' });
  await b.answer(code, asked.id, false);
  // (not again at once)
  expect((await a.ask(code, b.id, route)).status).toBeGreaterThanOrEqual(400);
  // the other way round it is welcome
  const back = await b.ask(code, a.id, route), theirs = back.body.challenges.find((c: any) => c.from === b.id && c.status === 'open');
  const yes = await a.answer(code, theirs.id, true), battle = yes.body.battles.find((x: any) => x.racers.some((r: any) => r.id === a.id));
  expect(battle.racers).toHaveLength(2);
  // nobody is home before the green light, nor faster than their vehicle can be
  expect((await a.finish(code, battle.id, 20_000)).status).toBeGreaterThanOrEqual(400);
  for (const p of [a, b]) expect((await p.leave(code)).status).toBe(200);
});

test('free mode: when the town does not come, the screen says so and leads back', async ({ page }) => {
  await prepare(page);
  const mode = page.locator('.menu-list li', { hasText: 'フリーモード' });
  // a line that brings nothing any more: the shell's ◀ 戻る (all there is on a phone) calls the town off
  await page.route('**/city/shinjuku/**', () => {});
  await freeRoam(page);
  await page.locator('.shell-nav .touch-back').click();
  await expect(mode).toBeVisible({ timeout: 240_000 });
  expect(await page.evaluate(() => (window as any).__game.phase)).toBe('attract');
  // a line that is cut
  await page.route('**/city/shinjuku/**', (r) => r.abort());
  await mode.click();
  await expect(page.locator('.notice')).toContainText('街のデータを読み込めませんでした', { timeout: 120_000 });
  await page.locator('.notice button', { hasText: 'モード選択へ' }).click();
  await expect(mode).toBeVisible({ timeout: 240_000 });
  expect(await page.evaluate(() => (window as any).__game.phase)).toBe('attract');
});

test('free mode: into Shinjuku, the menu, the map, a sprint against somebody, and out again', async ({ page, request }) => {
  test.setTimeout(1_800_000);
  const there = await request.get(CITY);
  test.skip(!there.ok() || !/json/.test(there.headers()['content-type'] ?? ''), 'the town\'s data are not on this server');
  const errors = await prepare(page), tag = String(Date.now() % 10000), slow = { timeout: 420_000 };
  await freeRoam(page);
  // the map's sources are named as soon as one is shown; a guest says who they are while the town is built
  await expect(page.locator('.map-credit')).toContainText('国土交通省 PLATEAU');
  await expect(page.locator('.map-credit')).toContainText('© OpenStreetMap contributors');
  // (on a phone held sideways too the form has a place of its own)
  await expect(page.locator('.rl-facts')).toHaveCount(1, slow);
  const size = page.viewportSize()!;
  for (const [width, height] of [[844, 390], [740, 360]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.rl-name')).toBeVisible(slow);
    await expect.poll(() => overlaps(page), slow).toEqual([]);
  }
  await page.setViewportSize(size);
  await page.locator('#roam-name').fill(`RG${tag}`);
  await page.locator('#roam-name').press('Enter');
  // everything but the fighters
  await expect(page.locator('.vp')).toBeVisible(slow);
  await expect(page.locator('.vp-tab[data-tab="car"]')).toBeVisible();
  await expect(page.locator('.vp-tab[data-tab="train"]')).toBeVisible();
  await expect(page.locator('.vp-tab[data-tab="jet"]')).toHaveCount(0);
  await page.locator('.vp .cta', { hasText: 'この車に決定' }).click();
  await expect(page.locator('.cond-row')).toHaveCount(3, slow);
  await page.keyboard.press('Enter');
  await expect(page.locator('.gearbox')).toBeVisible(slow);
  await page.keyboard.press('Enter');
  await expect(page.locator('.hud.rm')).toBeVisible(slow);
  await expect.poll(async () => (await town(page)).status, slow).toBe('online');
  await expect(page.locator('.rm-street')).not.toBeEmpty(slow);

  // the pause menu; the town's code is for friends
  const me = await town(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.roam-menu')).toContainText('街を出る', slow);
  await page.locator('.roam-menu li', { hasText: '別の街へ移る' }).click();
  await expect(page.locator('.roam-code')).toContainText(me.code);
  await page.locator('.roam-code .ol-code').fill('ZZZZZ');
  await page.locator('.roam-code button[type=submit]').click();
  await expect(page.locator('.roam-code .rp-why')).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press('Escape');
  // the map, with its sources on it
  await page.locator('.roam-menu li', { hasText: '地図を開く' }).click();
  await expect(page.locator('.roam-map .map-credit')).toContainText('© OpenStreetMap contributors');
  await page.keyboard.press('Escape');
  await expect(page.locator('.roam-map')).toHaveCount(0);
  // the photo mode: this machine's town stands still and nothing of the HUD is in the picture; then it goes on by the shared clock
  const clock = () => page.evaluate(() => (window as any).__game.city.clock() as number);
  await page.keyboard.press('KeyK');
  await expect(page.locator('.ph-panel')).toBeVisible(slow);
  await expect(page.locator('.rm-street')).toBeHidden();
  await expect(page.locator('.ph-letters')).toHaveAttribute('aria-label', /© OpenStreetMap contributors/);
  const still = await clock();
  await page.waitForTimeout(1500);
  expect(await clock()).toBe(still);
  await page.keyboard.press('KeyK');
  await expect(page.locator('.ph-panel')).toHaveCount(0);
  await expect(page.locator('.rm-street')).toBeVisible(slow);
  expect(await clock()).toBeGreaterThan(still + 1400);

  // somebody comes in by the code, stands beside us and asks
  const other = await apiPlayer(request, `RO${tag}`);
  expect((await other.join('u9', me.code)).status).toBe(200);
  await expect(page.locator('.rm-status')).toContainText('人が走行中', { timeout: 60_000 });
  const plan = await page.evaluate(async () => {
    const r = (window as any).__game.roam;
    for (const o of r.offers(0)) {
      const p = await r.plan(o.goal, []);
      if (p) return p.route;
    }
    return null;
  });
  expect(plan).not.toBeNull();
  const { at } = await town(page), self = await page.evaluate(() => (window as any).__roam.store.getState().selfId as number);
  await other.beat(me.code, at![0] + 10, at![1]);
  // (with the map open: what is asked lies over it)
  await page.keyboard.press('KeyM');
  await expect(page.locator('.roam-map')).toBeVisible(slow);
  const asked = await other.ask(me.code, self, plan);
  expect(asked.status, JSON.stringify(asked.body)).toBe(200);
  await expect(page.locator('.rm-card.asked')).toContainText(`RO${tag}`, { timeout: 60_000 });
  await expect(page.locator('.rm-card.asked')).toContainText('市街スプリント');
  await page.locator('.rm-card.asked .yes').click({ trial: true });
  await page.keyboard.press('KeyY');
  // on the grid behind the start line, under the asker's sky, and away by the server's clock
  await expect.poll(async () => (await town(page)).battle, slow).toBe('racing');
  await expect(page.locator('.roam-map')).toHaveCount(0);
  await expect(page.locator('.rm-battle.show .online-standings li')).toHaveCount(2, slow);
  await expect.poll(async () => (await town(page)).race, slow).toBe('racing');
  expect(await page.evaluate(() => (window as any).__game.timeOfDay)).toBe('dawn');
  const battle = await page.evaluate(() => (window as any).__roam.store.getState().battle as { id: number; start_at_ms: number; route: { length_m: number } });
  const ms = Math.ceil((battle.route.length_m / (1.1 * (503 / 3.6))) * 1000) + 1500;
  await page.waitForFunction((t) => (window as any).__roam.serverNow() > t, battle.start_at_ms + ms + 1000, slow);
  const home = await other.finish(me.code, battle.id, ms);
  expect(home.status, JSON.stringify(home.body)).toBe(200);
  // we give up: everybody's time, and on driving
  await page.keyboard.press('Escape');
  await page.locator('.roam-menu li', { hasText: '対戦をリタイアする' }).click(slow);
  await expect(page.locator('.rm-card.result')).toContainText('リタイア', slow);
  await expect(page.locator('.rm-card.result li').first()).toContainText(`RO${tag}`);
  await page.keyboard.press('KeyN');
  await expect(page.locator('.rm-card.result')).toHaveCount(0, slow);

  // out of the town
  await page.keyboard.press('Escape');
  await page.locator('.roam-menu li', { hasText: '街を出る' }).click(slow);
  await expect(page.locator('.menu-list li', { hasText: 'フリーモード' })).toBeVisible(slow);
  expect((await town(page)).status).toBe('off');
  await expect.poll(async () => ((await other.beat(me.code, 0, 0)).body.members ?? []).some((m: any) => m.id === self), { timeout: 60_000 }).toBe(false);
  await other.leave(me.code);
  expect(errors).toEqual([]);
});
