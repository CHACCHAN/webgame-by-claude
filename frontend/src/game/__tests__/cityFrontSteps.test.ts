import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { decodeRoads, decodeSheet, PER, SHEET, TILE, type CityIndex } from '../city/format';
import { landmarksOf } from '../city/landmarks';
import { boardsOf } from '../city/signs';
import { withStations } from '../city/stations';
import { AT, KINDS, PUT } from '../city/things/kinds';
import { lifeOf } from '../city/towns';

const pack = 'public/city/shinjuku';
const read = (name: string) => gunzipSync(readFileSync(`${pack}/${name}.bin`));

// Town metres in the street survey. One door and two walls cross tile
// boundaries. Include the neighbours even if the shop belongs elsewhere.
const fronts = [
  [-560.62, 975.85, -499.44, 1009.61],
  [-498.19, 1009.95, -491.56, 1013.52, -487.7, 1027.46, -499.42, 1048.36],
  [-475.96, 1053.35, -467.25, 1037.46, -452.55, 1033.41, -438.49, 1041.45],
];

describe.runIf(existsSync(pack + '/index.json'))('the steps at 新宿三丁目交差点', () => {
  it.each([false, true])('clears all seven display fronts of the earlier tenants’ stock (detail %s)', (finer) => {
    const index: CityIndex = JSON.parse(readFileSync(pack + '/index.json', 'utf8'));
    const life = index.towns.map(t => lifeOf(t.name)), roads = decodeRoads(read('roads'));
    const boards = { ...boardsOf(index), marks: landmarksOf(pack) };
    const blocked = [];
    for (const [name, k] of [['-1_1', 12], ['-2_1', 15], ['-1_2', 0], ['-2_2', 3]] as const) {
      const s = withStations(decodeSheet(read(name)));
      const x = s.i * SHEET + k % PER * TILE, z = s.j * SHEET + Math.floor(k / PER) * TILE;
      const { loose: a } = buildNear(s, k, i => life[i] ?? .3, { tops: null, key: [0, 1, 0], depths: false, finer },
        boards, true, true, finer, finer ? { roads } : undefined)!;
      if (!a?.length) throw Error(`missing street furniture on ${name} / ${k}`);
      for (const line of fronts) for (let j = 2; j < line.length; j += 2) {
        const dx = line[j - 2] - line[j], dz = line[j - 1] - line[j + 1], L = Math.hypot(dx, dz);
        const rx = dx / L, rz = dz / L;
        for (let i = 0; i < a.length; i += PUT) {
          const X = x + a[i + AT.x], Z = z + a[i + AT.z], tx = X - line[j], tz = Z - line[j + 1];
          const u = tx * rx + tz * rz, v = -tx * rz + tz * rx;
          if (u < -2 || u > L + 2 || v < -2 || v > 3.2) continue;
          // Project the whole scaled footprint, not just the centre of the stand.
          const angle = a[i + AT.turn], kind = KINDS[a[i + AT.kind]], scale = a[i + AT.scale] * .5;
          const c = Math.abs(rx * Math.cos(angle) - rz * Math.sin(angle)) * scale;
          const along = Math.abs(rx * Math.sin(angle) + rz * Math.cos(angle)) * scale;
          const h = kind.size[0] * c + kind.size[2] * along, d = kind.size[0] * along + kind.size[2] * c;
          if (u + h > 0 && u - h < L && v + d > 0 && v - d < 1.2) blocked.push([kind.id, X, Z]);
        }
      }
    }
    expect(blocked).toEqual([]);
  }, 15000);
});
