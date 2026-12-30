import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Track } from '../track/Track';
import { BAY } from '../track/landforms';
import { gpuBytes } from './gpuBytes';
import { FENCE, layBridges, layRoadside, Roadside, Shape, studStations } from './roadside';
import { loadRoadsideModels, roadsidePart } from './roadsideModels';
import { METAL } from './structureMaterials';

// Only the transport is mocked. Decode the shipped meshopt files and use the game's material names and UVs.
beforeAll(async () => {
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
    const file = new URL(`../../../public${url}`, import.meta.url);
    return this.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
  });
  try {
    await loadRoadsideModels();
  } finally {
    load.mockRestore();
  }
});

function stretch() {
  const track = new Track({
    id: 'roadside', start: { x: 0, y: 0, z: 0, heading: 0 }, baseWidth: 9, sectors: 1,
    segs: [{ len: 144, g: -0.07 }], startS: 5, runoff: 5,
  });
  const grid = { nx: 2, nz: 2, cell: 200, x0: -10, z0: 0, heights: new Float32Array(4).fill(-20) };
  return new Roadside(track, { near: grid, far: grid, landform: BAY, heightAt: (x) => x > 0 ? 10 : -10, roadDistAt: Math.abs },
    { detail: 2, shadows: true, ground: new THREE.MeshBasicMaterial(), cover: () => [0, 0] });
}

describe('mountain roadside', () => {
  it('joins the drain lip to the asphalt without leaving a six millimetre slot', () => {
    const rs = stretch();
    const valley = new Uint8Array(rs.track.count);
    layRoadside(rs, { left: { valley }, right: { valley } });
    const drain = new THREE.Mesh(rs.cast.geometry()!, new THREE.MeshBasicMaterial());
    for (const side of [-1, 1]) {
      const p = rs.at(57.6, side, 0.07, 0.1);
      const hits = new THREE.Raycaster(p, new THREE.Vector3(0, -1, 0), 0, 0.25).intersectObject(drain);
      expect(hits[0]?.distance).toBeCloseTo(0.097, 4);
    }
  });

  it('keeps a widening at an odd join on the same chord as the road', () => {
    const rs = stretch();
    rs.track.width[59] += 0.04;
    const valley = new Uint8Array(rs.track.count).fill(1, 59);
    layRoadside(rs, { left: { valley }, right: { valley } });
    const group = new THREE.Group();
    rs.finish(group);
    for (const side of [-1, 1]) {
      const p = rs.at(58, side, 0, 0).lerp(rs.at(60, side, 0, 0), 0.5);
      for (const material of ['cast', 'verge']) {
        const geo = (group.getObjectByName('roadside-' + material) as THREE.Mesh).geometry;
        const pos = geo.attributes.position;
        let closest = Infinity;
        for (let i = 0; i < pos.count; i++) closest = Math.min(closest, new THREE.Vector3().fromBufferAttribute(pos, i).distanceTo(p));
        expect(closest).toBeLessThan(1e-5);
      }
    }
  });

  it('keeps a metric projection and outward shading normals on every triangle, including caps and bars', () => {
    for (const id of ['guardrail', 'guardrail_dent', 'guardrail_end', 'delineator', 'gutter_grate', 'rockfall_fence', 'rockfall_fence_end'] as const) {
      const part = roadsidePart(id)!;
      expect(part?.size, id).toBeGreaterThan(0);
      for (const [name, g] of part) {
        expect(name in METAL || ['reflector', 'net', 'brace'].includes(name), name).toBe(true);
        const { position, uv, normal } = g.attributes;
        const at = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
        const st = (i: number) => new THREE.Vector2(uv.getX(i), uv.getY(i));
        const ix = g.index!.array;
        let minProjection = 1, minDot = 1;
        for (let k = 0; k < ix.length; k += 3) {
          const a = ix[k], b = ix[k + 1], c = ix[k + 2];
          const face = at(b).sub(at(a)).cross(at(c).sub(at(a)));
          const area = Math.abs(st(b).sub(st(a)).cross(st(c).sub(st(a))));
          minProjection = Math.min(minProjection, area / face.length());
          face.normalize();
          for (const i of [a, b, c]) minDot = Math.min(minDot, face.dot(new THREE.Vector3().fromBufferAttribute(normal, i)));
        }
        // (a rail's painted steel gets coordinates of its own along the road: `SPAN`)
        if (!(name === 'galvanised' && id.startsWith('guardrail'))) expect(minProjection, id + '/' + name).toBeGreaterThanOrEqual(1 / Math.sqrt(3) - 1e-5);
        expect(minDot, id + '/' + name).toBeGreaterThan(0);
      }
    }
  });

  it('returns the open drain to grade where the shoulder changes sides', () => {
    const rs = stretch();
    const valley = new Uint8Array(rs.track.count).fill(1);
    valley.fill(0, 21, 50);
    layRoadside(rs, { left: { valley }, right: { valley } });
    const concrete = new THREE.Mesh(rs.cast.geometry()!, new THREE.MeshBasicMaterial());
    for (const side of [-1, 1]) for (const [s, dir] of [[21, -1], [50, 1]]) {
      const p = rs.at(s, side, 0.38, -0.14);
      const d = rs.track.getFwd(s).multiplyScalar(dir);
      const hit = new THREE.Raycaster(p.clone().addScaledVector(d, -0.4), d, 0, 0.8).intersectObject(concrete);
      expect(hit[0]?.distance).toBeCloseTo(0.4, 4);
    }
  });

  it('mates both ends of every span to the terminal and keeps its fasteners behind the barrier', () => {
    const edge = (id: 'guardrail' | 'guardrail_dent' | 'guardrail_end', z: number) => {
      const p = roadsidePart(id)!.get('galvanised')!.attributes.position;
      return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i))
        .filter((v) => Math.abs(v.z - z) < 0.0005).map((v) => v.setZ(0));
    };
    const end = edge('guardrail_end', 0);
    expect(end.length).toBeGreaterThan(10);
    for (const id of ['guardrail', 'guardrail_dent'] as const) {
      for (const z of [0, 4]) {
        const span = edge(id, z);
        for (const v of end) expect(span.some((u) => u.distanceTo(v) < 0.0005)).toBe(true);
      }
      for (const g of roadsidePart(id)!.values()) {
        g.computeBoundingBox();
        expect(g.boundingBox!.min.x + 0.13).toBeGreaterThan(0);
      }
    }
  });

  it('is the standard rail Gr-C-4E: beam, post and joint where the drawing has them', () => {
    const p = roadsidePart('guardrail')!.get('galvanised')!.attributes.position;
    const all = Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i));
    const between = (axis: 'x' | 'y' | 'z', of: THREE.Vector3[]) => [Math.min(...of.map((v) => v[axis])), Math.max(...of.map((v) => v[axis]))];
    // the beam a metre from the post: 350 high round 600, 50 deep
    const beam = all.filter((v) => Math.abs(v.z - 1) < 0.001), [low, high] = between('y', beam), [front, back] = between('x', beam);
    expect(low).toBeCloseTo(0.425, 2), expect(high).toBeCloseTo(0.775, 2), expect(back - front).toBeCloseTo(0.05, 2);
    // the post in the middle of the length: 114.3 across, its face 83 behind the beam's, its cap under the beam's upper edge
    const post = all.filter((v) => Math.abs(v.z - 2) < 0.06 && v.x > front + 0.08), [left, right] = between('z', post);
    expect(right - left).toBeCloseTo(0.1143, 2), expect(between('x', post)[0] - front).toBeCloseTo(0.083, 2);
    expect(between('y', post)[1]).toBeCloseTo(0.716, 2);
  });

  it('is the maker\'s rockfall fence RF-7: rolled posts let into the wall, a spacer half way, the ropes where the game draws them', () => {
    const all = (id: 'rockfall_fence' | 'rockfall_fence_end', name: string) => {
      const p = roadsidePart(id)!.get(name)!.attributes.position;
      return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i));
    };
    const box = (points: THREE.Vector3[]) => new THREE.Box3().setFromPoints(points);
    const size = new THREE.Vector3(), near = (want: number[], b: THREE.Box3) => b.getSize(size).toArray().forEach((v, i) => expect(v).toBeCloseTo(want[i], 2));
    // H-200 x 100, its flange to the road, 2 m over the wall; H-175 x 175 at the end
    const post = box(all('rockfall_fence', 'brown').filter((v) => Math.abs(v.z - 1.5) < 0.2)), last = box(all('rockfall_fence_end', 'brown').filter((v) => Math.abs(v.z - 1.5) < 0.09 && Math.abs(v.x) < 0.0876));
    near([0.2, 2.3, 0.1], post), near([0.175, 2.3, 0.175], last);
    expect(post.max.y).toBeCloseTo(2, 3), expect(last.max.y).toBeCloseTo(2, 3);
    // the flat bars are cut in the middle by the joint of two bays: 65 wide together, just before the ropes, 40 mm past the first and the last
    for (const [id, z] of [['rockfall_fence', 0], ['rockfall_fence', 3], ['rockfall_fence_end', 0]] as const) {
      const bar = box(all(id, 'brown').filter((v) => Math.abs(v.z - z) < 0.05));
      expect(bar.max.z - bar.min.z).toBeCloseTo(0.0325, 3), expect(bar.max.x).toBeCloseTo(FENCE.behind - FENCE.thick / 2, 3);
      expect(bar.min.y).toBeCloseTo(FENCE.first - 0.04, 3), expect(bar.max.y).toBeCloseTo(FENCE.first + (FENCE.ropes - 1) * FENCE.pitch + 0.04, 3);
    }
    // seven fittings at the end, each about its rope
    const bare = all('rockfall_fence_end', 'bare');
    for (let k = 0; k < FENCE.ropes; k++) {
      const at = box(bare.filter((v) => v.z > 1 && v.z < 1.2 && Math.abs(v.y - FENCE.first - k * FENCE.pitch) < 0.1));
      expect((at.min.y + at.max.y) / 2).toBeCloseTo(FENCE.first + k * FENCE.pitch, 2);
    }
    expect(roadsidePart('rockfall_fence')!.get('net')!.boundingBox ?? box(all('rockfall_fence', 'net'))).toMatchObject({ min: { x: expect.closeTo(FENCE.net, 3) } });
  });

  it('stretches a fence\'s ropes from end post to end post, never further than its bays allow, over one kind of wall into the next', () => {
    const rs = stretch();
    layRoadside(rs, { left: { valley: new Uint8Array(rs.track.count) }, right: { valley: new Uint8Array(rs.track.count).fill(1) } });
    const ropes = rs.ropes.filter((r) => r.radius === FENCE.thick / 2 && r.points.length % 2 && r.points.length > 6), half = FENCE.bay / 2;
    expect(ropes.length).toBeGreaterThan(0), expect(ropes.length % FENCE.ropes).toBe(0);
    for (const { points, facing } of ropes) {
      expect(facing!.dot(rs.track.getRight(70))).toBeGreaterThan(0.99);
      for (let i = 1; i < points.length; i++) expect(Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)).toBeCloseTo(half, 1);
    }
  });

  it('laps the beams in the direction of the traffic on both sides of the road, one post every four metres', () => {
    const rs = stretch();
    const valley = new Uint8Array(rs.track.count).fill(1);
    layRoadside(rs, { left: { valley }, right: { valley } });
    const steel = new THREE.Mesh(rs.steel(60).near.geometry()!, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const depth = (s: number, side: number, h: number, from = -0.2) =>
      new THREE.Raycaster(rs.at(s, side, from, h), rs.track.getRight(Math.round(s)).multiplyScalar(side), 0, 0.5).intersectObject(steel)[0]?.distance;
    for (const side of [-1, 1]) {
      const stands = (s: number) => depth(s, side, 0.3) !== undefined;
      let first = 40;
      while (!stands(first)) first += 0.03;
      const posts = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => first + 0.04 + 4 * k);
      for (const s of posts) expect([s - 0.12, s, s + 0.12, s + 2].map(stands)).toEqual([false, true, false, false]);
      // over the joint two sheets lie one on the other: what comes along the road goes from the upper sheet down to the lower one
      const way = side < 0 ? 1 : -1;
      for (const at of posts) {
        const before = depth(at + way * 0.06, side, 0.7)!, after = depth(at + way * 0.21, side, 0.7)!;
        expect(after - before).toBeGreaterThan(0.0015), expect(after - before).toBeLessThan(0.005);
      }
    }
  });

  it('closes the face and coping of a cut at both runouts', () => {
    const rs = stretch();
    const valley = new Uint8Array(rs.track.count).fill(1);
    valley.fill(0, 21, 80);
    layRoadside(rs, { left: { valley }, right: { valley } });
    const concrete = new THREE.Mesh(rs.cast.geometry()!, new THREE.MeshBasicMaterial());
    for (const [s, dir] of [[21, 1], [79, -1]]) for (const h of [0.15, 0.36, 0.45]) {
      const p = rs.at(s, -1, 1.18, h);
      const d = rs.track.getFwd(s).multiplyScalar(dir);
      const hit = new THREE.Raycaster(p.clone().addScaledVector(d, -0.4), d, 0, 0.8).intersectObject(concrete);
      expect(hit[0]?.distance).toBeCloseTo(0.4, 4);
    }
  });

  it('carries the adjoining soil all the way to the rear of the last coping', () => {
    const rs = stretch();
    vi.spyOn(rs.terrain, 'heightAt').mockImplementation((x, z) => x > 0 && z > 35 && z < 85 ? 1 : -30);
    const valley = new Uint8Array(rs.track.count);
    layRoadside(rs, { left: { valley }, right: { valley } });
    const group = new THREE.Group();
    rs.finish(group);
    const pos = (group.getObjectByName('roadside-verge') as THREE.Mesh).geometry.attributes.position;
    const ends: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i);
      if (p.distanceTo(rs.at(Math.round(p.z), -1, 1.34, 0.46)) < 1e-4) ends.push(p.z);
    }
    expect(new Set(ends).size).toBe(2);
    expect(ends).toHaveLength(4);
  });

  it('keeps both 10 cm lenses front-facing under either reflection of the module', () => {
    const rs = stretch();
    for (const side of [-1, 1]) for (const dz of [-1, 1] as const) {
      const lens = new Shape('lens').lens(rs.at(10, side, 0.43, 0.985), 0.1, 0.1, new THREE.Vector3(0, 0, 1));
      rs.bake(roadsidePart('delineator')!, (name) => name === 'reflector' ? lens : null, 10, side, dz, 0.43);
      const g = lens.geometry()!;
      g.computeBoundingBox();
      const box = g.boundingBox!;
      expect(box.max.x - box.min.x).toBeCloseTo(0.1, 3);
      expect(box.getCenter(new THREE.Vector3()).y).toBeCloseTo(0.985 - 0.7, 3);
      const ix = g.index!.array;
      const p = (i: number) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i);
      const directions = new Set<number>();
      for (let k = 0; k < ix.length; k += 3) {
        const a = p(ix[k]), b = p(ix[k + 1]), c = p(ix[k + 2]);
        const z = g.attributes.normal.getZ(ix[k]);
        expect(b.sub(a).cross(c.sub(a)).z * z).toBeGreaterThan(0);
        directions.add(z);
      }
      expect(directions).toEqual(new Set([-1, 1]));
    }
  });

  it('separates a reflector and a chevron after the lamp moves the board by a metre', () => {
    const rs = stretch(), bake = vi.spyOn(rs, 'bake');
    // Three chevrons on the right at 51, 61, 71. A lamp moves the middle one to 60.
    rs.track.curvature.fill(1 / 30, 46, 76);
    const valley = new Uint8Array(rs.track.count).fill(1);
    layRoadside(rs, { left: { valley }, right: { valley } }, [{ s: 61, side: 1, position: rs.at(61, 1, 0.6, 0) }]);
    const at = bake.mock.calls.filter(([part]) => part === roadsidePart('delineator')).map(([, , s, side]) => [s, side]);
    expect(at).toContainEqual([59.2, 1]);
    expect(at).not.toContainEqual([60, 1]);
    expect(at).toContainEqual([60, -1]);
  });

  it('keeps the posts and grates on their run, clear of a light on the same side', () => {
    const rs = stretch(), bake = vi.spyOn(rs, 'bake'), box = vi.spyOn(rs, 'box');
    const sides = { left: { valley: new Uint8Array(rs.track.count) }, right: { valley: new Uint8Array(rs.track.count).fill(1) } };
    const bases = [[32, -1], [60, 1], [100, -1]].map(([s, side]) => ({ s, side, position: rs.at(s, side, 0.6, 0) }));
    layRoadside(rs, sides, bases);
    const stations = (id: 'gutter_grate' | 'delineator', side: number) => bake.mock.calls
      .filter(([part, , , edge]) => part === roadsidePart(id) && edge === side)
      .map(([, , s]) => s);
    expect(stations('delineator', 1)).toEqual([20, 40, 59.2, 80, 100, 120, 140]);
    expect(stations('delineator', -1)).toEqual([60, 99.2, 140]);
    expect(stations('gutter_grate', -1)).toEqual([30, 55, 79, 103, 127]);
    const marker = box.mock.calls.find(([, , , side, , , lo, hi]) => side === -1 && lo === -0.1 && hi === 0.42)!;
    expect((marker[1] + marker[2]) / 2).toBeCloseTo(100.8);
  });

  it('meets the asphalt and both verges at the bridge joint', () => {
    const rs = stretch();
    rs.track.zone.fill('bridge', 23, 81);
    layBridges(rs, rs.terrain);
    layRoadside(rs, { left: { valley: new Uint8Array(rs.track.count) }, right: { valley: new Uint8Array(rs.track.count).fill(1) } });
    const group = new THREE.Group();
    rs.finish(group);
    const meshes = ['formed', 'cast', 'verge'].map(name => group.getObjectByName('roadside-' + name)!);
    const height = (s: number, side: number, out: number) => {
      const ray = new THREE.Raycaster(rs.at(s, side, out, 0.15), new THREE.Vector3(0, -1, 0), 0, 0.3);
      return 0.15 - ray.intersectObjects(meshes)[0]?.distance;
    };
    for (const side of [-1, 1]) {
      expect(height(43.5, side, 0.015)).toBeCloseTo(0.015 * 0.28 / 0.09, 4);
      expect(height(80.7, side, side > 0 ? 0.1 : 0.71)).toBeCloseTo(side > 0 ? -0.005 : 0.012, 4);
    }
  });

  it('batches a full stretch of rail, slope anchors, fence and drains into one near and one far steel mesh', () => {
    const rs = stretch(), group = new THREE.Group();
    layRoadside(rs, { left: { valley: new Uint8Array(rs.track.count) }, right: { valley: new Uint8Array(rs.track.count).fill(1) } });
    const { update } = rs.finish(group);
    const steel = group.children.filter((m) => m.name.startsWith('roadside-steel-')) as THREE.Mesh[];
    expect(steel).toHaveLength(2);
    expect(steel[0].material).toBe(steel[1].material);
    for (const mesh of steel) {
      const { tint, pbr } = mesh.geometry.attributes;
      expect(tint.normalized && pbr.normalized).toBe(true);
      expect(tint.array.byteLength + pbr.array.byteLength).toBe(8 * tint.count);
    }
    // The two weathering coordinates are road station and height.
    // Follow the actual hit across the folded faces on either LOD.
    const checker = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    for (const { geometry } of steel) {
      const surface = new THREE.Mesh(geometry, checker);
      const { tint, pbr } = geometry.attributes;
      for (const s of [45.3, 49.3, 76.23, 104.49]) for (const h of [0.49, 0.6, 0.71]) {
        const ray = new THREE.Raycaster(rs.at(s, 1, -0.35, h), rs.track.getRight(Math.round(s)), 0, 0.9);
        const hit = ray.intersectObject(surface)[0];
        const { a, b, c } = hit.face!;
        expect(pbr.getX(a)).toBeCloseTo(METAL.galvanised[3], 4);
        expect(hit.uv!.x).toBeCloseTo(s, 3);
        const heights = new THREE.Vector3(tint.getW(a), tint.getW(b), tint.getW(c));
        // (each post stands up to 12 mm higher or lower than drawn: the weathering goes with the beam, not with the road)
        expect(Math.abs(heights.dot(hit.barycoord!) - h)).toBeLessThan(0.013);
      }
    }
    update(rs.track.pointAt(70));
    expect(steel.filter((m) => m.visible).map((m) => m.name)).toEqual(['roadside-steel-0']);
    update(new THREE.Vector3(0, 0, 1000));
    expect(steel.filter((m) => m.visible).map((m) => m.name)).toEqual(['roadside-steel-far-0']);
    // (a length of the rail as the standard drawing has it, six bolts a joint: 850 vertices, 20 kB more than the one before it;
    // a bay of the fence with its spacer and its nuts 3 kB more)
    expect(gpuBytes(group)).toBeLessThan(2_900_000);
  });
});

describe('roadside attribute storage', () => {
  it.each(['metal', 'lens'] as const)('keeps all %s attributes aligned through growth, without spare capacity', (kind) => {
    const p = new THREE.Vector3(), n = new THREE.Vector3(0, 1, 0);
    const shape = new Shape(kind).use([1, 0, 0.5]).lens(p.set(1, 2, 3), 0.25, 0.5, n);
    const count = 12345;
    for (let i = 0; i < count; i++) shape.idx.push(shape.vertex(p.set(i, -i, i + 1), n, i, 0, 0.5));
    const { attributes: a } = shape.geometry()!;
    for (const attr of Object.values(a)) {
      expect(attr.count).toBe(count);
      expect(attr.array.buffer.byteLength).toBe(attr.array.byteLength);
    }
    expect(a.position.getX(count - 1)).toBe(count - 1);
    expect(a.uv.getX(count - 1)).toBe(count - 1);
    if (kind === 'metal') {
      expect(a.tint.array).toBeInstanceOf(Uint8Array);
      expect(a.pbr.array).toBeInstanceOf(Uint16Array);
      expect(a.tint.getW(count - 1)).toBeCloseTo(0.5);
      expect(a.pbr.getY(count - 1)).toBeCloseTo(0.5);
    } else {
      expect(a.lensAt.getZ(count - 1)).toBe(3);
      expect(a.lensSize.getX(count - 1)).toBe(0.25);
    }
  });

  it('studs the centre line of the bends only', () => {
    const track = new Track({
      id: 'studs', start: { x: 0, y: 0, z: 0, heading: 0 }, baseWidth: 9, sectors: 1,
      segs: [{ len: 120, g: 0 }, { r: 30, deg: 110, g: 0 }, { len: 120, g: 0 }], startS: 5, runoff: 5,
    });
    const at = studStations(track), bend = Array.from(track.curvature, (c, i) => (Math.abs(c) > 1 / 75 ? i : -1)).filter((i) => i >= 0);
    expect(at.length).toBeGreaterThan(3);
    for (const s of at) expect(s).toBeGreaterThanOrEqual(bend[0]), expect(s).toBeLessThanOrEqual(bend.at(-1)!);
  });

  it('sticks arrows of tape on the rails outside a hairpin, proud of the beam and nowhere else', () => {
    const track = new Track({
      id: 'tape', start: { x: 0, y: 0, z: 0, heading: 0 }, baseWidth: 9, sectors: 1,
      segs: [{ len: 80, g: 0 }, { r: 26, deg: 170, g: 0 }, { len: 80, g: 0 }], startS: 5, runoff: 5,
    });
    const grid = { nx: 2, nz: 2, cell: 400, x0: -200, z0: -100, heights: new Float32Array(4).fill(-20) };
    const lay = (detail: number) => {
      const rs = new Roadside(track, { near: grid, far: grid, landform: BAY, heightAt: () => -10, roadDistAt: Math.abs },
        { detail, shadows: true, ground: new THREE.MeshBasicMaterial(), cover: () => [0, 0] });
      const valley = new Uint8Array(track.count).fill(1);
      layRoadside(rs, { left: { valley }, right: { valley } });
      return rs;
    };
    expect(lay(2).tape.count).toBe(0);
    const rs = lay(3), geo = rs.tape.geometry()!, pos = geo.attributes.position;
    const bend = Array.from(track.curvature, (c, i) => (Math.abs(c) > 1 / 40 ? i : -1)).filter((i) => i >= 0);
    const outside = track.curvature[bend[bend.length >> 1]] > 0 ? 1 : -1;
    const tape = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), p = new THREE.Vector3(), way = new THREE.Vector3();
    let shown = 0;
    for (let s = bend[0]; s < bend.at(-1)!; s += 0.05) for (const h of [0.5, 0.6, 0.7]) {
      rs.at(s, outside, 0, h, p);
      way.subVectors(rs.at(s, outside, 1, h), p).normalize();
      const ray = new THREE.Raycaster(p.clone(), way, 0, 1), hit = ray.intersectObject(tape)[0];
      if (!hit) continue;
      shown++;
      const beam = ray.intersectObject(new THREE.Mesh(rs.steel(Math.floor(s)).near.geometry()!, tape.material))[0];
      if (beam) expect(beam.distance - hit.distance).toBeGreaterThan(0.001), expect(beam.distance - hit.distance).toBeLessThan(0.012);
    }
    expect(shown).toBeGreaterThan(60);
    for (let i = 0; i < pos.count; i += 7) {
      p.fromBufferAttribute(pos, i);
      let near = Infinity, side = 0;
      for (const s of bend) {
        const d = p.clone().sub(track.getPos(s));
        if (d.lengthSq() < near) near = d.lengthSq(), side = Math.sign(d.dot(track.getRight(s)));
      }
      if (near < 100) expect(side).toBe(outside);
    }
  });
});
