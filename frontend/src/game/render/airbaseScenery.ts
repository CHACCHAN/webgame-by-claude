import * as THREE from 'three';
import { fieldCovers, sunshade } from './airfieldSites';
import { SpriteNodeMaterial } from 'three/webgpu';
import { cameraProjectionMatrix, clamp as clampNode, exp, fract, instancedBufferAttribute, max, modelViewMatrix, select, step, texture, uniform, uv, vec4 } from 'three/tsl';
import type { Track } from '../track/Track';
import type { TerrainData } from '../track/terrain';
import { EDWARDS_FIELD, EDWARDS_ROUTE, edwardsFrame, edwardsHeight } from '../track/courseDesign';
import { gridGeometry, type Lamp, type SceneryQuality, type SceneryResult } from './TrackScenery';
import { parkedEquipment, parkedTransform, jetBays } from './airfieldParking';
import { cullRoad } from './groundCull';
import { tiles } from './autobahnScenery';
import { desertMaterial, type LakeMarks } from './airbaseGround';
import { addServicePavement, addSlab, addStrip, LIFT_SLAB, LIFT_STRIP, PAVE_APRON, PAVE_RUNWAY, PAVE_TAXI, pavementBed, pavementGeometry, pavementMaterial, runwayNumbers, taxiwayStrips } from './airbasePavement';
import { buildAirbaseStructures, type AirbaseLight } from './airbaseStructures';
import { shadeScene, type ShadeCaster } from './farShade';
import { makeGlowTexture } from './textures';
import { contactShade, receiveVehicleShade } from './vehicleShade';
import { beaconPulse, buildBeacons } from './beacons';
import { parkedJets } from './JetModel';
import { parkedFromModels, parkedModelReady } from './parkedJets';
import { CAR_SPECS, type CarId } from '../vehicle/carSpecs';
import type { Float, Vec3 } from './tslNoise';

/*
 * EDWARDS AFB scenery (CourseInfo.style 'airbase'): an airfield in the high desert, all procedural.
 *
 * Places are given in the airfield's frame (track/courseDesign.ts `edwardsFrame`): `a` metres along runway 04R from
 * its threshold, `b` metres to its left. The ground is the surface wherever there is no pavement (the terrain lies
 * at the road's height: `CourseDesign.bed` 0): the lakebed's lines and the compass rose are painted by the ground's
 * material (airbaseGround.ts), the pavements are one mesh a hand's breadth above the ground (airbasePavement.ts).
 * Nothing stands beside the course that a vehicle could hit: the buildings are behind the apron.
 *
 * Lights: the apron's and the finish's masts are lamps of the course's lamp field (their pools on the ground); the
 * airfield's own lights (runway edge, threshold, approach with its running flash, taxiway blue, the tower's beacon,
 * lanterns along the lakebed runways) are sprites that light nothing, as from a cockpit. The red obstruction lights
 * of the roofs and of the tower's mast are the game's own for tall things (`render/beacons.ts`).
 */

/** magnetic north at Edwards, east of true north (about 12° in the 2010s) */
const DECLINATION = 12;

type Light = AirbaseLight;

const WHITE = [2.1, 2.0, 1.75] as const, AMBER = [2.2, 1.25, 0.25] as const;

export function buildAirbaseScenery(track: Track, terrain: TerrainData, quality: SceneryQuality): SceneryResult {
  const group = new THREE.Group();
  group.name = 'scenery';
  const shadows = quality.shadows;
  const fld = EDWARDS_FIELD, route = EDWARDS_ROUTE, f = edwardsFrame();
  const nightEmissive: THREE.MeshStandardMaterial[] = [];
  const lamps: Lamp[] = [];
  const lights: Light[] = [];
  const roofLamps: THREE.Vector3[] = [], mastLamps: THREE.Vector3[] = [];
  const casters: ShadeCaster[] = [];
  const ground = (x: number, z: number) => terrain.heightAt(x, z);
  /** a place of the airfield's frame in the world, `up` metres above the ground */
  const place = (a: number, b: number, up = 0) => {
    const [x, z] = f.at(a, b);
    return new THREE.Vector3(x, ground(x, z) + up, z);
  };
  const HEADING = Math.PI - (fld.bearing * Math.PI) / 180;
  const dirOf = (h: number) => ({ dx: Math.sin(h), dz: Math.cos(h) });

  // ---------------------------------------------------------------- where things are along the course
  const firstOf = (zone: string, from = 0) => {
    for (let i = from; i < track.count; i++) if (track.zone[i] === zone) return i;
    return track.count - 1;
  };
  const iRunway = firstOf('runway'), iLake = firstOf('lakebed');
  // the last straight begins where the sweep has ended
  const iLast = iLake + Math.round(route.overrun + (route.sweepR * route.sweepDeg * Math.PI) / 180) + 60;
  const lane = f.of(track.pos[0], track.pos[2])[1];
  const apronMid = (fld.apron.b0 + fld.apron.b1) / 2;

  // ---------------------------------------------------------------- the ground
  const last = track.getPos(iLast), lastDir = dirOf(track.heading[iLast]);
  const end22 = f.at(fld.runway.length, 0), rose = f.at(fld.rose.a, fld.rose.b);
  const fin = track.pointAt(track.finishS), finDir = dirOf(track.headingAt(track.finishS));
  const HALF = fld.runway.width / 2;
  const marks: LakeMarks = {
    runways: [
      // the main runway's lakebed part (9,588 ft)
      { x: end22[0], z: end22[1], dx: f.ax, dz: f.az, from: 0, to: 2922, half: HALF },
      // lakebed runway 36: from the south, past the course's sweep, north beyond the finish
      { x: last.x, z: last.z, dx: lastDir.dx, dz: lastDir.dz, from: -1500, to: track.length - iLast + 400, half: HALF },
    ],
    rose: { x: rose[0], z: rose[1], radius: fld.rose.radius, north: DECLINATION },
    finish: { x: fin.x, z: fin.z, dx: finDir.dx, dz: finDir.dz, half: HALF },
  };
  // (the water as a film with the lamps' images in it at quality medium and up, near the camera: `wetRoad.ts`)
  const terrainMat = desertMaterial(marks, false, !!quality.surfaceDetail) as unknown as THREE.MeshStandardMaterial;
  const nearTiles = tiles(gridGeometry(pavementBed(terrain.near), terrain, true, true), terrain.near.nx, terrain.near.nz, 12, 12, terrainMat, 'terrain-near');
  nearTiles.traverse((o) => (o.receiveShadow = true));
  group.add(nearTiles);
  const farMat = desertMaterial(marks, true) as unknown as THREE.MeshStandardMaterial;
  farMat.polygonOffset = true;
  farMat.polygonOffsetFactor = 2;
  farMat.polygonOffsetUnits = 4;
  group.add(tiles(gridGeometry(terrain.far, terrain, false, true), terrain.far.nx, terrain.far.nz, 6, 6, farMat, 'terrain-far'));

  // ---------------------------------------------------------------- the pavements
  const slabs = track.design.slabs ?? [];
  const out = { pos: [] as number[], pv: [] as number[], idx: [] as number[] };
  const plane = (x: number, z: number) => edwardsHeight(f.of(x, z)[0]);
  for (const sl of slabs) addSlab(out, sl, sl.id === 'runway' ? PAVE_RUNWAY : PAVE_APRON, plane, LIFT_SLAB);
  const strips = taxiwayStrips(track);
  for (const [a, b] of strips) addStrip(out, track, a, b, PAVE_TAXI, LIFT_STRIP);
  addServicePavement(out, track);
  const equipment = parkedEquipment(lane);
  const roadMaterial = pavementMaterial(
    {
      runwayLength: fld.runway.length,
      hold: iRunway - 125,
      lane: -(lane - apronMid),
      leadOff: route.startA - route.rampLen - fld.apron.a0,
      turn: route.turn,
      spots: { every: sunshade.pitch, depth: 92 },
      start: route.startA - track.startS - fld.apron.a0,
    },
    runwayNumbers(['04', 'R'], ['22', 'L'], lane, equipment),
    !!quality.surfaceDetail,
  ) as unknown as THREE.MeshStandardMaterial;
  // the vehicles' shade under the masts, in the headlights and from the sky (`render/vehicleShade.ts`). Low uses contact alone.
  for (const m of [roadMaterial, terrainMat]) {
    if (quality.surfaceDetail) receiveVehicleShade(m);
    else contactShade(m);
  }
  const pavement = new THREE.Mesh(pavementGeometry(out), roadMaterial);
  pavement.receiveShadow = true;
  pavement.name = 'road';
  cullRoad(pavement);
  group.add(pavement);

  // ---------------------------------------------------------------- buildings, airfield landmarks, GSE & desert flora
  const structures = buildAirbaseStructures({
    track,
    quality,
    place,
    ground,
    heading: HEADING,
    lane,
    vehicles: equipment,
    iRunway,
    iLake,
    strips,
    fin,
    finDir,
    lamps,
    lights,
    roofLamps,
    mastLamps,
    casters,
  });
  group.add(structures.group);
  nightEmissive.push(...structures.nightEmissive);

  // ---------------------------------------------------------------- the airfield's lights
  // the approach lights before the threshold of 04R: a bar every 100 ft, the flash running in to the runway
  for (let a = -30.5; a > -915; a -= 30.48) {
    const h = 1.6 + Math.min(3.5, Math.abs(a) * 0.003);
    for (let k = -2; k <= 2; k++) lights.push({ ...place(a, k * 1.6, h + 0.15), color: WHITE, size: 2.2, anim: 0 });
    if (a < -300) lights.push({ ...place(a, 0, h + 0.4), color: WHITE, size: 6, anim: 10 + (915 + a) / 640 });
  }
  // the lakebed has no lights of its own: lanterns stand along the runways' lines where the course follows them
  for (let i = iLake + 40; i < track.count - 30; i += 140) for (const s of [-1, 1]) {
    const p = track.pointAt(i, s * (HALF + 1));
    lights.push({ x: p.x, y: p.y + 0.45, z: p.z, color: AMBER, size: 2.4, anim: 0 });
  }

  // ---------------------------------------------------------------- parked aircraft
  // The 412th Test Wing's F-15Cs face the ramp lane. A missing file and
  // low quality use the stand-ins, seated on the same sloping slab.
  const spots = jetBays.map((k) => ({
    id: 'f15c', matrix: parkedTransform({ a: fld.apron.a0 + 33 + k * 66, b: lane + 78, yaw: -Math.PI / 2 }, LIFT_SLAB),
  }));
  const modelled = quality.surfaceDetail ? spots.filter((s) => parkedModelReady(s.id)) : [];
  const fromModels = parkedFromModels(modelled);
  if (fromModels) {
    fromModels.traverse((o) => {
      o.castShadow = shadows && o.name === 'parked-airframe';
      o.receiveShadow = true;
    });
    group.add(fromModels);
  }
  const parked = parkedJets(
    spots.filter((s) => !fromModels || !modelled.includes(s)),
    (id) => CAR_SPECS[id as CarId],
  );
  if (parked) {
    parked.traverse((o) => {
      o.castShadow = shadows;
      o.receiveShadow = true;
    });
    group.add(parked);
  }

  const field = fieldLights(lights);
  // the red obstruction lights (`render/beacons.ts`, as on every tall thing in the game): steady on the hangars'
  // roofs, flashing on the tower's mast and Shuttle MDD gantry
  const roofBeacons = buildBeacons(roofLamps), mastBeacons = buildBeacons(mastLamps);
  for (const b of [roofBeacons, mastBeacons]) if (b.object) group.add(b.object);
  group.add(field.object);
  // (the game dims what glows by the time of day through the materials in `nightEmissive`: this one stands for the sprites)
  const dial = new THREE.MeshStandardMaterial({ emissiveIntensity: 1 });
  nightEmissive.push(dial);

  return {
    group,
    lamps,
    roadMaterial,
    nightEmissive,
    terrainMaterial: terrainMat,
    covers: fieldCovers(lane),
    roofs: [],
    shadeScene: shadows ? shadeScene(terrain, casters, []) : null,
    update(time, eye) {
      structures.update(time, eye);
      field.uniforms.uTime.value = time;
      field.uniforms.uIntensity.value = 0.25 + 0.75 * Math.min(1, dial.emissiveIntensity);
      // (a photocell, as the wind turbines': on at night and in the rain's dark, off at dawn)
      const dark = Math.min(1, Math.max(0, (dial.emissiveIntensity - 0.3) / 0.4));
      roofBeacons.level.value = dark;
      mastBeacons.level.value = dark * beaconPulse(time);
    },
  };
}

/** The airfield's lights: one camera-facing quad each, a few pixels wide at any distance, steady or flashing. */
function fieldLights(list: Light[]) {
  const n = list.length;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), anim = new Float32Array(n);
  list.forEach((l, i) => {
    pos.set([l.x, l.y, l.z], i * 3);
    col.set(l.color, i * 3);
    size[i] = l.size;
    anim[i] = l.anim;
  });
  const aPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(pos, 3), 'vec3') as unknown as Vec3;
  const aCol = instancedBufferAttribute(new THREE.InstancedBufferAttribute(col, 3), 'vec3') as unknown as Vec3;
  const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(size, 1), 'float') as unknown as Float;
  const aAnim = instancedBufferAttribute(new THREE.InstancedBufferAttribute(anim, 1), 'float') as unknown as Float;
  const uniforms = { uTime: uniform(0), uIntensity: uniform(1) };
  const mat = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const t = uniforms.uTime;
  // The two guard lenses have opposite phase. The beacon turns once in
  // 2.4 s and the approach's flash runs twice a second.
  const guard = aAnim.greaterThanEqual(2).and(aAnim.lessThan(5));
  const blink = step(0.5, fract(t.mul(0.8).add(aAnim)));
  const beacon = step(fract(t.mul(0.42).add(aAnim)), 0.07);
  const running = step(fract(t.mul(2).sub(aAnim)), 0.07);
  const on = select(aAnim.greaterThanEqual(10), running, select(aAnim.greaterThanEqual(5), beacon, select(aAnim.greaterThanEqual(2), blink, 1)));
  const dist = modelViewMatrix.mul(vec4(aPos, 1)).z.negate();
  const projY = (cameraProjectionMatrix as unknown as Float[][])[1][1];
  mat.positionNode = aPos;
  // sized in pixels of a 1080-line screen, whatever the distance and the drawing resolution (as the towns' lights)
  mat.sizeAttenuation = false;
  const limit = aSize.mul(select(guard, 18, 4.5));
  mat.scaleNode = clampNode(aSize.mul(260).div(max(dist, 1)), 2.1, limit).div(1080).mul(2).div(projY);
  const fade = exp(dist.mul(-0.00012));
  const glow = makeGlowTexture();
  Object.assign(mat, { _fieldGlow: glow }); // TSL-only texture owned by this course
  const falloff = texture(glow, uv());
  // The unpremultiplied red channel is flat near the centre. Keep the
  // broad profile at a distance, but fit the guard flash inside its bezel.
  const profile = select(guard, falloff.a.mul(falloff.a), falloff.r);
  mat.colorNode = aCol.mul(on).mul(profile).mul(uniforms.uIntensity).mul(fade.mul(0.8).add(0.2));
  const object = new THREE.Sprite(mat as unknown as THREE.SpriteMaterial);
  object.count = n;
  object.frustumCulled = false;
  object.name = 'airfield-lights';
  return { object, uniforms };
}
