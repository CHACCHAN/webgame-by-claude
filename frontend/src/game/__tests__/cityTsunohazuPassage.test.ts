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
import { SIGHT_BYTES } from '../city/light';
import { LAMP } from '../city/street';
import { gradeTsunohazu, hasPassage, marker, openTsunohazu, railings, SOFFIT, TSUNO_RAIL } from '../city/tsunohazuPassage';
import { INDOORS } from '../city/tunnels';
import { Track } from '../track/Track';
import { initRapier } from '../vehicle/PhysicsWorld';

const bytes = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const survey = () => decodeSheet(bytes('-2_1'));
const centre = (x: number) => 842.12 - (x + 896) * 0.04;

describe('角筈ガード pedestrian passage', () => {
  let sheet: Sheet, city: CityPhysics, people: Ground, closed: Closed, ways: Ways;
  const land: Mesh[] = [], solids: Mesh[] = [];
  const built: NonNullable<ReturnType<typeof buildNear>>[] = [];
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
      built.push(data);
      land.push(new Mesh(geometryOf(data.ground, new Vector3()), material));
      solids.push(new Mesh(geometryOf(data.solids, new Vector3()), material));
      city.add({ x: place(i), z: 768, sheet: '-2_1', k: 8 + i, data } as unknown as Near);
    }
    closed = new Closed((x,z) => city.tileAt(x,z), (x,z) => city.heightAt(x,z));
  }, 15000);
  afterAll(() => {
    city?.dispose();
    [...land,...solids].forEach(t => t.geometry.dispose());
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

  it('keeps a continuous soffit, visible luminaires and a single finish on each triangle', () => {
    const ray = new Raycaster(), up = new Vector3(0,1,0);
    for (let i = 0; i < 2; i++) {
      const { lamps, sights, ground } = built[i];
      let lit = 0;
      for (let k = 0; k < lamps.length; k += LAMP) {
        if (lamps[k+3] !== INDOORS) continue;
        const start = k/LAMP*SIGHT_BYTES;
        expect(sights.subarray(start,start+SIGHT_BYTES).some(Boolean)).toBe(true);
        lit++;
      }
      expect(lit).toBe(i ? 6 : 4);
      const { index, attributes: { area } } = ground;
      let split = 0;
      for (let k = 0; k < index!.length; k += 3) {
        const kind = (j: number) => area.array[index![j]*4];
        if (kind(k) !== kind(k+1) || kind(k) !== kind(k+2)) split++;
      }
      expect(split).toBe(0);
      for (let j = 0; j < 24; j++) {
        const x = i ? -895.996+1.264*j : -896.004-.862*j, z = centre(x);
        ray.set(new Vector3(x-place(i),36,z-768),up);
        const hit = ray.intersectObject(solids[i])[0];
        expect(hit?.point.y).toBeCloseTo(37.11,2);
        expect(hit.point.y-city.heightAt(x,z)!).toBeGreaterThan(2);
      }
    }
  });

  it('shelters the walk from rain up to both mouths and leaves the approaches open', () => {
    // As in Rain, all four signed distances must agree.
    const covered = (x: number,z: number) => {
      const i = x < -896 ? 0 : 1, a = built[i].roofs;
      for (let j = 0; j < a.length; j += 9) {
        if (a[j+8] !== SOFFIT && a[j+8] !== 37.154) continue;
        const sides = [0,2,4,6].map(k => {
          const m = j+(k+2)%8, u = a[j+k], v = a[j+k+1];
          return (a[m]-u)*(z-768-v)-(a[m+1]-v)*(x-place(i)-u);
        });
        if (Math.min(...sides) >= 0 || Math.max(...sides) <= 0) return true;
      }
      return false;
    };
    for (const offset of [-.92,0,.92]) {
      for (let j = 0; j <= 246; j++) {
        const x = -916+j*.2;
        expect(covered(x,centre(x)+offset)).toBe(true);
      }
      expect(covered(-916.4,842.93+offset)).toBe(true);
      expect(covered(-917.7,842.93+offset)).toBe(false);
      expect(covered(-865,841+offset)).toBe(false);
    }
  });

  it('locates the 12 landmarks measured by tsunohazu-passage-fit in the built east entrance', () => {
    const vertex = (m: 'solids'|'little',x: number,y: number,z: number,tolerance: number) => {
      const p = built[1][m].attributes.position.array;
      let error = Infinity;
      for (let i = 0; i < p.length; i += 3) {
        if (Math.abs(p[i]-896-x) > tolerance) continue;
        error = Math.min(error,Math.hypot(p[i]-896-x,p[i+1]-y,p[i+2]+768-z));
      }
      expect(error).toBeLessThan(tolerance);
    };
    const base = 35.56103;
    for (const z of [838.16,837.44]) {
      for (const h of [2.985,1.282]) vertex('solids',-859.542,base+h,z,.001);
    }
    for (const z of [838.113,837.487]) vertex('solids',-859.62,base+.063,z,.001);
    // The trim extends 24 mm beyond the beam. The 54 mm post is
    // measured at its centreline, the shoe at the paving.
    for (const y of [37.527,37.127]) {
      vertex('little',-865.09,y,842.63,.033);
      vertex('little',-866.48,y,839.08,.033);
    }
    vertex('little',-859.28,36.655,838.61,.039);
    vertex('little',-859.28,35.62,838.61,.088);
  });

  it('shows the turn in the retaining wall and the west entrance from the ramp', () => {
    const eye = new Vector3(103.167,37.449,60.659);
    const ray = new Raycaster();
    const little = new Mesh(geometryOf(built[0].little,new Vector3()),material);
    const shot = (a: Vector3,b: Vector3) => {
      ray.set(a,b.clone().sub(a).normalize());
      return ray.intersectObjects([land[0],solids[0],little],false)[0]?.point;
    };
    try {
      const foot = shot(eye,new Vector3(eye.x,34,eye.z));
      expect(eye.y-foot.y).toBeCloseTo(1.63,1);
      for (const y of [35.1398,38.394,39.35]) {
        const p = new Vector3(106.73,y,71.8);
        expect(shot(eye,p)?.distanceTo(p)).toBeLessThan(.105);
      }
      // Through the aperture to the back screen, below the canopy.
      expect(shot(eye,new Vector3(106.3,35.812,76.6))?.z).toBeGreaterThan(76.5);
      for (let j=0;j<10;j++) {
        const p = new Vector3(106.88,36,72.8+.37*j);
        const y = shot(p,new Vector3(p.x,38,p.z)).y;
        expect(y).toBeGreaterThan(37.1);
        expect(y).toBeLessThan(37.16);
        expect(y-city.heightAt(p.x-1024,p.z+768)!).toBeGreaterThan(2);
      }
    } finally {
      little.geometry.dispose();
    }
  });

  it('uses the same two railings and sign in both walking maps', () => {
    const samples = railings.map(([x,z,u,v]) => [(x+u)*.5,(z+v)*.5]);
    for (const [x,z] of [...samples,[marker.x,marker.z]]) {
      expect(closed.at(x-896,z+768)).toBe(true);
      expect(people.clear(x-896-people.x0,z+768-people.z0)).toBeLessThan(.01);
    }
  });

  it('seats the heel of the seam mast above the soffit and leaves no asphalt patch on the west approach', () => {
    const positions = built[1].tall.attributes.position.array;
    let heel = Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      if (Math.hypot(positions[i]-.75,positions[i+2]-75.14) < .54) heel = Math.min(heel,positions[i+1]);
    }
    expect(heel).toBeGreaterThan(SOFFIT);
    expect(heel).toBeLessThanOrEqual(37.29);
    const ray = new Raycaster(), down = new Vector3(0,-1,0);
    for (let z = 60; z <= 71; z++) {
      ray.set(new Vector3(101.45+(z-60)*.295,38,z),down);
      const q = ray.intersectObject(land[0])[0].face!.a * 4;
      const area = built[0].ground.attributes.area.array;
      expect(area[q]).toBe(KIND.pavement);
      expect(area[q+1]).toBe(0);
    }
  });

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
