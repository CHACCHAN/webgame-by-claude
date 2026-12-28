// Inspect the public survey in city metres before placing the south entrance.
// From frontend: bun tools/city/south-survey.ts > /path/to/survey.json
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeRoads, decodeSheet, PER, SHEET, TILE } from '../../src/game/city/format';
import { latticeAt } from '../../src/game/city/build';

const dir = 'public/city/shinjuku';
const read = (name: string) => gunzipSync(readFileSync(dir + '/' + name + '.bin'));
const sheet = decodeSheet(read('-2_2')), roads = decodeRoads(read('roads'));
const buildings = [], fixtures = [];
const round = (x: number) => Math.round(x * 100) / 100;
const low = -1030, high = -732, north = 1120, south = 1315;
const inside = (x: number, z: number) => x >= low && x <= high && z >= north && z <= south;
for (let k = 0; k < sheet.tiles.length; k++) {
  const tile = sheet.tiles[k];
  if (!tile) continue;
  const x = sheet.i * SHEET + k % PER * TILE, z = sheet.j * SHEET + Math.floor(k / PER) * TILE;
  const ring = (pts: number[]) => pts.map((v, n) => round((n % 2 ? z : x) + v / 100));
  for (const [i, b] of tile.buildings.entries()) {
    const outline = ring(b.ring);
    if (!outline.some((v, j) => !(j % 2) && inside(v, outline[j + 1]))) continue;
    const walls = b.walls.map((wall, j) => {
      const a = outline[2 * j], c = outline[2 * j + 1], d = outline[(2 * j + 2) % outline.length], e = outline[(2 * j + 3) % outline.length];
      return { j, a, c, d, e, length: round(Math.hypot(d - a, e - c)), ...wall };
    });
    buildings.push({ key: k + '-' + i, x, z, base: b.base / 10, height: b.height / 10, build: b.build, use: b.use, storeys: b.storeys, walls,
      roofs: b.roofs.map((r) => ({ ring: ring(r.ring), y: r.y.map((v) => (v + b.base) / 10) })) });
  }
  const here = (a: number, b: number) => inside(x + a / 100, z + b / 100);
  const pos = <T extends { x: number; z: number }>(p: T) => ({ ...p, x: round(x + p.x / 100), z: round(z + p.z / 100) });
  fixtures.push({ k, x, z, lines: tile.lines.filter((p) => p.level).map((p) => ({ ...p, pts: ring(p.pts) })),
    bars: tile.bars.filter((b) => here(b.x, b.z)).map(pos), props: tile.props.filter((b) => here(b.x, b.z)).map(pos),
    floors: tile.floors.map(({ id, t, borders, lines }) => ({ id, t, edges: borders.map((b) => ring(b.pts)),
      kinds: borders.map((b) => [b.left, b.right]), lines: lines.map((p) => ({ ...p, pts: ring(p.pts) })) })) });
}
const streets = roads.streets.flatMap((s, i) => {
  if (roads.names[s.name] !== '甲州街道') return [];
  const line = Array.from({ length: s.line.length / 2 }, (_, j) => [s.line[2 * j] / 10, s.line[2 * j + 1] / 10]);
  if (!line.some(([x, z]) => inside(x, z))) return [];
  return [{ i, level: s.level, holds: s.holds, lanes: [s.fwd, s.back], widths: [s.l, s.r, s.pl, s.pr].map((v) => v / 10), heights: s.y.map((v) => v / 100),
    line: line.map(([x, z]) => [x, z, round(latticeAt(sheet.y, x - sheet.i * SHEET, z - sheet.j * SHEET))]) }];
});
console.log(JSON.stringify({ buildings, fixtures, streets }));
