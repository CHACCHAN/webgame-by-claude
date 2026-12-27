import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

interface Result {
  gpu: number;
  script: [number, number, number];
  passes: Record<string, number>;
}
const { plan, summary } = createRequire(import.meta.url)('../../../tools/perf-plan.cjs') as {
  plan(env: Record<string, string>, town?: unknown[]): { course: string; label: string; tod: string; from: number | number[]; opt?: unknown }[];
  summary(rounds: { each: Record<string, number[]>; script: number[] }[]): Result;
};

describe('paired frame measurements', () => {
  const bridge = { car: [-210, 783, 1, 44.33] }, two = [
    ['under', [0, 1, 0], [0, 1, 3], { tod: ['night'] }],
    ['over', [0, 9, 0], [0, 9, 3], bridge],
  ];
  it('keeps the single-course and single-town options and the height on a bridge', () => {
    expect(plan({}).map((v) => v.label)).toEqual(['s 200', 's 900', 's 1800']);
    expect(plan({ COURSE: 'autobahn', AT: '101.5', TOD: 'rain' })).toEqual([{ course: 'autobahn', from: 101.5, label: 's 101.5', tod: 'rain' }]);
    expect(plan({ ONLY: 'over' }, two)).toMatchObject([{ course: 'shinjuku', label: 'over', opt: bridge }]);
  });
  it('visits the town first, then each road once, keeping every applicable hour', () => {
    expect(plan({ TOD: 'night,dawn', COURSES: '[["oboro-downhill",[21,190]],["autobahn",[1000]]]' }, two).map((v) => v.label)).toEqual([
      'under night', 'over night', 'over dawn', 'oboro-downhill 21 night', 'oboro-downhill 190 night',
      'oboro-downhill 21 dawn', 'oboro-downhill 190 dawn', 'autobahn 1000 night', 'autobahn 1000 dawn',
    ]);
  });
  it('fails on a mistyped view, hour, bad distance, or no measurements', () => {
    expect(() => plan({ ONLY: 'nothing' }, two)).toThrow(/Unknown/);
    expect(() => plan({ TOD: 'sun' })).toThrow(/TOD/);
    expect(() => plan({ AT: '???' })).toThrow(/distances/);
    expect(() => plan({ ONLY: 'under', TOD: 'dawn' }, two)).toThrow(/No places/);
    expect(() => summary([{ each: {}, script: [3] }])).toThrow(/timing/);
    expect(() => summary([{ each: { pass: [0] }, script: [1] }])).toThrow(/Invalid/);
  });
  it('weights occasional passes and takes the low decile and CPU median across all frames', () => {
    expect(summary([
      { each: { scene: [9, 2, 8, 6, 7], mirror: [3, 3] }, script: [10, 9, 8, 1, 2] },
      { each: { scene: [10, 1, 4, 5, 3], mirror: [4, 4, 5] }, script: [3, 4, 5, 6, 7] },
    ])).toEqual({ gpu: 3.5, script: [2, 6, 10], passes: { scene: 2, mirror: 1.5 } });
  });
});
