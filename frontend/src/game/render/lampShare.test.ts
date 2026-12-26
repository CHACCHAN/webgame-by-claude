import { afterEach, describe, expect, it } from 'vitest';
import { LAMP_SHARE, shareLamps } from './lampShare';

describe("how much a vehicle's lamps count beside the street's", () => {
  afterEach(() => shareLamps(null));
  it('is whole on a course and small in a lit street, the headlamps held up, the lenses mirrored in between', () => {
    shareLamps(null);
    expect(LAMP_SHARE).toEqual({ rear: 1, image: 1, beam: 1 });
    shareLamps(0.08);
    expect(LAMP_SHARE.rear).toBeCloseTo(0.08);
    expect(LAMP_SHARE.image).toBeGreaterThan(LAMP_SHARE.rear);
    expect(LAMP_SHARE.beam).toBeGreaterThan(LAMP_SHARE.image);
    expect(LAMP_SHARE.beam).toBeLessThan(1);
  });
});
