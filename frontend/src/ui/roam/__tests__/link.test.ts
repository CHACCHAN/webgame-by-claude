import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoamBattle, RoamChallenge } from '../../../api/roam';
import type { Game } from '../../../game/Game';
import { OTHER_FORMAT } from '../../../game/city/format';
import type { RoamEvent, RoamView } from '../../../game/roam/RoamSession';

// The ways into the free mode, across and out of it (`link.ts`), with a made-up game, session and room.

const at = vi.hoisted(() => {
  Object.assign(globalThis, { window: globalThis });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  const log: string[] = [];
  /** what a step waits for: let go by the test */
  const gates = new Map<string, () => void>();
  return {
    log,
    /** the free mode as the server has it */
    view: {} as Partial<RoamView>,
    room: null as { code: string } | null,
    back: null as { car_id: string; color: string | null } | null,
    /** … and whether the seat one comes back to takes requests */
    welcome: undefined as boolean | undefined,
    hold: (name: string) => new Promise<void>((r) => gates.set(name, r)),
    release: (name: string) => (gates.get(name)?.(), gates.delete(name)),
    held: new Set<string>(),
    /** the ids found in the town by whoever plays */
    found: [] as string[],
    /** what the town's server does not do */
    refused: new Set<string>(),
    game: null as unknown,
    /** what the page is told of the town (`onRoam`) */
    hear: (_: RoamEvent) => {},
  };
});
const wait = (name: string) => (at.held.has(name) ? at.hold(name) : Promise.resolve());
const settle = () => new Promise((r) => setTimeout(r, 0));

vi.mock('../../GameCanvas', () => ({ gameHolder: { get game() { return at.game; } } }));
vi.mock('../../sfx', () => ({ sfx: new Proxy({}, { get: () => () => {} }) }));
vi.mock('../../hud/meters/VehicleCluster', () => ({ preloadCluster: async () => {} }));
vi.mock('../../../game/roam/RoamTown', () => ({ RoamTown: { of: () => ({ planner: { goals: [] }, arrival: () => ({ x: 1, z: 2, heading: 0 }) }) } }));
vi.mock('../../../api/client', () => ({ loadFound: () => at.found, saveFound: () => {}, loadPlayer: () => ({ id: 1 }) }));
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
  roam: new Proxy({ clock: { toLocal: (x: number) => x } } as Record<string, unknown>, { get: (o, k: string) => o[k] ?? (async (what: unknown) => (at.log.push(`${k} ${JSON.stringify(what) ?? ''}`.trim()), !at.refused.has(k))) }),
  roamNet: {}, roamServerNow: () => 0, onRoam: (f: (e: RoamEvent) => void) => void (at.hear = f),
  enterRoam: async (seat: { car_id: string }) => void at.log.push(`into the town with ${seat.car_id}`),
  leaveRoam: () => void at.log.push('out of the town'),
  backToCity: async (accepts: boolean) => void ((at.back = null), (at.welcome = accepts)),
  cameFromCity: () => at.back !== null, seatToReturnTo: () => at.back,
  goToCourseBattle: async () => true,
}));

const { useApp } = await import('../../../store/app');
const { useSettings } = await import('../../../store/settings');
const { useRoamUi } = await import('../view');
const link = await import('../link');
const screen = () => useApp.getState().screen;
link.wireRoam({ roamMemory: {}, on() {}, tune() {} } as unknown as Game);

beforeEach(() => {
  at.log.length = 0;
  at.held.clear();
  at.refused.clear();
  at.view = { asking: null, asked: null, battle: null, members: [] };
  at.room = at.back = null;
  at.game = {
    city: { files: {}, stream: {} }, track: { startS: 0, pointAt: () => ({ x: 0, z: 0 }) }, roamMemory: { found: new Set(), at: null }, input: { clearPressed: () => {} },
    initAudio: () => {}, startAttract: () => void at.log.push('the title\'s drive'),
    prepareRace: ({ carId }: { carId: string }) => wait(carId), switchCourse: (id: string) => (at.log.push(`course ${id}`), wait('course')),
    startRoam: ({ carId }: { carId: string }) => void at.log.push(`drives ${carId}`),
  };
  useApp.getState().set({ carId: 'hayate', carColor: null, busy: null });
  useRoamUi.setState({ panel: 'none', inside: false, driven: null, name: null, feed: [], putAway: null });
});

describe('what was found in the town', () => {
  it('is that of whoever plays now: nothing of a member is left on the page after a logout', async () => {
    const { found } = (at.game as { roamMemory: { found: Set<string> } }).roamMemory;
    at.found = ['gyoen', 'tocho'];
    void link.openTown();
    await settle();
    expect([...found]).toEqual(['gyoen', 'tocho']);
    at.found = [];
    void link.openTown();
    await settle();
    expect([...found]).toEqual([]);
  });
});

describe('a new visit to the town', () => {
  it('begins where the town does, not where the last one ended', async () => {
    const memory = (at.game as { roamMemory: { at: unknown } }).roamMemory;
    memory.at = { x: 1828, z: -1155, heading: 0, y: 20 };
    void link.openTown();
    await settle();
    expect(memory.at).toBeNull();
  });
});

describe('out onto the street', () => {
  const go = (carId: 'hayate' | 'r34') => (useApp.getState().set({ carId }), void link.driveOff());

  it('is called off by going back, and leaves nobody in the town who has left it', async () => {
    useApp.getState().go('roamGear');
    at.held.add('hayate');
    go('hayate');
    await settle();
    expect(useApp.getState().busy).not.toBeNull();
    useApp.getState().go('roamSky');
    expect(useApp.getState().busy).toBeNull();
    void link.closeTown();
    await settle();
    at.release('hayate');
    await settle();
    expect(screen()).toBe('modes');
    expect(at.log).toEqual(['out of the town', 'course oboro-downhill', 'the title\'s drive']);
  });

  it('goes with what was chosen last, once, however often it is asked for', async () => {
    useApp.getState().go('roamGear');
    at.held.add('hayate').add('r34');
    go('hayate');
    go('hayate');
    useApp.getState().go('roamSky');
    useApp.getState().go('roamGear');
    go('r34');
    go('r34');
    // (the garage goes on being looked through)
    useApp.getState().set({ carId: 'hayate' });
    at.release('r34');
    await settle();
    at.release('hayate');
    await settle();
    expect(screen()).toBe('roam');
    expect(at.log).toEqual(['into the town with r34', 'drives r34']);
    expect(useApp.getState()).toMatchObject({ carId: 'r34', busy: null });
  });
});

describe('the town that is still on its way', () => {
  /** the engine's side of it: it comes when the test lets it, or ends as soon as it is called off */
  const slowly = () => Object.assign(at.game as object, { switchCourse: (id: string, off?: AbortSignal) => {
    at.log.push(`course ${id}`);
    return id === 'shinjuku' ? Promise.race([at.hold('course'), new Promise((_, no) => off!.addEventListener('abort', () => (at.log.push('called off'), no(off!.reason))))]) : Promise.resolve();
  } });

  it('is called off by going back, before the next world begins, and nobody is told that it failed', async () => {
    slowly();
    void link.openTown();
    await settle();
    expect(screen()).toBe('roamLoad');
    void link.closeTown();
    expect(screen()).toBe('loading');
    await settle();
    expect(screen()).toBe('modes');
    expect(at.log).toEqual(['course shinjuku', 'out of the town', 'called off', 'course oboro-downhill', 'the title\'s drive']);
    expect(useRoamUi.getState().failed).toBeNull();
    // (and it can be asked for again)
    void link.openTown();
    await settle();
    at.release('course');
    await settle();
    expect(screen()).toBe('roamCar');
  });

  it('puts nobody on its streets who left while the vehicle was got ready', async () => {
    at.back = { car_id: 'r34', color: null };
    at.held.add('r34');
    void link.returnToTown();
    await settle();
    expect(screen()).toBe('roamLoad');
    void link.closeTown();
    await settle();
    at.release('r34');
    await settle();
    expect(screen()).toBe('modes');
    expect(at.log).not.toContain('drives r34');
  });
});

describe('a page that was open while the game was updated', () => {
  const reload = vi.fn(), kept = new Map<string, string>();
  beforeEach(() => {
    vi.useFakeTimers();
    reload.mockClear();
    kept.clear();
    vi.stubGlobal('location', { reload });
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const turned = () => vi.advanceTimersByTimeAsync(5000);

  it('is loaded anew, once, when the town is of the new version, and says so first', async () => {
    Object.assign(at.game as object, { switchCourse: async () => { throw new Error(OTHER_FORMAT); } });
    void link.openTown();
    await vi.advanceTimersByTimeAsync(100);
    expect([useApp.getState().loading?.label, useRoamUi.getState().failed, reload.mock.calls.length]).toEqual([expect.stringContaining('更新されました'), null, 0]);
    await turned();
    expect(reload).toHaveBeenCalledOnce();
    // (it did not help: no second time, but a word)
    void link.openTown();
    await turned();
    expect(reload).toHaveBeenCalledOnce();
    expect(useRoamUi.getState().failed).toContain('版が合いません');
  });

  it('drives on in the town, is told, and is loaded anew on the way out', async () => {
    const stream = { outdated: false, onOutdated: null as (() => void) | null };
    Object.assign((at.game as { city: object }).city, { stream });
    const drive = { setBattle() {} };
    Object.assign(at.game as object, { roam: drive, on: (f: (e: object) => void) => f({ type: 'phase', phase: 'roam' }), tune() {} });
    link.wireRoam(at.game as Game);
    stream.outdated = true;
    for (let k = 0; k < 5; k++) stream.onOutdated!();
    expect(useRoamUi.getState().feed.map((l) => l.text)).toEqual([expect.stringContaining('更新されました')]);
    expect(reload).not.toHaveBeenCalled();
    void link.closeTown();
    await turned();
    expect(reload).toHaveBeenCalledOnce();
    expect(at.log).not.toContain('course oboro-downhill');
  });

  it('says in its own words why the town did not come', async () => {
    const why = async (e: Error) => {
      Object.assign(at.game as object, { switchCourse: async () => { throw e; } });
      void link.openTown();
      await turned();
      return useRoamUi.getState().failed;
    };
    expect(await why(new Error('https://a.host/city/shinjuku/index.json: 503'))).toBe('データを受け取れませんでした（503）');
    expect(await why(new TypeError('Failed to fetch'))).toBe('サーバーに接続できません');
    expect(await why(new SyntaxError('Unexpected token <'))).toBe('データを受け取れませんでした');
    expect(await why(new Error('地面と建物が届きませんでした'))).toBe('地面と建物が届きませんでした');
  });
});

describe('a battle that begins', () => {
  it('fetches one out of the garage, in the vehicle the others know', async () => {
    useRoamUi.setState({ driven: { carId: 'r34', color: null } });
    link.changeVehicle();
    expect(screen()).toBe('roamCar');
    // (another one was just being got ready)
    at.held.add('hayate');
    useApp.getState().set({ carId: 'hayate' });
    void link.driveOff();
    at.hear({ type: 'battle', battle: {} as RoamBattle });
    await settle();
    at.release('hayate');
    await settle();
    expect(screen()).toBe('roam');
    expect(at.log).toEqual(['update {"accepts":false}', 'update {"car_id":"r34","color":null,"accepts":true}', 'drives r34']);
    expect(useApp.getState().carId).toBe('r34');
  });
});

describe('a request that was on its way', () => {
  it('is declined where nobody can see it: in the garage, and over a photograph', async () => {
    const asked = () => at.hear({ type: 'asked', challenge: { id: 7, from: 2, to: [{ id: 1, accept: null }], status: 'open' } as RoamChallenge });
    useApp.getState().go('roamCar');
    asked();
    useApp.getState().go('roam');
    asked();
    expect(at.log).toEqual(['answer false']);
    useRoamUi.setState({ panel: 'photo' });
    asked();
    expect(at.log).toEqual(['answer false', 'answer false']);
  });
});

describe('the photo mode over the town', () => {
  it('takes no requests for as long as it is open, and leaves alone who takes none anyway', () => {
    link.openPanel('photo');
    link.closePanel();
    expect(at.log).toEqual(['update {"accepts":false}', 'update {"accepts":true}']);
    useRoamUi.setState({ accepts: false });
    link.openPanel('photo');
    link.closePanel();
    expect(at.log).toHaveLength(2);
    useRoamUi.setState({ accepts: true });
  });
});

describe('the list of skies over the town', () => {
  it('leaves the sky that was chosen, whoever closes it', () => {
    const seen: string[] = [];
    (at.game as { roam?: unknown }).roam = { setTime: (t: string) => seen.push(t) };
    useSettings.getState().set({ timeOfDay: 'night' });
    link.openPanel('sky');
    expect(seen).toEqual([]);
    // (dawn has only been looked at when a battle begins)
    at.hear({ type: 'battle', battle: {} as RoamBattle });
    expect([useRoamUi.getState().panel, seen]).toEqual(['none', ['night']]);
    link.openPanel('sky');
    useSettings.getState().set({ timeOfDay: 'dawn' });
    link.openPanel('menu');
    expect(seen).toEqual(['night', 'dawn']);
    link.closePanel();
    expect(seen).toHaveLength(2);
  });
});

describe('a battle given up', () => {
  it('is said once the server has it, and not when it has not', async () => {
    const said = () => useRoamUi.getState().feed.map((l) => l.text);
    useRoamUi.setState({ panel: 'menu' });
    at.refused.add('retire');
    void link.giveUp();
    await settle();
    expect([useRoamUi.getState().panel, said()]).toEqual(['none', []]);
    at.refused.clear();
    void link.giveUp();
    await settle();
    expect(at.log).toEqual(['retire', 'retire']);
    expect(said()).toEqual(['対戦をリタイアしました']);
  });
});

describe('home before the others', () => {
  const racer = (id: number, name: string, finish_ms: number | null, place: number | null = null) => ({ id, name, finish_ms, retired: false, place });
  const said = () => useRoamUi.getState().feed.map((l) => l.text);
  const racing = (mine: number | null) => ({ id: 5, status: 'racing', racers: [racer(1, 'わたし', mine), racer(2, 'カナエ', null)] }) as unknown as RoamBattle;
  const over = { id: 5, status: 'finished', racers: [racer(1, 'わたし', 92_000, 2), racer(2, 'カナエ', 91_000, 1)] } as unknown as RoamBattle;

  it('one can close the card that waits for them, and the result comes as a line', () => {
    Object.assign(at.view, { selfId: 1, battle: racing(null) });
    expect(link.cardShown()).toBe(false);
    at.view.battle = racing(92_000);
    expect(link.cardShown()).toBe(true);
    link.closeCard();
    expect(link.cardShown()).toBe(false);
    expect(at.log).toEqual([]);
    at.view.battle = over;
    at.hear({ type: 'result', battle: over });
    expect(said()).toEqual(['対戦結果：2位　1位は カナエ　1:31.000']);
    expect(at.log).toEqual(['dismiss']);
  });

  it('… or leaves it open: then the card says it and no line', () => {
    Object.assign(at.view, { selfId: 1, battle: over });
    at.hear({ type: 'result', battle: over });
    expect([link.cardShown(), said()]).toEqual([true, []]);
    link.closeCard();
    expect(at.log).toEqual(['dismiss']);
  });

  it('hears of a battle that ended behind the next one', () => {
    Object.assign(at.view, { selfId: 1, battle: { ...racing(null), id: 6 } });
    at.hear({ type: 'result', battle: over });
    expect(said()).toHaveLength(1);
    expect(at.log).toEqual([]);
  });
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

  it('leads back at once, however long the server takes over the room that is left', async () => {
    at.back = { car_id: 'r34', color: null };
    at.room = { code: 'ABCD' };
    at.held.add('room');
    useApp.getState().go('onlineResults');
    void link.returnToTown();
    // (the room's own screen would say that it was closed)
    expect(screen()).toBe('roamLoad');
    await settle();
    expect(screen()).toBe('roam');
    expect(at.log).toEqual(['leaves the room', 'course shinjuku', 'drives r34']);
  });

  it('leads back to a seat that takes requests as the player has it, also when it began while one was in the garage', async () => {
    // (the seat takes none there, and that is the seat one leaves for the room)
    for (const accepts of [true, false]) {
      useRoamUi.setState({ accepts });
      at.back = { car_id: 'r34', color: null };
      void link.returnToTown();
      await settle();
      expect(at.welcome).toBe(accepts);
    }
    useRoamUi.setState({ accepts: true });
  });
});
