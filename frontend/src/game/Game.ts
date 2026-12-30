import * as THREE from 'three';
import { Track } from './track/Track';
import { COURSES, type CourseId, type CourseInfo } from './track/courses';
import type { TerrainData } from './track/terrain';
import { buildTerrainParallel, terrainStats } from './track/terrainJob';
import { PhysicsWorld, PHYSICS_DT, initRapier } from './vehicle/PhysicsWorld';
import { VehicleSim, emptyInput, type AssistLevel, type VehicleInput } from './vehicle/VehicleSim';
import { CAR_SPECS, gearChoice, type CarId, type CarSpec } from './vehicle/carSpecs';
import { RacingLine } from './ai/RacingLine';
import { AIDriver, AI_PROFILES, type AILevel } from './ai/AIDriver';
import type { VoiceId } from './audio/speech/text';
import { RivalMind, cornerAhead, type Horn, type Moment, type RivalBrain, type Situation } from './ai/RivalMind';
import { buildScenery, vendingSpot, type SceneryResult } from './render/TrackScenery';
import { buildEnvironment, NIGHT, PRESETS, type EnvironmentRig, type TimeOfDay } from './render/Environment';
import { SKY, SKY_LOOK } from './render/sky';
import { CarVisual, TAIL_LAMP } from './render/CarVisual';
import { jetLightSources } from './render/jetGround';
import { REAR_LIGHT, rearLightSources } from './render/rearGround';
import { clearing } from './render/instancing';
import { canopyDay, canopyFace, crownDepth, crownFill, crownGlow, crownRelief, hedgeGlow, loadVegetation, rockLight, SHADOW_LAYER, softLeaves, firmCrowns, leafCrisp, leafDepth, leafFine, leafLace, nearSky, boughGaps, sunflecks, turnedCards, vegetationHold, vegetationLights, vegetationWeather, windTold, type VegetationQuality } from './render/vegetation';
import { WALLS } from './render/weatheredConcrete';
import { DISTANT_WOOD, WOOD_RELIEF, HILLSIDE, TURF } from './render/terrainMaterial';
import { LITTER } from './render/litter';
import { BLOOM, LENS } from './render/lens';
import { HELD, METER } from './render/meter';
import { NEAR } from './render/nearLight';
import { SKY_PHOTO, loadSkyPhotos } from './render/skyPhoto';
import { WIDER } from './render/filmSurroundings';
import { FOLLOW } from './render/temporalTargets';
import { TONE } from './render/tone';
import { occlusionStrength } from './render/ambientOcclusion';
import { COVER_SETS, loadedSpecies, scrubOn, vegetationFiles } from './render/vegetationPlanting';
import { CASTER_LAYER, PICTURE_LAYER } from './render/viewLayers';
import { orderScenery } from './render/drawOrder';
import { VOLUME_SPOTS, volume, volumeSpot } from './render/volumetricLights';
import { gpuBytes } from './render/gpuBytes';
import { forgetShaders, freeBuffers } from './render/threeFixes';
import { buildLampDepth } from './render/lampDepth';
import { airShade, airShadeFrom } from './render/farAir';
import { bakeShade, type ShadeScene } from './render/farShade';
import { dawnSun } from './track/landforms';
import { flakes } from './render/paintFlakes';
import { keyShadow, keyShadowNode } from './render/keyShadow';
import { LAMP_BEAM, LAMP_CANDELA } from './render/lampField';
import { registerLampField } from './render/lampFieldNode';
import { LightAtlas } from './render/lightAtlas';
import { HEADLIGHT, LightRig } from './render/LightRig';
import { shareLamps } from './render/lampShare';
import { BEAM, beamDetail } from './render/beamPattern';
import { RETRO, retroLevel } from './render/retroreflect';
import { barriersAround, lampStreak, lampsAround, mirrorLamps, showSurroundings, steel } from './render/carSurface';
import { PROBE, followProbe, makeProbe, probeCut } from './render/reflectionProbe';
import { REFLECTED, reflectScenery, reflectVehicles } from './render/reflectedScenery';
import { VEHICLE_SHADE, shadeBodies, shownBody, type ShadeBody } from './render/vehicleShade';
import { illuminateMist, sunHaze } from './render/sunHaze';
import { prepareWeather } from './render/weatherTextures';
import { reflection } from './render/roadReflection';
import { town } from './render/lakesideTown';
import { MOTION, motionCut, motionScene, motionState, type MotionBody } from './render/motionBlur';
import { FOCUS, focusScene, focusState } from './render/depthOfField';
import { LOOKS, setGrade } from './render/grade';
import { FREE_GLINT, registerRigLights } from './render/coatGlint';
import { ATTRACT_CAR, ensureVehicleModels, onModelWait, releaseUnusedVehicleModels, vehicleModelKey, vehicleModelReady, type VehicleModel } from './render/vehicleModels';
import { loadMotorway } from './render/autobahnTraffic';
import { KIRIFURI_CARS, loadTrafficModels } from './render/trafficModels';
import { loadParkedJets, parkedStats } from './render/parkedJets';
import { loadServiceVehicles } from './render/airfieldService';
import { loadNaturePhotos, naturePhotos } from './render/naturePhotos';
import { loadRockPhotos, loadSurfaceTextures } from './render/surfaceTextures';
import { loadProps } from './render/props';
import { loadRoadsideModels } from './render/roadsideModels';
import { wetness } from './render/weather';
import { WET_ROAD, filmEmitters, filmList } from './render/wetRoad';
import { findCorners, type Corner, type CornerKind } from './track/corners';
import { paintFor, RemoteRacers, type Peer } from './net/RemoteRacers';
import { NetLink, type LocalState } from './net/NetLink';
import type { GameRenderer } from './render/RenderHost';
import { footprint, onlineGrid } from './net/grid';
import { LobbyLineup } from './net/LobbyLineup';
import { LINEUP_VIEW, type LineupEntry } from './net/lineup';
import { CinematicCamera } from './camera/CinematicCamera';
import { PhotoCamera } from './camera/PhotoCamera';
import { coursePlace, hiddenBehind, townPlace } from './camera/photoPlace';
import { BIKE_CAMERA, CAR_CAMERA, ChaseCamera, JET_CAMERA, TANK_CAMERA, TRAIN_CAMERA } from './camera/ChaseCamera';
import { HIDDEN_OK, clearSwing, fitFraming, hiddenShare, roadsideOccluders, swingSamples, vehicleHull, type Framing, type Occluder, type ScreenBox } from './camera/garageFit';
import { traitsOf } from './vehicle/kinds';
import { InputManager, emptyHands } from './input/Input';
import { GunFx } from './fx/GunFx';
import { Gunnery, type GunneryHost } from './weapons/Gunnery';
import { dirOf, dropAt, gunPose, sightEye, type GunInput } from './weapons/gun';
import { TireSmoke, SkidMarks } from './fx/TireEffects';
import { ExhaustFX, newExhaustState, type ExhaustState } from './fx/Exhaust';
import { Rain } from './fx/Rain';
import { PARTICLE_LIGHT, lightParticlesBy, puffLook, rainLook, updateParticleLight } from './fx/particleLight';
import { AudioEngine } from './audio/AudioEngine';
import { coverShare, rainBodyOf } from './audio/rain';
import { kindOf } from './vehicle/kinds';
import { GhostPlayer, GhostRecorder, type GhostData, type RecordedBackfire } from './race/Ghost';
import { emptyDrive, fillDrive, restartDrive, type DriveHud } from './race/driveHud';
import { tyreTrails } from './fx/tyreTrails';
import { TyrePose } from './race/tyreTrace';
import { RidePose } from './vehicle/ride';
import { clamp, damp, lerp, smoothstep, wrapAngle } from './util/math';
import { Departure } from './race/Departure';
import { jetForLivery } from './vehicle/jets';
import { COLORS, offeredPaint } from './vehicle/paints';
import type { TrackProjection } from './track/Track';
import { trainFaceZ, trainNose } from './render/TrainModel';
import { specForLivery, trainCars } from './vehicle/trains';
import { City, openCity, orOff, type CityFiles } from './city/City';
import type { RoamNet } from './net/RoamNet';
import { openWay } from './roam/houseSight';
import { roadUnder, showroom } from './roam/showroom';
import { RoamDrive, type RoamStage } from './roam/RoamDrive';
import { RoamMemory, type Spot } from './roam/roamHud';
import { RoamTown } from './roam/RoamTown';
import { CITY_BASE } from './city/shinjuku';
import { loadRelief } from './city/relief/files';
import { loadThings } from './city/things/shapes';
import { loadStreetTrees } from './city/trees';
import { RELEASED } from './release';

/** A built course: everything `buildWorld` makes. */
interface World {
  course: CourseInfo;
  track: Track;
  corners: Corner[];
  line: RacingLine;
  terrain: TerrainData;
  physics: PhysicsWorld;
  scenery: SceneryResult;
  env: EnvironmentRig;
  dry: { road?: { roughness: number; color: THREE.Color; normal: number }; terrain?: number };
  /** where the vending machine glows, if the course has one */
  vending: THREE.Vector3 | null;
  /** the free mode's town (`city/City.ts`), which streams what the others have built once */
  city: City | null;
  /** what it holds on the GPU, roughly (MB; counted when it is put aside) */
  mb: number;
}

export type GamePhase = 'loading' | 'attract' | 'garage' | 'countdown' | 'racing' | 'finished' | 'replay' | 'roam';
export type RaceMode = 'time_attack' | 'rival' | 'ghost' | 'online';

export interface QualitySettings {
  /** post-processing on: the scene is drawn into an offscreen buffer, not straight to the screen */
  bloom: boolean;
  shadows: boolean;
  shadowMapSize: number;
  treeDensity: number;
  headlightShadows: boolean;
  /** a second shadow map round the shown car, and shadows that soften with the distance from what throws them (`render/keyShadow.ts`) */
  contactShadows?: boolean;
  photoTextures: boolean;
  treeLod: number;
  /** the Blender-made vegetation: which set, how far its levels of detail reach, how much undergrowth */
  vegetation: VegetationQuality;
  /** the ground's, the road's and the roadside's layered materials: 0 = the plain ones, 1–3 = medium to ultra */
  surfaceDetail?: number;
  /** a cube of pictures of the surroundings, taken round the shown car, for its mirror images (`render/reflectionProbe.ts`) */
  probe?: boolean;
  /** the lens' blur in the garage, the title and the replay (`render/depthOfField.ts`) */
  focus?: boolean;
}

export interface RaceConfig {
  mode: RaceMode;
  carId: CarId;
  rivalLevel?: AILevel;
  /** the player's record against this rival and the medal held on the course: what the rival knows when it speaks */
  rivalRecord?: { wins: number; losses: number; medal: 'none' | 'bronze' | 'silver' | 'gold' };
  /** body colour (a train: its livery) chosen in the car select */
  color?: string;
  ghost?: { data: GhostData; label: string; carId: CarId; timeMs: number; splits?: number[] } | null;
  /** online battle: shared green light (performance.now() ms), this client's grid slot, the others */
  online?: { startAt: number; slot: number; peers: Peer[] };
}

/** driving about the free mode's town */
export interface RoamConfig {
  carId: CarId;
  color?: string;
  /** where to begin (m, heading in rad); where the player stood last, or the vehicle was chosen, when left out */
  at?: Spot;
}

export interface RaceResult {
  trackId: CourseId;
  mode: RaceMode;
  carId: CarId;
  timeMs: number;
  splitsMs: number[];
  rivalLevel?: AILevel;
  rivalWon?: boolean;
  rivalTimeMs?: number;
  rivalCarId?: CarId;
  rivalGhost?: GhostData;
  /** the paints the two raced in (the replay draws them so; none = the vehicle's default) */
  color?: string;
  rivalColor?: string;
  ghost: GhostData;
  topSpeedKmh: number;
  driftScore: number;
}

/** Mutable HUD snapshot read by the React overlay every animation frame. */
export interface HudState {
  speedKmh: number;
  rpm: number;
  redline: number;
  gear: number;
  raceTime: number;
  countdown: number;
  splits: number[];
  lastSplitDelta: number | null;
  lastSplitIndex: number;
  progress: number;
  rivalProgress: number | null;
  /** what the rival says (before the start, at the finish); `seq` changes with every new line */
  rivalLine: { text: string; moment: Moment; seq: number } | null;
  ghostProgress: number | null;
  position: number;
  gapMeters: number;
  wrongWay: boolean;
  driftCombo: number;
  driftScore: number;
  boost: number;
  /** a fighter's (0…1); its `rpm` is the engines' speed (N2, 100 % = 10 000) */
  afterburner: number;
  sectorFlashT: number;
  /** pace note for the next tight bend; null when none is close */
  corner: { dir: 1 | -1; kind: CornerKind; dist: number; seq: number } | null;
  /** online battle standings, leader first */
  online: { id: number; name: string; slot: number; me: boolean; s: number; finMs: number | null; lost: boolean }[] | null;
  /** a tank's gun (null in anything else) */
  gun: GunHud | null;
  /** what the instruments and the drawn controls show of the vehicle (race/driveHud.ts) */
  drive: DriveHud;
}

/**
 * A tank's gun as the HUD shows it: `loaded` 0…1 (1 = a round is in; `reload` s to go), `ammo` rounds left;
 * `scope`: the gunner's sight is in use, at `zoom`×; `range` (m) the fire control works with (`lased`: the laser's,
 * else the battle-sight range); `off`: how far the gun is from where it is being laid (rad); `bearing`: the turret
 * off the hull (rad, + = left), `elevation`: the gun over the turret ring's plane (rad). `sight` / `mark`: where the line of sight ends and where the round would be at that
 * range, on the screen (0…1 from the top left; `on`: in the picture).
 */
export interface GunHud {
  loaded: number;
  reload: number;
  ammo: number;
  scope: boolean;
  zoom: number;
  range: number;
  lased: boolean;
  off: number;
  bearing: number;
  elevation: number;
  sight: { x: number; y: number; on: boolean };
  mark: { x: number; y: number; on: boolean };
}

type Listener = (e: GameEvent) => void;
export type GameEvent =
  | { type: 'phase'; phase: GamePhase }
  | { type: 'loading'; progress: number; label: string }
  /** work in the background the player waits for (a model on its way): a short label, null when it is over */
  | { type: 'busy'; label: string | null }
  | { type: 'finish'; result: RaceResult }
  /** the rival spoke (`hud.rivalLine`): the results screen shows what it says after the race */
  | { type: 'rivalLine'; moment: Moment; text: string }
  /** the garage shows a vehicle (a picker's choice reaching the engine): what an online room tells the others */
  | { type: 'garage'; carId: CarId; color?: string }
  | { type: 'sector'; index: number; timeMs: number; deltaMs: number | null };

interface Racer {
  sim: VehicleSim;
  visual: CarVisual;
  ai?: AIDriver;
  input: VehicleInput;
  proj: TrackProjection;
  lastSafe: { s: number; t: number };
  flippedTime: number;
  finished: boolean;
  finishTime: number;
  exhaust: ExhaustState;
  /** a fighter past the line: its take-off */
  departure?: Departure;
}

/** the light of a pass' drinks machines on the road before them, by night (cd) */
const VENDING = 9;
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _f = new THREE.Vector3();
/** the garage camera as it would stand at a point of its swing (`garageExtent`, `garageClearPart`) */
const _fitCam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
const _replayRide = new RidePose();
const _fitVP = new THREE.Matrix4(), _fitEye = new THREE.Vector3();
/** the farthest the car select's fit steps the camera back (× its standard distance) */
const GARAGE_FIT_MAX = 4;
/**
 * points of the swing looked at for a clear view of the vehicle, and the least part of it the camera keeps to (of −1…1)
 * (a sign or a post passed close to the camera hides the vehicle for less than 0.06 of the swing: 17 points missed one
 * that hid 72 % on 霧降湖, 11-20)
 */
const CLEAR_SAMPLES = 33, CLEAR_SWING = 1;
const _clearPass1 = new Uint8Array(CLEAR_SAMPLES);
const _clearEyes = new Float32Array(CLEAR_SAMPLES * 3);
/** what the garage camera never counts as standing between it and the vehicle: the land and the road (their own rules), the forest (cleared round the camera), the traffic, the people */
const NOT_OCCLUDING = new Set([
  'trees', 'clutter', 'traffic', 'town-people', 'terrain-near', 'terrain-far', 'road', REFLECTED, 'vending-lit',
  'city-ground', 'city-wires', 'city-ground-far', 'city-walls-far', 'city-solids-far',
]);
const _tip = new THREE.Vector3(), _replayVelocity = new THREE.Vector3(), _houseFrom = new THREE.Vector3();
/** where the garage's camera stands in the town, off the street's way (rad), in the order they are preferred */
const CITY_VIEWS = [-0.75, 0.75, -2.35, 2.35];
/** tyre grip on a wet road (rain) as a share of the dry grip */
export const WET_GRIP = 0.8;
const _beamFwd = new THREE.Vector3(), _beamTo = new THREE.Vector3();
/**
 * What the puffs are made of (`fx/particleLight.ts` `puffLook`): by night their share of the light on them (linear
 * albedo: tyre smoke and the rain's spray off the tyres share a pool, a gun's smoke and dust; exhaust is thin and
 * grey: its sprites are drawn as opaque as a puff of smoke, and what is seen of the gas is a little soot and water, so
 * its share is lower (0.55 until 12-16: a car's idle plume under a street lamp stood as a pink-orange blob brighter
 * than the lit road around it)), by day the colour they had (the dawn sun's light on them, set on pictures).
 */
const PUFFS = {
  smoke: { albedo: 0.75, day: '#d9d4cf' },
  // (by day a third of it: what a warm engine lets out is not seen in the sun, and in the shade of the houses, in the sun's own colour
  // ('#c4c1bd'), it hung as a brown stain over the road)
  exhaust: { albedo: 0.3, day: '#b2b6bc' },
  gun: { albedo: 0.5, day: '#cfc9c2' },
};
/**
 * When a vehicle dips its lamps (`updateBeams`): another one's tail end is nearer than `on` m ahead of it (and
 * until it is `off` m away), no further beside its axis than `beside` m + `across` of the way there (the hot spot
 * and half a lane: a car round the next bend is not in the beam).
 */
const DIP = { on: 45, off: 60, beside: 2, across: 0.27 };
/** car states go out this often (s): every other frame of a 60 Hz screen, so the peers get them evenly spaced */
/** how long a rival's line waits for its voice before it is shown without it, ms */
const VOICE_WAIT = 700;
/** the garage shows a vehicle once its shaders are compiled, or this long (ms) after it was asked for if that never comes back */
const GARAGE_COMPILE_WAIT = 4000;
/** a race starts once the shaders of its vehicles are made (`prepareRace`), or this long (ms) after if that never comes back */
const RACE_COMPILE_WAIT = 6000;
/** a garage request this soon (ms) after the one before it is part of a run (a key held down or tapped fast) … */
const GARAGE_RUN = 150;
/** … and its vehicle is built once no other has been asked for this long (ms; a held key repeats every 30–40 ms) */
const GARAGE_SETTLE = 60;
/** One shared deadline for Edwards' parked aircraft and ground equipment. */
const PARKED_WAIT = 6000;
const NET_SEND_INTERVAL = 1 / 30;
/** the acceleration sent with a state is smoothed over about this long (s): suspension chatter and wall hits are not a trend */
const NET_ACC_TAU = 0.06;

export class Game {
  readonly root = new THREE.Group();
  /** how the street lamps' highlights in the cars' clear coats are drawn (render/carSurface.ts; uniforms: probes may try values) */
  readonly lampStreak = lampStreak;
  readonly steel = steel;
  /** the headlights' level, reach and cone, their distribution, their glow in the haze: live, for a probe */
  readonly headlight = HEADLIGHT;
  readonly beam = BEAM;
  readonly haze = volume;
  /** the vehicles' shade on the ground (`render/vehicleShade.ts`: under the lamps, in others' headlights, from the sky): live, for a probe */
  readonly vehicleShade = VEHICLE_SHADE;
  /** what sign sheeting and delineator lenses send back to a vehicle's lamps (`render/retroreflect.ts`): live, for a probe */
  readonly retro = RETRO;
  /** what the rain, spray, smoke and exhaust take of the light (`fx/particleLight.ts`): live, for a probe (the time of day's part on `applyTimeOfDay`) */
  readonly particleLight = PARTICLE_LIGHT;
  /** the tail lamps' light on the spray and smoke behind a vehicle (`render/CarVisual.ts` `TAIL_LAMP`): live, for a probe */
  readonly tailLamp = TAIL_LAMP;
  /** the sky's looks that are the owner's to choose (`render/sky.ts` `SKY_LOOK`: the sun's and moon's size): live, for a probe */
  readonly sky = SKY_LOOK;
  /** the sky's uniforms (`render/sky.ts` `SKY`, set by the time of day and the camera): for a probe to read or try */
  readonly skyUniforms = SKY;
  /** how far the far trees' light leans towards the side the viewer sees (`render/vegetation.ts` `canopyFace`): live, for a probe */
  readonly canopyFace = canopyFace;
  readonly canopyDay = canopyDay;
  readonly nearSky = nearSky;
  readonly airShade = airShade;
  readonly crownRelief = crownRelief;
  readonly leafCrisp = leafCrisp;
  readonly leafLace = leafLace;
  readonly leafFine = leafFine;
  readonly windTold = windTold;
  readonly leafDepth = leafDepth;
  readonly boughGaps = boughGaps;
  /** leaves cut out by chance where frames are gathered over time (`render/vegetation.ts`), and the weather on the walls (`render/weatheredConcrete.ts`): live, for a pair */
  readonly softLeaves = softLeaves;
  readonly firmCrowns = firmCrowns;
  readonly turnedCards = turnedCards;
  readonly distantWood = DISTANT_WOOD;
  readonly woodRelief = WOOD_RELIEF;
  readonly crownDepth = crownDepth;
  readonly crownFill = crownFill;
  readonly crownGlow = crownGlow;
  readonly hedgeGlow = hedgeGlow;
  /** the gaps between the leaves in a tree's shade: live, for a pair */
  readonly sunflecks = sunflecks;
  readonly walls = WALLS;
  /** the rills and clumps of an open hillside (`render/terrainMaterial.ts`): live, for a pair */
  readonly hillside = HILLSIDE;
  readonly turf = TURF;
  /** fallen leaves on the road (`render/litter.ts`): live, for a pair */
  readonly litter = LITTER;
  /** how light the rocks are against their map, buried foot and free top: live, for a probe */
  readonly rockLight = rockLight;
  /** what the camera leaves on the picture (`render/lens.ts` `LENS`: lateral colour, vignette, grain, dither): live, for a probe */
  readonly lens = LENS;
  /** the bloom's uniforms (`render/lens.ts` `BLOOM`): live, for a probe */
  readonly bloom = BLOOM;
  /** how the scene's light becomes the picture's (`tone.ts`), live for a probe */
  readonly tone = TONE;
  /** the photographed sky of the dawn and the night (`skyPhoto.ts`), live for a probe */
  readonly skyPhoto = SKY_PHOTO;
  /** how rough a wet road is for what is wide; from which share on an image's motion counts (live) */
  readonly filmWider = WIDER;
  readonly follow = FOLLOW;
  /** what things take from and give to the light of those beside them (`nearLight.ts`), live for a probe */
  readonly near = NEAR;
  /** the camera's light meter (`meter.ts`), live for a probe */
  readonly meter = METER;
  /** how much of what is bright is held back where it stands (`meter.ts`), live for a probe */
  readonly held = HELD;
  /** the title's and the replay's motion blur (`render/motionBlur.ts` `MOTION`: shutter, longest streak, hold): live, for a probe */
  readonly motionBlur = MOTION;
  /** the garage's, the title's and the replay's lens (`render/depthOfField.ts` `FOCUS`: f-numbers, widest blur) and what it does now: live, for a probe */
  readonly focus = FOCUS;
  readonly focusNow = focusState;
  /** Gain of local images in wet pavement, for matched photographs. */
  readonly reflection = reflection;
  readonly town = town;
  readonly sunHaze = sunHaze;
  /** the cars' mirror images of what stands round them (`render/reflectionProbe.ts`): live, for a probe */
  readonly reflections = PROBE;
  /** whether the motion blur is drawn now, and with how many vehicles' boxes: for a probe */
  get motionNow() {
    return motionState();
  }
  /** how dark full ambient occlusion is (`render/ambientOcclusion.ts`): live, for a probe */
  readonly occlusion = occlusionStrength;
  /** whether the sun's / moon's shadow map is read (`render/keyShadow.ts`; the time of day sets it): live, for a probe */
  readonly keyShadow = keyShadow;
  /** the flakes in a metallic or pearl paint, at quality ultra (`render/paintFlakes.ts`), live for a probe */
  readonly paintFlakes = flakes;
  /** the water on a wet road and the lamps seen in it (`render/wetRoad.ts`): live, for a probe */
  readonly wetRoad = WET_ROAD;
  readonly rearLight = REAR_LIGHT;
  /** the lamps whose images a wet road shows now (`render/wetRoad.ts`): for a probe */
  get wetImages() {
    return filmList();
  }
  /** the paints each vehicle offers, first = default (`vehicle/paints.ts` `COLORS`): for a probe (tools/paint-drawn.cjs) */
  readonly paints: Readonly<Record<string, readonly string[]>> = COLORS;
  /**
   * How bright the land is by night and in rain: the share of v3.4.1's moon and sky light (`render/Environment.ts`
   * `NIGHT`). Setting it applies it to the time of day that is shown: live, for a probe and for the owner's choice.
   */
  get nightLevel() {
    return NIGHT.level;
  }
  set nightLevel(level: number) {
    NIGHT.level = Math.max(0, level);
    if (this.env) this.applyTimeOfDay(this.timeOfDay);
  }
  track!: Track;
  terrain!: TerrainData;
  physics!: PhysicsWorld;
  line!: RacingLine;
  scenery!: SceneryResult;
  env!: EnvironmentRig;
  input: InputManager;
  audio: AudioEngine | null = null;
  chase!: ChaseCamera;
  smoke = new TireSmoke();
  exhaust = new ExhaustFX();
  skids = new SkidMarks(8);
  rain = new Rain();
  /** tyre grip multiplier from the weather (wet roads); the course's own surface multiplies in (`roadGrip`) */
  weatherGrip = 1;
  course!: CourseInfo;
  /** the town of the free mode while it is shown */
  city: City | null = null;
  /** the courses that were shown before and are still built, the one left longest ago first */
  private kept = new Map<CourseId, World>();
  /** Outside the cache budget during a return, still using shared textures and geometry. */
  private readonly restoring = new Set<World>();
  /** the environment of the world left last. While it is still `env`, no world stands: the next one is on its way or
   * did not come, and what the fields hold is of the world before, which must not be left a second time. */
  private leftEnv?: Game['env'];
  private get worldless() {
    return this.env === this.leftEnv;
  }
  private vending: THREE.Vector3 | null = null;
  /**
   * Courses stay built besides the one shown (coming back to one is then a matter of a second instead of a
   * rebuild): each holds its geometry and textures on the GPU and its terrain and physics in memory. At most
   * `keepCourses` of them and `keepBudget` MB of GPU memory by our own count (`render/gpuBytes.ts`); what was left
   * longest ago is freed first. 0 = nothing is kept.
   */
  keepCourses = 3;
  keepBudget = 0;
  private dryMaterials: { road?: { roughness: number; color: THREE.Color; normal: number }; terrain?: number } = {};

  phase: GamePhase = 'loading';
  paused = false;
  hud: HudState = {
    speedKmh: 0, rpm: 0, redline: 8000, gear: 1, raceTime: 0, countdown: 0, splits: [], lastSplitDelta: null, lastSplitIndex: -1,
    progress: 0, rivalProgress: null, rivalLine: null, ghostProgress: null, position: 1, gapMeters: 0, wrongWay: false, driftCombo: 0, driftScore: 0,
    boost: 0, afterburner: 0, sectorFlashT: 0, corner: null, online: null, gun: null, drive: emptyDrive(),
  };

  private listeners = new Set<Listener>();
  private accumulator = 0;
  private time = 0;
  /** advances only with physics steps: race timing is independent of the frame rate */
  private simTime = 0;
  private player: Racer | null = null;
  private rival: Racer | null = null;
  /**
   * Whom a rival may ask for its lines and for its two moves, blocking and the horn (`ai/RivalMind.ts`: the
   * server's language model, set by the UI). Empty: the game's own lines and rules. Nobody asked ever drives.
   */
  rivalBrains: RivalBrain[] = [];
  /**
   * The rivals' voice, given by the interface like the brains (audio/speech: a model on the GPU, there only when
   * the player wanted it and WebGPU exists): a line as sound, or nothing — then the line is only shown.
   */
  rivalVoice: ((text: string, voice: VoiceId) => Promise<{ pcm: Float32Array<ArrayBuffer>; rate: number } | null>) | null = null;
  private mind: RivalMind | null = null;
  /**
   * The free mode: the drive through the town while there is one (`roam/RoamDrive.ts`), what a stay there leaves behind,
   * and what the interface gives it as it gives the rivals their brains: the other players (null: alone) and the
   * server's clock, which all of them share.
   */
  roam: RoamDrive | null = null;
  readonly roamMemory = new RoamMemory();
  /** the free mode's car stereo (`tune`), and whether a battle's music plays instead of it */
  private readonly stereo = { track: null as string | null, battle: false };
  roamNet: RoamNet | null = null;
  roamClock = { serverNow: () => Date.now(), toLocal: (ms: number) => ms - Date.now() + performance.now() };
  private lineSeq = 0;
  /** game time at which the line on the HUD is taken away */
  private lineUntil = 0;
  private attractCar: Racer | null = null;
  private ghost: { player: GhostPlayer; visual: CarVisual; label: string; splits?: number[] } | null = null;
  private recorder = new GhostRecorder();
  private rivalRecorder = new GhostRecorder();
  private replay: {
    cars: { player: GhostPlayer; visual: CarVisual; wheelRot: number; last: THREE.Vector3; exhaust: ExhaustState; tyres: TyrePose }[];
    t: number;
    duration: number;
    proj: TrackProjection;
  } | null = null;
  private config: RaceConfig | null = null;
  private countdownT = 0;
  private raceStartTime = 0;
  private wrongWayT = 0;
  private topSpeed = 0;
  private driftT = 0;
  private bestSplits: number[] | null = null;
  /** a shot a menu asks for and holds while it is up (the conditions screen: the road ahead under the sky) */
  menuShot: 'sky' | null = null;
  /**
   * For probes (tools/, a report to look into): the camera stands at `from` and looks at `at`, whatever the phase.
   * `lookFrom` sets it in the road's own terms.
   */
  spy: { from: THREE.Vector3; at: THREE.Vector3 } | null = null;
  private readonly cinematic = new CinematicCamera();
  private garageCar: CarVisual | null = null;
  /** counts what was asked to be shown: a show that waited for a model goes ahead only if nothing came after it */
  private asked = 0;
  private stopModelWait?: () => void;
  /** the vehicle the garage was last asked for, not built yet (`showGarage`); `at`: not built before this time (ms) */
  private garageNext: { ask: number; carId: CarId; color?: string; deadline: number; at: number; fetching?: boolean } | null = null;
  /** the vehicle built for the garage whose shaders are being compiled (one at a time: the next waits for it) */
  private garageBuild: { ask: number; carId: CarId; color?: string } | null = null;
  /** when the garage was last asked for a vehicle (ms) */
  private garageAskAt = -Infinity;
  private garageTimer: ReturnType<typeof setTimeout> | undefined;
  /** visuals whose compile has not settled: one of them is disposed only after it has (`retire`) */
  private compiling = new Map<CarVisual, Promise<unknown>>();
  private garageAngle = 0;
  /** world yaw of the camera offset that looks from the hillside out over the valley */
  private garageViewYaw = 0;
  /** the chase camera was last set up for a train (cab view by default) */
  private cameraForTrain = false;
  /** camera dragged around the car (car list, car select); null = the slow automatic swing */
  private garageOrbit: { yaw: number; pitch: number; dist: number; moved?: boolean } | null = null;
  /** garage camera distance factor (a train is far longer than a car) and the point it frames */
  private garageScale = 1;
  private garageFocus = new THREE.Vector3();
  /**
   * Where the garage camera puts the vehicle on the screen: it aims this far to its right of and above the vehicle
   * (m at a car's distance; the default leaves the car left of centre, beside the card on the right; the car select
   * has its list on the left and the thumbnail tool wants it in the middle), with a factor on the distance. With
   * `free` (the part of the screen the vehicle has, NDC: the picker or the catalogue) the game checks it
   * against the vehicle itself and steps back and aims anew where the vehicle would leave that part (`fitGarage`).
   */
  garageFraming: Framing & { free?: ScreenBox } = { right: 2.4, up: 0, zoom: 1 };
  /** the framing the garage camera works with: `garageFraming`, or what `fitGarage` made of it for the vehicle there */
  private garageFit: Framing & { stand?: number } = this.garageFraming;
  /** what `garageFit` was made for (it is made again when one of them changes) */
  private garageFitFor: { frame: object | null; car: CarVisual | null; aspect: number } = { frame: null, car: null, aspect: 0 };
  /** points on the shown vehicle (world; a train's leading car): what has to stand in the free part of the screen (made when needed) */
  private garageHull: Float32Array | null = null;
  /** what stands by the road round the garage's vehicle, which a camera stepped back could have between it and the vehicle (kept per course spot, grown when a larger vehicle asks for a wider reach) */
  private garageOccluders: Occluder[] | null = null;
  private garageOccludersScenery: THREE.Object3D | null = null;
  private garageOccludersAt = new THREE.Vector3();
  private garageOccludersWithin = 0;
  /** where on the road the garage's vehicle stands (s), and the road's way there */
  private garageSpot = 0;
  private garageHeading = 0;
  /**
   * the field of view's widening that gives back what the bank rule took off the camera's distance (1 = none): the
   * vehicle keeps the size the framing asked for, seen from where the camera may stand
   */
  private garageLens = 1;
  /** every light of the game, made once (the shaders are built for the set: see there) */
  private lights!: LightRig;
  /** camera height above the focus per unit of scale, in the automatic swing (a line-up is looked at from higher up) */
  private garageLift = 1.7;
  /** the online waiting room's vehicles, in place of the garage's single car (`showLobby`) */
  private lobby: LobbyLineup | null = null;
  /** where the line-up's camera is heading (the framing follows the members as they come, go and change vehicles) */
  private lobbyView = { focus: new THREE.Vector3(), scale: 1, stand: 1, ends: [new THREE.Vector3(), new THREE.Vector3()] as const };
  timeOfDay: TimeOfDay = 'night';
  assist: AssistLevel = 1;
  autoShift = true;
  showGhost = true;
  /** car-to-car contact of the player, gathered over the physics steps of a frame */
  private contact = { touching: false, wasTouching: false, impulse: 0, cooldown: 0 };
  private contactShake = 0;
  /** HUD pace notes + warning beeps before tight bends */
  cornerGuide = true;
  corners: Corner[] = [];
  /**
   * The guns of a race with a tank in it (weapons/Gunnery.ts: the player's gun, the shells in the air, what a hit
   * does); null in every other race.
   */
  gunnery: Gunnery | null = null;
  /** flash, smoke, tracers, bursts: made with the first such race (a build without tanks never has them) */
  private gunFx: GunFx | null = null;
  private gunHands = emptyHands();
  /** what the hands asked since the last physics step */
  private gunIn: GunInput = { dYaw: 0, dPitch: 0, stabilised: false, recentre: false };
  private gunFire = false;
  /** the trigger was pulled in a frame: held for the next physics step (a frame can pass without one) */
  private gunPull = false;
  private gunScope = false;
  /** the sight's higher magnification is swung in */
  private gunZoomHigh = false;
  /** gun and sight before the last physics step: drawn between the two, as the vehicle is */
  private gunPrev = { yaw: 0, pitch: 0, sYaw: 0, sPitch: 0, wYaw: 0, wPitch: 0 };
  /** the gun as drawn this frame: the gunner's eye, the line of sight, the bore */
  private gunDraw = { eye: new THREE.Vector3(), line: new THREE.Vector3(), trunnion: new THREE.Vector3(), muzzle: new THREE.Vector3(), dir: new THREE.Vector3() };
  private gunSight = { eye: new THREE.Vector3(), dir: new THREE.Vector3(), up: new THREE.Vector3(), fov: 60 };
  private gunAim = { yaw: 0, pitch: 0 };
  /** other players' cars in an online battle */
  remotes!: RemoteRacers;
  /** id of the local player in an online battle */
  onlineSelfId = 0;
  /** the car-state exchange of an online battle (`remotes` draws what it receives); `net.stats()` are its numbers */
  readonly net = new NetLink();
  /**
   * The frame's moment on the wall clock (ms, as performance.now): advanced by the frame time, like the physics,
   * and only nudged towards performance.now(), which is read at an uneven point of every frame. Online, a
   * millisecond of unevenness would move the other cars by 5 cm at 180 km/h.
   */
  private wall = 0;
  /** the moment of the latest physics state on that clock (ms) */
  private stateWall = 0;
  private netSendT = 0;
  /** physics seconds per wall-clock second, smoothed */
  private simRate = 1;
  private netUrgent = false;
  /** counts the local car's respawns for the peers (2 bit) */
  private netEpoch = 0;
  private netAcc = new THREE.Vector3();
  private netVel = new THREE.Vector3();
  private rideHeights = new Map<CarId, number>();
  /** stand-in for the post-processing buffer when compiling shaders (see precompile) */
  private compileTarget: THREE.RenderTarget | null = null;
  /** compiles the scene's shaders for the buffers it is really drawn into (the render host's scene pass), when given */
  compileScene: ((hold: boolean) => Promise<unknown>) | null = null;
  /**
   * … and those of one object that is not in the scene yet (a model about to be shown), when given. `stale`: true
   * once the object is not wanted any more (the compile is then not started, or stopped after the part it is at).
   */
  compileObject: ((object: THREE.Object3D, stale?: () => boolean) => Promise<unknown>) | null = null;
  /**
   * The last `prepareRace`: how long the race waited for it (ms, models and compile), and whether it started
   * without its compile (`late`: `RACE_COMPILE_WAIT` reached; the race's frames then build what was not made).
   * Null while one is under way. For tools (`race-builds`, `gpu-errors`).
   */
  raceCompile: { ms: number; late: boolean } | null = null;
  private cornerIdx = 0;
  private warnedCorner = -1;
  /** debug/testing: let an AI drive the player car and speed up simulated time */
  autoDrive = false;
  timeScale = 1;

  constructor(
    readonly renderer: GameRenderer,
    readonly scene: THREE.Scene,
    readonly camera: THREE.PerspectiveCamera,
    readonly quality: QualitySettings,
  ) {
    this.root.name = 'game-root';
    this.input = new InputManager();
  }

  on(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  private emit(e: GameEvent) {
    this.listeners.forEach((l) => l(e));
  }

  private async yieldFrame(progress: number, label: string) {
    this.emit({ type: 'loading', progress, label });
    await new Promise((r) => setTimeout(r, 0));
  }

  /**
   * A course laid out and its terrain on the way: the heights are worked out on the other cores
   * (`track/terrainJob.ts`) while this thread goes on with whatever does not need them.
   */
  private survey(courseId: CourseId, title?: Promise<void>, off?: AbortSignal) {
    const course = COURSES[courseId];
    const { surfaceDetail = 0, photoTextures, vegetation } = this.quality;
    const track = new Track(course.design);
    // (waited for before the sky is made)
    void loadSkyPhotos(courseId, surfaceDetail);
    if (course.style === 'city') {
      const city = openCity(this.renderer, CITY_BASE, surfaceDetail, off);
      return { track, city, terrain: Promise.resolve(null), assets: Promise.all([title, loadSurfaceTextures(course, Math.max(1, surfaceDetail), photoTextures), RELEASED.citytrees && loadStreetTrees(vegetation), RELEASED.citythings && surfaceDetail && loadThings(), this.relieved && loadRelief()]), apron: null };
    }
    // Queue the worker script before the large pictures. Without workers, start the requests before doing the
    // heights synchronously on this thread.
    const heights = () => buildTerrainParallel(courseId, track, course.landform);
    const terrain = typeof Worker === 'undefined' ? Promise.resolve().then(heights) : heights();
    const scans = loadNaturePhotos(this.renderer, course, surfaceDetail);
    const assets = Promise.all([
      title,
      loadSurfaceTextures(course, surfaceDetail, photoTextures, scans || naturePhotos() ? Promise.resolve(scans).then(() => !!naturePhotos()) : null),
      scans,
      loadProps(course, surfaceDetail >= 3),
      course.style === 'touge' && surfaceDetail ? loadRoadsideModels() : null,
      loadVegetation(vegetationFiles(course.style, vegetation.undergrowth > 0, scrubOn(course.style, vegetation) > 0, vegetation.overhang), vegetation.tier).then(() => {
        if (course.style === 'touge' && photoTextures && (vegetation.tier === 'legacy' || !loadedSpecies(COVER_SETS.touge).ids.length)) return loadRockPhotos();
      }),
      // Both the moving and parked cars use the small pre-baked meshes, independent of the player's rig.
      course.style === 'autobahn' ? loadMotorway(!!(this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) : null,
      course.id === 'kirifuri-lakeside' && surfaceDetail >= 2 ? loadTrafficModels(KIRIFURI_CARS) : null,
    ]);
    const apron = course.style === 'airbase' && surfaceDetail ? Promise.all([loadParkedJets(), loadServiceVehicles()]) : null;
    return { track, city: null, terrain, assets, apron };
  }
  /** how the last terrain was worked out (threads, ms, why not on workers): for probes */
  readonly terrainJob = terrainStats;
  /** how the parked aircraft's models were made (ms): for probes */
  readonly parkedJob = parkedStats;

  async load(courseId: CourseId, timeOfDay: TimeOfDay) {
    this.timeOfDay = timeOfDay;
    prepareWeather(this.quality.surfaceDetail ?? 0);
    // The attract car goes first, including when the course itself has traffic.
    this.stopModelWait = onModelWait((n) => this.emit({ type: 'busy', label: n > 0 ? '車両モデルを読み込み中' : null }));
    const ahead = this.survey(courseId, ensureVehicleModels([ATTRACT_CAR]));
    await this.yieldFrame(0.05, '物理エンジンを初期化中');
    await initRapier();
    await this.yieldFrame(0.08, 'コースの素材を読み込み中');
    this.root.add(this.smoke.points, this.skids.mesh, this.rain.mesh, this.exhaust.group);
    this.exhaust.density = this.quality.treeDensity < 0.6 ? 0.6 : 1;
    this.rain.setShare(this.quality.surfaceDetail ? 1 : 0.5, (this.quality.surfaceDetail ?? 0) >= 2);
    this.remotes = new RemoteRacers(this.root, (id) => this.rideHeightOf(id), false, this.net);
    beamDetail.sides = (this.quality.surfaceDetail ?? 0) >= 3;
    // the lights: all of them now, none later (the street lamps are one of them, whatever the course)
    registerLampField(this.renderer);
    LightAtlas.renderer = () => this.renderer;
    registerRigLights(this.renderer);
    this.lights = new LightRig(this.quality);
    this.camera.layers.enable(PICTURE_LAYER);
    // (the rain, spray, smoke and exhaust take their light from the street lamps too: before any of their shaders)
    lightParticlesBy(this.lights.lamps);
    // (a car's paint and glass show the lamps as a mirror does; the lowest quality keeps the plain environment map)
    if (this.quality.surfaceDetail) mirrorLamps(this.lights.lamps);
    if (this.quality.probe) makeProbe(this.lights.group);
    // (the sun's / moon's shadow: the map near the camera, the course's baked shade beyond it)
    if (this.quality.shadows) this.lights.key.shadow.shadowNode = keyShadowNode(this.lights.key, this.lights.farShade, this.lights.keyMap, this.lights.near);
    // (the trees' shadow meshes are drawn into this light's shadow map only)
    this.lights.key.shadow.camera.layers.enable(SHADOW_LAYER);
    // (the vehicles' shadow hulls: `render/shadowHull.ts`; the headlights' map sees them too, `LightRig`)
    this.lights.key.shadow.camera.layers.enable(CASTER_LAYER);
    vegetationLights(this.lights.key, this.lights.hemi, this.quality.shadows ? this.lights.farShade : null);
    airShadeFrom(this.quality.shadows && (this.quality.surfaceDetail ?? 0) > 2 ? this.lights.farShade : null);
    this.root.add(this.lights.group);
    this.scene.fog = this.lights.fog;
    this.scene.add(this.root);
    this.chase = new ChaseCamera(this.camera, (x, z, y) => this.city?.physics.surface(x, z, y + 3) ?? this.terrain.heightAt(x, z));
    // the title's car is made with the world, under the loading screen, and its shaders built in the world's compile:
    // made with the title, the title's first frame built them (0.5 s of standing picture, 11-18)
    await this.buildWorld(courseId, () => this.startAttract(false), undefined, ahead);
    this.setPhase('attract');
  }

  /** Whether the vehicle in this paint can be built now (including a fallback after a failed load). */
  vehicleReady(carId: CarId, color?: string) {
    return vehicleModelReady({ carId, color });
  }

  /** Exactly what startRace and RemoteRacers will draw. Ghost data has no paint, so it uses the base model. */
  private raceVehicles(cfg: RaceConfig): VehicleModel[] {
    const models: VehicleModel[] = [{ carId: cfg.carId, color: cfg.online ? paintFor(cfg.carId, cfg.color) : cfg.color }];
    for (const p of cfg.online?.peers ?? []) models.push({ carId: p.carId, color: paintFor(p.carId, p.color) });
    if (cfg.mode === 'rival' && cfg.rivalLevel) {
      const rival = this.course.rivals[cfg.rivalLevel];
      models.push({ carId: rival.car, color: rival.color });
    }
    if (cfg.ghost && (cfg.mode === 'ghost' || this.showGhost)) models.push(cfg.ghost.carId);
    return models;
  }

  /**
   * Resolves when everything a race needs is there (the menus wait on it before `startRace`; a tool that calls
   * `startRace` directly skips it): the vehicles' models, and the shaders, textures and shadow shaders of the
   * vehicles that will race, made before the race as the garage makes a vehicle's (`compileObject` on copies built
   * as `startRace` builds them, freed once that compile has settled; waited for `RACE_COMPILE_WAIT` at most). Each
   * frame of the race then finds them made.
   * The rival and the ghost are shown nowhere before their race: without this the countdown's first frame built
   * their own materials and uploaded their textures, and their first frames in a shadow map built the shadow shaders
   * (a fighter's at Edwards, a tank's, a pop-up lamp's lid: those once found the title car's, until the cars' shadows
   * went to hulls of another vertex layout, 12-16). A vehicle that stands in the scene is skipped (the garage's was
   * compiled there, shadows included; a retry's were drawn in the race before). A tank's gun effects (`fx/GunFx.ts`,
   * one for the session: `newGunFx`) are made and built here too. Counted 12-16, shaders
   * built by the race's frames before → after: Edwards F-15J against the Su-47 4 → 0, a tank against the pop-up FD
   * 3 → 0, a ghost battle 5–7 → 0 (`startRace` alone, as the tools call it: 2 and 4, the hulls' shadow shaders).
   */
  async prepareRace(cfg: RaceConfig) {
    const t0 = performance.now();
    this.raceCompile = null;
    await ensureVehicleModels(this.raceVehicles(cfg));
    const compile = this.compileObject;
    this.raceCompile = { ms: performance.now() - t0, late: false };
    if (!compile || cfg.online) return;
    const copies: CarVisual[] = [];
    // (a vehicle standing in the scene has been drawn, its shadows too: the garage's, the last race's for a retry)
    const standing = [this.garageCar, this.player?.visual, this.rival?.visual];
    const racer = (carId: CarId, color?: string) => {
      if ([...standing, ...copies].some((v) => v && v.spec.id === carId && v.color === color)) return;
      const spec = jetForLivery(specForLivery(CAR_SPECS[carId], color), color);
      const copy = new CarVisual(spec, { driven: true, headlights: true, shadows: this.quality.shadows, rideHeight: 0, bodyColor: color });
      // (its lamps as `createRacer` lights them: a lamp's material at 0 or not is another shader)
      copy.setHeadlights(this.env.preset.lampsOn > 0.5 ? 1 : 0.6);
      // (a car's shade boxes, measured at rest, kept for the race's frames: `CarVisual.shade`)
      if (kindOf(spec) === 'car') void copy.shade;
      copies.push(copy);
    };
    racer(cfg.carId, cfg.color);
    if (cfg.mode === 'rival' && cfg.rivalLevel) {
      const rival = this.course.rivals[cfg.rivalLevel];
      racer(rival.car, rival.color);
    }
    // (the ghost as `startRace` makes it: see-through materials of its own)
    if (cfg.ghost && (cfg.mode === 'ghost' || this.showGhost) && this.ghost?.visual.spec.id !== cfg.ghost.carId) {
      const spec = CAR_SPECS[cfg.ghost.carId];
      copies.push(new CarVisual(spec, { headlights: false, shadows: false, ghost: true, rideHeight: (spec.clearance ?? 0.16) + spec.size.height / 2 }));
    }
    // (the guns come only with a tank of the player's own: `setUpGuns`; made here once for the session)
    const fx = CAR_SPECS[cfg.carId].tank ? this.newGunFx() : null;
    if (!copies.length && !fx) return;
    // (one compile for all of them; not in the scene, taken as in view as a whole, with what a vehicle shows only
    // at times: a fighter's plumes, folded pop-up pods. A compile leaves out what is hidden)
    const group = new THREE.Group();
    const later: THREE.Mesh[] = [];
    for (const v of copies) {
      v.root.traverse((o) => (o.visible = true));
      group.add(v.root);
      later.push(...v.laterStates());
    }
    if (later.length) group.add(...later);
    if (fx) group.add(fx.group);
    // (the copies are freed once the compile has settled, never before: `retire`)
    const settled = compile(group)
      .catch(() => undefined)
      .then(() => {
        for (const v of copies) v.dispose();
        for (const m of later) (m.material as THREE.Material).dispose();
        if (fx) this.gunFxBuilt(fx, group);
      });
    // (a compile that never answers costs the countdown its hitch, as before, not the race)
    let late: ReturnType<typeof setTimeout> | undefined;
    const inTime = await Promise.race([settled.then(() => true), new Promise<boolean>((resolve) => (late = setTimeout(() => resolve(false), RACE_COMPILE_WAIT)))]);
    clearTimeout(late);
    this.raceCompile = { ms: performance.now() - t0, late: !inTime };
  }

  /**
   * The tank guns' effects (`fx/GunFx.ts`) are ONE for the session: made the first time a race or a waiting room
   * may need them (`prepareRace`, `showLobby`), their shaders built by a compile out of the scene, then kept in the
   * scene, hidden outside a race with a gun. `setUpGuns` takes them into the scene even while that compile is still
   * out (a race that did not wait for it: `RACE_COMPILE_WAIT`), and makes them only when nothing did (a tool that
   * calls `startRace` directly). Never free their geometry: every `THREE.Sprite` shares ONE (three.js' module-level
   * `InterleavedBuffer`), and freeing it took the tyre smoke, exhaust, spray and the guns' sprites with it for the
   * session on WebGL 2 (a second GunFx made by a race that outlasted the wait was freed so, 12-16).
   * Returns the new one to compile, or null when there is one already.
   */
  private newGunFx(): GunFx | null {
    if (this.gunFx) return null;
    return (this.gunFx = new GunFx());
  }

  /** After the compile of a new GunFx in `group`: into the scene, hidden, unless `setUpGuns` has taken it meanwhile. */
  private gunFxBuilt(fx: GunFx, group: THREE.Object3D) {
    if (fx.group.parent !== group) return;
    fx.group.visible = false;
    this.root.add(fx.group);
  }

  /** Builds the guns' effects ahead of a race that will have them (the waiting room, a seat holding a tank). */
  private prepareGunFx() {
    const fx = this.newGunFx();
    if (!fx) return;
    const group = new THREE.Group().add(fx.group);
    const compile = this.compileObject;
    if (!compile) this.gunFxBuilt(fx, group);
    else void compile(group).catch(() => undefined).then(() => this.gunFxBuilt(fx, group));
  }

  /**
   * True when these vehicles' models are there. Else they are fetched and `again` is called when they are, unless
   * something else was asked to be shown meanwhile (`clearRace` or another `needs`).
   */
  private needs(models: VehicleModel[], again: () => void): boolean {
    const ask = ++this.asked;
    if (models.every(vehicleModelReady)) return true;
    void ensureVehicleModels(models, { stale: () => ask !== this.asked }).then(() => {
      if (ask === this.asked) again();
    });
    return false;
  }

  /**
   * Shows another course: one that was shown before and is still kept (`keepCourses`) comes back as it was, in the
   * time it takes to check its shaders; else it is built. The course that is left is kept in its place.
   *
   * One at a time: the next is asked for only when this one has ended. `off` calls the town off while it is on its way
   * (its files may take minutes on a slow line): this then rejects at once, no world stands, and the next `switchCourse`
   * gives back what there was of the town. From the moment it stands in the scene it is finished instead (nothing may
   * be freed under a compile): some seconds, and it is left as any other.
   */
  async switchCourse(courseId: CourseId, off?: AbortSignal) {
    if (this.course?.id === courseId && !this.worldless) return;
    this.clearRace();
    this.setPhase('loading');
    // (taken out before the course that is left goes in: making room for that one must not free this one)
    const kept = this.kept.get(courseId);
    if (kept) {
      this.kept.delete(courseId);
      this.restoring.add(kept);
      try {
        this.leaveWorld();
        // A memory warning can empty the remaining cache in this frame.
        await this.yieldFrame(0.5, `${kept.course.name} に戻っています`);
        this.enterWorld(kept);
      } finally {
        this.restoring.delete(kept);
      }
      await this.yieldFrame(0.92, 'シェーダーを準備中');
      await this.precompile(true);
      await this.yieldFrame(1, '準備完了');
    } else {
      this.leaveWorld();
      await this.buildWorld(courseId, undefined, off);
    }
  }

  /** `ready`: whatever else goes into the scene with the world (before its compile) */
  private async buildWorld(courseId: CourseId, ready?: () => void, off?: AbortSignal, ahead = this.survey(courseId, undefined, off)) {
    const course = COURSES[courseId];
    this.course = course;
    await this.yieldFrame(0.12, `${course.name} を測量中`);
    this.track = ahead.track;
    this.corners = findCorners(this.track);
    this.line = new RacingLine(this.track);
    await this.yieldFrame(0.25, ahead.city ? '街路と建物のデータを読み込み中' : '山の地形を生成中');
    // The track, racing line and road colliders can all be built while the scenery is still arriving.
    this.city = null;
    if (ahead.city) await this.buildCity(await orOff(ahead.city, off), ahead.assets, off);
    else await this.buildCourse(course, ahead);
    await this.yieldFrame(0.75, '夜景を灯しています');
    off?.throwIfAborted();
    this.env = buildEnvironment(this.terrain, this.lights, this.quality.surfaceDetail ?? 0, this.shading, this.scenery.lamps.filter((l) => l.lakefront), await loadSkyPhotos(courseId, this.quality.surfaceDetail ?? 0));
    off?.throwIfAborted();
    this.leftEnv = undefined;
    this.shading = null;
    if (this.quality.probe) reflectScenery(this.scenery.group, this.env.group, this.terrain);
    this.dryMaterials = {};
    this.vending = vendingSpot.on ? vendingSpot.position.clone() : null;
    this.showWorld();
    ready?.();
    // (no frame between the world going into the scene and the compile that holds the picture: a frame there built
    // every shader of the new world at once, on the main thread, and the compile then built them a second time)
    this.emit({ type: 'loading', progress: 0.92, label: 'シェーダーを準備中' });
    await Promise.all([this.precompile(true), (this.city as City | null)?.lit()]);
    vegetationHold(false);
    await this.yieldFrame(1, '準備完了');
  }

  /** what shades the course just built, on its way to its environment */
  private shading: ShadeScene | null = null;

  /** the town's houses have what sticks out of them as parts of their own: at quality ultra, where the graphics card can choose them (`ReliefView`) */
  private get relieved() {
    return !!this.quality.probe && !!(this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend;
  }

  /** The free mode's town: only what lies round the start is made here, the rest while driving (`city/City.ts`). */
  private async buildCity(files: CityFiles, assets: Promise<unknown>, off?: AbortSignal) {
    // (the pictures are every course's: they go on coming, whoever leaves)
    await orOff(assets, off);
    const { surfaceDetail = 0, shadows, vegetation } = this.quality, near = [170, 170, 260, 340][surfaceDetail] ?? 260, far = [620, 620, 900, 1250][surfaceDetail] ?? 900;
    // (every level of every tree stays in the scene until its shader is compiled)
    vegetationHold(RELEASED.citytrees);
    vendingSpot.on = false;
    const things = RELEASED.citythings && surfaceDetail ? await orOff(loadThings(), off) : null;
    const parts = this.relieved ? await orOff(loadRelief(), off) : null, relief = parts && { files: parts, run: (passes: Parameters<typeof this.renderer.compute>[0]) => void this.renderer.compute(passes) };
    const city = (this.city = new City(files, this.track, this.course.landform, this.lights, { detail: surfaceDetail, shadows, reach: { near, far }, vegetation, things, relief }));
    this.physics = city.physics;
    this.terrain = city.terrain;
    this.scenery = city.scenery;
    city.clock = () => this.roamClock.serverNow();
    city.onCovers = (covers, lamps) => this.rain.setCovers(covers, lamps);
    // (whom the town's traffic must look out for)
    city.life.vehicles = this.drawnVehicles;
    city.life.own = () => this.player?.visual ?? this.garageCar;
    city.life.audio = () => this.audio;
    // (what stands loose in the streets: whom it meets, whose vehicle feels it)
    city.things?.meet({
      world: city.physics.world, surface: (x, z, from) => city.physics.surface(x, z, from), vehicles: () => city.life.vehicles, own: () => city.life.own(), body: () => this.player?.sim.body, cars: () => city.life.traffic?.shown ?? [], trains: () => city.life.trains?.rolling ?? [],
    }, () => this.audio);
    // (their files may come when somebody is driving already: no frame is to build their shaders)
    if (city.people) city.people.compile = (o, stale) => this.compileObject?.(o, stale) ?? null;
    // (whoever comes back from a battle on a course goes on where he was, and that can be on a bridge: its deck has to be there)
    const start = this.track.pointAt(this.track.startS, 0), last = this.roamMemory.at, p = last ? start.set(last.x, start.y, last.z) : start;
    await city.gather(p.x, p.z, near, (share) => this.emit({ type: 'loading', progress: 0.25 + share * 0.5, label: '街を建てています' }), off, PRESETS[this.timeOfDay] ?? PRESETS.night);
    this.wallsRound(p);
  }

  private async buildCourse(course: CourseInfo, ahead: ReturnType<Game['survey']>) {
    this.physics = new PhysicsWorld(this.track);
    const [terrain] = await Promise.all([
      ahead.terrain,
      ahead.assets,
      // On a slow link use whatever has arrived. A later build gets the rest.
      ahead.apron && Promise.race([ahead.apron, new Promise<void>(r => setTimeout(r, PARKED_WAIT))]),
    ]);
    this.terrain = terrain!;
    await this.yieldFrame(0.5, '道路と森を配置中');
    // (every level of every species stays in the scene until its shader is compiled)
    vegetationHold(true);
    vendingSpot.on = false;
    this.scenery = buildScenery(this.track, this.terrain, { treeDensity: this.quality.treeDensity, shadows: this.quality.shadows, shadowHalf: this.lights.keyMap.half, photoTextures: this.quality.photoTextures, treeLod: this.quality.treeLod, surfaceDetail: this.quality.surfaceDetail, vegetation: this.quality.vegetation, style: course.style, courseId: course.id, board: { name: course.name, roman: course.nameEn } });
    // an instanced mesh without instances has an empty matrix buffer, which WebGPU refuses to bind
    const empty: THREE.Object3D[] = [];
    this.scenery.group.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).instanceMatrix.count === 0) empty.push(o);
    });
    for (const o of empty) o.removeFromParent();
    // road, roadside and land in their places in the drawing order (`render/drawOrder.ts`)
    // Bake while every fixed prop is still present. A camera update can
    // shrink an instance buffer to the visible subset.
    if (this.lights.atlas.lampShadows && this.scenery.lamps.length) {
      this.scenery.group.updateMatrixWorld(true);
      this.scenery.lampDepth = buildLampDepth(this.scenery.lamps, this.scenery.group);
    }
    const placed = orderScenery(this.scenery.group);
    if (!placed.road || !placed.land) console.warn(`drawing order: ${course.id} has ${placed.road} road and ${placed.land} land meshes in their places (their names, drawOrder.ts)`);
    // the shade beyond the shadow map, for the moon of this course and for the morning sun
    const shading = this.scenery.shadeScene;
    if (shading) {
      this.scenery.shades = { moon: bakeShade(shading, _v.set(...this.terrain.landform.moonDir).normalize()), sun: bakeShade(shading, new THREE.Vector3(...dawnSun(this.terrain.landform)).normalize()) };
      this.scenery.shadeScene = null;
    }
    this.shading = shading ?? null;
  }

  /** The course in `this.track` … `this.env` goes into the scene, under the time of day that is set. */
  private showWorld() {
    this.root.add(this.scenery.group, this.env.group);
    // the dipped beams' cut-off rises towards the kerb of the course's country (one uniform: no shader changes)
    BEAM.kerb = this.course.keeps === 'right' ? -1 : 1;
    this.rain.setCovers(this.scenery.covers, this.scenery.lamps);
    if (this.city) this.city.relight();
    else this.lights.lamps.show(this.scenery.lamps, this.scenery.lampDepth);
    if (this.vending) this.lights.vending.position.copy(this.vending);
    this.applyTimeOfDay(this.timeOfDay);
    this.chase.reset();
  }

  private enterWorld(w: World) {
    this.course = w.course;
    this.track = w.track;
    this.corners = w.corners;
    this.line = w.line;
    this.terrain = w.terrain;
    this.physics = w.physics;
    this.scenery = w.scenery;
    this.env = w.env;
    this.leftEnv = undefined;
    this.dryMaterials = w.dry;
    this.vending = w.vending;
    this.city = w.city;
    this.showWorld();
  }

  /**
   * Takes the course out of the scene. It stays built (geometry, textures and compiled shaders on the GPU, the
   * physics world, the terrain) while `keepCourses` allows; the one left longest ago is freed for it.
   */
  private leaveWorld() {
    if (this.worldless) {
      // (a town that was only half there; the levels of its trees were held in the scene for a compile that never came)
      vegetationHold(false);
      this.city?.dispose();
      this.city?.physics.dispose();
      this.city = null;
      return;
    }
    this.leftEnv = this.env;
    const w: World = { course: this.course, track: this.track, corners: this.corners, line: this.line, terrain: this.terrain, physics: this.physics, scenery: this.scenery, env: this.env, dry: this.dryMaterials, vending: this.vending, city: this.city, mb: 0 };
    this.city = null;
    this.root.remove(w.scenery.group, w.env.group);
    this.scene.environment = null;
    // (the lamps' light and the haze stop pointing into the course that is gone)
    this.lights.lamps.intensity = 0;
    volume.lamps = [];
    // (the free mode's town is not kept: it is made anew round wherever one comes in, in a few seconds)
    if (w.city) {
      this.disposeWorld(w);
      return;
    }
    if (this.keepBudget > 0) w.mb = gpuBytes(w.scenery.group, w.env.group) / 1e6;
    this.kept.set(w.course.id, w);
    this.trimKept();
  }

  /** what is kept built, for the settings screen and the tools: courses, and MB on the GPU by our own count */
  get keptCourses() {
    return [...this.kept.values()].map((w) => ({ id: w.course.id, mb: Math.round(w.mb) }));
  }

  /** Frees kept courses, the one left longest ago first, until they fit `keepCourses` and `keepBudget`. */
  private trimKept() {
    const total = () => [...this.kept.values()].reduce((s, w) => s + w.mb, 0);
    while (this.kept.size && (this.keepBudget <= 0 || this.kept.size > this.keepCourses || total() > this.keepBudget)) {
      const [oldest] = this.kept.keys();
      this.disposeWorld(this.kept.get(oldest)!);
      this.kept.delete(oldest);
    }
  }

  /** The GPU ran out of memory (or the page was told to give some back): everything kept goes, and nothing is kept from now on. */
  releaseKept() {
    this.keepBudget = 0;
    this.trimKept();
    releaseUnusedVehicleModels();
  }

  private disposeWorld(w: World) {
    // The garage's occlusion test holds both the course group and some of its geometry.
    if (this.garageOccludersScenery === w.scenery.group) {
      this.garageOccludersScenery = null;
      this.garageOccluders = null;
    }
    // what the courses that stay built (the kept ones, the one shown) draw with is not freed: texture sets, prop
    // models and their materials are shared between courses, and a kept course would be left with bindings to
    // textures the GPU no longer has
    const others = new Set<unknown>();
    const parts = (o: THREE.Object3D, each: (x: THREE.BufferGeometry | THREE.Material | THREE.Texture) => void) => {
      const m = o as THREE.Mesh;
      if (!m.geometry) return;
      each(m.geometry);
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        if (!mat) continue;
        each(mat);
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) each(v);
      }
    };
    const alive = [...this.kept.values()].filter((k) => k !== w);
    alive.push(...this.restoring);
    if (this.scenery && this.scenery !== w.scenery && this.scenery.group.parent) alive.push({ scenery: this.scenery, env: this.env } as World);
    for (const k of alive) for (const g of [k.scenery.group, k.env.group]) g.traverse((o) => parts(o, (x) => void others.add(x)));
    const free = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
    for (const g of [w.scenery.group, w.env.group]) {
      g.traverse((o) => {
        // per-instance buffers are not freed with the geometry
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
        // every Sprite draws three.js' one shared quad: freeing it with a course took it from the sprites that stay
        // (smoke, sparks, the next course's lamps), and the WebGL 2 backend never drew a sprite again
        const sprite = (o as THREE.Sprite).isSprite;
        parts(o, (x) => {
          if (!others.has(x) && !(sprite && (x as THREE.BufferGeometry).isBufferGeometry)) free.add(x);
        });
      });
    }
    free.forEach((x) => x.dispose());
    for (const g of [w.scenery.group, w.env.group]) g.traverse((o) => freeBuffers(this.renderer, o));
    w.env.dispose();
    w.city?.dispose();
    w.physics.dispose();
    // (a town's materials are made for one stay, a course's with nodes of their own for this time it stands: their built
    // shaders are never found again, and hold what they were made with. The others' are, when it is built anew)
    const once = (m: object) => !!w.city || Object.entries(m).some(([k, v]) => k.endsWith('Node') && !!v);
    forgetShaders(this.renderer, [...free].filter((x): x is THREE.Material => (x as THREE.Material).isMaterial && once(x)));
  }

  applyTimeOfDay(tod: TimeOfDay) {
    // unknown values (e.g. corrupted saved settings) would poison the sky and fog with NaN: black screen
    if (!PRESETS[tod]) tod = 'night';
    if (tod !== this.timeOfDay) motionCut();
    this.timeOfDay = tod;
    probeCut();
    this.env.apply(tod, this.scene, this.renderer);
    const envMap = this.env.buildEnvMap(this.renderer);
    this.scene.environment = envMap;
    showSurroundings(this.env.preset);
    // (the moon's light was far brighter than the moon up to v3.4.1 and its highlight in a clear coat next to nothing,
    // 0.04 of it: the highlight stays what it was, whatever the night's level)
    this.lights.key.coat.gain = tod === 'dawn' ? 1 : Math.min(1, 0.04 / Math.max(NIGHT.level, 0.04));
    // (and the sheen of a metallic's flakes in that light)
    this.lights.key.coat.flakes = tod === 'dawn' ? 0.75 : 0.22;
    // (the sun's image in it: as bright as its disc in the sky at most)
    this.lights.key.coat.most = tod === 'dawn' ? SKY.disc.value.r / this.lights.key.intensity : FREE_GLINT;
    this.scene.background = null;
    // the lamps' light and their glow in the haze, as bright. By day they are off, their pools and their glow with them: until
    // 12-26 a share of 0.15 stayed, orange patches on the road and orange balls round the heads in broad daylight.
    const lamps = this.env.preset.lampsOn, burning = lamps < 0.2 ? 0 : lamps;
    this.lights.lamps.intensity = LAMP_CANDELA * burning;
    volume.lamps = this.scenery.lamps;
    volume.lampIntensity = LAMP_CANDELA * burning;
    // (by day the machines' light is nothing beside the sky's; never quite 0 where they stand)
    this.lights.vending.intensity = this.vending ? VENDING * Math.max(burning, 0.03) : 0;
    illuminateMist(this.lights.key, this.scenery.shades?.sun ?? null);
    this.lights.farShade.show(this.scenery.shades?.[tod === 'dawn' ? 'sun' : 'moon'] ?? null);
    // Under closed cloud, and where a town's light leaves nothing of the moon's (Shinjuku), nothing throws a sharp
    // shadow: the sun's / moon's shadow map is not read (first) and not drawn (then); back under a clear sky it is
    // drawn before it is read again.
    const clear = this.env.preset.keyIntensity > 0 ? 1 - this.env.preset.overcast : 0;
    const keyMap = this.lights.key.shadow;
    keyShadow.map = clear;
    if (clear > 0 && !keyMap.autoUpdate) keyMap.needsUpdate = true;
    keyMap.autoUpdate = clear > 0;
    volume.density = this.env.preset.haze;
    town.lamps = this.env.preset.night;
    town.share = this.env.preset.rain ? 0.5 : 0.45;
    // by day the vehicles' lamps are running lights (`setHeadlights` below 0.75): a reflector's return in them is
    // a few per cent of its daylit face, not the night's
    RETRO.level = retroLevel(lamps);
    (this.lights.lamps.beam = LAMP_BEAM * burning), (this.lights.lamps.round = 1);
    for (const m of this.scenery.nightEmissive) {
      m.userData.baseIntensity ??= m.emissiveIntensity;
      // (never quite 0: three.js keys a shader by whether it is)
      m.emissiveIntensity = (m.userData.baseIntensity as number) * Math.max(burning, (m.userData.dayShare as number | undefined) ?? 0.004);
    }
    // Tyre smoke, spray, exhaust, a gun's smoke and the rain take the light of where they are (the time of day's,
    // the street lamps', the headlights': `fx/particleLight.ts`). Until 12-16 they were drawn in a colour of their
    // own, lit by nothing, and in an unlit rain frame they were the brightest thing (the reviews of 12-16).
    this.lightPuffs();
    // wet roads: glossy, darker asphalt and slicker terrain; less tyre grip
    const wet = this.env.preset.rain;
    wetness.value = wet;
    const road = this.scenery.roadMaterial;
    this.dryMaterials.road ??= { roughness: road.roughness, color: road.color.clone(), normal: road.normalScale.x };
    const dry = this.dryMaterials.road;
    road.roughness = lerp(dry.roughness, 0.2, wet);
    road.color.copy(dry.color).multiplyScalar(lerp(1, 0.6, wet));
    road.normalScale.setScalar(lerp(dry.normal, 0.08, wet));
    const terrain = this.scenery.terrainMaterial;
    this.dryMaterials.terrain ??= terrain.roughness;
    terrain.roughness = lerp(this.dryMaterials.terrain, 0.62, wet);
    this.rain.setIntensity(wet);
    vegetationWeather(wet, lamps);
    this.weatherGrip = lerp(1, WET_GRIP, wet);
    this.audio?.setRain(wet);
    this.lobby?.setLamps(lamps > 0.5 ? 1 : 0.5);
    this.scenery.dress?.(this.env.preset);
    this.city?.dress(this.env.preset, this.env.preset.keyDir);
  }

  initAudio() {
    if (!this.audio) {
      this.audio = new AudioEngine();
      if (this.env) this.audio.setRain(this.env.preset.rain);
    }
    this.audio.resume();
    return this.audio;
  }

  // ------------------------------------------------------------- racers
  /** Static ride height of a car model (for visual-only cars such as remote players). */
  private rideHeightOf(carId: CarId) {
    let h = this.rideHeights.get(carId);
    if (h === undefined) {
      const tmp = new VehicleSim(this.physics, CAR_SPECS[carId], new THREE.Vector3(0, -500, 0), 0);
      h = tmp.rideHeight;
      tmp.dispose();
      this.rideHeights.set(carId, h);
    }
    return h;
  }

  private createRacer(carId: CarId, s: number, lateral: number, opts: { ai?: AILevel; headlights: boolean; color?: string; rival?: boolean }): Racer {
    // a train as fitted for its line (the livery picked: its inverter sound), a fighter's two-seater with its own mass
    const spec = jetForLivery(specForLivery(CAR_SPECS[carId], opts.color), opts.color);
    const p = this.track.pointAt(s, lateral);
    const sim = new VehicleSim(this.physics, spec, p, this.track.headingAt(s));
    sim.assist = this.assist;
    sim.gripScale = this.roadGrip;
    const visual = new CarVisual(spec, {
      driven: true,
      headlights: opts.headlights,
      shadows: this.quality.shadows,
      rideHeight: sim.rideHeight,
      bodyColor: opts.color,
    });
    visual.rig.train?.startOnTrack(this.track);
    visual.setHeadlights(this.env.preset.lampsOn > 0.5 ? 1 : 0.6);
    this.root.add(visual.root);
    let ai: AIDriver | undefined;
    if (opts.ai) {
      ai = new AIDriver(this.track, this.line, AI_PROFILES[opts.ai], opts.ai.length * 31);
      ai.calibrate(sim);
    }
    const proj = { index: -1, s, lateral, height: 0 };
    if (visual.rig.bike && this.course.style === 'touge') {
      const road = this.scenery.group.getObjectByName('road');
      if (road instanceof THREE.Mesh) visual.rig.bike.bindRoad(road.geometry, proj);
    }
    return {
      sim,
      visual,
      ai,
      input: emptyInput(),
      proj,
      lastSafe: { s, t: 0 },
      flippedTime: 0,
      finished: false,
      finishTime: 0,
      exhaust: newExhaustState(),
    };
  }

  private removeRacer(r: Racer | null) {
    if (!r) return;
    this.root.remove(r.visual.root);
    r.visual.dispose();
    r.sim.dispose();
  }

  private clearRace() {
    this.asked++;
    this.departEye = null;
    this.gunnery?.clear();
    this.gunnery = null;
    this.net.onEvent = null;
    this.input.gunMode = false;
    this.gunScope = this.gunFire = this.gunPull = false;
    this.hud.gun = null;
    this.roam?.dispose();
    this.roam = null;
    if (this.chase) this.chase.openWay = null;
    this.chase?.leaveSight();
    if (this.gunFx) {
      this.gunFx.clear();
      // (not while its compile is out: a compile leaves out what is hidden)
      if (this.gunFx.group.parent === this.root) this.gunFx.group.visible = false;
    }
    this.remotes?.clear();
    this.hud.online = null;
    this.removeRacer(this.player);
    this.removeRacer(this.rival);
    this.removeRacer(this.attractCar);
    this.player = this.rival = this.attractCar = null;
    this.mind = null;
    this.audio?.hush();
    this.hud.rivalLine = null;
    if (this.ghost) {
      this.root.remove(this.ghost.visual.root);
      this.ghost.visual.dispose();
      this.ghost = null;
    }
    this.lights.showroomOn = false;
    this.lights.showroom.intensity = 0;
    if (this.garageCar) {
      this.root.remove(this.garageCar.root);
      this.retire(this.garageCar);
      this.garageCar = null;
      this.garageHull = null;
      this.garageFitFor.car = null;
      this.garageFitFor.frame = null; // a lobby with no single car still needs a fresh framing
    }
    this.lobby?.dispose();
    this.lobby = null;
    if (this.replay) {
      for (const c of this.replay.cars) {
        this.root.remove(c.visual.root);
        c.visual.dispose();
      }
      this.replay = null;
    }
    this.smoke.clear();
    this.exhaust.clear();
    this.skids.clear();
    this.audio?.removeAllEngines();
    this.audio?.silenceDriving();
  }

  private setPhase(p: GamePhase) {
    // The race camera continues across the lights going out and the finish line.
    const continuing = (this.phase === 'countdown' && p === 'racing') || (this.phase === 'racing' && p === 'finished');
    if (p !== this.phase && !continuing) motionCut();
    this.phase = p;
    this.emit({ type: 'phase', phase: p });
  }

  // ------------------------------------------------------------- modes
  /** `announce`: false leaves the phase as it is (the first load: the title comes once the car's shaders are built) */
  startAttract(announce = true) {
    this.clearRace();
    this.attractCar = this.createRacer(ATTRACT_CAR, this.track.startS - 10, 0, { ai: 'legend', headlights: true });
    // open on the slow orbit at the summit, then cycle through the other shots
    this.cinematic.reset();
    if (announce) this.setPhase('attract');
  }

  /**
   * Shows a vehicle in the garage (the car select's highlighted one, the waiting room's browsing). What stands there
   * stays until the new one is built and its shaders are compiled. One vehicle is built and compiled at a time, and
   * only the one asked for last: a key held down in the car select asks for ~30 a second, and every one of them used
   * to be built and compiled in turn, so the last one came seconds after the key was let go (4.7 s after 10 s held,
   * 11-19). Now a request during a run of them waits until none has come for `GARAGE_SETTLE`, a build in progress
   * whose vehicle is no longer wanted stops after the material it is at (`compileObject`'s `stale`), and the last
   * request goes next. A single press is built at once.
   */
  showGarage(carId: CarId, color?: string) {
    const ask = ++this.asked;
    const now = performance.now();
    const run = now - this.garageAskAt < GARAGE_RUN;
    this.garageAskAt = now;
    this.garageNext = { ask, carId, color, deadline: now + GARAGE_COMPILE_WAIT, at: run ? now + GARAGE_SETTLE : now };
    this.garageTurn();
  }

  /**
   * The garage is still getting the vehicle last asked for ready (model, textures, shaders): what stands there is
   * the one before. The car select shows it on the highlighted tile, so a click is seen at once (owner 12-03: after
   * a click the old vehicle stayed with nothing to say the new one was coming).
   */
  get garageLoading(): boolean {
    const want = this.garageNext ?? this.garageBuild;
    return !!want && want.ask === this.asked;
  }

  /** Builds the vehicle last asked for when nothing else is being built for the garage, its model is there and its time has come. */
  private garageTurn() {
    clearTimeout(this.garageTimer);
    const next = this.garageNext;
    // (something else was asked for since: a race, the waiting room, the title)
    if (!next || next.ask !== this.asked) {
      this.garageNext = null;
      return;
    }
    const wait = next.at - performance.now();
    if (wait > 0) {
      this.garageTimer = setTimeout(() => this.garageTurn(), wait);
      return;
    }
    // A change to another model (including a line or two-seater) gets a new request in setGarageColor.
    if (!vehicleModelReady(next)) {
      if (next.fetching) return;
      next.fetching = true;
      const stale = () => next.ask !== this.asked;
      void ensureVehicleModels([next], { stale }).then(() => {
        if (stale()) return;
        next.fetching = false;
        next.deadline = performance.now() + GARAGE_COMPILE_WAIT;
        this.garageTurn();
      });
      return;
    }
    // The download can overlap a retiring compile. Only one visual is built at a time.
    if (this.garageBuild) return;
    this.garageNext = null;
    this.buildGarage(next);
  }

  private buildGarage({ ask, carId, color, deadline }: { ask: number; carId: CarId; color?: string; deadline: number }) {
    const spec = CAR_SPECS[carId];
    const visual = new CarVisual(spec, { headlights: true, shadows: this.quality.shadows, rideHeight: 0, bodyColor: color });
    visual.setHeadlights(this.env.preset.lampsOn > 0.5 ? 1 : 0.5, true);
    // The summit shelter and name board would stand in front of a train. Keep the lead car
    // beyond the lamps on the two cuttings, before the speed sign on Tenrou's open side.
    let s = this.track.startS - 14, lateral = 0.6;
    if (spec.train && this.course.style === 'touge') {
      const ridge = this.course.id === 'tenrou-skyline';
      s = this.track.startS + (ridge ? 36 : 70);
      if (!ridge) lateral = -0.8;
      // Prime the existing bogie path on the grade before the model reaches the scene.
      // The longest three-car set has its last bogie less than 72 m back.
      for (let at = s - 72; at < s; at += 4) {
        this.track.pointAt(at, lateral, visual.root.position);
        visual.refresh();
      }
    } else if (visual.rig.train) {
      // The motorway and airfield have a grade even where the road is straight.
      visual.rig.train.startOnTrack(this.track);
    }
    const stand = this.city && this.cityStand(this.city, spec);
    // (the road's own height, as `placeInCity` takes it: the town's `terrain` answers whoever looks, and from over a railway
    // bridge that is the rails)
    const p = stand ? new THREE.Vector3(stand.x, this.cityRoad(stand), stand.z) : this.track.pointAt(s, lateral);
    const heading = stand ? stand.heading : this.track.headingAt(s);
    visual.root.position.copy(p);
    // the view per kind of vehicle (a train stands straight along the road, its cars trailing behind the root, and is
    // framed on its leading car)
    const view = traitsOf(spec).garage;
    // (in the town it stands in its lane)
    visual.root.rotation.y = heading + (stand ? 0 : view.yaw);
    visual.refresh();
    // Its shaders, textures and pipelines are made before it is shown (`compileObject`: in the background, for the
    // scene pass, a material at a time between frames), and whatever stands there stays meanwhile: a vehicle shown
    // for the first time stood the picture still for 0.1–0.3 s while its materials were built in the frame that
    // first drew it (11-19). (Tried on 11-11 and dropped: the compile then built for another render context than the
    // frame's, `threeFixes.compileAtPassDepth`, so the frame built everything again.)
    const compile = this.compileObject;
    if (!compile) return this.placeGarage(visual, color, s, p, heading);
    const build = { ask, carId, color };
    this.garageBuild = build;
    let shown = false;
    const show = () => {
      if (shown || ask !== this.asked) return;
      shown = true;
      this.placeGarage(visual, color, s, p, heading);
    };
    // the next request's turn (this one is shown, given up, or out of time)
    const next = () => {
      if (this.garageBuild !== build) return;
      this.garageBuild = null;
      this.garageTurn();
    };
    // (wanted while it is the last request, or, shown by the deadline, while it stands there)
    const settled = compile(visual.root, () => (shown ? this.garageCar !== visual : ask !== this.asked)).catch(() => undefined);
    this.compiling.set(visual, settled);
    // (no answer by its deadline: shown as it is, its compile goes on; and the next one may start)
    const late = setTimeout(() => {
      show();
      next();
    }, Math.max(0, deadline - performance.now()));
    void settled.then(() => {
      clearTimeout(late);
      this.compiling.delete(visual);
      show();
      // (not shown: something else was asked for meanwhile)
      if (!shown) visual.dispose();
      next();
    });
  }

  /** Disposes a vehicle taken out of the scene, once a compile of it that is still under way has settled. */
  private retire(visual: CarVisual) {
    const compiling = this.compiling.get(visual);
    if (compiling) void compiling.then(() => visual.dispose());
    else visual.dispose();
  }

  /** In the town a vehicle is shown where the player's stood last, else at the start: `showroom`. */
  private cityStand(city: City, spec: CarSpec) {
    const s = this.track.startS, at = this.roamMemory.at ?? { x: this.track.pointAt(s, 0, _v).x, z: _v.z, heading: this.track.headingAt(s) };
    return showroom(RoamTown.of(city.files), city.physics, (x, z, margin) => (city.life.crossings?.at(x, z, margin) ?? -1) >= 0, at, spec.size.width) ?? at;
  }

  /** how high the road is where a vehicle is put down in the town */
  private cityRoad(at: Spot) {
    return roadUnder(this.city!.physics, at) ?? this.terrain.heightAt(at.x, at.z);
  }

  /**
   * The ground round what the garage shows, for its camera (`y`: the height that stands at). The town's `terrain` answers
   * from where the eye was last: for whoever changed the vehicle up on the expressway that stayed the deck, metres over the
   * street the vehicle stands on, and hid it.
   */
  private garageGround(x: number, z: number, y = this.garageFocus.y) {
    return this.city?.physics.surface(x, z, y + 3) ?? this.terrain.heightAt(x, z);
  }

  /** The houses' walls round a place, all at once (else they come a tile a frame), and known to the rays. */
  private wallsRound(p: THREE.Vector3) {
    if (!this.city) return;
    for (let i = 0; i < 9; i++) this.city.physics.round([p]);
    this.physics.step();
  }

  /**
   * Whether no house, no deck and no bank stands between the garage's vehicle and a camera there (a course has its banks
   * and roadside instead). A train's camera stands 7 m up and 40 m off, where an expressway can be.
   */
  private houseFree(eye: THREE.Vector3, car: THREE.Vector3, k: number) {
    if (!this.city) return true;
    if (openWay(this.physics.world, _houseFrom.set(car.x, car.y + 0.9 * k, car.z), eye) < 1) return false;
    for (let i = 0; i < 7; i++) {
      const f = i * 0.15, y = this.city.physics.surface(eye.x + (car.x - eye.x) * f, eye.z + (car.z - eye.z) * f, eye.y + 1.5);
      if (y !== null && y > eye.y + (car.y + 0.6 * k - eye.y) * f - (i ? 0 : 1)) return false;
    }
    return true;
  }

  private placeGarage(visual: CarVisual, color: string | undefined, s: number, p: THREE.Vector3, heading: number) {
    const spec = visual.spec, carId = spec.id as CarId;
    const view = traitsOf(spec).garage;
    // Carry the dragged angles and relative zoom across the two parking spots.
    // A long glide between them would pass through the summit structures.
    if (this.garageOrbit && this.garageCar && s !== this.garageSpot) {
      this.garageOrbit.dist *= view.scale / this.garageScale;
      this.garageOrbit.moved = true;
    }
    this.clearRace();
    motionCut(); // the new model first appears here, after its compile
    this.garageCar = visual;
    this.root.add(visual.root);
    visual.refresh();
    this.garageScale = view.scale;
    this.garageFocus.copy(p).addScaledVector(_f.set(Math.sin(heading), 0, Math.cos(heading)), -view.focusBack);
    this.garageHeading = heading;
    this.wallsRound(p);
    // showroom key light above and in front of the car
    const light = this.lights.showroom;
    this.lights.showroomOn = true;
    light.color.set('#fff1e0');
    light.position.copy(p).add(new THREE.Vector3(0, view.lightHeight, 0));
    light.target.position.copy(p);
    // (a street in the town has light of its own)
    light.intensity = view.light * (this.city ? 0.4 : 1);
    light.angle = 0.55;
    light.penumbra = 0.8;
    light.distance = 30;
    light.decay = 1.2;
    this.garageLift = 1.7;
    // (measured at the kind's scale, around the point the camera circles: a train's camera stands 22 m out, and a
    // bank there used to carry it 15 m up, looking down on the roof; and at the distance the framing asks for)
    this.garageSpot = s;
    this.garageViewYaw = this.garageSide(this.garageFocus, s, 0, view.scale, { reach: this.garageFraming.free ? this.garageFraming.zoom : 1 });
    if (this.phase !== 'garage') {
      this.garageAngle = 0.6;
      this.garageOrbit = null;
    }
    this.emit({ type: 'garage', carId, color });
    this.setPhase('garage');
  }

  /**
   * World yaw from which the garage camera looks at `p` (on the road at `s`): from the uphill side, so that the
   * background is the valley and not the cutting. `turn` (rad) brings it round towards the front of what stands
   * there; `k` is the view's scale (the camera's distance). `reach`: the factor on the distance the framing asks for
   * (the vehicle screens step back up to 2.6 times: from the uphill side of a pass that is up the bank, where
   * the camera was stepped in again and the vehicle stood too big for its strip, 11-20); `keep`: a direction kept for
   * as long as it allows that.
   */
  private garageSide(p: THREE.Vector3, s: number, turn = 0, k = 1, { lineup, reach = 1, keep }: { lineup?: { swing: number; see: readonly THREE.Vector3[] }; reach?: number; keep?: number } = {}) {
    const order = this.garageSides(p, s, turn);
    // too steep a bank on that side (ridge courses) hides the car: take the first direction whose whole
    // camera swing stays clear of the terrain (other side, then along the road)
    const clear = (yaw: number, far: number) => {
      for (let j = -3; j <= 3; j++) {
        const a = yaw + (j / 3) * 0.75;
        if (this.city && !this.houseFree(_fitEye.set(p.x + Math.sin(a) * 8.6 * k * far, p.y + this.garageLift * k * far, p.z + Math.cos(a) * 8.6 * k * far), p, k)) return false;
        for (const d of [2.5, 4, 5.5, 7, 8.6]) {
          // the sight line from the camera (1.7 m up at 8.6 m) to the car body (0.6 m); the ground clamp in
          // garageCamera() may lift the camera spot itself a little, but not onto a bank
          const sight = d >= 8.6 ? p.y + (this.garageLift - 0.4) * k : p.y + (0.6 + (this.garageLift - 0.6) * (d / 8.6)) * k;
          if (this.garageGround(p.x + Math.sin(a) * d * k, p.z + Math.cos(a) * d * k, p.y) > sight) return false;
        }
        if (far <= 1) continue;
        // further out: the spot itself as garageCamera() takes it (its bank rule), and the sight line from there
        const dist = 8.6 * k * far, y = p.y + this.garageLift * k * far;
        if (this.garageGround(p.x + Math.sin(a) * dist, p.z + Math.cos(a) * dist, p.y) + 1.4 > y + 0.12 * dist) return false;
        for (const f of [0.35, 0.55, 0.75, 0.9]) {
          if (this.garageGround(p.x + Math.sin(a) * dist * f, p.z + Math.cos(a) * dist * f, p.y) > p.y + 0.6 * k + (y - p.y - 0.6 * k) * f) return false;
        }
      }
      // a line-up is long: the camera has to see its two ends as well (half a metre above the road there)
      for (const t of lineup?.see ?? []) {
        for (let j = -2; j <= 2; j++) {
          const a = yaw + (j / 2) * lineup!.swing;
          const cx = p.x + Math.sin(a) * 8.6 * k, cz = p.z + Math.cos(a) * 8.6 * k, cy = p.y + this.garageLift * k;
          for (let i = 1; i < 12; i++) {
            const f = i / 12;
            if (this.garageGround(cx + (t.x - cx) * f, cz + (t.z - cz) * f, p.y) > cy + (t.y + 0.5 - cy) * f) return false;
          }
        }
      }
      return true;
    };
    if (keep !== undefined && clear(keep, reach)) return keep;
    return order.find((yaw) => clear(yaw, reach)) ?? (keep !== undefined && clear(keep, 1) ? keep : order.find((yaw) => clear(yaw, 1))) ?? order[0];
  }

  /**
   * The directions (world yaw) the garage camera may look at `p` (on the road at `s`) from, in the order they are
   * preferred: from the uphill side (the background is the valley, not the cutting), the other side, then along the
   * road from ahead and from behind. `turn`: see `garageSide`.
   */
  private garageSides(p: THREE.Vector3, s: number, turn = 0) {
    // (between houses: from three quarters ahead, the street running away behind the vehicle; a wall across the street
    // is no background)
    if (this.city) return CITY_VIEWS.map((yaw) => this.garageHeading + yaw);
    const r = this.track.getRight(Math.round(s), new THREE.Vector3());
    const up = this.terrain.heightAt(p.x + r.x * 14, p.z + r.z * 14) > this.terrain.heightAt(p.x - r.x * 14, p.z - r.z * 14) ? 1 : -1;
    const ahead = this.track.headingAt(s);
    // (the road's right is a quarter turn clockwise of its heading: towards the front is against that turn)
    const side = Math.atan2(r.x * up, r.z * up) + up * turn;
    return [side, side + Math.PI - 2 * up * turn, ahead, ahead + Math.PI];
  }

  /**
   * The online waiting room: every member's vehicle on the start grid in its paint (net/LobbyLineup.ts), in
   * place of the garage's single car, under the garage's camera (the slow swing, drag, wheel) and key light. Call it
   * again with every change of the room: a seat's model is swapped when its new one is ready. Anything else the game
   * is asked to show (`showGarage`, a race, the attract run, another course) takes the line-up away.
   */
  showLobby(entries: readonly LineupEntry[]) {
    // (a garage that is still waiting for its model does not come up over the line-up)
    this.asked++;
    const fresh = !this.lobby;
    if (!this.lobby) {
      this.clearRace();
      this.lobby = new LobbyLineup(this.track, { shadows: this.quality.shadows, compile: this.compileObject });
      this.lobby.setLamps(this.env.preset.lampsOn > 0.5 ? 1 : 0.5);
      this.root.add(this.lobby.group);
    }
    this.lobby.set(entries);
    if (entries.some((e) => CAR_SPECS[e.carId]?.tank)) this.prepareGunFx();
    const view = this.lobbyView;
    const { s, scale, stand, radius } = this.lobby.frame(view.focus, view.ends[0], view.ends[1]);
    view.scale = scale;
    view.stand = stand;
    this.garageFitFor.frame = null; // (the lens again: `fitGarage`)
    // one key light over them all: wide enough for the rows, as bright on the road as the garage's
    const h = Math.max(8, radius * 1.15);
    const light = this.lights.showroom;
    this.lights.showroomOn = true;
    light.color.set('#fff1e0');
    light.decay = 1.2;
    light.angle = 0.85;
    light.penumbra = 0.6;
    light.distance = 0;
    light.position.copy(view.focus).add(_v.set(0, h, 0));
    light.target.position.copy(view.focus);
    light.intensity = 8 * Math.pow(h, light.decay);
    this.garageLift = LINEUP_VIEW.lift;
    // the side the camera stands on, again with every change of the room: a longer line-up moves it further out,
    // where a bank that was out of its way may stand between it and the front row
    const was = this.garageViewYaw;
    this.garageViewYaw = this.garageSide(view.focus, s, LINEUP_VIEW.turn, view.scale, { lineup: { swing: LINEUP_VIEW.swing, see: view.ends } });
    // (a camera the player has dragged stays where they put it)
    if (!fresh && this.garageOrbit) this.garageOrbit.yaw += was - this.garageViewYaw;
    if (!fresh) return;
    this.garageFocus.copy(view.focus);
    this.garageScale = view.scale;
    this.garageAngle = 0.6;
    this.garageOrbit = null;
    this.setPhase('garage');
  }

  /** The waiting room's line-up, when it is up (what stands in each seat: tests, the name tags). */
  get lobbyState() {
    return this.lobby?.state() ?? null;
  }

  /**
   * Where a seat's name tag belongs on screen: x and y as shares of the canvas (from the top left) into `out`.
   * False when nothing stands there yet or it is behind the camera.
   */
  lobbyTag(slot: number, out: { x: number; y: number }): boolean {
    if (!this.lobby?.tagAnchor(slot, _v)) return false;
    _v.project(this.camera);
    if (_v.z < -1 || _v.z > 1) return false;
    out.x = _v.x * 0.5 + 0.5;
    out.y = 0.5 - _v.y * 0.5;
    return true;
  }

  /**
   * The HUD's vehicle part begins anew for the player's vehicle (whatever is being driven, a race or not): what
   * `ui/hud/meters` reads and `update` fills every frame.
   */
  private switchInstruments(carId: CarId) {
    this.hud.redline = CAR_SPECS[carId].engine.redline;
    restartDrive(this.hud.drive);
  }

  /** the race camera as the player's vehicle wants it */
  private cameraFor(carId: CarId) {
    // a train: the high chase, and its first race starts in the cab view
    const train = !!CAR_SPECS[carId].train;
    const t = CAR_SPECS[carId].train;
    // the cab view sits just behind the nose of the leading car, and never behind its face at the eye's height (the
    // model's: `trainFaceZ`; the leading bogie, where the sim is, stands half the bogie spacing ahead of the car's origin)
    const face = t ? trainFaceZ(carId, TRAIN_CAMERA.front.up, vehicleModelKey(carId, this.player!.visual.color)) : null;
    const cab = t ? Math.max(trainNose(t) - 0.35, face === null ? -Infinity : face - trainCars(t)[0].bogies / 2 + 0.1) : 0;
    // a fighter: the eye of the pilot who sits in it (one place for all of them was behind the F-15's own helmet, 12-26)
    const pilot = CAR_SPECS[carId].jet?.eye;
    const own = CAR_SPECS[carId].eye, seat = (eye: { ahead: number; height: number }) => ({ ahead: eye.ahead, up: eye.height - this.player!.visual.rideHeight });
    this.chase.profile = t ? { ...TRAIN_CAMERA, front: { ...TRAIN_CAMERA.front, ahead: cab } } : CAR_SPECS[carId].bike ? BIKE_CAMERA : pilot ? { ...JET_CAMERA, front: seat(pilot) } : CAR_SPECS[carId].tank ? TANK_CAMERA : own ? { ...CAR_CAMERA, front: seat(own) } : CAR_CAMERA;
    if (train !== this.cameraForTrain) this.chase.mode = train ? 'bumper' : 'chase';
    this.cameraForTrain = train;
  }

  startRace(cfg: RaceConfig) {
    if (!this.needs(this.raceVehicles(cfg), () => this.startRace(cfg))) return;
    this.clearRace();
    this.config = cfg;
    // (a menu's keys are not the race's: R sorts the vehicles of the car select)
    this.input.clearPressed();
    // online: everybody's place on the grid follows from the room alone, so every client agrees (net/grid.ts)
    const grid = cfg.online ? onlineGrid([{ slot: cfg.online.slot, carId: cfg.carId }, ...cfg.online.peers], this.track.startS, this.track.design.gridWidth) : null;
    const spot = grid?.get(cfg.online!.slot);
    // alone or against a rival: side by side, as far apart as the two are wide (a fighter's wings are 13–17 m
    // across), the longer nose a metre short of the line
    const mine = footprint(CAR_SPECS[cfg.carId]);
    const theirs = cfg.mode === 'rival' && cfg.rivalLevel ? footprint(CAR_SPECS[this.course.rivals[cfg.rivalLevel].car]) : null;
    const apart = theirs ? Math.max(2, (mine.width + theirs.width) / 4 + 0.6) : 0;
    const gridS = spot ? spot.s : this.track.startS - Math.max(6, mine.ahead + 1, (theirs?.ahead ?? 0) + 1);
    const lane = spot ? spot.lateral : apart;
    this.player = this.createRacer(cfg.carId, gridS, lane, {
      headlights: true,
      // the colour picked in the car select; online the member's paint as the room has it, the vehicle's default
      // without one (the seat's colour is their mark in the tags and the HUD, never a paint)
      color: cfg.online ? paintFor(cfg.carId, cfg.color) : cfg.color,
    });
    this.cameraFor(cfg.carId);
    if (cfg.online) {
      this.remotes.setPeers(cfg.online.peers, this.track, (slot) => {
        const g = grid!.get(slot)!;
        return { position: this.track.pointAt(g.s, g.lateral), heading: this.track.headingAt(g.s) };
      });
      this.remotes.setHeadlights(this.env.preset.lampsOn > 0.5 ? 1 : 0.6);
      // other players are solid: physical stand-ins the local car can bump into
      this.remotes.enablePhysics(this.physics);
      this.remotes.timeScale = this.timeScale;
      this.net.selfId = this.onlineSelfId;
      this.netSendT = 0;
      this.simRate = this.timeScale;
      this.netUrgent = false;
      this.netEpoch = 0;
      this.netAcc.set(0, 0, 0);
      this.netVel.set(0, 0, 0);
    }
    // a stored MT never reaches a vehicle without the choice (a tank shifts by itself)
    this.player.sim.autoShift = this.autoShift || !gearChoice(this.player.sim.spec);
    if (cfg.mode === 'rival' && cfg.rivalLevel) {
      const rival = this.course.rivals[cfg.rivalLevel];
      this.rival = this.createRacer(rival.car, gridS, -apart, { ai: cfg.rivalLevel, headlights: true, color: rival.color, rival: true });
      this.rival.sim.powerScale = rival.power ?? 1;
      const ai = this.rival.ai;
      this.mind = new RivalMind({
        rival: { name: rival.name, title: rival.title, description: rival.description },
        level: cfg.rivalLevel,
        brains: this.rivalBrains,
        seed: (Date.now() & 0xffff) | 1,
        onBlock: (seconds) => ai?.block(seconds),
        onHorn: (style) => this.rivalHorn(style),
      });
      this.rivalSays('before');
    }
    this.setUpGuns(cfg);
    if (cfg.ghost && (cfg.mode === 'ghost' || this.showGhost)) {
      const spec = CAR_SPECS[cfg.ghost.carId];
      const visual = new CarVisual(spec, { headlights: false, shadows: false, ghost: true, rideHeight: (spec.clearance ?? 0.16) + spec.size.height / 2 });
      this.root.add(visual.root);
      this.ghost = { player: new GhostPlayer(cfg.ghost.data), visual, label: cfg.ghost.label, splits: cfg.ghost.splits };
    }
    this.bestSplits = cfg.ghost?.splits ?? null;
    this.recorder.reset();
    this.rivalRecorder.reset();
    this.countdownT = cfg.online ? (cfg.online.startAt - performance.now()) / 1000 : 3.999;
    this.hud.raceTime = 0;
    this.hud.online = null;
    this.hud.splits = [];
    this.hud.lastSplitDelta = null;
    this.hud.lastSplitIndex = -1;
    this.hud.driftScore = 0;
    this.hud.driftCombo = 0;
    this.hud.corner = null;
    // (`updateRace` fills these from the green light on: until then a race begun again showed the last one's)
    this.hud.wrongWay = false;
    this.wrongWayT = 0;
    this.hud.progress = this.hud.gapMeters = 0;
    this.hud.position = 1;
    this.hud.rivalProgress = this.rival ? 0 : null;
    this.hud.ghostProgress = this.ghost ? 0 : null;
    this.cornerIdx = 0;
    this.warnedCorner = -1;
    this.switchInstruments(cfg.carId);
    this.topSpeed = 0;
    this.chase.reset();
    this.accumulator = 0;
    this.setPaused(false);
    // the race's lights (headlamp spots and their shadows) change every material's shader: compile them all in
    // the background during the countdown rather than each the first time it comes into view (mid-race hitches)
    void this.precompile();
    if (this.audio) {
      void this.audio.playMusic(this.raceMusic(cfg.mode), { fallback: this.course.music });
      this.audio.preload('jingle_finish', 'jingle_lose', 'jingle_rival_win', 'jingle_medal', 'jingle_record');
      this.audio.engine('player', this.player.sim.spec);
      if (this.rival) this.audio.engine('rival', this.rival.sim.spec);
    }
    this.setPhase('countdown');
  }

  restart() {
    if (this.config) this.startRace(this.config);
  }

  /**
   * Into the town (`switchCourse('shinjuku')` first): no line, no clock, any street. The rest is `roam/RoamDrive.ts`'s,
   * through `roamStage`.
   */
  startRoam(cfg: RoamConfig) {
    const city = this.city;
    if (!city || !this.needs([{ carId: cfg.carId, color: cfg.color }], () => this.startRoam(cfg))) return;
    const at = cfg.at ?? this.cityStand(city, CAR_SPECS[cfg.carId]);
    this.clearRace();
    this.config = null;
    this.player = this.createRacer(cfg.carId, this.track.startS - 14, 0.6, { headlights: true, color: cfg.color });
    const { spec } = this.player.sim;
    this.player.sim.autoShift = this.autoShift || !gearChoice(spec);
    this.cameraFor(cfg.carId);
    this.netUrgent = false;
    this.simRate = this.timeScale;
    this.roam = new RoamDrive(this.roamStage(city), this.roamMemory);
    this.roam.connect(this.roamNet);
    this.chase.openWay = (from, to) => openWay(this.physics.world, from, to);
    this.placeInCity(at);
    this.switchInstruments(cfg.carId);
    this.hud.online = null;
    this.hud.corner = null;
    this.hud.wrongWay = false;
    this.topSpeed = 0;
    this.accumulator = 0;
    this.setPaused(false);
    void this.precompile();
    if (this.audio) {
      this.cruise();
      this.audio.engine('player', spec);
    }
    this.setPhase('roam');
  }

  /** The free mode's car stereo (`roam/stereo.ts`; null: off). In a battle it waits until that is over. */
  tune(track: string | null) {
    this.stereo.track = track;
    if (this.phase === 'roam' && !this.stereo.battle) this.cruise();
  }

  /** what is heard while one drives about: the stereo's piece, or only the town */
  private cruise() {
    this.stereo.battle = false;
    if (this.stereo.track) void this.audio?.playMusic(this.stereo.track);
    else this.audio?.stopMusic(1.5);
  }

  /** what the free mode has of the game (`RoamStage`) */
  private roamStage(city: City): RoamStage {
    const lamps = () => (this.env.preset.lampsOn > 0.5 ? 1 : 0.6);
    return {
      city, root: this.root, camera: this.camera, track: this.track, shadows: this.quality.shadows, detail: this.quality.surfaceDetail ?? 0,
      audio: () => this.audio,
      car: () => this.player!,
      place: (at) => this.placeInCity(at),
      compile: (o, stale) => this.compileObject?.(o, stale) ?? null,
      rideHeight: (car) => this.rideHeightOf(car),
      lamps,
      night: () => this.env.preset.lampsOn,
      time: () => this.timeOfDay,
      setTime: (t) => {
        this.applyTimeOfDay(t);
        this.player!.sim.gripScale = this.roadGrip;
        this.player!.visual.setHeadlights(lamps());
      },
      timeScale: () => this.timeScale,
      serverNow: () => this.roamClock.serverNow(),
      toLocal: (ms) => this.roamClock.toLocal(ms),
      music: (battle) => {
        if (!battle) return this.cruise();
        this.stereo.battle = true;
        void this.audio?.playMusic('bgm_rival', { fallback: this.course.music });
      },
    };
  }

  /** The player's vehicle put down in the town, standing (a start, R, a grid, a station): the others put it there too. */
  private placeInCity({ x, z, heading, y }: Spot) {
    const r = this.player!;
    r.sim.reset(_v.set(x, this.cityRoad({ x, z, heading, y }), z), heading, 0);
    // (what is drawn goes there now, not with the next frame: a train's cars are laid out behind the place its cab stands
    // at, and the traffic makes room where it stands)
    r.visual.root.position.copy(r.sim.position);
    r.visual.root.quaternion.copy(r.sim.quaternion);
    r.visual.rig.train?.startOnTrack(this.track);
    r.visual.refresh();
    this.city!.life.putDown(r.visual);
    r.flippedTime = 0;
    this.leapt(r);
    this.breakTyreFx(0);
    this.chase.reset();
    motionCut();
  }

  /** The player's vehicle is somewhere else at once: for the others it did not drive there, and it may stand inside one of them. */
  private leapt(r: Racer) {
    this.remotes.ghostAll(this.wall + 1500);
    if (this.roam) this.roamNet?.ghostAll(this.wall + 1500);
    this.netEpoch = (this.netEpoch + 1) & 3;
    this.netAcc.set(0, 0, 0);
    this.netVel.copy(r.sim.velocity);
  }

  // ------------------------------------------------------------- guns
  /** the light of the time of day on the puffs and the rain (`fx/particleLight.ts`) */
  private lightPuffs() {
    const p = this.env.preset;
    puffLook(this.smoke.look, p, PUFFS.smoke.albedo, PUFFS.smoke.day);
    puffLook(this.exhaust.look, p, PUFFS.exhaust.albedo, PUFFS.exhaust.day);
    this.exhaust.seen = p.night ? 0.35 : 0.05;
    if (this.gunFx) puffLook(this.gunFx.look, p, PUFFS.gun.albedo, PUFFS.gun.day);
    rainLook(this.rain.look, p);
  }

  /**
   * The guns of a race (weapons/Gunnery.ts): there only when somebody in it drives a tank. What a shell can hit:
   * the rival's vehicle and the other members' stand-ins; ghosts have no body. A hit puts the vehicle hit back on
   * the road, as its R key would; nothing is scored.
   */
  private setUpGuns(cfg: RaceConfig) {
    const mine = !!CAR_SPECS[cfg.carId].tank;
    const theirs = cfg.online?.peers.some((p) => CAR_SPECS[p.carId].tank) ?? false;
    this.input.gunMode = mine;
    if (!this.player || (!mine && !theirs)) return;
    const g = (this.gunnery = new Gunnery(this.physics, this.terrain.heightAt, this.gunHost));
    g.player(this.player.sim, cfg.online ? this.onlineSelfId : 0);
    if (this.rival) g.rival(this.rival.sim.collider);
    if (cfg.online) {
      for (const p of cfg.online.peers) g.peer(p.id, CAR_SPECS[p.carId], this.remotes.proxyOf(p.id));
      this.net.onEvent = (from, data) => this.gunEvent(from, data);
    }
    // (the one `prepareRace` or the waiting room made, its compile settled or not: `newGunFx`)
    this.gunFx ??= new GunFx();
    if (this.gunFx.group.parent !== this.root) this.root.add(this.gunFx.group);
    this.lightPuffs();
    this.gunFx.group.visible = true;
    const c = g.control;
    this.gunIn.dYaw = this.gunIn.dPitch = 0;
    this.gunIn.stabilised = this.gunIn.recentre = false;
    Object.assign(this.gunPrev, { yaw: 0, pitch: 0, sYaw: 0, sPitch: 0, wYaw: c?.world.yaw ?? 0, wPitch: c?.world.pitch ?? 0 });
    this.hud.gun = c
      ? { loaded: 1, reload: 0, ammo: c.gun.ammo, scope: false, zoom: 1, range: c.range, lased: false, off: 0, bearing: 0, elevation: 0, sight: { x: 0.5, y: 0.5, on: false }, mark: { x: 0.5, y: 0.5, on: false } }
      : null;
  }

  private gunHost: GunneryHost = {
    fired: (muzzle, dir, velocity, gun, firer, own) => {
      this.gunFx?.shot(muzzle, dir, velocity, gun.calibre);
      this.audio?.gunShot(gun.calibre, own ? 0 : muzzle.distanceTo(this.camera.position));
      if (own) {
        this.player?.visual.rig.tank?.fire();
        this.contactShake = Math.max(this.contactShake, 0.9);
      } else this.remotes.fireGun(firer);
    },
    struck: (point, target) => {
      this.gunFx?.impact(point, target !== null);
      this.audio?.shellImpact(point.distanceTo(this.camera.position), target !== null);
    },
    respawnRival: () => {
      // (past the line it has parked: the race is over for it)
      if (this.rival && !this.rival.finished && this.phase === 'racing') this.respawn(this.rival);
    },
    respawnSelf: () => {
      if (this.player && !this.player.finished && this.phase === 'racing') this.respawn(this.player);
    },
    send: (data) => {
      if (this.config?.online) this.net.sendEvent(data);
    },
  };

  /** What another member says about its gun (a shot, a hit): `net/gunEvents.ts`; checked before anything follows. */
  private gunEvent(from: number, data: number[]) {
    const g = this.gunnery, pl = this.player;
    if (!g || !pl || !this.config?.online) return;
    g.receive(from, data, performance.now(), this.net.peer(from)?.clock.offset ?? 0, this.remotes.positionOf(from), {
      id: this.onlineSelfId,
      position: pl.sim.position,
      speed: pl.sim.speed,
      racing: this.phase === 'racing' && !pl.finished,
    });
  }

  /** Per frame: what the player's hands ask of the gun, gathered for the physics steps. */
  private gunFrame(dt: number) {
    const c = this.gunnery?.control, pl = this.player;
    if (!c || !pl) return;
    const h = this.input.pollGun(dt, this.gunHands), i = this.gunIn;
    if (pl.finished || (this.phase !== 'racing' && this.phase !== 'countdown')) {
      // past the line: the eye off the sight, the turret to the front
      this.gunScope = this.gunFire = this.gunPull = i.stabilised = false;
      i.dYaw = i.dPitch = 0;
      i.recentre = true;
      return;
    }
    if (h.zoom) this.gunZoomHigh = h.zoom > 0;
    this.gunScope = i.stabilised = h.scope;
    // (through the sight a movement of the hand is as much of the picture as without it)
    const mag = h.scope ? c.info.zoom[this.gunZoomHigh ? 1 : 0] : 1;
    i.dYaw -= h.dx / mag;
    i.dPitch -= h.dy / mag;
    i.recentre ||= h.recentre;
    this.gunFire = this.phase === 'racing' && h.fire;
    this.gunPull ||= this.gunFire;
  }

  /** Per physics step, after the world's: the player's gun, then every shell in the air. */
  private gunStep() {
    const g = this.gunnery!, pl = this.player, c = g.control;
    if (pl && c) {
      const p = this.gunPrev;
      p.yaw = c.gun.yaw;
      p.pitch = c.gun.pitch;
      p.sYaw = c.sight.yaw;
      p.sPitch = c.sight.pitch;
      p.wYaw = c.world.yaw;
      p.wPitch = c.world.pitch;
      g.step(PHYSICS_DT, pl.sim, this.gunIn, (this.gunFire || this.gunPull) && !pl.finished, performance.now());
      this.gunPull = false;
      this.gunIn.dYaw = this.gunIn.dPitch = 0;
      this.gunIn.recentre = false;
    }
    g.fly(PHYSICS_DT);
  }

  /**
   * Per frame, before the camera: the player's turret and gun as drawn (between the last two physics steps, like
   * the vehicle), the gunner's eye and the line of sight from that pose. Returns whether the sight is in use.
   */
  private gunVisual(alpha: number) {
    const c = this.gunnery?.control, pl = this.player;
    if (!c || !pl) return false;
    const p = this.gunPrev, d = this.gunDraw, root = pl.visual.root, spec = pl.sim.spec, ride = pl.sim.rideHeight;
    const yaw = p.yaw + wrapAngle(c.gun.yaw - p.yaw) * alpha, pitch = lerp(p.pitch, c.gun.pitch, alpha);
    const sYaw = p.sYaw + wrapAngle(c.sight.yaw - p.sYaw) * alpha, sPitch = lerp(p.sPitch, c.sight.pitch, alpha);
    const wYaw = p.wYaw + wrapAngle(c.world.yaw - p.wYaw) * alpha, wPitch = lerp(p.wPitch, c.world.pitch, alpha);
    pl.visual.rig.tank?.setAim(yaw, pitch);
    gunPose(spec, ride, root.position, root.quaternion, yaw, pitch, d);
    sightEye(spec, ride, root.position, root.quaternion, yaw, d.eye);
    const scope = this.gunScope;
    // through the sight the line is the stabilised one (it does not turn with the hull between two steps)
    if (scope) dirOf(wYaw, wPitch, d.line);
    else dirOf(sYaw, sPitch, d.line).applyQuaternion(root.quaternion);
    this.gunAim.yaw = sYaw;
    this.gunAim.pitch = wPitch;
    if (scope) {
      const s = this.gunSight;
      s.eye.copy(d.eye);
      s.dir.copy(d.line);
      s.up.set(0, 1, 0).applyQuaternion(root.quaternion);
      const mag = c.info.zoom[this.gunZoomHigh ? 1 : 0];
      s.fov = (2 * Math.atan(Math.tan((this.chase.fovBase * Math.PI) / 360) / mag) * 180) / Math.PI;
    }
    // (the sight's head looks past its own turret: the vehicle is not in its picture)
    root.visible = !scope;
    return scope;
  }

  /** Per frame, after the camera: the gun's figures and its two marks on the screen. */
  private gunHud() {
    const c = this.gunnery?.control, h = this.hud.gun;
    if (!c || !h) return;
    const d = this.gunDraw;
    h.loaded = c.loaded;
    h.reload = c.gun.reload;
    h.ammo = c.gun.ammo;
    h.scope = this.gunScope;
    h.zoom = this.gunScope ? c.info.zoom[this.gunZoomHigh ? 1 : 0] : 1;
    h.range = c.range;
    h.lased = c.lased;
    h.off = c.off;
    h.bearing = c.gun.yaw;
    h.elevation = c.gun.pitch;
    this.camera.updateMatrixWorld();
    const place = (o: { x: number; y: number; on: boolean }, v: THREE.Vector3) => {
      v.project(this.camera);
      o.on = v.z > -1 && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
      o.x = v.x * 0.5 + 0.5;
      o.y = 0.5 - v.y * 0.5;
    };
    // where the line of sight ends: at the range the fire control has, from the gunner's eye
    place(h.sight, _v.copy(d.eye).addScaledVector(d.line, c.range));
    // where the round would be at that range: along the bore, less its fall
    _v.copy(d.muzzle).addScaledVector(d.dir, c.range);
    _v.y -= dropAt(c.info, c.range);
    place(h.mark, _v);
  }

  /** Battles have their own tracks; otherwise rain and dawn have theirs, night runs the course's. */
  private raceMusic(mode: RaceMode) {
    if (mode === 'rival') return 'bgm_rival';
    if (mode === 'ghost') return 'bgm_ghost';
    if (this.timeOfDay === 'rain') return 'bgm_race_rain';
    if (this.timeOfDay === 'dawn') return 'bgm_race_dawn';
    return this.course.music;
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (!p) this.input.clearPressed();
    this.audio?.hold(p);
  }

  /** the photo mode's camera, while it is on */
  photo: PhotoCamera | null = null;
  /** the game was paused already when it was opened, and what the camera's lens was then (degrees) */
  private photoPaused = false;
  private photoFov = 0;

  /** the vehicle one is with: the one being driven, or in the replay the one that was */
  private get subject(): CarVisual | null {
    return this.player?.visual ?? (this.phase === 'replay' ? (this.replay?.cars[0].visual ?? null) : null);
  }

  /** … which it is (null: none) */
  get pictured(): CarId | null {
    return this.subject?.spec.id ?? null;
  }

  /**
   * The photo mode: everything stands still as it is at this moment, and a still camera goes round the player's vehicle
   * (`ui/photo/PhotoMode.tsx` works it). In the free mode, where only this machine's town stands still (its shared clock is
   * held; to the others the vehicle stands where it is), in a race that can be paused, and in the replay. False: not here.
   */
  openPhoto(): boolean {
    const { city, subject, player, camera } = this;
    if (this.photo) return true;
    if (!subject || !(this.phase === 'roam' || this.phase === 'replay' || this.paused) || (player && this.config?.online)) return false;
    this.photoPaused = this.paused;
    this.photoFov = camera.fov;
    this.setPaused(true);
    if (city) {
      const now = this.roamClock.serverNow();
      city.clock = () => now;
    }
    subject.root.visible = true;
    const { preset } = this.env, light = preset.night ? null : preset.keyDir, land = (x: number, z: number) => this.terrain.heightAt(x, z);
    const place = city ? townPlace(city.physics, land, (from, to) => openWay(this.physics.world, from, to), light) : coursePlace(land, this.scenery.covers, subject.root.position, light);
    // (of a train the leading car is what the picture is of)
    place.hidden = hiddenBehind((subject.spec.train && subject.root.getObjectByName('car0')) || subject.root, city?.stream.group ?? this.scenery.group, (o) => NOT_OCCLUDING.has(o.name));
    this.photo = new PhotoCamera(subject, camera, place);
    volume.cones = false;
    motionCut();
    return true;
  }

  /** … and on from where everything stood. */
  closePhoto() {
    if (!this.photo) return;
    this.photo = null;
    volume.cones = true;
    setGrade(this.env.preset.grade);
    this.renderer.toneMappingExposure = this.env.preset.exposure;
    // (the replay's camera takes its shot up where it was; the one behind the vehicle begins anew)
    this.camera.fov = this.player ? this.chase.fovBase : this.photoFov;
    this.camera.updateProjectionMatrix();
    this.chase.reset();
    motionCut();
    if (this.city) this.city.clock = () => this.roamClock.serverNow();
    // (somebody may have driven to where we stood)
    if (this.roam) this.roamNet?.ghostAll(this.wall + 1500);
    this.input.clearPressed();
    this.setPaused(this.photoPaused);
  }

  // ------------------------------------------------------------- loop
  update(dtRaw: number) {
    if (this.phase === 'loading') return;
    const { photo } = this, frame = Math.min(dtRaw, 0.1), dt = photo ? 0 : frame * this.timeScale;
    this.time += dt;
    const real = performance.now(), next = this.wall + dtRaw * 1000;
    this.wall = Math.abs(real - next) > 50 ? real : next + (real - next) * 0.05;

    if (!photo && this.input.menuPressed('camera')) this.chase.cycle();
    if (this.hud.rivalLine && this.time > this.lineUntil) this.hud.rivalLine = null;

    if (!this.paused) {
      this.step(dt, dtRaw);
    } else if (photo && this.roam && this.player) {
      // (the others go on: to them the vehicle stands there)
      this.roam.send({ ...this.localState(this.player), at: this.wall, vel: [0, 0, 0], acc: [0, 0, 0], w: [0, 0, 0], th: 0, br: 1 }, false);
    }
    this.updateVisuals(dt);
    if (photo && !this.spy) {
      photo.place(frame);
      setGrade(this.env.preset.grade, LOOKS[photo.look]);
    }
    this.env.update(this.time, this.camera.position, this.camera.getWorldDirection(_f));
    lampsAround(this.camera.position);
    this.player?.visual.bare(this.camera.position);
    this.rain.update(this.time, this.camera.position, _f);
    this.scenery.update(this.time, this.camera.position, this.camera);
    if (photo) this.renderer.toneMappingExposure = this.env.preset.exposure * 2 ** photo.ev;
    this.updateShade(frame);
    this.updateMotion(dt);
    this.updateBeams(dt);
    if (this.quality.surfaceDetail) {
      barriersAround(this.scenery.barriers, this.beamCars[0]?.root.position ?? this.camera.position);
    }
    this.updateFilm();
    updateParticleLight(this.beamCars);
    if (this.quality.probe) this.followReflections();
  }

  /** the car whose surroundings are mirrored (`render/reflectionProbe.ts`): the one the camera is with */
  private followReflections() {
    const own = this.phase === 'garage' ? null : (this.player ?? this.attractCar);
    const visual = own?.visual ?? (this.phase === 'garage' ? this.garageCar : this.replay?.cars[0]?.visual);
    reflectVehicles(visual?.root ?? null, this.drawnVehicles);
    this.lights.shown.on = !!visual;
    // (the waiting room: from the middle of its line-up, or the vehicles went on mirroring what the last one had round it)
    if (!visual) return followProbe(this.lobby ? this.lobbyView.focus : null);
    // (the ground under its wheels, and about the middle of its body over it)
    _v.copy(visual.root.position).addScaledVector(_f.set(0, 1, 0).applyQuaternion(visual.root.quaternion), -visual.rideHeight);
    this.lights.shown.at.copy(_v);
    shownBody.slot = Math.max(0, visual.shadeSlot);
    shownBody.slots = visual.shadeSlot < 0 ? 0 : visual.shadeSlots;
    // (a camera held somewhere else, `lookFrom`: the wet ground there mirrors what stands there)
    const held = this.spy && this.camera.position.distanceTo(_v) > 40 ? this.camera.position : null;
    if (held) _v.set(held.x, Math.max(this.terrain.heightAt(held.x, held.z), held.y - 2.5), held.z);
    followProbe(_v, held || this.photo ? null : (own?.sim.velocity ?? null), visual.spec.size.height * 0.62);
  }

  private shadeList: ShadeBody[] = [];
  /** the vehicles drawn on the course now (`updateShade`): their shade on the ground, their lamps in a wet road */
  private drawnVehicles: CarVisual[] = [];
  /**
   * The vehicles whose shade the ground shows (`render/vehicleShade.ts`): the racers, the title's car, the replay's,
   * the online members', the autobahn's traffic. Not a ghost (it is not solid), plus garage and waiting room
   * contact on Low where the shadow maps are off. Before `updateBeams`: a spot learns there which boxes are its own
   * vehicle's. After the scenery's update (the traffic's places).
   */
  private updateShade(dt: number) {
    const drawn = this.drawnVehicles;
    drawn.length = 0;
    if (this.phase !== 'garage') {
      for (const r of this.racers()) drawn.push(r.visual);
      if (this.replay) for (const c of this.replay.cars) drawn.push(c.visual);
      this.others((visual) => void drawn.push(visual));
    }
    const list = this.shadeList;
    list.length = 0;
    list.push(...drawn);
    if (this.phase === 'garage' && !this.quality.surfaceDetail) {
      if (this.garageCar) list.push(this.garageCar);
      this.lobby?.addStanding(list);
    }
    if (this.phase !== 'garage' && this.scenery?.shadeBodies) list.push(...this.scenery.shadeBodies);
    shadeBodies(this.camera.position, list, dt, this.scenery?.roadMirrors);
  }

  /** the camera this frame is the title's or the replay's (`cinematicCamera`), not a probe's: the motion blur's */
  private cinematicView = false;
  private motionList: MotionBody[] = [];
  private motionNear: { body: MotionBody; d: number }[] = [];
  /**
   * The title's and the replay's motion blur (`render/motionBlur.ts`): whether it is drawn (the camera is
   * `cinematicCamera`'s: never in a race, the garage, the waiting room, a fighter's departure or a probe's view)
   * and the vehicles that move of their own near the camera: the one the camera is with first (it stays sharp), the
   * others, then the autobahn's traffic by its distance. After `updateShade` (the traffic's places).
   */
  private updateMotion(dt: number) {
    const list = this.motionList;
    list.length = 0;
    if (this.cinematicView) {
      const first = this.attractCar?.visual ?? this.replay?.cars[0]?.visual;
      if (first) list.push(first);
      for (const v of this.drawnVehicles) if (v !== first) list.push(v);
      const near = this.motionNear;
      near.length = 0;
      if (this.course.style === 'autobahn') {
        for (const b of this.scenery?.shadeBodies ?? []) near.push({ body: { root: b.root, motion: b.shade }, d: b.root.position.distanceToSquared(this.camera.position) });
      }
      near.sort((a, b) => a.d - b.d);
      for (const n of near) list.push(n.body);
    }
    motionScene(this.cinematicView, list, dt);
    // the lens is focused on the vehicle the film camera is with, or on those that stand in the garage or the waiting room
    const shown = this.focusList;
    shown.length = 0;
    const garage = this.phase === 'garage' && !this.spy;
    const { photo, subject } = this;
    if (photo && subject) return shown.push(subject), focusScene(photo.opening, shown);
    if (garage && this.lobby) this.lobby.addStanding(shown as unknown as ShadeBody[]);
    else if (garage && this.garageCar) shown.push(this.garageCar);
    else if (this.cinematicView && list.length) shown.push(list[0]);
    // (the photo mode may have brought the lens' passes to a quality that has none: `ui/GameCanvas.tsx` `lensBlur`)
    focusScene(!this.quality.focus ? 0 : garage ? FOCUS.garage : FOCUS.film, shown);
  }
  private focusList: MotionBody[] = [];

  private beamPool = Array.from({ length: VOLUME_SPOTS }, volumeSpot);
  private beamCars: CarVisual[] = [];
  /**
   * The cars with their headlights on, the one the camera is with first and the others by their distance from it:
   * the first few light the road (the pooled spots), their cones glow in the haze.
   */
  private updateBeams(dt: number) {
    const cars = this.beamCars;
    cars.length = 0;
    const first = this.phase === 'garage' ? this.garageCar : (this.player?.visual ?? this.attractCar?.visual ?? this.replay?.cars[0]?.visual);
    if (this.rival) cars.push(this.rival.visual);
    if (this.replay) for (const c of this.replay.cars) if (c.visual !== first) cars.push(c.visual);
    this.others((visual) => void cars.push(visual));
    const cam = this.camera.position;
    if (cars.length > 1) cars.sort((a, b) => a.root.position.distanceToSquared(cam) - b.root.position.distanceToSquared(cam));
    if (first) cars.unshift(first);
    // A vehicle dips its lamps while another is in its beam, as a driver does (nobody follows on main beam: the
    // car ahead stood in the hot spot as a white slab, the reviews of 12-16). Ghosts are not in this list: nobody
    // dips for one. In the town everybody drives on dipped beams all the time, as one does between street lamps.
    const town = !!this.roam && this.phase !== 'garage';
    for (const a of cars) {
      const reach = a.dipping ? DIP.off : DIP.on;
      let on = town;
      if (this.phase !== 'garage' && !town) {
        _beamFwd.set(0, 0, 1).applyQuaternion(a.root.quaternion);
        for (const b of cars) {
          if (b === a || !b.root.visible) continue;
          _beamTo.subVectors(b.root.position, a.root.position);
          const along = _beamTo.dot(_beamFwd);
          // (the other's tail end: a train's origin is three cars ahead of it)
          const ahead = along - b.tail;
          if (along < 1 || ahead > reach) continue;
          const beside = Math.sqrt(Math.max(0, _beamTo.lengthSq() - along * along));
          if (beside < DIP.beside + Math.max(0, ahead) * DIP.across) {
            on = true;
            break;
          }
        }
      }
      a.dip(on, dt);
    }
    // (what a vehicle's lamps count beside the street's: `render/lampShare.ts`)
    shareLamps(this.city && this.env.preset.lampsOn > 0.5 ? this.city.lampShare : null);
    this.lights.beams(cars);
    // (by day neither a lens nor a flame adds anything on the road: some ten lux against the sky's thousands)
    const dark = this.phase !== 'garage' && this.env.preset.lampsOn > 0.5;
    rearLightSources(dark ? cars : [], cam, dark ? this.exhaust.flames : undefined);
    if (this.course.style === 'airbase') jetLightSources(cars, cam);
    const spots = volume.spots;
    spots.length = 0;
    // (a cone from each lamp: two for a car, as long as there is room)
    let used = 0;
    for (const visual of cars) {
      if (used >= this.beamPool.length) break;
      used += visual.beamsInto(this.beamPool, used);
    }
    for (let k = 0; k < used; k++) spots.push(this.beamPool[k]);
  }

  private filmView = { eye: new THREE.Vector3(), forward: new THREE.Vector3(), halfWidth: 1 };
  /**
   * The lamps whose images a wet road shows (`render/wetRoad.ts`): the street lamps ahead, and the lamps of the
   * vehicles the shade lists (`drawnVehicles`: the racers, the title's car, the replay's, the online members') and of
   * the motorway's traffic. Not a ghost's, no vehicle's in the garage or the waiting room. After `updateBeams` (the
   * lamps' dip).
   */
  private updateFilm() {
    const view = this.filmView, camera = this.camera;
    view.eye.copy(camera.position);
    camera.getWorldDirection(view.forward);
    view.halfWidth = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
    const terrain = this.terrain;
    const course = this.phase !== 'garage';
    filmEmitters(view, wetness.value, this.lights.lamps.shown, this.lights.lamps.intensity, (x, z) => terrain.heightAt(x, z), this.drawnVehicles,
      course ? this.scenery?.movingLamps : undefined, course ? this.exhaust.flames : undefined, course ? this.scenery?.imageClear : undefined);
  }

  /** The other players' vehicles in the picture: an online battle's, the free mode's. */
  private others(each: Parameters<RoamDrive['peers']['forEach']>[0]) {
    this.remotes?.forEachExhaust((visual, fx, state) => each(visual, fx, state, 0));
    this.roam?.peers.forEach(each);
  }

  private racers(): Racer[] {
    return [this.player, this.rival, this.attractCar].filter((r): r is Racer => !!r);
  }

  private step(dt: number, dtRaw: number) {
    const phase = this.phase;
    // ---- input / AI
    if (this.player) {
      if (this.roam?.drive(this.player.input, this.autoDrive)) {
        // a menu lies over the road, the picture is dark, or a test's chauffeur has the wheel
      } else if (phase === 'racing' || (phase === 'roam' && !this.roam?.holding)) {
        if (this.player.finished || (this.autoDrive && !this.roam)) {
          // AI-controlled player (after the finish, or autodrive testing) — see driveAI
        } else {
          this.input.poll(dt, this.player.input);
          this.roam?.idle(this.player.input);
          if (this.input.menuPressed('reset')) {
            if (this.roam) this.roam.recover();
            else this.respawn(this.player);
          }
          if (this.input.menuPressed('horn')) this.audio?.horn('short'), this.city?.people?.horn(this.player.sim.position.x, this.player.sim.position.z);
        }
      } else if (phase === 'countdown' || phase === 'roam') {
        // allow revving on the line, but hold the car
        const tmp = this.input.poll(dt, emptyInput());
        this.player.input.throttle = tmp.throttle;
        this.player.input.brake = 0;
        this.player.input.steer = 0;
        this.player.input.handbrake = true;
        // (a press belongs to the moment it is made in: an R kept from here put the car back at the green light)
        this.input.menuPressed('reset');
        if (this.input.menuPressed('horn')) this.audio?.horn('short');
      }
    }
    if (this.gunnery) this.gunFrame(dt);
    // every car is held on the line until the green light
    const held = phase === 'countdown' || !!this.roam?.holding;
    for (const r of this.racers()) r.input.hold = held;

    // ---- fixed-step physics (AI and race timing run per step, independent of frame rate)
    this.accumulator += dt;
    let steps = 0;
    const racers = this.racers();
    this.city?.physics.round(this.garageCar ? [this.garageFocus] : racers.map((r) => r.sim.position));
    const maxSteps = 8 * Math.ceil(this.timeScale);
    while (this.accumulator >= PHYSICS_DT && steps < maxSteps) {
      this.driveAI(phase);
      for (const r of racers) {
        if (!r.ai) r.sim.assist = this.assist;
        r.sim.input = r.input;
        r.sim.preStep(PHYSICS_DT);
        // (taken by one step, whenever that comes: above 120 frames a second some frames have none)
        r.input.shiftUp = r.input.shiftDown = false;
      }
      // the stand-ins of the other players' cars go where those cars are at the moment this step ends at
      const moment = this.wall - ((this.accumulator - PHYSICS_DT) / this.timeScale) * 1000;
      if (this.config?.online) this.remotes.stepProxies(moment, this.wall, this.player?.sim.position ?? null);
      this.roam?.beforeStep(moment, this.wall);
      this.city?.life.step(PHYSICS_DT);
      this.city?.things?.step(PHYSICS_DT);
      this.physics.step();
      for (const r of racers) r.sim.postStep(PHYSICS_DT);
      if ((this.config?.online || this.roam) && this.player) {
        const v = this.player.sim.velocity;
        // a hit (wall, another car) is no trend to carry on, but news the peers cannot guess: it goes out at once
        if (this.player.sim.impact > 0) this.netUrgent = true;
        else this.netAcc.lerp(_v.subVectors(v, this.netVel).divideScalar(PHYSICS_DT).clampLength(0, 40), 1 - Math.exp(-PHYSICS_DT / NET_ACC_TAU));
        this.netVel.copy(v);
      }
      this.detectCarContact();
      if (this.gunnery) this.gunStep();
      this.simTime += PHYSICS_DT;
      if (this.phase === 'racing' || this.phase === 'finished') this.raceStep();
      this.roam?.afterStep(moment);
      this.accumulator -= PHYSICS_DT;
      steps++;
    }
    if (steps === maxSteps) this.accumulator = 0;
    this.stateWall = this.wall - (this.accumulator / this.timeScale) * 1000;
    // how fast the physics really runs against the wall clock: the time scale, unless this machine cannot keep up
    // (under 15 fps the steps of a frame are capped and the race runs in slow motion)
    if (dtRaw > 0) this.simRate += ((steps * PHYSICS_DT) / dtRaw - this.simRate) * (1 - Math.exp(-dtRaw / 0.5));
    if (this.config?.online) {
      // sent here, straight after the physics, so a state is as fresh as it can be when it leaves
      this.netSendT += dt / this.timeScale;
      if (this.netUrgent || this.netSendT >= NET_SEND_INTERVAL - 0.002) {
        this.netSendT = this.netUrgent ? 0 : Math.min(this.netSendT - NET_SEND_INTERVAL, NET_SEND_INTERVAL);
        this.netUrgent = false;
        const st = this.netState();
        if (st) this.net.send(st);
      }
    }
    // (the free mode's channel is shared by many: it knows itself when a state is due)
    if (this.roam && this.player && this.roam.send(this.localState(this.player), this.netUrgent)) this.netUrgent = false;

    // ---- race logic
    for (const r of racers) this.trackRacer(r, dt);
    if (phase === 'countdown') this.updateCountdown(dt);
    if (phase === 'racing' || phase === 'finished') this.updateRace(dt);
    if (phase === 'attract' && this.attractCar && this.attractCar.proj.s > this.track.finishS + 40) {
      this.attractCar.sim.resetOnTrack(this.track.startS - 10);
      this.attractCar.proj.index = -1;
      motionCut();
    }
  }

  /** Physics step: is the player's car touching another car (rival or online stand-in), and how hard? */
  private detectCarContact() {
    const pl = this.player;
    if (!pl || this.paused) return;
    const others = this.roam ? this.roam.colliders : this.rival ? [this.rival.sim.collider, ...this.remotes.colliders()] : this.remotes.colliders();
    for (const c of this.city ? [...others, ...this.city.life.colliders()] : others) {
      this.physics.world.contactPair(pl.sim.collider, c, (m) => {
        for (let i = 0; i < m.numContacts(); i++) {
          // pairs are reported a little before the bodies meet (prediction distance): only real contact counts
          const impulse = m.contactImpulse(i);
          if (m.contactDist(i) > 0.02 && impulse <= 0) continue;
          this.contact.touching = true;
          this.contact.impulse = Math.max(this.contact.impulse, impulse);
        }
      });
    }
  }

  /** Per frame: a thud (scaled by the hit) when cars meet, a metal scrape while they stay together. */
  private carContactFeedback(dt: number) {
    const pl = this.player!;
    const c = this.contact;
    const dv = c.impulse / pl.sim.spec.mass;
    c.cooldown = Math.max(0, c.cooldown - dt);
    // a thud for every real hit (not only the first touch of a long rub), at most a few per second
    if (c.touching && dv > 0.2 && (c.cooldown === 0 || !c.wasTouching)) {
      this.audio?.impact(clamp(0.3 + dv / 6, 0.3, 1));
      this.contactShake = Math.max(this.contactShake, clamp(dv / 5, 0.25, 1));
      c.cooldown = 0.25;
    }
    this.audio?.scrape(c.touching ? clamp(pl.sim.speed / 30, 0.25, 1) : 0);
    this.contactShake *= Math.exp(-dt * 5);
    c.wasTouching = c.touching;
    c.touching = false;
    c.impulse = 0;
  }

  /** Vehicles that leave by air after the finish line (fighters, and the giant cockroach on Edwards AFB). */
  private departs(spec: CarSpec) {
    return !!spec.jet || (!!spec.creature && this.course.id === 'edwards');
  }

  /** AI inputs, evaluated every physics step. */
  private driveAI(phase: GamePhase) {
    const dt = PHYSICS_DT;
    const pl = this.player;
    if (pl && (phase === 'racing' || phase === 'finished')) {
      if (pl.finished && this.departs(pl.sim.spec)) this.depart(pl, dt);
      else if (pl.finished) this.autopilot(pl, dt);
      else if (this.autoDrive) this.autoDriver(pl, dt);
    }
    for (const r of [this.rival, this.attractCar]) {
      if (!r || !r.ai) continue;
      if (phase === 'countdown') {
        r.input.throttle = 0.3;
        r.input.brake = 0;
        r.input.handbrake = true;
        continue;
      }
      if (pl && r === this.rival) r.ai.opponent = { s: pl.proj.s, lateral: pl.proj.lateral, speed: pl.sim.forwardSpeed };
      if (r.finished && this.departs(r.sim.spec)) {
        this.depart(r, dt);
        continue;
      }
      if (r.finished && r.ai.pullOver === null) r.ai.pullOver = r.proj.lateral >= 0 ? 10 : -10;
      r.ai.update(r.sim, dt, r.input);
      if (r.finished) {
        // pull over to its side and stop; once slow, hold it with the handbrake and a light foot brake
        // (VehicleSim engages reverse when the brake is held above 0.3 at a standstill)
        r.input.throttle = 0;
        r.input.brake = r.sim.forwardSpeed > 1.5 ? this.stopBrake(r, 0.4, dt) : 0.25;
        r.input.handbrake = r.sim.forwardSpeed <= 1.5;
      }
    }
  }

  private autoDriver(r: Racer, dt: number) {
    if (!r.ai) {
      r.ai = new AIDriver(this.track, this.line, AI_PROFILES.ace, 11);
      r.ai.calibrate(r.sim);
    }
    r.ai.update(r.sim, dt, r.input);
  }

  /**
   * A fighter past the line leaves by air (`race/Departure.ts`). The ground run is the simulation's own: the game
   * holds it straight where it is (no swerve back to the middle at 800 km/h) in full afterburner; from the rotation
   * speed on, once it runs straight, it is carried along the take-off, and taken off the scene when it is away.
   */
  private depart(r: Racer, dt: number) {
    const d = (r.departure ??= new Departure(r.sim.spec));
    const sim = r.sim;
    const engines = sim.spec.jet ? { spool: 1, afterburner: 1 } : { spool: 0, afterburner: 0 };
    if (d.stage === 'gone') return;
    if (d.stage !== 'roll') {
      d.step(dt);
      sim.carry(d.position, d.quaternion, engines);
      return;
    }
    d.step(dt);
    if (!r.ai) {
      r.ai = new AIDriver(this.track, this.line, AI_PROFILES.rookie, 3);
      r.ai.calibrate(sim);
    }
    if (r.ai.pullOver === null) r.ai.pullOver = r.proj.lateral;
    r.ai.opponent = null;
    r.ai.update(sim, dt, r.input);
    r.input.throttle = 1;
    r.input.brake = 0;
    r.input.handbrake = false;
    const heading = Math.atan2(sim.forward.x, sim.forward.z);
    const straight = Math.abs(wrapAngle(heading - this.track.headingAt(r.proj.s))) < 0.035 && Math.abs(sim.yawRate) < 0.03 && Math.abs(sim.slipAngle) < 0.035;
    // (the lake goes on past the end of the course: whoever is not straight by then goes as it is)
    const room = this.track.length - 200 - r.proj.s;
    const wait = sim.spec.creature ? 0.45 : 0.8;
    if ((sim.forwardSpeed >= d.rotationSpeed && straight && d.t > wait) || room < 0) {
      d.rotate(sim.position, heading, sim.speed);
      // (this step's travel at once: handed over where it stands, the body stood still for a step, its velocity
      // read zero, and that went to the other players as a hit: they saw the aircraft stop for a packet and jump on)
      d.step(dt);
      sim.carry(d.position, d.quaternion, engines);
    }
  }

  private autopilot(r: Racer, dt: number) {
    if (!r.ai) {
      r.ai = new AIDriver(this.track, this.line, AI_PROFILES.rookie, 3);
      r.ai.calibrate(r.sim);
    }
    // a parked rival past the line is solid: the cool-down driver steers round it
    const o = this.rival && this.rival !== r ? this.rival : null;
    r.ai.opponent = o ? { s: o.proj.s, lateral: o.proj.lateral, speed: o.sim.forwardSpeed } : null;
    r.ai.update(r.sim, dt, r.input);
    r.input.throttle = 0;
    // to a standstill: a light foot brake and the handbrake once slow (above 0.3 at a standstill VehicleSim engages
    // reverse; coasting instead, a train rolled on for a minute and met the end of the road)
    const slow = r.sim.forwardSpeed <= 1.5;
    r.input.brake = slow ? 0.25 : this.stopBrake(r, 0.35, dt);
    r.input.handbrake = slow;
  }

  /**
   * Brake input for a car past the finish line: at least `gentle`, harder when the road left would not be enough to
   * stop on. A train's brakes (~1 m/s²) cannot stop it from 300 km/h on any run-off: past the line a retarder takes
   * off what they lack, so nothing reaches the end of the road at speed.
   */
  private stopBrake(r: Racer, gentle: number, dt: number) {
    const v = r.sim.forwardSpeed;
    const room = Math.max(5, this.track.length - 40 - r.proj.s);
    const need = (v * v) / (2 * room);
    const spec = r.sim.spec;
    const brakes = Math.min(spec.brakeForce / spec.mass, Math.min(spec.gripFront, spec.gripRear) * 9.81 * 0.8);
    if (need > brakes) {
      const lv = r.sim.body.linvel();
      const k = Math.max(0, 1 - ((need - brakes) * dt) / Math.max(v, 1));
      r.sim.body.setLinvel({ x: lv.x * k, y: lv.y, z: lv.z * k }, true);
    }
    return clamp(Math.max(gentle, need / brakes), 0, 1);
  }

  private trackRacer(r: Racer, dt: number) {
    const p = r.sim.position;
    if (this.city) {
      r.flippedTime = r.sim.isFlipped ? r.flippedTime + dt : 0;
      const ground = this.terrain.heightAt(p.x, p.z);
      // (upright again, in the next lane)
      if (r === this.player && (r.flippedTime > 2 || p.y < ground - 14)) this.roam?.recover();
      return;
    }
    r.proj = this.track.project(p.x, p.y, p.z, r.proj.index, r.proj);
    const onRoad = Math.abs(r.proj.lateral) < this.track.width[r.proj.index] / 2 + 1 && Math.abs(r.proj.height) < 3;
    const design = this.track.design;
    // what the tyres stand on: a zone's own ground (a dry lake's clay), the open ground beside a pavement
    if (design.zoneGrip || design.verge) {
      r.sim.gripScale = this.roadGrip * this.track.surfaceGrip(r.proj.index, r.proj.lateral, p.x, p.z);
      r.sim.rollScale = this.track.surfaceRoll(r.proj.index, r.proj.lateral, p.x, p.z);
    }
    // a course without barriers: whoever reaches the edge of the ground it gives is put back on it
    const strayed = !!design.verge && Math.abs(r.proj.lateral) > this.track.width[r.proj.index] / 2 - 2;
    if (onRoad && !r.sim.isFlipped && r.sim.speed > 2) r.lastSafe = { s: r.proj.s, t: this.time };
    // automatic recovery
    if (r.sim.isFlipped) r.flippedTime += dt;
    else r.flippedTime = 0;
    const lost = Math.abs(r.proj.height) > 12 || r.sim.position.y < -20;
    // (an aircraft in the air is where it should be)
    if (r.sim.carried) return;
    // (a finished rival parks on purpose: not stuck)
    if (r.flippedTime > 2 || lost || strayed || (r.ai && r.ai.needsRespawn && r !== this.player && !r.finished)) this.respawn(r);
  }

  private respawn(r: Racer) {
    const s = clamp(Math.min(r.lastSafe.s, r.proj.s) - 4, 5, this.track.length - 20);
    const lat = clamp(this.line.offsetAt(s), -2, 2);
    r.sim.resetOnTrack(s, lat);
    r.visual.rig.train?.startOnTrack(this.track);
    r.proj.index = -1;
    r.flippedTime = 0;
    // a respawned car may land inside another player's car: ghost them until clear
    if (r === this.player && this.config?.online) this.leapt(r);
    r.lastSafe = { s, t: this.time };
    (r === this.player ? this.recorder : this.rivalRecorder).breakTrail();
    this.breakTyreFx(r === this.player ? 0 : 4);
  }

  private updateCountdown(dt: number) {
    const prev = Math.ceil(this.countdownT);
    const online = this.config?.online;
    // online: everybody's lights follow the server's start time, not their own frame clock
    this.countdownT = online ? (online.startAt - performance.now()) / 1000 : this.countdownT - dt;
    const now = Math.ceil(this.countdownT);
    this.hud.countdown = Math.max(0, this.countdownT);
    if (now !== prev && now >= 1 && now <= 3) this.audio?.beep(660, 0.18, 'square', 0.18);
    if (this.countdownT <= 0) {
      this.audio?.beep(1320, 0.5, 'square', 0.22);
      this.raceStartTime = this.simTime + (online ? this.countdownT : 0);
      this.hud.countdown = 0;
      this.setPhase('racing');
    }
  }

  /** Per physics step: projection, recording, sector splits and finish detection. */
  private recordFrame(recorder: GhostRecorder, sim: VehicleSim, t: number) {
    recorder.sample(t, sim.position, sim.quaternion, sim.wheels[0].steer, sim.stopLights, sim.gear === -1, sim.ride?.current, sim);
  }

  private raceStep() {
    const pl = this.player;
    if (!pl) return;
    const raceTime = this.raceClock();
    const p = pl.sim.position;
    pl.proj = this.track.project(p.x, p.y, p.z, pl.proj.index, pl.proj);
    if (this.rival) {
      const rp = this.rival.sim.position;
      this.rival.proj = this.track.project(rp.x, rp.y, rp.z, this.rival.proj.index, this.rival.proj);
      if (!this.rival.finished && this.rival.proj.s >= this.track.finishS) {
        this.rival.finished = true;
        this.rival.finishTime = raceTime;
      }
    }
    if (pl.finished) return;
    this.recordFrame(this.recorder, pl.sim, raceTime);
    if (this.rival && !this.rival.finished) this.recordFrame(this.rivalRecorder, this.rival.sim, raceTime);
    const s = pl.proj.s;
    const next = this.hud.splits.length;
    if (next < this.track.sectorSplits.length && s >= this.track.sectorSplits[next]) {
      const ms = Math.round(raceTime * 1000);
      this.hud.splits.push(ms);
      const ref = this.bestSplits?.[next];
      this.hud.lastSplitDelta = ref ? ms - ref : null;
      this.hud.lastSplitIndex = next;
      this.hud.sectorFlashT = this.time;
      this.emit({ type: 'sector', index: next, timeMs: ms, deltaMs: this.hud.lastSplitDelta });
      if (next < this.track.sectorSplits.length - 1) this.audio?.chime([880, 1320]);
    }
    if (s >= this.track.finishS && this.hud.splits.length >= this.track.sectorSplits.length) {
      pl.finished = true;
      pl.finishTime = raceTime;
      this.finishRace();
    }
  }

  private updateRace(dt: number) {
    const pl = this.player;
    if (!pl) return;
    const raceTime = pl.finished ? pl.finishTime : this.raceClock();
    this.hud.raceTime = raceTime;
    const s = pl.proj.s;
    this.hud.progress = clamp((s - this.track.startS) / (this.track.finishS - this.track.startS), 0, 1);
    this.topSpeed = Math.max(this.topSpeed, pl.sim.speed * 3.6);

    if (!pl.finished) {
      // wrong way
      this.track.getFwd(pl.proj.index, _f);
      const wrong = pl.sim.forward.dot(_f) < -0.3 && pl.sim.speed > 4;
      this.wrongWayT = wrong ? this.wrongWayT + dt : 0;
      this.hud.wrongWay = this.wrongWayT > 1.2;
      this.updateCornerGuide(s, pl.sim.speed);
    }
    if (this.config?.online) this.updateOnlineStandings();
    if (!pl.finished) {
      // drift scoring
      const drifting = Math.abs(pl.sim.slipAngle) > 0.2 && pl.sim.speed > 12 && !pl.sim.airborne;
      if (drifting) {
        this.driftT += dt;
        this.hud.driftCombo += dt * pl.sim.speed * Math.abs(pl.sim.slipAngle) * 4;
      } else if (this.driftT > 0) {
        this.driftT = 0;
        if (this.hud.driftCombo > 30) this.hud.driftScore += Math.round(this.hud.driftCombo);
        this.hud.driftCombo = 0;
      }
    }

    // rival
    if (this.rival) {
      const rs = this.rival.proj.s;
      this.hud.rivalProgress = clamp((rs - this.track.startS) / (this.track.finishS - this.track.startS), 0, 1);
      const ahead = pl.finished
        ? !this.rival.finished || pl.finishTime <= this.rival.finishTime
        : this.rival.finished
          ? false
          : s >= rs;
      this.hud.position = ahead ? 1 : 2;
      this.hud.gapMeters = s - rs;
      if (this.mind && this.phase === 'racing' && !pl.finished && !this.rival.finished) this.mind.update(raceTime, () => this.rivalSituation());
    } else this.hud.rivalProgress = null;

    if (this.ghost) {
      const gp = this.ghost.player;
      const pose = gp.pose(raceTime, _v, _q);
      const gs = this.track.project(_v.x, _v.y, _v.z).s;
      this.hud.ghostProgress = clamp((gs - this.track.startS) / (this.track.finishS - this.track.startS), 0, 1);
      if (pose.done) this.ghost.visual.root.visible = false;
    } else this.hud.ghostProgress = null;
  }

  /**
   * Race time of the local player. Online, a client whose frame rate drops runs its physics in slow
   * motion; taking the wall clock since the shared green light as a floor keeps that from paying off.
   */
  private raceClock() {
    const sim = this.simTime - this.raceStartTime;
    const online = this.config?.online;
    return online ? Math.max(sim, (performance.now() - online.startAt) / 1000) : sim;
  }

  /**
   * The local car for the other players (online battles): the latest physics state with the moment it is of.
   * Rates are per wall-clock second (they differ from the physics' own under a time scale, a test aid, and on a
   * machine too slow to run the physics in real time).
   */
  netState(): LocalState | null {
    const pl = this.player;
    return pl && this.config?.online && (this.phase === 'countdown' || this.phase === 'racing' || this.phase === 'finished') ? this.localState(pl) : null;
  }

  /** … and for the free mode's (`RoamNet`) */
  private localState(pl: Racer): LocalState {
    const p = pl.sim.position, q = pl.sim.quaternion, v = pl.sim.velocity, w = pl.sim.body.angvel(), a = this.netAcc;
    // (the smoothed rate ripples with the frame rate: within a tenth of the time scale it is the time scale)
    const ts = Math.abs(this.simRate / this.timeScale - 1) < 0.1 ? this.timeScale : this.simRate;
    const st: LocalState = {
      at: this.stateWall,
      p: [p.x, p.y, p.z],
      q: [q.x, q.y, q.z, q.w],
      vel: [v.x * ts, v.y * ts, v.z * ts],
      acc: [a.x * ts * ts, a.y * ts * ts, a.z * ts * ts],
      w: [w.x * ts, w.y * ts, w.z * ts],
      st: pl.sim.wheels[0]?.steer ?? 0,
      s: pl.proj.s,
      br: pl.sim.input.brake > 0.2 ? 1 : 0,
      ep: this.netEpoch,
      th: pl.sim.input.throttle,
      rp: clamp(pl.sim.rpm / pl.sim.spec.engine.redline, 0, 1),
    };
    // a fighter's take-off after the finish: the others draw its gear by it, and cannot touch it any more
    const d = pl.departure;
    if (d && d.stage !== 'roll') st.dep = d.stage === 'gone' ? 3 : d.gear > 0 ? 2 : 1;
    if (pl.finished) st.fin = Math.round(pl.finishTime * 1000);
    // a tank's turret and gun: the others see it aim
    const gun = this.gunnery?.control?.gun;
    if (gun) {
      st.tu = gun.yaw;
      st.gp = gun.pitch;
    }
    return st;
  }

  /** Live order of an online battle: finishers by time, then by distance covered. */
  private updateOnlineStandings() {
    const pl = this.player;
    if (!pl || !this.config?.online) return;
    const now = performance.now();
    const rows = [
      { id: this.onlineSelfId, name: 'YOU', slot: this.config.online.slot, me: true, s: pl.proj.s, finMs: pl.finished ? Math.round(pl.finishTime * 1000) : null, lost: false },
      ...this.remotes.standings().map((r) => ({ id: r.id, name: r.name, slot: r.slot, me: false, s: r.s, finMs: r.fin, lost: r.lastHeard > 0 && now - r.lastHeard > 5000 })),
    ];
    rows.sort((a, b) => {
      if (a.finMs !== null || b.finMs !== null) return (a.finMs ?? Infinity) - (b.finMs ?? Infinity);
      return b.s - a.s;
    });
    this.hud.online = rows;
  }

  /** Shows the next tight bend a couple of seconds before its entry (until its apex) and beeps once. */
  private updateCornerGuide(s: number, speed: number) {
    const cs = this.corners;
    while (this.cornerIdx > 0 && cs[this.cornerIdx - 1].apex >= s) this.cornerIdx--;
    while (this.cornerIdx < cs.length && cs[this.cornerIdx].apex < s) this.cornerIdx++;
    const c = cs[this.cornerIdx];
    this.hud.corner = null;
    if (!c || !this.cornerGuide) return;
    const dist = c.start - s;
    const lookahead = clamp(speed * 2.6, 45, 150);
    // medium bends only deserve a call when arriving faster than they can be taken
    const relevant = c.kind !== 'medium' || speed > Math.sqrt(9.81 * c.minRadius) * 1.05 || this.warnedCorner === this.cornerIdx;
    if (dist > lookahead || !relevant) return;
    this.hud.corner = { dir: c.dir, kind: c.kind, dist: Math.max(0, dist), seq: this.cornerIdx };
    if (this.warnedCorner !== this.cornerIdx) {
      this.warnedCorner = this.cornerIdx;
      this.audio?.cornerWarning(c.kind);
    }
  }

  private finishRace() {
    const pl = this.player!;
    this.hud.corner = null;
    if (this.audio) {
      const a = this.audio;
      a.stopMusic(0.8);
      const lost = this.config?.online
        ? this.remotes.standings().some((r) => r.fin !== null && r.fin < pl.finishTime * 1000)
        : !!this.rival?.finished && this.rival.finishTime < pl.finishTime;
      const beatRival = !lost && !!this.rival;
      if (lost) void a.playJingle('jingle_lose').then((ok) => ok || a.chime([659, 587, 494, 440], 0.16));
      else void a.playJingle(beatRival ? 'jingle_rival_win' : 'jingle_finish').then((ok) => ok || a.chime([784, 988, 1175, 1568], 0.11));
    }
    if (this.hud.driftCombo > 30) this.hud.driftScore += Math.round(this.hud.driftCombo);
    this.hud.driftCombo = 0;
    const rivalTime = this.rival?.finished ? this.rival.finishTime : undefined;
    const result: RaceResult = {
      trackId: this.course.id,
      mode: this.config!.mode,
      carId: this.config!.carId,
      timeMs: Math.round(pl.finishTime * 1000),
      splitsMs: this.hud.splits.slice(),
      rivalLevel: this.config!.rivalLevel,
      rivalWon: this.rival ? !(rivalTime === undefined || pl.finishTime <= rivalTime) : undefined,
      rivalTimeMs: rivalTime !== undefined ? Math.round(rivalTime * 1000) : undefined,
      ghost: this.recorder.data(),
      rivalCarId: this.rival?.sim.spec.id,
      rivalGhost: this.rival ? this.rivalRecorder.data() : undefined,
      color: this.player?.visual.color,
      rivalColor: this.rival?.visual.color,
      topSpeedKmh: Math.round(this.topSpeed),
      driftScore: this.hud.driftScore,
    };
    // the last split must equal the total time
    result.splitsMs[result.splitsMs.length - 1] = result.timeMs;
    if (this.rival) {
      // the gap at the line; a rival still on its way: what it has left at the pace it is running
      const r = this.rival;
      const behind = (this.track.finishS - r.proj.s) / Math.max(r.sim.forwardSpeed, 15);
      this.rivalSays(result.rivalWon ? 'won' : 'lost', rivalTime === undefined ? Math.max(0, behind) : Math.abs(rivalTime - pl.finishTime));
    }
    this.setPhase('finished');
    this.emit({ type: 'finish', result });
  }

  // ------------------------------------------------------------- the rival's lines and moves
  /** The race as the rival sees it: the numbers a brain decides on (`ai/RivalMind.ts`). */
  private rivalSituation(): Situation {
    const pl = this.player!, r = this.rival!;
    const ahead = r.proj.s >= pl.proj.s;
    const front = ahead ? r : pl, back = ahead ? pl : r;
    return {
      level: this.config!.rivalLevel!,
      remaining_m: Math.max(0, this.track.finishS - r.proj.s),
      rival_ahead: ahead,
      gap_m: Math.abs(r.proj.s - pl.proj.s),
      closing_kmh: (back.sim.forwardSpeed - front.sim.forwardSpeed) * 3.6,
      // (the track's lateral is + to the right)
      lateral_m: r.proj.lateral - pl.proj.lateral,
      corner: cornerAhead(this.corners, r.proj.s),
      blocks: 0,
      horns: 0,
    };
  }

  /** The rival's horn, as loud as it is near. */
  private rivalHorn(style: Horn) {
    const r = this.rival;
    if (!r || !this.audio) return;
    const d = r.sim.position.distanceTo(this.camera.position);
    this.audio.horn(style, clamp(1 - d / 150, 0.2, 1), 0.92);
  }

  /**
   * A line from the rival: `before` the start (shown on the HUD if it comes while the race is still young), or
   * once it has `won` or `lost` (kept for the results). `gap`: seconds between the two at the line.
   */
  private rivalSays(moment: Moment, gap?: number) {
    const mind = this.mind, cfg = this.config, r = this.rival;
    if (!mind || !cfg || !r) return;
    const record = cfg.rivalRecord ?? { wins: 0, losses: 0, medal: 'none' as const };
    void mind
      .taunt({ course: this.course.id, tod: this.timeOfDay, player_car: cfg.carId, rival_car: r.sim.spec.id, ...record, moment, gap_s: gap })
      .then((text) => {
        if (this.mind !== mind || !text) return;
        const show = () => {
          if (this.mind !== mind) return 0;
          if (moment === 'before' && !(this.phase === 'countdown' || (this.phase === 'racing' && this.raceClock() < 3))) return 0;
          this.hud.rivalLine = { text, moment, seq: ++this.lineSeq };
          this.lineUntil = moment === 'before' ? this.time + 5.5 * this.timeScale : Infinity;
          this.emit({ type: 'rivalLine', moment, text });
          return this.lineSeq;
        };
        const sound = this.rivalVoice?.(text, this.course.rivals[cfg.rivalLevel ?? 'rookie'].voice).catch(() => null);
        if (!sound) return void show();
        // The line and its voice come together when the voice is quick (a quarter of a second on a desktop GPU);
        // a slow one joins the line that is already shown, as long as it still is.
        let seq = -1;
        const late = setTimeout(() => (seq = show()), VOICE_WAIT);
        void sound.then((s) => {
          clearTimeout(late);
          if (seq < 0) seq = show();
          if (!s || !seq || this.hud.rivalLine?.seq !== seq || !this.audio) return;
          const seconds = this.audio.say(s.pcm, s.rate);
          // (a line before the start stays until it has been said)
          if (moment === 'before') this.lineUntil = Math.max(this.lineUntil, this.time + (seconds + 0.8) * this.timeScale);
        });
      });
  }

  // ------------------------------------------------------------- visuals
  private updateVisuals(dt: number) {
    if (!this.paused) {
      this.smoke.update(dt);
      this.skids.update(dt);
      this.exhaust.update(dt);
    } else if (this.phase !== 'replay') this.exhaust.flames.clear();
    const alpha = clamp(this.accumulator / PHYSICS_DT, 0, 1);
    if (this.city?.things) this.city.things.alpha = this.paused ? 1 : alpha;
    for (const r of this.racers()) {
      // A parked frame must not read as braking the maglev to a stop.
      r.visual.syncFromSim(r.sim, this.paused ? 1 : alpha, this.paused && r.sim.spec.train?.maglev ? 0 : dt);
      if (r.departure) {
        r.visual.rig.jet?.setGear(r.departure.gear);
        r.visual.rig.jet?.setPitch(r.departure.elevator);
        r.visual.root.visible = r.departure.stage !== 'gone';
      }
      if (!this.paused) {
        tyreTrails(r.sim, r.visual, this.env.preset.rain, dt, this.smoke, this.skids, r === this.player ? 0 : 4);
        this.emitExhaust(r, dt);
      } else if (r.exhaust.pulse) {
        r.visual.shell.updateWorldMatrix(true, false);
        this.exhaust.place(r.exhaust, r.visual.rig.anchors.outlets, r.visual.shell.matrixWorld, r.sim.velocity);
      }
    }
    if (this.ghost && (this.phase === 'racing' || this.phase === 'finished' || this.phase === 'countdown')) {
      const t = this.phase === 'countdown' ? 0 : this.player?.finished ? this.player.finishTime : this.simTime - this.raceStartTime;
      const pose = this.ghost.player.pose(t, _v, _q);
      // ghost frames store the body origin; the visual expects ground-relative pose
      const visual = this.ghost.visual;
      visual.rig.train?.replayOnTrack(this.track, this.ghost.player.data, t);
      visual.syncFromPose({ position: _v, quaternion: _q, steer: pose.steer }, this.paused && visual.spec.train?.maglev ? 0 : dt);
      // fade the ghost when the player is right on top of it
      if (this.player) {
        const d = this.player.sim.position.distanceTo(_v);
        this.ghost.visual.setGhostOpacity(lerp(0.05, 0.24, smoothstep(2, 10, d)));
      }
    }
    if (this.config?.online && (this.phase === 'countdown' || this.phase === 'racing' || this.phase === 'finished')) {
      // the local car is drawn one physics step behind the frame's moment (the interpolation between its last two
      // states): the others at that same moment
      this.remotes.update(this.wall - (PHYSICS_DT / this.timeScale) * 1000, dt);
    }
    if (!this.photo) this.roam?.frame(dt, dt / this.timeScale, this.wall - (PHYSICS_DT / this.timeScale) * 1000);
    if (!this.paused) this.others((visual, fx, state, distance) => {
      if (distance > 60) return;
      _v.set(0, 0, 1).applyQuaternion(visual.root.quaternion).multiplyScalar(fx.speed);
      this.puff(visual, state, _v, dt, fx.th, fx.rp);
    });
    const sighted = !this.photo && this.gunVisual(this.paused ? 1 : alpha);
    if (!sighted) this.chase.leaveSight();

    // ---- camera
    // (the race camera stands for the driver: retroreflectors show what they return to the driver's eye)
    this.lights.driverView = null;
    this.cinematicView = !this.spy && !this.photo && ((this.phase === 'attract' && !!this.attractCar) || (this.phase === 'replay' && !!this.replay));
    if (this.phase === 'attract' && this.attractCar) this.cinematicCamera(dt, this.attractCar.visual, this.attractCar.proj.s);
    else if (this.phase === 'replay' && this.replay) this.updateReplay(this.paused ? 0 : dt);
    else if (this.phase === 'garage' && (this.garageCar || this.lobby)) this.garageCamera(dt);
    else if (this.player?.departure && this.player.departure.stage !== 'roll') this.departureCamera(dt, this.player);
    else if (this.player && !this.photo) {
      const sim = this.player.sim;
      const v = this.player.visual.root;
      this.lights.driverView = this.player.visual;
      this.chase.update(dt, {
        position: v.position,
        quaternion: v.quaternion,
        velocity: sim.velocity,
        speed: sim.speed,
        slipAngle: sim.slipAngle,
        impact: Math.max(sim.impact, this.contactShake),
        lean: this.player.visual.lean,
        aim: this.gunnery?.control ? this.gunAim : undefined,
        sight: sighted ? this.gunSight : null,
      });
    }
    // (the garage's clearing among the trees closes with any other view; its own statement: written into the
    // chain above it cut the race camera off, and the car drove away from a camera left at the garage)
    if (this.phase !== 'garage') clearing.value.z = -10;
    if (this.spy) {
      this.lights.driverView = null;
      this.camera.position.copy(this.spy.from);
      this.camera.lookAt(this.spy.at);
    }
    if (!this.photo) this.roam?.look(dt / this.timeScale);
    if (this.gunnery) {
      this.gunHud();
      if (!this.paused) this.gunFx?.update(dt, this.gunnery.shells.live, alpha, this.camera.position);
    }

    // ---- HUD + audio
    if (this.player) {
      const sim = this.player.sim;
      this.hud.speedKmh = Math.abs(sim.forwardSpeed) * 3.6;
      this.hud.rpm = sim.rpm;
      this.hud.gear = sim.gear;
      this.hud.boost = sim.boost;
      this.hud.afterburner = sim.afterburner;
      const seen = this.player.visual;
      fillDrive(this.hud.drive, sim, this.paused ? 0 : dt, { lean: seen.lean, wings: seen.flight, lamps: this.env.preset.lampsOn > 0.5 ? (seen.dipping ? 1 : 2) : 0 });
      // camera shake and contact bookkeeping must run with or without sound
      if (!this.paused) this.carContactFeedback(dt);
      if (this.audio && !this.paused) {
        const e = this.audio.engine('player', sim.spec);
        if (dt > 0 && e.blowOff(this.player.exhaust.lifted, sim.boost)) this.audio.blowOff();
        // a train's sound follows its tractive effort (it builds up after a notch-on, as in VehicleSim)
        // a train's flanges squeal in tight curves (lateral acceleration = yaw rate × speed)
        if ('cornering' in e) e.cornering(sim.yawRate * sim.forwardSpeed);
        // a creature's wings are heard as far as they are out (thrown into the air)
        if ('flight' in e) e.flight(this.player.visual.flight);
        // a fighter leaving after the finish is heard going away, and not at all once it is gone
        const away = this.player.departure;
        if ('distance' in e) e.distance(away && away.stage !== 'roll' ? this.player.visual.root.position.distanceTo(this.camera.position) : 0);
        // a tank's tracks are heard by its speed over the ground and squeal in a turn
        if ('motion' in e) e.motion(sim.speed, sim.yawRate);
        if (away?.stage === 'gone') e.update(sim.rpm, 0, 0, 0, sim.spec.engine.redline);
        else e.update(sim.rpm, sim.spec.train ? sim.traction : sim.input.throttle, sim.boost, 1, sim.spec.engine.redline, sim.input.brake);
        let skid = 0;
        for (const w of sim.wheels) if (w.grounded) skid = Math.max(skid, w.skid);
        this.audio.updateTyres(skid, sim.speed);
        this.audio.updateWind(sim.speed);
        if (sim.impact > 0.15) this.audio.impact(Math.min(1, sim.impact * 1.5));
        if (this.rival) {
          const re = this.audio.engine('rival', this.rival.sim.spec);
          const d = this.rival.sim.position.distanceTo(this.camera.position);
          // (fighters and departing creatures carry their own fall-off with the distance)
          if ('distance' in re) re.distance(d);
          if ('distance' in re) re.update(this.rival.sim.rpm, this.rival.input.throttle, this.rival.sim.boost, this.rival.departure?.stage === 'gone' ? 0 : 0.8, this.rival.sim.spec.engine.redline);
          else re.update(this.rival.sim.rpm, this.rival.input.throttle, this.rival.sim.boost, clamp(1 - d / 140, 0, 1) * 0.8, this.rival.sim.spec.engine.redline);
          if ('flight' in re) re.flight(this.rival.visual.flight);
        }
      }
    } else if (this.audio && this.attractCar && this.phase === 'attract') {
      const sim = this.attractCar.sim;
      const e = this.audio.engine('attract', sim.spec);
      const d = sim.position.distanceTo(this.camera.position);
      if ('distance' in e) e.distance(d);
      if ('motion' in e) e.motion(sim.speed, sim.yawRate);
      e.update(sim.rpm, sim.input.throttle, sim.boost, clamp(1 - d / 160, 0, 1) * 0.5, sim.spec.engine.redline);
    }
    // the rain as heard from the player's vehicle (its speed, a roof over it, what the drops land on); in the menus
    // from the camera, with no body under the rain
    if (this.audio && this.env?.preset.rain) {
      const sim = this.player?.sim;
      const at = sim ? sim.position : this.camera.position;
      const cover = this.scenery ? coverShare(this.scenery.covers, at.x, at.y + 1.2, at.z) : 0;
      this.audio.updateRain(sim && !this.paused ? sim.speed : 0, cover, sim ? rainBodyOf(kindOf(sim.spec)) : 'none');
    }
  }

  /** Exhaust puffs and backfires from the tailpipe (with a pop when the camera is close). */
  private emitExhaust(r: Racer, dt: number) {
    const sim = r.sim;
    const rpm = clamp(sim.rpm / sim.spec.engine.redline, 0, 1);
    const throttle = sim.gear === -1 ? 0.2 : sim.input.throttle;
    const bang = this.puff(r.visual, r.exhaust, sim.velocity, dt, throttle, rpm);
    if (bang && r.exhaust.pulse && this.phase === 'racing' && !r.finished) {
      const recorder = r === this.player ? this.recorder : this.rivalRecorder;
      recorder.backfire(this.raceClock(), r.exhaust.pulse);
    }
  }

  /** Puffs and backfires with one pop per engine. For a pose without engine
   * telemetry estimate the gas from motion. Replays carry their actual pops. */
  private puff(visual: CarVisual, state: ExhaustState, velocity: THREE.Vector3, dt: number,
               throttle?: number, rpm?: number, replay?: RecordedBackfire | null) {
    const { outlets } = visual.rig.anchors;
    if (!outlets.length || dt <= 0) return false;
    const speed = velocity.length();
    const accel = (speed - state.speed) / dt;
    state.speed = speed;
    throttle ??= accel > 0.4 ? 1 : accel > -1 ? 0.3 : 0;
    rpm ??= clamp(0.3 + speed / 70, 0.3, 1);
    visual.shell.updateWorldMatrix(true, false);
    const bang = this.exhaust.emit(state, outlets, visual.shell.matrixWorld, velocity, throttle, rpm, visual.spec.engine.turbo, dt, replay);
    if (bang && this.audio) {
      _tip.copy(outlets[0].position).applyMatrix4(visual.shell.matrixWorld);
      const d = _tip.distanceTo(this.camera.position);
      const gain = clamp(1 - d / 60, 0, 1);
      if (gain > 0.05) this.audio.backfire(0.25 + 0.55 * gain);
    }
    return bang;
  }

  private breakTyreFx(first: number) {
    for (let i = first; i < first + 4; i++) {
      this.smoke.break(i);
      this.skids.break(i);
    }
  }

  /** Cinematic replay of a finished race from the recorded ghost data. */
  startReplay(result: RaceResult) {
    const entries: [CarId, GhostData, string | undefined][] = [[result.carId, result.ghost, result.color]];
    if (result.rivalGhost && result.rivalCarId) entries.push([result.rivalCarId, result.rivalGhost, result.rivalColor]);
    if (!this.needs(entries.map(([carId, , paint]) => ({ carId, color: offeredPaint(carId, paint) })), () => this.startReplay(result))) return;
    this.clearRace();
    const cars = entries.map(([carId, data, raced]) => {
      // (in the paints they raced in: a colour the vehicle offers, else its default)
      const color = offeredPaint(carId, raced);
      const spec = jetForLivery(specForLivery(CAR_SPECS[carId], color), color);
      const visual = new CarVisual(spec, {
        driven: true,
        headlights: true,
        shadows: this.quality.shadows,
        rideHeight: (spec.clearance ?? 0.16) + spec.size.height / 2,
        bodyColor: color,
      });
      visual.setHeadlights(this.env.preset.lampsOn > 0.5 ? 1 : 0.6);
      this.root.add(visual.root);
      return { player: new GhostPlayer(data), visual, wheelRot: 0, last: new THREE.Vector3(), exhaust: newExhaustState(), tyres: new TyrePose() };
    });
    this.replay = { cars, t: 0, duration: cars[0].player.duration, proj: { index: -1, s: 0, lateral: 0, height: 0 } };
    this.cinematic.reset();
    this.setPhase('replay');
  }

  private updateReplay(dt: number) {
    const rp = this.replay!;
    rp.t += dt;
    if (rp.t > rp.duration + 1.5) {
      rp.t = 0;
      rp.proj.index = -1;
      this.exhaust.clear();
      this.smoke.clear();
      this.skids.clear();
      for (const c of rp.cars) {
        c.last.set(0, 0, 0);
        c.exhaust = newExhaustState();
      }
      this.cinematic.reset();
    }
    rp.cars.forEach((c, i) => {
      const pose = c.player.pose(rp.t, _v, _q, _replayRide, dt > 0 ? c.tyres : undefined);
      const moved = c.last.lengthSq() > 0 ? _v.distanceTo(c.last) : 0;
      if (moved > 0 && dt > 0) _replayVelocity.subVectors(_v, c.last).divideScalar(dt);
      else _replayVelocity.set(0, 0, 0);
      if (moved < 5) c.wheelRot += (pose.reversing ? -moved : moved) / c.visual.spec.wheelRadius;
      c.last.copy(_v);
      c.visual.rig.train?.replayOnTrack(this.track, c.player.data, rp.t);
      c.visual.syncFromPose({
        position: _v, quaternion: _q, steer: pose.steer, braking: pose.braking, reversing: pose.reversing,
        ride: pose.ride, wheelRotations: pose.ride ? undefined : [c.wheelRot, c.wheelRot, c.wheelRot, c.wheelRot],
      }, dt);
      if (dt > 0) {
        if (!pose.tyres || pose.tyres.startsRun) this.breakTyreFx(i * 4);
        if (pose.tyres && rp.t > 0) tyreTrails(pose.tyres, c.visual, this.env.preset.rain, dt, this.smoke, this.skids, i * 4);
      }
      // (a jump back to the start when the replay loops is no speed)
      if (dt > 0 && moved < 5) {
        c.exhaust.time = rp.t;
        this.puff(c.visual, c.exhaust, _replayVelocity, dt, undefined, undefined, c.player.backfireAt(rp.t));
      }
      if (i === 0) {
        const p = c.visual.root.position;
        rp.proj = this.track.project(p.x, p.y, p.z, rp.proj.index, rp.proj);
      }
    });
    if (!this.photo) this.cinematicCamera(dt, rp.cars[0].visual, rp.proj.s);
  }

  /**
   * The take-off is watched from the lake: a camera standing beside the path where the aircraft leaves the ground,
   * a man's height up, that turns with it and closes in as it climbs away (the chase camera would hang behind a
   * tail going up at 30°, looking at the sky).
   */
  private departureCamera(dt: number, r: Racer) {
    const d = r.departure!;
    const cam = this.camera;
    const at = r.visual.root.position;
    const creature = !!r.sim.spec.creature;
    if (!this.departEye) {
      const f = r.sim.forward;
      const ahead = creature ? clamp(d.speed * 1.6, 85, 360) : clamp(d.speed * 3, 240, 800);
      const side = creature ? 16 : 42;
      const eye = (this.departEye = new THREE.Vector3(at.x + f.x * ahead - f.z * side, 0, at.z + f.z * ahead + f.x * side));
      eye.y = this.terrain.heightAt(eye.x, eye.z) + 1.8;
      this.departAim.copy(at);
    }
    this.departAim.lerp(at, 1 - Math.exp(-dt * 30));
    cam.position.copy(this.departEye);
    cam.lookAt(this.departAim.x, this.departAim.y + (creature ? 0.6 : 1.5), this.departAim.z);
    // the results card stands in the middle of the screen: the aircraft climbs through the free upper part of the
    // picture, a seventh of its height from the top (the card's title begins at three tenths). An online battle's
    // results stand in the upper half (an eighth to under a half): there it climbs through the lower part, seven
    // tenths down, the sky all around it
    cam.rotateX(((this.config?.online ? 0.2 : creature ? -0.40 : -0.36) * cam.fov * Math.PI) / 180);
    // a long lens as it goes away: keeps the aircraft (or giant cockroach) a clear subject as it climbs
    const half = creature ? 8.2 : 20;
    const fov = clamp((2 * Math.atan(half / Math.max(cam.position.distanceTo(at), 1)) * 180) / Math.PI, 0.9, 58);
    cam.fov = damp(cam.fov, fov, 3.5, dt);
    cam.updateProjectionMatrix();
  }
  private departEye: THREE.Vector3 | null = null;
  private departAim = new THREE.Vector3();

  get replayTime() {
    return this.replay?.t ?? 0;
  }

  /**
   * Probe: stand at `s` metres along the road, `side` metres to the left of its middle and `up` above it, and look
   * at the place given the same way (`null`: the game's own camera again).
   */
  lookFrom(from: [number, number, number] | null, at: [number, number, number] = [0, 0, 0]) {
    if (!from || !this.track) return void (this.spy = null);
    const place = ([s, side, up]: [number, number, number]) => {
      const p = this.track!.pointAt(s, side, new THREE.Vector3());
      p.y += up;
      return p;
    };
    this.spy = { from: place(from), at: place(at) };
  }

  private cinematicCamera(dt: number, visual: CarVisual, trackS: number) {
    const menu = this.phase === 'attract' && this.menuShot === 'sky';
    const cut = this.cinematic.follow(this.camera, this.track, this.terrain, this.scenery.roofs,
      visual.root.position, trackS, visual.spec, dt, this.time, menu, visual.rig.train?.cars[0] ?? visual.root);
    if (cut) motionCut();
  }

  /** Drag the garage camera around the car (pixels); it stays where it is left until the garage reopens. */
  orbitGarage(dx: number, dy: number) {
    const o = (this.garageOrbit ??= this.orbitFromSwing());
    o.yaw -= dx * 0.008;
    o.pitch = clamp(o.pitch + dy * 0.005, 0.02, 1.2);
  }

  /** Wheel zoom of the garage camera: factor on the distance. */
  zoomGarage(factor: number) {
    const o = (this.garageOrbit ??= this.orbitFromSwing());
    o.dist = clamp(o.dist * factor, 5.5 * this.garageScale, 13 * this.garageScale);
  }

  /** The dragged camera starts where the automatic swing is. */
  private orbitFromSwing() {
    const pitch = Math.atan2(this.garageLift - 0.6, 8.6);
    return { yaw: this.garageSwingYaw(), pitch, dist: (8.6 * this.garageScale) / Math.cos(pitch) };
  }

  /**
   * The automatic swing's yaw off `garageViewYaw` now (rad): a line-up's own; the car select's within the part of
   * the swing its framing keeps to (`Framing.swing`: something by the road stands in the rest).
   */
  private garageSwingYaw() {
    const s = Math.sin(this.garageAngle);
    if (this.lobby) return s * LINEUP_VIEW.swing;
    const part = this.garageFit.swing;
    return (part ? part[0] + ((s + 1) / 2) * (part[1] - part[0]) : s) * 0.75;
  }

  /**
   * The framing the garage camera works with, made again when the picker's framing, the vehicle or the screen's shape
   * has changed (`camera/garageFit.ts`): the picker's own while the vehicle stands inside the free part of the
   * screen at every point of the swing; else stepped back and aimed anew. A camera that has to step back further
   * than the picker asked takes a side of the road that allows it, if one does (`garageSide`).
   */
  private fitGarage() {
    const frame = this.garageFraming, car = this.garageCar;
    this.garageFitFor = { frame, car, aspect: this.camera.aspect };
    const free = frame.free;
    if (this.lobby || !car || !free) {
      // (the line-up's camera has its place before the start gantry: a narrow free part gets a wider lens instead)
      const stand = this.lobby ? this.lobbyView.stand : 1;
      this.garageFit = this.lobby ? { ...frame, stand, zoom: Math.min(frame.zoom, 2.4 * stand) } : frame;
      return;
    }
    // (what has to stand in the free part of the screen: a train is framed on its leading car)
    this.garageHull ??= vehicleHull((car.spec.train && car.root.getObjectByName('car0')) || car.root);
    const was = this.garageViewYaw;
    const fit = (swing?: readonly [number, number], stand?: number) => fitFraming(frame, free, this.camera.aspect, (f) => this.garageExtent(f, swing, stand), GARAGE_FIT_MAX);
    // The side of the road and the part of the swing from which the vehicle is seen whole at the distance it needs
    // (11-20): the bank lets the camera stand there, the land leaves the line of sight open, and nothing by the road
    // hides more than HIDDEN_OK of it (a stepped-back camera stood with the guardrail across the wheels, 天狼's name
    // board over the cockroach). Prefer a clear side view to a longer swing down the road. If neither works
    // use the original direction as the bank allows, with a wider lens covering any lost distance.
    const sides = this.garageSides(this.garageFocus, this.garageSpot);
    // A train frames car0. Looking down the road from behind would put the rest of the train in front of it.
    if (car.spec.train) sides.pop();
    const fullFits = new Map<number, Framing>();
    let best: { yaw: number; made: Framing; width: number } | null = null;
    let need = Infinity;
    for (let i = 0; i < sides.length; i++) {
      // Even a 21° sweep from the side shows more of the vehicle than looking straight down the road.
      if (i === 2 && best) break;
      const yaw = sides[i];
      this.garageViewYaw = yaw;
      const made = fit();
      fullFits.set(yaw, made);
      need = Math.min(need, made.zoom);
      const minWidth = best ? best.width + 1e-6 : i < 2 ? CLEAR_SWING / 2 : CLEAR_SWING;
      let partZ = made.zoom;
      let part = this.garageClearPart(partZ, minWidth);
      if (part && part[0] <= -1 && part[1] >= 1) {
        best = { yaw, made, width: 2 };
        break;
      }
      // A cutting may be just inside the normal orbit. Stand in front of it for a valley
      // background. A tablet can use more vertical field of view for the same horizontal angle.
      if (i === 0 && !this.garageOrbit && this.garageScale <= 1 && this.course.style === 'touge') {
        const limit = Math.max(1.67, Math.min(2, 2.9 / this.camera.aspect));
        const stand = 6.9 / (8.6 * this.garageScale);
        if (made.zoom > stand && made.zoom <= limit * stand && this.garageClearPart(stand, 2)) {
          const near = fit(undefined, stand);
          if (near.zoom >= stand && near.zoom <= limit * stand) {
            this.garageFit = { ...near, stand };
            return;
          }
        }
        // At the front quarter a little more distance still keeps the eye within the same
        // 6.9 m of road width. Keep this arc only if every one of its probes was clear.
        const side = 7.4 / (8.6 * this.garageScale);
        if (made.zoom > side && frame.zoom <= limit * side && this.garageScale === 1) {
          const range = this.garageClearPart(side, CLEAR_SWING / 2);
          const arc: [number, number] = Math.sin(sides[2] - yaw) < 0 ? [-1, -0.5] : [0.5, 1];
          if (range && range[0] <= arc[0] && range[1] >= arc[1]) {
            const near = fit(arc, side);
            if (near.zoom >= side && near.zoom <= limit * side) {
              this.garageFit = { ...near, stand: side, swing: arc };
              return;
            }
          }
        }
      }
      // (a side from which the whole swing could not be framed stepped back further than the vehicle needs: from
      // there the bank cuts its clear part short too; looked for again at the distance it needed elsewhere)
      if ((!part || part[1] - part[0] < minWidth - 1e-9) && made.zoom > need + 1e-9) {
        partZ = need;
        part = this.garageClearPart(partZ, minWidth);
      }
      // (a smaller part may let the camera nearer: looked at again from there)
      for (let round = 0; part && part[1] - part[0] >= minWidth - 1e-9 && round < 3; round++) {
        const kept: Framing = { ...fit(part), swing: part };
        if (Math.abs(kept.zoom - partZ) < 1e-9) {
          if (!best || part[1] - part[0] > best.width + 1e-9) best = { yaw, made: kept, width: part[1] - part[0] };
          break;
        }
        partZ = kept.zoom;
        const again = this.garageClearPart(partZ, minWidth);
        if (again && again[0] <= part[0] + 1e-9 && again[1] >= part[1] - 1e-9) {
          if (!best || part[1] - part[0] > best.width + 1e-9) best = { yaw, made: kept, width: part[1] - part[0] };
          break;
        }
        part = again;
      }
    }
    let made: Framing;
    if (best) {
      this.garageViewYaw = best.yaw;
      made = best.made;
    } else {
      this.garageViewYaw = was;
      made = fullFits.get(was) ?? fit();
      const further = this.garageSide(this.garageFocus, this.garageSpot, 0, this.garageScale, { reach: made.zoom, keep: was });
      if (further !== was) {
        this.garageViewYaw = further;
        made = fullFits.get(further) ?? fit();
      }
    }
    // (a camera the player has dragged stays where they put it)
    if (this.garageOrbit) this.garageOrbit.yaw += was - this.garageViewYaw;
    this.garageFit = made;
  }

  /**
   * The widest part of the swing (of −1…1, looked at in CLEAR_SAMPLES points, at least `minWidth` wide) from which
   * the garage camera, with the factor `z` on its distance, sees the vehicle whole: the bank does not step it in, the
   * land does not cross the line of sight, nothing by the road hides more than HIDDEN_OK of it; null where no such
   * part is.
   */
  private garageClearPart(z: number, minWidth = CLEAR_SWING) {
    const hull = this.garageHull;
    if (!hull) return null;
    const car = this.garageFocus, k = this.garageScale;
    if (this.city) return clearSwing(CLEAR_SAMPLES, (s) => this.garageEye(this.garageViewYaw + s * 0.75, z, _fitEye) >= z - 1e-9 && this.houseFree(_fitEye, car, k), minWidth);
    const want = 8.6 * k * z + 10;
    if (
      this.scenery &&
      (!this.garageOccluders || this.garageOccludersScenery !== this.scenery.group || this.garageOccludersAt.distanceTo(car) + want > this.garageOccludersWithin)
    ) {
      const area = new THREE.Sphere(car.clone(), 8.6 * k * Math.min(GARAGE_FIT_MAX, Math.max(z * 1.15, z + 0.5)) + 10);
      // Keep the other parking spot in the same cache. Rebuilding the summit on every
      // switch from a car to a train and back cost more than fitting the vehicle.
      if (this.garageOccludersScenery === this.scenery.group && this.course.style === 'touge') {
        area.union(new THREE.Sphere(this.garageOccludersAt, this.garageOccludersWithin));
        area.radius += 0.01; // allow for round-off at the farthest eye
      }
      this.garageOccluders = roadsideOccluders(this.scenery.group, area.center, area.radius, (o) => NOT_OCCLUDING.has(o.name));
      this.garageOccludersScenery = this.scenery.group;
      this.garageOccludersAt.copy(area.center);
      this.garageOccludersWithin = area.radius;
    }
    // pass 1 (cheap): bank and terrain sight line for every sample; drop runs already narrower than `minWidth`
    const target = car.y + 0.6 * k;
    const step = 2 / (CLEAR_SAMPLES - 1);
    const needSpan = minWidth > 0 ? Math.max(0, Math.ceil((minWidth - 1e-9) / step)) : 0;
    // A very low strip above the picker card leaves little room for the two ends of a
    // long coach to rise and fall in perspective. Keep the broadside arc next to the list.
    const free = this.garageFraming.free;
    const broadside = free?.right === 1 && free.top - free.bottom < 0.5 && this.garageCar?.spec.train && this.course.style === 'touge';
    const eye = _fitEye;
    for (let i = 0; i < CLEAR_SAMPLES; i++) {
      const s = -1 + (2 * i) / (CLEAR_SAMPLES - 1);
      if (broadside && (s < -CLEAR_SWING / 2 || s > 0)) {
        _clearPass1[i] = 0;
        continue;
      }
      let ok = this.garageEye(this.garageViewYaw + s * 0.75, z, eye) >= z - 1e-9;
      if (ok) {
        const ex = eye.x, ey = eye.y, ez = eye.z, dx = car.x - ex, dy = target - ey, dz = car.z - ez;
        if (
          this.garageGround(ex + dx * 0.35, ez + dz * 0.35) > ey + dy * 0.35 ||
          this.garageGround(ex + dx * 0.55, ez + dz * 0.55) > ey + dy * 0.55 ||
          this.garageGround(ex + dx * 0.75, ez + dz * 0.75) > ey + dy * 0.75 ||
          this.garageGround(ex + dx * 0.9, ez + dz * 0.9) > ey + dy * 0.9
        ) ok = false;
      }
      _clearPass1[i] = ok ? 1 : 0;
      _clearEyes[3 * i] = eye.x;
      _clearEyes[3 * i + 1] = eye.y;
      _clearEyes[3 * i + 2] = eye.z;
    }
    let hasRun = false, runStart = -1;
    for (let i = 0; i <= CLEAR_SAMPLES; i++) {
      const ok = i < CLEAR_SAMPLES && _clearPass1[i] === 1;
      if (ok && runStart < 0) runStart = i;
      if (!ok && runStart >= 0) {
        if (i - 1 - runStart < needSpan) {
          for (let j = runStart; j < i; j++) _clearPass1[j] = 0;
        } else hasRun = true;
        runStart = -1;
      }
    }
    if (!hasRun) return null;
    const occ = this.garageOccluders ?? [];
    return clearSwing(
      CLEAR_SAMPLES,
      (s) => {
        const idx = Math.round(((s + 1) * (CLEAR_SAMPLES - 1)) / 2);
        if (!_clearPass1[idx]) return false;
        if (!occ.length) return true;
        eye.set(_clearEyes[3 * idx], _clearEyes[3 * idx + 1], _clearEyes[3 * idx + 2]);
        return hiddenShare(eye, hull, occ, 4, HIDDEN_OK) <= HIDDEN_OK;
      },
      minWidth,
    );
  }

  /**
   * Where the undragged garage camera stands at yaw `a` with the factor `z` on its distance, as `garageCamera` puts it
   * (the bank rule's steps in, then above the ground): into `out`; returns the factor it could keep.
   */
  private garageEye(a: number, z: number, out: THREE.Vector3) {
    const car = this.garageFocus, k = this.garageScale;
    let zoom = z;
    for (;;) {
      const dist = 8.6 * k * zoom;
      out.set(car.x + Math.sin(a) * dist, car.y + this.garageLift * k * zoom, car.z + Math.cos(a) * dist);
      if (zoom <= 1 || this.garageGround(out.x, out.z) + 1.4 <= out.y + 0.12 * dist) break;
      zoom = Math.max(1, zoom - 0.1);
    }
    out.y = Math.max(out.y, this.garageGround(out.x, out.z) + 1.4);
    return zoom;
  }

  /**
   * The garage's vehicle on the screen (NDC) over the camera's swing (or the part `swing` of it), framed so, as
   * `garageCamera` stands undragged: where the bank steps it in, with a view as much wider.
   */
  private garageExtent(fit: Framing, swing?: readonly [number, number], stand?: number): ScreenBox {
    const hull = this.garageHull!, car = this.garageFocus, k = this.garageScale, cam = _fitCam;
    let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity;
    const reach = k * fit.zoom;
    const len = hull.length;
    for (const s of swingSamples(swing)) {
      const a = this.garageViewYaw + s * 0.75;
      const lens = fit.zoom / this.garageEye(a, stand ?? fit.zoom, cam.position);
      const fov = lens === 1 ? 38 : (360 / Math.PI) * Math.atan(Math.tan((19 * Math.PI) / 180) * lens);
      if (cam.aspect !== this.camera.aspect || cam.fov !== fov) {
        cam.aspect = this.camera.aspect;
        cam.fov = fov;
        cam.updateProjectionMatrix();
      }
      cam.lookAt(car.x + Math.cos(a) * fit.right * reach, car.y + 0.6 * k + fit.up * reach, car.z - Math.sin(a) * fit.right * reach);
      cam.updateMatrixWorld();
      const me = _fitVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
      const m0 = me[0], m4 = me[4], m8 = me[8], m12 = me[12];
      const m1 = me[1], m5 = me[5], m9 = me[9], m13 = me[13];
      const m3 = me[3], m7 = me[7], m11 = me[11], m15 = me[15];
      for (let i = 0; i < len; i += 3) {
        const x = hull[i], y = hull[i + 1], z = hull[i + 2];
        const invW = 1 / (m3 * x + m7 * y + m11 * z + m15);
        const sx = (m0 * x + m4 * y + m8 * z + m12) * invW;
        const sy = (m1 * x + m5 * y + m9 * z + m13) * invW;
        if (sx < left) left = sx;
        if (sx > right) right = sx;
        if (sy > top) top = sy;
        if (sy < bottom) bottom = sy;
      }
    }
    return { left, right, top, bottom };
  }

  private garageCamera(dt: number) {
    if (this.lobby) {
      // the line-up grows, shrinks and moves with the room: the framing glides after it (a dragged camera keeps its
      // angle and its share of the distance)
      const f = 1 - Math.exp(-dt * 3);
      const was = this.garageScale;
      this.garageFocus.lerp(this.lobbyView.focus, f);
      this.garageScale += (this.lobbyView.scale - this.garageScale) * f;
      if (this.garageOrbit) this.garageOrbit.dist *= this.garageScale / was;
    }
    const car = this.garageFocus;
    const o = this.garageOrbit;
    // swing slowly from the uphill side; the car sits left of centre beside the UI card
    this.garageAngle += dt * 0.2;
    const cam = this.camera;
    const k = this.garageScale;
    const fitFor = this.garageFitFor;
    // During a model load the picker can already have the next vehicle's layout. Avoid fitting the outgoing
    // car to it and making two cuts for one selection.
    const changed = fitFor.frame !== this.garageFraming && !(this.garageFraming.free && this.garageCar && this.garageLoading);
    const newView = changed || fitFor.car !== this.garageCar || fitFor.aspect !== cam.aspect;
    if (newView) this.fitGarage();
    // The previous vehicle may be much smaller or on the opposite side. Start a new automatic view
    // at its fitted position. Keep the player's orbit and the lobby glide.
    const automatic = this.garageFraming.free && !o && !this.lobby;
    const cut = newView && (automatic || o?.moved);
    if (o?.moved) o.moved = false;
    const frame = this.garageFit;
    const a = this.garageViewYaw + (o ? o.yaw : this.garageSwingYaw());
    let zoom = frame.stand ?? frame.zoom;
    let dist = 0;
    for (;;) {
      dist = (o ? o.dist : 8.6 * k) * zoom;
      const flat = o ? Math.cos(o.pitch) * dist : dist;
      _v.set(car.x + Math.sin(a) * flat, car.y + (o ? 0.6 * k + Math.sin(o.pitch) * dist : this.garageLift * k * zoom), car.z + Math.cos(a) * flat);
      // stepping back further than the standard spot (the car select) must not carry the camera up a bank, from
      // where it would look down on the roof (the ground clamp below may lift it a little, some 7° more of a
      // downward look): it stays as much nearer as it has to
      if (zoom <= 1 || this.garageGround(_v.x, _v.z) + 1.4 <= _v.y + 0.12 * dist) break;
      zoom = Math.max(1, zoom - 0.1);
    }
    // no tree between the camera and what it shows, wherever it swings or is dragged: a clearing as wide as the
    // camera stands off, and a tree's crown more (the trees keep 10.5 m from the road: a car's view loses none)
    clearing.value.set(car.x, car.z, Math.hypot(_v.x - car.x, _v.z - car.z) + 5);
    // (in the town: before the houses, wherever it is dragged)
    if (this.city) {
      const over = _houseFrom.set(car.x, car.y + 0.9 * k, car.z), open = openWay(this.physics.world, over, _v);
      if (open < 1) _v.lerpVectors(over, _v, open);
    }
    // steep cuttings (ridge courses) would swallow the camera: keep it, and its glide in, above ground
    _v.y = Math.max(_v.y, this.garageGround(_v.x, _v.z) + 1.4);
    cam.position.lerp(_v, cut ? 1 : 1 - Math.exp(-dt * (o ? 14 : 3)));
    cam.position.y = Math.max(cam.position.y, this.garageGround(cam.position.x, cam.position.z) + 1.2);
    // where the bank rule stepped the camera in, a wider view gives the vehicle back the size the framing asked for
    // (the two vehicle screens, whose framing is fitted; its side and part of the swing are chosen so that the bank
    // seldom has to: `fitGarage`)
    const lens = frame !== this.garageFraming ? frame.zoom / zoom : 1;
    this.garageLens = cut || Math.abs(this.garageLens - lens) < 1e-4 ? lens : damp(this.garageLens, lens, 3, dt);
    // aim beside the car (to the camera's right by default, so the car is framed in the left part of the screen)
    const reach = (dist / 8.6) * this.garageLens;
    // The eye lags the swing. Aim across the actual view so the fitted margins don't drift on a short screen.
    const yaw = automatic ? Math.atan2(cam.position.x - car.x, cam.position.z - car.z) : a;
    _f.set(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(frame.right * reach);
    cam.lookAt(car.x + _f.x, car.y + 0.6 * k + frame.up * reach, car.z + _f.z);
    const fov = this.garageLens === 1 ? 38 : (360 / Math.PI) * Math.atan(Math.tan((19 * Math.PI) / 180) * this.garageLens);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = cut ? fov : damp(cam.fov, fov, 3, dt);
      cam.updateProjectionMatrix();
    }
  }

  setGarageColor(color: string) {
    // (another vehicle is on its way in: it comes in this paint)
    const pending = [this.garageNext, this.garageBuild].find((g) => g?.ask === this.asked);
    if (pending) {
      // (asked for in this paint already: the picker sends the paint of a newly highlighted vehicle after it)
      if (pending.color === color) return;
      if (pending === this.garageNext && vehicleModelKey(pending.carId, pending.color) === vehicleModelKey(pending.carId, color)) pending.color = color;
      else this.showGarage(pending.carId, color);
      return;
    }
    const car = this.garageCar;
    if (!car) return;
    const id = car.spec.id;
    if (vehicleModelKey(id, color) !== vehicleModelKey(id, car.color)) {
      this.showGarage(id, color);
      return;
    }
    if (car.color !== color) motionCut();
    car.setColor(color);
    this.emit({ type: 'garage', carId: id, color });
  }

  /** tyre grip of this course's surface in the current weather */
  get roadGrip() {
    return this.weatherGrip * this.course.surface.grip;
  }

  get currentConfig() {
    return this.config;
  }

  get playerSim() {
    return this.player?.sim ?? null;
  }

  /** the vehicle the player has under their hands, in a race or in the free mode (null: none) */
  get driven(): CarId | null {
    return this.player?.sim.spec.id ?? null;
  }

  /**
   * Compiles every material of the scene for the current lights, in parallel where the browser can. The scene is
   * drawn into the post-processing chain's offscreen buffer (half-float colour, depth): pipelines are compiled per
   * target format, so against a stand-in target of that format, or the work is wasted.
   */
  private precompile(loading = false) {
    if (!loading || !this.env) return this.precompileScene(loading);
    // (behind the loading screen: with what only another time of day or another street shows)
    const { env, city } = this;
    env.holdParts(true), city?.holdParts(true);
    return this.precompileScene(true).finally(() => (env.holdParts(false), city?.holdParts(false)));
  }

  private precompileScene(loading: boolean) {
    if (this.compileScene) return this.compileScene(loading).catch(() => undefined);
    const r = this.renderer, prev = r.getRenderTarget();
    this.compileTarget ??= new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1) });
    r.setRenderTarget(this.compileTarget);
    const done = r.compileAsync(this.scene, this.camera);
    r.setRenderTarget(prev);
    return done.catch(() => undefined);
  }

  dispose() {
    this.stopModelWait?.();
    this.clearRace();
    this.compileTarget?.dispose();
    this.input.dispose();
    this.physics?.dispose();
    this.scene.remove(this.root);
  }
}
