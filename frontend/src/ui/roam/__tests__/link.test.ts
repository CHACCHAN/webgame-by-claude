import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoamView } from '../../../game/roam/RoamSession';

// The ways into the free mode, across and out of it (`link.ts`), with a made-up game, session and room.

const at = vi.hoisted(() => {
  Object.assign(globalThis, { window: globalThis });
  const log: string[] = [];
  /** what a step waits for: let go by the test */
  const gates = new Map<string, () => void>();
  return {
    log,
    /** the free mode as the server has it */
    view: {} as Partial<RoamView>,
    room: null as { code: string } | null,
    back: null as { car_id: string; color: string | null } | null,
    hold: (name: string) => new Promise<void>((r) => gates.set(name, r)),
    release: (name: string) => (gates.get(name)?.(), gates.delete(name)),
    held: new Set<string>(),
    game: null as unknown,
  };
});
const wait = (name: string) => (at.held.has(name) ? at.hold(name) : Promise.resolve());
const settle = () => new Promise((r) => setTimeout(r, 0));

vi.mock('../../GameCanvas', () => ({ gameHolder: { get game() { return at.game; } } }));
vi.mock('../../sfx', () => ({ sfx: new Proxy({}, { get: () => () => {} }) }));
vi.mock('../../hud/meters/VehicleCluster', () => ({ preloadCluster: async () => {} }));
vi.mock('../../../game/roam/RoamTown', () => ({ RoamTown: { of: () => ({ planner: { goals: [] }, arrival: () => ({ x: 1, z: 2, heading: 0 }) }) } }));
vi.mock('../../../api/client', () => ({ loadFound: () => [], saveFound: () => {}, loadPlayer: () => ({ id: 1 }) }));
vi.mock('../../../store/account', () => ({ useAccount: { getState: () => ({ known: true, member: null }) } }));
vi.mock('../../../store/online', () => ({
  useOnline: { getState: () => ({ room: at.room, error: null }) },
  leaveRoom: async () => {
    at.log.push('leaves the room');
    at.room = null;
    await wait('room');
  },
}));
vi.mock('../../../store/roam', () => ({
  useRoam: { getState: () => at.view, subscribe: () => {} },
  roam: new Proxy({ clock: { toLocal: (x: number) => x } } as Record<string, unknown>, { get: (o, k: string) => o[k] ?? (async (what: unknown) => (at.log.push(`${k} ${JSON.stringify(what) ?? ''}`.trim()), true)) }),
  roamNet: {}, roamServerNow: () => 0, onRoam: () => {},
  enterRoam: async (seat: { car_id: string }) => void at.log.push(`into the town with ${seat.car_id}`),
  leaveRoam: () => void at.log.push('out of the town'),
  backToCity: async () => void (at.back = null),
  cameFromCity: () => at.back !== null, seatToReturnTo: () => at.back,
  goToCourseBattle: async () => true,
}));

const { useApp } = await import('../../../store/app');
const link = await import('../link');
const screen = () => useApp.getState().screen;

beforeEach(() => {
  at.log.length = 0;
  at.held.clear();
  at.view = { asking: null, asked: null, battle: null, members: [] };
  at.room = at.back = null;
  at.game = {
    city: { files: {} }, track: { startS: 0, pointAt: () => ({ x: 0, z: 0 }) }, roamMemory: { found: new Set(), at: null }, input: { clearPressed: () => {} },
    initAudio: () => {}, startAttract: () => void at.log.push('the title\'s drive'),
    prepareRace: ({ carId }: { carId: string }) => wait(carId), switchCourse: (id: string) => (at.log.push(`course ${id}`), wait('course')),
    startRoam: ({ carId }: { carId: string }) => void at.log.push(`drives ${carId}`),
  };
  useApp.getState().set({ carId: 'hayate', carColor: null, busy: null });
});

describe('a battle on a course that was agreed on in the town', () => {
  it('given up in the middle leads back into the town, any other room to the lobby', async () => {
    at.back = { car_id: 'r34', color: null };
    at.room = { code: 'ABCD' };
    useApp.getState().go('race');
    link.quitRoom();
    await settle();
    expect(screen()).toBe('roam');
    expect(at.log).toEqual(['leaves the room', 'course shinjuku', 'drives r34']);

    at.log.length = 0;
    at.room = { code: 'EFGH' };
    useApp.getState().go('race');
    link.quitRoom();
    await settle();
    expect(screen()).toBe('online');
    expect(at.log).toEqual(['leaves the room', 'the title\'s drive']);
  });
});
