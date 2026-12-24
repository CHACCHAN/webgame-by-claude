import { describe, expect, it } from 'vitest';
import type { RoamBattle, RoamMember, RoamWorld } from '../../../api/roam';
import { roamApi } from '../../../api/roam';
import type { CarId } from '../../vehicle/carSpecs';
import { ROAM_PHRASES, readPhrase } from '../phrases';
import { routeFrom } from '../route';
import { ServerClock } from '../serverClock';
import { WorldBook } from '../WorldBook';
import { FakeStreet, FakeTime, Player } from './fakeStreet';

const route = routeFrom([[0, 0], [1000, 0]])!;
const sprint = (...to: number[]) => ({ kind: 'sprint' as const, to, route, time_of_day: 'rain' as const });

/** a street with so many in it, all of them up and running */
async function street(n: number) {
  const time = new FakeTime(), s = new FakeStreet(time);
  const players = Array.from({ length: n }, (_, k) => new Player(s, k + 1));
  for (const p of players) {
    void p.enter();
    await time.run(200);
  }
  for (const p of players) p.told();
  return { time, s, players };
}

describe('a stay in the free mode', () => {
  it('is online as soon as there is a seat, and knows the others', async () => {
    const time = new FakeTime(), s = new FakeStreet(time), a = new Player(s, 1), b = new Player(s, 2);
    const entered = a.enter();
    expect(a.view.status).toBe('joining');
    await time.run(200);
    expect(await entered).toBe('online');
    expect(a.view).toMatchObject({ status: 'online', error: null, city: 'shinjuku', selfId: 1, code: s.worlds[0].code });
    expect(a.view.members.map((m) => m.id)).toEqual([1]);
    expect(a.told()).toEqual(['link']);
    void b.enter();
    await time.run(200);
    expect(b.view.members.map((m) => m.id)).toEqual([1, 2]);
    expect(a.view.members.map((m) => [m.id, m.slot])).toEqual([[1, 0], [2, 1]]);
    expect(a.told()).toEqual(['joined']);
    // (those who were there before one came are no news)
    expect(b.told()).toEqual(['link']);
    b.session.leave();
    await time.run(200);
    expect(b.view).toMatchObject({ status: 'off', error: null, members: [] });
    expect(a.view.members.map((m) => m.id)).toEqual([1]);
    expect(a.told()).toEqual(['left']);
  });

  it('is refused with the reason when the world of a code cannot be had', async () => {
    const { time, s, players: [a] } = await street(1);
    const b = new Player(s, 2);
    const nowhere = b.enter('NOPE1');
    await time.run(200);
    expect(await nowhere).toBe('off');
    expect(b.view).toMatchObject({ status: 'off', error: 'この街は見つかりません。コードを確認してください' });
    s.max = 1;
    void b.enter(a.view.code!);
    await time.run(200);
    expect(b.view.error).toBe('この街は満員です（最大24人）');
    // coming back from a battle elsewhere any world will do
    const back = b.session.enter({ city: 'shinjuku', car_id: 's15', color: null, time_of_day: 'night', code: a.view.code! }, false);
    await time.run(200);
    expect(await back).toBe('online');
    expect(b.view.code).not.toBe(a.view.code);
  });

  it('moves to a friend\'s world by its code, and stays where it is when that cannot be had', async () => {
    const time = new FakeTime(), s = new FakeStreet(time);
    s.max = 2;
    const [a, b, c, d] = [1, 2, 3, 4].map((id) => new Player(s, id));
    for (const p of [a, b, c]) {
      void p.enter();
      await time.run(200);
    }
    const [one, two] = [a.view.code!, c.view.code!];
    expect(two).not.toBe(one);
    for (const p of [a, b, c]) p.told();
    const wrong = a.session.move('NOPE1');
    expect(a.view.busy).toBe(true);
    await time.run(200);
    expect(await wrong).toBe(false);
    expect(a.view).toMatchObject({ status: 'online', code: one, error: 'この街は見つかりません。コードを確認してください', busy: false });
    expect(a.view.members.map((m) => m.id)).toEqual([1, 2]);
    expect([a.told(), b.told()]).toEqual([[], []]);

    a.views = [];
    const move = a.session.move(two);
    // (pressed twice)
    expect(await a.session.move(two)).toBe(false);
    await time.run(200);
    expect(await move).toBe(true);
    expect(a.view).toMatchObject({ status: 'online', code: two, error: null, busy: false });
    expect(a.view.members.map((m) => m.id).sort()).toEqual([1, 3]);
    expect(a.views.some((v) => v.status === 'off')).toBe(false);
    // (what the player has asked for is no news to them)
    expect(a.told()).toEqual(['link', 'link']);
    expect([b.told(), c.told()]).toEqual([['left'], ['joined']]);
    // the seat goes along: a reload of the page's state comes back to the same one
    expect(a.session.seatNow?.code).toBe(two);
    // full
    const full = b.session.move(two);
    await time.run(200);
    expect(await full).toBe(false);
    expect(b.view).toMatchObject({ status: 'online', code: one, error: 'この街は満員です（最大24人）' });
    expect(await d.session.move(one)).toBe(false);

    // alone: it is tried, and it goes on as before when it does not work
    s.down = true;
    void d.enter();
    await time.run(200);
    expect(d.view.status).toBe('solo');
    const none = d.session.move(one);
    await time.run(200);
    expect(await none).toBe(false);
    expect(d.view).toMatchObject({ status: 'solo', error: 'サーバーに接続できません' });
    s.down = false;
    const there = d.session.move(one);
    await time.run(200);
    expect(await there).toBe(true);
    expect(d.view).toMatchObject({ status: 'online', code: one });
    expect(d.view.members.map((m) => m.id).sort()).toEqual([2, 4]);
  });

  it('moves too when the old town tells of the empty seat before the new one has answered, as the channel mostly does', async () => {
    const time = new FakeTime(), s = new FakeStreet(time);
    s.max = 2;
    s.lag = { answer: 300, news: 5 };
    const [a, b, c] = [1, 2, 3].map((id) => new Player(s, id));
    for (const p of [a, b, c]) {
      void p.enter();
      await time.run(600);
    }
    const [one, two] = [a.view.code!, c.view.code!];
    for (const p of [a, b, c]) p.told();
    a.views = [];
    const move = a.session.move(two);
    await time.run(900);
    expect(await move).toBe(true);
    expect(a.view).toMatchObject({ status: 'online', code: two, error: null, busy: false });
    expect(a.views.some((v) => v.status === 'off')).toBe(false);
    expect([b.told(), c.told()]).toEqual([['left'], ['joined']]);
    // (its own town's code: back into the same one, on a new seat)
    const same = a.session.move(two);
    await time.run(900);
    expect(await same).toBe(true);
    expect(a.view).toMatchObject({ status: 'online', code: two });
    expect(a.view.members.map((m) => m.id).sort()).toEqual([1, 3]);
    // the server has moved the seat, its answer gets lost: the player is not thrown out for it
    a.session.leave();
    await time.run(900);
    void a.enter(one);
    await time.run(900);
    expect(a.view.code).toBe(one);
    s.lost = 'join';
    const lost = a.session.move(two);
    await time.run(900);
    expect(await lost).toBe(false);
    expect(a.views.some((v) => /別の画面/.test(v.error ?? ''))).toBe(false);
    await time.run(3000);
    expect(a.view).toMatchObject({ status: 'online', code: one });
    expect(a.view.members.map((m) => m.id).sort()).toEqual([1, 2]);
  });

  it('keeps going out and coming in again in that order, however the requests travel', async () => {
    const { time, s, players: [a, b] } = await street(2);
    s.lag.answer = 600;
    a.session.leave();
    s.lag.answer = 20;
    const back = a.enter();
    await time.run(1000);
    expect(await back).toBe('online');
    expect(a.view.members.map((m) => m.id).sort()).toEqual([1, 2]);
    expect(s.worlds[0].members.map((m) => m.id).sort()).toEqual([1, 2]);
    expect(b.told()).toEqual(['left', 'joined']);
    // in and out and in again before the first answer is there (React mounts a screen twice in development)
    a.session.leave();
    await time.run(1000);
    void a.enter();
    a.session.leave();
    void a.enter();
    await time.run(1000);
    expect(a.view.status).toBe('online');
    expect(s.worlds[0].members.map((m) => m.id).sort()).toEqual([1, 2]);
    await time.run(60_000);
    expect(a.view.status).toBe('online');
    // the last thing of a page that is being closed is sent at once
    s.calls = [];
    a.session.leave();
    expect(s.calls).toEqual(['leave']);
  });

  it('goes on alone without a server, and is with the others once there is one', async () => {
    const time = new FakeTime(), s = new FakeStreet(time), a = new Player(s, 1);
    s.down = true;
    const entered = a.enter();
    await time.run(100);
    expect(await entered).toBe('solo');
    expect(a.view).toMatchObject({ status: 'solo', members: [], code: null });
    await time.run(30_000);
    expect(a.view.status).toBe('solo');
    s.down = false;
    a.session.retry();
    await time.run(200);
    expect(a.view.status).toBe('online');
    expect(a.view.members.map((m) => m.id)).toEqual([1]);
    expect(a.told()).toEqual(['link']);
    // by itself too
    s.down = true;
    const b = new Player(s, 2);
    void b.enter();
    await time.run(1000);
    s.down = false;
    await time.run(5000);
    expect(b.view.status).toBe('online');
  });

  it('goes on alone without a channel, does not keep an empty seat, and does not flicker while it tries again', async () => {
    const time = new FakeTime(), s = new FakeStreet(time), a = new Player(s, 1);
    s.noChannel = true;
    void a.enter();
    await time.run(1000);
    expect(a.view.status).toBe('online');
    await time.run(12_000);
    expect(a.view).toMatchObject({ status: 'solo', members: [] });
    expect(s.worlds).toEqual([]);
    a.views = [];
    await time.run(120_000);
    expect(new Set(a.views.map((v) => v.status))).toEqual(new Set(['solo']));
    expect(a.views.every((v) => !v.members.length)).toBe(true);
    // (four tries in two minutes; each asks for the old world first, which went with its last member)
    expect(s.calls.filter((c) => c === 'join')).toHaveLength(1 + 3 * 2);
    s.noChannel = false;
    await time.run(300_000);
    expect(a.view.status).toBe('online');
    expect(a.view.members).toHaveLength(1);
  });

  it('asks on over a lost channel, and is back with what it has missed', async () => {
    const { time, s, players: [a, b] } = await street(2);
    a.wire!.cut();
    expect(a.view.status).toBe('reconnecting');
    expect(a.told()).toEqual(['link']);
    // requests come with the answers meanwhile
    expect(await Promise.all([b.session.ask(sprint(1)), time.run(200)]).then(([ok]) => ok)).toBe(true);
    await time.run(5000);
    expect(a.view.asked?.from).toBe(2);
    expect(a.told()).toEqual(['asked']);
    const code = a.view.code;
    a.wire!.back();
    await time.run(200);
    expect(a.view).toMatchObject({ status: 'online', code });
    expect(a.view.members).toHaveLength(2);
    expect(a.told()).toEqual(['link']);
    // for good: alone after a minute, and the others see the seat go
    a.wire!.cut();
    s.noChannel = true;
    await time.run(61_000);
    expect(a.view).toMatchObject({ status: 'solo', members: [] });
    expect(b.view.members.map((m) => m.id)).toEqual([2]);
    s.noChannel = false;
    await time.run(20_000);
    expect(a.view).toMatchObject({ status: 'online', code });
  });

  it('comes back to its world after a long sleep, or to another when that is gone', async () => {
    const { time, s, players: [a, b] } = await street(2);
    // the machine sleeps: the server clears the seat, no timer of ours runs
    const code = a.view.code!;
    time.t += 200_000;
    s.unseat(1);
    await time.run(300);
    expect(a.view).toMatchObject({ status: 'online', code });
    expect(a.view.members.map((m) => m.id).sort()).toEqual([1, 2]);
    expect(a.events.some((e) => e.type === 'moved')).toBe(false);
    b.session.leave();
    await time.run(200);
    a.told();
    time.t += 200_000;
    s.unseat(1);
    expect(s.worlds).toEqual([]);
    a.session.refresh();
    await time.run(500);
    expect(a.view.status).toBe('online');
    expect(a.view.code).not.toBe(code);
    expect(a.events.find((e) => e.type === 'moved')).toEqual({ type: 'moved', from: code, to: a.view.code });
  });

  it('comes back from a sleep in which its own clock stood still, as it does on most machines', async () => {
    const { time, s, players: [a, b] } = await street(2);
    const code = a.view.code!;
    // minutes for the server, none for the page; what was told meanwhile it has not heard
    s.offset += 200_000;
    s.drop = () => true;
    s.unseat(1);
    s.drop = null;
    a.session.refresh();
    await time.run(500);
    expect(a.view).toMatchObject({ status: 'online', code, error: null });
    expect(s.world(code)!.members.map((m) => m.id).sort()).toEqual([1, 2]);
    // also when a word about the empty seat is the first thing it hears (a page that was closed says goodbye late)
    s.unseat(1);
    await time.run(500);
    expect(a.view).toMatchObject({ status: 'online', code, error: null });
    expect(a.views.some((v) => v.status === 'off')).toBe(false);
    expect(b.view.members.map((m) => m.id).sort()).toEqual([1, 2]);
  });

  it('does not take the seat back from the page the player has gone on with while this one slept', async () => {
    const { time, s, players: [a] } = await street(2);
    s.worlds.push({ code: 'OTHER', rev: 0, members: [], challenges: [], battles: [], channels: new Map() });
    // the machine sleeps: it hears nothing, and no timer of it runs
    s.world(a.view.code!)!.channels.delete(1);
    const again = new Player(s, 1), sleeping = a.session;
    void again.enter('OTHER');
    time.t += 100_000;
    sleeping.refresh();
    await time.run(500);
    expect(a.view).toMatchObject({ status: 'off', error: '別の画面でフリーモードに入ったため、この画面は街から出ました' });
    expect(again.view).toMatchObject({ status: 'online', code: 'OTHER' });
    await time.run(60_000);
    expect(again.view).toMatchObject({ status: 'online', code: 'OTHER' });
    expect(s.calls.filter((c) => c === 'join')).toHaveLength(3);
  });

  it('leaves the seat to the page the player has come in from since', async () => {
    const { time, s, players: [a, b] } = await street(2);
    const again = new Player(s, 1);
    void again.enter(a.view.code!);
    await time.run(300);
    expect(a.view).toMatchObject({ status: 'off', error: '別の画面でフリーモードに入ったため、この画面は街から出ました' });
    expect(again.view.status).toBe('online');
    expect(b.view.members.map((m) => m.id).sort()).toEqual([1, 2]);
    // … also when that one goes to another world; neither takes it back
    s.max = 2;
    const third = new Player(s, 1);
    s.worlds.push({ code: 'OTHER', rev: 0, members: [], challenges: [], battles: [], channels: new Map() });
    void third.enter('OTHER');
    await time.run(60_000);
    expect(again.view.status).toBe('off');
    expect(third.view).toMatchObject({ status: 'online', code: 'OTHER' });
    expect(s.calls.filter((c) => c === 'join')).toHaveLength(4);
  });

  it('gives a seat back that arrives after the player has left', async () => {
    const time = new FakeTime(), s = new FakeStreet(time), a = new Player(s, 1);
    void a.enter();
    await time.run(12);
    a.session.leave();
    await time.run(500);
    expect(a.view.status).toBe('off');
    expect(s.worlds).toEqual([]);
  });

  it('asks for no seat any more when the player has left meanwhile, or has got another', async () => {
    const time = new FakeTime(), s = new FakeStreet(time);
    // (a guest's pass is looked at by the server first: that takes a moment, and the later question can be answered first)
    const waits = [300, 300, 100, 90];
    const a = new Player(s, 1, 'P1', { player: () => time.wait(waits.shift() ?? 0).then(() => a.who) });
    const b = new Player(s, 2);
    s.max = 1;
    void b.enter();
    void a.enter();
    await time.run(1000);
    s.max = 24;
    const [one, two] = [a.view.code!, b.view.code!];
    expect(two).not.toBe(one);
    const gone = a.session.move(two);
    await time.run(100);
    a.session.leave();
    s.calls = [];
    await time.run(2000);
    expect(await gone).toBe(false);
    expect(a.view.status).toBe('off');
    expect(s.calls).toEqual([]);
    expect(s.worlds.flatMap((w) => w.members.map((m) => m.id))).toEqual([2]);

    // alone, tried again in the background while the player goes to a friend: the friend's world it is
    const c = new Player(s, 3);
    s.max = 1;
    void c.enter();
    await time.run(500);
    s.max = 24;
    s.down = true;
    waits.unshift(0);
    void a.enter(two);
    await time.run(200);
    expect(a.view.status).toBe('solo');
    s.down = false;
    s.calls = [];
    s.lag.answer = 40;
    a.session.retry();
    const there = a.session.move(c.view.code!);
    await time.run(1000);
    expect(await there).toBe(true);
    expect(s.calls.filter((x) => x === 'join')).toHaveLength(1);
    await time.run(60_000);
    expect(a.view).toMatchObject({ status: 'online', code: c.view.code, error: null });
    expect(c.view.members.map((m) => m.id).sort()).toEqual([1, 3]);
  });

  it('sits in the vehicle that was picked while the seat was asked for', async () => {
    const { time, s, players: [b] } = await street(1);
    const a = new Player(s, 5), c = new Player(s, 6);
    s.calls = [];
    void a.enter();
    await time.run(5);
    expect(a.view.status).toBe('joining');
    void a.session.update({ car_id: 's15', color: '#112233' });
    void a.session.update({ time_of_day: 'rain' });
    await time.run(500);
    expect(b.view.members.find((m) => m.id === 5)).toMatchObject({ car_id: 's15', color: '#112233', time_of_day: 'rain', accepts: true });
    expect(s.calls.filter((x) => x.startsWith('update'))).toHaveLength(1);
    // also when it had to be another world than the one asked for
    void c.session.enter({ city: 'shinjuku', car_id: 'hayate', color: '#445566', time_of_day: 'night', code: 'GONE1' }, false);
    await time.run(5);
    void c.session.update({ car_id: 'shiden' });
    await time.run(500);
    expect(b.view.members.find((m) => m.id === 6)).toMatchObject({ car_id: 'shiden', color: null });
    // and nothing is said twice when nothing was picked
    expect(s.calls.filter((x) => x.startsWith('update'))).toHaveLength(1);
    // to a friend, with another vehicle on the way there
    s.max = 1;
    const d = new Player(s, 7);
    void d.enter();
    await time.run(500);
    s.max = 24;
    const there = a.session.move(d.view.code!);
    await time.run(5);
    void a.session.update({ car_id: 'nsr250r' });
    await time.run(1000);
    expect(await there).toBe(true);
    expect(d.view.members.find((m) => m.id === 5)).toMatchObject({ car_id: 'nsr250r', color: null, time_of_day: 'rain' });
  });

  it('beats with its place, faster without a channel', async () => {
    const { time, s, players: [a] } = await street(1);
    s.calls = [];
    await time.run(100_000);
    expect(s.calls.filter((c) => c === 'beat')).toHaveLength(4);
    s.calls = [];
    a.wire!.cut();
    await time.run(20_000);
    expect(s.calls.filter((c) => c === 'beat').length).toBeGreaterThanOrEqual(5);
    // (asked for while one is on its way: once more after it)
    a.wire!.back();
    await time.run(1000);
    s.calls = [];
    a.session.refresh();
    a.session.refresh();
    a.session.refresh();
    await time.run(500);
    expect(s.calls).toEqual(['beat', 'beat']);
  });

  it('sends a choice again that got lost with the connection, but not one the server does not take', async () => {
    const { time, s, players: [a, b] } = await street(2);
    s.down = true;
    void a.session.update({ car_id: 's15', color: '#112233', accepts: false });
    await time.run(500);
    expect(a.view).toMatchObject({ status: 'online', busy: false, error: 'サーバーに接続できません' });
    // (the last word on each thing counts, whichever of them got no answer)
    void a.session.update({ time_of_day: 'rain', accepts: true });
    await time.run(500);
    s.down = false;
    await time.run(10_000);
    expect(b.view.members.find((m) => m.id === 1)).toMatchObject({ car_id: 's15', color: '#112233', time_of_day: 'rain', accepts: true });
    s.calls = [];
    await time.run(60_000);
    expect(s.calls.filter((c) => c.startsWith('update'))).toEqual([]);
    s.refuse = 'update';
    const no = a.session.update({ car_id: 'shiden' });
    await time.run(60_000);
    expect(await no).toBe(false);
    expect(s.calls.filter((c) => c.startsWith('update'))).toHaveLength(1);
  });

  it('sends the last of several quick choices', async () => {
    const { time, s, players: [a, b] } = await street(2);
    s.calls = [];
    void a.session.update({ car_id: 's15', color: '#112233' });
    void a.session.update({ car_id: 'shiden' });
    void a.session.update({ accepts: false });
    await time.run(1000);
    expect(b.view.members[0]).toMatchObject({ car_id: 'shiden', color: null, accepts: false });
    expect(s.calls.filter((c) => c.startsWith('update')).length).toBeLessThanOrEqual(3);
    // alone it is kept for the next seat
    s.down = true;
    a.wire!.cut();
    await time.run(70_000);
    expect(a.view.status).toBe('solo');
    void a.session.update({ car_id: 'nsr250r', color: '#445566' });
    s.down = false;
    a.session.retry();
    await time.run(500);
    expect(a.view.members.find((m) => m.id === 1)).toMatchObject({ car_id: 'nsr250r', color: '#445566', accepts: false });
  });
});

describe('asking for a battle', () => {
  it('leads to a battle, a green light and a result for both', async () => {
    const { time, players: [a, b, c] } = await street(3);
    void a.session.ask(sprint(2));
    await time.run(100);
    expect(a.view.asking?.to).toEqual([{ id: 2, accept: null }]);
    expect(b.view.asked?.from).toBe(1);
    expect(c.view.asked).toBeNull();
    expect([a.told(), b.told(), c.told()]).toEqual([[], ['asked'], []]);
    void b.session.answer(true);
    await time.run(100);
    expect([a.told(), b.told(), c.told()]).toEqual([['settled', 'battle'], ['settled', 'battle'], []]);
    expect(a.view).toMatchObject({ asking: null, battle: { status: 'racing' } });
    expect(c.view.battle).toBeNull();
    expect(c.view.battles[0].racers.map((r) => r.id)).toEqual([1, 2]);
    // both read the same green light off their own clock
    const at = a.session.clock.toLocal(a.view.battle!.start_at_ms);
    expect(Math.abs(at - (time.t - 100 + 9000))).toBeLessThan(120);
    await time.run(60_000);
    void a.session.finish(50_123);
    await time.run(100);
    expect(b.told()).toEqual(['progress']);
    void b.session.finish(51_000);
    await time.run(100);
    expect(a.told().at(-1)).toBe('result');
    expect(a.view.battle).toMatchObject({ status: 'finished', racers: [{ id: 1, place: 1 }, { id: 2, place: 2 }] });
    // the result stays until it has been looked at
    await time.run(30_000);
    expect(a.view.battle?.status).toBe('finished');
    a.session.dismiss();
    expect(a.view.battle).toBeNull();
    await time.run(30_000);
    expect(a.view.battle).toBeNull();
  });

  it('ends with a no, taken back, or with its time, and says so once', async () => {
    const { time, players: [a, b] } = await street(2);
    const status = (p: Player) => p.events.filter((e) => e.type === 'settled').map((e) => (e.type === 'settled' ? e.challenge.status : ''));
    void a.session.ask(sprint(2));
    await time.run(100);
    void b.session.answer(false);
    await time.run(100);
    expect([status(a), status(b)]).toEqual([['refused'], ['refused']]);
    a.told(), b.told();
    void a.session.ask(sprint(2));
    await time.run(100);
    void a.session.withdraw();
    await time.run(100);
    expect([status(a), status(b)]).toEqual([['withdrawn'], ['withdrawn']]);
    a.told(), b.told();
    void a.session.ask(sprint(2));
    await time.run(24_000);
    expect(a.view.asking).not.toBeNull();
    // nobody else asks the server at that moment: the asker does
    await time.run(1500);
    expect(a.view.asking).toBeNull();
    expect(b.view.asked).toBeNull();
    expect([status(a), status(b)]).toEqual([['expired'], ['expired']]);
    await time.run(60_000);
    expect(status(a)).toEqual(['expired']);
  });

  it('is taken back, or answered, also while an answer to something before is still on its way', async () => {
    const { time, s, players: [a, b] } = await street(2);
    // the channel is faster than the server's answers
    s.lag.answer = 1000;
    void a.session.ask(sprint(2));
    await time.run(600);
    expect(a.view).toMatchObject({ busy: true, asking: { from: 1 } });
    // (pressed twice: sent once)
    void a.session.withdraw();
    void a.session.withdraw();
    void b.session.update({ color: '#abcdef' });
    await time.run(2000);
    expect(a.view).toMatchObject({ busy: false, asking: null, error: null });
    expect(b.view.asked).toBeNull();
    expect(s.calls.filter((c) => c === 'withdraw')).toHaveLength(1);
    // the same for a no while a change of paint is on its way
    void a.session.ask(sprint(2));
    await time.run(600);
    void b.session.update({ color: '#fedcba' });
    void b.session.answer(false);
    await time.run(2500);
    expect(b.view).toMatchObject({ busy: false, asked: null, error: null });
    expect(s.world(b.view.code!)!.challenges.at(-1)!.status).toBe('refused');
  });

  it('can be given up also while an answer to something before is still on its way', async () => {
    const { time, s, players: [a, b] } = await street(2);
    void a.session.ask(sprint(2));
    await time.run(100);
    void b.session.answer(true);
    await time.run(100);
    s.lag.answer = 1000;
    void b.session.update({ accepts: false });
    const up = b.session.retire();
    await time.run(2500);
    expect(await up).toBe(true);
    expect(s.world(b.view.code!)!.battles[0].racers.map((r) => r.retired)).toEqual([false, true]);
    // (not twice, and not without a server)
    expect(await b.session.retire()).toBe(false);
    s.down = true;
    const lost = a.session.retire();
    await time.run(2500);
    expect(await lost).toBe(false);
    expect(a.view.battle!.racers[0].retired).toBe(false);
  });

  it('tells of each answer when several are asked', async () => {
    const { time, players: [a, b, c] } = await street(3);
    void a.session.ask(sprint(2, 3));
    await time.run(100);
    void c.session.answer(false);
    await time.run(100);
    expect(a.events).toMatchObject([{ type: 'answered', id: 3, accept: false }]);
    expect(b.view.asked).not.toBeNull();
    expect(c.view.asked).toBeNull();
    void b.session.answer(true);
    await time.run(100);
    expect(a.told()).toEqual(['answered', 'settled', 'battle']);
    // whoever said no hears how it went, and is in nothing
    expect(c.told()).toEqual(['asked', 'settled']);
    expect(c.view.battle).toBeNull();
  });

  it('says it in Japanese whatever the server says', async () => {
    const time = new FakeTime(), s = new FakeStreet(time), api = s.api();
    let no = { message: '', status: 0 };
    const a = new Player(s, 1, 'P1', { api: { ...api, ask: () => Promise.reject(Object.assign(new Error(no.message), { status: no.status })) } });
    void a.enter();
    await time.run(200);
    for (const [message, status, shown] of [
      ['Too Many Attempts.', 429, '操作が多すぎます。少し待ってから、もう一度お試しください'],
      ['Server Error', 500, 'うまくいきませんでした。もう一度お試しください'],
      ['混み合っています。もう一度お試しください', 503, '混み合っています。もう一度お試しください'],
      ['Failed to fetch', 0, 'サーバーに接続できません'],
    ] as const) {
      no = { message, status };
      const asked = a.session.ask(sprint(2));
      await time.run(200);
      expect(await asked).toBe(false);
      expect(a.view).toMatchObject({ status: 'online', busy: false, error: shown });
    }
  });

  it('says why the server refuses, and nothing changes', async () => {
    const { time, players: [a, b, c] } = await street(3);
    void a.session.ask(sprint(2));
    await time.run(100);
    void b.session.answer(true);
    await time.run(100);
    const refused = c.session.ask(sprint(1));
    await time.run(100);
    expect(await refused).toBe(false);
    expect(c.view).toMatchObject({ error: '相手は対戦中です', asking: null, busy: false });
    c.session.clearError();
    expect(c.view.error).toBeNull();
  });

  it('hears of the room a course battle goes on in, on both sides, once', async () => {
    const { time, players: [a, b, c] } = await street(3);
    void a.session.ask({ kind: 'course', to: [2], track_id: 'oboro-downhill', time_of_day: 'dawn' });
    await time.run(100);
    void b.session.answer(true);
    await time.run(300);
    const rooms = (p: Player) => p.events.filter((e) => e.type === 'room');
    expect(rooms(a)).toMatchObject([{ code: 'ROOM1', host: true }]);
    expect(rooms(b)).toMatchObject([{ code: 'ROOM1', host: false }]);
    expect(rooms(c)).toEqual([]);
    await time.run(60_000);
    expect(rooms(a)).toHaveLength(1);
  });

  it('gets a finish through a dead line, and gives up on a time the server does not take', async () => {
    const { time, s, players: [a, b] } = await street(2);
    void a.session.ask(sprint(2));
    await time.run(100);
    void b.session.answer(true);
    await time.run(40_000);
    s.down = true;
    const sent = a.session.finish(30_500);
    await time.run(9000);
    s.down = false;
    await time.run(3000);
    expect(await sent).toBe(true);
    expect(b.view.battle!.racers.find((r) => r.id === 1)!.finish_ms).toBe(30_500);
    const cheat = b.session.finish(10);
    await time.run(100);
    expect(await cheat).toBe(false);
    expect(b.view.error).toBe('このタイムは受け付けられません');
  });

  it('closes a battle nobody finishes at its time', async () => {
    const { time, players: [a, b] } = await street(2);
    void a.session.ask(sprint(2));
    await time.run(100);
    void b.session.answer(true);
    await time.run(100);
    a.told();
    await time.run(301_000);
    expect(a.view.battle?.status).toBe('void');
    expect(a.told()).toEqual(['result']);
  });
});

describe('news that go astray', () => {
  it('are asked for when a number is left out', async () => {
    const { time, s, players: [a, b] } = await street(2);
    let lost = 0;
    s.drop = (name) => name === 'roam.challenge' && !lost++;
    void a.session.ask(sprint(2));
    await time.run(100);
    expect(b.view.asked).toBeNull();
    // the next news shows that something was missed
    void a.session.update({ color: '#abcdef' });
    await time.run(1000);
    expect(b.view.asked?.from).toBe(1);
    expect(b.told()).toEqual(['asked']);
  });

  it('do not undo what an answer has already said', async () => {
    const { time, s, players: [a, b] } = await street(2);
    // news take far longer than answers
    s.lag.news = 700;
    void a.session.ask(sprint(2));
    await time.run(100);
    void a.session.withdraw();
    await time.run(100);
    expect(a.view.asking).toBeNull();
    const seen = a.views.length;
    await time.run(2000);
    expect(a.views.slice(seen).every((v) => v.asking === null)).toBe(true);
    expect(a.told()).toEqual(['settled']);
    expect(b.told()).toEqual(['asked', 'settled']);
  });
});

describe('phrases', () => {
  it('go to the others, one at a time and only those there are', async () => {
    const { time, players: [a, b] } = await street(2);
    expect(a.session.say(2)).toBe(true);
    expect(a.session.say(3)).toBe(false);
    expect(a.session.say(ROAM_PHRASES.length)).toBe(false);
    await time.run(1600);
    expect(b.events).toEqual([{ type: 'said', id: 1, phrase: 2 }]);
    expect(a.events).toEqual([{ type: 'said', id: 1, phrase: 2 }]);
    expect(a.session.say(3)).toBe(true);
    for (const junk of [null, 'x', {}, [], [-1], [1.5], [ROAM_PHRASES.length], ['0'], [[1]]]) expect(readPhrase(junk)).toBeNull();
    expect(readPhrase([0])).toBe(0);
  });
});

describe('WorldBook', () => {
  const m = (id: number, over: Partial<RoamMember> = {}): RoamMember => ({ id, name: `P${id}`, slot: id, car_id: 'hayate', color: null, time_of_day: 'night', accepts: true, x: null, z: null, since_ms: 1, wins: 0, losses: 0, ...over });
  const world = (rev: number, members: RoamMember[], code = 'AAAAA'): RoamWorld => ({ code, city: 'shinjuku', channel: `presence-roam.${code}`, rev, server_time_ms: 0, server_took_ms: 0, me: 1, members, challenges: [], battles: [] });

  it('lays the news over the last whole, whichever comes first', () => {
    const b = new WorldBook();
    expect(b.hear('roam.member', { rev: 1, member: m(9) })).toBe(false);
    b.take(world(3, [m(1), m(2)]));
    expect(b.hear('roam.member', { rev: 5, member: m(2, { car_id: 'su7' }) })).toBe(true);
    expect(b.missing).toBe(true);
    expect(b.hear('roam.member', { rev: 4, member: m(2, { car_id: 'u9' }) })).toBe(true);
    // (4 was heard after 5, and 5 is what counts)
    expect(b.members.map((x) => x.car_id)).toEqual(['hayate', 'su7']);
    expect(b.missing).toBe(false);
    expect(b.hear('roam.member', { rev: 5, member: m(2) })).toBe(false);
    // an answer read before the news: they stay on top of it
    expect(b.take(world(4, [m(1), m(2, { car_id: 'u9' })]))).toBe(true);
    expect(b.members[1].car_id).toBe('su7');
    // … and an older one than the last is dropped
    expect(b.take(world(3, [m(1)]))).toBe(false);
    b.hear('roam.left', { rev: 6, id: 2 });
    expect(b.members.map((x) => x.id)).toEqual([1]);
    expect(b.rev).toBe(6);
    // another world begins anew
    expect(b.take(world(1, [m(1), m(3)], 'BBBBB'))).toBe(true);
    expect([b.code, b.rev, b.members.length]).toEqual(['BBBBB', 1, 2]);
  });

  it('has a plain car for a vehicle of a newer build than this page\'s', () => {
    // (a page stays open over a deploy: a vehicle it has no figures for stopped its picture as soon as it came near)
    const b = new WorldBook(), next = 'a-car-of-next-week' as CarId;
    const racer = (id: number, car_id: CarId) => ({ id, name: `P${id}`, car_id, color: null, slot: id, finish_ms: null, retired: false, place: null });
    const battle: RoamBattle = { id: 7, status: 'racing', seed: 1, time_of_day: 'night', route: { start: [0, 0, 0], points: [], length_m: 0, checkpoints: [], laps: 1 }, racers: [racer(2, next), racer(1, 'su7')], start_at_ms: 0, ends_at_ms: 0 };
    b.take({ ...world(3, [m(1, { car_id: 'su7' }), m(2, { car_id: next, name: 'B' })]), battles: [battle] });
    expect(b.members).toEqual([m(1, { car_id: 'su7' }), m(2, { car_id: 'hayate', name: 'B' })]);
    expect(b.battles[0].racers.map((r) => r.car_id)).toEqual(['hayate', 'su7']);
    b.hear('roam.member', { rev: 4, member: m(3, { car_id: 'toString' as CarId }) });
    b.hear('roam.battle', { rev: 5, battle: { ...battle, id: 8 } });
    expect(b.members[2].car_id).toBe('hayate');
    expect(b.battles[1].racers.map((r) => r.car_id)).toEqual(['hayate', 'su7']);
  });

  it('does not stumble over what it does not know', () => {
    const b = new WorldBook();
    b.take(world(1, [m(1)]));
    for (const [name, data] of [['roam.member', null], ['roam.member', {}], ['roam.member', { rev: 2 }], ['roam.weather', { rev: 2 }], ['client-say', [1]], ['roam.left', { rev: '2', id: 1 }]] as const) expect(b.hear(name, data)).toBe(false);
    expect(b.members).toHaveLength(1);
  });
});

describe('the server\'s clock', () => {
  it('goes by the quickest exchange, and notices when a clock has jumped', () => {
    let t = 0;
    const c = new ServerClock(() => t, () => 42);
    expect(c.serverNow()).toBe(42);
    // the server is 1000 ahead; a slow answer (400 ms there, 0 back) puts it 200 off at worst
    c.sample(0, 1400, 400);
    t = 400;
    expect(c.serverNow()).toBe(1600);
    expect(c.error).toBe(200);
    c.sample(400, 1410, 420);
    t = 420;
    expect(c.serverNow()).toBe(1420);
    // a slower one changes nothing
    c.sample(420, 1700, 1000);
    t = 1000;
    expect(c.serverNow()).toBe(2000);
    expect(c.toLocal(5000)).toBe(4000);
    // ten minutes on, one nearly as good counts again
    t = 600_000;
    c.sample(600_000 - 60, 600_000 + 1070 - 30, 600_000);
    expect(c.serverNow()).toBe(601_070);
    // the machine slept: our clock stood still for an hour
    c.sample(600_000, 601_000 + 3_600_000 + 100, 600_200);
    t = 600_200;
    expect(c.serverNow()).toBe(601_000 + 3_600_000 + 200);
  });

  it('does not take the server\'s work for the way', () => {
    // the server is 1000 ahead: 10 ms there, 200 of work, 6 back
    let t = 216;
    const c = new ServerClock(() => t);
    c.sample(0, 1210, 216, 200);
    expect(Math.abs(c.serverNow() - 1216)).toBeLessThanOrEqual(8);
    expect(c.error).toBe(8);
    // (without that figure it would be 102 off)
    const d = new ServerClock(() => t);
    d.sample(0, 1210, 216);
    expect(d.serverNow() - 1216).toBe(102);
    // one that cannot be is not believed
    c.sample(300, 1310, 320, 5000);
    t = 320;
    expect(c.error).toBeCloseTo(8 + 0.0104, 6);
  });
});

describe('api', () => {
  it('asks for the routes the server has', async () => {
    const seen: string[] = [], waited: string[] = [];
    const api = roamApi((path, init, token) => {
      seen.push(`${init?.method ?? 'GET'} ${path} ${init?.body ?? ''} ${token ?? ''}`.trim());
      if (!init?.signal) waited.push(`${init?.method} ${path}`);
      return Promise.resolve({} as never);
    });
    const p = { id: 1, name: 'A', token: 'T' };
    await api.count();
    await api.join(p, { city: 'shinjuku', car_id: 'hayate', color: null, time_of_day: 'night' });
    await api.beat(p, 'AB2CD', { x: 1.6, z: -2.4 });
    await api.beat(p, 'AB2CD', null);
    await api.leave(p, 'AB2CD');
    await api.answer(p, 'AB2CD', 7, false);
    await api.withdraw(p, 'AB2CD', 7);
    await api.finish(p, 'AB2CD', 8, 61234.4);
    await api.retire(p, 'AB2CD', 8);
    expect(seen).toEqual([
      'GET /roam',
      'POST /roam/join {"city":"shinjuku","car_id":"hayate","color":null,"time_of_day":"night"} T',
      'POST /roam/AB2CD/beat {"x":2,"z":-2} T',
      'POST /roam/AB2CD/beat {} T',
      'DELETE /roam/AB2CD/me  T',
      'POST /roam/AB2CD/challenges/7/answer {"accept":false} T',
      'DELETE /roam/AB2CD/challenges/7  T',
      'POST /roam/AB2CD/battles/8/finish {"time_ms":61234} T',
      'POST /roam/AB2CD/battles/8/retire {} T',
    ]);
    // (only the last word of a page that is being closed has all the time it takes)
    expect(waited).toEqual(['DELETE /roam/AB2CD/me']);
  });
});
