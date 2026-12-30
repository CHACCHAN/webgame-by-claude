import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { FloorRelief, storeys } from '../city/floors';
import { decodeSheet, encodeSheet, KIND, type Sheet } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { nishiRampDeck, nishiRampGround } from '../city/nishiJctPaint';
import { north, onRamp, south, type Ramp } from '../city/nishiJctPlan';
import { LANE_RED, Layer, MARK } from '../city/paving';
import { withStations } from '../city/stations';
import { fitYamateApron } from '../city/yamateRamp';

const pack = 'public/city/shinjuku';
const cases = [
  [-5,2,14,8,3], [-5,3,2,8,3], [-5,3,2,7,4], [-5,3,6,7,3], [-5,3,7,7,3], [-5,3,11,7,3], [-4,3,8,7,4],
  [-4,4,12,0,3], [-4,4,8,0,4], [-4,4,8,8,4], [-4,4,8,7,3], [-4,4,4,7,3], [-4,4,0,7,4], [-4,3,12,7,8],
];

function survey() {
  const sheets = new Map<string, Sheet>();
  return cases.map(([i, j, k, id, count]) => {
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
type Red = [number, number, number, number, number, number];

// Intersect the real clipped triangles with u=0 in the paint shader.
// A painted width of 26 cm denotes a short block, not an edge line.
function coverage() {
  const edges: Segment[] = [], red: Red[] = [];
  for (const { corner, road, floor, layer: l } of survey()) {
    if (floor) nishiRampDeck(l, floor, corner);
    else nishiRampGround(l, road, corner);
    const x = (a: number) => l.pos[3*a] + corner[0], z = (a: number) => l.pos[3*a+2] + corner[1];
    for (let i = 0; i < l.index.length; i += 3) {
      const [a,b,c] = l.index.slice(i,i+3);
      const mark = l.area[4*a+1], shade = l.area[4*a+2];
      if (mark === MARK.colour && shade === LANE_RED) red.push([x(a),z(a),x(b),z(b),x(c),z(c)]);
      if (mark !== MARK.white || (shade !== .2 && shade !== .15)) continue;
      const pts: number[] = [];
      for (const [p,q] of [[a,b],[b,c],[c,a]]) {
        const u = l.at[2*p], v = l.at[2*q];
        if ((u < 0) === (v < 0)) continue;
        const t = u / (u - v);
        pts.push(x(p) + t*(x(q)-x(p)), z(p) + t*(z(q)-z(p)));
      }
      if (pts.length === 4) edges.push(pts as Segment);
    }
  }
  return { edges, red };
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

function inRed(red: Red[], x: number, z: number) {
  return red.some(([a,b,c,d,e,f]) => {
    const u = (x-a)*(d-b) - (z-b)*(c-a), v = (x-c)*(f-d) - (z-d)*(e-c), w = (x-e)*(b-f) - (z-f)*(a-e);
    return Math.min(u,v,w) >= -1e-8 || Math.max(u,v,w) <= 1e-8;
  });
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

  it('lays red resin through both bends, clear of the split and the upper road', () => {
    const { red } = coverage();
    for (const ramp of [north,south]) {
      const a = ramp === north ? 438 : 472, b = ramp === north ? 519 : 568.1;
      const misses: number[] = [];
      for (let s = a-4.09; s < b+4; s += .25) for (const d of [-1.66, 0, 1.66]) {
        const {x,z} = onRamp(ramp,s,d);
        if (inRed(red,x,z) !== (s > a && s < b)) misses.push(+s.toFixed(2));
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
