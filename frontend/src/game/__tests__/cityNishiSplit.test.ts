import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeRoads, encodeRoads, readRoadSurvey } from '../city/format';
import { fitNishiSplit } from '../city/nishiJctSplit';
import { CLOSED, NIGHT } from '../city/traffic/fleet';
import { weave, type Spot } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const path = 'public/city/shinjuku/roads.bin';
const bytes = () => gunzipSync(readFileSync(path));
const lengths = [17183,17206,16928,16617,16612,16919,16916,17795];

// Separating axes of the bus envelopes. The fleet mesh reaches 5.294 m
// past its centre and is 2.58 m wide. Try every pair of stations so
// staggered vehicles also have to fit round the turn.
function clearance(a: Spot, b: Spot) {
  const x = b[0]-a[0], z = b[1]-a[1], l = 5.294, w = 1.29;
  const dot = Math.abs(a[2]*b[2] + a[3]*b[3]), cross = Math.abs(a[2]*b[3] - a[3]*b[2]);
  const along = l*(1+dot) + w*cross, across = w*(1+dot) + l*cross;
  return Math.max(Math.abs(x*a[2]+z*a[3])-along,Math.abs(x*b[2]+z*b[3])-along,
    Math.abs(x*a[3]-z*a[2])-across,Math.abs(x*b[3]-z*b[2])-across);
}

describe.runIf(existsSync(path))('西新宿JCT upper deck', () => {
  it('changes only the eight lengths to the two tunnel mouths, once', () => {
    const raw = bytes(), before = readRoadSurvey(raw), roads = readRoadSurvey(raw);
    fitNishiSplit(roads);
    const once = Buffer.from(encodeRoads(roads));
    fitNishiSplit(roads);
    expect(once.equals(encodeRoads(roads))).toBe(true);
    const live = decodeRoads(raw);
    for (const id of lengths) {
      const s = roads.streets[id], orig = before.streets[id];
      expect(s).toEqual(live.streets[id]);
      expect(s.fwd).toBe(id === 17183 || id === 17206 ? 2 : 1);
      expect(s.line.slice(0,2)).toEqual(orig.line.slice(0,2));
      expect(s.line.slice(-2)).toEqual(orig.line.slice(-2));
      expect(s.y).toEqual(orig.y);
      roads.streets[id] = orig;
    }
    expect(raw.equals(encodeRoads(roads))).toBe(true);
  });

  it('leaves a changed survey or a new connection intact on both arms', () => {
    const roads = readRoadSurvey(bytes());
    const check = () => {
      const before = structuredClone(lengths.map(i => roads.streets[i]));
      fitNishiSplit(roads);
      expect(lengths.map(i => roads.streets[i])).toEqual(before);
    };
    for (const id of lengths) {
      const s = roads.streets[id];
      s.line[4]++;
      check();
      s.line[4]--;
      s.holds.push({ at: 40, back: false, kind: 1, signal: 0, phase: 0 });
      check();
      s.holds.pop();
    }
    roads.streets.push({ ...roads.streets[16617] });
    check();
  });

  it('sends the left lane north and the right south with room for two long vehicles', () => {
    const roads = decodeRoads(bytes());
    // Give the test an upstream inlet even on a pack in which the two
    // incoming roads share an endpoint beyond the western map edge.
    const entry = roads.streets[17744], exit = roads.streets[17747];
    if (entry.a === exit.a) exit.a = roads.nodes.push({ ...roads.nodes[exit.a] }) - 1;
    const web = weave(roads,{ closed: CLOSED, nights: NIGHT }), tracks = new Tracks(web,roads,new Marks());
    const [feed,north,south] = [17206,16928,16919].map(i => web.runs.find(r => r.pieces.some(p => p.street === i))!);
    const routes: Spot[][] = [];
    for (const [slot,out] of [north,south].entries()) {
      const ways: number[] = [];
      for (let e=web.lanes; e<web.n; e++) if (web.from[e] === feed.first+slot) ways.push(e);
      expect(ways).toHaveLength(1);
      const e = ways[0];
      expect(web.to[e]).toBe(out.first);
      expect(web.crossAt[e+1]).toBe(web.crossAt[e]);
      const points: Spot[] = [];
      for (const [path,start,end] of [[web.from[e],web.length[web.from[e]]-12,web.length[web.from[e]]],
        [e,0,web.length[e]], [web.to[e],0,20]]) {
        const n = Math.ceil((end-start)/.1);
        for (let k=0; k<=n; k++) points.push(tracks.pose(path,start + (end-start)*k/n,0,[0,0,0,1]));
      }
      routes.push(points);
    }
    let gap = Infinity;
    for (const a of routes[0]) for (const b of routes[1]) gap = Math.min(gap,clearance(a,b));
    expect(gap).toBeGreaterThan(.3);
  });
});
