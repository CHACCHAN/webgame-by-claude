import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Near } from '../city/CityStream';
import { buildFar, buildNear } from '../city/build';
import { KIND, LEVEL, PER, POINTS, PROP, RUN, SHEET, TILE, TREE, decodeSheet, emptyTile, type Sheet, type Tile } from '../city/format';
import { MARK } from '../city/paving';
import { groundAt } from '../city/parkGreen';
import { STREET_TREES, THING, azaleas, treesOf } from '../city/planting';
import { CityTrees, FAR_POOL, LOW_POOL, NEAR_POOL, loadStreetTrees } from '../city/trees';
import type { LightRig } from '../render/LightRig';
import { plantModel, stemOf, type VegetationQuality } from '../render/vegetation';

/** level ground, 30 m up; `tile` is the sixth of its sheet, so that a tile's corner is not the sheet's */
const K = 5;
const sheetOf = (tile: Tile): Sheet => ({ i: -2, j: 3, y: new Int16Array(POINTS * POINTS).fill(3000), tiles: Array.from({ length: PER * PER }, (_, k) => (k === K ? tile : null)) });
/** a road from west to east, its pavement to the south of it (z > 60 m), houses 3 m behind the kerb, the trees 1 m behind it */
const KERB = 6000, WALL = 6300;
const street = (species: number, size = 6) => {
  const t = emptyTile(KIND.road);
  t.borders.push({ left: KIND.road, right: KIND.pavement, closed: false, pts: [0, KERB, 12800, KERB] });
  t.buildings.push({ ring: [0, WALL, 0, WALL + 1500, 12800, WALL + 1500, 12800, WALL], base: 3000, height: 2400, storeys: 8, use: 1, build: 2, town: 40, walls: Array.from({ length: 4 }, () => ({ gap: 0, street: 0, set: 0 })), roofs: [] });
  for (let x = 600; x < 12600; x += 900) t.props.push({ t: PROP.tree, x, z: KERB + 100, a: (x * 7) & 255, p: species * 8 + size, level: LEVEL.ground });
  return t;
};
/** a tile and a sheet with their trees, or as they are while those are not open (`release.ts` `citytrees`) */
const near = (s: Sheet, planted = true) => buildNear(s, K, () => 0.5, undefined, undefined, planted)!;
const far = (s: Sheet, planted = true) => buildFar(s, () => 0.5, planted);
const rows = (a: Float32Array) => Array.from({ length: a.length / THING }, (_, i) => Array.from(a.subarray(i * THING, (i + 1) * THING)));

describe('the trees along a street (city/planting.ts)', () => {
  it('are led out over the road and cut back where a house stands close', () => {
    for (let s = 0; s < TREE.shrub; s++) {
      const S = STREET_TREES[s], trees = treesOf(sheetOf(street(s)), K);
      expect(trees).toHaveLength(14);
      for (const t of trees) {
        expect(t.wall, S.id).toBeCloseTo(2, 1);
        expect(t.kerb, S.id).toMatchObject({ d: 1, nz: -1 });
        // where the crown is widest, some 6 m up: what is left between it and the wall
        const out = S.reach * t.scale * t.girth + t.lz * 6;
        expect(out, S.id).toBeLessThan(t.wall + 0.25);
        expect(Math.hypot(t.lx, t.lz), S.id).toBeLessThan(0.1);
        if (S.reach > 3) expect(t.lz, `${S.id} leans to the road`).toBeLessThan(0);
      }
    }
  });

  it('are the same up close and in the far sheet, each with a post for its stem', () => {
    const tile = street(TREE.zelkova);
    tile.props.push({ t: PROP.tree, x: 700, z: KERB + 180, a: 0, p: TREE.shrub * 8 + 3, level: LEVEL.ground });
    const sheet = sheetOf(tile), one = near(sheet), all = rows(one.things), trees = all.filter((r) => r[5] >> 3 !== TREE.shrub), afar = rows(far(sheet).things);
    expect([all.length, trees.length, afar.length]).toEqual([15, 14, 14]);
    const dx = (K % PER) * TILE, dz = Math.floor(K / PER) * TILE;
    trees.forEach((r, i) => {
      const f = afar[i];
      expect([f[1] - dx, f[3] - dz]).toEqual([expect.closeTo(r[1], 3), expect.closeTo(r[3], 3)]);
      // (its place on the ground differs by the kerb's height only)
      expect(Math.abs(f[2] - r[2])).toBeLessThan(0.2);
      expect(f.slice(4)).toEqual(r.slice(4));
    });
    for (const r of all) {
      const S = STREET_TREES[r[5] >> 3], at = Array.from({ length: one.posts.length / 4 }, (_, i) => one.posts.subarray(4 * i, 4 * i + 4)).filter((p) => Math.hypot(p[0] - r[1], p[1] - r[3]) < 0.01);
      expect(at).toHaveLength(1);
      expect(at[0][2]).toBeCloseTo(S.stem * r[6] * r[7], 5);
    }
  });

  it('stand in a pit of soil or in a planting strip, and in neither on a lawn', () => {
    const pits = (t: Tile) => {
      const { position: p, area: a } = near(sheetOf(t)).ground.attributes, out: [number, number][] = [];
      for (let i = 0; i < a.array.length / 4; i++) if (a.array[4 * i + 1] === MARK.pit) out.push([p.array[3 * i], p.array[3 * i + 2]]);
      return out;
    };
    const row = street(TREE.ginkgo), at = pits(row);
    for (const p of row.props) expect(at.filter(([x, z]) => Math.abs(x - p.x / 100) < 0.7 && Math.abs(z - p.z / 100) < 0.7).length).toBeGreaterThanOrEqual(4);
    // (never on the blind's blocks, 1.35 m behind the kerb, nor on the kerb stone)
    for (const [, z] of at) expect(z - KERB / 100).toBeGreaterThan(0.15), expect(z - KERB / 100).toBeLessThan(1.36);
    const strip = street(TREE.ginkgo);
    strip.runs.push({ t: RUN.hedge, p: 12, level: LEVEL.ground, pts: [300, KERB + 100, 12500, KERB + 100] });
    const along = pits(strip);
    expect(along.length).toBeGreaterThan(0);
    for (const [, z] of along) expect(Math.abs(z - (KERB + 100) / 100)).toBeLessThan(0.68);
    const lawn = emptyTile(KIND.green);
    lawn.props.push({ t: PROP.tree, x: 6000, z: 6000, a: 0, p: TREE.camphor * 8 + 6, level: LEVEL.ground });
    expect(pits(lawn)).toHaveLength(0);
  });

  it('have their azaleas within the strip, one in the next', () => {
    for (const p of [6, 12, 18]) {
      const out: number[] = [];
      azaleas({ t: RUN.hedge, p, level: LEVEL.ground, pts: [0, 0, 1500, 0, 1500, 1000] }, () => 0, 7, out);
      const r = rows(Float32Array.from(out)), wide = p / 10;
      expect(r.length).toBeGreaterThanOrEqual(p > 11 ? 54 : 27);
      for (const [t, x, , z, , q, scale, girth] of r) {
        expect([t, q >> 3]).toEqual([PROP.tree, TREE.shrub]);
        const off = Math.min(Math.hypot(x - Math.min(x, 15), z), Math.hypot(x - 15, z - Math.max(z, 0)));
        expect(off).toBeLessThan(wide / 2);
        // (a hand's breadth over the kerb of its strip at most)
        expect(off + STREET_TREES[TREE.shrub].reach * scale * girth).toBeLessThan(wide / 2 + 0.33);
      }
    }
  });
});

describe('a town whose trees are not open yet (release.ts `citytrees`)', () => {
  const lamp = { t: PROP.lamp, x: 300, z: KERB + 70, a: 128, p: 0, level: LEVEL.ground };
  const strip = { t: RUN.hedge, p: 12, level: LEVEL.ground, pts: [2000, KERB + 100, 10000, KERB + 100] };
  const hedged = (trees: boolean) => {
    const t = street(TREE.zelkova);
    if (!trees) t.props.length = 0;
    t.props.push(lamp), t.runs.push(strip);
    return sheetOf(t);
  };
  /** the height and the width of the hedge's body, and in how many quads it is made */
  const hedge = (t: ReturnType<typeof near>) => {
    const p = t.little.attributes.position.array, ground = t.ground.attributes.position.array, at: number[] = [];
    let top = -Infinity, g = -Infinity;
    for (let i = 0; i < ground.length; i += 3) g = Math.max(g, ground[i + 1]);
    for (let i = 0; i < p.length; i += 3) if (p[i] > 22 && p[i] < 98 && Math.abs(p[i + 2] - (KERB + 100) / 100) < 0.8) at.push(p[i + 2]), (top = Math.max(top, p[i + 1]));
    return { tall: top - g, wide: Math.max(...at) - Math.min(...at), corners: at.length };
  };

  it('has nothing of a tree: no plant, pit, stone or trunk, up close or from afar', () => {
    const off = near(hedged(true), false), none = near(hedged(false), false), on = near(hedged(true));
    expect(off.things).toHaveLength(0);
    for (const part of ['ground', 'walls', 'solids', 'tall', 'little', 'wires', 'posts', 'stops', 'lamps', 'light'] as const) expect(off[part], part).toEqual(none[part]);
    const marks = (t: typeof off) => new Set(t.ground.attributes.area.array.filter((_, i) => i % 4 === 1));
    expect(marks(off).has(MARK.pit)).toBe(false);
    expect(marks(on).has(MARK.pit)).toBe(true);
    // (the lamp's and the hedge's are left)
    expect(on.posts.length - off.posts.length).toBe(4 * 14);
    const a = far(hedged(true), false), b = far(hedged(false), false);
    expect(a.things).toHaveLength(0);
    for (const part of ['ground', 'walls', 'solids'] as const) expect(a[part], part).toEqual(b[part]);
  });

  it('keeps its hedges as whole bodies with their outer leaves', () => {
    const off = hedge(near(hedged(true), false)), on = hedge(near(hedged(true)));
    // (a clipped bank of half a metre; among azaleas it is lower, narrower and one shell)
    expect(off.tall).toBeGreaterThan(0.55), expect(off.tall).toBeLessThan(0.66);
    expect(off.wide).toBeGreaterThan(1.05), expect(off.wide).toBeLessThan(1.26);
    expect(on.tall).toBeLessThan(0.45), expect(on.wide).toBeLessThan(0.9);
    expect(off.corners).toBeGreaterThan(1.9 * on.corners);
  });
});

const q: VegetationQuality = { tier: 'full', range: 1.2, undergrowth: 0 }, lights = { keyMap: { half: 80 } } as unknown as LightRig;
/** a tile's trees at a tile's place */
const tile = (key: string, x: number, z: number, species: number): Near => ({ key, x, z, data: near(sheetOf(street(species))) }) as unknown as Near;
const eye = (x: number, z: number) => {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  c.position.set(x, 31.5, z);
  c.updateMatrixWorld(true);
  return c;
};

describe('the trees where no model came (city/trees.ts)', () => {
  it('are plain shapes, near and far, every one of them: what stops a car is seen', () => {
    expect(STREET_TREES.some((t) => plantModel(t.id))).toBe(false);
    const t = new CityTrees(q, lights, 260), drawn: Record<string, number> = {};
    t.add(tile('a', 0, 0, TREE.zelkova));
    t.update(eye(64, 40).position);
    t.group.traverse((o) => {
      const m = o as THREE.Mesh, level = /lod\d$/.exec(m.name)?.[0];
      if (!m.isMesh) return;
      if (level) drawn[level] = (drawn[level] ?? 0) + (m.geometry as THREE.InstancedBufferGeometry).instanceCount;
      const { leaf } = m.userData.kin as { leaf: THREE.Texture };
      expect([leaf.magFilter, leaf.minFilter], m.name).toEqual([THREE.LinearFilter, THREE.LinearFilter]);
    });
    expect(drawn.lod0).toBeGreaterThan(0);
    // (some are in two levels, where one hands over to the next)
    expect(drawn.lod0 + drawn.lod1 + drawn.lod2).toBeGreaterThanOrEqual(14);
  });
});

describe('the trees as they are drawn (city/trees.ts)', () => {
  beforeAll(async () => {
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
      this.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
      return this.parseAsync(new Uint8Array(readFileSync(new URL(`../../../public${url}`, import.meta.url))).buffer, '');
    });
    try {
      await loadStreetTrees(q);
    } finally {
      load.mockRestore();
    }
  });

  it('have models of the size that the planting reckons with', () => {
    for (const S of STREET_TREES) {
      const m = plantModel(S.id)!;
      expect(m?.variants, S.id).toHaveLength(3);
      for (const v of m.variants) {
        const p = v.lods[0]!.getAttribute('position');
        const out: number[] = [];
        let top = 0, stem = 0;
        for (let i = 0; i < p.count; i++) {
          const y = p.getY(i), r = Math.hypot(p.getX(i), p.getZ(i));
          out.push(r), (top = Math.max(top, y));
          if (S.tall > 2 && y > 0.4 && y < 1.4) stem = Math.max(stem, r);
        }
        expect(Math.abs(top / S.tall - 1), `${S.id}: ${top.toFixed(2)} m`).toBeLessThan(0.12);
        // (a leaf in twenty reaches further than what counts as the crown)
        const reach = out.sort((a, b) => a - b)[Math.floor(out.length * 0.95)];
        expect(Math.abs(reach / S.reach - 1), `${S.id}: ${reach.toFixed(2)} m out`).toBeLessThan(0.2);
        if (stem) expect(stem / S.stem, `${S.id}: stem ${stem.toFixed(2)} m`).toBeGreaterThan(0.75), expect(stem / S.stem).toBeLessThan(1.45);
        // what throws its shade stands on the ground as thick as the stem, foot and all, and has a crown of its size above
        if (S.tall > 2) {
          const h = v.hull!.getAttribute('position'), veg = v.hull!.getAttribute('veg'), rings = stemOf(v.lods[0]!, 1.4);
          const foot: number[] = [], crown: number[] = [];
          for (let i = 0; i < h.count; i++) {
            if (veg.getW(i) === 0) foot.push(h.getY(i));
            if (veg.getW(i) === 0 && h.getY(i) < 1.2) {
              const y = h.getY(i), near = rings.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a)), r = Math.hypot(h.getX(i) - near.x, h.getZ(i) - near.z) / near.r;
              expect(r, `${S.id}: the shade's stem at ${y.toFixed(2)} m`).toBeGreaterThan(0.8), expect(r).toBeLessThan(1.3);
            } else if (veg.getW(i) === 1) crown.push(Math.hypot(h.getX(i), h.getZ(i)));
          }
          expect(Math.min(...foot), S.id).toBeLessThan(-0.3);
          expect(Math.max(...crown), S.id).toBeGreaterThan(S.reach * 0.9);
          expect(v.hull!.index!.count / 3, S.id).toBeLessThan(200);
        }
        // no branch in a lorry's way over the lane
        let low = Infinity;
        for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i)) > 1) low = Math.min(low, p.getY(i));
        if (S.tall > 2) expect(low, S.id).toBeGreaterThan(2.3);
      }
    }
  });

  it('come and go with the tiles without a new mesh, material or buffer', () => {
    const t = new CityTrees(q, lights, 260), c = eye(64, 40);
    const all = () => {
      const out: string[] = [];
      t.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const a = m.geometry.getAttribute('instA') as THREE.InterleavedBufferAttribute;
        expect(a.data.usage, m.name).toBe(THREE.StaticDrawUsage);
        out.push(`${m.name} ${m.uuid} ${m.geometry.uuid} ${(m.material as THREE.Material).uuid} ${a.data.array.length}`);
      });
      return out;
    };
    const drawn = () => {
      let n = 0, far = 0;
      t.group.traverse((o) => {
        const m = o as THREE.Mesh, g = m.geometry as THREE.InstancedBufferGeometry;
        if (m.isMesh && !/first/.test(m.name)) /impostors/.test(m.name) ? (far += g.instanceCount) : (n += g.instanceCount);
      });
      return [n, far];
    };
    const start = all();
    // (six trees and the azalea, their levels, passes, shadows and cards: what the town adds to the scene at most)
    expect(start.length).toBe(6 * 16 + 10);
    // (the first two levels of a tree in all its shapes: it does not take on another's boughs where it changes level)
    for (const l of [0, 1]) expect(start.filter((m) => m.startsWith(`keyaki-v`) && m.includes(`-lod${l} `)).length).toBe(3);
    t.update(c.position, c);
    expect(drawn()).toEqual([0, 0]);
    const a = tile('a', 0, 0, TREE.zelkova), b = tile('b', TILE, 0, TREE.ginkgo);
    t.add(a), t.add(b);
    t.addFar('s', -TILE, 0, far(sheetOf(street(TREE.zelkova))).things);
    t.update(c.position, c);
    const [n, cards] = drawn();
    expect(n).toBeGreaterThan(14);
    expect(cards).toBe(14);
    t.remove(a), t.remove(b), t.removeFar('s');
    t.update(c.position, c);
    expect(drawn()).toEqual([0, 0]);
    expect(all()).toEqual(start);
  });

  const pack = new URL('../../../public/city/shinjuku/', import.meta.url);
  it.skipIf(!existsSync(pack))('have room for as many as stand anywhere in Shinjuku', () => {
    interface P { x: number; z: number; s: number }
    const trees: P[] = [], bushes: P[] = [], sheets: [number, number, number[]][] = [];
    for (const f of readdirSync(pack)) {
      if (!/^-?\d+_-?\d+\.bin$/.test(f)) continue;
      const raw: Uint8Array = readFileSync(new URL(f, pack)), s = decodeSheet(raw[0] === 0x1f ? gunzipSync(raw) : raw), n = Array(7).fill(0) as number[];
      for (let k = 0; k < PER * PER; k++) {
        const X = s.i * SHEET + (k % PER) * TILE, Z = s.j * SHEET + Math.floor(k / PER) * TILE;
        for (const t of treesOf(s, k)) (t.species === TREE.shrub ? bushes : trees).push({ x: X + t.x, z: Z + t.z, s: t.species }), n[t.species]++;
        for (const r of s.tiles[k]?.runs ?? []) if (r.t === RUN.hedge && r.level === LEVEL.ground) {
          const out: number[] = [];
          azaleas(r, () => 0, k, out);
          for (let i = 0; i < out.length; i += THING) bushes.push({ x: X + out[i + 1], z: Z + out[i + 3], s: TREE.shrub });
        }
      }
      sheets.push([s.i, s.j, n]);
    }
    expect(trees.length).toBeGreaterThan(5000);
    /** the most of one species within `r` m of any of them (every `step`th is asked) */
    const most = (list: P[], r: number, step: number) => {
      const cells = new Map<string, P[]>(), of = (x: number, z: number) => `${Math.floor(x / r)},${Math.floor(z / r)}`;
      for (const t of list) (cells.get(of(t.x, t.z)) ?? cells.set(of(t.x, t.z), []).get(of(t.x, t.z))!).push(t);
      let best = 0;
      for (let i = 0; i < list.length; i += step) {
        const c = list[i], n = Array(7).fill(0) as number[];
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of cells.get(of(c.x + a * r, c.z + b * r)) ?? []) if ((t.x - c.x) ** 2 + (t.z - c.z) ** 2 < r * r) n[t.s]++;
        best = Math.max(best, ...n);
      }
      return best;
    };
    // the ranges of the farthest quality, with what the picking adds to them (`Forest`)
    const [t0, t1, t2, ts] = [28 * 1.2 + 3, 80 * 1.2 + 5, 190 * 1.2 + 9, 80 * 1.33 + 4], [b0, b1, b2] = [9 * 1.2 + 3, 26 * 1.2 + 5, 60 * 1.2 + 9];
    expect(most(trees, t0, 1)).toBeLessThanOrEqual(NEAR_POOL[0]);
    expect(most(trees, t1, 1)).toBeLessThanOrEqual(NEAR_POOL[1]);
    expect(most(trees, t2, 3)).toBeLessThanOrEqual(NEAR_POOL[2]);
    expect(most(trees, ts, 1)).toBeLessThanOrEqual(NEAR_POOL[3]);
    expect(most(bushes, b0, 5)).toBeLessThanOrEqual(LOW_POOL[0]);
    expect(most(bushes, b1, 9)).toBeLessThanOrEqual(LOW_POOL[1]);
    expect(most(bushes, b2, 23)).toBeLessThanOrEqual(LOW_POOL[2]);
    // the impostors: whole sheets, kept 260 m longer than they are asked for
    let far = 0;
    for (let x = -4000; x <= 4000; x += 256) for (let z = -3000; z <= 5000; z += 256) {
      const n = Array(7).fill(0) as number[];
      for (const [i, j, by] of sheets) if (Math.hypot(Math.max(i * SHEET - x, 0, x - (i + 1) * SHEET), Math.max(j * SHEET - z, 0, z - (j + 1) * SHEET)) < 1250 + 260) by.forEach((v, s) => (n[s] += v));
      far = Math.max(far, ...n.slice(0, TREE.shrub));
    }
    expect(far).toBeLessThanOrEqual(FAR_POOL);
  });
});

describe('the trees of parks (city/parkGreen.ts)', () => {
  /** a lawn in the west, a wood in the east, a path between them, a road along the north side */
  const park = () => {
    const t = emptyTile(KIND.green);
    t.borders.push(
      { left: KIND.road, right: KIND.green, closed: false, pts: [0, 1000, 12800, 1000] },
      { left: KIND.pavement, right: KIND.green, closed: false, pts: [6000, 1000, 6000, 12800] },
      { left: KIND.wood, right: KIND.pavement, closed: false, pts: [6300, 1000, 6300, 12800] },
    );
    return t;
  };
  it('know the ground by its nearest border', () => {
    const t = park();
    expect([groundAt(t, 3000, 500).kind, groundAt(t, 3000, 5000).kind, groundAt(t, 6150, 5000).kind, groundAt(t, 9000, 5000).kind]).toEqual([KIND.road, KIND.green, KIND.pavement, KIND.wood]);
    expect(groundAt(t, 5000, 5000).far).toBeCloseTo(1000, 5);
  });
  it('stand on the planted ground only, clear of its ways, thicker in the wood', () => {
    const s = sheetOf(park()), trees = treesOf(s, K), wood = trees.filter((t) => t.x > 63), lawn = trees.filter((t) => t.x < 60);
    expect(trees.length).toBe(wood.length + lawn.length);
    expect(wood.length).toBeGreaterThan(50);
    expect(lawn.length).toBeLessThan(wood.length);
    for (const t of trees) {
      expect(t.z).toBeGreaterThan(11.6);
      expect(Math.min(Math.abs(t.x - 60), Math.abs(t.x - 63))).toBeGreaterThan(1);
      expect(t.p >> 3).toBe(t.species);
    }
    expect(treesOf(s, K)).toEqual(trees);
  });
});
