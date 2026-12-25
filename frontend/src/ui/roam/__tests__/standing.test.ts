import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { RoamStatus } from '../../../game/roam/RoamSession';

// The line that says who else is here (`Standing`), without a page and without a game.

const at = vi.hoisted(() => ({ view: { status: 'online' as string, members: [] as unknown[], code: 'AB2CD' as string | null, battle: null } }));
vi.mock('../../../store/roam', () => ({ useRoam: (of: (v: typeof at.view) => unknown) => of(at.view) }));
vi.mock('../link', () => ({}));
vi.mock('../Battle', () => ({ useInBattle: () => false }));
vi.mock('../miniMap', () => ({}));
vi.mock('../people', () => ({}));
vi.mock('../../GameCanvas', () => ({}));
vi.mock('../../hud/meters/VehicleCluster', () => ({}));

const { Standing } = await import('../RoamHud');
const says = (status: RoamStatus) => {
  at.view.status = status;
  return renderToStaticMarkup(createElement(Standing)).replace(/<[^>]*>/g, '');
};

describe('who else is here', () => {
  it('is promised to come back only where it is tried again', () => {
    expect(says('solo')).toContain('つながりしだい');
    // (taken over by another page, or the pass has ended: `RoamSession` stays out)
    expect(says('off')).not.toContain('つながりしだい');
    expect(says('off')).toContain('入り直すと');
    expect(says('online')).toContain('AB2CD');
  });
});
