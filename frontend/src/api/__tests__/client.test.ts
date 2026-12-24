import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, asProgress, legacyToken, loadCarBests, loadFound, loadGuest, loadPlayer, loadRivalRecord, mergeProgress, readProgress, resetGuest, saveCarBest, saveFound, saveRivalResult, type Progress } from '../client';
import { mergeFavourites } from '../../store/account';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const memory = () => {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
};

// Members come from Authentik (a cookie the scripts never see); everyone else is a guest with a pass for the sitting.
describe('who plays', () => {
  let local: ReturnType<typeof memory>;
  let session: ReturnType<typeof memory>;
  let calls: string[];
  let known: Set<string>;
  let member: { id: number; name: string } | null;
  let made: number;

  beforeEach(async () => {
    local = memory();
    session = memory();
    calls = [];
    known = new Set();
    member = null;
    made = 0;
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', session);
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      const headers = init.headers as Record<string, string>;
      calls.push(`${method} ${url}${headers.Authorization ? ' as ' + headers.Authorization.replace('Bearer ', '') : ''}`);
      expect(headers['X-Touge-Client']).toBe('1');
      expect(init.credentials).toBe('same-origin');
      const token = (headers.Authorization ?? '').replace('Bearer ', '');
      if (url.endsWith('/auth/me')) return json(200, { enabled: true, member });
      if (url.endsWith('/players') && method === 'POST') {
        const { name } = JSON.parse(init.body as string);
        const t = `pass-${++made}`;
        known.add(t);
        return json(201, { id: 10 + made, name, token: t, expires_at: 'soon' });
      }
      if (url.endsWith('/players/me')) return known.has(token) ? json(200, { id: 3, name: 'a' }) : json(401, { message: 'Unauthenticated player.' });
      return json(404, {});
    });
    await api.auth.me();
    resetGuest();
    calls.length = 0;
  });

  afterEach(() => vi.unstubAllGlobals());

  it('says why a request was refused in the player\'s language', async () => {
    const refused = async (status: number, body: unknown) => {
      vi.stubGlobal('fetch', async () => json(status, body));
      return api.auth.me().then(() => null, (e: Error) => e.message);
    };
    // (the framework's own limit speaks English, the game's rules do not)
    expect(await refused(429, { message: 'Too Many Attempts.' })).toMatch(/1分ほど待って/);
    expect(await refused(429, { message: '本日のAI窓口の利用回数に達しました。' })).toBe('本日のAI窓口の利用回数に達しました。');
    expect(await refused(409, { message: 'このルームは満員です' })).toBe('このルームは満員です');
    // (the proxy answering for a server that is down: `OnlineError` knows it by this)
    expect(await refused(502, null)).toBe('HTTP 502');
  });

  it('a guest is the name typed: a pass for the sitting, kept nowhere but in the page', async () => {
    expect(loadPlayer()).toBeNull();
    const p = await api.ensurePlayer('a');
    expect(p).toEqual({ id: 11, name: 'a', token: 'pass-1' });
    expect(loadGuest()?.token).toBe('pass-1');
    expect(local.store.size + session.store.size).toBe(0);
    // the same name again in this sitting is the same guest
    expect((await api.ensurePlayer('a')).token).toBe('pass-1');
    expect(calls).toEqual(['POST /api/players', 'GET /api/players/me as pass-1']);
  });

  it('another name is another guest, not a rename of the records before', async () => {
    await api.ensurePlayer('a');
    const p = await api.ensurePlayer('b');
    expect(p).toEqual({ id: 12, name: 'b', token: 'pass-2' });
    expect(calls).toEqual(['POST /api/players', 'POST /api/players']);
  });

  it('a pass the server no longer knows is replaced', async () => {
    await api.ensurePlayer('a');
    known.clear();
    expect((await api.ensurePlayer('a')).token).toBe('pass-2');
    expect(calls).toEqual(['POST /api/players', 'GET /api/players/me as pass-1', 'POST /api/players']);
  });

  it("a guest's progress is in the page only; a member's is kept on the machine", async () => {
    saveCarBest('oboro-downhill', 'hayate', 150_000);
    saveRivalResult('oboro-downhill', 'ace', true);
    expect(loadCarBests('oboro-downhill')).toEqual({ hayate: 150_000 });
    expect(loadRivalRecord('oboro-downhill', 'ace')).toEqual({ wins: 1, losses: 0 });
    saveFound('shinjuku', ['aa']);
    expect(loadFound('shinjuku')).toEqual(['aa']);
    expect(readProgress([])).toMatchObject({ carBests: { 'oboro-downhill': { hayate: 150_000 } }, found: { shinjuku: ['aa'] } });
    expect(local.store.size + session.store.size).toBe(0);

    // what the browser kept from before is not a guest's to see
    local.store.set('touge-car-bests:kirifuri-lakeside', JSON.stringify({ r34: 140_000 }));
    expect(loadCarBests('kirifuri-lakeside')).toEqual({});
    // a member logging in there finds it (and it goes into the save: store/account.ts)
    member = { id: 5, name: 'ryo' };
    await api.auth.me();
    expect(loadCarBests('kirifuri-lakeside')).toEqual({ r34: 140_000 });
    saveCarBest('kirifuri-lakeside', 'r34', 139_000);
    expect(JSON.parse(local.store.get('touge-car-bests:kirifuri-lakeside')!)).toEqual({ r34: 139_000 });
  });

  it('the player a browser kept from before logs nobody in', async () => {
    local.store.set('touge-player', JSON.stringify({ id: 3, name: 'old', token: 'for-good' }));
    expect(loadPlayer()).toBeNull();
    expect(legacyToken()).toBe('for-good');
    expect((await api.ensurePlayer('old')).token).toBe('pass-1');
  });

  it('a member is themselves whatever name is typed, and carries no token', async () => {
    member = { id: 5, name: 'ryo' };
    await api.auth.me();
    calls.length = 0;
    expect(await api.ensurePlayer('someone else')).toEqual({ id: 5, name: 'ryo', member: true });
    expect(loadPlayer()?.name).toBe('ryo');
    expect(calls).toEqual([]);
    expect(session.store.size + local.store.size).toBe(0);
  });
});

describe("a member's save data", () => {
  const p = (over: Partial<Progress>): Progress => ({ v: 1, carBests: {}, rivals: {}, favourites: [], ...over });

  it('two copies become one: the better time, the larger battle record, every favourite', () => {
    const a = p({ carBests: { oboro: { hayate: 150_000, r34: 140_000 } }, rivals: { oboro: { ace: { wins: 2, losses: 1 } } }, favourites: ['hayate'] });
    const b = p({ carBests: { oboro: { hayate: 149_000 }, kirifuri: { supra: 200_000 } }, rivals: { oboro: { ace: { wins: 1, losses: 3 }, rookie: { wins: 1, losses: 0 } } }, favourites: ['r34', 'hayate'] });
    expect(mergeProgress(a, b)).toEqual(
      p({
        carBests: { oboro: { hayate: 149_000, r34: 140_000 }, kirifuri: { supra: 200_000 } },
        rivals: { oboro: { ace: { wins: 2, losses: 3 }, rookie: { wins: 1, losses: 0 } } },
        favourites: ['hayate', 'r34'],
      }),
    );
    // (neither copy is changed)
    expect(a.carBests.oboro.hayate).toBe(150_000);
  });

  it('places found in the town of the free mode are kept with it, either copy\'s', () => {
    const a = p({ found: { shinjuku: ['aa', 'bb'] } }), b = p({ found: { shinjuku: ['bb', 'cc'] } });
    expect(mergeProgress(a, b).found).toEqual({ shinjuku: ['aa', 'bb', 'cc'] });
    // a save of before the free mode has none, and gets none
    expect('found' in mergeProgress(p({}), p({}))).toBe(false);
    expect(mergeProgress(p({}), b).found).toEqual({ shinjuku: ['bb', 'cc'] });
    expect(asProgress({ found: { shinjuku: ['aa', 3, 'aa', 'x'.repeat(40)], nowhere: 'no list' } }).found).toEqual({ shinjuku: ['aa'] });
  });

  it('whatever the server holds is read safely', () => {
    expect(asProgress(null)).toEqual(p({}));
    expect(asProgress({ carBests: { oboro: { hayate: 'fast', r34: -1, supra: 1000 } }, rivals: { oboro: { ace: { wins: 2.7 } } }, favourites: ['a', 3, null] })).toEqual(
      p({ carBests: { oboro: { supra: 1000 } }, rivals: { oboro: { ace: { wins: 2, losses: 0 } } }, favourites: ['a'] }),
    );
  });

  it('a star taken away on this machine stays away, one given on another arrives', () => {
    // last agreed: hayate, r34. Here r34 was unstarred and supra starred; elsewhere s15 was starred.
    expect(mergeFavourites(['hayate', 'supra'], ['hayate', 'r34', 's15'], ['hayate', 'r34'])).toEqual(['hayate', 's15', 'supra']);
    // a first login: everything of both
    expect(mergeFavourites(['hayate'], ['r34'], [])).toEqual(['r34', 'hayate']);
  });
});
