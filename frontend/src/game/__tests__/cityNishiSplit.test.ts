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
const lengths = [17744,17191,17183,17206,16928,16617,16612,16919,16916,17795];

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
  it('moves the inlet outside the city and changes just ten lengths, once', () => {
    const raw = bytes(), before = readRoadSurvey(raw), roads = readRoadSurvey(raw);
    fitNishiSplit(roads);
    const once = Buffer.from(encodeRoads(roads));
    fitNishiSplit(roads);
    expect(once.equals(encodeRoads(roads))).toBe(true);
    const live = decodeRoads(raw);
    expect(roads.streets[17744].a).toBe(before.nodes.length);
    expect(roads.nodes).toHaveLength(before.nodes.length + 1);
    expect(roads.nodes.at(-1)).toEqual({ x: -26271, z: 23601, signal: 0 });
    expect(live.nodes.at(-1)).toEqual(roads.nodes.at(-1));
    for (const id of lengths) {
      const s = roads.streets[id], orig = before.streets[id];
      expect(s).toEqual(live.streets[id]);
      expect(s.fwd).toBe([17744,17191,17206].includes(id) ? 2 : 1);
      if (id === 17744) expect(s.line).toEqual(orig.line.slice(2));
      else expect(s.line.slice(0,2)).toEqual(orig.line.slice(0,2));
      const end = roads.nodes[s.b];
      expect(s.line.slice(-2)).toEqual([end.x,end.z]);
      if (id === 16612 || id === 17795) {
        expect(s.line.slice(-2)).toEqual(id === 16612 ? [-22629,15415] : [-19949,25004]);
        expect(end).toEqual(live.nodes[s.b]);
        expect(s.mb).toBe(id === 16612 ? 260 : 280);
        roads.nodes[s.b] = before.nodes[s.b];
      } else expect(s.line.slice(-2)).toEqual(orig.line.slice(-2));
      expect(s.y).toEqual(id === 17744 ? orig.y.slice(14) : id === 16612 ? orig.y.slice(0,-2) : orig.y);
      roads.streets[id] = orig;
    }
    roads.nodes.pop();
    expect(raw.equals(encodeRoads(roads))).toBe(true);
  });

  it('leaves a changed survey or a new connection intact on both arms', () => {
    const roads = readRoadSurvey(bytes());
    const check = () => {
      const before = structuredClone(lengths.map(i => roads.streets[i])), n = roads.nodes.length;
      fitNishiSplit(roads);
      expect(lengths.map(i => roads.streets[i])).toEqual(before);
      expect(roads.nodes).toHaveLength(n);
    };
    for (const id of [...lengths,17747,17497]) {
      const s = roads.streets[id];
      s.line[4]++;
      check();
      s.line[4]--;
      s.holds.push({ at: 40, back: false, kind: 1, signal: 0, phase: 0 });
      check();
      s.holds.pop();
    }
    roads.streets[17744].y[14]++;
    check();
    roads.streets[17744].y[14]--;
    for (const id of [17747,17497,16617]) {
      roads.streets.push({ ...roads.streets[id] });
      check();
      roads.streets.pop();
    }
  });

  it('lets the left lane choose the ramp and keeps the right lane clear of both paths', () => {
    const roads = decodeRoads(bytes());
    const web = weave(roads,{ closed: CLOSED, nights: NIGHT }), tracks = new Tracks(web,roads,new Marks());
    const find = (id: number) => web.runs.find(r => r.pieces.some(p => p.street === id))!;
    const [west,ramp,main,feed] = [17744,17183,17191,17206].map(find);
    expect(web.inlets[1]).toContain(west.id);
    expect(west.pieces.map(p => p.street)).toEqual([17744,17497]);
    expect([west.lanes,ramp.lanes,main.lanes,feed.lanes]).toEqual([2,1,2,2]);
    for (const id of [16612,17795]) expect(web.outlet[find(id).id]).toBe(1);

    function ways(lane: number, ...to: number[]) {
      const list = new Map<number,number>();
      for (let e=web.lanes; e<web.n; e++) if (web.from[e] === lane) {
        expect(web.crossAt[e+1]).toBe(web.crossAt[e]);
        expect(list.has(web.to[e])).toBe(false);
        list.set(web.to[e],e);
      }
      expect([...list.keys()].sort((a,b) => a-b)).toEqual([...to].sort((a,b) => a-b));
      return to.map(t => list.get(t)!);
    }
    const [leave,stay] = ways(west.first,ramp.first,main.first);
    const [right] = ways(west.first+1,main.first+1);
    const [leftBend,rightBend] = ways(ramp.first,feed.first,feed.first+1);
    const points = (e: number, a = 0, b = web.length[e]) => {
      const n = Math.ceil((b-a)/.2);
      return Array.from({ length: n+1 }, (_,i) => tracks.pose(e,a+(b-a)*i/n,0,[0,0,0,1]));
    };
    function gap(a: Spot[], b: Spot[]) {
      let min = Infinity;
      for (const p of a) for (const q of b) min = Math.min(min,clearance(p,q));
      expect(min).toBeGreaterThan(.3);
    }
    // The two choices use the same lane up to the nose. They occupy
    // separate lanes alongside the main line after their connectors.
    const outside = [...points(right),...points(main.first+1,0,160)];
    gap(points(stay),outside);
    gap(points(leave),outside);
    const inside = points(main.first,0,160);
    gap(inside,outside);
    const slip = points(ramp.first);
    gap(slip,inside);
    gap(points(leftBend),inside);
    gap(points(rightBend),inside);
  });

  it('sends the left lane north and the right south with room for two long vehicles', () => {
    const roads = decodeRoads(bytes());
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
