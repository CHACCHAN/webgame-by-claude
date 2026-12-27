import { describe, expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial, PlaneGeometry, Raycaster, Texture, Vector3 } from 'three';
import { COURSES } from '../track/courses';
import { inKirifuriTown, KIRIFURI_F1 } from '../track/kirifuriTown';
import { Track } from '../track/Track';
import { roadBeyond } from '../track/roadEnds';
import { buildTerrain } from '../track/terrain';
import { smoothstep } from '../util/math';
import { buildTurbines } from './TrackScenery';
import { Forest, type PlantModel } from './vegetation';
import { canopyCover, cityWeight, COVER_SETS, crestThickets, plantCover, plantTrees, roadViews, rootingPoint, SCRUB_SETS, settleStones, SPECIES, TREE_SETS, turbineClearings, UNDER_EYE, UNDER_SETS, vegetationFiles, vergeGrowth, viewLimiter } from './vegetationPlanting';
import { soilPocket } from './vegetationPlantingBank';

describe('vegetation planting', () => {
  it('keeps the atlas row, lean and LOD independent and baked crowns out of the live map', () => {
    const quad = new PlaneGeometry();
    const model: PlantModel = {
      id: 'sugi', leaf: new Texture(), leafN: null, imp: new Texture(), impN: null,
      variants: [0, 1, 2].map((i) => ({
        lods: [null, null, quad], hull: quad,
        impostor: { half: 3 + i, height: 17 + i, base: -0.3, cell: [0, i / 3, 1 / 8, 1 / 3] },
      })),
      tris: [[0, 0, 2], [0, 0, 2], [0, 0, 2]],
    };
    const plants = [true, 'baked' as const, false].map((casts, i) => ({
      species: 0, variant: i, x: 1 + i, y: 0, z: 0, yaw: 0, scale: 1, girth: 1, tint: 0.5, seed: 0.5, casts,
      lean: 1 - i * 0.5, small: 1 + i * 0.3,
    }));
    const forest = new Forest([{ model, look: {} }], plants, { ranges: [0, 0, 120], shadows: 60, prepass: true });
    forest.update(new Vector3());
    expect(forest.stats().levels[3].instances).toBe(1);
    const cards = forest.group.getObjectByName('sugi-impostors') as Mesh;
    const frame = cards.geometry.getAttribute('instC');
    expect(cards.geometry.hasAttribute('instD')).toBe(false);
    expect(cards.userData.kin.cell.toArray()).toEqual([0, 1 / 8, 1 / 3]);
    for (let i = 0; i < 3; i++) {
      const packed = cards.geometry.getAttribute('instB').getW(i);
      expect(Math.floor(packed / 8)).toBe(i);
      expect(packed % 8).toBe([7.5, 4.5, 0.5][i]);
      const mesh = forest.group.getObjectByName(`sugi-v${i}-lod2`) as Mesh;
      expect(mesh.geometry.getAttribute('instB').getW(0)).toBe(packed);
      expect(frame.getX(i)).toBe(3 + i);
      expect(frame.getY(i)).toBe(17 + i);
      expect(frame.getZ(i)).toBeCloseTo(-0.3);
      expect(frame.getW(i)).toBeCloseTo(i / 3);
    }
    const shadow = forest.group.getObjectByName('sugi-v0-shadow') as Mesh;
    expect(shadow.geometry.getAttribute('instB').getW(0)).toBe(7.5);
  });

  it('keeps the 5% fringe of each rotated town, including the narrow harbour', () => {
    for (const { landform } of Object.values(COURSES)) for (const c of landform.cities) {
      const town = { ...landform, cities: [c] };
      const ca = Math.cos(c.angle), sa = Math.sin(c.angle);
      for (const r of [0.8, 0.95, 1.04, 1.06]) for (let k = 0; k < 16; k++) {
        const x = r * c.rx * Math.cos(k * Math.PI / 8), z = r * c.rz * Math.sin(k * Math.PI / 8);
        expect(cityWeight(town, c.x + x * ca - z * sa, c.z + x * sa + z * ca)).toBeCloseTo(smoothstep(1.05, 0.8, r), 12);
      }
    }
  });

  it('places roots on the two rendered triangles, including their common edge', () => {
    // Only the fourth corner is raised. Bilinear heights would already rise on the first triangle.
    const g = { x0: -4, z0: 8, nx: 2, nz: 2, cell: 4, heights: new Float32Array([2, 2, 2, 6]) };
    expect(rootingPoint(g, -3, 9)).toMatchObject({ y: 2, steep: 0 });
    expect(rootingPoint(g, -1, 9).y).toBe(2);
    expect(rootingPoint(g, 0, 12).y).toBe(6);
    const raised = rootingPoint(g, -1, 11);
    expect(raised.y).toBe(4);
    expect(raised.nx).toBeCloseTo(-1 / Math.sqrt(3));
    expect(raised.nz).toBeCloseTo(raised.nx);
  });

  it('shades the ground under each crown, with a soft edge and overlapping branches', () => {
    const g = { x0: -8, z0: -8, nx: 5, nz: 5, cell: 4, heights: new Float32Array(25) };
    const { add, cover } = canopyCover(g);
    add(0, 0, 2);
    const single = cover.slice();
    expect(single[12]).toBe(255);
    expect(single[13]).toBeGreaterThan(0);
    expect(single[13]).toBeLessThan(255);
    expect(single[14]).toBe(0);
    add(8, 0, 2);
    expect(cover[13]).toBeGreaterThan(single[13]);
    expect(cover[12]).toBe(255);
    expect(cover[14]).toBe(255);
    const both = cover.slice();
    add(-100, 400, 5);
    expect(cover).toEqual(both);
  });

  it('keeps the thin parts of a verge grassy and fills in the lush patches without spreading into a clearing', () => {
    const track = new Track({ ...COURSES['oboro-downhill'].design, start: { x: 0, y: 0, z: 0, heading: 0 }, baseWidth: 10, segs: [{ len: 512, g: 0 }] });
    const grid = { x0: -48, z0: 0, nx: 25, nz: 129, cell: 4, heights: new Float32Array(25 * 129) };
    const terrain = { near: grid, far: grid, landform: { ...COURSES['oboro-downhill'].landform, waterLevel: null }, heightAt: () => 0, roadDistAt: Math.abs };
    const clearing = { x: -9, z: 160, r: 5 };
    const { under } = plantCover(track, terrain, 0, [clearing], [], ['kusa'], { style: 'autobahn', undergrowth: 1 });
    const counts = new Uint16Array(track.length);
    for (const p of under) {
      if (p.x < 0 && p.x > -11.4) counts[Math.floor(p.z)]++;
    }
    const mean = (lush: boolean) => {
      const samples = Array.from(counts).filter((_, s) => (lush ? vergeGrowth(-8.45, s) > 0.8 : vergeGrowth(-8.45, s) < 0.2));
      return samples.reduce((a, b) => a + b, 0) / samples.length;
    };
    expect(mean(false)).toBeGreaterThan(5);
    expect(mean(true)).toBeGreaterThan(mean(false) * 1.6);
    expect(under.every((p) => (p.x - clearing.x) ** 2 + (p.z - clearing.z) ** 2 >= clearing.r ** 2)).toBe(true);
    expect(under.every((p) => p.y < 0 && p.y > -0.12)).toBe(true);
  });

  // (an airfield in the desert has no forest: its sets are empty and nothing is planted)
  for (const course of Object.values(COURSES).filter((c) => TREE_SETS[c.style].length > 0)) {
    const track = new Track(course.design);
    const terrain = buildTerrain(track, course.landform);
    const ids = TREE_SETS[course.style];

    if (course.id === 'kirifuri-lakeside') it('keeps the crowns at the forest edge below the lake view at 396 m', () => {
      const view = roadViews(track, terrain)[396 / 12], sector = 2;
      expect((view.open >> sector) & 1).toBe(1);
      const direction = (sector + 0.5) * Math.PI / 8;
      const limit = viewLimiter(track, terrain);
      // The trees at the forest's edge: their trunks stand beside the view, or in the 4 m square outside it, their crowns reach into it.
      let beside = 0;
      for (const density of [0.45, 0.7]) {
        const plants = plantTrees(terrain, density, course.style, ids, { views: limit });
        const edge = plants.filter((p) => {
          const along = (p.x - view.x) * Math.cos(direction) + (p.z - view.z) * Math.sin(direction), across = (p.z - view.z) * Math.cos(direction) - (p.x - view.x) * Math.sin(direction);
          return along > 8 && along < 40 && Math.abs(across) < along * Math.tan(Math.PI / 16) + 3;
        });
        expect(edge.length).toBeGreaterThan(2);
        for (const tree of edge) {
          if (limit(tree.x, tree.z) === Infinity) beside++;
          const along = (tree.x - view.x) * Math.cos(direction) + (tree.z - view.z) * Math.sin(direction);
          expect(tree.y + tree.scale * SPECIES[ids[tree.species]].tall!).toBeLessThan(view.y + 1.5 - along * view.drop[sector]);
        }
      }
      expect(beside).toBeGreaterThan(0);
    });

    it(`${course.id}: no tree beside the road stands next to its twin`, () => {
      const near = plantTrees(terrain, 0.7, course.style, ids, {}).filter((p) => p.order! < 45 && ids[p.species] !== 'akamatsu');
      expect(near.length).toBeGreaterThan(600);
      const angle = (a: number, b: number) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      let pairs = 0, twins = 0, alike = 0;
      for (let i = 0; i < near.length; i++) for (let j = 0; j < i; j++) {
        const a = near[i], b = near[j];
        if (a.species !== b.species || Math.abs(a.x - b.x) > 9 || Math.hypot(a.x - b.x, a.z - b.z) > 9) continue;
        pairs++;
        if (a.variant % 3 !== b.variant % 3) continue;
        twins++;
        if (angle(a.yaw, b.yaw) < Math.PI / 5) alike++;
      }
      // (by the dice a third of all neighbours had one shape)
      expect(twins / pairs).toBeLessThan(0.24);
      expect(alike / pairs).toBeLessThan(0.05);
    });

    if (course.style === 'touge') it(`${course.id}: matches all sight lines exactly, including overlapping views`, () => {
      const views = roadViews(track, terrain), limit = viewLimiter(track, terrain);
      const { x0, z0, nx, nz, cell } = terrain.near;
      const expected: number[] = [], actual: number[] = [];
      // A stride coprime to the eight-sample block visits edges and corners too.
      // Scan every viewpoint in road order, with no bounds or cache.
      for (let j = 0; j < nz; j += 11) for (let i = 0; i < nx; i += 11) {
        const x = x0 + i * cell, z = z0 + j * cell, h = terrain.heightAt(x, z);
        let top = Infinity;
        for (const v of views) {
          const dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz);
          if (d < 4 || d > 260 || h > v.y + 1.5 - 0.012 * d) continue;
          const k = Math.floor((Math.atan2(dz, dx) / (Math.PI * 2) + 1) * 16) % 16;
          if ((v.open & (1 << k)) && d <= v.reach[k]) top = Math.min(top, v.y + 1.5 - 0.2 - v.drop[k] * d);
        }
        expected.push(top);
        actual.push(limit(x, z));
      }
      expect(expected.some(Number.isFinite)).toBe(true);
      expect(actual).toEqual(expected);
    });

    if (course.id === 'tenrou-skyline') it('supports the turbine rings and transformer slabs without changing terrain heights', () => {
      const sites = turbineClearings(terrain);
      expect(sites.length).toBe(course.landform.features.turbines!.length);
      const heights = [terrain.near, terrain.far].map((g) => g.heights.slice());
      const banks = buildTurbines(terrain, [], new MeshStandardMaterial()).group.getObjectByName('turbine-banks')!;
      const ray = new Raycaster();
      ray.ray.direction.set(0, -1, 0);
      for (const { x, z } of sites) {
        const base = terrain.heightAt(x, z) - 1;
        const support = (u: number, v: number) => {
          // Test the footprint in the model's frame, including the slab's downhill corners.
          const p = new Vector3(u, 10, v).applyAxisAngle(new Vector3(0, 1, 0), 0.6);
          ray.ray.origin.set(x + p.x, base + p.y, z + p.z);
          const level = ray.intersectObject(banks)[0]?.point.y;
          expect(level).toBeGreaterThan(base - 0.6);
          expect(level).toBeLessThan(base + 0.18);
        };
        for (let i = 0; i < 32; i++) support(3.3 * Math.cos(i * Math.PI / 16), 3.3 * Math.sin(i * Math.PI / 16));
        for (const u of [-6.9, -3.5]) for (const v of [-0.25, 2.65]) support(u, v);
      }
      for (const [i, g] of [terrain.near, terrain.far].entries()) expect(g.heights.every((h, j) => h === heights[i][j])).toBe(true);
    });

    it(`${course.id}: a forest of every species, within the budget, none on the road`, () => {
      const plants = plantTrees(terrain, 1, course.style, ids);
      // (the mesh levels and the impostor buffers are sized for this order of magnitude)
      expect(plants.length).toBeGreaterThan(30000);
      expect(plants.length).toBeLessThan(220000);
      const seen = new Set<number>();
      let near = 0;
      for (const p of plants) {
        expect(Number.isFinite(p.x + p.y + p.z + p.scale + p.yaw)).toBe(true);
        seen.add(p.species);
        const d = terrain.roadDistAt(p.x, p.z);
        // far from the road the terrain knows no distance (NaN / Infinity): those are impostors only
        if (d < 330) near++;
        else expect(p.far).toBe(true);
      }
      expect(seen.size).toBe(ids.length);
      // the trees that can come within the mesh levels' reach are the smaller part
      expect(near).toBeLessThan(90000);
    });

    it(`${course.id}: bushes, rocks and undergrowth beside the road`, () => {
      const c = plantCover(track, terrain, 1, [], COVER_SETS[course.style], UNDER_SETS[course.style], { undergrowth: 1, style: course.style });
      expect(c.cover.length).toBeGreaterThan(2000);
      expect(c.under.length).toBeGreaterThan(30000);
      expect(c.under.length).toBeLessThan(300000);
      for (const plant of [...c.cover, ...c.under]) {
        expect(Number.isFinite(plant.x + plant.y + plant.z + plant.scale)).toBe(true);
        // nothing grows on the carriageway (the terrain's distance to the centreline is a coarse grid: a margin)
        expect(terrain.roadDistAt(plant.x, plant.z)).toBeGreaterThan(2.5);
      }
      const rocks = c.cover.filter(p => COVER_SETS[course.style][p.species] === 'iwa');
      for (const rock of rocks) {
        const g = rootingPoint(terrain.near, rock.x, rock.z);
        expect(rock.embed).toBeGreaterThan(0);
        expect(rock.embed).toBeLessThan(2);
        expect(rock.y + rock.embed! * rock.scale).toBeCloseTo(g.y, 6);
      }
      if (course.style === 'touge') expect(rocks.length).toBeGreaterThan(0);
      expect(plantCover(track, terrain, 1, [], COVER_SETS[course.style], UNDER_SETS[course.style], { undergrowth: 0, style: course.style }).under.length).toBe(0);
    });
  }

  // what each pass is known for: the sea and the harbour town under oboro, the lake of kirifuri
  for (const course of Object.values(COURSES).filter((c) => ['oboro-downhill', 'kirifuri-lakeside'].includes(c.id))) {
    // (tenrou looks out all round: its own test below)
    it(`${course.id}: the road looks out, and no tree stands in the view`, () => {
      const track = new Track(course.design);
      const terrain = buildTerrain(track, course.landform);
      const ids = TREE_SETS[course.style];
      const views = roadViews(track, terrain);
      const open = views.filter((v) => v.open).length / views.length;
      expect(open).toBeGreaterThan(0.6);
      // (a view is to one side, but for a causeway in the lake: the mountain side keeps its forest)
      const bits = (n: number) => n.toString(2).split('1').length - 1;
      expect(views.reduce((sum, v) => sum + bits(v.open), 0) / views.length).toBeLessThan(7);
      const limit = viewLimiter(track, terrain);
      const plants = plantTrees(terrain, 1, course.style, ids, { views: limit });
      let near = 0, grown = 0;
      const high = (p: { species: number; scale: number }) => SPECIES[ids[p.species]].tall! * p.scale > 12;
      for (const p of plants) {
        const d = terrain.roadDistAt(p.x, p.z);
        if (!(d < 40)) continue;
        near++;
        if (high(p)) grown++;
        // Check the rendered surface even where the height query is bilinear.
        const ground = rootingPoint(terrain.near, p.x, p.z);
        expect(p.y).toBeLessThanOrEqual(ground.y + 1e-5);
        // (planted a little into the ground: the top is no higher than this)
        expect(p.y + SPECIES[ids[p.species]].tall! * p.scale).toBeLessThanOrEqual(limit(p.x, p.z) + 0.01);
      }
      // the forest is still there: by the road on the mountain side, and all of it behind
      const all = plantTrees(terrain, 1, course.style, ids);
      expect(near).toBeGreaterThan(1200);
      // (the valley side keeps trees too, but low ones: the tall trees by the road are fewer)
      expect(grown).toBeLessThan(all.filter((p) => terrain.roadDistAt(p.x, p.z) < 40 && high(p)).length * 0.8);
      expect(plants.length).toBeGreaterThan(all.length * 0.9);
      // the bushes at the road's edge stay under the eye there
      const coverIds = COVER_SETS[course.style];
      const c = plantCover(track, terrain, 1, [], coverIds, [], { undergrowth: 0, style: course.style, views: limit });
      expect(c.cover.length).toBeGreaterThan(1500);
      // quality ultra's scrub comes after them all, so that nothing else moves: on slopes, near the road, under the views
      const crowns = canopyCover(terrain.near);
      for (const p of plants) if (!p.far) crowns.add(p.x, p.z, 1.6 * p.scale * p.girth);
      const scrubIds = [...coverIds, ...SCRUB_SETS[course.style]];
      const banks = plantCover(track, terrain, 1, [], scrubIds, [], { undergrowth: 0, style: course.style, views: limit, banks: crowns.cover }).cover;
      expect(banks.slice(0, c.cover.length)).toEqual(c.cover);
      const scrub = banks.slice(c.cover.length);
      expect(scrub.length).toBeGreaterThan(2000);
      expect(scrub.length).toBeLessThan(60000);
      // (quality high: some of it, on the same ground)
      if (course.id === 'oboro-downhill') {
        const some = plantCover(track, terrain, 1, [], scrubIds, [], { undergrowth: 0, style: course.style, views: limit, banks: crowns.cover, share: 0.45 }).cover.length - c.cover.length;
        if (process.env.COUNT) console.log('at high', some);
        expect(some).toBeGreaterThan(scrub.length * 0.15);
        expect(some).toBeLessThan(scrub.length * 0.5);
      }
      if (process.env.COUNT) console.log(course.id, 'scrub', scrub.length, 'level', scrub.filter((p) => rootingPoint(terrain.near, p.x, p.z).steep < 0.28).length);
      // (a wood's edge against the sky closes too: young trees and bushes under the crowns of a crest, none beside the road)
      const crest = new Set<string>();
      if (!course.landform.features.turbines?.length) crestThickets(terrain, crowns.cover, (g) => crest.add(`${g.x},${g.z}`));
      if (course.id === 'oboro-downhill') expect(scrub.filter((p) => crest.has(`${p.x},${p.z}`)).length).toBeGreaterThan(500);
      for (const p of scrub) {
        expect(['sasa', 'yabu', 'kuzu']).toContain(scrubIds[p.species]);
        expect(terrain.roadDistAt(p.x, p.z)).toBeLessThan(150);
        // (level ground only where no crown shades it, but for a wood's edge beside the road, which closes down to the ground)
        const { steep } = rootingPoint(terrain.near, p.x, p.z), grid = terrain.near;
        const over = crowns.cover[Math.round((p.z - grid.z0) / grid.cell) * grid.nx + Math.round((p.x - grid.x0) / grid.cell)];
        if (steep < 0.27 && terrain.roadDistAt(p.x, p.z) > 19 && !crest.has(`${p.x},${p.z}`)) expect(over).toBeLessThan(25);
        // (what is lower than a driver's eye is in nobody's way)
        const root = rootingPoint(terrain.near, p.x, p.z).y;
        expect(p.y + SPECIES[scrubIds[p.species]].tall! * p.scale).toBeLessThanOrEqual(Math.max(limit(p.x, p.z) + 0.11, root + UNDER_EYE + 0.01));
        // (bamboo grass keeps its own size: a leaf is 25 cm long)
        if (scrubIds[p.species] === 'sasa') expect(p.scale).toBeLessThan(1);
      }
      // a cutting is closed over by creepers; bamboo grass grows where it is gentler
      const steepOnes = scrub.filter((p) => rootingPoint(terrain.near, p.x, p.z).steep > 0.95), of = (id: string) => steepOnes.filter((p) => scrubIds[p.species] === id).length;
      if (steepOnes.length > 200) {
        expect(of('kuzu')).toBeGreaterThan(steepOnes.length * 0.3);
        expect(of('sasa')).toBeLessThan(steepOnes.length * 0.15);
      }
      if (course.id === 'oboro-downhill') {
        const brush = c.cover.filter(p => p.lean && coverIds[p.species] !== 'iwa');
        const roots = new Set<string>();
        let pairs = 0;
        for (const [i, p] of brush.entries()) {
          roots.add(p.x + ',' + p.z);
          if (!i) continue;
          const q = brush[i - 1], dx = p.x - q.x, dz = p.z - q.z;
          const length = Math.hypot(dx, dz), normal = rootingPoint(terrain.near, q.x, q.z);
          if (length > 1.5 && length < 3 && Math.abs(normal.nx * dx + normal.nz * dz) < 1e-6) pairs++;
        }
        expect(roots.size).toBe(brush.length);
        expect(pairs).toBeGreaterThan(1000);
      }
      if (course.id === 'kirifuri-lakeside') {
        const { x, z, yaw } = KIRIFURI_F1.hotel;
        const behind = (p: { x: number; z: number }) => {
          const across = (p.x - x) * Math.cos(yaw) - (p.z - z) * Math.sin(yaw);
          const depth = (p.x - x) * Math.sin(yaw) + (p.z - z) * Math.cos(yaw);
          return Math.abs(across) < 105 && depth < 0 && depth > -60;
        };
        expect(plants.filter(behind).length).toBeGreaterThan(120);
        expect(c.cover.filter(behind).length).toBeGreaterThan(100);
        expect(plants.some((p) => inKirifuriTown(p.x, p.z, 3))).toBe(false);
        expect(c.cover.some((p) => inKirifuriTown(p.x, p.z, 0.5))).toBe(false);
        // On the inner wall the forest breaks into low groups. Count height
        // above the actual triangles, including the part of the trunk buried.
        let cliff = 0, scrub = 0, clearance = Infinity;
        for (const p of plants) {
          const d = terrain.roadDistAt(p.x, p.z);
          if (!(d < 330)) continue;
          clearance = Math.min(clearance, d);
          const g = rootingPoint(terrain.near, p.x, p.z);
          if (g.steep < 2) continue;
          cliff++;
          if (p.y + SPECIES[ids[p.species]].tall! * p.scale - g.y < 7 && (p.lean ?? 0) > 0.25) scrub++;
        }
        expect(clearance).toBeGreaterThanOrEqual(10.5);
        expect(cliff).toBeGreaterThan(250);
        expect(scrub).toBeGreaterThan(cliff * 0.5);
      }
      for (const p of c.cover) {
        const tall = SPECIES[coverIds[p.species]].tall;
        // (what is lower than the eye stands in no view)
        if (tall && tall * p.scale > 1.01) expect(p.y + tall * p.scale).toBeLessThanOrEqual(limit(p.x, p.z) + 0.11);
      }
    });
  }

  it('tenrou-skyline: the ridge looks out all round and is not shaved for it', () => {
    const course = COURSES['tenrou-skyline'];
    const track = new Track(course.design);
    const terrain = buildTerrain(track, course.landform);
    const ids = TREE_SETS[course.style];
    const limit = viewLimiter(track, terrain);
    const plants = plantTrees(terrain, 1, course.style, ids, { views: limit });
    const sites = turbineClearings(terrain);
    const outside = (p: { x: number; z: number }) => !sites.some((s) => (p.x - s.x) ** 2 + (p.z - s.z) ** 2 < s.r ** 2);
    expect(plants.every(outside)).toBe(true);
    const g = terrain.near;
    expect(plants.every(({ x, y, z }) => {
      const near = x >= g.x0 && x <= g.x0 + (g.nx - 1) * g.cell && z >= g.z0 && z <= g.z0 + (g.nz - 1) * g.cell;
      return y <= rootingPoint(near ? g : terrain.far, x, z).y;
    })).toBe(true);
    let near = 0, low = 0, high = 0, stunted = 0, clearance = Infinity;
    const turns = SPECIES.akamatsu.look.sharedYaw!;
    for (const p of plants) {
      const d = terrain.roadDistAt(p.x, p.z);
      if (!(d < 260)) continue;
      clearance = Math.min(clearance, d);
      const top = SPECIES[ids[p.species]].tall! * p.scale;
      expect(p.y + top).toBeLessThanOrEqual(limit(p.x, p.z) + 0.01);
      const y = rootingPoint(g, p.x, p.z).y;
      if (y >= terrain.landform.treeLine + 20) {
        high++;
        if (p.y + top - y < 6) stunted++;
      }
      // On the wide hairpins a low bough of the shared pine used to reach across the rail.
      if (d < 11 && ids[p.species] === 'akamatsu' && p.scale * p.girth > 0.65) {
        const turn = turns[p.variant % turns.length];
        const yaw = p.yaw + turn;
        if (turn) expect(terrain.roadDistAt(p.x + 4 * Math.cos(yaw), p.z - 4 * Math.sin(yaw))).toBeGreaterThan(d + 3);
      }
      if (d >= 120) continue;
      near++;
      if (top < 10) low++;
    }
    expect(clearance).toBeGreaterThanOrEqual(10.5);
    expect(high).toBeGreaterThan(100);
    expect(stunted).toBeGreaterThan(high * 0.85);
    // trees stand within sight of the road, most of them kept low: under the views, and stunted near the tree line
    expect(near).toBeGreaterThan(2500);
    expect(low).toBeGreaterThan(near * 0.4);
    // and where none may stand the ground has its thickets
    const coverIds = COVER_SETS[course.style];
    const c = plantCover(track, terrain, 1, sites, coverIds, [], { undergrowth: 0, style: course.style, views: limit });
    expect(c.cover.every(outside)).toBe(true);
    expect(c.cover.length).toBeGreaterThan(12000);
    expect(c.cover.length).toBeLessThan(45000);
    // On the exposed faces, scrub follows the pockets in the rock. A
    // runner stands close to its parent on its own triangle, below the view.
    // (the banks the road stands on beyond the course's ends are steep as well: counted for themselves)
    let bushes = 0, pairs = 0, pockets = 0;
    const ends = roadBeyond(track, terrain.landform.ends).flatMap((b) => Array.from({ length: b.count / 10 }, (_, i) => [b.pos[i * 30], b.pos[i * 30 + 2]]));
    for (const [i, p] of c.cover.entries()) {
      const tall = SPECIES[coverIds[p.species]].tall;
      if (!tall || ends.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 140)) continue;
      const root = rootingPoint(g, p.x, p.z);
      if (root.steep < 1.2) continue;
      bushes++;
      pockets += soilPocket(p.x, root.y, p.z);
      expect(p.y).toBeLessThanOrEqual(root.y);
      if (tall * p.scale > 1.01) expect(p.y + tall * p.scale).toBeLessThanOrEqual(limit(p.x, p.z) + 0.11);
      const q = c.cover[i - 1];
      if (q && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 2) pairs++;
    }
    // At density one there were 179 plants on these steep faces. Keep
    // the population while changing its distribution along the contours.
    expect(bushes).toBeGreaterThan(125);
    expect(bushes).toBeLessThan(240);
    expect(pairs / bushes).toBeGreaterThan(0.16);
    expect(pockets / bushes).toBeGreaterThan(0.58);
  });

  it('a motorway at ultra: hedges and a wood\'s own floor come after everything else, never on the mown strip', () => {
    const course = COURSES.autobahn, track = new Track(course.design), terrain = buildTerrain(track, course.landform);
    const ids = [...COVER_SETS.autobahn, ...SCRUB_SETS.autobahn], opts = { undergrowth: 0, style: 'autobahn', rocks: false } as const;
    const plain = plantCover(track, terrain, 0.6, [], ids, [], opts).cover;
    const wood = (s: number) => s > 1000 && s < 1400;
    const full = plantCover(track, terrain, 0.6, [], ids, [], { ...opts, hedges: true, wood }).cover;
    expect(full.slice(0, plain.length)).toEqual(plain);
    const belts = plantCover(track, terrain, 0.6, [], ids, [], { ...opts, hedges: true }).cover;
    expect(belts.length).toBeGreaterThan(plain.length + 1500);
    // (closed under the trees; elsewhere only what is too steep for the mower)
    expect(full.length).toBeGreaterThan(belts.length + 400);
    expect(full.length).toBeLessThan(45000);
    const at = { index: 0, s: 0, lateral: 0, height: 0 } as ReturnType<Track['project']>;
    for (const p of full.slice(plain.length)) {
      track.project(p.x, p.y, p.z, -1, at);
      const width = track.width[Math.min(track.count - 1, Math.max(0, Math.round(at.s)))] / 2;
      expect(Math.abs(at.lateral)).toBeGreaterThan(width + 6);
    }
  });

  it('stones on a cutting lie in its hollows, sunk to the shoulders, and no bush stands there alone; on level ground nothing moves', () => {
    const course = COURSES['oboro-downhill'], track = new Track(course.design), terrain = buildTerrain(track, course.landform);
    const ids = COVER_SETS.touge, stone = ids.indexOf('iwa');
    const before = plantCover(track, terrain, 1, [], ids, [], { undergrowth: 0, style: 'touge' }).cover;
    const was = new Map(before.map((p) => [p, { y: p.y, embed: p.embed }]));
    const after = settleStones(before, stone, terrain.near);
    const steep = (p: { x: number; z: number }) => rootingPoint(terrain.near, p.x, p.z).steep;
    const faces = (l: typeof before) => l.filter((p) => p.species === stone && steep(p) > 0.95).length;
    expect(faces(after)).toBeGreaterThan(20);
    expect(faces(after)).toBeLessThan(faces(before) * 0.5);
    // (what is taken out of the bushes stood on a steep face, and most of them stay)
    const left = new Set(after), gone = before.filter((p) => p.species !== stone && !left.has(p));
    for (const p of gone) expect(steep(p)).toBeGreaterThan(0.55);
    expect(gone.length).toBeGreaterThan(0);
    expect(gone.length).toBeLessThan(before.filter((p) => p.species !== stone).length * 0.1);
    for (const p of after) {
      const old = was.get(p)!;
      if (p.species !== stone || steep(p) < 0.5) expect(p.y).toBe(old.y);
      else {
        expect(p.y).toBeLessThanOrEqual(old.y);
        expect(p.y + p.embed! * p.scale).toBeCloseTo(old.y + old.embed! * p.scale, 6);
      }
    }
  });

  it('every species a course asks for has its numbers', () => {
    for (const style of ['touge', 'autobahn'] as const) for (const id of vegetationFiles(style, true, true)) expect(SPECIES[id]).toBeDefined();
  });
});
