// Large, painted lettering on two of the cabinets. A ten-unit square,
// origin at the upper left. The straps have square ends with bevelled
// joins. They all use the existing street material, including at night.
import type { Paint, Solids } from './mesh';
import type { Plane } from './shops';

const GLYPHS: Record<string, number[][]> = {
  カ: [[1,3.3, 8.8,3.3, 8.3,8.8, 6.5,8.8], [4.5,1.1, 4,4.3, 3.25,6.6, 1,8.7]],
  ラ: [[2,1.5, 8,1.5], [1,4.4, 8.8,4.4, 7.7,6.7, 6,8.2, 3.5,9]],
  オ: [[1,3.3, 9,3.3], [6.3,1, 6.3,9, 4.7,9], [5.8,3.7, 3.9,5.7, 1.2,7.5]],
  ケ: [[3.2,1, 2.5,3.5, 1,5.4], [3.1,3, 9.1,3], [6.6,3.1, 6.3,5.6, 5.4,7.5, 3.6,8.9]],
  七: [[1,5, 9,3], [4.1,1, 4.1,8.1, 4.9,8.8, 8.5,8.8, 9,7.1]],
  色: [[3.6,0.8, 1,3.7], [3.2,1.4, 6.8,1.4, 5.2,3.4], [2.25,5.8, 8.25,5.8, 8.25,3.55, 2.25,3.55, 2.25,8.4, 3.1,9, 8.5,9, 9,7.8], [5.2,3.8, 5.2,5.6]],
  ヒ: [[2,1.1, 2,7.8, 3,8.7, 8.6,8.7], [2.2,4.8, 5.3,4.2, 8.1,3]],
  リ: [[2,1.3, 2,5.6], [7.65,1.1, 7.65,5.1, 7.1,7, 5.8,8.3, 3.9,9.1]],
  堂: [[1,4, 1,2.6, 9,2.6, 9,4], [2.1,0.9, 2.8,2], [5,0.8, 5,2.2], [7.8,0.9, 7.2,2],
      [3,3.95, 7,3.95, 7,5.55, 3,5.55, 3,3.95], [5,5.7, 5,8.9], [2,7.2, 8,7.2], [1,9, 9,9]],
  '2': [[1.5,2.9, 1.5,2.1, 2.6,1, 7,1, 8,2, 8,4, 1.5,7.8, 1.5,9, 8.4,9]],
  '4': [[7,9, 7,1, 5.9,1, 1.3,6.4, 8.8,6.4]],
  H: [[1.6,1, 1.6,9], [8.4,1, 8.4,9], [2,5, 8,5]],
  '7': [[1,1.2, 9,1.2, 4.3,9]],
  F: [[2,9, 2,1.2, 8.2,1.2], [2.4,5, 7,5]],
};

export function letters(s: Pick<Solids, 'tri' | 'quad'>, f: Plane, name: string, left: number, right: number, low: number, high: number, d: number, c: Paint, alphabet = GLYPHS, width?: number) {
  const w = (right - left) / name.length / 10, h = (high - low) / 10;
  for (let k = 0; k < name.length; k++) {
    const letter = name[k], r = width ?? (letter === '堂' ? 0.49 : letter === '色' ? 0.56 : 0.75);
    const p = (x: number, y: number) => f.p(left + (10 * k + x) * w, high - y * h, d);
    for (const line of alphabet[letter]) for (let j = 2; j < line.length; j += 2) {
      const ax = line[j-2], ay = line[j-1], bx = line[j], by = line[j+1];
      const unit = r / Math.hypot(bx - ax, by - ay), u = (bx - ax) * unit, v = (by - ay) * unit;
      // Down in the lettering is up in texture space. Order the front
      // of each stroke like the face of the cabinet itself.
      s.quad(p(ax - v, ay + u), p(bx - v, by + u), p(bx + v, by - u), p(ax + v, ay - u), c);
      if (j + 2 < line.length) {
        const turn = u * (line[j + 3] - by) - v * (line[j + 2] - bx);
        if (Math.abs(turn) < 1e-5) continue;
        const t = Math.sign(turn), m = t * r / Math.hypot(line[j + 2] - bx, line[j + 3] - by);
        const a = p(bx + t * v, by - t * u), b = p(bx + m * (line[j + 3] - by), by - m * (line[j + 2] - bx));
        s.tri(p(bx, by), t > 0 ? b : a, t > 0 ? a : b, c);
      }
    }
  }
}
