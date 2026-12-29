import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { CityPhysics } from '../city/CityPhysics';
import { geometryOf, type CityStream, type Near } from '../city/CityStream';
import { decodeRoads, decodeSheet, FLOOR, KIND, TILE, type Sheet } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { Closed } from '../city/people/closed';
import { Ground, Streets } from '../city/people/ground';
import { LINK, SORT, Ways } from '../city/people/ways';
import { SHINJUKU } from '../city/shinjuku';
import { withStations } from '../city/stations';
import { gradeTsunohazu, hasPassage, openTsunohazu, TSUNO_RAIL } from '../city/tsunohazuPassage';
import { Track } from '../track/Track';
import { initRapier } from '../vehicle/PhysicsWorld';

const bytes = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const survey = () => decodeSheet(bytes('-2_1'));
const centre = (x: number) => 842.12 - (x + 896) * 0.04;

describe('角筈ガード pedestrian passage', () => {
  let sheet: Sheet, city: CityPhysics, people: Ground, closed: Closed, ways: Ways;
  const land: Mesh[] = [];
  const material = new MeshBasicMaterial();
  const place = (i: number) => (i - 8) * TILE;

  beforeAll(async () => {
    await initRapier();
    sheet = withStations(survey());
    const streets = new Streets(decodeRoads(bytes('roads')));
    people = new Ground(-2, 1, (i, j) => i === -2 && j === 1 ? sheet : null, streets);
    ways = new Ways(people, streets);
    city = new CityPhysics(new Track(SHINJUKU), { land: () => sheet.y, heightAt: () => null } as unknown as CityStream);
    for (let i = 0; i < 2; i++) {
      const data = buildNear(sheet, 8 + i, () => .3, undefined, undefined, true, true, true, { roads: streets.roads })!;
      land.push(new Mesh(geometryOf(data.ground, new Vector3()), material));
      city.add({ x: place(i), z: 768, sheet: '-2_1', k: 8 + i, data } as unknown as Near);
    }
    closed = new Closed((x,z) => city.tileAt(x,z), (x,z) => city.heightAt(x,z));
  }, 15000);
  afterAll(() => {
    city?.dispose();
    land.forEach(t => t.geometry.dispose());
    material.dispose();
  });

  it('opens only when the junctions of both abutments, poles and five road fragments agree', () => {
    const raw = survey();
    for (const [tile, ids] of [[8,[76,79,80,95,98,117,118]], [9,[32,36,37,42,43,44,45,85,86,87,88,89]]] as const) {
      for (const n of ids) {
        const b = raw.tiles[tile]!.borders[n];
        for (const a of [b.pts, b.y]) if (a) {
          for (let i = 0; i < a.length; i++) {
            a[i]++;
            openTsunohazu(raw);
            expect(raw.tiles[8]!.floors.length + raw.tiles[9]!.floors.length).toBe(0);
            a[i]--;
          }
        }
      }
    }
    for (const [k, q] of [[8,17], [9,36]]) {
      const a = raw.tiles[k]!.parts[q];
      a.pts[2]++;
      openTsunohazu(raw);
      expect(raw.tiles[8]!.floors.length + raw.tiles[9]!.floors.length).toBe(0);
      a.pts[2]--;
    }
    for (const k of [8,9]) raw.tiles[k]!.borders.reverse();
    openTsunohazu(raw);
    for (const k of [8,9]) {
      const {tile, h} = tileOf(raw,k), t = tile!;
      expect(hasPassage(t)).toBe(true);
      expect(t.floors).toHaveLength(1);
      expect(t.floors[0]).toMatchObject({ t: FLOOR.rail, id: TSUNO_RAIL });
      expect(t.parts).toEqual(sheet.tiles[k]!.parts);
      const near = {...t, borders: straightened(t.borders)};
      expect(triangulate(near,h,letDown(near)).lost).toBe(0);
    }
  });

  it('leaves the terraces of the west station at their old height, near and far', () => {
    const {tile, h} = tileOf(sheet,8);
    for (const far of [false,true]) {
      const t = far ? tile! : {...tile!, borders: straightened(tile!.borders)};
      const m = triangulate(t,h,far ? { fine: 14, coarse: 30, flat: true } : letDown(t));
      const old = m.raise;
      gradeTsunohazu(m,true);
      let changes = 0;
      for (let j = 0; j < m.tri.length; j++) {
        const a = m.tri[j], b = m.tri[j % 3 === 2 ? j - 2 : j + 1], k = m.kind[Math.floor(j / 3)];
        if (m.raise(a,k) === old(a,k)) continue;
        changes++;
        expect(m.x[a]).toBeGreaterThanOrEqual(9690);
        expect(m.z[a]).toBeGreaterThanOrEqual(5179);
        if (k === KIND.tiled) expect(m.x[a]).toBeGreaterThanOrEqual(10795);
        const rise = Math.abs(m.y[a] + m.raise(a,k) - m.y[b] - m.raise(b,k));
        expect(rise).toBeLessThan(8 + .13 * Math.hypot(m.x[a] - m.x[b], m.z[a] - m.z[b]));
      }
      expect(changes).toBeGreaterThan(0);
    }
  });

  it('carries a pair below all the tracks including the tile seam', () => {
    const ray = new Raycaster(), down = new Vector3(0,-1,0);
    let gap = 0, rise = 0, room = Infinity, clear = Infinity, separation = 0;
    for (const d of [-.38, 0, .38]) {
      let previous = NaN;
      for (let j = 0; j <= 232; j++) {
        const x = -919 + j * .25, z = centre(x) + d, i = x < -896 ? 0 : 1;
        const y = city.heightAt(x, z)!;
        const u = x - people.x0, v = z - people.z0;
        clear = Math.min(clear, people.clear(u,v));
        expect(city.kindAt(x,z)).toBe(people.kindAt(u,v));
        ray.set(new Vector3(x - place(i), 36.75, z - 768), down);
        const hit = ray.intersectObject(land[i])[0];
        expect(hit, x + '/' + z).toBeDefined();
        gap = Math.max(gap, Math.abs(hit.point.y - y));
        if (Number.isFinite(previous)) rise = Math.max(rise, Math.abs(y - previous));
        previous = y;
        if (x < -915.75 || x > -866.5) continue;
        expect(closed.at(x,z), x + '/' + z).toBe(false);
        expect(city.kindAt(x,z)).toBe(KIND.tiled);
        expect(city.surface(x,z,y+1.8)).toBe(y);
        const upper = city.surface(x,z,42)!;
        room = Math.min(room, upper - y);
        ray.set(new Vector3(x - place(i), 42, z - 768), down);
        const top = ray.intersectObject(land[i])[0];
        expect(top).toBeDefined();
        separation = Math.max(separation,Math.abs(top.point.y - upper));
      }
    }
    expect(clear).toBeGreaterThan(.35);
    expect(room).toBeGreaterThan(2.24);
    expect(separation).toBeLessThan(.01);
    expect(gap).toBeLessThan(.015);
    expect(rise).toBeLessThan(.035);
  }, 20000);

  it('joins both ends to the kerbs and leaves the passage clear under the catenary', () => {
    const w = ways, g = people;
    const q = w.x.findIndex((x,k) => !w.gap(k) && Math.abs(x + g.x0 + 896) < .6 && Math.abs(w.z[k] + g.z0 - 842.12) < .1);
    expect(q).toBeGreaterThanOrEqual(0);
    const r = w.ring[q], a = w.at[r], b = w.at[r+1]-1;
    expect(b-a).toBeGreaterThan(48);
    const links = w.links.filter(l => w.ring[l.g] === r || w.ring[l.h] === r);
    expect(links.map(l => [l.kind,l.g,l.out])).toEqual([[LINK.end,a,-1],[LINK.end,b,1]]);
    for (const l of links) {
      expect(w.gap(l.h)).toBe(false);
      // A link to an isolated pair of kerb samples is no way out.
      // Remove the passage and walk the network from each landing.
      const reached = new Set([l.h]);
      for (const h of reached) {
        const heads = (w.linked.get(h) ?? []).map(q => w.links[q >> 1][q & 1 ? 'g' : 'h']);
        for (const n of [w.prev[h], w.next[h], ...heads]) {
          if (n >= 0 && w.ring[n] !== r && !w.gap(n)) reached.add(n);
        }
      }
      expect([...reached].some(h => w.z[h] + g.z0 < 780)).toBe(true);
    }
    for (let i = a; i <= b; i++) {
      expect(w.sort[i]).toBe(SORT.pavement);
      expect(w.twin[i]).toBe(-1);
      expect(g.inUse(w.x[i],w.z[i])).toBe(false);
      expect(g.clear(w.x[i],w.z[i])).toBeGreaterThan(.5);
    }
  });
});
