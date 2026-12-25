import { describe, expect, it } from 'vitest';
import { runsOf, straight } from '../../../tools/city/crossings';

describe("crossings along the map's own lines (tools/city/crossings.ts)", () => {
  it('are laid along the straight pieces of a way', () => {
    // over one carriageway, on an island a bend, over the other one; points in between on the line
    const way = [0, 0, 6, 0.1, 12, 0, 14, 3, 14, 12, 14, 20];
    expect(straight(way)).toEqual([[0, 0, 12, 0], [12, 0, 14, 3], [14, 3, 14, 20]]);
    expect(straight([0, 0, 9, 0])).toEqual([[0, 0, 9, 0]]);
  });
  it('lie where there is carriageway, a gutter or a patch of the survey left out of account', () => {
    const road = (t: number) => (t > 1 && t < 8) || (t > 8.3 && t < 11) || (t > 13 && t < 20);
    const runs = runsOf(road, -5, 25);
    expect(runs.length).toBe(2);
    for (const [is, want] of [[runs[0][0], 1], [runs[0][1], 11], [runs[1][0], 13], [runs[1][1], 20]]) expect(Math.abs(is - want)).toBeLessThan(0.25);
    // (to the end of what was looked at: whoever asks sees that no kerb was found)
    expect(runsOf(() => true, -5, 25)[0]).toEqual([-5, expect.closeTo(25, 1)]);
  });
});
