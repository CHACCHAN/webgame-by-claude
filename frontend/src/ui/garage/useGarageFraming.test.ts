import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../../game/Game';
import { KIND_TRAITS } from '../../game/vehicle/kinds';
import { garageFramingFor } from './picker';
import { observeGarageFraming } from './useGarageFraming';

vi.mock('../GameCanvas', () => ({ gameHolder: {} }));

function mount(w: number, h: number, nodes: Record<string, Partial<HTMLElement>>, layout: 'catalogue' | 'picker') {
  let resize!: () => void;
  const disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback; }
    observe() {}
    disconnect = disconnect;
  });
  const el = { clientWidth: w, clientHeight: h, querySelector: (selector: string) => nodes[selector] };
  const before = { right: 2.4, up: 0, zoom: 1 };
  const game: Pick<Game, 'garageFraming'> = { garageFraming: before };
  const leave = observeGarageFraming(game, el as unknown as HTMLElement, KIND_TRAITS.car.garage, layout)!;
  return { game, el, before, resize, leave, disconnect };
}

afterEach(() => vi.unstubAllGlobals());

describe('garage layout', () => {
  it.each([
    [1920, 1080, 77, 54, 1318, 1395],
    [1280, 720, 51, 41, 835, 893],
    [1024, 768, 41, 41, 589, 647],
    [844, 390, 17, 42, 383, 437],
    [740, 550, 30, 41, 669, 374], // the arrows drop below the card
  ])('fits the catalogue between its controls at %i × %i', (w, h, x, width, end, card) => {
    const { game, before, leave, resize, disconnect } = mount(w, h, {
      '.arrow.left': { offsetLeft: x, offsetWidth: width },
      '.arrow.right': { offsetLeft: end },
      '.garage-card': { offsetLeft: card },
    }, 'catalogue');
    const f = game.garageFraming;
    expect(f.free!.left).toBeCloseTo(2 * (x + width) / w - 1);
    expect(f.free!.right).toBeCloseTo(2 * Math.min(end, card) / w - 1);
    expect(f.free!.top).toBeCloseTo(-f.free!.bottom);
    if (w >= 1280) expect(f.zoom).toBe(1);
    resize();
    expect(game.garageFraming).toBe(f);
    leave();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(game.garageFraming).toBe(before);
  });

  it('keeps the measured free area on desktop and updates it for the card and a short screen', () => {
    const browse = { offsetLeft: 77, offsetTop: 66, offsetWidth: 800 };
    const card = { offsetTop: 523 };
    const { game, el, resize, leave } = mount(1920, 1080, { '.vp-browse': browse, '.vp-detail': card }, 'picker');
    expect(game.garageFraming).toEqual(garageFramingFor({ w: 1920, h: 1080 }, { left: 877, right: 1920, top: 66, bottom: 523 }));
    card.offsetTop = 501;
    resize();
    expect(game.garageFraming.free!.bottom).toBeCloseTo(1 - 2 * 501 / 1080);
    Object.assign(el, { clientWidth: 844, clientHeight: 390 });
    Object.assign(browse, { offsetLeft: 108, offsetWidth: 329, offsetTop: 30 });
    card.offsetTop = 111;
    resize();
    expect(game.garageFraming).toEqual(garageFramingFor({ w: 844, h: 390 }, { left: 437, right: 844, top: 30, bottom: 111 }));
    leave();
  });
});
