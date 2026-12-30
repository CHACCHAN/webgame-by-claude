import { WallClearance } from './wallClearance';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BarrierSurvey } from './barrierReflection';
import { bendAtlas, mirrorMaterial, type MirrorScene } from './convexMirror';
import { DS, Track } from '../track/Track';
import type { TerrainData, HeightGrid } from '../track/terrain';
import { buildRoadGeometry, classifySides, SHOULDER } from '../track/roadGeometry';
import { keepClear, roadBeyond, runOn } from '../track/roadEnds';
import { clamp, fbm, lerp, noise2, rng, smoothstep } from '../util/math';
import {
  makeAsphaltNormal,
  makeConcreteTexture,
  plainConcrete,
  makeGroundDetail,
  makeGroundNormal,
  makeRoadTexture,
  makeFoliageTexture,
  makeVendingTexture,
} from './textures';
import { layersLoaded, surfaceImage as photoImage, surfaceTexture as photoTexture, type SurfaceName } from './surfaceTextures';
import { lowGround, lowGroundColours } from './lowGround';
import { DISTANT_COVER, groundMaterial, type GroundDetail, type GroundLook } from './terrainMaterial';
import { rootShade } from './rootShade';
import { cullPassGround, cullRoad } from './groundCull';
import { roadMaterial as roadSurface } from './roadMaterial';
import { dampen } from './seeps';
import { findCorners } from '../track/corners';
import { placeProp, prop, type PropModel } from './props';
import { vendingMachines } from './vendingMachines';
import { beaconPulse, buildBeacons } from './beacons';
import type { CourseId, CourseStyle } from '../track/courses';
import { ChunkedLods } from './instancing';
import { Forest, vegetationFrame, type VegetationQuality } from './vegetation';
import { shadeScene, type ShadeCaster, type ShadeField, type ShadeScene } from './farShade';
import { canopyCover, cityWeight, COVER_SETS, loadedSpecies, OVERHANG_SETS, plantCover, plantOverhang, plantTrees, roadViews, rootingPoint, SCRUB_SETS, scrubOn, settleStones, townWeight, TREE_SETS, turbineClearings, UNDER_SETS, vergeGrowth, viewLimiter } from './vegetationPlanting';
import { plantBankGrass, type AutobahnBanks } from './vegetationPlantingBank';
import type { Planted } from './vegetation';
import { BLADE_FOREST, BLADE_LOOK, MOTORWAY_GRASS, bladeGrass, sowVerge, type VergeStrip } from './nearGrass';
import { PassPower, POWERED } from './passPower';
import type { OverhangOptions } from './vegetationPlanting';
import { buildAutobahnScenery } from './autobahnScenery';
import { GROUND_BACK } from './beamPattern';
import { crossLines } from './crossLine';
import { plainPavement, receiveVehicleShade, type ShadeBody } from './vehicleShade';
import type { ImageClear, MovingLamps } from './wetRoad';
import { LensShapes, lensMaterial, METAL } from './structureMaterials';
import { buildAirbaseScenery } from './airbaseScenery';
import { buildTougeStructures, vendingSite } from './tougeStructures';
import { lakesideTown } from './lakesideTown';
import { gardenGrass, gardenGravel, gardens, gardenTurf } from './townGardens';
import { parkAtLake } from './parkedCars';
import { KIRIFURI_TOWN, KIRIFURI_F1 } from '../track/kirifuriTown';
import { CALDERA, RIDGE } from '../track/landforms';
import { buildTownStreets } from './townStreets';
import { villageYards } from './villageYards';
import { streetLights } from './fixedProps';
import { townPower } from './townWires';
import { clearRoadbed, lampFootings, lampRise, layBridges, layRoadside, layRocksheds, MACHINES, machinesSide, roofSpans, Roadside, Shape, townEntrance, type LampBase } from './roadside';

export interface Lamp {
  position: THREE.Vector3;
  color: THREE.Color;
  /** track distance, for lightmaps and pooling */
  s: number;
  /** where the post's arm points (default: the road's centreline at `s`) */
  aim?: THREE.Vector3;
  /** Unobstructed from the lake. Its final position is at the fixture after buildLampMeshes. */
  lakefront?: boolean;
}

export interface SceneryResult {
  /** Chords of the rail and wall faces seen in a car's paint and glass. */
  barriers?: BarrierSurvey;
  /** Convex glass with a view of the road, so vehicle shade also records the paint and lamps. */
  roadMirrors?: boolean;
  group: THREE.Group;
  lamps: Lamp[];
  roadMaterial: THREE.MeshStandardMaterial;
  /** emissive materials that should brighten at night */
  nightEmissive: THREE.MeshStandardMaterial[];
  /** the near ground's material (its roughness follows the rain) */
  terrainMaterial: THREE.MeshStandardMaterial;
  /**
   * roofs over the road (the rock sheds), for the rain to stop under: quads of 9 floats each, corners a b c d in
   * order (x, z pairs) and the roof slab's top height
   */
  covers: Float32Array;
  /** Extents along the road, shared by the pavement's rain mask and the film camera. */
  roofs: [number, number][];
  /** Fixed lights' visibility, retained with the scenery, including when switching courses. */
  lampDepth?: Uint8Array;
  /** what shades the course (land, trees, roofs), until the game has baked its far shade from it (`render/farShade.ts`) */
  shadeScene?: ShadeScene | null;
  /** the baked shade under the moon and under the morning sun (`Game.buildWorld`) */
  shades?: { moon: ShadeField; sun: ShadeField };
  /** Traffic or parked cars casting local shade. Only the traffic moves independently of the scenery. */
  shadeBodies?: readonly ShadeBody[];
  /** lamps of the scenery's own vehicles (the autobahn's traffic), for their images in the wet road (`render/wetRoad.ts`) */
  movingLamps?: MovingLamps;
  /** the time of day, for those vehicles */
  dress?(p: { lampsOn: number; rain: number }): void;
  /** how much of a lamp's image in the wet road the houses and bridges leave (a town) */
  imageClear?: ImageClear;
  /** `view`: the camera of the picture, when it is one that looks from `cameraPos` (the forest then draws what it sees) */
  update(time: number, cameraPos: THREE.Vector3, view?: THREE.Camera): void;
}

export const SODIUM = new THREE.Color('#ffa850');
export const LED = new THREE.Color('#e4ecff');

export interface SceneryQuality {
  treeDensity: number;
  shadows: boolean;
  /** half the side of the sun's / moon's shadow map (m, `LightRig.keyMap`): the trees inside it throw shadows */
  shadowHalf?: number;
  photoTextures: boolean;
  treeLod: number;
  /** the Blender-made vegetation (render/vegetation.ts); without it, or as `legacy`, the old procedural cedar and lumps */
  vegetation?: VegetationQuality;
  /** 0 (default): the plain materials and shapes; 1–3: the layered ground, road and roadside (store/settings.ts) */
  surfaceDetail?: number;
  /** 'autobahn' / 'airbase': the motorway's or the airfield's own scenery (render/autobahnScenery.ts, airbaseScenery.ts) instead of the mountain road's */
  style?: CourseStyle;
  /** optional course identifier so scenery builders can place course-authentic landmarks */
  courseId?: CourseId;
  /** the course's name for the pass name board at the summit (Japanese, Latin letters) */
  board?: { name: string; roman: string };
}

/** Builds every static mesh along and around the course. */
export function buildScenery(track: Track, terrain: TerrainData, quality: SceneryQuality): SceneryResult {
  if (quality.style === 'autobahn') return buildAutobahnScenery(track, terrain, quality);
  if (quality.style === 'airbase') return buildAirbaseScenery(track, terrain, quality);
  // Build the callback outside the placement scope so the road view cache can go.
  const { scenery, trees, arch, clutter, turbines, tougeStruct, roadsideUpdate, contacts, line } = placePass(track, terrain, quality);
  return {
    ...scenery,
    update(time, cameraPos, view) {
      contacts?.(cameraPos);
      vegetationFrame(time, cameraPos);
      updateTreeLods(trees, cameraPos, view);
      if (arch) updateTreeLods(arch, cameraPos, view);
      updateTreeLods(clutter, cameraPos, view);
      turbines.update(time);
      tougeStruct.update(time);
      roadsideUpdate?.(cameraPos);
      line?.update(cameraPos);
    },
  };
}

function placePass(track: Track, terrain: TerrainData, quality: SceneryQuality) {
  const group = new THREE.Group();
  group.name = 'scenery';
  const sides = classifySides(track, terrain);
  const nightEmissive: THREE.MeshStandardMaterial[] = [];
  const surfaceImage = (n: SurfaceName) => (quality.photoTextures ? photoImage(n) : null);
  const surfaceTexture = (n: SurfaceName, srgb: boolean) => (quality.photoTextures ? photoTexture(n, srgb) : null);

  // the layered materials and the modelled roadside, or (the low setting, or a texture that did not load) the plain ones
  const detail = surfaceDetailOf(quality);
  const mobile = !quality.photoTextures && !quality.surfaceDetail ? lowGround() : null;
  const gridMode = mobile ? 'low' : !!detail;

  // ------------------------------------------------------------------ road
  const town = track.design.id === 'kirifuri-lakeside' ? track.zone.indexOf('finish') : -1;
  const roofs = roofSpans(track);
  // (quality ultra; not on the ridge, which has no hill over it)
  const draining = detail >= 3 && terrain.landform !== RIDGE;
  const roadMaterial = layersLoaded()
    ? (roadSurface({
        markings: 'touge',
        bare: terrain.landform === RIDGE,
        seeps: draining,
        roofs,
        across: [track.startS, track.finishS],
        townFrom: town < 0 ? undefined : town * DS,
        entries: town < 0 ? undefined : [{ ...KIRIFURI_TOWN.access, street: true }, KIRIFURI_F1.access],
      }, detail) as unknown as THREE.MeshStandardMaterial)
    : plainRoadMaterial(surfaceImage, surfaceTexture);
  const beyond = roadBeyond(track, terrain.landform.ends), roadway = runOn(buildRoadGeometry(track), track, beyond);
  if (draining) dampen(roadway, track, sides);
  const road = new THREE.Mesh(roadway, roadMaterial);
  road.receiveShadow = true;
  road.name = 'road';
  cullRoad(road);
  group.add(road);

  // --------------------------------------------------------------- terrain
  const lf = terrain.landform;
  const sites = turbineClearings(terrain);
  // (the road's views: what the vegetation keeps open, and the ground under it there)
  const sights = quality.vegetation && quality.vegetation.tier !== 'legacy' ? roadViews(track, terrain) : undefined;
  const views = sights && viewLimiter(track, terrain, sights);
  const casters: ShadeCaster[] = [];
  const crowns = detail && views ? canopyCover(terrain.near) : undefined;
  // (before the trees, which leave its corridor free; built once everything beside the road has its place)
  const power = detail >= 3 && views && POWERED.has(track.design.id) && prop('utilityPole') ? new PassPower(track, terrain, sides, views) : undefined;
  const trees = buildTrees(terrain, quality.treeDensity, quality.treeLod, {
    vegetation: quality.vegetation, views, shadowHalf: quality.shadowHalf, casters, crowns,
    keep: !views && sites.length ? (x, z) => !sites.some((s) => (x - s.x) ** 2 + (z - s.z) ** 2 < s.r ** 2) : undefined,
    corridor: power?.corridor(), leaning: quality.vegetation?.overhang,
  });
  const canopy = casters.length ? crowns?.cover : undefined;
  const look: GroundLook = {
    grass: lf.treeLine < 1000 ? 'grass' : 'moss', waterLevel: lf.waterLevel,
    planted: !!canopy, ridge: sites.length > 0, woodland: !!canopy && woodedHills(terrain),
  };
  const terrainMat = mobile?.near ?? (detail
    ? (groundMaterial(look, detail) as unknown as THREE.MeshStandardMaterial)
    : plainTerrainMaterial(surfaceTexture));
  const nearMesh = new THREE.Mesh(gridGeometry(terrain.near, terrain, true, gridMode, views, canopy), terrainMat);
  nearMesh.receiveShadow = true;
  nearMesh.name = 'terrain-near';
  group.add(nearMesh);
  const farMat = mobile?.far ?? (detail
    ? (groundMaterial(look, detail, true) as unknown as THREE.MeshStandardMaterial)
    : terrainMat.clone());
  if (!detail) farMat.normalMap = null;
  behindNear(farMat);
  const farMesh = new THREE.Mesh(gridGeometry(terrain.far, terrain, false, gridMode), farMat);
  farMesh.name = 'terrain-far';
  group.add(farMesh);

  const lamps: Lamp[] = [];
  let bases: LampBase[];
  const covers: number[] = [];
  let barriers: BarrierSurvey | undefined;
  let verge: VergeStrip[] | undefined;
  let keepRoot: ReturnType<typeof clearRoadbed>;
  const walls = new WallClearance();
  let roadsideUpdate: ((camera: THREE.Vector3) => void) | null = null;
  if (detail) {
    // ----------------------------------- roadside and structures, modelled
    const rs = new Roadside(track, terrain, {
      detail, shadows: quality.shadows, ground: terrainMat,
      cover: (x, y, z) => look.planted ? [townWeight(terrain, x, z), vergeFloor(x, z)] : groundCover(terrain, x, y, z, views),
      strips: quality.vegetation?.blades,
    });
    for (const l of layRocksheds(rs, sides, covers)) lamps.push({ position: l.position, color: SODIUM.clone(), s: l.s });
    for (const l of layBridges(rs, terrain)) lamps.push({ position: l.position, color: LED.clone(), s: l.s });
    bases = placeLamps(track, sides, lamps);
    layRoadside(rs, sides, bases, walls);
    const built = rs.finish(group, walls);
    nightEmissive.push(...built.nightEmissive);
    barriers = rs.barriers;
    verge = rs.strips;
    roadsideUpdate = built.update;
    keepRoot = built.keepRoot;
  } else {
    keepRoot = clearRoadbed(track, terrain.near, nearMesh.geometry);
    bases = plainRoadside(track, terrain, sides, group, quality, surfaceImage, surfaceTexture, nightEmissive, lamps, covers, walls);
  }

  // Both roadside paths have now finished cutting and stitching the near grid.
  cullPassGround(nearMesh, terrain.near.nx, terrain.near.nz);
  cullPassGround(farMesh, terrain.far.nx, terrain.far.nz, track.pos);

  // ------------------------------------------------------------- lamps
  const parking = town >= 0 && detail >= 2 ? parkAtLake(group, quality.shadows) : undefined;
  if (town >= 0) {
    group.add(lakesideTown(quality.shadows, covers, lamps, SODIUM, LED), buildTownStreets(track, terrain, detail), townPower(quality.shadows));
    if (detail) group.add(villageYards(quality.shadows));
  }
  buildLampMeshes(track, lamps, group, nightEmissive, detail > 0);
  // the pool of light under a lamp (`render/lampField.ts`): the road takes all of it, the ground beside it less
  // (what the two baked light maps gave, 17 and 13)
  roadMaterial.userData.lampBeam = 1;
  terrainMat.userData.lampBeam = 13 / 17;
  // what their grain returns of a headlamp's skimming light (`render/beamPattern.ts` `beamBackNode`)
  roadMaterial.userData.beamBack = GROUND_BACK.asphalt;
  terrainMat.userData.beamBack = GROUND_BACK.verge;
  // the vehicles' shade under the lamps, in the headlights and from the sky (`render/vehicleShade.ts`; not the plain materials of `low`)
  if (detail) for (const m of [roadMaterial, terrainMat]) receiveVehicleShade(m);

  // ------------------------------------------------------------- signs & touge architectural structures
  const mirrors = curveMirrorSpots(track);
  const roadMirrors = buildSigns(track, terrain, sides, group, mirrors, detail, barriers && { barriers, trees: casters, lamps });
  nightEmissive.push(...nightEmissiveSigns);
  const avoid = [...lamps.map((l) => l.position), ...mirrors.map((m) => m.position)];
  const keepOut = buildLandmarks(track, terrain, sides, group, avoid, quality.courseId);
  const tougeStruct = buildTougeStructures(track, terrain, sides, nightEmissive, {
    courseId: quality.courseId,
    bases,
    board: quality.board,
    roadSigns: true,
    detail,
    shadows: quality.shadows,
  });
  group.add(tougeStruct.group);
  keepOut.push(...tougeStruct.keepOut, ...sites, ...keepClear(track, beyond));
  if (town >= 0) for (const { s, side } of [KIRIFURI_TOWN.access, KIRIFURI_F1.access]) {
    const { x, z } = track.pointAt(s, side * (track.widthAt(s) / 2 + SHOULDER + 1));
    keepOut.push({ x, z, r: 7.2 });
  }
  power?.settle([...keepOut, ...avoid.map(({ x, z }) => ({ x, z, r: 1.6 }))]);
  const line = power?.build(quality.shadows);
  if (line) {
    group.add(line.group);
    keepOut.push(...power!.runs.flat().map(({ at }) => ({ x: at.x, z: at.z, r: 0.9 })));
  }

  // ------------------------------------------------------------- trees
  group.add(trees);
  const clutter = buildClutter(track, terrain, quality.treeDensity, surfaceTexture, keepOut, { vegetation: quality.vegetation, views, keepRoot, walls, crowns: crowns?.cover, verge: verge && { strips: verge, bases } });
  const arch = quality.vegetation?.overhang && views && sights ? buildOverhang(track, terrain, quality, casters, {
    views, sights, clear: (at, r) => walls.clear(at, r), corridor: power?.corridor(),
    keepOut: [...keepOut, ...lamps.map(({ position: { x, z } }) => ({ x, z, r: 4 })), ...mirrors.map(({ position: { x, z } }) => ({ x, z, r: 4.5 }))],
  }) : undefined;
  if (arch) group.add(arch);
  walls.release();
  group.add(clutter);
  const turbines = buildTurbines(terrain, nightEmissive, terrainMat);
  group.add(turbines.group);

  const contacts = detail >= 2 ? rootShade(group, terrainMat) : undefined;
  const scenery = {
    group,
    lamps,
    roadMaterial,
    nightEmissive,
    terrainMaterial: terrainMat,
    covers: new Float32Array(covers),
    roofs,
    shadeScene: shadeScene(terrain, casters, covers),
    shadeBodies: parking,
    barriers,
    roadMirrors,
  };
  return { scenery, trees, arch, clutter, turbines, tougeStruct, roadsideUpdate, contacts, line };
}

/** the plain delineators' lens colours (as `roadside.ts`' lenses: `structureMaterials.ts` `lensMaterial`) */
const LENS_ORANGE = [1, 0.42, 0.04] as const, LENS_WHITE = [0.9, 0.9, 0.84] as const;

/** the low setting's roadside: ribbons for the rails, kerbs and walls, the rock sheds and bridges as plain slabs */
export function plainRoadside(
  track: Track,
  terrain: TerrainData,
  sides: ReturnType<typeof classifySides>,
  group: THREE.Group,
  quality: SceneryQuality,
  surfaceImage: (n: SurfaceName) => HTMLImageElement | null,
  surfaceTexture: (n: SurfaceName, srgb: boolean) => THREE.Texture | null,
  nightEmissive: THREE.MeshStandardMaterial[],
  lamps: Lamp[],
  covers: number[],
  clearance: WallClearance,
) {
  const steel = new THREE.MeshStandardMaterial({ color: '#e9ebe8', metalness: 0.55, roughness: 0.38, side: THREE.DoubleSide });
  const postMat = new THREE.MeshStandardMaterial({ color: '#c9ccc8', metalness: 0.5, roughness: 0.45 });
  // A missing layer at higher settings still uses the original photo fallback.
  const low = !quality.surfaceDetail;
  if (low) {
    const [r, g, b, metal, rough] = METAL.galvanised;
    steel.color.setRGB(r, g, b);
    steel.metalness = metal;
    steel.roughness = rough;
    postMat.color.fromArray(METAL.bare);
  }
  const concretePhoto = surfaceImage('concrete_albedo');
  const concreteN = surfaceTexture('concrete_normal', false);
  const cast = low ? plainConcrete(false) : makeConcreteTexture(false, concretePhoto);
  const concreteMat = new THREE.MeshStandardMaterial({ map: cast, normalMap: concreteN, roughness: 0.9 });
  const latticeTex = low ? plainConcrete(true) : makeConcreteTexture(true, concretePhoto);
  const latticeMat = new THREE.MeshStandardMaterial({ map: latticeTex, normalMap: concreteN, roughness: 0.92, side: THREE.DoubleSide });
  for (const m of [steel, postMat, concreteMat, latticeMat]) m.userData.lampBeam = 1;

  const railGeos: THREE.BufferGeometry[] = [];
  const curbGeos: THREE.BufferGeometry[] = [];
  const wallGeos: THREE.BufferGeometry[] = [];
  const posts: THREE.Matrix4[] = [];
  const reflectors: { m: THREE.Matrix4; right: boolean }[] = [];
  const p = new THREE.Vector3();
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(1, 1, 1);
  const bridges = track.zoneRanges('bridge');
  const skipRanges = [...track.zoneRanges('rockshed')];
  const inRockshed = (i: number) => skipRanges.some(([a, b]) => i >= a && i <= b);

  for (const [sideSign, side] of [[1, sides.right], [-1, sides.left]] as const) {
    // contiguous runs of valley / mountain
    let runStart = 0;
    for (let i = 1; i <= track.count; i++) {
      const opening = (s: number) => townEntrance(track, sideSign, s)
        || sideSign === machinesSide(sides.right) && !!side.valley[s] && s >= MACHINES.from && s < MACHINES.to;
      const open = opening(runStart);
      const changed = i === track.count || side.valley[i] !== side.valley[runStart] || opening(i) !== open;
      if (!changed) continue;
      const a = runStart, b = i - 1;
      runStart = i;
      if (open || b - a < 4) continue;
      if (side.valley[a]) {
        // The bridge has its own two rails. Reuse the existing uprights under them.
        railGeos.push(...plainRailSpans(track, a, b, sideSign, bridges, low));
        // (behind the drinks machines the posts go on at the places they have without them, or no delineator, one in five, comes again)
        for (let k = a; k <= b; k += a === MACHINES.to && k % 4 ? 4 - (k % 4) : 4) {
          const deck = track.zone[k] === 'bridge';
          // The named end piers already enclose these uprights.
          if (low && deck && bridges.some(([start, end]) => k === start || k === end)) continue;
          const lat = sideSign * (track.width[k] / 2 + SHOULDER + (deck ? 0.2 : low ? 0.14 : -0.05));
          track.pointAt(k, lat, p);
          tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), track.heading[k]);
          // Sink the shaft through the road skirt. The two lenses sit on its flat faces.
          let centre = deck ? 0.62 : 0.38;
          tmpS.y = 1;
          if (low && !deck) {
            const top = k % 20 === 0 ? 1.01 : 0.8;
            const depth = k === 0 || k >= track.count - 2 ? 0.8 : 0.42;
            tmpS.y = top + depth;
            centre = top - tmpS.y / 2;
          }
          tmpM.compose(p.clone().setY(p.y + centre), tmpQ, tmpS);
          posts.push(tmpM.clone());
          if (k % 20 === 0) {
            if (!low) track.pointAt(k, lat - sideSign * 0.12, p);
            tmpM.compose(p.clone().setY(p.y + 0.95), tmpQ, tmpS);
            reflectors.push({ m: tmpM.clone(), right: sideSign > 0 });
          }
        }
      } else {
        curbGeos.push(curbRibbon(track, a, b, sideSign, low));
        if (!inRockshed(Math.round((a + b) / 2))) {
          const w = retainingWall(track, terrain, a, b, sideSign, low);
          if (w) wallGeos.push(w);
        }
      }
    }
  }
  if (railGeos.length) {
    const rails = new THREE.Mesh(mergeGeometries(railGeos), steel);
    rails.castShadow = quality.shadows;
    rails.receiveShadow = true;
    group.add(rails);
  }
  buildRockshed(track, sides, group, concreteMat, lamps, nightEmissive, covers, clearance, low);
  buildBridge(track, terrain, group, concreteMat, steel, lamps, low);
  const bases = placeLamps(track, sides, lamps);
  const seats = new Shape();
  lampFootings(seats, track, sides, bases, false);
  const pads = seats.geometry();
  if (pads) curbGeos.push(pads);
  if (curbGeos.length) {
    const curbs = new THREE.Mesh(mergeGeometries(curbGeos), concreteMat);
    curbs.receiveShadow = true;
    group.add(curbs);
  }
  if (wallGeos.length) {
    const walls = new THREE.Mesh(mergeGeometries(wallGeos), latticeMat);
    clearance.add(walls.geometry);
    walls.receiveShadow = true;
    group.add(walls);
  }
  const postGeo = low ? new THREE.CylinderGeometry(0.07, 0.07, 1, 6, 1, false, Math.PI / 6)
    : new THREE.CylinderGeometry(0.07, 0.07, 1, 8);
  const postMesh = new THREE.InstancedMesh(postGeo, postMat, posts.length);
  posts.forEach((m, i) => postMesh.setMatrixAt(i, m));
  postMesh.castShadow = quality.shadows;
  group.add(postMesh);
  // the delineators' lenses on the rail, one on each face: they return the headlights (`retroreflect.ts`), white on
  // the road's left, orange on its right; drawn at least `LENS_PX` across as the other paths' are (at 10 cm on a
  // phone's 480 lines a lens is under a pixel from 20 m on, and twinkled)
  const lenses = new LensShapes();
  const ahead = new THREE.Vector3();
  for (const { m, right } of reflectors) {
    p.setFromMatrixPosition(m);
    ahead.set(0, 0, 1).transformDirection(m);
    const face = low ? 0.062 : 0.01;
    for (const k of [1, -1]) lenses.disc(p.clone().addScaledVector(ahead, face * k), ahead.clone().multiplyScalar(k), 0.05, right ? LENS_ORANGE : LENS_WHITE, 10);
  }
  const reflMesh = lenses.mesh(lensMaterial(), 'roadside-reflector');
  if (reflMesh) group.add(reflMesh);

  return bases;
}

/** the low setting's road: the lines painted into one texture over the asphalt photo (or noise) */
function plainRoadMaterial(surfaceImage: (n: SurfaceName) => HTMLImageElement | null, surfaceTexture: (n: SurfaceName, srgb: boolean) => THREE.Texture | null) {
  // scanned asphalt when available (normal/roughness at full resolution, 2.7 m tiles)
  const roadTex = makeRoadTexture(surfaceImage('asphalt_albedo'));
  roadTex.repeat.set(1, 1 / 8);
  const photoN = surfaceTexture('asphalt_normal', false);
  const asphaltN = photoN ?? makeAsphaltNormal();
  if (photoN) asphaltN.repeat.set(4, 3 / 8);
  else asphaltN.repeat.set(3, 1 / 2.4);
  const asphaltR = surfaceTexture('asphalt_rough', false);
  asphaltR?.repeat.copy(asphaltN.repeat);
  return plainPavement({
    map: roadTex,
    normalMap: asphaltN,
    normalScale: new THREE.Vector2(photoN ? 1 : 0.6, photoN ? 1 : 0.6),
    roughnessMap: asphaltR,
    roughness: asphaltR ? 1 : 0.78,
    metalness: 0.0,
  });
}

/** Plain fallback for missing photos at medium and above */
export function plainTerrainMaterial(surfaceTexture: (n: SurfaceName, srgb: boolean) => THREE.Texture | null) {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: surfaceTexture('ground_detail', true) ?? makeGroundDetail(),
    normalMap: surfaceTexture('ground_normal', false) ?? makeGroundNormal(),
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.95,
    metalness: 0,
  });
}

/** 1–3 when the layered materials are asked for and their textures are there, else 0 */
export function surfaceDetailOf(quality: SceneryQuality): 0 | GroundDetail {
  const d = Math.round(quality.surfaceDetail ?? 0);
  return d > 0 && layersLoaded() ? (Math.min(d, 3) as GroundDetail) : 0;
}

const woodedHills = ({ landform }: TerrainData) => landform === CALDERA || landform === RIDGE;

/** what covers the ground at a place: [town 0..1, forest 0..1] (the `surf` attribute's z and w) */
export function groundCover(terrain: TerrainData, x: number, y: number, z: number, views?: (x: number, z: number) => number): [number, number] {
  const urban = townWeight(terrain, x, z);
  return [urban, forestCover(terrain, x, y, z, urban, views)];
}

function forestCover(terrain: TerrainData, x: number, y: number, z: number, urban: number, views?: (x: number, z: number) => number) {
  const lf = terrain.landform;
  let forest = smoothstep(0.15, 0.35, lf.relief(x, z)) * smoothstep(lf.treeLine + 35, lf.treeLine - 25, y) * (1 - urban);
  if (lf.waterLevel !== null) forest *= smoothstep(lf.waterLevel + 1.5, lf.waterLevel + 4, y);
  // (where a view keeps the trees away the ground is open land with its thickets, not a forest's bare floor)
  if (views && forest > 0) forest *= smoothstep(1.5, 7, views(x, z) - y);
  return forest;
}

/** On the verge the dry gaps in the grass show more soil. Shared by the grid and the narrow fill strip. */
const vergeFloor = (x: number, z: number) => 0.42 * (1 - vergeGrowth(x, z));

// --------------------------------------------------------------------------
/** Indexed height grid only. Same cross product, triangle order, Float32 accumulation
 * and normalization as BufferGeometry.computeVertexNormals, on contiguous arrays. */
function gridNormals(p: Float32Array, index: Uint16Array | Uint32Array) {
  const n = new Float32Array(p.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2];
    const vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z;
    n[b] += x; n[b + 1] += y; n[b + 2] += z;
    n[c] += x; n[c + 1] += y; n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i], y = n[i + 1], z = n[i + 2];
    const scale = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    n[i] = x * scale;
    n[i + 1] = y * scale;
    n[i + 2] = z * scale;
  }
  return n;
}

/**
 * The far grid's material: where the two grids overlap at the near one's border they are nearly coplanar, so the coarse one is pushed
 * back in depth (by 1 m at 500 m) and the near one wins instead of z-fighting (flickering hillsides). By a fixed amount, never by
 * its slope: level land towards the horizon spans kilometres a pixel, and a share of that put it behind the far plane, where the sky is
 * drawn over it: a white line along the horizon of Edwards' lakebed.
 */
export function behindNear(material: THREE.Material) {
  material.polygonOffset = true;
  material.polygonOffsetFactor = 0;
  material.polygonOffsetUnits = 16;
}

/** the far grid's heights with the near grid's where it lies sunk under that one (`track/terrain.ts`) */
export function trueHeights(g: HeightGrid, terrain: TerrainData): Float32Array {
  const out = g.heights.slice(), n = terrain.near, x1 = n.x0 + (n.nx - 1) * n.cell, z1 = n.z0 + (n.nz - 1) * n.cell;
  for (let j = 0; j < g.nz; j++) {
    const z = g.z0 + j * g.cell;
    if (z < n.z0 || z > z1) continue;
    for (let i = 0; i < g.nx; i++) {
      const x = g.x0 + i * g.cell;
      if (x >= n.x0 && x <= x1) out[j * g.nx + i] = terrain.heightAt(x, z);
    }
  }
  return out;
}

/**
 * A height grid's mesh. true = the layered material's surf, 'low' = packed ground colour
 * with world-space projections, false = the fallback with separate UVs and vertex colours.
 */
export function gridGeometry(g: HeightGrid, terrain: TerrainData, near: boolean, layered: boolean | 'low' = false, views?: (x: number, z: number) => number, canopy?: Uint8Array) {
  const { nx, nz, cell, x0, z0, heights } = g;
  // The plane was rotated then all positions, UVs and normals overwritten.
  // Keep the plane's exact triangle order, with rows running towards +z.
  const geo = new THREE.BufferGeometry();
  const count = nx * nz;
  const positions = new Float32Array(count * 3);
  const uv = layered ? null : new Float32Array(count * 2);
  const uv1 = layered === 'low' ? null : new Float32Array(count * 2);
  const index = new (count > 65535 ? Uint32Array : Uint16Array)((nx - 1) * (nz - 1) * 6);
  let at = 0;
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * cell;
    for (let i = 0; i < nx; i++) {
      const a = j * nx + i;
      const x = x0 + i * cell;
      positions[a * 3] = x;
      positions[a * 3 + 1] = heights[a];
      positions[a * 3 + 2] = z;
      if (uv) {
        uv[a * 2] = x / 7;
        uv[a * 2 + 1] = z / 7;
      }
      if (uv1) {
        uv1[a * 2] = (i + 0.5) / nx;
        uv1[a * 2 + 1] = (j + 0.5) / nz;
      }
      if (i + 1 < nx && j + 1 < nz) {
        index[at++] = a;
        index[at++] = a + nx;
        index[at++] = a + 1;
        index[at++] = a + nx;
        index[at++] = a + nx + 1;
        index[at++] = a + 1;
      }
    }
  }
  const pos = new THREE.BufferAttribute(positions, 3);
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.setAttribute('position', pos);
  // (under the near grid the far one lies sunk. Its last row before the near grid's border, which one sees, leans as the land
  // does, not down that step: it was lit by the low sun like a wall)
  const lies = near ? heights : trueHeights(g, terrain);
  let true3 = positions;
  if (!near) {
    true3 = positions.slice();
    for (let a = 0; a < count; a++) true3[a * 3 + 1] = lies[a];
  }
  const normals = gridNormals(true3, index);
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (uv1) geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  if (layered === 'low') return geo.setAttribute('color', lowGroundColours(g, terrain, near, pos, normals));
  if (layered) {
    const surf = new Uint8Array(nx * nz * 4);
    const woodland = !!canopy && woodedHills(terrain);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const vi = j * nx + i;
        const x = x0 + i * cell, z = z0 + j * cell, y = heights[vi];
        const beyond = near && g.edgeDist ? g.edgeDist[vi] : 1e6;
        // convex (a spur, a bank's shoulder) above 0.5, hollow below: the land's second derivative, per metre
        const lap = ((i ? lies[vi - 1] : lies[vi]) + (i + 1 < nx ? lies[vi + 1] : lies[vi])
          + (j ? lies[vi - nx] : lies[vi]) + (j + 1 < nz ? lies[vi + nx] : lies[vi]) - 4 * lies[vi]) / (cell * cell);
        // The same weights as groundCover, without a pair allocation per vertex.
        const urban = townWeight(terrain, x, z);
        const forest = forestCover(terrain, x, y, z, urban, beyond < 320 ? views : undefined);
        surf[vi * 4] = clamp((beyond + 2) / 34, 0, 1) * 255;
        surf[vi * 4 + 1] = clamp(0.5 - lap * 7, 0, 1) * 255;
        surf[vi * 4 + 2] = (near && terrain.landform === CALDERA ? gardenGravel(x, z, urban, beyond) : urban) * 255;
        let floor = forest;
        if (canopy && woodland && beyond >= 28) {
          // A distant gap still has regrowth. At the outer edge hand back to the
          // mean cover of the coarse grid, where cells are wider than a crown.
          const inside = smoothstep(0, 60, Math.min(i, j, nx - 1 - i, nz - 1 - j) * cell);
          const cover = canopy[vi] / 255;
          floor *= lerp(cover, lerp(DISTANT_COVER, 0.3 + 0.7 * cover, inside), smoothstep(28, 48, beyond));
        } else if (canopy && beyond < 46) {
          // Beyond ~50 m from the centreline the shadow casters thin out. Hand back to
          // the landform's estimate before then. At the road itself the grass takes over.
          floor *= lerp(canopy[vi] / 255, 1, smoothstep(28, 46, beyond));
          if (beyond < 6) floor = lerp(vergeFloor(x, z), floor, smoothstep(2, 6, beyond));
        }
        surf[vi * 4 + 3] = floor * 255;
      }
    geo.setAttribute('surf', new THREE.BufferAttribute(surf, 4, true));
    return geo;
  }
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
  const colors = new Float32Array(nx * nz * 3);
  const c = new THREE.Color();
  const grass = new THREE.Color('#2f4a22'), forest = new THREE.Color('#1c2e17'), rock = new THREE.Color('#4f4c47');
  const soil = new THREE.Color('#3b3a2c'), urban = new THREE.Color('#2b2b29'), sand = new THREE.Color('#8a7d63');
  const seabed = new THREE.Color('#1b2a2c'), cut = new THREE.Color('#5a5850'), gravel = new THREE.Color('#57544e');
  const meadow = new THREE.Color('#5d6b35');
  for (let vi = 0; vi < nx * nz; vi++) {
    const x = pos.getX(vi), y = pos.getY(vi), z = pos.getZ(vi);
    const ny = nor.getY(vi);
    const steep = smoothstep(0.82, 0.55, ny);
    const n = fbm(x / 60, z / 60, 3) * 0.5 + 0.5;
    c.copy(grass).lerp(forest, smoothstep(0.35, 0.7, n));
    c.lerp(soil, smoothstep(0.75, 0.95, fbm(x / 25 + 3, z / 25, 2) * 0.5 + 0.5) * 0.6);
    c.lerp(rock, steep);
    if (near && g.roadDist) {
      const d = g.roadDist[vi];
      c.lerp(cut, smoothstep(30, 8, d) * smoothstep(0.9, 0.6, ny) * 0.8);
      c.lerp(gravel, smoothstep(8.5, 6.5, d) * 0.85);
    }
    const lf = terrain.landform;
    c.lerp(meadow, smoothstep(lf.treeLine - 25, lf.treeLine + 35, y) * (1 - steep) * 0.85);
    c.lerp(urban, cityWeight(lf, x, z) * 0.9);
    if (lf.waterLevel !== null) {
      c.lerp(sand, smoothstep(lf.waterLevel + 2.5, lf.waterLevel + 0.5, y) * 0.8);
      c.lerp(seabed, smoothstep(lf.waterLevel - 0.5, lf.waterLevel - 4, y));
    }
    colors[vi * 3] = c.r;
    colors[vi * 3 + 1] = c.g;
    colors[vi * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Ribbon helper: profile points (lateral offset outward, height) swept along samples a..b. */
function sweep(track: Track, a: number, b: number, sideSign: number,
  section: [number, number][] | ((i: number) => [number, number][]), step = 2, uScale = 1, castFrom?: number) {
  const rows: number[] = [];
  for (let i = a; i <= b; i += step) rows.push(i);
  if (rows[rows.length - 1] !== b) rows.push(b);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const p = new THREE.Vector3();
  // Cast sections measure V along the profile, also around a chamfer. Compute it once per run.
  const across: number[] = [];
  rows.forEach((i, r) => {
    const hw = track.width[i] / 2 + SHOULDER;
    const profile = typeof section === 'function' ? section(i) : section;
    for (let k = 0; k < profile.length; k++) {
      const [out, h] = profile[k];
      track.pointAt(i, sideSign * (hw + out), p);
      pos.push(p.x, p.y + h, p.z);
      if (r === 0) {
        if (castFrom === undefined) across.push(k / (profile.length - 1));
        else across.push(k === 0 ? castFrom : across[k - 1] + Math.hypot(out - profile[k - 1][0], h - profile[k - 1][1]));
      }
      uv.push(i * uScale, across[k]);
    }
    if (r > 0) {
      const base = r * profile.length, prev = (r - 1) * profile.length;
      for (let k = 0; k < profile.length - 1; k++) {
        const a0 = prev + k, b0 = prev + k + 1, c0 = base + k, d0 = base + k + 1;
        // faces point back towards the road
        if (sideSign > 0) idx.push(a0, b0, c0, b0, d0, c0);
        else idx.push(a0, c0, b0, b0, c0, d0);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Stop the W-beam inside each end post, behind its bronze name plate. */
export function plainRailSpans(track: Track, a: number, b: number, side: number, bridges: [number, number][], low = false) {
  const spans: THREE.BufferGeometry[] = [];
  // Six folds sampled from the galvanised guardrail, on its original 13 cm setback.
  const beam: [number, number][] = low ? [
    [0.075, 0.425], [0.02, 0.5], [0.058, 0.58], [0.058, 0.62], [0.02, 0.7], [0.075, 0.775],
  ] : [
    [-0.12, 0.5], [-0.17, 0.56], [-0.11, 0.62], [-0.11, 0.68], [-0.17, 0.74], [-0.12, 0.8],
  ];
  const rail = (start: number, end: number) => sweep(track, start, end, side, s => {
    const from = track.zone[start] === 'bridge' ? s - start : Infinity;
    const to = track.zone[end] === 'bridge' ? end - s : Infinity;
    const d = Math.min(from, to);
    if (d >= 4) return beam;
    // Ease the last bay below the plate, which starts at 0.73 m.
    return beam.map(([x, h]) => [x + (d === 0 ? (low ? 0.15 : 0.32) : 0), h - 0.1 * (1 - d / 4)]);
  });
  for (const [entry, exit] of bridges) {
    if (entry > b || exit < a) continue;
    if (a < entry) spans.push(rail(a, entry));
    a = exit;
  }
  if (a < b) spans.push(rail(a, b));
  return spans;
}

function curbRibbon(track: Track, a: number, b: number, sideSign: number, low: boolean) {
  if (low) return sweep(track, a, b, sideSign, [[-0.3, -0.05], [-0.3, 0.2], [-0.26, 0.24], [-0.05, 0.25], [0.9, -0.3]], 2, 1, -0.05);
  return sweep(track, a, b, sideSign, [[-0.3, -0.05], [-0.3, 0.22], [-0.05, 0.25], [0.25, 0.0], [0.9, -0.3]], 2, 0.25);
}

function retainingWall(track: Track, terrain: TerrainData, a: number, b: number, sideSign: number, low: boolean) {
  // only where the slope above is high: find sub-runs
  const p = new THREE.Vector3();
  let any = false;
  const heights: number[] = [];
  for (let i = a; i <= b; i++) {
    track.pointAt(i, sideSign * (track.width[i] / 2 + SHOULDER + 3), p);
    const cutH = terrain.heightAt(p.x, p.z) - track.pos[i * 3 + 1];
    heights.push(cutH);
    if (cutH > 2.2) any = true;
  }
  if (!any) return null;
  const rows: number[] = [];
  for (let i = a; i <= b; i += 2) rows.push(i);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  rows.forEach((i, r) => {
    const h = clamp(heights[i - a] * 0.9, 0.3, 7.5);
    const hw = track.width[i] / 2 + SHOULDER;
    track.pointAt(i, sideSign * (hw + 0.95), p);
    pos.push(p.x, p.y - 0.4, p.z);
    track.pointAt(i, sideSign * (hw + 0.95 + h * 0.35), p);
    pos.push(p.x, p.y + h, p.z);
    // A fixed pitch from the buried toe keeps the cross beam straight under a ragged cut.
    if (low) uv.push(i, 0, i, h + 0.4);
    else uv.push(i / 5, 0, i / 5, h / 5);
    if (r > 0) {
      const c = r * 2, pr = (r - 1) * 2;
      if (sideSign > 0) idx.push(pr, pr + 1, c, pr + 1, c + 1, c);
      else idx.push(pr, c, pr + 1, pr + 1, c, c + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Project the same formwork in metres onto a box. Place it by its foot or keep its centre. */
function castBox(w: number, h: number, d: number, bottom?: number) {
  const box = new THREE.BoxGeometry(w, h, d);
  const { position: p, normal: n, uv } = box.attributes;
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, (n.getX(i) ? p.getZ(i) : p.getX(i)) + 0.45, n.getY(i) ? p.getZ(i) : p.getY(i) + h / 2 + (bottom ?? 0));
  }
  if (bottom !== undefined) box.translate(0, bottom + h / 2, 0);
  return box;
}

// Reuse the column draw. Span the widest bay into the back wall, including where
// the widening at Kirifuri carries the column past the edge of the slab.
function shedColumn(track: Track, a: number, b: number, mountain: number, roofH: number) {
  let width = 0;
  for (let i = a; i <= b; i++) width = Math.max(width, track.width[i]);
  const span = width + 2 * SHOULDER + 0.85 + 0.8;
  return mergeGeometries([
    castBox(0.68, 1.92, 0.88, -1.6),
    castBox(0.6, roofH - 0.6, 0.8, 0.28),
    castBox(span, 0.46, 0.9, roofH - 0.4).translate(-mountain * (span / 2 - 0.4), 0, 0),
  ]);
}

export function buildRockshed(
  track: Track,
  sides: ReturnType<typeof classifySides>,
  group: THREE.Group,
  concrete: THREE.MeshStandardMaterial,
  lamps: Lamp[],
  nightEmissive: THREE.MeshStandardMaterial[],
  covers: number[],
  clearance?: WallClearance,
  low = false,
) {
  const roofH = 5.6;
  for (const [a0, b0] of track.zoneRanges('rockshed')) {
    const a = a0 + 20, b = b0 - 10;
    const mid = Math.round((a + b) / 2);
    // the mountain side is the non-valley side
    const mountain = sides.right.valley[mid] ? -1 : 1;
    const geos: THREE.BufferGeometry[] = [];
    // roof slab (from mountain wall to the valley columns)
    geos.push(
      sweep(track, a, b, mountain, [
        [1.2, roofH + 0.9], [1.2, roofH], [-(track.width[mid] + SHOULDER * 2 + 0.6), roofH], [-(track.width[mid] + SHOULDER * 2 + 0.6), roofH + 0.9], [1.2, roofH + 0.9],
      ], 2, 1, low ? 0.9 : undefined),
    );
    // The profile is open across each portal. Use the same banked corners as the slab.
    const ends = new Shape();
    for (const [s, dir] of [[a, 1], [b, -1]]) {
      const hw = track.width[s] / 2 + SHOULDER, edge = hw - track.width[mid] - SHOULDER * 2 - 0.6;
      const at = (lat: number, h: number) => {
        const p = track.pointAt(s, mountain * lat);
        p.y += h;
        return p;
      };
      ends.quadFrom(track.getPos(s + dir), at(edge, roofH), at(hw + 1.2, roofH), at(hw + 1.2, roofH + 0.9), at(edge, roofH + 0.9));
    }
    geos.push(ends.geometry()!);
    // back wall on the mountain side
    geos.push(sweep(track, a, b, mountain, [[0.9, -0.3], [0.7, roofH]], 2, 1, low ? -0.3 : undefined));
    // the roof's footprint (the slab's two edges, as swept above) for the rain: quads every 6 m
    const edgeL = new THREE.Vector3(), edgeR = new THREE.Vector3();
    let prev: number[] | null = null;
    for (let i = a; ; i = Math.min(b, i + 6)) {
      const hw = track.width[i] / 2 + SHOULDER;
      track.pointAt(i, mountain * (hw + 1.2), edgeL);
      track.pointAt(i, mountain * (hw - (track.width[mid] + SHOULDER * 2 + 0.6)), edgeR);
      const row = [edgeL.x, edgeL.z, edgeR.x, edgeR.z, Math.max(edgeL.y, edgeR.y) + roofH + 0.9];
      if (prev) covers.push(prev[0], prev[1], prev[2], prev[3], row[2], row[3], row[0], row[1], Math.max(prev[4], row[4]));
      prev = row;
      if (i === b) break;
    }
    const shed = new THREE.Mesh(mergeGeometries(geos), concrete);
    clearance?.add(shed.geometry);
    shed.castShadow = true;
    shed.receiveShadow = true;
    group.add(shed);
    // columns on the valley side
    // The portal jamb already carries the first bay. Seat the remaining columns below
    // the skirt and key their tops into the soffit across the fall of the road.
    const foot = -0.9, head = roofH + 0.05;
    const colGeo = low ? shedColumn(track, a, b, mountain, roofH) : new THREE.BoxGeometry(0.6, head - foot, 0.8);
    const cols: THREE.Matrix4[] = [];
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (let i = a + 7; i < b; i += 7) {
      const lat = -mountain * (track.width[i] / 2 + SHOULDER + 0.45);
      track.pointAt(i, lat, p);
      if (low) {
        // Plumb legs, cross beams following the road bank and grade. They clear the lamps by 1 m on centre.
        cols.push(new THREE.Matrix4().makeBasis(track.getRight(i).negate(), new THREE.Vector3(0, 1, 0), track.getFwd(i)).setPosition(p));
        continue;
      }
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), track.heading[i]);
      cols.push(new THREE.Matrix4().compose(p.clone().setY(p.y + (head + foot) / 2), q, new THREE.Vector3(1, 1, 1)));
    }
    const colMesh = new THREE.InstancedMesh(colGeo, concrete, cols.length);
    cols.forEach((m, i) => colMesh.setMatrixAt(i, m));
    colMesh.castShadow = true;
    group.add(colMesh);
    // ceiling lights
    for (let i = a + 6; i <= b; i += 14) {
      track.pointAt(i, 0, p);
      lamps.push({ position: p.clone().setY(p.y + roofH - 0.15), color: SODIUM.clone(), s: i });
    }
    void nightEmissive;
  }
}

function buildBridge(
  track: Track,
  terrain: TerrainData,
  group: THREE.Group,
  concrete: THREE.MeshStandardMaterial,
  steel: THREE.MeshStandardMaterial,
  lamps: Lamp[],
  low: boolean,
) {
  const p = new THREE.Vector3();
  for (const [a, b] of track.zoneRanges('bridge')) {
    const geos: THREE.BufferGeometry[] = [];
    const railGeos: THREE.BufferGeometry[] = [];
    for (const side of [1, -1]) {
      if (low) {
        // A battered face, chamfered coping and outside return.
        geos.push(sweep(track, a, b, side, [[0, -0.05], [0.055, 0.51], [0.095, 0.55],
          [0.35, 0.55], [0.38, 0.25], [0.65, -1.6], [-1.5, -2.2]], 2, 1, -0.05));
      } else {
        // girder / deck edge
        geos.push(sweep(track, a, b, side, [[0.0, 0.0], [0.5, 0.25], [0.65, 0.25], [0.65, -1.6], [-1.5, -2.2]]));
        // parapet + railing
        geos.push(sweep(track, a, b, side, [[0.05, 0.0], [0.05, 0.55], [0.35, 0.55]]));
      }
      railGeos.push(sweep(track, a, b, side, [[0.2, 1.05], [0.2, 1.12]]));
      railGeos.push(sweep(track, a, b, side, [[0.2, 0.8], [0.2, 0.86]]));
    }
    // underside slab
    geos.push(sweep(track, a, b, 1, [[-(track.width[a] + SHOULDER * 2 + 1.5), -2.2], [-1.5, -2.2]], 2, 1, low ? 0 : undefined));
    const deck = new THREE.Mesh(mergeGeometries(geos), concrete);
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);
    const rails = new THREE.Mesh(mergeGeometries(railGeos), steel);
    group.add(rails);
    // piers
    const pierMat = concrete;
    for (let i = a + 25; i < b - 10; i += 45) {
      track.pointAt(i, 0, p);
      const ground = terrain.heightAt(p.x, p.z);
      const h = p.y - 2.2 - ground + 4;
      if (h < 4) continue;
      const pier = new THREE.Mesh(low ? castBox(5.5, h, 2.2) : new THREE.BoxGeometry(5.5, h, 2.2), pierMat);
      pier.position.set(p.x, ground - 4 + h / 2, p.z);
      pier.rotation.y = track.heading[i];
      pier.castShadow = true;
      group.add(pier);
    }
    // LED lamps alternating sides
    let k = 0;
    for (let i = a + 10; i <= b - 5; i += 32) {
      const side = k++ % 2 ? 1 : -1;
      track.pointAt(i, side * (track.width[i] / 2 + SHOULDER + 0.3), p);
      lamps.push({ position: p.clone(), color: LED.clone(), s: i });
    }
  }
}

export function placeLamps(track: Track, sides: ReturnType<typeof classifySides>, lamps: Lamp[]) {
  const p = new THREE.Vector3();
  const occupied = (s: number) => lamps.some((l) => Math.abs(l.s - s) < 14);
  const add = (i: number, side: number, color = SODIUM) => {
    i = clamp(Math.round(i), 0, track.count - 1);
    if (occupied(i)) return;
    track.pointAt(i, side * (track.width[i] / 2 + SHOULDER + 0.6), p);
    p.y += lampRise(track, i);
    lamps.push({ position: p.clone(), color: color.clone(), s: i });
  };
  // summit: modern white LED lamps around the start
  for (let i = 6; i < track.startS + 80; i += 38) add(i, (i / 38) % 2 < 1 ? 1 : -1, LED);
  // finish
  for (let i = track.finishS - 60; i < track.count - 5; i += 30) add(i, 1);
  // corners: outside of every tight corner apex
  for (let i = 20; i < track.count - 20; i++) {
    const k = track.curvature[i];
    if (Math.abs(k) < 1 / 45) continue;
    // local maximum of curvature
    if (Math.abs(k) < Math.abs(track.curvature[i - 1]) || Math.abs(k) < Math.abs(track.curvature[i + 1])) continue;
    const outside = k > 0 ? 1 : -1;
    add(i, outside);
  }
  // sparse lamps elsewhere
  for (let i = 60; i < track.count - 60; i += 140) {
    const side = sides.right.valley[i] ? 1 : -1;
    add(i, side);
  }
  // Save the feet before buildLampMeshes moves the light samples to the
  // bowls. Ceiling fixtures and the lake town have their own supports.
  const bases: LampBase[] = [];
  for (const { s, position } of lamps) {
    const delta = position.clone().sub(track.getPos(s));
    if (delta.y > 3) continue;
    bases.push({ s, position: position.clone(), side: Math.sign(delta.dot(track.getRight(s))) });
  }
  return bases;
}

/** Yaw that turns a lamp post's arm (modelled along local −X) towards the horizontal unit direction `dir`. */
export function lampArmYaw(dir: { x: number; z: number }) {
  // a rotation by θ about +Y maps local (−1, 0, 0) to (−cos θ, 0, sin θ)
  return Math.atan2(dir.z, -dir.x);
}

export function buildLampMeshes(track: Track, lamps: Lamp[], group: THREE.Group, nightEmissive: THREE.MeshStandardMaterial[], crossBeams = false) {
  const poleMat = new THREE.MeshStandardMaterial({ color: '#7d8287', metalness: 0.7, roughness: 0.4 });
  const sodiumMat = new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: SODIUM, emissiveIntensity: 6, roughness: 0.3 });
  const ledMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: LED, emissiveIntensity: 6, roughness: 0.3 });
  nightEmissive.push(sodiumMat, ledMat);
  const pole = new THREE.CylinderGeometry(0.08, 0.12, 7.5, 8).translate(0, 3.75, 0);
  const arm = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6).rotateZ(Math.PI / 2).translate(-1.0, 7.4, 0);
  const poleGeo = mergeGeometries([pole, arm]);
  const headGeo = new THREE.BoxGeometry(0.75, 0.16, 0.34).translate(-2.0, 7.32, 0);
  const ceilingGeo = new THREE.BoxGeometry(0.9, 0.12, 0.3);
  const roofs = crossBeams ? roofSpans(track) : [];
  const poleMats: THREE.Matrix4[] = [], sodium: THREE.Matrix4[] = [], led: THREE.Matrix4[] = [], ceiling: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1);
  const model = prop('streetLight');
  // where the light hangs: under the lamp head at the end of the arm
  const head = model ? lampHead(model) : new THREE.Vector3(-2.0, 7.2, 0);
  for (const lamp of lamps) {
    const i = Math.round(lamp.s);
    const inShed = track.zone[i] === 'rockshed' && lamp.position.y - track.pos[i * 3 + 1] > 3;
    if (inShed) {
      // The light field samples 15 cm below the slab. Seat only the fixture against the
      // banked soffit, or the underside of layRocksheds' 40 cm transverse beam.
      const beam = roofs.some(([a, b]) => i >= a + 2 && i < b && (i - a - 2) % 5 === 0);
      const up = track.getUp(i);
      const seat = lamp.position.clone();
      seat.y += 0.15 - (beam ? 0.4 : 0);
      seat.addScaledVector(up, -0.057); // 3 mm overlap for the swept slab's facets
      ceiling.push(new THREE.Matrix4().makeBasis(track.getRight(i), up, track.getFwd(i).negate()).setPosition(seat));
      continue;
    }
    // arm points towards the road centre
    const center = lamp.aim ?? track.getPos(i);
    const dir = new THREE.Vector3().subVectors(center, lamp.position).setY(0).normalize();
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), lampArmYaw(dir));
    const m = new THREE.Matrix4().compose(lamp.position, q, s1);
    poleMats.push(m);
    (lamp.color.equals(LED) ? led : sodium).push(m);
    // light source is at the lamp head
    lamp.position.add(head.clone().applyQuaternion(q));
  }
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], shadow = false) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = shadow;
    group.add(mesh);
  };
  if (model) {
    const placements = [...sodium.map(matrix => ({ matrix, light: SODIUM })), ...led.map(matrix => ({ matrix, light: LED }))];
    group.add(streetLights(model, placements, nightEmissive));
  } else {
    inst(poleGeo, poleMat, poleMats, true);
    inst(headGeo, sodiumMat, sodium);
    inst(headGeo, ledMat, led);
  }
  inst(ceilingGeo, sodiumMat, ceiling);
}

/**
 * Light position of the street light model: under the luminaire's glass bowl, whose centre is 0.886 of the model's
 * reach along its arm (local −X; tools/blender/props/street_light.py), just under the top.
 */
function lampHead(model: PropModel) {
  const box = new THREE.Box3();
  for (const p of model.pieces) {
    p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox!);
  }
  return new THREE.Vector3(box.min.x * 0.886, box.max.y - 0.25, 0);
}

/**
 * Curve mirrors (カーブミラー): one on the outside of each bend tighter than 30 m (道路反射鏡設置指針: from there it
 * shows what the inside hides; they stood on the inside until 12-03), the glass (+Z of the model) turned to the
 * road. (A per-sample curvature peak test put one every metre along constant-radius arcs: ~200
 * per course, a fence of orange poles and 600 draw calls.)
 */
export function curveMirrorSpots(track: Track) {
  return findCorners(track, 30)
    .filter((c) => c.apex >= 30 && c.apex < track.count - 30)
    .map((c) => {
      // The glass projects 20 cm towards the road, exactly onto the apex lamp.
      // Stand just past it (before it the rim leaves the chase view on the
      // opposite lane), looking across the apex towards the approaching car.
      const apex = c.apex * DS, offset = 1.3;
      const s = Math.min(c.end * DS, apex + offset);
      // The gutter ends at 0.64 m. Seat the 0.17 m radius collar on the far
      // lip, flush with the strip below the wall, or in the verge behind the rail.
      const lateral = c.dir * (track.widthAt(s) / 2 + SHOULDER + 0.83);
      const position = track.pointAt(s, lateral);
      position.y -= 0.06;
      const toRoad = track.pointAt(apex - offset).sub(position);
      const yaw = Math.atan2(toRoad.x, toRoad.z);
      return { i: Math.round(s / DS), s, position, lateral, yaw };
    });
}

const nightEmissiveSigns: THREE.MeshStandardMaterial[] = [];
/** where the vending machine's glow belongs on the course built last (the light itself: `LightRig.vending`); `on` = there is one */
export const vendingSpot = { position: new THREE.Vector3(), on: false };

function buildSigns(
  track: Track, terrain: TerrainData, sides: ReturnType<typeof classifySides>, group: THREE.Group,
  mirrorSpots: ReturnType<typeof curveMirrorSpots>, detail: number, surroundings?: MirrorScene,
) {
  // module-level list: only this course's materials (it used to keep every earlier course's)
  nightEmissiveSigns.length = 0;
  vendingSpot.on = false;
  const p = new THREE.Vector3();

  // a row of glowing vending machines on the summit shoulder
  {
    const { i, side, yaw, out, top, centre } = vendingSite(track, terrain, sides);
    const model = prop('vending');
    const machines: THREE.Matrix4[] = [];
    {
      // The pad on the machines extends from -0.45 to +0.52 towards the road.
      // The same foundation bears both canopy legs, beyond the end machines.
      // Bear on the two lips without filling the waterway below.
      const depth = top - centre.y + 0.10;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.36, depth, 0.99).translate(0, 0, 0.035), new THREE.MeshStandardMaterial({ color: '#8d8c86', roughness: 0.92 }));
      plinth.position.set(centre.x, top - depth / 2, centre.z);
      plinth.rotation.y = yaw;
      plinth.receiveShadow = true;
      plinth.name = 'vending-plinth';
      group.add(plinth);
    }
    for (let k = 0; k < 3; k++) {
      track.pointAt(i + k * 1.3, side * out, p);
      p.y = top;
      if (model) {
        machines.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1)));
        continue;
      }
      const face = new THREE.MeshStandardMaterial({ map: makeVendingTexture(k), emissive: '#ffffff', emissiveIntensity: 1.6, roughness: 0.4 });
      face.emissiveMap = face.map;
      const bodyMat = new THREE.MeshStandardMaterial({ color: ['#c8242a', '#1f5fb5', '#e6e6e6'][k], roughness: 0.5 });
      const vm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.85, 0.75), [bodyMat, bodyMat, bodyMat, bodyMat, face, bodyMat]);
      vm.position.set(p.x, p.y + 0.93, p.z);
      vm.rotation.y = yaw;
      vm.castShadow = true;
      group.add(vm);
      nightEmissiveSigns.push(face);
    }
    if (model) {
      group.add(vendingMachines(model, machines, new THREE.Vector3(centre.x, top, centre.z), detail, nightEmissiveSigns));
    }
    // the machines light their surroundings
    track.pointAt(i + 1.3, side * (track.width[i] / 2 - 0.5), p);
    vendingSpot.position.set(p.x, p.y + 1.4, p.z);
    vendingSpot.on = true;
  }

  // start & finish lines on the road (their gates are tougeStructures.ts'; the cones on the shoulders went on 12-03): the road's
  // material paints them (`RoadLook.across`), here only where it is the plain one
  if (!layersLoaded()) group.add(crossLines(track, [track.startS, track.finishS]));

  // curve mirrors (カーブミラー)
  const mirrorPole = new THREE.MeshStandardMaterial({ color: '#e46a1c', roughness: 0.5 });
  const mirrorGlass = new THREE.MeshStandardMaterial({ color: '#c8d4dc', metalness: 1, roughness: 0.05 });
  const frameGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.05, 0.05, 2.8, 8).translate(0, 1.4, 0),
    new THREE.TorusGeometry(0.4, 0.05, 8, 24).translate(0, 3.1, 0),
  ]);
  const glassGeo = new THREE.CircleGeometry(0.38, 24).translate(0, 3.1, 0);
  const mirrors: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  for (const { position, yaw } of mirrorSpots) {
    q.setFromAxisAngle(up, yaw);
    mirrors.push(new THREE.Matrix4().compose(position, q, one));
  }
  const mirrorModel = prop('curveMirror');
  if (mirrorModel && mirrors.length) {
    const atlas = surroundings && bendAtlas(track, terrain, mirrorSpots, surroundings);
    group.add(placeProp(mirrorModel, mirrors, {
      castShadow: true, name: 'curve-mirrors',
      material: atlas ? (m) => mirrorMaterial(m, atlas) : undefined,
    }).group);
    return !!atlas;
  } else if (mirrors.length) {
    for (const [geo, mat] of [[frameGeo, mirrorPole], [glassGeo, mirrorGlass]] as const) {
      const mesh = new THREE.InstancedMesh(geo, mat, mirrors.length);
      mirrors.forEach((m, k) => mesh.setMatrixAt(k, m));
      mesh.name = 'curve-mirrors';
      group.add(mesh);
    }
  }
  return false;
}

/** the coppice that leans over the road (`plantOverhang`): a forest of its own, since it is planted when all else beside the road stands */
function buildOverhang(track: Track, terrain: TerrainData, quality: SceneryQuality, casters: ShadeCaster[], opts: Omit<OverhangOptions, 'species'>) {
  const [species] = loadedSpecies(OVERHANG_SETS.touge).species, veg = quality.vegetation!;
  if (!species) return undefined;
  const plants = plantOverhang(track, terrain, { ...opts, species });
  if (!plants.length) return undefined;
  for (const p of plants) {
    const frame = (species.model.variants[p.variant] ?? species.model.variants[0])?.impostor, tall = (frame?.height ?? 12) * p.scale;
    casters.push({ x: p.x, z: p.z, r: (frame?.half ?? 4) * p.scale * p.girth * 0.55, top: p.y + tall * 0.92 });
  }
  const forest = new Forest([species], plants, {
    soft: veg.soft, outlines: true, ranges: [42, 112, 240], shadows: (quality.shadowHalf ?? 60) * 1.33, shadowsAt: 'map', prepass: true, single: [false, true, true, true],
  });
  const group = new THREE.Group();
  group.name = 'overhang';
  group.add(forest.group);
  group.userData.lods = forest;
  return group;
}

/**
 * `opts` (the autobahn's): `clearance` from the centreline instead of the mountain road's 10.5 m, `keep` rejects a
 * spot, `extra` places more trees through `add` after the scattered ones.
 */
export function buildTrees(
  terrain: TerrainData,
  density: number,
  lodDistance: number,
  opts: {
    clearance?: number;
    keep?: (x: number, z: number) => boolean;
    extra?: (add: (x: number, z: number, scale: number) => void) => void;
    /** chunk size (m) of the trees in the near grid (default 320 m: a chunk changes its level of detail as a whole) and outside it */
    chunk?: number;
    farChunk?: number;
    /** the Blender-made species (see `SceneryQuality.vegetation`) and whose course they are for */
    vegetation?: VegetationQuality;
    /** the road's views, which the trees keep open (`vegetationPlanting.ts` `viewLimiter`) */
    views?: (x: number, z: number) => number;
    style?: CourseStyle;
    /** half the side of the shadow map (default: the 60 m of before) */
    shadowHalf?: number;
    /** Outputs needed only while building the scenery. No tree list stays on the scene. */
    casters: ShadeCaster[];
    crowns?: ReturnType<typeof canopyCover>;
    /** the power line's: no trunk here */
    corridor?: (x: number, z: number) => boolean;
    leaning?: boolean;
  },
) {
  const group = new THREE.Group();
  group.name = 'trees';
  const veg = opts.vegetation;
  const set = veg && veg.tier !== 'legacy' ? loadedSpecies(TREE_SETS[opts.style ?? 'touge']) : null;
  if (veg && set?.ids.length) {
    // levels of detail: the twig cards up close, bough cards, a few big cards, then the impostors
    const full = veg.tier === 'full', compact = veg.tier === 'compact';
    let plants = plantTrees(terrain, density, opts.style ?? 'touge', set.ids, opts);
    if (opts.corridor) plants = plants.filter((p) => p.far || !opts.corridor!(p.x, p.z));
    if (terrain.landform === CALDERA) plants.push(...gardens(terrain, set.ids, opts.views));
    // What the trees shade far from the camera, where no shadow map reaches (`render/farShade.ts`): a crown each, as
    // wide as it is on the whole (0.6 of its widest).
    // The same trees that throw shadows into the map (`Planted.casts`: those by the road), or the road would be
    // sunlit near the camera and in the whole forest's shade further on.
    const hillside = opts.crowns && woodedHills(terrain);
    const g = terrain.near, x1 = g.x0 + (g.nx - 1) * g.cell, z1 = g.z0 + (g.nz - 1) * g.cell;
    for (const p of plants) {
      const casts = p.casts !== false && !p.far;
      // Distant crowns leave a patch of shaded litter even when they cannot
      // reach the road with their shadows. Skip the separate far terrain.
      if (!casts && !(hillside && (p.order ?? 0) >= 60 && p.x >= g.x0 && p.x <= x1 && p.z >= g.z0 && p.z <= z1)) continue;
      const frame = (set.species[p.species].model.variants[p.variant] ?? set.species[p.species].model.variants[0])?.impostor;
      const tall = (frame?.height ?? 12) * p.scale;
      const r = (frame?.half ?? tall * 0.22) * p.scale * p.girth * 0.6;
      if (casts) opts.casters.push({ x: p.x, z: p.z, r, top: p.y + tall * 0.94 });
      opts.crowns?.add(p.x, p.z, r);
    }
    const forest = new Forest(set.species, plants, {
      soft: veg.soft, outlines: full,
      // (at ultra every twig is a card of its own to 42 m; the bough cards that follow are heaps of twigs, and hold from there on)
      ranges: veg.soft ? [42, 112, 240] : [full ? 24 * veg.range : 0, (full ? 72 : 60) * veg.range, (full ? 180 : 160) * veg.range],
      // (the shadow map is a square around a point ahead of the camera: the trees in a circle that covers all of
      // it but the corners)
      shadows: compact ? 0 : (opts.shadowHalf ?? 60) * 1.33,
      shadowsAt: 'map',
      prepass: !compact, compact,
      // (beyond the nearest level and in the shadow map one shape per species: 40 draw calls less, each ~60 µs of
      // main-thread time; from 30 m on a tree's turn, height, girth and tint tell it from its neighbour, not its boughs)
      single: [false, true, true, true],
    });
    group.add(forest.group);
    group.userData.lods = forest;
    return group;
  }
  const geo = treeGeometry();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: makeFoliageTexture(),
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0,
  });
  const r = rng(2024);
  const CHUNK = 320;
  const chunks = new Map<string, THREE.Matrix4[]>();
  const colors = new Map<string, THREE.Color[]>();
  const lf = terrain.landform;
  const add = (x: number, z: number, scale: number, chunk = opts.chunk ?? CHUNK) => {
    if (lf.flats?.some((site) => site.distance(x, z, 3) <= 3)) return;
    if (opts.keep && !opts.keep(x, z)) return;
    const y = terrain.heightAt(x, z);
    if (lf.waterLevel !== null && y < lf.waterLevel + 3) return;
    // thinning out towards the tree line, none above it
    if (y > lf.treeLine + noise2(x / 90, z / 90) * 40) return;
    if (lf.relief(x, z) < 0.25 || cityWeight(lf, x, z) > 0.2) return;
    // slope check
    const dx = terrain.heightAt(x + 3, z) - terrain.heightAt(x - 3, z);
    const dz = terrain.heightAt(x, z + 3) - terrain.heightAt(x, z - 3);
    if (Math.hypot(dx, dz) / 6 > 1.25) return;
    const key = chunk === CHUNK ? `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}` : `f${Math.floor(x / chunk)},${Math.floor(z / chunk)}`;
    let list = chunks.get(key);
    if (!list) {
      chunks.set(key, (list = []));
      colors.set(key, []);
    }
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI * 2);
    const s = new THREE.Vector3(scale * (0.85 + r() * 0.3), scale, scale * (0.85 + r() * 0.3));
    list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.4, z), q, s));
    const tint = new THREE.Color().setHSL(0.24 + r() * 0.08, 0.35 + r() * 0.2, 0.75 + r() * 0.35);
    colors.get(key)!.push(tint);
  };
  // near area
  const g = terrain.near;
  const x1 = g.x0 + (g.nx - 1) * g.cell, z1 = g.z0 + (g.nz - 1) * g.cell;
  const nearCount = Math.round(16000 * density);
  for (let k = 0; k < nearCount; k++) {
    const x = g.x0 + r() * (x1 - g.x0), z = g.z0 + r() * (z1 - g.z0);
    const d = terrain.roadDistAt(x, z);
    const hw = 7;
    if (d < (opts.clearance ?? hw + 3.5)) continue;
    // clearings via noise; denser near the road for that tunnel-of-trees feeling
    const n = noise2(x / 140, z / 140);
    if (n < -0.25 && d > 40) continue;
    add(x, z, (8 + r() * 9) / 14);
  }
  // far mountains
  const farCount = Math.round(9000 * density);
  for (let k = 0; k < farCount; k++) {
    const x = g.x0 - 2200 + r() * (x1 - g.x0 + 4400), z = g.z0 - 2200 + r() * (z1 - g.z0 + 4400);
    if (x > g.x0 && x < x1 && z > g.z0 && z < z1) continue;
    if (noise2(x / 300, z / 300) < -0.2) continue;
    add(x, z, (12 + r() * 10) / 14, opts.farChunk ?? CHUNK);
  }
  opts.extra?.(add);
  // two levels of detail, picked per chunk by camera distance (Scenery.update())
  const farGeo = farTreeGeometry();
  const lods = new ChunkedLods(geo, farGeo, mat, [...chunks].map(([key, matrices]) => ({ matrices, colors: colors.get(key)! })), lodDistance);
  lods.near.castShadow = lods.near.receiveShadow = true;
  group.add(lods.near, lods.far);
  group.userData.lods = lods;
  return group;
}

/** Switch tree chunks between the detailed and the impostor mesh. */
export function updateTreeLods(trees: THREE.Object3D, camera: THREE.Vector3, view?: THREE.Camera) {
  // (the old lumps of quality low have no levels: nothing to pick)
  (trees.userData.lods as ChunkedLods | Forest | undefined)?.update(camera, view);
}

/** Builds an indexed mesh from vertex streams (position, soft "volume" normal, colour, uv). */
class MeshBuilder {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, k: number, u: number, v: number) {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z);
    this.nrm.push(nx / l, ny / l, nz / l);
    this.col.push(c.r * k, c.g * k, c.b * k);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

/**
 * Japanese cedar: a straight trunk and drooping, ragged tiers that shrink towards the top. Normals
 * point away from the crown axis so the foliage shades like a volume instead of flat facets; the
 * inside of each tier and the lower tiers are darker. Foliage uses the alpha-tested branch texture.
 */
function treeGeometry() {
  const b = new MeshBuilder();
  const r = rng(7);
  const bark = new THREE.Color('#3b2b1f');
  const leaf = new THREE.Color(1, 1, 1);
  const TS = 6;
  const trunk: number[][] = [];
  for (let i = 0; i <= TS; i++) {
    const a = (i / TS) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
    trunk.push([b.vert(cx * 0.32, -0.6, cz * 0.32, cx, 0, cz, bark, 0.8, 0.95, 0.5), b.vert(cx * 0.1, 11, cz * 0.1, cx, 0, cz, bark, 1, 0.95, 0.5)]);
  }
  for (let i = 0; i < TS; i++) b.idx.push(trunk[i][0], trunk[i][1], trunk[i + 1][0], trunk[i][1], trunk[i + 1][1], trunk[i + 1][0]);
  const N = 7, M = 11;
  for (let l = 0; l < N; l++) {
    const t = l / (N - 1);
    const R = lerp(2.6, 0.55, Math.pow(t, 0.9));
    const tierH = lerp(3.0, 1.5, t);
    const apexY = lerp(2.6 + tierH, 14.4, t);
    const ringY = apexY - tierH;
    const shade = lerp(0.62, 1.12, t);
    const phase = r() * Math.PI * 2;
    const rad: number[] = [], droop: number[] = [];
    for (let i = 0; i < M; i++) {
      rad.push(R * (i % 2 === 0 ? 1 : 0.76) * (0.82 + r() * 0.36));
      droop.push(tierH * (0.2 + r() * 0.3));
    }
    const apex = b.vert(0, apexY, 0, 0, 1, 0, leaf, shade * 0.45, 0.4375, 0);
    const mids: number[] = [], tips: number[] = [];
    for (let i = 0; i <= M; i++) {
      const ii = i % M;
      const a = phase + (i / M) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
      const u = (i / M) * 0.85;
      mids.push(b.vert(cx * rad[ii] * 0.55, lerp(apexY, ringY, 0.45), cz * rad[ii] * 0.55, cx, 0.7, cz, leaf, shade * 0.75, u, 0.5));
      tips.push(b.vert(cx * rad[ii], ringY - droop[ii], cz * rad[ii], cx, 0.3, cz, leaf, shade * 1.1, u, 1));
    }
    for (let i = 0; i < M; i++) {
      b.idx.push(apex, mids[i + 1], mids[i]);
      b.idx.push(mids[i], mids[i + 1], tips[i + 1], mids[i], tips[i + 1], tips[i]);
    }
  }
  return b.build();
}

/** Distant cedar: two ragged tiers, untextured and dark, so far slopes read as forest, not specks. */
function farTreeGeometry() {
  const b = new MeshBuilder();
  const green = new THREE.Color('#1a2c16');
  const M = 8;
  for (const [y0, y1, R, k] of [[2.5, 9.5, 2.4, 0.75], [7.5, 14.6, 1.5, 0.95]] as const) {
    const apex = b.vert(0, y1, 0, 0, 1, 0, green, k * 0.8, 0.95, 0.5);
    const ring: number[] = [];
    for (let i = 0; i <= M; i++) {
      const a = (i / M) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
      const rr = R * (i % 2 === 0 ? 1 : 0.8);
      ring.push(b.vert(cx * rr, y0, cz * rr, cx, 0.45, cz, green, k, 0.95, 0.5));
    }
    for (let i = 0; i < M; i++) b.idx.push(apex, ring[i + 1], ring[i]);
  }
  return b.build();
}

/**
 * Smooth, noise-displaced lump for rocks (flattened, planar-mapped for the scanned texture) and
 * bushes (rounder, with soft outward normals and darker undersides).
 */
function lumpGeometry(seed: number, amount: number, kind: 'rock' | 'bush') {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 1);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv: number[] = [], col: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = fbm(x * 1.3 + seed, z * 1.3 - y * 0.9, 3) + noise2(x * 3.1 - y * 2.3, z * 3.1 + seed) * 0.35;
    let k = 1 + n * amount;
    if (kind === 'rock') k *= 1 - 0.18 * Math.max(0, y); // flatter tops
    const yy = kind === 'bush' ? Math.max(-0.25, y) : y;
    pos.setXYZ(i, x * k, yy * k * (kind === 'rock' ? 0.7 : 0.8), z * k);
    uv.push((x + z * 0.6) * 0.8, (y + x * 0.3) * 0.8);
    const ao = 0.55 + 0.45 * smoothstep(-0.6, 0.7, y);
    col.push(ao, ao, ao);
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  if (kind === 'bush') {
    // blend towards the outward direction for a soft, foliage-like volume
    const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
    const v = new THREE.Vector3(), o = new THREE.Vector3();
    for (let i = 0; i < nrm.count; i++) {
      o.set(pos.getX(i), pos.getY(i) * 0.6 + 0.2, pos.getZ(i)).normalize();
      v.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).lerp(o, 0.6).normalize();
      nrm.setXYZ(i, v.x, v.y, v.z);
    }
  }
  return g;
}

/** Bushes and rocks scattered along the road for a less sterile roadside. */
export function buildClutter(
  track: Track,
  terrain: TerrainData,
  density: number,
  surfaceTexture: (n: SurfaceName, srgb: boolean) => THREE.Texture | null,
  keepOut: { x: number; z: number; r: number }[],
  /** the autobahn's: where along / beside the road (+ = right) clutter may go, and no rocks */
  opts: { banks?: AutobahnBanks; turf?: Planted[]; verge?: { strips: VergeStrip[]; bases: LampBase[] }; walls?: WallClearance; keepRoot?: ReturnType<typeof clearRoadbed>; accept?: (s: number, lateral: number) => boolean; rocks?: boolean; vegetation?: VegetationQuality; style?: CourseStyle; views?: (x: number, z: number) => number; crowns?: Uint8Array; wood?: (s: number) => boolean } = {},
) {
  const group = new THREE.Group();
  group.name = 'clutter';
  // the Blender-made bushes, rocks and undergrowth (medium quality and above); the lumps below are the low quality's
  const veg = opts.vegetation;
  const style = opts.style ?? 'touge';
  const scrub = veg ? scrubOn(style, veg) : 0, whole = scrub === 1;
  const coverSet = veg && veg.tier !== 'legacy' ? loadedSpecies([...COVER_SETS[style], ...(scrub ? SCRUB_SETS[style] : [])]) : null;
  if (veg && coverSet?.ids.length) {
    const underSet = loadedSpecies(veg.undergrowth > 0 ? UNDER_SETS[style] : []);
    const planted = plantCover(track, terrain, density, keepOut, coverSet.ids, underSet.ids, {
      accept: opts.accept,
      rocks: opts.rocks,
      undergrowth: veg.undergrowth,
      style,
      views: opts.views,
      banks: scrub ? opts.crowns : undefined,
      share: scrub,
      hedges: whole,
      wood: opts.wood,
    });
    if (whole && style === 'touge') planted.cover = settleStones(planted.cover, coverSet.ids.indexOf('iwa'), terrain.near);
    if (opts.banks && veg.tier === 'full') {
      plantBankGrass(track, terrain, opts.banks, planted.under, underSet.ids.indexOf('kusa'), rootingPoint, vergeGrowth);
    }
    if (opts.keepRoot) {
      planted.cover = planted.cover.filter(opts.keepRoot);
      planted.under = planted.under.filter(opts.keepRoot);
    }
    if (opts.walls) {
      planted.cover = planted.cover.filter(opts.walls.keep(coverSet.species));
      planted.under = planted.under.filter(opts.walls.keep(underSet.species));
    }
    if (terrain.landform === CALDERA) planted.cover.push(...gardens(terrain, coverSet.ids, opts.views));
    if (terrain.landform === CALDERA && veg.tier === 'full') planted.under.push(...gardenGrass(terrain, underSet.ids, opts.views));
    const full = veg.tier === 'full', compact = veg.tier === 'compact';
    const forests = [
      new Forest(coverSet.species, planted.cover, {
        // (scrub on every bank is seen across a valley too: from 50 m on a bush is two crossed cards. Where they end lies the
        // bare cut: at 228 m that was a line down the slope, half of it grown over and half of it striped earth)
        // (a bough card of a bush is a paper star the size of a hand's reach: only from where that is ten pixels)
        // (quality high: the second level no further than 42 m, or creepers under the trees glow in a sun that is not there)
        ranges: scrub ? [whole ? 48 : 24, whole ? 100 : 42, 480] : [full ? 16 * veg.range : 0, 42 * veg.range, 120 * veg.range],
        shadows: compact ? 0 : 30,
        impostors: false,
        capacity: whole ? [900, 2600, 14000, 800] : scrub ? [400, 1000, 8000, 800] : [200, 800, 3000, 800],
        single: [false, true, true, true],
        // (a bush is cards over cards as a tree is: lit once, where it is seen)
        prepass: !compact, compact,
      }),
    ];
    if (planted.under.length) {
      forests.push(
        new Forest(underSet.species, planted.under, {
          // (what is this small is not seen further away; the density is the quality's, not the reach)
          // two levels only (a draw call costs more than these few triangles): the modelled blades, then crossed cards
          ranges: [full ? 24 : 0, 24, 62 * Math.min(veg.range, 1.1)],
          shadows: 0,
          undergrowth: true,
          impostors: false,
          capacity: [3000, 3000, 12000, 1],
          strides: [3, 3, 6, 8],
          // (a tuft among thousands: one shape per species, and the grass in front of the camera lit once per pixel)
          single: [true, true, true, false],
          prepass: !compact, compact,
        }),
      );
    }
    if (opts.turf?.length) forests.push(new Forest([{ model: bladeGrass(), look: BLADE_LOOK }], opts.turf, MOTORWAY_GRASS));
    if (veg.blades && opts.verge) {
      const grass = sowVerge(track, terrain, opts.verge.strips, { keepOut, bases: opts.verge.bases, keepRoot: opts.keepRoot });
      if (terrain.landform === CALDERA) grass.push(...gardenTurf(terrain));
      if (grass.length) forests.push(new Forest([{ model: bladeGrass(), look: BLADE_LOOK }], grass, BLADE_FOREST));
    }
    for (const f of forests) group.add(f.group);
    group.userData.lods = { update: (camera: THREE.Vector3, view?: THREE.Camera) => forests.forEach((f) => f.update(camera, view)), stats: () => forests.map((f) => f.stats()) };
    return group;
  }
  const r = rng(77);
  const bushGeo = lumpGeometry(11, 0.32, 'bush');
  const rockGeo = lumpGeometry(5, 0.22, 'rock');
  const bushMat = new THREE.MeshStandardMaterial({ color: '#2c4422', vertexColors: true, roughness: 0.95 });
  const rockAlbedo = surfaceTexture('rock_albedo', true);
  const rockMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: rockAlbedo ? '#ffffff' : '#6b665e',
    map: rockAlbedo,
    normalMap: surfaceTexture('rock_normal', false),
    roughness: 0.88,
  });
  const bushes: THREE.Matrix4[] = [], rocks: THREE.Matrix4[] = [];
  const UP = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3(), tilt = new THREE.Quaternion();
  const bushCol: THREE.Color[] = [], rockCol: THREE.Color[] = [];
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const count = Math.round(9000 * density);
  for (let k = 0; k < count; k++) {
    const s = r() * track.length;
    const i = Math.round(s);
    const side = r() < 0.5 ? -1 : 1;
    const off = track.width[i] / 2 + SHOULDER + 1.4 + r() ** 2 * 22;
    // keep the summit start area (garage, grid) tidy
    if (s < track.startS + 45 && off < 16) continue;
    if (opts.accept && !opts.accept(s, side * off)) continue;
    track.pointAt(s, side * off, p);
    if (terrain.landform.flats?.some((site) => site.distance(p.x, p.z, 0.5) <= 0.5)) continue;
    if (keepOut.some((k) => (p.x - k.x) ** 2 + (p.z - k.z) ** 2 < k.r * k.r)) continue;
    const y = terrain.heightAt(p.x, p.z);
    const gx = (terrain.heightAt(p.x + 1.5, p.z) - terrain.heightAt(p.x - 1.5, p.z)) / 3;
    const gz = (terrain.heightAt(p.x, p.z + 1.5) - terrain.heightAt(p.x, p.z - 1.5)) / 3;
    const steep = Math.hypot(gx, gz);
    if (Math.abs(y - p.y) > 14) continue;
    q.setFromAxisAngle(UP, r() * 6.28);
    const rock = steep > 0.9 || r() < 0.18;
    if (rock && opts.rocks === false) continue;
    if (rock) {
      // boulders lie in the slope (tilted to the ground normal) and are half buried, so on steep
      // cuttings they read as rock outcrops rather than flat discs sticking out of the hill
      const sc = 0.3 + r() * 0.9;
      q.premultiply(tilt.setFromUnitVectors(UP, normal.set(-gx, 1, -gz).normalize()));
      rocks.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, y - sc * (0.25 + Math.min(steep, 1.5) * 0.2), p.z), q, new THREE.Vector3(sc * (1 + r() * 0.8), sc * (0.7 + r() * 0.3), sc * (1 + r() * 0.5))));
      rockCol.push(new THREE.Color().setHSL(0.08 + r() * 0.05, 0.05 + r() * 0.08, 0.6 + r() * 0.3));
    } else {
      const sc = 0.5 + r() * 1.1;
      bushes.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, y - steep * sc * 0.35, p.z), q, new THREE.Vector3(sc * (0.8 + r() * 0.6), sc, sc)));
      bushCol.push(new THREE.Color().setHSL(0.22 + r() * 0.1, 0.35 + r() * 0.2, 0.7 + r() * 0.5));
    }
  }
  if (opts.walls) {
    const at = new THREE.Vector3(), keepRock = opts.walls.keepRock(rockGeo);
    for (const [poses, colours, geo] of [[rocks, rockCol, rockGeo], [bushes, bushCol, bushGeo]] as const) {
      geo.computeBoundingSphere();
      const radius = geo.boundingSphere!.radius + geo.boundingSphere!.center.length();
      let n = 0;
      for (let i = 0; i < poses.length; i++) {
        const pose = poses[i];
        at.setFromMatrixPosition(pose);
        if ((opts.keepRoot && !opts.keepRoot(at)) || !opts.walls.clear(at, radius * pose.getMaxScaleOnAxis())) continue;
        if (geo === rockGeo && !keepRock(pose)) continue;
        poses[n] = pose;
        colours[n++] = colours[i];
      }
      poses.length = colours.length = n;
    }
  }
  const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushes.length);
  bushes.forEach((m, i) => {
    bushMesh.setMatrixAt(i, m);
    bushMesh.setColorAt(i, bushCol[i]);
  });
  bushMesh.receiveShadow = true;
  bushMesh.computeBoundingSphere();
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
  rocks.forEach((m, i) => {
    rockMesh.setMatrixAt(i, m);
    rockMesh.setColorAt(i, rockCol[i]);
  });
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  rockMesh.computeBoundingSphere();
  group.add(bushMesh, rockMesh);
  return group;
}

/** the two obstruction lights on a turbine's nacelle, in the model's frame (tools/blender/props/wind_turbine.py) */
const TURBINE_LAMPS: [number, number, number][] = [[-1.1, 63.52, -1.5], [1.1, 63.52, -1.5]];
/** the lit lens at a flash's height (× its red) */
const TURBINE_LENS = 1.1;

/**
 * Gravel under the existing foundations and the transformer's slab to one side. On the
 * uphill side the bank disappears into the slope. Downhill a skirt reaches into the
 * actual ground triangles, including the first turbine beyond the near grid.
 */
function turbineBanks(terrain: TerrainData, towers: THREE.Matrix4[], ground: THREE.MeshStandardMaterial) {
  const positions: number[] = [], indices: number[] = [], surf: number[] = [], uv: number[] = [], colors: number[] = [];
  const g = terrain.near;
  const x1 = g.x0 + (g.nx - 1) * g.cell, z1 = g.z0 + (g.nz - 1) * g.cell;
  const steps = 24;
  const add = (x: number, y: number, z: number, bank: number) => {
    positions.push(x, y, z);
    uv.push(x / 7, z / 7);
    // The same gravel, weathering into the same rock and grass as on the slope.
    surf.push(84 * bank, 132, 0, 100 * (1 - bank));
    colors.push(0.094 - bank * 0.05, 0.091 - bank * 0.045, 0.069 - bank * 0.04);
    if (ground.userData.lowGround) colors.push(1 - bank);
  };
  for (const tower of towers) {
    const centre = new THREE.Vector3(-1.4, 0.07, 0.6).applyMatrix4(tower);
    const start = positions.length / 3;
    add(centre.x, centre.y, centre.z, 0);
    for (let i = 0; i < steps; i++) {
      const angle = 2 * Math.PI * i / steps, dx = Math.sin(angle), dz = Math.cos(angle);
      const radius = 10.8 + noise2(centre.x + dx, centre.z + dz);
      const x = centre.x + dx * radius, z = centre.z + dz * radius;
      const grid = x >= g.x0 && x <= x1 && z >= g.z0 && z <= z1 ? g : terrain.far;
      const edge = Math.min(centre.y, rootingPoint(grid, x, z).y) - 0.8;
      add(centre.x + dx * 6.1, centre.y, centre.z + dz * 6.1, 0);
      add(centre.x + dx * 6.8, centre.y - 0.35, centre.z + dz * 6.8, 0.25);
      add(x, edge, z, 1);
      const a = start + 1 + 3 * i, b = start + 1 + 3 * ((i + 1) % steps);
      indices.push(start, a, b);
      for (let j = 0; j < 2; j++) indices.push(a + j, a + j + 1, b + j, b + j, a + j + 1, b + j + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  // Match the grid's attributes to reuse the same ground shader.
  if (ground.userData.lowGround) {
    geo.setAttribute('color', new THREE.Uint8BufferAttribute(colors.map(v => Math.round(v * 255)), 4, true));
  } else if (ground.vertexColors) {
    geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  } else {
    geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('surf', new THREE.Uint8BufferAttribute(surf, 4, true));
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, ground);
  mesh.name = 'turbine-banks';
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Wind turbines on the skyline ridge (rotors animate in Scenery.update), with their red obstruction lights
 * (`render/beacons.ts`): lit while the road's lamps are, flashing together.
 */
export function buildTurbines(terrain: TerrainData, nightEmissive: THREE.MeshStandardMaterial[], ground?: THREE.MeshStandardMaterial) {
  const group = new THREE.Group();
  group.name = 'turbines';
  const model = prop('windTurbine');
  const facing = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.6);
  const towers: THREE.Matrix4[] = [];
  for (const { x, z } of turbineClearings(terrain)) {
    towers.push(new THREE.Matrix4().compose(new THREE.Vector3(x, terrain.heightAt(x, z) - 1, z), facing, new THREE.Vector3(1, 1, 1)));
  }
  if (ground && towers.length) group.add(turbineBanks(terrain, towers, ground));
  const beacons = buildBeacons(towers.flatMap((m) => TURBINE_LAMPS.map((p) => new THREE.Vector3(...p).applyMatrix4(m))));
  if (beacons.object) group.add(beacons.object);
  // Game gives every night-emissive material the level of the road's lamps (`preset.lampsOn`): this one is never
  // drawn, it is only asked for that level (a photocell: on at night and in the rain's dark, off at dawn's 0.15)
  const dusk = new THREE.MeshStandardMaterial();
  dusk.emissiveIntensity = 1;
  nightEmissive.push(dusk);
  const lenses: THREE.MeshStandardMaterial[] = [];
  const flash = (time: number) => {
    const level = Math.min(1, Math.max(0, (dusk.emissiveIntensity - 0.3) / 0.4)) * beaconPulse(time);
    beacons.level.value = level;
    for (const m of lenses) m.emissiveIntensity = level * TURBINE_LENS;
  };
  if (model) {
    const phase = towers.map(() => Math.random() * 6);
    // the model's only glowing parts are the two lamps' lenses (its emissive map): they flash with their glare
    const lens = (m: THREE.MeshStandardMaterial) => {
      const c = m.clone();
      // (a deep red: at this brightness the tone mapping takes a lighter red to salmon)
      if (c.emissiveMap) c.emissive.setRGB(1, 0.3, 0.25);
      c.emissiveIntensity = 0;
      lenses.push(c);
      return c;
    };
    const placed = placeProp(model, towers, { castShadow: true, name: 'turbine-models', material: lens });
    group.add(placed.group);
    return {
      group,
      update(time: number) {
        placed.spin((k) => time * 0.9 + phase[k]);
        flash(time);
      },
    };
  }
  const rotors: THREE.Object3D[] = [];
  const mat = new THREE.MeshStandardMaterial({ color: '#d9dde2', roughness: 0.55, metalness: 0.2 });
  const towerGeo = new THREE.CylinderGeometry(1.1, 2.0, 60, 12).translate(0, 30, 0);
  const nacelleGeo = new THREE.BoxGeometry(2.4, 2.4, 7).translate(0, 0, -1.5);
  const bladeGeo = new THREE.BoxGeometry(0.8, 26, 0.25).translate(0, 13.5, 0);
  for (const m of towers) {
    const t = new THREE.Group();
    t.position.setFromMatrixPosition(m);
    t.rotation.y = 0.6;
    const tower = new THREE.Mesh(towerGeo, mat);
    tower.castShadow = true;
    t.add(tower);
    const nacelle = new THREE.Mesh(nacelleGeo, mat);
    nacelle.position.y = 61;
    t.add(nacelle);
    const rotor = new THREE.Group();
    rotor.position.set(0, 61, 2.4);
    rotor.userData.phase = Math.random() * 6;
    for (let k = 0; k < 3; k++) {
      const b = new THREE.Mesh(bladeGeo, mat);
      b.rotation.z = (k / 3) * Math.PI * 2;
      rotor.add(b);
    }
    t.add(rotor);
    rotors.push(rotor);
    group.add(t);
  }
  return {
    group,
    update(time: number) {
      for (const r of rotors) r.rotation.z = time * 0.9 + r.userData.phase;
      flash(time);
    },
  };
}

/**
 * A level spot beside the road for a landmark: the footprint (±`halfWidth` along the road, `depth` away
 * from it, starting `gap` beyond the shoulder) whose ground stays closest to road level, on a straight bit
 * away from the structures, the start and finish, and the given points, preferably on the hill side.
 * Null when nothing is within `tol`.
 */
function roadsideSpot(
  track: Track,
  terrain: TerrainData,
  sides: ReturnType<typeof classifySides>,
  o: { range: [number, number]; halfWidth: number; depth: number; gap: number; avoid: THREE.Vector3[]; tol: number },
) {
  const p = new THREE.Vector3();
  let best: { i: number; side: 1 | -1; dev: number } | null = null;
  for (let i = Math.max(o.range[0], 0); i < Math.min(o.range[1], track.count); i += 3) {
    const zone = track.zone[i];
    if (zone === 'rockshed' || zone === 'bridge' || Math.abs(track.curvature[i]) > 1 / 150) continue;
    if (Math.abs(i - track.startS) < 70 || Math.abs(i - track.finishS) < 70) continue;
    const road = track.pos[i * 3 + 1];
    for (const side of [1, -1] as const) {
      const edge = track.width[i] / 2 + SHOULDER + o.gap;
      track.pointAt(i, side * (edge + o.depth / 2), p);
      if (o.avoid.some((a) => (a.x - p.x) ** 2 + (a.z - p.z) ** 2 < 12 * 12)) continue;
      let dev = 0;
      for (const a of [-o.halfWidth, 0, o.halfWidth])
        for (const d of [0, o.depth / 2, o.depth]) {
          track.pointAt(i + a, side * (edge + d), p);
          dev = Math.max(dev, Math.abs(terrain.heightAt(p.x, p.z) - road));
        }
      // the hill side unless only the valley side is level: there a guardrail stands in front of it
      if (sides[side > 0 ? 'right' : 'left'].valley[i]) dev += 0.6;
      if (dev < o.tol + 0.6 && (!best || dev < best.dev)) best = { i, side, dev };
    }
  }
  return best;
}

/**
 * Roadside landmarks from the scenery models: a small shrine (torii between two stone lanterns, the hokora up two
 * steps behind it) in the first half of the course and a bus shelter in the second. Oboro's only: the models carry
 * its names (朧神社, 朧峠入口; tools/blender/props/paint.py), which stood on every pass until 12-03. Returns keep-out
 * circles for the roadside clutter.
 */
function buildLandmarks(track: Track, terrain: TerrainData, sides: ReturnType<typeof classifySides>, group: THREE.Group, avoid: THREE.Vector3[], courseId?: CourseId) {
  const keepOut: { x: number; z: number; r: number }[] = [];
  const UP = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  /** frame at a spot: origin `depth` from the footprint's road edge, local +Z towards the road */
  const frame = (spot: { i: number; side: 1 | -1 }, gap: number, depth: number, footprint?: [number, number, number, number]) => {
    const at = track.pointAt(spot.i, spot.side * (track.width[spot.i] / 2 + SHOULDER + gap + depth));
    at.y = terrain.heightAt(at.x, at.z) - 0.05;
    const toRoad = track.getRight(spot.i, new THREE.Vector3()).multiplyScalar(-spot.side);
    const q = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(toRoad.x, toRoad.z));
    if (footprint) {
      // a building stands level, on the highest ground under it (x0, x1, z0, z1 in this frame): its foundation goes
      // down into the rest (the ground came up through the shelter's floor on a slope). Asked in a grid, a metre
      // wider than the building: the ground's mesh is coarser than its height function and cuts corners between
      const [x0, x1, z0, z1] = footprint, c = new THREE.Vector3();
      for (let x = x0 - 1; x <= x1 + 1.001; x += (x1 - x0 + 2) / 6) {
        for (let z = z0 - 1; z <= z1 + 1.001; z += (z1 - z0 + 2) / 4) {
          c.set(x, 0, z).applyQuaternion(q).add(at);
          at.y = Math.max(at.y, terrain.heightAt(c.x, c.z));
        }
      }
    }
    return (x: number, z: number, yaw = 0) =>
      new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z).applyQuaternion(q).add(at), q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw)), one);
  };
  if (courseId && courseId !== 'oboro-downhill') return keepOut;
  const torii = prop('torii'), lantern = prop('stoneLantern'), shelter = prop('busStop');
  if (torii) {
    const spot = roadsideSpot(track, terrain, sides, { range: [Math.round(track.startS + 100), Math.round(track.count * 0.55)], halfWidth: 3, depth: 4, gap: 0.8, avoid, tol: 1.2 });
    if (spot) {
      const at = frame(spot, 0.8, 2.4);
      group.add(placeProp(torii, [at(0, -0.6)], { castShadow: true, name: 'torii' }).group);
      if (lantern) group.add(placeProp(lantern, [at(-2.1, 1.2), at(2.1, 1.2)], { castShadow: true, name: 'stone-lanterns' }).group);
      group.add(hokora(at, terrain, !!lantern));
      const c = new THREE.Vector3().setFromMatrixPosition(at(0, -2));
      keepOut.push({ x: c.x, z: c.z, r: 6 });
      avoid.push(c);
    }
  }
  if (shelter) {
    const spot = roadsideSpot(track, terrain, sides, { range: [Math.round(track.count * 0.45), Math.round(track.finishS - 100)], halfWidth: 4.5, depth: 5, gap: 0.5, avoid, tol: 1.2 });
    if (spot) {
      // the shelter reaches 1.13 m ahead of its origin (open side to the road; 2.25 m deep)
      const at = frame(spot, 0.5, 1.75, [-2.3, 2.3, -1.25, 1.15]);
      group.add(placeProp(shelter, [at(0, 0)], { castShadow: true, name: 'bus-stop' }).group);
      const c = new THREE.Vector3().setFromMatrixPosition(at(0, 0));
      keepOut.push({ x: c.x, z: c.z, r: 6 });
    }
  }
  return keepOut;
}

/**
 * What the torii leads to (it stood before nothing until 12-03): a small wooden shrine (祠) on a stone plinth 3.6 m
 * behind it, two stone steps up to it. `at(x, z)` is the torii's frame (+Z towards the road).
 */
function hokora(at: (x: number, z: number, yaw?: number) => THREE.Matrix4, terrain: TerrainData, lanterns: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const centre = new THREE.Vector3().setFromMatrixPosition(at(0, -3.6));
  const ground = terrain.heightAt(centre.x, centre.z);
  const base = new THREE.Vector3().setFromMatrixPosition(at(0, 0)).y;
  const put = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => {
    const m = at(x, z);
    m.elements[13] = ground + y;
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(m);
    const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) c.toArray(a, k * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  // The lanterns' two hexagonal ground stones are level with the gate. Carry
  // their buried edges down through the sloping verge in the same stonework.
  if (lanterns) for (const x of [-2.1, 2.1]) {
    put(new THREE.CylinderGeometry(0.42, 0.44, 0.30, 6, 1, false, Math.PI / 6), '#77766e', x, base - ground - 0.28, 1.2);
  }
  // plinth and steps reach down to the torii's ground when the hokora stands higher
  const top = 0.5, drop = Math.max(top + 0.3, ground - base + top + 0.3);
  put(new THREE.BoxGeometry(1.7, drop, 1.5), '#9a968c', 0, top - drop / 2, -3.7);
  for (const [t, z] of [[0.17, -2.6], [0.34, -2.86]]) {
    const h = t + drop - top;
    put(new THREE.BoxGeometry(1.2, h, 0.28), '#a19d93', 0, t - h / 2, z);
  }
  // the shrine: weathered wood, a lattice door, the roof's two slopes in oxidised copper over a ridge
  put(new THREE.BoxGeometry(1.1, 0.95, 0.95), '#7a5a3c', 0, top + 0.475, -3.75);
  put(new THREE.BoxGeometry(0.7, 0.62, 0.04), '#3a2a1a', 0, top + 0.47, -3.26);
  put(new THREE.BoxGeometry(1.3, 0.08, 1.15), '#5c4430', 0, top + 0.99, -3.75);
  const roof = (side: number) => {
    const g = new THREE.BoxGeometry(0.86, 0.06, 1.45);
    g.translate(side * 0.4, 0, 0);
    g.rotateZ(side * -0.55);
    return g;
  };
  put(roof(1), '#4f6e60', 0, top + 1.28, -3.75);
  put(roof(-1), '#4f6e60', 0, top + 1.28, -3.75);
  put(new THREE.BoxGeometry(0.1, 0.1, 1.5), '#3e574c', 0, top + 1.29, -3.75);
  const mesh = new THREE.Mesh(mergeGeometries(parts, false)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  mesh.material.userData.lampBeam = 1;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'hokora';
  return mesh;
}
