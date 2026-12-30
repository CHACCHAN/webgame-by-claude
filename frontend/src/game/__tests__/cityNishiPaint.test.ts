import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { FloorRelief, storeys } from '../city/floors';
import { decodeRoads, decodeSheet, encodeSheet, KIND, LEVEL, type Sheet } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { atNose } from '../city/nishiJctMerge';
import { nishiRampDeck, nishiRampGround } from '../city/nishiJctPaint';
import { north, onRamp, south, type Ramp } from '../city/nishiJctPlan';
import { LANE_RED, Layer, MARK, paintRoad } from '../city/paving';
import { withStations } from '../city/stations';
import { CLOSED, NIGHT } from '../city/traffic/fleet';
import { SLOTS, weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';
import { fitYamateApron } from '../city/yamateRamp';

const pack = 'public/city/shinjuku';
const cases = [
  [-5,2,14,8,3], [-5,3,2,8,3], [-5,3,2,7,4], [-5,3,6,7,3], [-5,3,7,7,3], [-5,3,11,7,3], [-4,3,8,7,4],
  [-4,4,12,0,3], [-4,4,8,0,4], [-4,4,8,8,4], [-4,4,8,7,3], [-4,4,4,7,3], [-4,4,0,7,4],
  [-5,4,2,7,6], [-5,4,3,7,7], [-4,3,12,7,8],
];

function survey(list = cases) {
  const sheets = new Map<string, Sheet>();
  return list.map(([i, j, k, id, count]) => {
    const key = i + '_' + j;
    if (!sheets.has(key)) sheets.set(key, withStations(decodeSheet(gunzipSync(readFileSync(pack + '/' + key + '.bin')))));
    const sheet = sheets.get(key)!, { tile, h } = tileOf(sheet, k);
    const corner: [number, number] = [512*i + k%4*128, 512*j + Math.floor(k/4)*128];
    const road = { ...tile!, borders: straightened(tile!.borders) };
    const floor = road.floors.find((f) => f.id === id);
    const m = floor ? triangulate(floor, new FloorRelief(floor)) : triangulate(road, h, letDown(road));
    const layer = new Layer(m, () => [0,1,0]);
    return { sheet, corner, id, count, road, floor, layer };
  });
}

type Segment = [number, number, number, number];
type Triangle = [number, number, number, number, number, number];

// Intersect the real clipped triangles with u=0 in the paint shader.
// A painted width of 26 cm denotes a short block, not an edge line.
function coverage() {
  const edges: Segment[] = [], red: Triangle[] = [], hatches: Triangle[] = [], west: [...Segment, number][] = [];
  for (const { corner, road, floor, layer: l } of survey()) {
    if (floor) nishiRampDeck(l, floor, corner);
    else nishiRampGround(l, road, corner);
    const x = (a: number) => l.pos[3*a] + corner[0], z = (a: number) => l.pos[3*a+2] + corner[1];
    for (let i = 0; i < l.index.length; i += 3) {
      const [a,b,c] = l.index.slice(i,i+3);
      const mark = l.area[4*a+1], shade = l.area[4*a+2];
      if (mark === MARK.colour && shade === LANE_RED) red.push([x(a),z(a),x(b),z(b),x(c),z(c)]);
      if (mark !== MARK.white) continue;
      if (shade === .36) hatches.push([x(a),z(a),x(b),z(b),x(c),z(c)]);
      const pts: number[] = [];
      for (const [p,q] of [[a,b],[b,c],[c,a]]) {
        const u = l.at[2*p], v = l.at[2*q];
        if ((u < 0) === (v < 0)) continue;
        const t = u / (u - v);
        pts.push(x(p) + t*(x(q)-x(p)), z(p) + t*(z(q)-z(p)));
      }
      if (pts.length !== 4) continue;
      if (corner[1] === 2048 && corner[0] < -2048) west.push([...(pts as Segment), shade]);
      else if (shade === .2 || shade === .15) edges.push(pts as Segment);
    }
  }
  return { edges, red, west, hatches };
}

function across(ramp: Ramp, s: number, edges: Segment[]) {
  const { x,z,dx,dz } = onRamp(ramp, s);
  let left = Infinity, right = Infinity;
  for (const [u,v,a,b] of edges) {
    const d = (u-x)*dx + (v-z)*dz, e = (a-x)*dx + (b-z)*dz;
    if ((d < 0) === (e < 0)) continue;
    const t = d / (d-e);
    const width = dx*(v-z+t*(b-v)) - dz*(u-x+t*(a-u));
    if (width < 0) left = Math.min(left, -width);
    else right = Math.min(right, width);
  }
  return [left, right];
}

function inside(triangles: Triangle[], x: number, z: number) {
  return triangles.some(([a,b,c,d,e,f]) => {
    const u = (x-a)*(d-b) - (z-b)*(c-a), v = (x-c)*(f-d) - (z-d)*(e-c), w = (x-e)*(b-f) - (z-f)*(a-e);
    return Math.min(u,v,w) >= -1e-8 || Math.max(u,v,w) <= 1e-8;
  });
}

// Test the actual projected paint, including the ends of dashes and
// the slanted hatching that a centre-line distance alone can miss.
function ink(layer: Layer, x: number, z: number, top = false) {
  let highest = -Infinity, covered = false;
  const { pos, area, index, at } = layer;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    if (area[4*a+1] !== MARK.white) continue;
    const ax = pos[3*a], bx = pos[3*b], cx = pos[3*c];
    if (x < Math.min(ax,bx,cx) || x > Math.max(ax,bx,cx)) continue;
    const az = pos[3*a+2], bz = pos[3*b+2], cz = pos[3*c+2];
    if (z < Math.min(az,bz,cz) || z > Math.max(az,bz,cz)) continue;
    const det = (bx-ax)*(cz-az) - (bz-az)*(cx-ax);
    if (Math.abs(det) < 1e-10) continue;
    const u = ((x-ax)*(cz-az) - (z-az)*(cx-ax))/det, v = ((bx-ax)*(z-az) - (bz-az)*(x-ax))/det;
    if (u < -1e-7 || v < -1e-7 || u+v > 1+1e-7) continue;
    const offset = (1-u-v)*at[2*a] + u*at[2*b] + v*at[2*c];
    const white = Math.abs(offset) <= area[4*a+2]/2;
    if (!top && white) return true;
    const h = (1-u-v)*pos[3*a+1] + u*pos[3*b+1] + v*pos[3*c+1];
    if (h >= highest - 1e-8) {
      highest = h;
      covered = white;
    }
  }
  return top && covered;
}

function westPaint(current: boolean) {
  const tiles = survey(cases.filter(([i,j]) => i === -5 && j === 4));
  for (const { layer, floor, corner } of tiles) {
    const lines = current ? nishiRampDeck(layer, floor!, corner) : floor!.lines;
    paintRoad(layer, { lines, bars: [], glyphs: [] }, LEVEL.deck);
  }
  return (x: number, z: number) => tiles.some(({ layer, corner: [u,v] }) =>
    x >= u && x <= u+128 && z >= v && z <= v+128 && ink(layer, x-u, z-v));
}

describe.runIf(existsSync(pack + '/index.json'))('山手トンネル to Route 4', () => {
  it('retains the measured ground joint without the raised lot across its shoulder', () => {
    const raw = () => decodeSheet(gunzipSync(readFileSync(pack + '/-4_4.bin')));
    const sheet = raw(), original = raw(), tile = sheet.tiles[8]!, { h } = tileOf(sheet, 8);
    const old = triangulate(tile, h);
    const edge = (x: number, z: number) => old.x.findIndex((u,i) => u === x && old.z[i] === z);
    const a = edge(7392,10000), b = edge(7601,10044);
    for (const i of [a,b]) expect(old.y[i] + old.raise(i,KIND.tarred)).toBeCloseTo(3477);
    fitYamateApron(sheet);
    const once = Buffer.from(encodeSheet(sheet));
    fitYamateApron(sheet);
    expect(once.equals(encodeSheet(sheet))).toBe(true);
    const m = triangulate(tile, h);
    expect(m.lost).toBe(0);
    expect(m.x).toEqual(old.x);
    expect(m.z).toEqual(old.z);
    for (const i of [a,b]) expect(m.y[i] + m.raise(i,KIND.road)).toBeCloseTo(3473);
    const t = original.tiles[8]!;
    t.borders[183].right = KIND.road;
    for (let i = 184; i <= 186; i++) t.borders[i].left = KIND.road;
    expect(once.equals(encodeSheet(original))).toBe(true);
    const revised = raw();
    revised.tiles[8]!.borders[186].pts[2]++;
    const bytes = Buffer.from(encodeSheet(revised));
    fitYamateApron(revised);
    expect(bytes.equals(encodeSheet(revised))).toBe(true);
  });

  it('selects only the original climbing lines and leaves the guide to traffic intact', () => {
    for (const { sheet, id, count, road, floor, corner, layer } of survey()) {
      const before = Buffer.from(encodeSheet(sheet));
      expect(floor?.id ?? 0).toBe(id);
      const old = floor?.lines ?? road.lines;
      const paint = () => floor ? nishiRampDeck(layer, floor, corner) : nishiRampGround(layer, road, corner).lines;
      const kept = paint();
      expect(old.length - kept.length, corner.join() + '/' + id).toBe(count);
      expect(layer.index.length).toBeGreaterThan(0);
      expect(layer.pos.every(Number.isFinite)).toBe(true);
      expect(layer.area.every((k,i) => i%4 !== 0 || k === KIND.road)).toBe(true);
      expect(Buffer.from(encodeSheet(sheet)).equals(before)).toBe(true);
      const original = old.find((q) => !kept.includes(q))!;
      original.pts[0]++;
      const n = layer.index.length;
      expect(paint()).toBe(old);
      expect(layer.index.length).toBe(n);
      original.pts[0]--;
    }
  });

  it('carries both edges across tiles and decks, with no stripe down a single lane', () => {
    const { edges } = coverage();
    for (const ramp of [north, south]) {
      const misses: number[] = [];
      for (let s = .13; s < ramp.at(-1)!.s - .05; s += .25) {
        const [a,b] = across(ramp, s, edges);
        if (Math.min(a,b) < 1.2 || Math.max(a,b) > 2.5) misses.push(+s.toFixed(2));
      }
      expect(misses, ramp === north ? 'north' : 'south').toEqual([]);
    }
  });

  it('keeps the merged lanes off the old broken lines, including the seam under four cars', () => {
    const { west } = coverage();
    const data = (n: string) => gunzipSync(readFileSync(pack + '/' + n + '.bin'));
    const roads = decodeRoads(data('roads')), web = weave(roads, { closed: CLOSED, nights: NIGHT });
    const marks = new Marks();
    for (const key of ['-4_3','-5_3','-5_4']) marks.add(key, withStations(decodeSheet(data(key))));
    const tracks = new Tracks(web, roads, marks);
    const paints = [westPaint(false), westPaint(true)];
    const spans = [0, .76, 1.075], over = paints.map(() => spans.map(() => 0));
    let narrow = Infinity, shoulder = 0, probes = 0, broad = 0, regular = 0;
    for (const id of [16914,16933,17205,17190]) {
      const r = web.runs.find(r => r.pieces.some(p => p.street === id))!;
      for (let slot = 0; slot < r.lanes; slot++) {
        const lane = r.first + slot;
        const steps = id === 17190 ? [lane] : [lane, web.moves.way[web.moveAt[r.id]*SLOTS + slot]];
        const left = slot === 0 && id !== 16933, right = slot === r.lanes - 1 && id !== 16914;
        for (const e of steps) {
          const l = id === 17190 ? 65 : web.length[e], n = Math.ceil(l * 4);
          for (let k = 0; k <= n; k++) {
            const [x,z,dx,dz] = tracks.pose(e,k*l/n,0,[0,0,0,1]);
            if (x > -2104) continue;
            probes++;
            for (const [i,test] of paints.entries()) for (const [j,w] of spans.entries()) {
              if (test(x-dz*w,z+dx*w) || (w && test(x+dz*w,z-dx*w))) over[i][j]++;
            }
            let outside = Infinity;
            for (const [u,v,a,b,w] of west) {
              const d = (u-x)*dx+(v-z)*dz, f = (a-x)*dx+(b-z)*dz;
              if ((d < 0) === (f < 0)) continue;
              const t = d/(d-f), margin = dx*(v-z+t*(b-v))-dz*(u-x+t*(a-u));
              narrow = Math.min(narrow, Math.abs(margin) - w/2);
              if (w === .2 && ((left && margin < 0) || (right && margin > 0))) outside = Math.min(outside, Math.abs(margin));
              if (w === .15) regular++;
              if (w === .45) broad++;
            }
            if (left || right) shoulder = Math.max(shoulder, outside);
          }
        }
      }
    }
    expect(probes).toBeGreaterThan(2200);
    expect(narrow).toBeGreaterThan(1.1);
    expect(over[0].every(n => n > 0)).toBe(true);
    expect(over[1]).toEqual([0,0,0]);
    expect(shoulder).toBeLessThan(3.2);
    expect(regular).toBeGreaterThan(600);
    expect(broad).toBeGreaterThan(400);
  });

  it('rounds the outside shoulders where four lanes reduce to two', () => {
    const { west } = coverage();
    const joints = new Map<string, number>();
    let peak = 0, matched = 0;
    for (const [x,z,u,v,w] of west) {
      if (w !== .2 || Math.hypot(u-x,v-z) < .001) continue;
      const yaw = Math.atan2(v-z, u-x);
      for (const [a,b] of [[x,z],[u,v]]) {
        const k = a.toFixed(4) + '/' + b.toFixed(4), last = joints.get(k);
        if (last !== undefined) {
          peak = Math.max(peak, Math.asin(Math.abs(Math.sin(yaw - last))));
          matched++;
        }
        joints.set(k, yaw);
      }
    }
    expect(matched).toBeGreaterThan(100);
    expect(peak * 180 / Math.PI).toBeLessThan(3);
  });

  it('keeps the inner edges solid where the painted V comes to a point', () => {
    const { layer, floor, corner } = survey().at(-1)!;
    nishiRampDeck(layer, floor!, corner);
    // Look for a topmost unpainted margin over white. Sample 2.5 cm
    // inside both outside edges to skip the real antialiased boundary.
    const misses: number[] = [];
    for (let k = 1; k <= 18; k++) {
      for (let j = -7; j <= 7; j++) {
        const [x,z] = atNose(.1*k, .0048*k + .01*j);
        if (!ink(layer, x, z, true)) misses.push(k);
      }
    }
    expect(misses).toEqual([]);
  });

  it('lays the five chevrons in the gap before the two ramps join', () => {
    const { hatches } = coverage();
    const at = (s: number) => {
      const [x,z] = atNose(s);
      return inside(hatches, x-2048, z+1920);
    };
    for (let i = 0; i < 5; i++) {
      expect(at(4.15 + 2*i)).toBe(true);
      expect(at(5.15 + 2*i)).toBe(false);
    }
  });

  it('lays red resin through both bends, clear of the split and the upper road', () => {
    const { red } = coverage();
    for (const ramp of [north,south]) {
      const a = ramp === north ? 438 : 472, b = ramp === north ? 519 : 568.1;
      const misses: number[] = [];
      for (let s = a-4.09; s < b+4; s += .25) for (const d of [-1.66, 0, 1.66]) {
        const {x,z} = onRamp(ramp,s,d);
        if (inside(red,x,z) !== (s > a && s < b)) misses.push(+s.toFixed(2));
      }
      expect(misses).toEqual([]);
    }
    const { road, corner } = survey().at(-1)!;
    const floors = storeys(road, corner, 0);
    const colours = (id: number) => floors.find((q) => q.floor.id === id)!.layer!.area.filter((v,i) => i%4 === 1 && v === MARK.colour).length;
    expect(colours(7)).toBeGreaterThan(100);
    expect(colours(8)).toBe(0);
  });
});
