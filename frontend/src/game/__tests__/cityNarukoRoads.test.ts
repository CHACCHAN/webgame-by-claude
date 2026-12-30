import { describe, expect, it } from 'vitest';
import { cityIndex, citySheet, PACK, readCity } from '../../../tools/city/plant-survey';
import { buildNear, rasterOf } from '../city/build';
import { decodeRoads, KIND, readRoadSurvey } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { landmarksOf } from '../city/landmarks';
import { fitNarukoRoads } from '../city/narukoRoads';
import { gradeNarukoVerge, narukoMouth } from '../city/narukoVerge';
import { Streets } from '../city/people/ground';
import { boardsOf } from '../city/signs';
import { PUT } from '../city/things/kinds';
import { lifeOf } from '../city/towns';

const bytes = readCity('roads'), roads = decodeRoads(bytes), raw = readRoadSurvey(bytes);

// Distance to the polyline, positive to the left of the direction in
// the survey. Positions below are the measured near tile post/wall axes.
function side(id: number, x: number, z: number) {
  const { line } = roads.streets[id];
  let best = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const [a, b, c, d] = line.slice(i, i + 4).map(v => v / 10), u = c - a, v = d - b;
    const t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v)));
    const dist = Math.hypot(x - a - u * t, z - b - v * t);
    if (dist < Math.abs(best)) best = (Math.sign((x - a) * v - (z - b) * u) || 1) * dist;
  }
  return best;
}

describe('西新宿八丁目 minor streets', () => {
  it('retains all controls and both junctions and leaves revised surveys alone', () => {
    for (const id of [12336, 12337]) {
      const was = raw.streets[id], now = roads.streets[id];
      expect({ ...now, line: was.line }).toEqual(was);
      expect(now.line).not.toEqual(was.line);
      expect(now.line.slice(0, 2)).toEqual(was.line.slice(0, 2));
      expect(now.line.slice(-2)).toEqual(was.line.slice(-2));
      const changed = { ...was, line: was.line.map((v, i) => i === 2 ? v + 1 : v) };
      const copy = { ...raw, streets: raw.streets.map(s => ({ ...s })) };
      copy.streets[id] = changed;
      fitNarukoRoads(copy);
      expect(changed.line[2]).toBe(was.line[2] + 1);
    }
  });

  it('uses the surveyed edges on foot without changing the driving lines', () => {
    const walk = new Streets(roads);
    for (const id of [12336, 12337]) {
      expect(walk.roads.streets[id]).toEqual(raw.streets[id]);
      expect(roads.streets[id].line).not.toEqual(raw.streets[id].line);
    }
    expect(walk.roads.streets[11974]).toBe(roads.streets[11974]);
    expect(new Streets(raw).roads).toBe(raw);
  });

  it('leaves a car width between poles, bank and rail', () => {
    const narrow = (x: number, z: number) => side(12336, x, z) + .25;
    expect(narrow(-1538.33, 373.28) - .19).toBeGreaterThan(1.14);
    expect(narrow(-1529.90, 343.48) - .19).toBeGreaterThan(1.3);
    expect(narrow(-1525.13, 315.30) - .12).toBeGreaterThan(1.3);
    expect(-narrow(-1520.78, 314.93) - .175).toBeGreaterThan(1.3);
    for (const [x, z] of [[-1684.17, 519.49], [-1686.39, 524.09], [-1686.38, 523.35], [-1687.50, 525.79]])
      expect(-side(12337, x, z) - 1.55).toBeGreaterThan(1);
    expect(side(12337, -1674.16, 515.63) - 1.45 - .19).toBeGreaterThan(1);
  });

  it('lowers both kerbs across the pavement, leaving a landing between them', () => {
    const { tile, h } = tileOf(citySheet('-3_0'), 8);
    const t = { ...tile!, borders: straightened(tile!.borders) };
    expect(narukoMouth(t)).toBeDefined();
    expect(narukoMouth({ borders: t.borders.slice(1) })).toBeUndefined();
    const o = letDown(t), m = triangulate(t, h, o);
    expect(m.lost).toBe(0);
    for (const [x, z] of [[1211, 6359], [1321, 5815]]) {
      const p = m.x.findIndex((v, i) => v === x && m.z[i] === z);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(m.raise(p, KIND.pavement)).toBeCloseTo(5, 0);
    }
    expect(o.drops!.at(1264, 6086)).toBe(0);
    expect(o.drops!.at(1562, 5780)).toBe(0);
    const { kinds } = rasterOf(m, h);
    expect([26483, 26732, 26981].map(i => kinds[i] & 127)).toEqual([KIND.pavement, KIND.pavement, KIND.pavement]);
  });

  it('tapers the earth on both sides of the seam, leaving the carriageway intact', () => {
    for (const [sheet, k, x, u, end] of [['-4_0', 11, -1664, 12800, 12651], ['-3_0', 8, -1536, 0, 99]] as const) {
      const { tile, h } = tileOf(citySheet(sheet), k);
      const t = { ...tile!, borders: straightened(tile!.borders) }, m = triangulate(t, h, letDown(t));
      const p = m.x.findIndex((a, i) => a === u && m.z[i] === 11671);
      const q = m.x.findIndex((a, i) => a === end && [11350, 12154].includes(m.z[i]));
      expect(m.lost).toBe(0);
      expect(Math.min(p, q)).toBeGreaterThanOrEqual(0);
      expect(m.raise(p, KIND.earth)).toBe(4);
      gradeNarukoVerge(m, x, 256);
      expect(m.raise(p, KIND.road)).toBe(0);
      expect(m.raise(p, KIND.earth)).toBe(2);
      expect(m.raise(q, KIND.earth)).toBe(4);
    }
  });

  it('keeps loose objects off the crossing while preserving its tree and lamp', () => {
    const ss = citySheet('-3_0'), mouth = narukoMouth(ss.tiles[8]!)!;
    const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) }, life = cityIndex.towns.map(t => lifeOf(t.name));
    for (const relief of [false, true]) {
      const n = buildNear(ss, 8, i => life[i] ?? .3, undefined, boards, true, true, relief, { roads })!;
      expect(n.loose!.length / PUT).toBeGreaterThan(100);
      for (let i = 0; i < n.loose!.length; i += PUT) {
        const x = n.loose![i + 2] * 100 - mouth.x, z = n.loose![i + 4] * 100 - mouth.z;
        if (Math.abs(x * mouth.cx + z * mouth.cz) <= mouth.far)
          expect(Math.abs(x * mouth.ax + z * mouth.az)).toBeGreaterThan(mouth.half);
      }
      for (const [x, z] of [[15.22, 58.93], [10.87, 59.30]]) {
        expect(n.posts.some((v, i) => !(i % 4) && Math.hypot(v - x, n.posts[i + 1] - z) < .01)).toBe(true);
      }
    }
  });
});
