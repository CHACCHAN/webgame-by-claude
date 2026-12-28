import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Visions } from '../city/Visions';
import { geometryOf } from '../city/CityStream';
import { FILMS, FILM_PHASE, landmarksOf } from '../city/landmarks';
import { Solids } from '../city/mesh';
import { Walls } from '../city/houses';
import { FRONT } from '../city/fronts';
import { screenFrame } from '../city/visionScreenFrame';
import { RIBBON, extent, sections, skin } from '../city/visionScreens';

const mounted = landmarksOf('/city/shinjuku').screens.filter((s) => s.mount);
const avenue = mounted.filter((s) => s.mount?.kind === 'avenue');

describe('the station screens and their cabinets', () => {
  it('follows the published dimensions and turns from 靖国通り to the railway', () => {
    expect(mounted.filter(s => s.mount?.kind === 'square').map(s => [s.w, s.h])).toEqual([[12.806, 7.204]]);
    expect(mounted.filter(s => s.mount?.kind === 'corner').map(s => [s.w, s.h])).toEqual([[18.96, 8.16]]);
    expect(avenue.map(s => [s.w, s.h])).toEqual(Array(3).fill([13.12, 7.36]));
    expect(RIBBON.width).toBe(52.8);
    expect(RIBBON.height).toBe(0.96);
    expect(avenue[0].nz).toBeLessThan(-0.98);
    expect(avenue[2].nx).toBeLessThan(-0.85);
    for (let i = 1; i < 3; i++) {
      const a = avenue[i - 1], b = avenue[i];
      const p = skin(a, extent(a)[1]), q = skin(b, extent(b)[0]);
      expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(1e-8);
    }
    for (const s of mounted) {
      const [l, r] = extent(s);
      sections(s, l, r, (a, b, u, v) => {
        const half = skin(s, (u + v) / 2);
        expect(v - u).toBeGreaterThan(0);
        expect(Math.hypot(half.x - (a.x + b.x) / 2, half.z - (a.z + b.z) / 2)).toBeLessThan(0.01);
      });
    }
  });

  it('keeps the three programmes distinct throughout the six films and their wipes', () => {
    // The clock rolls by 1 per programme. Check both ends of a wipe.
    let overlaps = 0;
    for (let i = 0; i < FILMS * 1000; i++) {
      const visible = avenue.flatMap(({ film }) => {
        const t = i * 0.001 + film * FILM_PHASE, k = Math.floor(t) + film;
        return t % 1 > 0.9 ? [k % FILMS, (k + 1) % FILMS] : [k % FILMS];
      });
      if (new Set(visible).size !== visible.length) overlaps++;
    }
    expect(overlaps).toBe(0);
  });

  it('has continuous film coordinates, without a new material or a texture for the bend', () => {
    const map = new THREE.Texture();
    for (const s of mounted) {
      const signs = new Visions({ screens: [s], gates: [] }, map);
      const g = signs.mesh!.geometry, { position, normal, uv, cell } = g.attributes;
      const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
      let width = 0, band = 0, end = 0;
      for (let i = 0; i < position.count; i += 4) {
        const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2), d = vertex(i + 3);
        const edge = (k: number) => new THREE.Vector3().fromBufferAttribute(normal, k);
        const n = edge(i).add(edge(i + 1)).normalize();
        expect(b.clone().sub(a).cross(d.clone().sub(a)).normalize().dot(n), s.name).toBeGreaterThan(0.999);
        expect(edge(i).dot(edge(i + 1)), s.name).toBeGreaterThan(0.99);
        if (cell.getX(i) === 1) {
          band += a.distanceTo(b);
          for (let j = i; j < i + 4; j++) {
            expect(Math.floor(uv.getX(j) * 2048 / 682)).toBe(cell.getY(j) % 3);
            expect(Math.floor(((1 - uv.getY(j)) * 1024 - 768) / 128)).toBe(Math.floor(cell.getY(j) / 3));
          }
          expect(c.y - a.y).toBeCloseTo(RIBBON.height, 4);
        } else {
          width += a.distanceTo(b);
          expect(uv.getX(i)).toBe(end);
          expect(uv.getX(i + 1)).toBeGreaterThan(end);
          expect(uv.getX(i + 2)).toBe(uv.getX(i + 1));
          expect(cell.getY(i)).toBe(s.film);
          expect(c.y - a.y).toBeCloseTo(s.h, 4);
          end = uv.getX(i + 1);
        }
        if (i && cell.getX(i) === cell.getX(i - 4)) {
          expect(vertex(i - 3).distanceTo(a)).toBeLessThan(0.0001);
          expect(vertex(i - 2).distanceTo(d)).toBeLessThan(0.0001);
          expect(edge(i - 3).distanceTo(edge(i))).toBeLessThan(1e-6);
          expect(edge(i - 2).distanceTo(edge(i + 3))).toBeLessThan(1e-6);
        }
      }
      expect(end).toBe(1);
      expect(Math.abs(width - s.w)).toBeLessThan(0.005);
      expect(Math.abs(band - (s === avenue[0] ? 52.8 : 0))).toBeLessThan(0.005);
      expect(g.groups).toHaveLength(0);
      signs.dispose();
    }
    map.dispose();
  });

  it('carries two storeys of glass around each corner without opening windows in the metal panels', () => {
    for (const s of mounted) {
      const windows = new Walls();
      screenFrame(new Solids(), s, 0, 0, windows);
      if (s.mount?.kind === 'bridge') {
        expect(windows.count).toBe(0);
        continue;
      }
      const { attributes: a } = windows.buffers();
      const coords = a.wall.array, face = a.face.array, p = a.position.array;
      expect(windows.count).toBeGreaterThanOrEqual(4);
      let glazed = 0;
      for (let i = 0; i < windows.count; i += 4) {
        if (face[4 * i] === FRONT.ribbon) {
          expect(face[4 * i + 3] % 128).toBe(1);
          expect(a.grid.array[4 * i + 2]).toBe(0);
          expect(a.grid.array[4 * i]).toBeCloseTo(p[3 * (i + 2) + 1] - p[3 * i + 1], 4);
          continue;
        }
        expect(face[4 * i]).toBe(FRONT.curtain);
        glazed++;
        expect(face[4 * i + 3] % 128).toBe(2);
        expect(p[3 * (i + 2) + 1]).toBeLessThan(s.y - s.h / 2);
        const dx = p[3 * i + 3] - p[3 * i], dz = p[3 * i + 5] - p[3 * i + 2];
        expect(-dz * s.nx + dx * s.nz).toBeGreaterThan(-1e-4);
        expect(coords[i * 4 + 4] - coords[i * 4]).toBeCloseTo(Math.hypot(dx, dz), 3);
        if (glazed > 1) expect(coords[i * 4]).toBeCloseTo(coords[(i - 3) * 4], 4);
      }
      expect(glazed).toBeGreaterThan(0);
    }
  });

  it('keeps the trim and rail clear and the steel behind every luminous segment', () => {
    const steel = new Solids(), windows = new Walls(), map = new THREE.Texture(), mat = new THREE.MeshBasicMaterial();
    const origin = new THREE.Vector3(-1024, 0, 640);
    for (const s of structuredClone(mounted)) screenFrame(steel, s, origin.x, origin.z, windows);
    const backing = [steel, windows].map((batch) => new THREE.Mesh(geometryOf(batch.buffers(), new THREE.Vector3()), mat));
    const signs = new Visions({ screens: mounted, gates: [] }, map);
    const g = signs.mesh!.geometry, { position, normal } = g.attributes;
    const point = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i).sub(origin);
    for (let i = 0; i < position.count; i += 4) {
      const n = new THREE.Vector3().fromBufferAttribute(normal, i);
      for (const u of [0.03, 0.5, 0.97]) for (const v of [0.01, 0.5, 0.99]) {
        const target = point(i).lerp(point(i + 1), u).lerp(point(i + 3).lerp(point(i + 2), u), v);
        const ray = new THREE.Raycaster(target.clone().addScaledVector(n, 1.5), n.clone().negate());
        const depth = ray.intersectObjects(backing)[0]?.distance;
        const where = target.add(origin).toArray().map(x => x.toFixed(3)).join(',');
        expect(depth, where).toBeGreaterThan(1.52);
        expect(depth, where).toBeLessThan(1.63);
      }
    }
    for (const mesh of backing) mesh.geometry.dispose();
    signs.dispose();
    mat.dispose();
    map.dispose();
  });
});
