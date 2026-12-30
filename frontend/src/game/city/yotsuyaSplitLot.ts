// Tile coordinates in cm. Both workers use
// exactly the same addition, after the original survey's props and
// runs, so none of the existing seeds on the street move.
import { GLYPH, KIND, LEVEL, PROP, RUN, signalP, type Tile } from './format';
// Yotsuya 4-chome. East along Shinjuku-dori, then towards Gyoen.
// The point cloud (09LD1753) includes both raised ends, with a clear
// strip between at the two zebra crossings. The painted corner used by
// the buses starts its turn earlier here. End the east island before it.
export const splitAxis = .9701425001453319;
const at = (u: number, v: number): [number, number] => [
  Math.round((130 + (u + v * .25) * splitAxis) * 100), Math.round((114.4 + (v - u * .25) * splitAxis) * 100),
];
const rim = (points: number[][]) => ({
  left: KIND.road, right: KIND.island, closed: true, pts: points.flatMap(([u, v]) => at(u, v)),
});
export const verge = rim([
  [-60.37, -1.92], [-59.94, -2.09], [-43, -2.09], [-35, -2.23], [-27, -2.19], [-13, -2.14],
  [-11.64, -2.11], [-11.35, -1.99], [-11.18, -1.77], [-11.14, -1.39], [-11.25, -1.06], [-11.45, -.88],
  [-11.76, -.78], [-20, -.74], [-29, -.8], [-36, -.87], [-44, -.99], [-59.88, -1.11],
  [-60.23, -1.21], [-60.43, -1.51], [-60.49, -1.75],
]);
export const nose = rim([
  [-6.22, -1.39], [-6.08, -1.64], [-5.76, -1.71], [-5.31, -1.63], [-4.44, -1.47],
  [-3.65, -1.24], [-2.55, -.88], [-2.25, -.75], [-2.14, -.60], [-2.20, -.43],
  [-2.39, -.36], [-3.24, -.32], [-4.89, -.27], [-5.75, -.33], [-6.07, -.5], [-6.23, -.84],
]);
export const signalAt = at(-4.12, -.81);
const hedge = [at(-34.71, -1.52), at(-25, -1.48), at(-12.08, -1.42)].flat();
// West of the first kerb the island meets the raised divider of the
// Gyoen exit. Span the survey seam in the furniture, leaving the edge
// coordinates of both terrain meshes as they were.
const first = at(-59.92, -1.55);
export const splitRail = {
  t: RUN.guard, level: LEVEL.ground, p: 0, pts: [6661, 12878, 6943, 12800, ...first, ...at(-44, -1.49), ...at(-35.1, -1.38)],
};
export const footing = [[66.39, 128.407], [66.493, 129.24], [71.03, 127.978], [70.82, 127.222]];

export function splitGrade(over: (x: number, z: number) => number) {
  const top = 33.20502, x1 = first[0] / 100, y1 = over(x1, first[1] / 100);
  return (x: number, z: number) => x < x1 ? top + (y1 - top) * (x - 66.44) / (x1 - 66.44) : over(x, z);
}
export const markerAt = at(-2.85, -.64);

const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => b[i] === v);
const point = (u: number, v: number) => { const [x, z] = at(u, v); return { x, z }; };

// Both ends of the zebra and the two white stripes must match the
// survey. Leave neighbouring tiles and any later survey untouched.
export function yotsuyaSplit(t: Tile, x: number, z: number): Tile {
  if (x !== 384 || z !== 1280) return t;
  const south = t.bars[5], north = t.bars[6], top = t.lines[5], bottom = t.lines[8], arrow = t.glyphs[6];
  if (!south?.zebra || south.level !== LEVEL.ground || south.x !== 12350 || south.z !== 12406 ||
    south.w !== 1728 || south.l !== 400 || south.a !== 202 ||
    !north?.zebra || north.level !== LEVEL.ground || north.x !== 12032 || north.z !== 11173 ||
    north.w !== 819 || north.l !== 400 || north.a !== 74 ||
    !top || !bottom || [top, bottom].some((l) => l.level !== LEVEL.ground || l.width !== 15 || l.colour || l.on) ||
    !same(top.pts, [6297, 12769, 10013, 12039, 11089, 11805, 11892, 11610]) ||
    !same(bottom.pts, [11620, 11711, 10063, 12076, 9380, 12245, 7271, 12800]) ||
    arrow?.g !== GLYPH.aheadRight || arrow.level !== LEVEL.ground || arrow.x !== 10967 || arrow.z !== 11640 ||
    t.props.some((p) => p.t === PROP.signal && Math.hypot(p.x - signalAt[0], p.z - signalAt[1]) < 550)) return t;

  // Paint the two edges outside the gutter. Keep the end points at
  // the tile boundaries and leave the traffic worker's marks alone.
  const lines = t.lines.slice(), glyphs = t.glyphs.slice();
  lines[5] = { ...top, pts: [6297, 12769, ...at(-42, -2.57), ...at(-34, -2.62), ...at(-24, -2.56), ...at(-11.16, -2.51)] };
  lines[8] = { ...bottom, pts: [...at(-11.31, -.39), ...at(-28, -.43), ...at(-42, -.58), 7271, 12800] };
  glyphs[6] = { ...arrow, ...point(-20.21, -3.66) };
  const signal = { t: PROP.signal, level: LEVEL.ground, x: signalAt[0], z: signalAt[1], a: 74, p: signalP(345, 0, 3) };
  const runs = [...t.runs,
    splitRail,
    { t: RUN.hedge, level: LEVEL.ground, p: 10, pts: hedge },
  ];
  return { ...t, borders: [...t.borders, verge, nose], lines, glyphs, runs, props: [...t.props, signal] };
}
