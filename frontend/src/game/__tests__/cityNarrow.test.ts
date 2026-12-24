// Streets narrower than their lanes (tools/city/narrow.ts): how many lanes lie side by side on them, and the one way in
// which a street too narrow for two cars is driven.
import { describe, expect, it } from 'vitest';
import { abreast, fewer, lasts, noon, oneWay, room } from '../../../tools/city/narrow';
import { HOLD, ROAD, type Street } from '../city/format';

const metres = (n: number) => new Array<number>(n).fill(1);

describe('streets narrower than their lanes', () => {
  it('have as many lanes as lie side by side on their road', () => {
    expect(abreast([3.7])).toBe(1);
    expect(abreast([4.3])).toBe(2);
    expect(abreast([6.5])).toBe(2);
    expect(abreast([6.6])).toBe(3);
    // (two on either side of an island)
    expect(abreast([5, 5])).toBe(4);
    // 20 m of 60 with room for two
    const fits = metres(60).map((_, i) => (i < 20 ? 2 : 3));
    expect(room(3, fits, metres(60), 60)).toBe(2);
    // a pole's island in a long street takes no lane from it
    expect(room(3, fits.map((v, i) => (i < 5 ? 2 : Math.max(v, 3))), metres(60), 60)).toBe(3);
    expect(room(3, metres(300).map((_, i) => (i < 20 ? 2 : 3)), metres(300), 300)).toBe(3);
    // on a slip road it does
    expect(room(3, metres(25).map((_, i) => (i < 5 ? 1 : 3)), metres(25), 25, true)).toBe(1);
  });
  it('lose the lane of the direction that has more of them, and the line between the last two', () => {
    expect(fewer(2, 2, 3)).toEqual([1, 2]);
    expect(fewer(1, 2, 2)).toEqual([1, 1]);
    expect(fewer(1, 1, 1)).toEqual([0, 0]);
    expect(fewer(3, 0, 2)).toEqual([2, 0]);
    expect(fewer(0, 3, 1)).toEqual([0, 1]);
  });
  it('are driven the way the map has for the afternoon', () => {
    expect(noon({ oneway: 'reversible', 'oneway:conditional': 'yes @ (12:00-00:00); -1 @ (00:00-12:00)' })).toBe(1);
    expect(noon({ 'oneway:backward:conditional': 'yes @ (00:00-12:00)', 'oneway:forward:conditional': 'yes @ (12:00-00:00)' })).toBe(1);
    expect(noon({ 'oneway:conditional': '-1 @ (12:00-24:00)' })).toBe(-1);
    expect(noon({ lanes: '1' })).toBe(0);
    expect(lasts((i) => i < 8, metres(40), 40, false)).toBe(true);
    expect(lasts((i) => i < 8, metres(90), 90, false)).toBe(false);
  });
  it('run along their line then, turned round if need be', () => {
    const s: Street = {
      a: 3, b: 7, cls: ROAD.tertiary, link: false, oneway: false, fwd: 0, back: 0, level: 0, limit: 30, name: 1, line: [0, 0, 100, 0, 100, 500], l: 20, r: 25, pl: 30, pr: 5, ma: 40, mb: 60, y: [], turn: [],
      holds: [{ at: 50, back: true, kind: HOLD.stop, signal: 0, phase: 0 }, { at: 540, back: false, kind: HOLD.signal, signal: 2, phase: 1 }],
    };
    expect(oneWay(s, 1, 600)).toEqual({ ...s, oneway: true, fwd: 1, holds: [s.holds[1]] });
    const t = oneWay(s, -1, 600);
    expect([t.a, t.b, t.oneway, t.fwd, t.back]).toEqual([7, 3, true, 1, 0]);
    expect(t.line).toEqual([100, 500, 100, 0, 0, 0]);
    expect([t.l, t.r, t.pl, t.pr, t.ma, t.mb]).toEqual([25, 20, 5, 30, 60, 40]);
    // (who came against the line halts where he did, and nobody else does)
    expect(t.holds).toEqual([{ at: 550, back: false, kind: HOLD.stop, signal: 0, phase: 0 }]);
  });
});
