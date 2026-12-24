import { ROAD, type CityIndex, type Node, type Roads, type Street } from '../../city/format';

/**
 * A made-up town for the tests, without a survey: 9 × 9 junctions 200 m apart (node i + 9 j at x = 200 i, z = 200 j).
 * Row 4 is an avenue 16 m wide, column 4 a main street, row 6 a divided road (a carriageway each way, 14 m apart),
 * column 2 a one-way street running north, everything else side streets 6 m wide. A motorway crosses it high up.
 */
const N = 9, D = 200;
export const names = ['', '大通り', '中央通り', '環状通り', '一方通行の道', '高速道路', '横丁'];

export function fakeRoads(): Roads {
  const nodes: Node[] = [], streets: Street[] = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) nodes.push({ x: i * D * 10, z: j * D * 10, signal: 0 });
  const street = (a: number, b: number, more: Partial<Street> = {}) => {
    const A = nodes[a], B = nodes[b];
    streets.push({ a, b, cls: ROAD.street, link: false, oneway: false, fwd: 0, back: 0, level: 0, limit: 30, name: 0, line: [A.x, A.z, B.x, B.z], l: 30, r: 30, pl: 0, pr: 0, ma: 60, mb: 60, y: [], ...more } as Street);
  };
  const at = (i: number, j: number) => i + N * j;
  for (let j = 0; j < N; j++) for (let i = 0; i + 1 < N; i++) {
    if (j === 4) street(at(i, j), at(i + 1, j), { cls: ROAD.primary, name: 1, fwd: 2, back: 2, l: 80, r: 80, limit: 60 });
    else if (j !== 6) street(at(i, j), at(i + 1, j), { name: j === 1 ? 6 : 0 });
  }
  for (let i = 0; i < N; i++) for (let j = 0; j + 1 < N; j++) {
    if (i === 4) street(at(i, j), at(i, j + 1), { cls: ROAD.tertiary, name: 2, fwd: 1, back: 1, l: 55, r: 55 });
    else if (i === 2) street(at(i, j + 1), at(i, j), { oneway: true, name: 4 });
    else street(at(i, j), at(i, j + 1));
  }
  // the divided road: eastbound on the row's own junctions (left of the middle), westbound 14 m further south
  const south: number[] = [];
  for (let i = 0; i < N; i++) south.push(nodes.push({ x: i * D * 10, z: 6 * D * 10 + 140, signal: 0 }) - 1);
  const divided = { cls: ROAD.secondary, name: 3, oneway: true, fwd: 2, l: 45, r: 45 };
  for (let i = 0; i + 1 < N; i++) street(at(i, 6), at(i + 1, 6), divided), street(south[i + 1], south[i], divided);
  for (let i = 0; i < N; i++) street(at(i, 6), south[i], { cls: ROAD.tertiary, l: 40, r: 40 });
  // the motorway: over the town from corner to corner, joined to it at both ends
  street(at(0, 0), at(8, 8), { cls: ROAD.motorway, name: 5, level: 1, l: 60, r: 60 });
  return { names, nodes, streets, controllers: [] };
}

export const fakePlaces: CityIndex['places'] = [
  { name: '東の駅', kind: 'station', x: 1560, z: 790 },
  { name: '西の公園', kind: 'park', x: 30, z: 830 },
  { name: '南の社', kind: 'sight', x: 830, z: 1560 },
  { name: '北の碑', kind: 'sight', x: 790, z: 40 },
  { name: 'どこかの学校', kind: 'public', x: 1190, z: 830 },
  { name: '町の外の駅', kind: 'station', x: 4000, z: 800 },
];
