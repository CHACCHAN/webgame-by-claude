import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Track } from '../track/Track';
import { KIRIFURI_LAKESIDE, OBORO_DOWNHILL } from '../track/courseDesign';
import { f1Point, KIRIFURI_F1, KIRIFURI_TOWN } from '../track/kirifuriTown';
import { CALDERA } from '../track/landforms';
import { buildRoadGeometry, SHOULDER } from '../track/roadGeometry';
import { buildTerrain, type TerrainData } from '../track/terrain';
import { gpuBytes } from './gpuBytes';
import { buildTownStreets, townParkingSpaces } from './townStreets';
import { lakesideTown } from './lakesideTown';
import { gardenGrass, gardenGravel, gardens } from './townGardens';
import { townCables, townPoles } from './townWires';
import type { Lamp } from './TrackScenery';
import { COVER_SETS, rootingPoint, SPECIES, TREE_SETS, UNDER_EYE, UNDER_SETS, viewLimiter } from './vegetationPlanting';

const track = new Track(KIRIFURI_LAKESIDE);
let terrain: TerrainData, streets: THREE.Group;
const mesh = (name: string) => streets.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
const down = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
function surface(x: number, z: number) {
  down.ray.origin.set(x, 400, z);
  return down.intersectObject(streets)[0];
}

beforeAll(() => {
  terrain = buildTerrain(track, CALDERA);
  streets = buildTownStreets(track, terrain, 2);
});

describe('Kirifuri streets', () => {
  it('keeps garden planting under the views, away from the hardscape and overhead cables', () => {
    const views = viewLimiter(track, terrain);
    const spans = townCables().flatMap(({ points }) => points.slice(1).map((p, i) => new THREE.Line3(points[i], p)));
    const up = new THREE.Vector3(), closest = new THREE.Vector3();
    const hits: string[] = [];
    for (const ids of [COVER_SETS.touge, TREE_SETS.touge]) {
      const plants = gardens(terrain, ids, views);
      expect(plants.length).toBeGreaterThan(10);
      for (const { x, y, z, species, scale, girth } of plants) {
        const id = ids[species];
        const h = SPECIES[id].tall! * scale;
        const where = `${id}(${x.toFixed(1)}, ${z.toFixed(1)})`;
        expect(y + h, where).toBeLessThanOrEqual(Math.max(views(x, z), y + UNDER_EYE));
        const hit = surface(x, z);
        if (hit) hits.push(`${where} in ${hit.object.name}`);
        // A circle around the shrub cards or the foot of a trunk at both sites.
        const r = (id === 'yabu' ? 1.86 : 0.45) * scale * girth;
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4;
          if (surface(x + r * Math.cos(a), z + r * Math.sin(a))) {
            hits.push(`${where} reaches the paving`);
            break;
          }
        }
        if (h <= 4) continue;
        for (const span of spans) {
          span.closestPointToPoint(up.set(x, y + 0.76 * h, z), true, closest);
          if (Math.abs(closest.y - up.y) < h * 0.25 && Math.hypot(closest.x - x, closest.z - z) < h * 0.2) {
            hits.push(`${where} near a wire`);
            break;
          }
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it('lets the corner by the road grow, but not through the paving', () => {
    const grass = gardenGrass(terrain, UNDER_SETS.touge, viewLimiter(track, terrain));
    expect(grass.length).toBeGreaterThan(120);
    expect(grass.filter(({ x, z }) => surface(x, z)).map(({ x, z }) => `${x.toFixed(1)}, ${z.toFixed(1)}`)).toEqual([]);
  });

  it('seats every post on a real kerb or pavement, clear of the dipped drives', () => {
    const lamps: Lamp[] = [];
    lakesideTown(true, [], lamps, new THREE.Color('orange'), new THREE.Color('white'));
    const feet = [...townPoles.map(({ frame }) => new THREE.Vector3().setFromMatrixPosition(frame)), ...lamps.map((p) => p.position)];
    for (const { x, y, z } of feet) {
      const hit = surface(x, z);
      expect(hit?.object.name, `post at ${x}, ${z}`).toMatch(/concrete/);
      expect(hit.point.y, `post at ${x}, ${z}`).toBeCloseTo(y, 3);
    }
  });

  it('keeps the two sites cullable on both the layered and plain paths', () => {
    expect(buildTownStreets(new Track(OBORO_DOWNHILL), terrain, 2).children).toHaveLength(0);
    const plain = buildTownStreets(track, terrain, 0);
    for (const g of [streets, plain]) {
      expect(g.children.length).toBeLessThanOrEqual(5);
      expect(gpuBytes(g)).toBeLessThan(250000);
      for (const child of g.children) {
        const m = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
        expect(m.material.userData.lampBeam).toBe(1);
        expect(m.receiveShadow).toBe(true);
        const { normal, uv } = m.geometry.attributes;
        expect(normal.normalized).toBe(true);
        expect(normal.array).toBeInstanceOf(Int16Array);
        expect(normal.array.length).toBe(normal.count * 4);
        expect(!!uv).toBe(g === streets);
        if (g === plain) {
          expect(m.geometry.hasAttribute('tint')).toBe(false);
          expect(m.geometry.hasAttribute('pbr')).toBe(false);
        }
        if (!m.name.endsWith('asphalt')) continue;
        const attr = m.geometry.attributes;
        if (g === streets) {
          expect(m.material.userData.vehicleShade).toBe(true);
          const { position, paving } = attr;
          expect(paving.count).toBe(position.count);
          expect(paving.array).toBeInstanceOf(Uint8Array);
          expect(paving.itemSize).toBe(4);
          expect(paving.normalized).toBe(true);
          const paint = new Set<number>();
          for (let i = 0; i < position.count; i++) {
            paint.add(paving.getX(i));
            expect(uv.getX(i)).toBeCloseTo(position.getX(i) + 200, 3);
            expect(uv.getY(i)).toEqual(position.getZ(i));
          }
          expect([...paint].sort()).toEqual([0, 1]);
        } else expect(attr.color.count).toBe(attr.position.count);
      }
    }
  });

  it('drains both sloping entries and shelters the drive under the F1 canopy', () => {
    for (const [name, level] of [['town-asphalt', KIRIFURI_TOWN.level], ['town-f1-asphalt', KIRIFURI_F1.level]] as const) {
      const { position, paving } = mesh(name).geometry.attributes;
      const flat = new Set<string>(), joins: string[] = [];
      const edge = (i: number) => `${position.getX(i)},${position.getZ(i)}`;
      for (let i = 0; i < position.count; i += 4) {
        const y = [0, 1, 2, 3].map(j => position.getY(i + j));
        const ramp = Math.min(...y) < level;
        for (let j = i; j < i + 4; j++) {
          expect(paving.getW(j)).toBe(ramp ? 1 : 0);
          if (ramp || name === 'town-asphalt') expect(paving.getZ(j)).toBe(1);
        }
        if (ramp) joins.push(edge(i + 3) + '/' + edge(i + 2));
        else flat.add(edge(i) + '/' + edge(i + 1));
      }
      expect(joins.length).toBeGreaterThan(1);
      for (const join of joins) expect(flat.has(join), 'joint across the top of the ramp').toBe(true);
    }
    const rainAt = (x: number, z: number) => {
      const hit = surface(...f1Point(x, z));
      expect(hit.object.name).toBe('town-f1-asphalt');
      const { paving } = mesh(hit.object.name).geometry.attributes;
      const { a, b, c } = hit.face!;
      return hit.barycoord!.dot(new THREE.Vector3(paving.getZ(a), paving.getZ(b), paving.getZ(c)));
    };
    expect(rainAt(0, 9)).toBe(0);
    expect(rainAt(0, 12.5)).toBeCloseTo(0.5, 3);
    expect(rainAt(0, 13.5)).toBeCloseTo(1, 3);
    for (const side of [-1, 1]) {
      expect(rainAt(-0.075 + side * 5, 10)).toBeCloseTo(0.5, 3);
      expect(rainAt(side * 6, 10)).toBeCloseTo(1, 3);
    }
  });

  it('joins the kerb returns and keeps a lip at the lowered crossing', () => {
    for (const side of [-1, 1]) {
      const hit = surface(...f1Point(side * 3.5625, 21.24));
      expect(hit?.object.name).toBe('town-f1-concrete');
    }
    const crossing = KIRIFURI_TOWN.hotel.x + 20;
    for (const [x, lip] of [[-140, 0.1], [crossing, 0.015]]) {
      const y = KIRIFURI_TOWN.level + 0.06 + lip;
      expect(surface(x, 1000 - 0.009).point.y).toBeCloseTo(y - 0.006, 3);
      expect(surface(x, 1000 - 0.02).point.y).toBeCloseTo(y, 3);
    }
  });

  it('keeps a gravel shoulder at the town edge and leaves the open mountain unchanged', () => {
    for (const [x, z] of [[-12, 1016], [4, 1004], [508, 812]]) {
      expect(gardenGravel(x, z, 1, 0.5)).toBeGreaterThanOrEqual(0.89);
      expect(gardenGravel(x, z, 1, 12)).toBeLessThan(0.8);
      expect(gardenGravel(x, z, 0, 0.5)).toBe(0);
    }
    expect(gardenGravel(150, 1150, 0.56, 0.5)).toBe(0.56);
  });

  it('matches both ten-metre openings to the rendered shoulder, including half rows', () => {
    const road = buildRoadGeometry(track);
    const pos = road.attributes.position, cols = pos.count / road.userData.lightmapRows;
    for (const { access: { s, side }, level } of [KIRIFURI_TOWN, KIRIFURI_F1]) {
      const row = (k: number) => new THREE.Vector3().fromBufferAttribute(pos, k * cols + (side > 0 ? cols - 2 : 1));
      const asphalt = mesh(side > 0 ? 'town-asphalt' : 'town-f1-asphalt').geometry.attributes.position;
      const edges = Array.from({ length: asphalt.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(asphalt, i))
        .filter(p => p.y < level && Math.abs(p.y - level) < 1);
      for (let i = s - 5; i <= s + 5; i++) {
        const k = i / road.userData.lightmapStep;
        if (i !== s - 5 && i !== s + 5 && !Number.isInteger(k)) continue;
        const target = row(Math.floor(k)).lerp(row(Math.ceil(k)), k % 1);
        expect(edges.some(p => p.distanceTo(target) < 0.0001), 'shoulder at ' + i).toBe(true);
      }
      const q = track.pointAt(s, side * (track.widthAt(s) / 2 + SHOULDER));
      const [x, z] = side > 0 ? KIRIFURI_TOWN.access.via : KIRIFURI_F1.access.from;
      let prev = q.y;
      for (let step = 1; step <= 20; step++) {
        const hit = surface(THREE.MathUtils.lerp(q.x, x, step / 20), THREE.MathUtils.lerp(q.z, z, step / 20));
        expect(hit.object.name).toMatch(/asphalt$/);
        expect(hit.point.y - prev).toBeGreaterThanOrEqual(-0.0001);
        expect(hit.point.y - prev).toBeLessThan(0.04);
        prev = hit.point.y;
      }
      expect(prev).toBeCloseTo(level + 0.06);
    }
  });

  it('has outward normals, unobstructed surfaces and no coincident horizontal paving', () => {
    const layers = new Map<number, THREE.Vector3[][]>();
    // Separating axes of two upward-facing triangles in plan. Shared edges are legal.
    const outside = (a: THREE.Vector3[], b: THREE.Vector3[]) => a.some((p, i) => {
      const q = a[(i + 1) % 3], dx = q.x - p.x, dz = q.z - p.z;
      const tol = -0.00015 * Math.hypot(dx, dz);
      return b.every(r => dx * (r.z - p.z) - dz * (r.x - p.x) >= tol);
    });
    let minDot = 1, clearance = Infinity;
    for (const child of streets.children) {
      const g = mesh(child.name).geometry;
      const { position, normal } = g.attributes, ix = g.index!.array;
      for (let k = 0; k < ix.length; k += 3) {
        const tri = [0, 1, 2].map(i => new THREE.Vector3().fromBufferAttribute(position, ix[k + i]));
        const [a, b, c] = tri, n = THREE.Triangle.getNormal(a, b, c, new THREE.Vector3());
        minDot = Math.min(minDot, n.dot(new THREE.Vector3().fromBufferAttribute(normal, ix[k])));
        if (n.y <= 0.9) continue;
        const steps = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)));
        for (let i = 0; i <= steps; i++) for (let j = 0; i + j <= steps; j++) {
          const p = a.clone().multiplyScalar(1 - (i + j) / steps).addScaledVector(b, i / steps).addScaledVector(c, j / steps);
          clearance = Math.min(clearance, p.y - rootingPoint(terrain.near, p.x, p.z).y);
        }
        if (a.y !== b.y || a.y !== c.y) continue;
        const layer = layers.get(a.y) ?? [];
        if (layer.some(t => !outside(t, tri) && !outside(tri, t))) throw Error(child.name + ' overlap at triangle ' + k / 3);
        layer.push(tri);
        layers.set(a.y, layer);
      }
    }
    expect(minDot).toBeGreaterThan(0.99);
    expect(clearance).toBeGreaterThan(0.01);
  });

  it('continues each service landing to the quay path and grades the house apron away from the wall', () => {
    const { hotel, houses, level } = KIRIFURI_TOWN;
    for (const side of [-1, 1]) {
      for (let offset = 24.08; offset < 25.6; offset += 0.1) {
        const hit = surface(hotel.x + side * offset, hotel.z + 0.8 - side * 3.45);
        expect(hit?.object.name).toBe('town-concrete');
        expect(hit.point.y).toBeCloseTo(level + 0.06, 3);
      }
    }
    for (const h of houses) {
      const at = (x: number) => surface(h.x + x * Math.cos(h.yaw), h.z - x * Math.sin(h.yaw));
      expect(at(-4.6)?.object.name).toBe('town-concrete');
      expect(at(-4.6).point.y).toBeGreaterThan(at(-4.9).point.y);
      expect(at(-4.9).point.y).toBeGreaterThan(level);
    }
  });

  it('leaves the gates, parking drives and the aisle ahead of every car open', () => {
    for (const h of KIRIFURI_TOWN.houses) {
      const x = h.x + 2.425 * Math.cos(h.yaw) + 5.1 * Math.sin(h.yaw);
      for (let z = h.z - 5.5; z > 1005; z -= 0.2) {
        const y = surface(x, z)?.point.y;
        expect(y).toBeLessThanOrEqual(h.y + 0.17);
      }
      if (h.z > 1020) {
        for (const z of [1007, 1008.4, 1012]) expect(surface(h.x + 3, z).point.y).toBeLessThan(h.y + 0.09);
      }
    }
    const { from, via } = KIRIFURI_TOWN.access;
    const approach = new THREE.Vector2(via[0] - from[0], via[1] - from[1]).normalize();
    for (let v = 0; v < 15; v += 0.3) {
      const hit = surface(from[0] + 22.5 * approach.x - v * approach.y, from[1] + 22.5 * approach.y + v * approach.x);
      expect(hit.object.name).toBe('town-asphalt');
    }
    const bays = townParkingSpaces();
    expect(bays.filter(b => b.lot === 'village')).toHaveLength(12);
    expect(bays.filter(b => b.lot === 'f1')).toHaveLength(16);
    for (const { x, y, z, yaw } of bays) {
      for (const d of [0, 2.4, 3, 5]) {
        const hit = surface(x + d * Math.sin(yaw), z + d * Math.cos(yaw));
        expect(hit.object.name).toMatch(/asphalt$/);
        expect(hit.point.y).toBeCloseTo(y);
      }
    }
  });
});
