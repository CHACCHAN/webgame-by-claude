// The three frames and the hall at the west exit. Tile metres, +x east,
// +z south. Heights are above the shared plinth except on the returned
// points (which are above sea level). Survey: docs/realism/cocoon.md.
import { USE, type Building } from './format';
import type { V3 } from './mesh';

export const COCOON = {
  x: 96.7, z: 36, base: 38.6, top: 203.65, deck: 4.5, half: 13.2034,
  eye: 175.308, rx: 7.067, ry: 15.354,
} as const;
export const HALL = { x: 133.25, z: 32.98, rx: 16.79, rz: 23.41, sill: 6.25, waist: 16.24, top: 29.526 } as const;

/** The pack joins the school and the low hall into one 38-sided footprint.
 * Fail closed to the ordinary building when either outline is resurveyed. */
export function isCocoon(b: Building): boolean {
  return b.height === 1097 && b.use === USE.school && b.town === 47 && b.base === 386 && b.build === 2 &&
    b.storeys === 50 && !b.roofs.length && b.ring.length === 76 && b.ring[0] === 14512 && b.ring[1] === 4953 &&
    b.ring[24] === 7273 && b.ring[25] === 5046;
}

const { top, base, half } = COCOON, sqrt3 = Math.sqrt(3);
const middle = 85.0654, radius = top - middle + 6.0962, end = Math.sqrt(1 - ((top - middle) / radius) ** 2);
const peak = half / sqrt3 + 0.1495, breadth = (24.3135 - peak) / (1 - end);
const axes = Array.from({ length: 6 }, (_, i) => {
  const a = (56.565 + 60 * i) * Math.PI / 180;
  return [Math.cos(a), Math.sin(a)];
});

/** Distance between the axis and a flat panel. */
export function depth(h: number): number {
  return peak + breadth * (Math.sqrt(1 - ((h - middle) / radius) ** 2) - end);
}

// The facing turns back towards the core at both edges. Leave a narrow
// seam where the two returns almost meet above the uppermost salon.
export const fold = (h: number) => Math.min(5.84, depth(h) - half / sqrt3 - 0.13);
function at(axis: number, h: number, d: number, u: number): V3 {
  const [x, z] = axes[axis];
  return [COCOON.x + d * x - u * z, base + h, COCOON.z + d * z + u * x];
}
// The surveyed south corner cuts back across the foot of the eastern
// frame. Pull the bottom courses in to land fully on the podium.
const widthAt = (h: number) => half - 1.2 * Math.max(0, 1 - Math.abs(h - COCOON.deck) / 4);
/** u grows leftwards as seen from the street. */
export function frame(i: number, h: number, u: number, out = 0): V3 {
  return at(2 * i, h, depth(h) + out, u * widthAt(h) / half);
}
export function salon(i: number, h: number, t: number, out = 0): V3 {
  const back = depth(h) - fold(h), w = widthAt(h), span = sqrt3 * back - w;
  const d = 0.5 * (back + sqrt3 * w) + 0.42 * span * t * (1 - t);
  return at(2 * i + 1, h, d + out, span * (t - 0.5));
}

/** Divide the outer ellipse by the distance along it: the panels are of
 * equal length and pitch inwards more sharply at the top. */
export function storeys(): number[] {
  const n = 400, heights: number[] = [COCOON.deck], length = [0];
  const a = Math.asin((COCOON.deck - middle) / radius), b = Math.asin((top - middle) / radius);
  for (let j = 1; j <= n; j++) {
    const h = j === n ? top : middle + radius * Math.sin(a + (b - a) * j / n);
    heights.push(h);
    length.push(length[j - 1] + Math.hypot(h - heights[j - 1], depth(h) - depth(heights[j - 1])));
  }
  let j = 1;
  const levels: number[] = [COCOON.deck];
  for (let k = 1; k < 49; k++) {
    const s = k * length[n] / 49;
    while (length[j] < s) j++;
    levels.push(heights[j - 1] + (heights[j] - heights[j - 1]) * (s - length[j - 1]) / (length[j] - length[j - 1]));
  }
  levels.push(top);
  return levels;
}

export function hallPoint(h: number, a: number): V3 {
  const r = Math.sqrt(Math.max(0, 1 - ((h - HALL.waist) / (h < HALL.waist ? 18.4 : HALL.top - HALL.waist)) ** 2));
  return [HALL.x + HALL.rx * r * Math.cos(a), base + h, HALL.z + HALL.rz * r * Math.sin(a)];
}

/** At the light map's 2 m resolution, stack the outlines on the way up
 * from the widest floors. The rasteriser wants centimetres. */
export function cocoonTops(put: (ring: number[], height: number) => void) {
  for (const h of [middle, 113, 131, 146, 158, 168, 177, 184, 190, 195, 199, 202, top]) {
    const ring: number[] = [];
    const add = ([x, , z]: V3) => ring.push(100 * x, 100 * z);
    for (let i = 0; i < 3; i++) {
      add(frame(i, h, -half));
      add(frame(i, h, half));
      for (let j = 0; j <= 4; j++) add(salon(i, h, j / 4));
    }
    put(ring, h);
  }
  for (const h of [HALL.waist, 21, 24, 26, 27.5, 28.5, 29.4]) {
    const ring: number[] = [];
    for (let j = 0; j < 32; j++) {
      const [x, , z] = hallPoint(h, j * Math.PI / 16);
      ring.push(100 * x, 100 * z);
    }
    put(ring, h);
  }
}
