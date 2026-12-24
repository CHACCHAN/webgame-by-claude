import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoamEvent } from '../../../game/roam/RoamSession';

// (the page side of the free mode in Node: the game and the stay behind it are stand-ins that note what they are told)
const page = vi.hoisted(() => {
  const nothing = () => undefined;
  Object.assign(globalThis, {
    window: globalThis, location: { search: '', protocol: 'http:', host: 'test' }, addEventListener: nothing,
    localStorage: { getItem: () => null, setItem: nothing, removeItem: nothing }, document: { querySelector: () => null, addEventListener: nothing },
  });
  const chime = vi.fn(), game = { tune: nothing, on: nothing, roamMemory: {}, input: { clearPressed: nothing }, audio: { chime } };
  return { holder: { game }, chime, hear: nothing as (e: RoamEvent) => void };
});
vi.mock('../../GameCanvas', () => ({ gameHolder: page.holder }));
vi.mock('../../../store/roam', async (original) => ({ ...(await original<typeof import('../../../store/roam')>()), onRoam: (f: typeof page.hear) => void (page.hear = f) }));

import { useApp } from '../../../store/app';
import { roam } from '../../../store/roam';
import { closePanel, openPanel, wireRoam } from '../link';
import { useRoamUi } from '../view';

const asked = { type: 'asked', challenge: { id: 7, from: 2, kind: 'sprint', status: 'open', to: [{ id: 1, accept: null }] } } as unknown as RoamEvent;

describe('a battle asked for while the photo mode is open', () => {
  const answer = vi.spyOn(roam, 'answer'), update = vi.spyOn(roam, 'update');

  beforeEach(() => {
    wireRoam(page.holder.game as never);
    useApp.setState({ screen: 'roam' });
    useRoamUi.setState({ accepts: true, panel: 'none' });
    for (const f of [answer, update]) f.mockReset().mockResolvedValue(true);
    page.chime.mockReset();
  });

  it('is not possible: the server is told so for as long as it is open', () => {
    openPanel('photo');
    expect(update.mock.calls).toEqual([[{ accepts: false }]]);
    closePanel();
    expect(update.mock.calls).toEqual([[{ accepts: false }], [{ accepts: true }]]);
  });

  it('leaves alone who takes no requests anyway', () => {
    useRoamUi.setState({ accepts: false });
    openPanel('photo');
    closePanel();
    expect(update).not.toHaveBeenCalled();
  });

  it('is declined when it was on its way already: its card cannot be seen, and who asked would wait for nobody', () => {
    openPanel('photo');
    page.hear(asked);
    expect(answer.mock.calls).toEqual([[false]]);
    expect(page.chime).not.toHaveBeenCalled();
  });

  it('is shown to whoever is driving', () => {
    page.hear(asked);
    expect(answer).not.toHaveBeenCalled();
    expect(page.chime).toHaveBeenCalledOnce();
  });
});
