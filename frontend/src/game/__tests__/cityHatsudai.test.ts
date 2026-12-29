import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { fitEastRoads } from '../city/eastRoads';
import { decodeRoads, decodeSheet, encodeRoads, readRoadSurvey } from '../city/format';
import { fitHatsudai } from '../city/hatsudai';
import { withStations } from '../city/stations';
import { CLOSED, NIGHT } from '../city/traffic/fleet';
import { weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const pack = 'public/city/shinjuku';
const read = (name: string) => gunzipSync(readFileSync(pack + '/' + name + '.bin'));

describe.runIf(existsSync(pack + '/index.json'))('surface streets beside the ramps at Hatsudai', () => {
  it('changes six stretches only, preserving the ends and the number of lanes', () => {
    const bytes = read('roads'), original = readRoadSurvey(bytes), live = decodeRoads(bytes);
    fitEastRoads(original);
    const current = encodeRoads(live);
    fitHatsudai(live);
    expect(Buffer.from(current).equals(encodeRoads(live))).toBe(true);
    for (const i of [17484, 17485, 17499, 17792, 17793, 17523]) {
      const a = original.streets[i], b = live.streets[i];
      expect(b.r).not.toBe(a.r);
      expect(b.line.slice(0, 2)).toEqual(a.line.slice(0, 2));
      expect(b.line.slice(-2)).toEqual(a.line.slice(-2));
      expect({ ...b, l: a.l, r: a.r, ma: a.ma, line: a.line }).toEqual(a);
      live.streets[i] = a;
    }
    expect(Buffer.from(encodeRoads(original)).equals(encodeRoads(live))).toBe(true);
  });

  it('leaves a replacement survey alone, including the two approaches to the side road', () => {
    const roads = readRoadSurvey(read('roads'));
    roads.streets[17484].r--;
    roads.streets[17485].line[3]++;
    roads.streets[17499].ma++;
    roads.streets[17793].b++;
    const original = encodeRoads(roads);
    fitHatsudai(roads);
    expect(Buffer.from(original).equals(encodeRoads(roads))).toBe(true);
  });

  it('keeps the two eastbound lanes together and turns past the nose of the wall', () => {
    const roads = decodeRoads(read('roads')), marks = new Marks();
    for (const key of ['-5_4', '-4_4']) marks.add(key, withStations(decodeSheet(read(key))));
    const web = weave(roads, { closed: CLOSED, nights: NIGHT }), tracks = new Tracks(web, roads, marks);
    const lane = (s: number) => web.runs.find(r => r.pieces.some(p => p.street === s))!;
    const at = (e: number, d: number) => tracks.pose(e, d, 0, [0, 0, 0, 1]);
    const k = lane(17484);
    expect(k.lanes).toBe(2);
    const offsets: number[] = [];
    for (let i = 0; i <= 100; i++) for (const e of [k.first, k.first + 1]) {
      const [x, z] = at(e, k.length * i / 100);
      offsets.push(((x + 2473.2) * 17.5 + (z - 2269.8) * 34.4) / Math.hypot(17.5, 34.4));
    }
    // The broken stripe is 1.2 to 1.5 m right of the survey axis.
    // Old lane centres were 20.3 and 24.0 m to the right.
    const left = offsets.filter((_, i) => i % 2 === 0), right = offsets.filter((_, i) => i % 2 === 1);
    expect(Math.min(...left)).toBeGreaterThan(-.12);
    expect(Math.max(...left)).toBeLessThan(.45);
    expect(Math.min(...right)).toBeGreaterThan(2.6);
    expect(Math.max(...right)).toBeLessThan(3.6);

    // A truck's 6.232 m by 2.158 m box against the parapet and the
    // house at the left turn from the side street. Signed distance to
    // at least one separating axis, including beyond the wall's tip.
    const check = (e: number, ax: number, az: number, bx: number, bz: number) => {
      expect(e).toBeGreaterThanOrEqual(0);
      const L = web.length[e], n = Math.ceil(L * 10);
      let least = Infinity;
      for (let i = 0; i <= n; i++) {
        const [x, z, dx, dz] = at(e, L * i / n);
        const u = (ax - x) * dx + (az - z) * dz, v = (az - z) * dx - (ax - x) * dz;
        const a = (bx - x) * dx + (bz - z) * dz, b = (bz - z) * dx - (bx - x) * dz;
        const l = 3.116, w = 1.079, s = v - b, t = a - u;
        const normal = (Math.abs(s * u + t * v) - l * Math.abs(s) - w * Math.abs(t)) / Math.hypot(s, t);
        least = Math.min(least, Math.max(normal, Math.min(u, a) - l, -Math.max(u, a) - l, Math.min(v, b) - w, -Math.max(v, b) - w));
      }
      expect(least).toBeGreaterThan(.2);
    };
    const forks = [...web.to.keys()].filter(e => e >= web.lanes && web.from[e] === lane(17498).first &&
      web.runOf[web.to[e]] === lane(17499).id);
    expect(forks).toHaveLength(2);
    for (const e of forks) check(e, -2369.03, 2227.27, -2355.29, 2218.36);
    const side = lane(17793), south = lane(17792);
    expect(south.pieces.map(p => p.street)).toEqual([17792]);
    expect(side.pieces.map(p => p.street)).toEqual([17793, 17523]);
    check(south.first, -1971.92, 2394.48, -1970, 2387.81);
    check(side.first, -1952.34, 2317.2, -1955.82, 2334.22);
    const turn = web.to.findIndex((b, e) => e >= web.lanes && b === side.first && web.from[e] !== south.first);
    check(turn, -1963.03, 2338.54, -1964.06, 2342.89);
  });
});
