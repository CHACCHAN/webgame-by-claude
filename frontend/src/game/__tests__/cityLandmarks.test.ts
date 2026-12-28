import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { Visions } from '../city/Visions';
import { describe, expect, it } from 'vitest';
import { RASTER, buildNear, rasterOf } from '../city/build';
import { KIND, PER, SHEET, TILE, decodeSheet, type Sheet } from '../city/format';
import { FRONT } from '../city/fronts';
import { tileOf, triangulate } from '../city/ground';
import { FILMS, GATE, addLandmarks, landmarksOf } from '../city/landmarks';
import { Solids } from '../city/mesh';
import { GLOW } from '../city/shops';
import type { StreetOut } from '../city/street';

const PACK = `${process.cwd()}/public/city/shinjuku`, there = existsSync(`${PACK}/index.json`);
const marks = landmarksOf('/city/shinjuku');
const sheets = new Map<string, Sheet>();
const place = (x: number, z: number) => {
  const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), key = `${i}_${j}`;
  if (!sheets.has(key)) sheets.set(key, decodeSheet(gunzipSync(readFileSync(`${PACK}/${key}.bin`))));
  const sheet = sheets.get(key)!, a = Math.floor((x - i * SHEET) / TILE), b = Math.floor((z - j * SHEET) / TILE);
  return { sheet, k: b * PER + a, x: x - i * SHEET - a * TILE, z: z - j * SHEET - b * TILE };
};

describe('the great signs of the town', () => {
  it('belong to 新宿 alone, and look one way each', () => {
    expect(landmarksOf('/city/elsewhere').screens).toHaveLength(0);
    expect(landmarksOf('https://x.example/city/shinjuku/')).toBe(marks);
    for (const m of [...marks.screens, ...marks.gates]) expect(Math.hypot(m.nx, m.nz)).toBeCloseTo(1, 2);
    for (const s of marks.screens) expect(s.film).toBeLessThan(FILMS);
  });

  it('build their steel in the tile they stand in, and nowhere twice', () => {
    const build = (x0: number, z0: number) => {
      const out = { tall: new Solids(), posts: [] as number[] } as StreetOut, glows: number[] = [];
      addLandmarks(out, glows, marks, x0, z0, TILE, () => 33);
      return { faces: out.tall.index.n / 3, posts: out.posts.length / 4, glows: glows.length / GLOW };
    };
    const corners = new Set([...marks.screens, ...marks.gates].map((m) => `${Math.floor(m.x / TILE) * TILE},${Math.floor(m.z / TILE) * TILE}`)), sum = { posts: 0, glows: 0 };
    for (const c of corners) {
      const [x0, z0] = c.split(',').map(Number), b = build(x0, z0);
      (sum.posts += b.posts), (sum.glows += b.glows);
      expect(b.faces).toBeGreaterThan(20);
    }
    expect(sum).toEqual({ posts: 2 * marks.gates.length, glows: marks.screens.length + 2 * marks.gates.length });
    expect(build(0, 0)).toEqual({ faces: 0, posts: 0, glows: 0 });
  });

  it('keeps the actual steel clear of traffic and the two open entrances clear to the sky', () => {
    for (const g of marks.gates) {
      const out = { tall: new Solids(), posts: [] as number[] } as StreetOut;
      const build = () => addLandmarks(out, [], { screens: [], gates: [g] }, g.x - 40, g.z - 68, TILE, () => g.y);
      build();
      const { attributes, index } = out.tall.buffers(), p = attributes.position.array;
      expect(index.length / 3, g.name).toBeLessThan(4000);
      expect(out.posts).toHaveLength(8);
      for (const s of [-1, 1]) {
        const i = s === 1 ? 4 : 0;
        expect(out.posts[i]).toBeCloseTo(40 + g.nz * s * g.half);
        expect(out.posts[i + 1]).toBeCloseTo(68 - g.nx * s * g.half);
        expect(out.posts[i + 2]).toBe(0.36);
      }
      let low = Infinity, gap = Infinity, area = Infinity;
      for (let t = 0; t < index.length; t += 3) {
        const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
        const v = (k: number) => new THREE.Vector3().fromArray(p, k);
        area = Math.min(area, v(b).sub(v(a)).cross(v(c).sub(v(a))).length());
        const u = (k: number) => (p[k] - 40) * g.nz - (p[k + 2] - 68) * g.nx;
        const left = Math.min(u(a), u(b), u(c)), right = Math.max(u(a), u(b), u(c));
        gap = Math.min(gap, Math.max(0, left, -right));
        if (left < g.half - 0.65 && right > -g.half + 0.65)
          low = Math.min(low, p[a + 1] - g.y, p[b + 1] - g.y, p[c + 1] - g.y);
      }
      expect(area, g.name).toBeGreaterThan(1e-7);
      expect(low, g.name).toBeGreaterThanOrEqual(GATE.clear);
      const open = g.style === 'azuma' || g.style === 'central';
      expect(gap > 2, g.name).toBe(open);
    }
  });

  it('keeps the words on both faces of the metalwork and the four letters in reading order', () => {
    const map = new THREE.Texture(), mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    for (const g of marks.gates) {
      const own = { screens: [], gates: [g] };
      const out = { tall: new Solids(), posts: [] as number[] } as StreetOut;
      addLandmarks(out, [], own, g.x, g.z, TILE, () => g.y);
      const { attributes, index } = out.tall.buffers();
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.BufferAttribute(attributes.position.array, 3));
      shape.setIndex(new THREE.BufferAttribute(index, 1));
      const steel = new THREE.Mesh(shape, mat), signs = new Visions(own, map);
      const { position, normal, uv, cell } = signs.mesh!.geometry.attributes;
      expect(position.count, g.name).toBeGreaterThan(0);
      const crown: number[][] = [[], []];
      for (let i = 0; i < position.count; i += 4) {
        const n = new THREE.Vector3().fromBufferAttribute(normal, i).normalize();
        const point = (k: number) => new THREE.Vector3().fromBufferAttribute(position, i + k).sub(new THREE.Vector3(g.x, 0, g.z));
        const center = point(0).lerp(point(2), 0.5);
        const forward = point(1).sub(point(0)).cross(point(2).sub(point(0))).normalize();
        expect(n.dot(forward), g.name).toBeGreaterThan(0.999);
        const depth = new THREE.Raycaster(center.clone().addScaledVector(n, 0.6), n.clone().negate()).intersectObject(steel)[0]?.distance;
        expect(depth, g.name).toBeGreaterThan(0.602);
        expect(depth, g.name).toBeLessThan(0.632);
        for (let j = i; j < i + 4; j++) {
          expect(cell.getX(j)).toBe(1);
          // The final UV stays in this sign's 682 × 128 atlas rectangle,
          // including cell 3 on the boundary between the two rows.
          expect(Math.floor(uv.getX(j) * 2048 / 682)).toBe(cell.getY(j) % 3);
          expect(Math.floor(((1 - uv.getY(j)) * 1024 - 768) / 128)).toBe(Math.floor(cell.getY(j) / 3));
          for (const q of [uv.getX(j), uv.getY(j)]) {
            expect(q, g.name).toBeGreaterThanOrEqual(0);
            expect(q, g.name).toBeLessThanOrEqual(1);
          }
        }
        if (g.style === 'sakura' && cell.getY(i) === 4) crown[Number(n.z > 0)].push(uv.getX(i));
      }
      if (g.style === 'sakura') {
        expect(crown[1]).toHaveLength(4);
        expect(crown[1]).toEqual([...crown[1]].sort((a, b) => a - b));
        expect(crown[1]).toEqual(crown[0].reverse());
      }
      expect(signs.mesh!.geometry.groups).toHaveLength(0);
      shape.dispose();
      signs.dispose();
    }
    mat.dispose();
    map.dispose();
  });

  it.runIf(there)('hang flat on a wall that is as wide and as high as they are', () => {
    for (const s of marks.screens) {
      const best = { off: Infinity, wide: 0, high: 0 }, near = new Set([-40, 40].flatMap((a) => [-40, 40].map((c) => place(s.x + a, s.z + c).sheet)));
      // (the house may belong to a tile or a sheet beside)
      for (const sheet of near) for (let k = 0; k < PER * PER; k++) {
        const { tile } = tileOf(sheet, k), x = s.x - sheet.i * SHEET - (k % PER) * TILE, z = s.z - sheet.j * SHEET - Math.floor(k / PER) * TILE;
        for (const b of tile?.buildings ?? []) for (let i = 0, n = b.ring.length / 2; i < n; i++) {
          const j = (i + 1) % n, ax = b.ring[2 * i] / 100, az = b.ring[2 * i + 1] / 100, ex = b.ring[2 * j] / 100 - ax, ez = b.ring[2 * j + 1] / 100 - az, L = Math.hypot(ex, ez);
          if (L < 6 || (ez * s.nx - ex * s.nz) / L < 0.985) continue;
          const u = ((x - ax) * ex + (z - az) * ez) / L, off = Math.abs((x - ax) * ez - (z - az) * ex) / L;
          if (u < 0 || u > L || off > best.off) continue;
          (best.off = off), (best.wide = 2 * Math.min(u, L - u)), (best.high = (b.base + b.height) / 10);
        }
      }
      expect(best.off, `${s.name}: metres from the wall`).toBeLessThan(0.5);
      expect(best.wide, `${s.name}: the wall's width`).toBeGreaterThan(s.w + 0.3);
      expect(best.high, `${s.name}: the wall's top`).toBeGreaterThan(s.y + s.h / 2 + 0.5);
    }
  });

  it.runIf(there)('stand with their posts beside the carriageway, a lorry fits under them', () => {
    for (const g of marks.gates) for (const e of [-1, 1]) {
      const x = g.x + g.nz * e * g.half, z = g.z - g.nx * e * g.half, p = place(x, z), { tile, h } = tileOf(p.sheet, p.k), { kinds, raise } = rasterOf(triangulate(tile!, h), h), q = Math.floor((p.z / TILE) * RASTER) * RASTER + Math.floor((p.x / TILE) * RASTER);
      expect(kinds[q], `${g.name}: ground under the post ${e}`).not.toBe(KIND.road);
      const y = (h.at(p.x * 100, p.z * 100) + raise[q]) / 100;
      expect(Math.abs(y - g.y), `${g.name}: height of the ground`).toBeLessThan(0.45);
      expect(g.y + GATE.clear - 0.2 - y).toBeGreaterThan(4.7);
    }
  });

  it.runIf(there)('keep other signs off the wall a screen hangs on', () => {
    // (signs flat on the wall where a screen is: other walls of its tile may have more or fewer for it, for a firm shows once in a street)
    let bare = 0;
    for (const s of marks.screens) {
      const p = place(s.x + s.nx, s.z + s.nz), signs = (boards: Parameters<typeof buildNear>[4]) => {
        const a = buildNear(p.sheet, p.k, () => 1, undefined, boards)!.walls.attributes, P = a.position.array, x0 = p.x - s.nx, z0 = p.z - s.nz;
        let n = 0;
        for (let v = 0; v < P.length / 3; v += 4) {
          if (a.face.array[v * 4] !== FRONT.board) continue;
          const [x, y, z] = [0, 1, 2].map((c) => (P[v * 3 + c] + P[v * 3 + 6 + c]) / 2), dx = x - x0, dz = z - z0;
          if (Math.abs(dx * s.nx + dz * s.nz) < 1.2 && Math.abs(dx * s.nz - dz * s.nx) < s.w / 2 && Math.abs(y - s.y) < 1.2 * s.h) n++;
        }
        return n;
      };
      expect(signs({ guides: [], plates: [], marks }), s.name).toBe(0);
      bare += signs({ guides: [], plates: [] });
    }
    expect(bare).toBeGreaterThan(0);
  });
});
