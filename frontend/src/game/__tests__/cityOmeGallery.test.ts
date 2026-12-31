import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildFar, buildNear, RASTER, rasterOf } from '../city/build';
import { CityPhysics } from '../city/CityPhysics';
import { geometryOf, type CityStream, type Near } from '../city/CityStream';
import { decodeRoads, decodeSheet, KIND, PER, PROP, TILE } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { Solids } from '../city/mesh';
import { addGallery } from '../city/omeGallery';
import { galleryY, gradeGallery, inEastMouth } from '../city/omePassage';
import { fitOmeLamp, omePavement, omeWalks } from '../city/omePlan';
import { THING } from '../city/planting';
import { Ground, Streets } from '../city/people/ground';
import { withStations } from '../city/stations';
import { AT, KINDS, PUT } from '../city/things/kinds';
import { SHINJUKU } from '../city/shinjuku';
import { Track } from '../track/Track';
import { initRapier } from '../vehicle/PhysicsWorld';

const PACK = 'public/city/shinjuku', X = -8 * TILE, Z = 5 * TILE;
const bytes = (name: string) => gunzipSync(readFileSync(`${PACK}/${name}.bin`));
const sheet = () => decodeSheet(bytes('-2_1'));

// Across the two approaches, along the passage and round the short
// wall at the east end to the existing pavement.
function path(t: number) {
  const x = Math.min(-900, -944 + t);
  return [x, 682.14 - (x + 941.99) * 2.04 / 38.73 + Math.max(0, t - 44)];
}

describe.runIf(existsSync(PACK + '/index.json'))('the north passage under 新宿大ガード', () => {
  beforeAll(async () => { await initRapier(); });

  it('leaves the street, pavement, adjacent tile and wheel smoothing intact', () => {
    const s = sheet(), k = PER, { tile, h } = tileOf(s, k);
    const t = tile!, raw = t.borders, kept = structuredClone(raw);
    const passage = omePavement(t, X, Z);
    expect(passage.borders).not.toBe(raw);
    expect(raw).toEqual(kept);
    expect(omePavement(t, X + TILE, Z)).toBe(t);
    // A different tie to the sheet boundary must not open the wall.
    const other = { ...t, borders: raw.filter((b) => !(b.pts[0] === 12800 && b.pts[1] === 4158)) };
    expect(omePavement(other, X, Z).borders).toBe(other.borders);
    for (const flat of [false, true]) {
      const before = flat ? t : { ...t, borders: straightened(raw) };
      const after = flat ? passage : { ...passage, borders: straightened(passage.borders) };
      const mesh = (tile: typeof t) => triangulate(tile, h, flat ? { fine: 14, coarse: 30, flat } : letDown(tile));
      const old = mesh(before), m = mesh(after);
      gradeGallery(m, flat);
      expect(m.lost).toBe(0);
      const seam = (r: typeof m) => {
        const points = new Set<string>();
        for (let i = 0; i < r.tri.length; i++) {
          const p = r.tri[i], k = r.kind[Math.floor(i / 3)];
          if (r.x[p] === TILE * 100) points.add([r.z[p], k, r.y[p] + r.raise(p, k)].join());
        }
        return points;
      };
      expect(seam(m)).toEqual(seam(old));
      if (flat) continue;
      const a = rasterOf(old, h), b = rasterOf(m, h);
      let changed = 0, cut = 0;
      for (let i = 0; i < a.kinds.length; i++) {
        if (a.kinds[i] === b.kinds[i] && a.raise[i] === b.raise[i]) continue;
        const x = X + (i % RASTER + 0.5) * TILE / RASTER, z = Z + (Math.floor(i / RASTER) + 0.5) * TILE / RASTER;
        if ((a.kinds[i] & 127) <= KIND.island || (b.kinds[i] & 127) <= KIND.island ||
            x < -947 || z < 675 || z > 685 ||
            x > -898 && ((b.kinds[i] & 127) !== KIND.tarred || z > 682)) changed++;
        if ((a.kinds[i] & 127) === KIND.void && (b.kinds[i] & 127) === KIND.tiled) cut++;
      }
      expect(changed).toBe(0);
      expect(cut).toBeGreaterThan(500);
    }
  });

  it('has an open sight line at eye level in both directions in the near and distant meshes', () => {
    const s = sheet(), near = buildNear(s, PER, () => 0.3)!;
    // Keep the tile offset used in the actual distant sheet.
    const far = buildFar({ ...s, tiles: s.tiles.map((t, k) => k === PER ? t : null) }, () => 0.3);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const ray = new THREE.Raycaster();
    const at = (t: number, dz: number, h: number, offset: number) => {
      const [x, z] = path(t);
      return new THREE.Vector3(x - X, 32.25 - 0.71 * t / 44 + h, z - Z + offset + dz);
    };
    for (const [offset, parts] of [[0, [near.ground, near.solids, near.little, near.tall]], [TILE, [far.ground, far.solids]]] as const) {
      const meshes = parts.map((p) => new THREE.Mesh(geometryOf(p, new THREE.Vector3()), material));
      let blocked = 0;
      for (const dz of [-0.55, 0, 0.55]) for (const y of [0.62, 1.62, 2.04]) {
        const start = at(0, dz, y, offset), end = at(43, dz, y, offset);
        for (const [p, q] of [[start, end], [end, start]]) {
          ray.set(p, q.clone().sub(p).normalize());
          ray.far = p.distanceTo(q);
          if (ray.intersectObjects(meshes).length) blocked++;
        }
      }
      // At the east end the walk bends onto the pavement. From inside
      // the mouth an adult should see the street beyond the low wall.
      for (const h of [32.92, 33.07, 33.28]) for (const z of [680.07, 680.58, 681.09]) {
        const p = new THREE.Vector3(-906.44 - X, h, 680.12 - Z + offset);
        const q = new THREE.Vector3(-896.05 - X, h, z - Z + offset);
        ray.set(p, q.clone().sub(p).normalize());
        ray.far = p.distanceTo(q);
        if (ray.intersectObjects(meshes).length) blocked++;
      }
      // The joint to the left of this view must not leak sky between
      // the cut bank and the slightly inset face of the abutment.
      for (const y of [31.97, 33.07, 34.9]) for (let i = -7; i <= 7; i++) {
        ray.set(new THREE.Vector3(-906.44 - X, y, 680.12 - Z + offset),
          new THREE.Vector3(1, 0, -0.647 + i / 1000).normalize());
        ray.far = 5;
        if (!ray.intersectObjects(meshes).length) blocked++;
      }
      // West: look across the forecourt at the foot of the cut. The
      // former bank went diagonally through the jamb here.
      for (const x of [-943.64, -943.41, -943.21]) {
        const p = new THREE.Vector3(x - X, 32.97, 682 - Z + offset);
        ray.set(p, new THREE.Vector3(0, 0, -1));
        ray.far = 2.24;
        if (ray.intersectObjects(meshes).length) blocked++;
      }
      for (const m of meshes) m.geometry.dispose();
      expect(blocked).toBe(0);
    }
    material.dispose();
  }, 20000);

  it('seats ten sculptures in the deep apertures and hangs five prints opposite', () => {
    const g = omeWalks(X, Z, omePavement(sheet().tiles[PER]!, X, Z))!.find((w) => w.gallery)!.gallery!;
    const out = { solids: new Solids(), low: new Solids(), stops: [] as number[], glows: [] as number[] };
    addGallery(out, g, false);
    const material = new THREE.MeshBasicMaterial(), ray = new THREE.Raycaster();
    const mesh = (s: Solids) => new THREE.Mesh(geometryOf(s.buffers(), new THREE.Vector3()), material);
    const wall = mesh(out.solids), exhibits = mesh(out.low);
    const [[sw, se], [, ne, nw]] = g;
    for (const [a, b, n] of [[sw, se, 10], [ne, nw, 5]] as const) {
      const dx = a[0] - b[0], dz = a[1] - b[1], l = Math.hypot(dx, dz);
      const right = new THREE.Vector3(dx / l, 0, dz / l), normal = new THREE.Vector3(-dz / l, 0, dx / l);
      const towards = normal.clone().negate();
      for (let j = 0; j < n; j++) {
        const centre = new THREE.Vector3(b[0] - X, 0, b[1] - Z).addScaledVector(right, l * (j + 0.5) / n);
        centre.y = galleryY(centre.x + X);
        const at = (u: number, h: number, m: THREE.Mesh) => {
          const p = centre.clone().add(normal).addScaledVector(right, u);
          p.y += h;
          ray.set(p, towards);
          return ray.intersectObject(m)[0]?.distance ?? Infinity;
        };
        expect(at(0, 1.38, wall)).toBeCloseTo(n === 10 ? 1.85 : 1, 4);
        for (const r of [-1, 1]) {
          expect(at(r * 0.51, 1.38, wall)).toBeCloseTo(1, 4);
          if (n === 10) expect(at(r * 0.44, 1.38, wall)).toBeCloseTo(1.85, 4);
        }
        // Several rays through each opening must meet the exhibit
        // inside it, above the plinth and clear of the frame.
        let hits = 0;
        for (let i = -3; i <= 3; i++) for (let k = 0; k <= 6; k++) {
          const d = at(i * 0.079, 1.04 + k * 0.106, exhibits);
          if (n === 10 ? d > 1 && d < 1.84 : Math.abs(d - 0.923) < 0.0001) hits++;
        }
        expect(hits).toBeGreaterThan(n === 10 ? 3 : 48);
      }
    }
    expect(out.glows.length).toBe(30 * 15);
    wall.geometry.dispose();
    exhibits.geometry.dispose();
    material.dispose();
  });

  it('ties the one relocated lamp to both the rail floor and the return at the east mouth', () => {
    const old = sheet().tiles[PER]!.props;
    const at = old.findIndex(p => p.t === PROP.lamp && p.x === 12474 && p.z === 4285);
    expect(at).toBeGreaterThanOrEqual(0);
    const expected = old.slice();
    expected[at] = { ...old[at], x: 12535, z: 4148 };
    for (const missing of ['nothing', 'rail', 'edge', 'lamp']) {
      const s = sheet(), tile = s.tiles[PER]!;
      if (missing === 'rail') tile.floors = tile.floors.filter(f => f.id !== 149);
      if (missing === 'edge') tile.borders = tile.borders.filter(b => b.pts[0] !== 12800 || b.pts[1] !== 4158);
      if (missing === 'lamp') tile.props[at].a++;
      const before = structuredClone(tile.props);
      fitOmeLamp(s);
      fitOmeLamp(s);
      expect(tile.props).toEqual(missing === 'nothing' ? expected : before);
    }
  });

  it('keeps the full tread around the east return clear of parked bicycles and stands', () => {
    const items = buildNear(withStations(sheet()), PER, () => .3, undefined, undefined, true, true)!.loose!;
    expect(items.length).toBeGreaterThan(0);
    for (let i = 0; i < items.length; i += PUT) {
      // Follow the edge from the end of the rail to the subway stairs.
      // Include the overhang at either end of a parked bicycle.
      const a = items[i + AT.turn], s = Math.sin(a), c = Math.cos(a), scale = items[i + AT.scale] / 2;
      const [w, , l] = KINDS[items[i + AT.kind]].size;
      const dx = scale * (Math.abs(w * c) + Math.abs(l * s)), dz = scale * (Math.abs(w * s) + Math.abs(l * c));
      const x = X + items[i + AT.x], z = Z + items[i + AT.z];
      if (x + dx > -903.25 && x - dx < -896.1) expect(z + dz < 681.89 || z - dz > 683.16, `item at ${x}, ${z}`).toBe(true);
    }
  });

  it('carries pedestrians through both mouths on the ground drawn under their feet', () => {
    const s = withStations(sheet()), data = buildNear(s, PER, () => 0.3, undefined, undefined, true)!;
    const city = new CityPhysics(new Track(SHINJUKU), { land: () => s.y } as unknown as CityStream);
    city.add({ key: 't', x: X, z: Z, sheet: 's', k: PER, data } as unknown as Near);
    const people = new Ground(-2, 1, (i, j) => i === -2 && j === 1 ? s : null, new Streets(decodeRoads(bytes('roads'))));
    const land = new THREE.Mesh(geometryOf(data.ground, new THREE.Vector3()), new THREE.MeshBasicMaterial());
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    let clear = Infinity, rise = 0, gap = 0, holes = 0, previous = NaN, tiled = 0;
    try {
      for (let k = 0; k <= 235; k++) {
        const [x, z] = path(k / 5);
        const y = city.heightAt(x, z);
        const a = x - people.x0, b = z - people.z0;
        clear = Math.min(clear, people.clear(a, b));
        if (city.kindAt(x, z) === KIND.tiled && people.kindAt(a, b) === KIND.tiled) tiled++;
        ray.set(new THREE.Vector3(x - X, 35.65, z - Z), down);
        const hit = ray.intersectObject(land)[0];
        if (y === null || !hit) { holes++; continue; }
        gap = Math.max(gap, Math.abs(hit.point.y - y));
        if (Number.isFinite(previous)) rise = Math.max(rise, Math.abs(y - previous));
        previous = y;
      }
      // Where four walkers used to meet the lamp abreast. The lamp
      // now stands clear of the corner, on top of the bank.
      const x = 125.35, z = 41.48;
      const slot = data.posts.findIndex((v, i, a) => !(i % 4) && Math.hypot(v - x, a[i + 1] - z) < .005);
      expect(slot).toBeGreaterThanOrEqual(0);
      expect(data.posts[slot + 2]).toBeCloseTo(.12);
      expect(data.feet[slot / 4]).toBeGreaterThan(31.92);
      ray.set(new THREE.Vector3(x, 35, z), down);
      const foot = ray.intersectObject(land)[0].point.y;
      expect(Math.abs(foot - data.feet[slot / 4])).toBeLessThan(.04);
      expect(people.clear(X + x - people.x0, Z + z - people.z0)).toBeLessThan(-.11);
      expect(people.clear(-899.26 - people.x0, 682.85 - people.z0)).toBeGreaterThan(.6);
      // A row of azaleas used to hang across the outlet.
      for (let i = 0; i < data.things.length; i += THING)
        expect(inEastMouth(data.things[i + 1], data.things[i + 3])).toBe(false);
      expect(holes).toBe(0);
      expect(tiled).toBeGreaterThan(210);
      expect(rise).toBeLessThan(0.05);
      expect(gap).toBeLessThan(0.035);
      expect(clear).toBeGreaterThan(0.45);
    } finally {
      city.dispose();
      land.geometry.dispose();
      land.material.dispose();
    }
  }, 20000);
});
