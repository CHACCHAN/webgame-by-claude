import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { FloorRelief, storeys } from '../city/floors';
import { decodeRoads, decodeSheet, encodeSheet, GLYPH, KIND, LEVEL, type Sheet } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { inboundWidths, towardsNorth, towardsSouth } from '../city/nishiJctInboundPlan';
import { firstJunctionSlot, junctionSlots } from '../city/nishiJctLetters';
import { atNose } from '../city/nishiJctMerge';
import { nishiRampDeck, nishiRampGround } from '../city/nishiJctPaint';
import { north, onRamp, south, type Ramp } from '../city/nishiJctPlan';
import { GLYPH_CELLS, LANE_BLUE, LANE_RED, Layer, MARK, paintRoad } from '../city/paving';
import { withStations } from '../city/stations';
import { CLOSED, NIGHT } from '../city/traffic/fleet';
import { SLOTS, weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';
import { fitYamateApron } from '../city/yamateRamp';

const pack = 'public/city/shinjuku';
const cases = [
  [-5,2,14,8,5], [-5,3,2,8,7], [-5,3,2,7,4], [-5,3,6,7,3], [-5,3,7,7,3], [-5,3,11,7,3], [-4,3,8,7,4],
  [-4,4,12,0,7], [-4,4,8,0,7], [-4,4,8,8,7], [-4,4,8,7,3], [-4,4,4,7,3], [-4,4,0,7,4],
  [-5,4,2,7,12], [-5,4,3,7,14], [-4,3,12,7,8],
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
function coverage(list = cases) {
  const red: Triangle[] = [], blue: Triangle[] = [], glyphs: Triangle[][] = [];
  const edges: Segment[] = [], hatches: Triangle[] = [], west: [...Segment, number][] = [];
  for (const { corner, road, floor, layer: l } of survey(list)) {
    if (floor) nishiRampDeck(l, floor, corner);
    else nishiRampGround(l, road, corner);
    const x = (a: number) => l.pos[3*a] + corner[0], z = (a: number) => l.pos[3*a+2] + corner[1];
    for (let i = 0; i < l.index.length; i += 3) {
      const [a,b,c] = l.index.slice(i,i+3);
      const mark = l.area[4*a+1], shade = l.area[4*a+2];
      if (mark === MARK.colour && shade === LANE_RED) red.push([x(a),z(a),x(b),z(b),x(c),z(c)]);
      if (mark === MARK.colour && shade === LANE_BLUE) blue.push([x(a),z(a),x(b),z(b),x(c),z(c)]);
      if (mark === MARK.glyph) (glyphs[Math.round(2*shade*GLYPH_CELLS)%GLYPH_CELLS] ??= []).push([x(a),z(a),x(b),z(b),x(c),z(c)]);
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
  return { edges, red, blue, glyphs, west, hatches };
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
function ink(layer: Layer, x: number, z: number, top = false, yellow = false) {
  let highest = -Infinity, covered = false;
  const { pos, area, index, at } = layer;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    if (area[4*a+1] !== MARK.white && !(yellow && area[4*a+1] === MARK.yellow)) continue;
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

  it('selects only the surveyed ramp lines and leaves the guide to traffic intact', () => {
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

  it('lays red resin through both bends, with the two levels drawn separately', () => {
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
    // Compare every coloured vertex on the built floor against only the
    // two arcs that belong to it. Check the colour of each descent.
    const bands: [number, Ramp, number, number][] = [
      [7,north,438,519], [7,south,472,568.1], [8,towardsNorth,-100,104], [8,towardsSouth,-100,128],
    ];
    for (const id of [7,8]) {
      const { area, pos } = floors.find(f => f.floor.id === id)!.layer!;
      const arcs = bands.filter(([deck]) => deck === id).map(([,r,a,b]) => r.filter(p => p.s >= a && p.s <= b));
      const hits = [0,0];
      let peak = 0;
      for (let i = 0; 4*i < area.length; i++) {
        if (area[4*i+1] !== MARK.colour) continue;
        const x = pos[3*i]+corner[0], z = pos[3*i+2]+corner[1];
        let nearest = Infinity, side = -1;
        for (const [j,r] of arcs.entries()) for (let k = 1; k < r.length; k++) {
          if (area[4*i+2] !== (id === 8 && j === 1 ? LANE_BLUE : LANE_RED)) continue;
          const p = r[k-1], dx = r[k].x-p.x, dz = r[k].z-p.z;
          const t = Math.max(0, Math.min(1, ((x-p.x)*dx+(z-p.z)*dz)/(dx*dx+dz*dz)));
          const d = Math.hypot(x-p.x-t*dx, z-p.z-t*dz);
          if (d < nearest) { nearest = d; side = j; }
        }
        hits[side]++;
        peak = Math.max(peak,nearest);
      }
      expect(Math.min(...hits)).toBeGreaterThan(40);
      expect(peak).toBeLessThan(2.5);
    }
  });
});

// Across the other set of lanes, including both approaches and all
// decks touched by one of their paint lines.
const inbound = [
  [-5,2,14,8,5], [-5,3,2,8,7], [-5,3,6,8,3], [-5,3,7,8,3], [-5,3,11,8,3], [-5,3,15,8,3], [-5,4,2,7,12], [-5,4,3,7,14],
  [-5,4,3,8,3], [-4,3,8,8,4], [-4,3,12,8,9], [-4,3,13,8,2], [-4,4,0,8,4], [-4,4,1,8,4], [-4,4,4,8,3], [-4,4,8,8,7],
  [-4,4,8,0,7], [-4,4,12,0,7], [-5,3,15,7,3], [-5,3,15,10,3], [-5,4,3,10,1],
];

describe.runIf(existsSync(pack + '/index.json'))('Route 4 to 山手トンネル', () => {
  it('keeps only unrelated lines on 21 surfaces and leaves the traffic survey alone', () => {
    for (const { sheet, id, count, road, floor, corner, layer } of survey(inbound)) {
      const original = Buffer.from(encodeSheet(sheet)), old = floor?.lines ?? road.lines;
      const paint = () => floor ? nishiRampDeck(layer,floor,corner) : nishiRampGround(layer,road,corner).lines;
      const kept = paint(), label = [...corner,id].join('/');
      expect(old.length-kept.length,label).toBe(count);
      expect(layer.index.length,label).toBeGreaterThan(0);
      expect(layer.pos.every(Number.isFinite),label).toBe(true);
      expect(layer.area.every((k,i) => i%4 !== 0 || k === KIND.road),label).toBe(true);
      expect(Buffer.from(encodeSheet(sheet)).equals(original)).toBe(true);
      // A mismatch in either set must leave no overlay at all.
      const n = layer.index.length;
      for (const line of old.filter(l => !kept.includes(l))) {
        line.pts[0]++;
        expect(paint(),label).toBe(old);
        expect(layer.index.length,label).toBe(n);
        line.pts[0]--;
      }
    }
  });

  it('follows the lane centres across both descents and the ground joint', () => {
    const { edges } = coverage(inbound);
    for (const ramp of [towardsNorth,towardsSouth]) {
      const misses: number[][] = [];
      const end = ramp === towardsNorth ? 547 : 640;
      for (let s = 18.13; s < end; s += .25) {
        const [a,b] = across(ramp,s,edges);
        if (Math.min(a,b) < 1.28 || Math.max(a,b) > 2.5) misses.push([+s.toFixed(2),+a.toFixed(2),+b.toFixed(2)]);
      }
      expect(misses.slice(0,10),String(misses.length)).toEqual([]);
    }
  });

  it('clears both carriageways and only crosses paint at the first exit dash', () => {
    const data = (n: string) => gunzipSync(readFileSync(pack+'/'+n+'.bin'));
    const roads = decodeRoads(data('roads')), web = weave(roads, { closed: CLOSED, nights: NIGHT });
    const marks = new Marks();
    for (const key of ['-4_3','-4_4','-5_2','-5_3','-5_4']) marks.add(key, withStations(decodeSheet(data(key))));
    const tracks = new Tracks(web, roads, marks);
    const paint = [false,true].map(current => {
      const tiles = survey(inbound);
      for (const { layer, floor, corner, road } of tiles) {
        const lines = floor
          ? current ? nishiRampDeck(layer,floor,corner) : floor.lines
          : current ? nishiRampGround(layer,road,corner).lines : road.lines;
        paintRoad(layer,{ lines, bars: [], glyphs: [] },floor ? LEVEL.deck : LEVEL.ground);
      }
      return (x: number, z: number) => tiles.some(({ layer, corner: [u,v] }) =>
        x >= u && x <= u+128 && z >= v && z <= v+128 && ink(layer,x-u,z-v,false,true));
    });
    // Centre, two wheel tracks and a bus envelope. Include every
    // through path and connector at most 25 cm apart, at zero aside.
    const spans = [0,.73,1.075,1.25], over = paint.map(() => spans.map(() => 0));
    const unexpected = new Set<number>();
    let probes = 0;
    for (let e = 0; e < web.n; e++) {
      const turn = e >= web.lanes, lane = turn ? web.from[e] : e;
      const id = web.runs[web.runOf[lane]].pieces.at(-1)!.street;
      if (![17497,17183,17191,17206,16928,16617,16612,16919,16916,17795].includes(id)) continue;
      const crossing = turn && id === 17497 && web.runs[web.runOf[web.to[e]]].pieces[0].street === 17183;
      const n = Math.ceil(web.length[e]*4);
      for (let i = 0; i < n; i++) {
        const s = i*web.length[e]/n, [x,z,dx,dz] = tracks.pose(e,s,0,[0,0,0,1]);
        if ((id === 17497 && z > 2174) || (id === 17191 && x > -2050)) continue;
        probes++;
        for (const [j,w] of spans.entries()) for (const [k,hit] of paint.entries()) {
          if (hit(x-dz*w,z+dx*w) || (w && hit(x+dz*w,z-dx*w))) {
            over[k][j]++;
            if (k && (!crossing || s < 9 || s > 24)) unexpected.add(e);
          }
        }
      }
    }
    expect(probes).toBeGreaterThan(8200);
    expect([...unexpected]).toEqual([]);
    expect(over[0][0]).toBeGreaterThan(80);
    expect(over[1][0]).toBe(0);
    expect(Math.max(...over[1])).toBeLessThanOrEqual(12);
  });

  it('keeps both edges of the V solid and the twelve hatches separate', () => {
    const { layer, floor, corner } = survey([[-4,3,12,8,9]])[0];
    nishiRampDeck(layer,floor!,corner);
    function middle(s: number) {
      const a = onRamp(towardsNorth,s), b = onRamp(towardsSouth,s);
      return [(a.x+b.x)/2-corner[0],(a.z+b.z)/2-corner[1]] as const;
    }
    const [x,z] = middle(18), [a,b] = middle(21), length = Math.hypot(a-x,b-z);
    const u = (a-x)/length, v = (b-z)/length;
    // Check the core of both 20 cm stripes as the gap opens by
    // 8 cm per metre. A feather drawn over the other stripe can
    // expose a thin strip of asphalt inside the white.
    let gaps = 0;
    for (let i = 1; i <= 75; i++) for (const sign of [-1,1]) for (let k = -7; k <= 7; k++) {
      const s = i*.04, d = sign*s*.04 + k*.01;
      if (!ink(layer,x+s*u-d*v,z+s*v+d*u,true)) gaps++;
    }
    expect(gaps).toBe(0);
    let count = 0, last = false;
    for (let i = 0; i <= 560; i++) {
      const hit = ink(layer,...middle(22+i*.05),true);
      if (hit && !last) count++;
      last = hit;
    }
    expect(count).toBe(12);
  });

  it('reserves one survey-free cell per character and faces the words up the road', () => {
    expect(firstJunctionSlot).toBeGreaterThan(Math.max(...Object.values(GLYPH)));
    expect(firstJunctionSlot + junctionSlots.length).toBeLessThanOrEqual(GLYPH_CELLS);
    const { glyphs } = coverage(inbound);
    const read = (r: Ramp, s: number) => {
      const { x,z } = onRamp(r,s);
      const id = glyphs.findIndex(tris => tris && inside(tris,x,z));
      return id === GLYPH.ahead ? '↑' : junctionSlots[id-firstJunctionSlot] ?? '-';
    };
    for (const r of [towardsNorth,towardsSouth]) {
      const word = r === towardsNorth ? '↑東北道' : '↑東名-';
      for (const start of [-81,-14]) {
        expect([0,1,2,3].map(i => read(r,start-6*i)).join('')).toBe(word);
      }
      expect([0,1,2,3].map(i => read(r,-46.5-6*i)).join('')).toBe('速度落せ');
      expect(read(r,-39)).toBe('-');
    }
  });

  it('carries red left and blue right through eight bars into each solid bend', () => {
    const { red, blue } = coverage(inbound);
    for (const ramp of [towardsNorth,towardsSouth]) {
      const isLeft = ramp === towardsNorth;
      const own = isLeft ? red : blue, other = isLeft ? blue : red;
      const b = isLeft ? 104 : 128, misses: number[] = [];
      // Probe within the edge blocks on the climb. Test the full
      // width from the first transverse stripe into the bend.
      for (let s = -100+.13; s < b+6; s += .25) for (const side of [-1,0,1]) {
        const {x,z} = onRamp(ramp,s,side*(s < -11 ? .9 : 1.38));
        const block = s > -11 && s < 19 && Math.abs(s+10-4*Math.round((s+10)/4)) < 1;
        if (inside(other,x,z) || inside(own,x,z) !== (block || (s > 22 && s < b))) misses.push(+s.toFixed(2));
      }
      expect(misses.slice(0,10),String(misses.length)).toEqual([]);
      for (let i = 0; i < 72; i++) {
        const s = -98.25+1.2*i, [outer] = inboundWidths(ramp,s);
        const { x,z } = onRamp(ramp,s,(isLeft ? -1 : 1)*(outer-.385));
        if (!inside(own,x,z) || inside(other,x,z)) misses.push(+s.toFixed(2));
      }
      expect(misses).toEqual([]);
    }
  });
});
