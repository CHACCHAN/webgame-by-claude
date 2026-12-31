import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildNear, latticeAt } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeRoads, decodeSheet, KIND, PROP, SHEET } from '../city/format';
import { Solids, STUFF } from '../city/mesh';
import { Ground, Streets } from '../city/people/ground';
import { addSignRing } from '../city/signRing';
import { fitSignRing, RING } from '../city/signRingPlan';
import { withStations } from '../city/stations';
import { TOWN } from '../city/traffic/fleet';
import { RULE, weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const root = 'public/city/shinjuku', bytes = (name: string) => gunzipSync(readFileSync(`${root}/${name}.bin`));
const raw = () => decodeSheet(bytes('-3_1'));
const sites = [{ k: 8, x: -1536 }, { k: 9, x: -1408 }], z = 768;

function crossing() {
  const sheet = withStations(raw());
  const halves = sites.map(({ k, x }) => {
    const tile = sheet.tiles[k]!, near = buildNear(sheet, k, () => 0.3)!;
    const mesh = new THREE.Mesh(geometryOf(near.tall, new THREE.Vector3()), new THREE.MeshBasicMaterial());
    mesh.position.set(x, 0, z);
    mesh.updateMatrixWorld(true);
    return { k, x, tile, near, mesh };
  });
  return { sheet, halves };
}

describe.runIf(existsSync(root + '/index.json'))('新宿警察署裏', () => {
  it('replaces only the six arms and four lamps, leaving the other props their seeds and the eight pedestrian signals their places', () => {
    const original = raw(), sheet = withStations(raw());
    let removed = 0, masts = 0, walk = 0;
    for (const { k } of sites) {
      const before = original.tiles[k]!.props, after = sheet.tiles[k]!.props;
      for (const [slot, prop] of before.entries()) {
        const changed = after.find((q) => q.slot === slot);
        if (!changed) {
          expect(prop.t).toBe(PROP.signal);
          expect(prop.p >> 4).toBe(RING.controller);
          removed++;
        } else if (changed.ring) {
          expect(prop.t).toBe(PROP.lamp);
          masts++;
        } else {
          expect(changed).toEqual({ ...prop, slot });
          if (prop.t === PROP.walkSignal && prop.p >> 4 === RING.controller) walk++;
        }
      }
    }
    expect([removed, masts, walk]).toEqual([6, 4, 8]);
    for (const { k } of sites) {
      const other = raw(), tie = other.tiles[k]!.props.find((p) => p.t === PROP.signal)!;
      tie.p++;
      const before = JSON.stringify(other.tiles.map((t) => t?.props));
      fitSignRing(other);
      expect(JSON.stringify(other.tiles.map((t) => t?.props))).toBe(before);
    }
  });

  it('leaves both ends of both arcs at the tile seam when one side falls back to the distant mesh', () => {
    const { halves } = crossing();
    const cuts = halves.flatMap(({ tile, near, x }) => {
      const far = new Solids();
      addSignRing(far, tile, x, z, () => 39);
      return [near.tall, far.buffers()].map((b) => {
        const p = b.attributes.position.array, cut = new Set<string>();
        for (let i = 0; i < p.length; i += 3) {
          if (Math.abs(x + p[i] + 1408) < 0.0001 && p[i + 1] > RING.bottom - 0.01 && p[i + 1] < RING.top + 0.01)
            cut.add([p[i + 1], p[i + 2]].join(','));
        }
        return [...cut].sort();
      });
    });
    expect(cuts[0]).toHaveLength(16);
    for (const cut of cuts.slice(1)) expect(cut).toEqual(cuts[0]);
    // Look up from the road into the soffit and the two edges at the seam.
    const meshes = halves.map((p) => p.mesh);
    for (let i = 0; i < 120; i++) {
      const a = i * Math.PI / 60;
      const eye = new THREE.Vector3(RING.x + 27 * Math.cos(a), 40, RING.z + 27 * Math.sin(a));
      const hit = new THREE.Raycaster(eye, new THREE.Vector3(0, 1, 0), 0, 6).intersectObjects(meshes)[0];
      expect(hit?.point.y).toBeGreaterThan(RING.bottom - 0.06);
      expect(hit?.point.y).toBeLessThan(RING.bottom + 0.01);
    }
  });

  it('keeps feet on the pavement, with matching obstacles in the pedestrian and wheel surveys', () => {
    const { sheet, halves } = crossing();
    const people = new Ground(-3, 1, (i, j) => i === -3 && j === 1 ? sheet : null, new Streets(decodeRoads(bytes('roads'))));
    let lamps = 0;
    for (const { x, tile, near: { posts, feet, kinds, lamps: lights } } of halves) {
      const bases = tile.props.filter((p) => p.ring);
      expect(bases).toHaveLength(2);
      for (const p of bases) {
        const u = p.x / 100, v = p.z / 100, i = posts.findIndex((_, i) => i % 4 === 0 && Math.hypot(posts[i] - u, posts[i + 1] - v) < 0.001);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(posts[i + 2]).toBeCloseTo(RING.foot, 5);
        expect(posts[i + 3] + feet[i / 4]).toBeCloseTo(RING.mastTop, 4);
        expect(Math.hypot(x + u - RING.x, z + v - RING.z)).toBeCloseTo(RING.radius + 0.14, 2);
        expect(people.clear(x + u - people.x0, z + v - people.z0)).toBeCloseTo(-RING.foot, 4);
        for (const a of [-0.7, 0, 0.7]) for (const b of [-0.7, 0, 0.7])
          expect(kinds[Math.floor((v + b) * 2) * 256 + Math.floor((u + a) * 2)] & 127).toBe(KIND.pavement);
      }
      for (let i = 0; i < lights.length; i += 6) {
        if (Math.abs(lights[i + 1] - (RING.bottom - 0.06)) > 0.001) continue;
        expect(Math.hypot(x + lights[i] - RING.x, z + lights[i + 2] - RING.z)).toBeCloseTo(RING.radius, 4);
        expect(lights[i + 5]).toBeGreaterThan(4.5);
        lamps++;
      }
    }
    expect(lamps).toBe(16);
  });

  it('shows a complete green, amber and red set on the correct channel to every lane, including the unmarked north arm', () => {
    const { sheet, halves } = crossing(), roads = decodeRoads(bytes('roads'));
    const web = weave(roads), marks = new Marks();
    marks.add('-3_1', sheet);
    const tracks = new Tracks(web, roads, marks), meshes = halves.map((h) => h.mesh);
    // Read the controller and the colour back as the street shader does.
    const lenses = halves.flatMap(({ x, near: { tall } }) => {
      const { position, normal, look } = tall.attributes;
      const list: { phase: number; which: number; p: THREE.Vector3; n: THREE.Vector3 }[] = [];
      for (let i = 0; i < look.array.length; i += 4) {
        const a = look.array, high = a[i + 1] >> 4, which = a[i + 2] >> 5;
        if (a[i + 3] !== STUFF.signal || a[i] + 256 * (high >> 1) !== RING.controller || which > 2) continue;
        if ((a[i + 1] & 15) !== 1 || (a[i + 2] & 31) !== 1) continue;
        const p = new THREE.Vector3(x, 0, z);
        for (let j = 0; j < 4; j++) p.addScaledVector(new THREE.Vector3().fromArray(position.array, i / 4 * 3 + j * 3), 0.25);
        list.push({ phase: high & 1, which, p, n: new THREE.Vector3().fromArray(normal.array, i).normalize() });
      }
      return list;
    });
    expect(lenses).toHaveLength(36);
    for (const phase of [0, 1]) for (const which of [0, 1, 2])
      expect(lenses.filter((v) => v.phase === phase && v.which === which)).toHaveLength(6);
    const arrivals = web.runs.filter((r) => r.signal === RING.controller);
    expect(arrivals).toHaveLength(4);
    const paths = new Set<number>();
    for (const r of arrivals) {
      expect(r.rule).toBe(RULE.signal);
      for (let j = 0; j < r.lanes; j++) {
        const id = r.first + j;
        paths.add(id);
        for (const back of [0, 24]) {
          const [x, z, dx, dz] = tracks.pose(id, web.length[id] - back, 0, [0, 0, 0, 1]);
          const eye = new THREE.Vector3(x, 1.35 + latticeAt(sheet.y, x - sheet.i * SHEET, z - sheet.j * SHEET), z);
          const visible = new Set<number>();
          for (const { p, n, phase, which } of lenses) {
            const aim = p.clone().sub(eye), length = aim.length();
            aim.normalize();
            if (aim.x * dx + aim.z * dz < 0.9 || aim.dot(n) > -0.95) continue;
            const ray = new THREE.Raycaster(eye, aim, 0, length + 0.02);
            const first = ray.intersectObjects(meshes)[0]?.distance;
            if (first === undefined || Math.abs(first - length) > 0.001) continue;
            expect(phase, `lane ${id} at ${back} m`).toBe(r.phase);
            visible.add(which);
          }
          expect(visible, `lane ${id} at ${back} m`).toEqual(new Set([0, 1, 2]));
        }
      }
    }
    expect(paths.size).toBe(10);

    // Sweep the bus around each turn. Its closest point to a support
    // is the projection clamped to its rectangular outline.
    const bases = halves.flatMap(({ x, tile }) => tile.props.filter((p) => p.ring).map((p) => [x + p.x / 100, z + p.z / 100]));
    const bus = TOWN.find((b) => b.id === 'bus')!;
    for (let i = web.lanes; i < web.n; i++) if (paths.has(web.from[i])) {
      paths.add(i);
      paths.add(web.to[i]);
    }
    let count = 0, gap = Infinity, headroom = Infinity;
    for (const id of paths) {
      const length = web.length[id], steps = Math.ceil(length / 0.2);
      for (let j = 0; j <= steps; j++) {
        const [x, z, dx, dz] = tracks.pose(id, length * j / steps, 0, [0, 0, 0, 1]);
        const radius = Math.hypot(x - RING.x, z - RING.z);
        if (Math.abs(radius - RING.radius) > 7) continue;
        count++;
        for (const [u, v] of bases) {
          const l = Math.abs((u - x) * dx + (v - z) * dz), w = Math.abs((u - x) * dz - (v - z) * dx);
          gap = Math.min(gap, Math.hypot(Math.max(0, l - bus.length / 2), Math.max(0, w - bus.width / 2)) - RING.foot);
        }
        headroom = Math.min(headroom, RING.bottom - 0.052 - latticeAt(sheet.y, x - sheet.i * SHEET, z - sheet.j * SHEET));
      }
    }
    expect(count).toBeGreaterThan(800);
    expect(gap).toBeGreaterThan(0.75);
    expect(headroom).toBeGreaterThan(4.5);
  });
});
