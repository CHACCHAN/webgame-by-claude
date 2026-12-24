// The free mode end to end, without a browser: two games on a real Laravel and a real Reverb (a throwaway stack of
// their own, tools/roam-stack.ts: ports, database, keys). They come in, see each other, drive up to each other and
// send as often as the distance asks for; one asks for a battle, the other accepts, both start on the same green
// light, drive the route and read the same result; then the refusals, a phrase, a change of vehicle, Reverb and the
// API falling over, and the way out. About a minute; exit code 1 when something is not as it should be.
//
//   npx tsx tools/roam-smoke.ts            DB=pgsql:<name with "test" in it>  LOG=1 prints what the server said
import type { StoredPlayer } from '../src/api/client';
import type { RoamBattle } from '../src/api/roam';
import { roamApi } from '../src/api/roam';
import { BattleRun, gridPlaces, phaseOf, standing } from '../src/game/roam/battle';
import { ROAM_PHRASES } from '../src/game/roam/phrases';
import { routeFrom, RouteLine } from '../src/game/roam/route';
import { now, parked, quantile, requester, RoamClient, sleep, startStack, until } from './roam-stack';

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? ' ok ' : 'FAIL'}  ${what}${detail === '' ? '' : `   ${detail}`}`);
};
const f = (x: number, d = 1) => x.toFixed(d);

const t0 = now();
const stack = await startStack();
console.log(`stack up after ${f((now() - t0) / 1000)} s`);

const a = new RoamClient(stack, '走り屋A', 0, 'u9'), b = new RoamClient(stack, '走り屋B', 1, 'raijin');
const games = [a, b];
/** states of A that B has had */
const heard = () => b.net.link.peer(a.id).stats().received;
/** ms that are run after every frame of both */
let each: (() => void) | null = null;
const loop = setInterval(() => {
  for (const g of games) g.frame();
  each?.();
}, 1000 / 60);

try {
  // ---- in
  check('A comes in', (await a.enter()) === 'online', `world ${a.view.code}, seat ${a.view.members[0]?.slot}`);
  check('B comes in to the same world', (await b.enter()) === 'online' && b.view.code === a.view.code);
  await a.event('joined');
  check('A is told of B', a.view.members.map((m) => m.name).join() === '走り屋A,走り屋B' && JSON.stringify(a.view.members) === JSON.stringify(b.view.members));
  check('both on the channel', await until(() => games.every((g) => g.events.some((e) => e.type === 'link' && e.states)), 5000));

  // ---- towards each other: from 950 m at 60 m/s, past at 5 m, on to the other side
  const from = now();
  a.way = (at) => ({ x: -950 + 0.06 * (at - from), z: 0, vx: 60, vz: 0 });
  b.way = parked(0, 5);
  const bands: Record<string, { from: number; got: number; err: number[]; last: number }> = {};
  each = () => {
    const p = b.net.peer(a.id)!, d = a.way(now()).x, away = Math.abs(d);
    // (the rate looks a second ahead, and the clocks need a packet or two each way first)
    const band = away > 670 && away < 870 ? '> 600 m' : away > 280 && away < 540 ? '200 – 600 m' : away > 130 && away < 190 ? '60 – 200 m' : away < 50 ? '< 60 m' : null;
    if (!band || d > 50 || !b.net.link.peer(a.id).stats().synced) return;
    const seen = bands[band] ??= { from: now(), got: heard(), err: [], last: 0 };
    seen.last = now();
    seen.err.push(Math.hypot(p.pose.position.x - d, p.pose.position.z));
  };
  const at: Record<string, number> = {};
  await until(() => {
    for (const [name, x] of Object.entries(bands)) if (!at[name] && now() - x.last > 60) at[name] = (heard() - x.got) / ((now() - x.from) / 1000);
    return a.way(now()).x > 120;
  }, 20_000);
  each = null;
  for (const [name, [lo, hi]] of Object.entries({ '> 600 m': [0, 2], '200 – 600 m': [3, 5.5], '60 – 200 m': [9, 16], '< 60 m': [24, 33] })) {
    check(`states of A at ${name}: ${lo} … ${hi} a second`, at[name] >= lo && at[name] <= hi, `${f(at[name])} /s, drawn off by ${f(quantile(bands[name].err, 0.5) * 100)} cm (median), ${f(Math.max(...bands[name].err) * 100)} cm (max)`);
  }

  // ---- a battle: 450 m with a bend and two checkpoints
  a.way = parked(20, 0);
  b.way = parked(0, 5);
  a.epoch++;
  await sleep(600);
  check('and are drawn where they stand', a.net.inRange(b.id) && b.net.inRange(a.id) && games.every((g, k) => {
    const o = games[1 - k], w = o.way(now()), p = g.net.peer(o.id)!.pose.position;
    return Math.hypot(p.x - w.x, p.z - w.z) < 0.02;
  }));
  const route = routeFrom([[100, 100], [100, 350], [300, 350]], { every: 150 })!;
  check('the route', route.length_m === 450 && route.checkpoints.length === 2, JSON.stringify(route));
  const asked = b.events.length, since = now();
  check('A asks B', await a.session.ask({ kind: 'sprint', to: [b.id], time_of_day: 'night', route }), a.view.error ?? '');
  const ask = await b.event('asked', asked);
  check('B hears it', ask.challenge.from === a.id && b.view.asked?.id === ask.challenge.id && a.view.asking?.id === ask.challenge.id, `after ${f(ask.at - since)} ms`);
  check('a second request meanwhile is refused', !(await a.session.ask({ kind: 'sprint', to: [b.id], time_of_day: 'night', route })), a.view.error);
  a.session.clearError();
  check('B accepts', await b.session.answer(true));
  const battles = await Promise.all(games.map((g) => g.event('battle')));
  const battle = battles[0].battle;
  check('the same battle for both', JSON.stringify(battles[0].battle) === JSON.stringify(battles[1].battle) && battle.racers.length === 2, `grid ${battle.racers.map((r) => r.name).join(', ')}`);
  const green = games.map((g) => g.session.clock.toLocal(battle.start_at_ms));
  check('the green light at the same moment', Math.abs(green[0] - green[1]) < 20, `${f(Math.abs(green[0] - green[1]))} ms apart, in ${f((green[0] - now()) / 1000)} s; clocks to ± ${games.map((g) => f(g.session.clock.error)).join(' / ')} ms`);
  check('they are rivals to each other', a.net.peer(b.id)!.rival && b.net.peer(a.id)!.rival);

  // to the grid, the lights, and off: A at 80 m/s, B at 60
  const places = gridPlaces(battle.racers, battle.route.start), line = new RouteLine(battle.route.points);
  const runs = games.map((g, k) => {
    const place = places[battle.racers.findIndex((r) => r.id === g.id)], run = new BattleRun(battle.route), speed = [80, 60][k], start = green[k];
    // (straight to the line from the grid, then along the route)
    const lead = Math.hypot(place.x - route.start[0], place.z - route.start[1]);
    g.way = (t: number) => {
      const s = Math.max(0, ((t - start) / 1000) * speed);
      if (!s) return { x: place.x, z: place.z, vx: 0, vz: 0 };
      const p = s < lead ? null : line.sample(s - lead), h = p?.heading ?? Math.atan2(route.start[0] - place.x, route.start[1] - place.z);
      return { x: p?.x ?? place.x + Math.sin(h) * s, z: p?.z ?? place.z + Math.cos(h) * s, vx: Math.sin(h) * speed, vz: Math.cos(h) * speed };
    };
    g.epoch++;
    return { run, start, phases: new Set<string>(), finished: null as Promise<boolean> | null, seen: null as string | null };
  });
  each = () => games.forEach((g, k) => {
    const r = runs[k], t = now(), p = g.way(t), b0 = (g.view.battle ?? battle) as RoamBattle;
    const ph = phaseOf(b0, g.id, g.session.clock.serverNow());
    r.phases.add(ph.phase === 'count' ? `count ${ph.count}` : ph.phase);
    r.run.step(p.x, p.z, t - r.start);
    g.s = r.run.s;
    if (r.run.finishMs !== null && !r.finished) {
      g.fin = r.run.finishMs;
      r.finished = g.session.finish(r.run.finishMs);
    }
    // the order as this game's HUD would show it in mid-race, from the other's packets
    if (r.run.s > 200 && !r.seen) {
      const o = g.net.peer(games[1 - k].id)!;
      const now2 = standing([{ id: g.id, s: g.s, finishMs: g.fin ?? null, retired: false }, { id: o.id, s: o.s, finishMs: o.fin, retired: false }], g.id)!;
      r.seen = `${now2.place}/${now2.of}`;
    }
  });
  await sleep(300);
  const relayed = heard(), at0 = now();
  await sleep(1500);
  const full = (heard() - relayed) / ((now() - at0) / 1000);
  check('in a battle: 30 states a second, on the grid too', Math.abs(full - 30) < 3, `${f(full)} /s`);
  const results = await Promise.all(games.map((g) => g.event('result', 0, 40_000)));
  each = null;
  check('grid, 3, 2, 1, racing, home', runs.every((r) => ['grid', 'count 3', 'count 2', 'count 1', 'racing'].every((x) => r.phases.has(x))), [...runs[0].phases].join(', '));
  check('the order on the way: A leads on both screens', runs[0].seen === '1/2' && runs[1].seen === '2/2', runs.map((r) => r.seen).join(' '));
  check('both times were taken', (await Promise.all(runs.map((r) => r.finished))).every(Boolean), runs.map((r) => `${r.run.finishMs} ms (splits ${r.run.splits.map((s) => Math.round(s)).join(', ')})`).join(' / '));
  const end = results[0].battle;
  check('the same result for both: A first, B second', JSON.stringify(results[0].battle) === JSON.stringify(results[1].battle) && end.status === 'finished'
    && end.racers.find((r) => r.id === a.id)?.place === 1 && end.racers.find((r) => r.id === b.id)?.place === 2, end.racers.map((r) => `${r.place}. ${r.name} ${r.finish_ms} ms`).join(', '));
  await until(() => a.view.members.some((m) => m.wins === 1), 2000);
  check('a win and a loss', a.view.members.find((m) => m.id === a.id)?.wins === 1 && b.view.members.find((m) => m.id === b.id)?.losses === 1);
  games.forEach((g) => {
    g.session.dismiss();
    g.s = 0;
    g.fin = undefined;
  });

  // ---- a no, and what follows from it
  const n = b.events.length, m = a.events.length;
  await b.session.ask({ kind: 'sprint', to: [a.id], time_of_day: 'dawn', route });
  await a.event('asked', m);
  await a.session.answer(false);
  check('A refuses, B hears it', (await b.event('settled', n)).challenge.status === 'refused');
  check('asking again at once is not taken', !(await b.session.ask({ kind: 'sprint', to: [a.id], time_of_day: 'dawn', route })), b.view.error);
  b.session.clearError();

  // ---- a friend's code that does not exist: told, and nothing else changes
  check('a wrong code leaves A where it is', !(await a.session.move('ZZZZZ')) && a.view.status === 'online' && a.view.members.length === 2, a.view.error);
  a.session.clearError();

  // ---- a friend's code: this town is filled up, so that the friend gets one of their own; there and back again
  const one = a.view.code!, crowd: (() => Promise<unknown>)[] = [];
  for (let k = 0; k < 22; k++) {
    const request = requester(stack.api, `127.0.2.${k + 1}`), api = roamApi(request);
    const who = await request<StoredPlayer>('/players', { method: 'POST', body: JSON.stringify({ name: `通行人${k + 1}` }) });
    await api.join(who, { city: 'shinjuku', car_id: 'hayate', color: null, time_of_day: 'night' });
    crowd.push(() => api.leave(who, one));
  }
  const friend = new RoamClient(stack, '走り屋C', 60, 's15');
  await friend.enter();
  check('24 fill a town, the next one gets another', await until(() => a.view.members.length === 24, 5000) && friend.view.code !== one, `${one} ${a.view.members.length}, ${friend.view.code} ${friend.view.members.length}`);
  const there = await a.session.move(friend.view.code!);
  check('A moves to the friend by the code', there && a.view.status === 'online' && a.view.code === friend.view.code && a.view.members.length === 2, a.view.error ?? a.view.code);
  check('and is heard there', await until(() => (friend.frame(), !!friend.net.peer(a.id) && friend.view.members.length === 2), 5000) && !b.view.members.some((m) => m.id === a.id));
  check('and comes back', (await a.session.move(one)) && a.view.code === one && (await until(() => b.view.members.some((m) => m.id === a.id), 3000)), a.view.error ?? '');
  friend.leave();
  for (const leave of crowd) await leave();
  check('the crowd is gone', await until(() => a.view.members.length === 2 && b.view.members.length === 2, 5000), a.view.members.length);

  // ---- a word, another vehicle
  const said = b.events.length;
  a.session.say(3);
  check('a phrase', (await b.event('said', said)).id === a.id && !!ROAM_PHRASES[3], ROAM_PHRASES[3]);
  a.car = 'type10';
  check('another vehicle', (await a.session.update({ car_id: 'type10' })) && (await until(() => b.net.peer(a.id)?.car === 'type10' && b.net.peers().length === 1, 3000)));
  check('a fighter is refused', !(await a.session.update({ car_id: 'f15j' as never })), a.view.error);
  a.session.clearError();

  // ---- a battle on one of the game's courses: in a room of the online battles
  const fromA = a.events.length, fromB = b.events.length;
  await a.session.ask({ kind: 'course', to: [b.id], time_of_day: 'rain', track_id: 'kirifuri-lakeside' });
  await b.event('asked', fromB);
  await b.session.answer(true);
  const rooms = await Promise.all([a.event('room', fromA), b.event('room', fromB)]);
  // (A sits in it from the start; B goes in by its code, as `goToCourseBattle` does)
  const room = await b.call<{ track_id: string; time_of_day: string; host_id: number; players: { id: number; car_id: string }[] }>(`/rooms/${rooms[1].code}/join`, 'POST', { car_id: b.car });
  check('a battle on a course: the same room for both, A its host', rooms[0].code === rooms[1].code && rooms[0].host && !rooms[1].host && room.host_id === a.id
    && room.players.map((p) => p.id).join() === [a.id, b.id].join(), `${rooms[0].code} ${room.track_id} ${room.time_of_day} ${room.players.map((p) => p.car_id).join(', ')}`);
  await a.session.update({ car_id: 'u9' });

  // ---- Reverb falls over and comes back
  const world = a.view.code;
  await stack.kill('reverb');
  check('Reverb is gone: both say so and drive on', await until(() => games.every((g) => g.view.status === 'reconnecting'), 3000));
  check('requests still go through', await a.session.update({ time_of_day: 'dawn' }));
  await sleep(1000);
  await stack.start('reverb');
  const back = now();
  check('back on the same channel by itself', await until(() => games.every((g) => g.view.status === 'online'), 25_000), `after ${f((now() - back) / 1000)} s, world ${a.view.code === world ? 'the same' : 'ANOTHER'}`);
  check('and they see each other again', await until(() => games.every((g, k) => (g.net.peer(games[1 - k].id)?.silent ?? 1e9) < 300), 3000));

  // ---- the API falls over
  const c = new RoamClient(stack, '走り屋C', 2, 'nsr250r');
  await stack.kill('api');
  check('no server: alone, and nothing breaks', (await c.enter()) === 'solo' && c.view.members.length === 0);
  await stack.start('api');
  c.session.retry();
  check('the server is back: in by itself', await until(() => c.view.status === 'online' && c.view.code === world && c.view.members.length === 3, 10_000), c.view.status);
  let left = a.events.length;
  c.leave();
  await a.event('left', left);

  // ---- out
  left = a.events.length;
  b.leave();
  check('B leaves, A sees nobody any more', !!(await a.event('left', left)) && a.net.peers().length === 0);
  a.leave();
  await sleep(300);
  const none = await new RoamClient(stack, '走り屋D', 3, 'hayate').session['io'].api.count();
  check('nobody is counted as driving (cached for 10 s)', none.players <= 3, JSON.stringify(none));
} catch (e) {
  check('to the end', false, (e as Error).stack);
} finally {
  clearInterval(loop);
  for (const g of games) g.leave();
  await sleep(100);
  // (that Reverb was not there for a moment is told: the news came with the answers meanwhile)
  const errors = stack.log().split('\n').filter((l) => /\bERROR\b|Exception/.test(l) && !/Pusher error: cURL error 7/.test(l));
  check('no errors on the server', !errors.length, errors.slice(0, 5).join('\n'));
  if (process.env.LOG) console.log(stack.log());
  await stack.stop();
  console.log(`${failed ? `${failed} FAILED` : 'all as it should be'}, ${f((now() - t0) / 1000)} s`);
  process.exit(failed ? 1 : 0);
}
