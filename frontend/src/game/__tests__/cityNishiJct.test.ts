import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { fitEastRoads } from '../city/eastRoads';
import { decodeRoads, encodeRoads, readRoadSurvey } from '../city/format';
import { fitHatsudai } from '../city/hatsudai';
import { fitNarukoRoads } from '../city/narukoRoads';
import { fitNishiMerge } from '../city/nishiJct';
import { fitNishiSplit } from '../city/nishiJctSplit';
import { CLOSED, NIGHT } from '../city/traffic/fleet';
import { SLOTS, weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const pack = 'public/city/shinjuku';
const read = (name: string) => gunzipSync(readFileSync(pack + '/' + name + '.bin'));
const streets = [16914, 16933, 17205, 17190], nodes = [12682, 12696];

function beforeMerge() {
  const roads = readRoadSurvey(read('roads'));
  fitEastRoads(roads);
  fitHatsudai(roads);
  fitNishiSplit(roads);
  fitNarukoRoads(roads);
  return roads;
}

describe.runIf(existsSync(pack + '/index.json'))('西新宿JCT westbound', () => {
  it('moves only two unsignalled nodes and the four adjoining lengths, once', () => {
    const before = beforeMerge(), roads = decodeRoads(read('roads'));
    const live = Buffer.from(encodeRoads(roads));
    fitNishiMerge(roads);
    expect(live.equals(encodeRoads(roads))).toBe(true);
    for (const i of streets) {
      const s = roads.streets[i];
      for (const [id, j] of [[s.a, 0], [s.b, s.line.length - 2]]) {
        const n = roads.nodes[id];
        expect(s.line.slice(j, j + 2)).toEqual([n.x, n.z]);
        if (!nodes.includes(id)) continue;
        expect(n.signal).toBe(0);
        const y = roads.streets[roads.streets[17205].a === id ? 17205 : 17190].y[0];
        expect(s.y[j ? s.y.length - 1 : 0]).toBe(y);
      }
    }
    for (const i of streets) roads.streets[i] = before.streets[i];
    for (const i of nodes) roads.nodes[i] = before.nodes[i];
    expect(Buffer.from(encodeRoads(before)).equals(encodeRoads(roads))).toBe(true);
  });

  it('does not splice a new survey or move the end of another street', () => {
    const roads = beforeMerge(), parts = streets.map(i => roads.streets[i]);
    const check = () => {
      const old = structuredClone([parts, nodes.map(i => roads.nodes[i])]);
      fitNishiMerge(roads);
      expect([parts, nodes.map(i => roads.nodes[i])]).toEqual(old);
    };
    for (const s of parts) {
      s.line[3]++;
      check();
      s.line[3]--;
      s.name++;
      check();
      s.name--;
      s.holds.push({ at: 40, kind: 1, back: false, signal: 0, phase: 0 });
      check();
      s.holds.pop();
    }
    roads.streets[17205].y[26]++;
    check();
    roads.streets[17205].y[26]--;
    roads.nodes[12682].signal = 2;
    check();
    roads.nodes[12682].signal = 0;
    roads.streets.push({ ...roads.streets[17190] });
    check();
  });

  it('takes the four actual lane choices in parallel, then joins neighbours only', () => {
    const roads = decodeRoads(read('roads')), web = weave(roads, { closed: CLOSED, nights: NIGHT });
    const [ramp, main, shared, west] = streets.map(id => web.runs.find(r => r.pieces.some(p => p.street === id))!);
    expect([ramp, main, shared, west].map(r => r.lanes)).toEqual([2, 2, 4, 2]);
    expect(shared.length).toBeCloseTo(32.10, 1);
    const ways = (r: typeof main) => {
      const m = web.moveAt[r.id];
      expect(web.moveAt[r.id + 1]).toBe(m + 1);
      return Array.from({ length: r.lanes }, (_, i) => web.moves.way[SLOTS * m + i]);
    };
    const feed = [...ways(ramp), ...ways(main)], leave = ways(shared);
    expect(feed.map(e => web.to[e] - shared.first)).toEqual([0, 1, 2, 3]);
    expect(leave.map(e => web.to[e] - west.first)).toEqual([0, 0, 1, 1]);
    const conflicts = (e: number) => Array.from(web.cross.way.subarray(web.crossAt[e], web.crossAt[e + 1]));
    for (const e of feed) expect(conflicts(e).filter(f => feed.includes(f))).toEqual([]);
    for (const [i, e] of leave.entries()) expect(conflicts(e)).toEqual([leave[i ^ 1]]);

    // A guide on the lower carriageway stands at the left paint. Sweep
    // the entire side of the longest body past it, including its corners.
    const tracks = new Tracks(web, roads, new Marks());
    let gap = Infinity;
    for (let s = 90; s < 112; s += .05) {
      const [x, z, dx, dz] = tracks.pose(main.first, s, 0, [0, 0, 0, 1]);
      const u = -2084.43 - x, v = 2043.53 - z;
      gap = Math.min(gap, Math.max(Math.abs(u * dx + v * dz) - 5.294, Math.abs(u * dz - v * dx) - 1.29) - .16);
    }
    expect(gap).toBeGreaterThan(.25);
  });
});
