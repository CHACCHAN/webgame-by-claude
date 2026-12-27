import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { lights } from 'three/tsl';
import { WebGPURenderer, WGSLNodeBuilder } from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Near } from '../city/CityStream';
import { buildNear } from '../city/build';
import { PER, TILE, decodeSheet, type Sheet } from '../city/format';
import { AT, KINDS, PUT, THING, WHEN } from '../city/things/kinds';
import { CELL, LOOKS_OF, PARTS } from '../city/things/looks';
import { CORNER, FLAG, LEVELS, MOST_PIECES, PIECE, pack, readParts, type PartMesh, type Shapes, type ThingFiles } from '../city/things/shapes';
import { Things } from '../city/things/Things';
import { MOST_CAST, MOST_DRAWN, MOST_THINGS, ThingsView } from '../city/things/ThingsView';
import { lifeOf } from '../city/towns';
import { cityLightFrom } from '../render/cityLight';
import { LightAtlas } from '../render/lightAtlas';

const MODEL = new URL('../../../public/models/things/things.glb', import.meta.url), PACK = new URL('../../../public/city/shinjuku/', import.meta.url);
const picture = () => ({ width: 8, height: 8 }) as unknown as ImageBitmap;

describe.skipIf(!existsSync(MODEL))('the shapes of the streets\' loose things (public/models/things)', () => {
  let parts: PartMesh[], shapes: Shapes, by: Map<string, PartMesh>;
  beforeAll(async () => {
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(readFileSync(MODEL)).buffer, '');
    (parts = readParts(g.scene)), (shapes = pack(parts)), (by = new Map(parts.map((p) => [p.name, p])));
  });
  /** the corners of a look at a level */
  const corners = (parts_: readonly string[], level: number) => parts_.flatMap((p) => [`${p}-${level}`, `${p}-${level}-thin`]).flatMap((n) => {
    const c = by.get(n)?.corners ?? new Float32Array();
    return Array.from({ length: c.length / CORNER }, (_, i) => c.subarray(i * CORNER, (i + 1) * CORNER));
  });

  it('are all there, at three levels of detail, each much lighter than the last', () => {
    expect(shapes.pieces).toBeLessThanOrEqual(MOST_PIECES);
    expect(PARTS.filter((p) => !shapes.size[p][0])).toEqual([]);
    const bad: string[] = [];
    LOOKS_OF.forEach((looks, k) => looks.forEach((l, n) => {
      const [a, b, c] = [0, 1, 2].map((L) => l.parts.reduce((s, p) => s + shapes.size[p][L], 0)), name = `${KINDS[k].id} ${n}: ${a} ${b} ${c} triangles`;
      if (!c || a > 12000 || b > 3200 || c > 800 || b > a || c > b) bad.push(name);
      for (let L = 0; L < LEVELS; L++) if (shapes.of[k][n][L].solid.length + shapes.of[k][n][L].thin.length > Math.ceil([a, b, c][L] / PIECE) + 2 * l.parts.length) bad.push(`${name}, level ${L}: too many pieces`);
    }));
    expect(bad).toEqual([]);
  });

  it('stand on the ground and are as large as the town reckons with', () => {
    const bad: string[] = [];
    LOOKS_OF.forEach((looks, k) => looks.forEach((l, n) => {
      const K = KINDS[k];
      for (let L = 0; L < LEVELS; L++) {
        const box = new THREE.Box3(), p = new THREE.Vector3();
        for (const c of corners(l.parts, L)) box.expandByPoint(p.set(c[0], c[1], c[2]));
        // (a banner's cloth hangs out to one side over its foot: `strew.ts` asks for the room; a plant reaches a hand's breadth over its pot,
        // full bags bulge; a net that was driven through lies flat; ivy is low)
        const green = k === THING.pot || k === THING.tall || k === THING.planter, down = k === THING.net && n > 1;
        const [w, h, d] = K.size, over = k === THING.flag ? 0.75 : green ? 0.2 : k === THING.sack || k === THING.net || k === THING.umbrellas ? 0.09 : 0.05, { min, max } = box, wide = max.x - min.x, deep = max.z - min.z, off = Math.max(Math.abs(max.x + min.x), Math.abs(max.z + min.z)) / 2;
        const name = `${K.id} ${n} level ${L}: ${wide.toFixed(2)} × ${max.y.toFixed(2)} × ${deep.toFixed(2)}, ${off.toFixed(2)} beside its middle, foot at ${min.y.toFixed(3)}`;
        if (wide > w + over || deep > d + over || max.y > h + 0.06 || wide < w * 0.6 || deep < d * (k === THING.bar ? 0.3 : 0.55) || max.y < h * (down ? 0.2 : k === THING.pot ? 0.5 : 0.6) || off > (k === THING.flag ? 0.5 : 0.07)) bad.push(name);
        if (k !== THING.bar && Math.abs(box.min.y) > (L === 2 ? 0.03 : 0.012)) bad.push(name);
      }
    }));
    expect(bad).toEqual([]);
  });

  it('show only their own cells of the picture', () => {
    const cells = Object.entries(CELL), bad = new Set<string>();
    const cellOf = (u: number, v: number) => cells.find(([, [x, y, w, h]]) => u * 2048 > x - 0.5 && u * 2048 < x + w + 0.5 && v * 2048 > y - 0.5 && v * 2048 < y + h + 0.5)?.[0];
    LOOKS_OF.forEach((looks, k) => looks.forEach((l, n) => {
      if (l.swap) for (const c of l.swap) if (!CELL[c]) bad.add(`${KINDS[k].id} ${n}: no cell ${c}`);
      for (let L = 0; L < LEVELS; L++) {
        const all = corners(l.parts, L);
        // (a look that changes nothing of the model looks like the one before it: both makers' bins wore one label)
        if (l.swap && !all.some((c) => (c[9] >> FLAG.shift) & 1)) bad.add(`${KINDS[k].id} ${n} level ${L}: nothing in ${l.swap[0]} takes another cell`);
        for (let i = 0; i + 2 < all.length; i += 3) {
          const names = [0, 1, 2].map((j) => cellOf(all[i + j][6], all[i + j][7]));
          if (!names[0] || names.some((c) => c !== names[0])) bad.add(`${KINDS[k].id} ${n} level ${L}: a triangle in ${names}`);
          // what is changed for another cell must lie in the one the look changes
          else if ((all[i][9] >> FLAG.shift) & 1 && l.swap && names[0] !== l.swap[0]) bad.add(`${KINDS[k].id} ${n} level ${L}: moves ${names[0]}, not ${l.swap[0]}`);
        }
      }
    }));
    expect([...bad]).toEqual([]);
  });

  it('are told apart by the shader, however many there are', () => {
    // (a number of a list is thing · `MOST_PIECES` + piece: as a float it held no halves from 2^23 on, and the half added to it before
    // it was cut to a whole number made every odd one the next; it is a whole number all the way now)
    cityLightFrom(new LightAtlas());
    const { mesh } = new ThingsView({ shapes, colour: picture(), surface: picture() }, { shadows: false }).solid, renderer = new WebGPURenderer({ canvas: { addEventListener() {}, style: {} } as never });
    renderer.hasFeature = () => false;
    const builder = new WGSLNodeBuilder(mesh, renderer) as WGSLNodeBuilder & { context: { material: THREE.Material }; build(): void; vertexShader: string };
    Object.assign(builder, { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), lightsNode: lights([]) });
    builder.context.material = mesh.material as THREE.Material;
    builder.build();
    const asked = /i32\( (.*\bpick\b.*) \);/.exec(builder.vertexShader)![1], read = new Function('pick', `return Math.trunc(${asked})`) as (pick: number) => number;
    expect(mesh.geometry.getAttribute('pick').array).toBeInstanceOf(Uint32Array);
    expect(builder.vertexShader).toMatch(/pick : u32/);
    for (const n of [0, 1, 2048 * MOST_PIECES - 1, 2048 * MOST_PIECES + 1, MOST_THINGS * MOST_PIECES - 1]) expect(read(n)).toBe(n);
    expect(MOST_THINGS * MOST_PIECES).toBeLessThan(2 ** 31);
  });

  describe.skipIf(!existsSync(PACK))('drawn round the player', () => {
    const read = (name: string) => new Uint8Array(gunzipSync(readFileSync(new URL(name, PACK))));
    const files = (): ThingFiles => ({ shapes, colour: picture(), surface: picture() });
    const life = existsSync(PACK) ? (JSON.parse(readFileSync(new URL('index.json', PACK), 'utf8')) as { towns: { name: string }[] }).towns.map((t) => lifeOf(t.name)) : [], sheets = new Map<string, Sheet>();
    const near = (I: number, J: number): Near => {
      const si = Math.floor(I / PER), sj = Math.floor(J / PER), name = `${si}_${sj}.bin`;
      if (!sheets.has(name)) sheets.set(name, decodeSheet(read(name)));
      const data = buildNear(sheets.get(name)!, (J - sj * PER) * PER + (I - si * PER), (t) => life[t] ?? 0.3, undefined, undefined, undefined, true)!;
      return { key: `${I},${J}`, x: I * TILE, z: J * TILE, data } as unknown as Near;
    };
    const camera = (x: number, y: number, z: number, turn: number) => {
      const c = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 2000);
      c.position.set(x, y, z), c.lookAt(x + Math.sin(turn) * 10, y - 0.6, z + Math.cos(turn) * 10), c.updateMatrixWorld(true);
      return c;
    };

    it('have room for as many as stand where most of them do, and give everything back', () => {
      // (counted over the whole pack: 2938 within 142 m of -627, 627, the most there are anywhere)
      const things = new Things(files(), { detail: 3, shadows: true }), tiles: Near[] = [], X = -627, Z = 627;
      for (let I = -8; I <= -2; I++) for (let J = 2; J <= 7; J++) tiles.push(near(I, J));
      const all = tiles.reduce((s, t) => s + t.data.loose!.length / PUT, 0);
      expect(all).toBeGreaterThan(4000);
      for (const t of tiles) things.add(t);
      // (in the morning, with the refuse)
      things.dress({ night: 0, rain: 0 });
      const y = Math.min(...Array.from(tiles.find((t) => t.x === -640 && t.z === 512)!.data.loose!).filter((_, i) => i % PUT === 3)) + 1.3;
      let solid = 0, thin = 0, cast = 0, shown = 0;
      for (let i = 0; i < 40; i++) things.update(i / 60, camera(X, y, Z, 0).position, camera(X, y, Z, 0));
      const { there, tiles: n } = things.count;
      expect(n).toBeGreaterThan(5);
      expect(there).toBeGreaterThan(1200);
      expect((things as unknown as { free: number[] }).free.length).toBeLessThan(MOST_THINGS - 1800);
      for (let x = X - 40; x <= X + 40; x += 20) for (let z = Z - 40; z <= Z + 40; z += 20) for (let a = 0; a < 6; a++) {
        const c = camera(x, y, z, a);
        things.update(1, c.position, c);
        (solid = Math.max(solid, things.count.solid)), (thin = Math.max(thin, things.count.thin)), (cast = Math.max(cast, things.count.cast)), (shown = Math.max(shown, things.count.shown));
      }
      expect(things.count.full).toBe(0);
      expect(solid).toBeLessThan(MOST_DRAWN * 0.8), expect(thin).toBeLessThan(MOST_DRAWN / 2 * 0.8), expect(cast).toBeLessThan(MOST_CAST * 0.8);
      expect(shown).toBeGreaterThan(100);
      // far from there nothing has a record, and every record is free again
      things.update(2, new THREE.Vector3(5000, 30, 5000));
      expect(things.count).toMatchObject({ tiles: 0, there: 0, shown: 0 });
      expect(things.tiles.size).toBe(tiles.length);
      const free = (things as unknown as { free: number[] }).free;
      expect(new Set(free).size).toBe(MOST_THINGS - 1);
      expect(free).toHaveLength(MOST_THINGS - 1);
      for (const t of tiles) things.remove(t);
      expect(things.tiles.size).toBe(0);
      things.dispose();
    });

    it('are fewer at a lower quality, and always the same ones', () => {
      const t = near(-6, 4), at = (detail: number) => {
        const things = new Things(files(), { detail, shadows: false }), eye = new THREE.Vector3(t.x + 64, 40, t.z + 64);
        things.add(t), things.dress({ night: 1, rain: 0 }), things.update(0, eye);
        return new Set(things.tiles.get(t.key)!.mine!.map((s) => things.item[s]));
      };
      const [medium, high, ultra] = [1, 2, 3].map(at);
      expect(ultra.size).toBe(t.data.loose!.length / PUT);
      expect(medium.size).toBeLessThan(high.size), expect(high.size).toBeLessThan(ultra.size);
      expect([...medium].every((i) => high.has(i))).toBe(true);
    });

    it('are not there where one of the town\'s cars stands parked, whenever that is told', () => {
      const t = near(-6, 4), loose = t.data.loose!, eye = new THREE.Vector3(t.x + 64, 40, t.z + 64), at = (n: number, what: number) => loose[n * PUT + what];
      // (a car whose middle is a metre beside a bicycle, across it; a tile that begins under its other end)
      const n = Array.from({ length: loose.length / PUT }, (_, i) => i).find((i) => at(i, AT.kind) === THING.bicycle && at(i, AT.when) & WHEN.night)!, x = t.x + at(n, AT.x), z = t.z + at(n, AT.z), car = Float32Array.of(x + 1, z, 0.4, 0.5);
      const there = (early: boolean, late = !early) => {
        const things = new Things(files(), { detail: 3, shadows: false }), found: number[] = [];
        if (early) things.parked(car);
        things.add(t), things.dress({ night: 1, rain: 0 }), things.update(0, eye);
        if (late) things.parked(car), things.update(1, eye);
        things.near(t.x, t.z, t.x + TILE, t.z + TILE, found);
        return { at: found.map((s) => things.item[s] / PUT).sort((a, b) => a - b), shown: things.count.shown };
      };
      const early = there(true), late = there(false), free = there(false, false), gone = free.at.filter((i) => !early.at.includes(i));
      expect(free.at).toHaveLength(Array.from({ length: loose.length / PUT }, (_, i) => at(i, AT.when) & WHEN.night && !KINDS[at(i, AT.kind)].flat).filter(Boolean).length);
      expect(gone).toContain(n);
      expect(late).toEqual(early), expect(free.shown - early.shown).toBe(gone.length);
      // and what was knocked over before the car was told does not come back into it
      const things = new Things(files(), { detail: 3, shadows: false }), found: number[] = [];
      things.add(t), things.dress({ night: 1, rain: 0 }), things.update(0, eye);
      const s = things.tiles.get(t.key)!.mine!.find((s) => things.item[s] / PUT === n)!;
      things.gone(s), things.parked(car), things.back(s), things.near(x - 0.01, z - 0.01, x + 0.01, z + 0.01, found);
      expect(found).not.toContain(s), expect(things.lie.size).toBe(0);
      // (whoever is further from it than both reach stands where he did)
      expect(gone.every((i) => Math.hypot(t.x + at(i, AT.x) - car[0], t.z + at(i, AT.z) - car[1]) < 2.6 + 1.2)).toBe(true);
      expect(free.at.filter((i) => Math.hypot(t.x + at(i, AT.x) - car[0], t.z + at(i, AT.z) - car[1]) < 0.9).every((i) => gone.includes(i))).toBe(true);
    });
  });
});
