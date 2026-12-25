import { Vector4 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ROWS, renderTable } from './renderTable';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rows = (n: number, x: number) => Array.from({ length: n }, (_, i) => new Vector4(x, i, 0, 0));

describe('the one buffer of the small tables', () => {
  it('gives each table its own rows and sees what is written into them', () => {
    const a = rows(3, 1), b = rows(5, 2), ta = renderTable(a), tb = renderTable(b);
    const one: N = ta.element(2), two: N = tb.element(0), whole = one.node.array as Vector4[];
    expect(two.node).toBe(one.node);
    const first = whole.indexOf(a[0]);
    expect(whole.slice(first, first + 8)).toEqual([...a, ...b]);
    b[4].x = 7;
    expect(whole[first + 7].x).toBe(7);
  });

  it('gives a table that is made anew with a world its old place, under its name', () => {
    const first = rows(4, 5), one: N = renderTable(first, 'floors').element(0), whole = one.node.array as Vector4[];
    const at = whole.indexOf(first[0]), after = rows(1, 6);
    renderTable(after);
    const again = rows(3, 7);
    renderTable(again, 'floors');
    expect(whole.slice(at, at + 3)).toEqual(again);
    expect(whole.indexOf(after[0])).toBe(at + 4);
    // (a larger one than there is room for gets a new place)
    const larger = rows(6, 8);
    renderTable(larger, 'floors');
    expect(whole.indexOf(larger[0])).toBe(at + 5);
  });

  it('never runs over: when the buffer is full a second one is begun, for all that come after', () => {
    const before: N = renderTable(rows(1, 3)).element(0), big: N = renderTable(rows(ROWS, 3)).element(0), small: N = renderTable(rows(1, 4)).element(0), next: N = renderTable(rows(2, 5)).element(0);
    expect(big.node).not.toBe(before.node);
    expect(small.node).toBe(before.node);
    expect(next.node).toBe(before.node);
    // (one that is longer than a buffer may be is said aloud, and still read)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((renderTable(rows(ROWS + 1, 6)).element(0) as N).node).not.toBe(before.node);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
