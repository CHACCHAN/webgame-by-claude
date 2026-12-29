import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, RASTER } from '../city/build';
import { openKoshu } from '../city/eastKerbs';
import { fitEastRoads } from '../city/eastRoads';
import { decodeRoads, decodeSheet, encodeRoads, KIND, readRoadSurvey, SHEET, TILE } from '../city/format';
import { Ground, Streets } from '../city/people/ground';
import { withStations } from '../city/stations';
import { CLOSED, NIGHT } from '../city/traffic/fleet';
import { weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const pack = 'public/city/shinjuku';
const read = (name: string) => gunzipSync(readFileSync(pack + '/' + name + '.bin'));

describe.runIf(existsSync(pack + '/index.json'))('the frontage road north of Koshu-kaido', () => {
  it('keeps the survey round trip, every network node, and all other streets', () => {
    const bytes = read('roads'), raw = readRoadSurvey(bytes), live = readRoadSurvey(bytes);
    fitEastRoads(live);
    const all = decodeRoads(bytes);
    expect(bytes.equals(encodeRoads(raw))).toBe(true);
    for (const n of [14157, 14608]) {
      const s = live.streets[n], prev = raw.streets[n];
      expect(all.streets[n]).toEqual(s);
      expect(s.line).not.toEqual(prev.line);
      expect(s.line.slice(0, 2)).toEqual(prev.line.slice(0, 2));
      expect(s.line.slice(-2)).toEqual(prev.line.slice(-2));
      expect({ ...s, line: prev.line, ma: prev.ma }).toEqual(prev);
      live.streets[n] = prev;
    }
    expect(bytes.equals(encodeRoads(live))).toBe(true);
    const side = raw.streets[14608], bend = raw.streets[14157];
    side.line[3]++;
    bend.holds.push({ at: 40, back: false, kind: 1, signal: 0, phase: 0 });
    const before = encodeRoads(raw);
    fitEastRoads(raw);
    expect(Buffer.from(before).equals(encodeRoads(raw))).toBe(true);
  });

  it('pulls back only the four flat lips, and only when both ends match', () => {
    const s = decodeSheet(read('-2_2'));
    const borders = () => [s.tiles[2]!.borders, s.tiles[3]!.borders];
    const before = structuredClone(borders());
    openKoshu(s);
    const first = structuredClone(borders());
    openKoshu(s);
    expect(borders()).toEqual(first);
    for (const [i, k] of [[0, 99], [0, 101], [1, 61], [1, 69]]) {
      const lip = first[i][k], old = before[i][k];
      expect(old.y).toBeUndefined();
      expect(lip.pts).not.toEqual(old.pts);
      expect(lip.pts.slice(0, 2)).toEqual(old.pts.slice(0, 2));
      expect(lip.pts.slice(-2)).toEqual(old.pts.slice(-2));
      lip.pts = old.pts;
    }
    expect(first).toEqual(before);
    const changed = decodeSheet(read('-2_2'));
    changed.tiles[3]!.borders[61].pts[3]++;
    openKoshu(changed);
    expect(changed.tiles[2]!.borders).toEqual(before[0]);
    expect(changed.tiles[3]!.borders[69]).toEqual(before[1][69]);
  });

  it('carries the taxi off the north approach and through both mouths on the road seen by walkers and drivers', () => {
    const roads = decodeRoads(read('roads')), sheet = withStations(decodeSheet(read('-2_2')));
    const web = weave(roads, { closed: CLOSED, nights: NIGHT }), marks = new Marks();
    marks.add('-2_2', sheet);
    const tracks = new Tracks(web, roads, marks);
    const lane = web.runs.find(r => r.pieces.some(p => p.street === 14608))!.first;
    const turn = web.to.findIndex((to, i) => i >= web.lanes && to === lane &&
      web.runs[web.runOf[web.from[i]]].pieces.at(-1)!.street === 14605);
    expect(turn).toBeGreaterThanOrEqual(web.lanes);
    expect(web.length[lane]).toBeGreaterThan(37);
    const ground = new Ground(-2, 2, (i, j) => i === -2 && j === 2 ? sheet : null, new Streets(roads));
    const tiles = [2, 3].map(k => buildNear(sheet, k, () => .3)!);
    let points = 0;
    const missed: number[][] = [];
    for (const e of [turn, lane]) {
      const n = Math.ceil(web.length[e] * 10);
      for (let j = 0; j <= n; j++) {
        const [x, z, dx, dz] = tracks.pose(e, web.length[e] * j / n, 0, [0, 0, 0, 1]);
        for (const side of [-.735, 0, .735]) {
          const u = x - dz * side, v = z + dx * side, a = u - sheet.i * SHEET, b = v - sheet.j * SHEET;
          const tile = tiles[Math.floor(a / TILE) - 2], scale = RASTER / TILE;
          const kind = tile.kinds[Math.floor(b * scale) * RASTER + Math.floor((a % TILE) * scale)] & 127;
          const foot = ground.kindAt(u - ground.x0, v - ground.z0);
          points++;
          if (kind !== KIND.road || foot !== KIND.road) missed.push([u, v, kind, foot]);
        }
      }
    }
    expect(points).toBeGreaterThan(1300);
    expect(missed.slice(0, 4)).toEqual([]);
  });
});
