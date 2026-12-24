import { afterEach, expect, it, vi } from 'vitest';
import type { CityFiles } from '../../../game/city/City';
import type { RoamHud } from '../../../game/roam/roamHud';
import type { RoamTown } from '../../../game/roam/RoamTown';
import { growth } from '../marks';
import { MiniMap } from '../miniMap';

vi.mock('../mapPaint', () => ({ TownMap: { of: () => ({ draw: () => undefined, work: () => false }) }, WayLine: class {} }));
afterEach(() => vi.unstubAllGlobals());

/** the page's letters at 1080 and at 2160 lines, and in a low window (`html` in base.css) */
const page = (rem: number) => {
  vi.stubGlobal('document', { documentElement: {} });
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('getComputedStyle', () => ({ fontSize: `${rem}px`, getPropertyValue: () => '1 2 3' }));
};
/** px of the letter on the small map's rim (15 rem wide) */
function north(rem: number) {
  page(rem);
  let font = '';
  const g: object = new Proxy({}, { get: () => () => undefined, set: (_, k, v) => ((font = k === 'font' ? v : font), true) });
  new MiniMap({ clientWidth: 15 * rem, getContext: () => g } as unknown as HTMLCanvasElement, {} as CityFiles, { finds: [] } as unknown as RoamTown).draw({ x: 0, z: 0, heading: 0 } as RoamHud, [], new Set(), 0, 0);
  return parseFloat(font.split(' ')[1]);
}

it('the maps write larger on a very large screen, as the page does, and never smaller than they did', () => {
  expect([12, 16, 32].map((rem) => (page(rem), growth()))).toEqual([1, 1, 2]);
  expect([12, 16, 32].map(north)).toEqual([10, 10, 20]);
});
