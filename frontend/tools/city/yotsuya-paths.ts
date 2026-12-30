// Traffic pose sampling shared by the two surveys at Yotsuya 4-chome.
// Use street IDs, direction and lane, independent of other joins in town.
import { ok } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeRoads, decodeSheet, type CityIndex } from '../../src/game/city/format';
import crosswalks from '../../src/game/city/people/crosswalks.json';
import { withStations } from '../../src/game/city/stations';
import stops from '../../src/game/city/traffic/busStops.json';
import { cut, levelCrossings } from '../../src/game/city/traffic/crossings';
import { CLOSED, FLEET, NIGHT } from '../../src/game/city/traffic/fleet';
import { rank } from '../../src/game/city/traffic/parking';
import { weave } from '../../src/game/city/traffic/paths';
import { railways } from '../../src/game/city/traffic/rails';
import { Marks, Tracks } from '../../src/game/city/traffic/tracks';

const base = 'public/city/shinjuku', path = (k: string) => base + '/' + k + '.bin';
const index: CityIndex = JSON.parse(readFileSync(base + '/index.json', 'utf8'));
export const read = (name: string) => gunzipSync(readFileSync(path(name)));
const ways = decodeRoads(read('roads'));
rank(ways, NIGHT);
const crossings = levelCrossings(ways, railways(index.tracks, index.lines));
const network = cut(ways, crossings);
const web = weave(network, { closed: CLOSED, crossings, nights: NIGHT, walkers: true, crosswalks, stops });
const marks = new Marks();
for (let i = -1; i <= 2; i++) for (let j = 1; j <= 3; j++) {
  const name = i + '_' + j;
  if (existsSync(path(name))) marks.add(name, withStations(decodeSheet(read(name))));
}
const tracks = new Tracks(web, network, marks);
const streets = (e: number) => web.runs[web.runOf[e]].pieces.map((p) => p.street);
const routes = [15487, 15490, 15494, 15495, 15497, 15498, 15499, 15501, 15503, 15510,
  15511, 15512, 15513, 15514, 15515, 15516, 15518, 15854, 15855];
const name = (e: number) => {
  const r = web.runs[web.runOf[e]];
  return r.pieces.map((p) => p.street + (p.back ? 'b' : '')).join('/') + '#' + web.slotOf[e];
};
const place = (e: number) => e < web.lanes ? name(e) : name(web.from[e]) + '→' + name(web.to[e]);
const touching: number[] = [];
for (let e = 0; e < web.n; e++) {
  const v = e < web.lanes ? streets(e) : [...streets(web.from[e]), ...streets(web.to[e])];
  if (v.some((id) => routes.includes(id))) touching.push(e);
}
const round = (v: number) => +v.toFixed(3);

// Project an oriented rectangle and a segment onto the two vehicle
// axes and the edge normal. The largest separating gap is a lower
// bound on the distance at this pose. A hedge or rail has a radius.
export function segments(pts: number[], radius = 0, closed = !radius) {
  const n = pts.length;
  return Array.from({ length: n / 2 - (closed ? 0 : 1) }, (_, j) => {
    const x = 384 + pts[2 * j] / 100, z = 1280 + pts[2 * j + 1] / 100;
    const dx = 384 + pts[(2 * j + 2) % n] / 100 - x, dz = 1280 + pts[(2 * j + 3) % n] / 100 - z;
    const length = Math.hypot(dx, dz);
    return { x: x + dx / 2, z: z + dz / 2, len: length / 2, ax: dx / length, az: dz / length, radius };
  });
}

interface Survey {
  viewsPath: string;
  routeViews: readonly (readonly [string, string, number])[];
  bodies: ReturnType<typeof segments>[];
  poles: number[][];
  nearby: (x: number, z: number) => boolean;
  names: string;
}

export function verify({ viewsPath, routeViews, bodies, poles, nearby, names }: Survey) {
  const views = JSON.parse(readFileSync(viewsPath, 'utf8'));
  for (const [label, key, part] of routeViews) {
    const matches: number[] = touching.filter((q) => place(q) === key);
    ok(matches.length === 1, key + ' ' + matches.length);
    const e = matches[0];
    const [x, z, dx, dz] = tracks.pose(e, web.length[e] * part, 0, [0, 0, 0, 1]);
    const [, from, to, opts] = views.find(([id]: [string]) => id === label);
    ok(from[1] === 1.3 && to[1] === 1.9 && opts.fov === 52);
    ok(Math.hypot(from[0] - x, from[2] - z, to[0] - x - 45 * dx, to[2] - z - 45 * dz) < .00011, label);
  }
  const entryOf = (tracks as Tracks & { entry?: (e: number, v: number) => number }).entry;
  const minima = FLEET.map(() => Array<number>(bodies.length + poles.length).fill(Infinity));
  let total = 0, runs = 0;
  for (const e of touching) {
    const choices: [number, number][] = [[0, 0]];
    if (e < web.lanes) {
      for (let j = web.lanes; j < web.n; j++) if (web.to[j] === e) {
        const by = web.aside[j], start = entryOf?.call(tracks, j, by) ?? by;
        if (start) for (const l of [9 + 3 * Math.abs(by), 25, 45]) choices.push([start, l]);
      }
    }
    const n = Math.ceil(web.length[e] / .04), prior = total;
    const worst = Array<number>(bodies.length + poles.length).fill(Infinity);
    for (let i = 0; i <= n; i++) for (const [start, L] of choices) {
      const d = web.length[e] * i / n, t = L ? Math.min(1, d / L) : 1;
      if (start && t === 1) continue;
      const shift = start * (1 - t * t * (3 - 2 * t)), slope = L ? -start * 6 * t * (1 - t) / L : 0;
      const [x, z, dx, dz] = tracks.pose(e, d, shift, [0, 0, 0, 1]);
      if (!nearby(x, z)) continue;
      total++;
      const h = Math.hypot(dx - dz * slope, dz + dx * slope), fx = (dx - dz * slope) / h, fz = (dz + dx * slope) / h;
      for (const [j, edges] of bodies.entries()) for (const edge of edges) {
        const { len, ax, az } = edge, a = x - edge.x, b = z - edge.z;
        const c = Math.abs(fx * ax + fz * az), s = Math.abs(fz * ax - fx * az);
        const fore = Math.abs(a * fx + b * fz) - len * c, flank = Math.abs(b * fx - a * fz) - len * s;
        const across = Math.abs(b * ax - a * az);
        for (let k = 0; k < FLEET.length; k++) {
          const l = FLEET[k].length / 2, w = FLEET[k].width / 2;
          const gap = Math.max(fore - l, flank - w, across - l * s - w * c) - edge.radius;
          minima[k][j] = Math.min(minima[k][j], gap);
          worst[j] = Math.min(worst[j], gap);
        }
      }
      for (const [i, [px, pz, r]] of poles.entries()) {
        const a = x - (384 + px / 100), b = z - (1280 + pz / 100), j = bodies.length + i;
        for (let k = 0; k < FLEET.length; k++) {
          const l = FLEET[k].length / 2, w = FLEET[k].width / 2;
          const gap = Math.hypot(Math.max(0, Math.abs(a * fx + b * fz) - l), Math.max(0, Math.abs(b * fx - a * fz) - w)) - r;
          minima[k][j] = Math.min(minima[k][j], gap);
          worst[j] = Math.min(worst[j], gap);
        }
      }
    }
    if (total > prior) {
      runs++;
      console.log(place(e), total - prior, ...worst.map(round));
    }
  }
  console.log({ runs, total, views: routeViews.length, corrected: !!entryOf });
  console.log('vehicle ' + names);
  for (const [k, v] of FLEET.entries()) console.log(v.id, ...minima[k].map(round));
  ok(runs >= 20 && total > 10000 && minima.flat().every((m) => m > .25 && Number.isFinite(m)));
  return { runs, total, minima };
}
