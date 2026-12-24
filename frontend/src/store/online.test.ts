import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomState } from '../api/client';

// (the store as the page has it, in Node: the game behind it is a stand-in that notes what it is told)
const page = vi.hoisted(() => {
  const kept = new Map<string, string>();
  const localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  Object.assign(globalThis, { window: globalThis, location: { search: '', protocol: 'http:', host: 'test' }, localStorage });
  return { holder: { game: null as unknown } };
});
vi.mock('../ui/GameCanvas', () => ({ gameHolder: page.holder }));
vi.mock('./realtime', async (original) => ({ ...(await original<typeof import('./realtime')>()), openPusher: () => Promise.reject(new Error('no socket here')) }));

import { api, ApiError } from '../api/client';
import { useApp } from './app';
import { joinRoom, leaveRoom, startOnlineRace, useOnline } from './online';

/** the server: its clock runs with the page's `performance.now()`, whatever the machine takes for the time of day */
const AHEAD = 1_800_000_000_000;
const serverNow = () => AHEAD + performance.now();
const player = { id: 1, name: 'A', token: 't' };
const seat = (id: number, over: object = {}) => ({ id, name: `P${id}`, car_id: 'hayate', color: null, slot: id - 1, loaded: true, ready: true, finish_ms: null, ...over });
let room: RoomState;
/** a request that takes `there` + `back` ms */
const answer = (change: () => void = () => undefined, there = 20, back = 20) => async () => {
  await new Promise((r) => setTimeout(r, there));
  change();
  const now = { ...room, server_time_ms: Math.floor(serverNow()) };
  await new Promise((r) => setTimeout(r, back));
  return structuredClone(now);
};
let game: { startRace: ReturnType<typeof vi.fn>; showLobby: ReturnType<typeof vi.fn> };
/** what the game tells the page */
let tell: ((e: unknown) => void)[];

beforeEach(() => {
  vi.useFakeTimers({ now: 1_700_000_000_000 });
  room = {
    code: 'ABCD', track_id: 'oboro-downhill', time_of_day: 'night', status: 'waiting', race_no: 0, host_id: 1, start_at_ms: null, server_time_ms: 0, max_players: 5,
    players: [seat(1), seat(2)],
  } as unknown as RoomState;
  const nothing = () => undefined;
  game = { startRace: vi.fn(), showLobby: vi.fn() };
  tell = [];
  page.holder.game = {
    ...game, course: { id: 'oboro-downhill' }, timeOfDay: 'night', on: (f: (e: unknown) => void) => void tell.push(f), initAudio: nothing, applyTimeOfDay: nothing, showGarage: nothing,
    remotes: { standings: () => [], clear: nothing }, net: { attach: nothing, impaired: null, setMode: nothing },
  };
  vi.spyOn(api, 'realtime').mockResolvedValue({ enabled: false } as never);
  vi.spyOn(api.rooms, 'get').mockImplementation(answer());
  vi.spyOn(api.rooms, 'join').mockImplementation(answer());
  vi.spyOn(api.rooms, 'leave').mockResolvedValue({ left: true } as never);
  vi.spyOn(api.rooms, 'start').mockImplementation(answer(() => void Object.assign(room, { status: 'racing', race_no: room.race_no + 1, start_at_ms: Math.floor(serverNow()) + 6000 }), 40, 40));
  useApp.setState({ loading: null, screen: 'online' });
  useOnline.setState({ player, room: null, busy: false, error: null });
});
afterEach(async () => {
  await leaveRoom();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const enter = async () => {
  void joinRoom('ABCD');
  await vi.advanceTimersByTimeAsync(200);
  expect(useOnline.getState().room?.code).toBe('ABCD');
};

describe('a room of the online battles', () => {
  it('starts at the same moment for everybody, also on a machine whose clock is set meanwhile', async () => {
    await enter();
    // (it had been wrong by minutes, and the system puts it right while the page is open)
    vi.setSystemTime(Date.now() - 240_000);
    void startOnlineRace();
    await vi.advanceTimersByTimeAsync(200);
    expect(game.startRace).toHaveBeenCalledOnce();
    const { startAt } = game.startRace.mock.calls[0][0].online;
    expect(Math.abs(startAt - (room.start_at_ms! - AHEAD))).toBeLessThan(25);
  });

  it('brings the finish to the server also when the connection was gone just then', async () => {
    await enter();
    void startOnlineRace();
    await vi.advanceTimersByTimeAsync(200);
    const crossed = (change: () => void) => answer(change)();
    const finish = vi.spyOn(api.rooms, 'finish').mockRejectedValueOnce(new ApiError('サーバーに接続できません', 0)).mockRejectedValueOnce(new ApiError('Service Unavailable', 503))
      .mockImplementation((_, __, ___, timeMs) => crossed(() => void (room.players[0].finish_ms = timeMs)));
    // (the page goes to the results at the line: ui/GameCanvas.tsx)
    useApp.setState({ screen: 'onlineResults' });
    for (const f of tell) f({ type: 'finish', result: { mode: 'online', timeMs: 201_234 } });
    await vi.advanceTimersByTimeAsync(12_000);
    expect(useOnline.getState().room!.players[0].finish_ms).toBe(201_234);
    expect(useOnline.getState().error).toBeNull();
    expect(finish.mock.calls.map((c) => c.slice(1))).toEqual(Array(3).fill(['ABCD', 1, 201_234]));
    // the next race has a time of its own: nothing of this one goes there
    Object.assign(room, { status: 'racing', race_no: 2, start_at_ms: Math.floor(serverNow()) + 6000 });
    room.players[0].finish_ms = null;
    await vi.advanceTimersByTimeAsync(12_000);
    expect(finish).toHaveBeenCalledTimes(3);
  });

  it('does not ask again for a time the server refuses', async () => {
    await enter();
    void startOnlineRace();
    await vi.advanceTimersByTimeAsync(200);
    const finish = vi.spyOn(api.rooms, 'finish').mockRejectedValue(new ApiError('このレースはもう終わっています', 409));
    useApp.setState({ screen: 'onlineResults' });
    for (const f of tell) f({ type: 'finish', result: { mode: 'online', timeMs: 5 } });
    await vi.advanceTimersByTimeAsync(12_000);
    expect(finish).toHaveBeenCalledOnce();
    expect(useOnline.getState().error).toBe('このレースはもう終わっています');
  });

  it('has a plain car for a member in a vehicle of a newer build than this page\'s', async () => {
    room.players[1] = seat(2, { car_id: 'a-car-of-next-week', color: '#123456' }) as never;
    await enter();
    expect(useOnline.getState().room!.players.map((p) => p.car_id)).toEqual(['hayate', 'hayate']);
    expect(game.showLobby.mock.lastCall![0].map((e: { carId: string }) => e.carId)).toEqual(['hayate', 'hayate']);
    void startOnlineRace();
    await vi.advanceTimersByTimeAsync(200);
    expect(game.startRace.mock.calls[0][0].online.peers).toMatchObject([{ id: 2, carId: 'hayate' }]);
  });
});
