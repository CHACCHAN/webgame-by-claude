import { describe, expect, it } from 'vitest';
import { readingBeat } from '../beat';
import { matrix } from './stage';

/** where a transform about `pivot` of a part `own` large puts a point */
const put = (t: string, [x, y]: [number, number], pivot: [number, number] = [50, 40], own: [number, number] = [20, 80]) => {
  const [a, b, c, d, e, f] = matrix(t, own, pivot);
  return [a * x + c * y + e, b * x + d * y + f];
};
const at = (got: number[], x: number, y: number) => {
  expect(got[0]).toBeCloseTo(x, 6);
  expect(got[1]).toBeCloseTo(y, 6);
};

describe('a part’s CSS transform, as its picture on the canvas is moved', () => {
  it('turns clockwise about the pivot', () => {
    // a needle pointing up: a quarter turn makes it point right
    at(put('rotate(90deg)', [50, 10]), 80, 40);
    at(put('rotate(-45deg)', [50, 40]), 50, 40);
    // (the short way for a plain rotation is the long one's result)
    for (const deg of [-133.25, 0, 7.5, 271]) at(put(`rotate(${deg}deg)`, [63, -12]), ...(put(`rotate(${deg}deg) scale(1)`, [63, -12]) as [number, number]));
  });

  it('shifts by percentages of the part’s own size', () => {
    at(put('translateY(50%)', [0, 0]), 0, 40);
    at(put('translateX(-10%)', [5, 5]), 3, 5);
    at(put('translate(50%, -25%)', [0, 0]), 10, -20);
    at(put('translate(50%)', [1, 1]), 11, 1);
  });

  it('leaves the pivot where it is when it scales or slants', () => {
    for (const t of ['scale(0.3)', 'scale(2, 0.5)', 'scaleX(0)', 'scaleY(1.7)', 'skewX(30deg)']) at(put(t, [50, 40]), 50, 40);
    at(put('scale(0.5)', [70, 60]), 60, 50);
    at(put('scaleY(0.5)', [70, 60]), 70, 50);
    at(put('skewX(45deg)', [50, 60]), 70, 60);
  });

  it('takes several in the order CSS does: the last is nearest the drawing', () => {
    // the shift goes along the turned axes
    at(put('rotate(90deg) translateY(50%)', [50, 40]), 10, 40);
    at(put('translateY(50%) rotate(90deg)', [50, 10]), 80, 80);
    at(put('translateY(50%) scale(0.5)', [50, 60]), 50, 90);
  });

  it('knows no others: the parts then stay in the page', () => {
    expect(() => matrix('perspective(10px)', [1, 1], [0, 0])).toThrow();
  });
});

describe('the beat of what is read', () => {
  it('never comes in two frames of a 60 Hz screen running, and thirty times a second', () => {
    const beats = Array.from({ length: 6000 }, (_, i) => readingBeat((i * 1000) / 60));
    const changed = beats.map((b, i) => i > 0 && b !== beats[i - 1]);
    expect(changed.some((c, i) => c && changed[i + 1])).toBe(false);
    expect(changed.filter(Boolean).length / 100).toBeCloseTo(29.4, 0);
  });
});
