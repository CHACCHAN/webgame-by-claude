import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Track } from '../track/Track';
import { COURSES } from '../track/courses';
import { findCorners } from '../track/corners';
import { SHOULDER, classifySides } from '../track/roadGeometry';
import { buildTerrain } from '../track/terrain';
import { retroOf } from './retroreflect';
import { lampFootings, layBridges, layRoadside, layRocksheds, Roadside, Shape } from './roadside';
import { buildTougeStructures, vendingSite } from './tougeStructures';
import { LED, placeLamps, SODIUM } from './TrackScenery';

const passes = [
  ['oboro-downhill', 34, 'Oboro Pass'],
  ['kirifuri-lakeside', 26, 'Kirifuri Pass'],
  ['tenrou-skyline', 35, 'Tenrou Skyline'],
] as const;

function scene(id: typeof passes[number][0], detail = 2, survey = false) {
  const labels: string[] = [];
  const ctx = new Proxy({
    fillText: (text: string) => labels.push(text),
    measureText: (text: string) => ({ width: text.length * 16 }),
  }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const course = COURSES[id], track = new Track(course.design);
  const grid = { nx: 2, nz: 2, cell: 200, x0: -10, z0: 0, heights: new Float32Array(4) };
  const y = track.pointAt(0).y;
  const terrain = survey ? buildTerrain(track, course.landform)
    : { near: grid, far: grid, landform: course.landform, heightAt: () => y, roadDistAt: Math.abs };
  const sides = classifySides(track, terrain);
  const rs = new Roadside(track, terrain, { detail, shadows: !!detail, ground: new THREE.MeshBasicMaterial(), cover: () => [0, 0] });
  const bases = placeLamps(track, sides, [
    ...layRocksheds(rs, sides, []).map(l => ({ ...l, color: SODIUM })),
    ...layBridges(rs, terrain).map(l => ({ ...l, color: LED })),
  ]);
  const night: THREE.MeshStandardMaterial[] = [];
  const built = buildTougeStructures(track, terrain, sides, night, {
    courseId: id, board: { name: course.name, roman: course.nameEn }, shadows: !!detail, detail, roadSigns: true, bases,
  });
  const part = (name: string) => built.group.getObjectByName('touge-structures-' + name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  return { ...built, labels, night, track, terrain, sides, bases, rs, signs: part('signs'), solid: part('solid'), metal: part('metal') };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('pass structures', () => {
  it.each(passes)('keeps the existing signs and separates return, emission and bronze on %s', (id, count, name) => {
    const { group, night, signs, metal, solid, labels, track } = scene(id);
    expect(labels).toContain(name);
    expect(labels).toContain('40');
    expect(labels).toContain('標高 ' + Math.round(track.pointAt(18).y) + 'm');
    const mat = signs.material;
    expect(mat.map!.image).toMatchObject({ width: 1024, height: 1536 });
    expect(mat.transparent).toBe(false);
    expect(mat.emissiveMap).toBeNull();
    expect(night).toContain(mat);
    expect(retroOf(mat)?.kind).toBe('sheet');
    expect(retroOf(mat)?.share).toBeTruthy();
    expect(retroOf(metal.material)).toBeUndefined();
    expect(retroOf(solid.material)).toBeUndefined();
    const { response, uv, uv1 } = signs.geometry.attributes;
    let sheet = 0, lit = 0, cast = 0;
    for (let i = 0; i < response.count; i++) {
      const x = response.getX(i), y = response.getY(i), z = response.getZ(i);
      expect(x + y + z).toBeLessThanOrEqual(1);
      expect(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1).toBe(true);
      expect(uv1.getY(i) > 0).toBe(!!y);
      sheet += x;
      lit += y;
      if (z) cast++;
    }
    const sock = id === 'tenrou-skyline';
    // The two round 40 signs, the bend signs and the four pier boards. No return from the pass name.
    expect(sheet).toBe(2 * 32 + (count - 3) * 4 + (sock ? 0 : 16));
    expect(lit).toBe(5 * 4); // both sides of both banners and the one LED board
    expect(cast).toBe(sock ? 0 : 3 * 4);
    let meshes = 0, triangles = 0;
    group.traverse(o => {
      if (o instanceof THREE.Mesh) {
        meshes++;
        triangles += o.geometry.index!.count / 3;
      }
    });
    expect(meshes).toBe(sock ? 5 : 4);
    expect(triangles).toBeLessThan(6600);
  });

  it.each(passes)('presents the sheeting to the approach and the closed steel back to the reverse view on %s', (id) => {
    const { track, signs, metal } = scene(id);
    const c = findCorners(track, 40)[0];
    const n = Math.min(7, Math.max(2, Math.round((c.end - c.start) / 10)));
    const i = Math.round(c.start + (c.end - c.start) / (2 * n));
    const centre = track.pointAt(i, c.dir * (track.width[i] / 2 + SHOULDER + 0.5));
    centre.y += 1.2;
    const normal = new THREE.Vector3().fromBufferAttribute(signs.geometry.attributes.normal, 0);
    expect(normal.dot(track.pointAt(i - 20).sub(centre).normalize())).toBeGreaterThan(0.95);
    centre.y -= 0.25; // clear of the post brackets
    centre.add(new THREE.Vector3(normal.z, 0, -normal.x).multiplyScalar(0.1));
    const front = new THREE.Raycaster(centre.clone().addScaledVector(normal, 0.25), normal.clone().negate(), 0, 0.4);
    expect(front.intersectObject(signs)[0].distance).toBeCloseTo(0.25, 3);
    const back = new THREE.Raycaster(centre.clone().addScaledVector(normal, -0.25), normal, 0, 0.4);
    expect(back.intersectObject(signs)).toHaveLength(0);
    expect(back.intersectObject(metal)[0].distance).toBeCloseTo(0.25 - 0.018, 3);
  });

  it('ties the mountain jamb into the shed wall without closing the valley side', () => {
    for (const id of ['oboro-downhill', 'kirifuri-lakeside'] as const) {
      const { track, sides, solid } = scene(id);
      const [start, end] = track.zoneRanges('rockshed')[0];
      const a = start + 20, b = end - 10;
      const mountain = sides.right.valley[Math.round((a + b) / 2)] ? -1 : 1;
      for (const [s, dir] of [[a, 1], [b, -1]]) for (const side of [-1, 1]) {
        const p = track.pointAt(s, side * (track.width[s] / 2 + SHOULDER + 0.82));
        p.y += 3.2;
        const d = track.getFwd(s).setY(0).normalize().multiplyScalar(dir);
        const hits = new THREE.Raycaster(p.addScaledVector(d, -1), d, 0, 2).intersectObject(solid);
        expect(hits.length > 0).toBe(side === mountain);
      }
    }
  });

  it('seats both bridge plates ahead of the parapet rail on the approach', () => {
    for (const id of ['oboro-downhill', 'kirifuri-lakeside'] as const) {
      const { signs, track, rs } = scene(id);
      const rail = new THREE.Mesh(rs.steelwork.geometry()!, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      const start = track.zoneRanges('bridge')[0][0];
      const { position, response } = signs.geometry.attributes;
      let plates = 0;
      for (let i = 0; i < position.count; i++) {
        if (!response.getZ(i)) continue;
        const p = new THREE.Vector3().fromBufferAttribute(position, i);
        if (p.distanceTo(track.pointAt(start)) > 8) continue;
        expect(p.sub(track.pointAt(start)).dot(track.getFwd(start))).toBeLessThan(0);
        plates++;
      }
      expect(plates).toBe(8);
      for (const side of [-1, 1]) {
        const p = track.pointAt(start, side * (track.width[start] / 2 + SHOULDER + 0.22));
        p.y += 1.16;
        const dir = track.getFwd(start).setY(0).normalize();
        const ray = new THREE.Raycaster(p.addScaledVector(dir, -3), dir, 0, 4);
        expect(ray.intersectObjects([rail, signs])[0].object).toBe(signs);
      }
    }
  });

  it('bears the level lamp feet on fill, across drains and inside the parapet', () => {
    const { bases, rs, track, metal, terrain, sides } = scene('oboro-downhill', 2, true);
    const pads = new Shape();
    lampFootings(pads, track, sides, bases, true);
    const solid = new THREE.Mesh(pads.geometry()!, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const up = new THREE.Vector3(0, 1, 0);
    const rail = new THREE.Mesh(rs.steelwork.geometry()!, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    for (const s of [1784, 1798, 1812, 2534, 2580]) {
      const { position: p, side } = bases.find(b => b.s === s)!;
      const out = p.clone().sub(track.getPos(s)).setY(0).normalize(), along = out.clone().cross(up);
      const heights = (x: number, z: number) => {
        const q = p.clone().addScaledVector(out, x).addScaledVector(along, z).addScaledVector(up, 1.5);
        return new THREE.Raycaster(q, up.clone().negate(), 0, 2).intersectObject(solid).map(h => h.point.y - p.y);
      };
      for (const x of [-0.298, 0.298]) for (const z of [-0.298, 0.298]) {
        expect(heights(x, z)[0]).toBeGreaterThanOrEqual(0);
      }
      if (s === 1784 || s === 1798) {
        expect(heights(-0.50, 0)[0]).toBeCloseTo(0.003, 4); // inner lip
        const grade = track.pointAt(s, side * (track.width[s] / 2 + SHOULDER + 0.6)).y;
        expect(p.y + heights(-0.21, 0).at(-1)! - grade).toBeCloseTo(-0.137, 4); // slab underside
      }
      if (s === 2534) {
        const q = p.clone().addScaledVector(up, 1.16).addScaledVector(out, -0.6);
        expect(new THREE.Raycaster(q, out, 0, 1).intersectObject(rail)).toHaveLength(0);
        expect(heights(0, 0)[0]).toBeGreaterThan(1.2);
      }
      if (s === 2580) {
        // At the far rim the underside slopes back onto the deck before
        // the bottom of the foundation. No open box over the gorge.
        expect(heights(0.28, 0).at(-1)).toBeCloseTo(-0.085, 2);
      }
    }
    const { centre, top, yaw } = vendingSite(track, terrain, sides);
    for (const x of [-2.05, 2.05]) {
      const q = new THREE.Vector3(x, 0, -0.34).applyAxisAngle(up, yaw).add(centre).setY(top - 0.1);
      const foot = new THREE.Raycaster(q, up, 0, 0.2).intersectObject(metal)[0];
      expect(foot.point.y - top).toBeCloseTo(-0.01, 4);
    }
  });

  it.each(passes)('leaves the way from the road to the three drinks machines open on %s', (id) => {
    const { track, terrain, sides, rs } = scene(id, 2, true);
    layRoadside(rs, sides);
    const group = new THREE.Group();
    rs.finish(group);
    group.updateMatrixWorld(true);
    const { i, side } = vendingSite(track, terrain, sides);
    const barred = (s: number, h: number) => {
      const p = rs.at(s, side, -0.5, h), q = rs.at(s, side, 0.4, h);
      return new THREE.Raycaster(p, q.clone().sub(p).normalize(), 0, 0.9).intersectObject(group, true).length > 0;
    };
    for (let k = 0; k < 3; k++) for (const x of [-0.5, 0, 0.5]) for (const h of [0.45, 0.6, 0.75]) expect(barred(i + k * 1.3 + x, h), `machine ${k}, ${x} m, ${h} m`).toBe(false);
    // the ridge has a rail on both sides: it goes on past the shelter
    if (id === 'tenrou-skyline') expect([0.6, 0.65, 0.7].some((h) => barred(24, h))).toBe(true);
  });

  it.each(passes)('keeps the foot clear of both gutter lips on the uphill side in %s', (id) => {
    const { track, bases } = scene(id);
    let tested = 0;
    for (const { s, side, position } of bases) {
      if (track.zone[s] === 'bridge') continue;
      const edge = track.width[s] / 2 + SHOULDER;
      for (const along of [-0.4, 0.4]) for (const out of [0.14, 0.64]) {
        const lip = track.pointAt(s + along, side * (edge + out)).y + 0.012;
        // Preserve the chamfer above the high lip and keep it low at the opposite corner.
        expect(position.y - lip).toBeGreaterThan(0.018);
        expect(position.y - lip).toBeLessThan(0.29);
      }
      tested++;
    }
    expect(tested).toBeGreaterThan(10);
  });

  it.each(passes)('leaves space for the pole sharing the finish tower footing on %s', (id) => {
    const { bases, track, metal } = scene(id);
    const s = Math.round(track.finishS);
    const { position } = bases.find(b => b.s === s && b.side > 0)!;
    const dir = track.getRight(s).setY(0).normalize();
    const footing = track.pointAt(s, track.width[s] / 2 + SHOULDER + 0.9);
    for (let k = 1; k <= 4; k++) {
      const p = position.clone().addScaledVector(dir, -0.11).setY(footing.y + 0.65 + 1.4 * k);
      expect(new THREE.Raycaster(p, dir, 0, 0.22).intersectObject(metal)).toHaveLength(0);
    }
  });

  it('reaches the asphalt skirt under the signs on the plain verge without moving a face', () => {
    const { track, sides, metal, signs } = scene('tenrou-skyline', 0);
    expect(signs.geometry.attributes.position.array).toEqual(scene('tenrou-skyline', 2).signs.geometry.attributes.position.array);
    const s = 100;
    const offset = sides.left.valley[s] ? 0 : -0.21;
    const yaw = track.heading[s] + Math.PI;
    const p = track.pointAt(s, -(track.width[s] / 2 + SHOULDER + 0.5));
    p.add(new THREE.Vector3(offset, -1, -0.089).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    const hit = new THREE.Raycaster(p, new THREE.Vector3(0, 1, 0), 0, 0.25).intersectObject(metal);
    expect(hit[0]?.distance).toBeCloseTo(0.1, 3);
  });

  it('uses metric UVs for formed concrete and steel, with a plain path at low quality', () => {
    const { metal, solid } = scene('oboro-downhill');
    expect(metal.geometry.attributes.tint.array).toBeInstanceOf(Uint8Array);
    expect(metal.geometry.attributes.pbr.array).toBeInstanceOf(Uint16Array);
    for (const { geometry: g } of [metal, solid]) {
      const { position, uv, normal } = g.attributes;
      const p = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
      const t = (i: number) => new THREE.Vector2(uv.getX(i), uv.getY(i));
      const ix = g.index!.array;
      let min = 1, max = 1, dot = 1;
      for (let k = 0; k < ix.length; k += 3) {
        const a = ix[k], b = ix[k + 1], c = ix[k + 2];
        const face = p(b).sub(p(a)).cross(p(c).sub(p(a)));
        const ratio = Math.abs(t(b).sub(t(a)).cross(t(c).sub(t(a)))) / face.length();
        min = Math.min(min, ratio);
        max = Math.max(max, ratio);
        dot = Math.min(dot, face.normalize().dot(new THREE.Vector3().fromBufferAttribute(normal, a)));
      }
      expect(min).toBeGreaterThan(0.8);
      expect(max).toBeLessThan(1.6);
      expect(dot).toBeGreaterThan(0.7);
    }
    const low = scene('oboro-downhill', 0);
    for (const part of [low.metal, low.solid]) {
      expect(part.geometry.attributes.color.normalized).toBe(true);
      expect(part.geometry.attributes.uv).toBeUndefined();
      expect(part.castShadow).toBe(false);
    }
  });
});
