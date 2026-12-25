import { describe, expect, it } from 'vitest';
import { METERING } from './Environment';
import { TONE } from './tone';

// the curve of `developed` for a grey (the three channels alike: the mixing of colours leaves it as it is), in plain numbers
const LEAST = -12.47393, MOST = 4.026069;
const film = (light: number, open = TONE.open.value) => {
  const x = Math.min(1, Math.max(0, (Math.log2(Math.max(light, 1e-10)) - LEAST) / (MOST - LEAST)));
  const s = 15.5 * x ** 6 - 40.14 * x ** 5 + 31.96 * x ** 4 - 6.868 * x ** 3 + 0.4298 * x ** 2 + 0.1191 * x - 0.00232;
  const c = Math.min(1, Math.max(0, s));
  return Math.min(1, c + open * c ** 4 * (1 - c));
};

describe('the film', () => {
  it('goes one way: more light is never darker', () => {
    for (const { open } of Object.values(METERING)) {
      let last = -1;
      for (let stop = -12; stop <= 5; stop += 0.05) {
        const here = film(2 ** stop, open);
        // (Wrensch's fit itself turns by a thousandth close to white)
        expect(here).toBeGreaterThan(last - 2e-3);
        last = here;
      }
    }
  });

  it('leaves the dark half as AgX has it, and white white', () => {
    for (let stop = -10; stop <= -4; stop += 0.5) expect(film(2 ** stop) * 255 - film(2 ** stop, 0) * 255).toBeLessThan(4);
    expect(film(32)).toBeLessThanOrEqual(1);
    expect(film(32)).toBeGreaterThan(0.98);
  });

  it('opens the light half', () => {
    expect(film(1) - film(1, 0)).toBeGreaterThan(0.04);
  });
});
