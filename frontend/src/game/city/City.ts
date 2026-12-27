import { BOARDS } from './boardLook';
import * as THREE from 'three';
import type { ComputeNode } from 'three/webgpu';
import { RELEASED } from '../release';
import type { LightRig } from '../render/LightRig';
import type { SceneryResult } from '../render/TrackScenery';
import type { Landform } from '../track/landforms';
import type { TerrainData } from '../track/terrain';
import type { Track } from '../track/Track';
import { FRONTS, cityLight } from '../render/cityLight';
import { NEAR } from '../render/nearLight';
import { METERING } from '../render/Environment';
import { FIELD_LAMPS, LAMP_BEAM, LAMP_CANDELA, TOWN_LAMPS } from '../render/lampField';
import { setMetering } from '../render/meter';
import { probing, reflects } from '../render/reflectionProbe';
import type { GameRenderer } from '../render/RenderHost';
import { townLight, townReading } from '../render/townLight';
import { SurfaceArray } from '../render/surfaceArray';
import { vegetationFrame, type VegetationQuality } from '../render/vegetation';
import { volume } from '../render/volumetricLights';
import { wireMaterial } from '../render/wireMaterial';
import { CityLight } from './CityLight';
import { CityPhysics } from './CityPhysics';
import { CityStream, LOW, type Reach } from './CityStream';
import { FACADE, facadeMaterial } from './facade';
import { FarView, decodeFar, farHeight, type FarField } from './far';
import { decodeRoads, FORMAT, OTHER_FORMAT, type CityIndex, type Roads } from './format';
import { A_FRAME, CityLamps } from './lamps';
import { WIRE } from './mesh';
import { People } from './people/People';
import { NearnessMap } from './NearnessMap';
import { cityPictures, type CityPictures } from './pictures';
import { CitySight, imageAt } from './sight';
import { SignalLamps } from './SignalLamps';
import { FLOORS } from './streetFloor';
import { RoomsView } from './rooms/RoomsView';
import { ReliefView } from './relief/ReliefView';
import type { ReliefFiles } from './relief/files';
import { SHEEN, farGroundMaterial, groundMaterial, solidMaterial } from './surfaces';
import { Things } from './things/Things';
import type { ThingFiles } from './things/shapes';
import { lifeOf } from './towns';
import { TownLight } from './TownLight';
import { TownLife } from './traffic/TownLife';
import { CityTrees } from './trees';
import { RedLamps } from './RedLampsView';
import { Visions } from './Visions';
import { landmarksOf } from './landmarks';
import { loadWalls, type WallSet, WALL_SIZE } from './wallSet';

/** what is loaded once for the whole city */
export interface CityFiles {
  base: string;
  index: CityIndex & { stamp: string };
  far: FarField;
  /** null for a pack made without its streets */
  roads: Roads | null;
  pictures: CityPictures;
  /** what its walls are clad with (`wallSet.ts`): its own, given back with it; none: paint */
  walls?: WallSet;
  /** the photographed floors (`streetFloor.ts`); none: the ground is laid plainly */
  floors?: SurfaceArray | null;
  /** drawn by WebGPU, where one call draws many pieces of one shape's list */
  webgpu?: boolean;
}

async function unzip(res: Response): Promise<Uint8Array> {
  if (!res.ok) throw new Error(`${res.url}: ${res.status}`);
  const b = new Uint8Array(await res.arrayBuffer());
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** `p`, or an end at once when it is called off, however long `p` itself still takes */
export const orOff = <T>(p: Promise<T>, off?: AbortSignal): Promise<T> => (off ? Promise.race([p, new Promise<never>((_, no) => (off.aborted ? no(off.reason) : off.addEventListener('abort', () => no(off.reason), { once: true })))]) : p);

/** `detail` (`surfaceDetail`): how fine the pictures of signs and rooms and the photographed surfaces of houses and ground are; `off` calls the downloads off */
export async function openCity(renderer: GameRenderer, base: string, detail = 2, off?: AbortSignal): Promise<CityFiles> {
  const drawn = cityPictures(renderer, detail), clad = loadWalls(renderer, WALL_SIZE[detail], off);
  clad.catch(() => {});
  // (without the photographs the ground is laid plainly)
  const pictured = detail > 1 ? SurfaceArray.load(renderer, 'floors', detail > 2 ? 1024 : 512, FLOORS, off).catch((e) => (off?.aborted || console.warn(`the town's floors: ${e}`), null)) : null;
  const res = await fetch(`${base}/index.json`, { cache: 'no-cache', signal: off });
  if (!res.ok) throw new Error(`${res.url}: ${res.status}`);
  const index = (await res.json()) as CityFiles['index'], v = `?v=${index.stamp}`;
  if (index.format !== FORMAT) throw new Error(OTHER_FORMAT);
  const [pictures, far, roads] = await Promise.all([
    drawn,
    fetch(`${base}/far.bin${v}`, { signal: off }).then(unzip).then(decodeFar),
    // (null only where there is no such file. A request that failed stops the loading: without its streets a town has no
    // map, no way to anywhere, no signals, traffic or battles, and nobody would say so)
    fetch(`${base}/roads.bin${v}`, { signal: off }).then((r) => (r.status === 404 || (r.ok && r.headers.get('content-type')?.includes('text/html')) ? null : unzip(r).then(decodeRoads))),
  ]);
  return { base, index, far, roads, pictures, walls: await clad, floors: await pictured, webgpu: (renderer.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend === true };
}

export interface CityQuality {
  /** 1 … 3 (`surfaceDetail`) */
  detail: number;
  shadows: boolean;
  reach: Reach;
  vegetation: VegetationQuality;
  /** the small loose things of the streets (`things/`); none: the streets stay bare */
  things?: ThingFiles | null;
  /** what sticks out of the houses as parts of their own (`relief/`), and who runs the passes that choose them; none: plain boxes in the walls' meshes */
  relief?: { files: ReliefFiles; run: (passes: ComputeNode[]) => void } | null;
}

/** a street lamp's light at full level beside one of a course (`street.ts` `POWER`, the middle of them) */
const STREET_LAMP = 0.2;
/**
 * the tunnels' lamps by day, beside their light by night: an eye or a film set for a street in the sun sees next to nothing of
 * them. (0.6 until 12-26: the walls inside were brighter than the street outside, where every photograph shows a dim hall and
 * a white hole at its end.)
 */
const INDOOR = { lamps: 0.1 };
/**
 * By night with the finer light (quality ultra), where a pavement gets just what the fronts before it send: a shop's room and
 * a lit sign burn as bright beside the street lamps as they do. (A street lamp gives the road 10 to 20 lx, a shop its
 * pavement 100 to 300, and its lit room is a hundred times as bright as that road: on a photograph taken for the street the
 * fronts are over the top. Beside lamps as bright as the coarser light has them the road looked evenly lit; a street without
 * shops has them as they are: `lampLevel.ts`. `lamps`: what the lamps' field shines with, and so the most one of them can have
 * (its table has 255 steps). `round`: how much of it goes to all sides; the rest only down, in the pool under it: with all of it a
 * road was one even grey from kerb to kerb, where a photograph has pools and nearly black between them. `sends`: a pane is drawn less bright than it is, so that one sees into the shop,
 * and the pavement before it gets what the lamps in there really send: half as bright as the asphalt in a lamp's pool it had been, on photographs it is twice as bright.
 * `sign`, `signs`: a sign as it is drawn, and what it sends.
 * `sky`: how much of the night sky's light, as it is drawn, reaches the streets: a town's sky gives
 * them a hundredth of what its lamps do, and the dark corners are dark.)
 */
const TRUER = { shop: 2.4, sends: 1.7, sign: 2, signs: 1.35, lamps: 0.38, round: 0.4, sky: 0.2 };

/**
 * The city as the game's world: the ground under everything (`terrain`), what is drawn (`scenery`), what is driven on
 * (`physics`). Only what lies round the player exists; `update` keeps it that way.
 */
export class City {
  readonly stream: CityStream;
  readonly physics: CityPhysics;
  readonly terrain: TerrainData;
  readonly scenery: SceneryResult;
  readonly far: FarView;
  readonly lamps: CityLamps;
  readonly signals: SignalLamps;
  readonly light: CityLight;
  /** the finer light round the player (quality ultra on WebGPU) */
  readonly finer: TownLight | null;
  /** what each place of the ground is near to; null where the ground is laid plainly */
  readonly nearness: NearnessMap | null;
  /** null without the release switch `citytrees` */
  readonly trees: CityTrees | null;
  /** null at quality low, and without the release switch `citythings` */
  readonly things: Things | null;
  /** what sticks out of the houses, chosen and drawn by the graphics card; null below quality ultra and on WebGL 2 */
  readonly relief: ReliefView | null;
  /** the rooms behind the shop windows near the eye; null below quality ultra and on WebGL 2 */
  readonly rooms: RoomsView | null;
  readonly visions: Visions;
  /** on the high houses */
  readonly reds: RedLamps;
  /** the traffic */
  readonly life: TownLife;
  /** who walks there; null without the release switch `citypeople` */
  readonly people: People | null;
  private readonly materials: THREE.Material[];
  private readonly ahead = new THREE.Vector3();
  private readonly last = new THREE.Vector3(NaN, 0, 0);
  private readonly drift = new THREE.Vector3();
  private since = 0;
  /** the time of day the signals go by (ms since 1970): the free mode's players share the server's */
  clock: () => number = Date.now;
  /** live numbers for a probe */
  readonly tune = { light: cityLight, fronts: FRONTS, sheen: SHEEN, facade: FACADE, indoor: INDOOR, town: townLight, truer: TRUER, boards: BOARDS };
  /** told what keeps the rain off (the ceilings of the tunnels that are here) and which lamps it falls past, whenever that changes */
  onCovers: (covers: Float32Array, lamps: SceneryResult['lamps']) => void = () => {};
  private covered = '';

  constructor(readonly files: CityFiles, track: Track, landform: Landform, private readonly lights: LightRig, readonly quality: CityQuality) {
    const { index, far } = files, detail = Math.max(1, quality.detail), fine = detail >= 3, planted = RELEASED.citytrees, leaves = files.pictures.leaves;
    this.signals = new SignalLamps(files.roads?.controllers ?? []);
    files.walls?.upload();
    this.nearness = files.floors ? new NearnessMap() : null;
    files.floors?.upload();
    const { inside, ...drawn } = files.pictures;
    this.rooms = inside && fine ? new RoomsView(inside, drawn.rooms) : null;
    const M = {
      ground: groundMaterial(detail, planted, files.floors && this.nearness && { set: files.floors, near: this.nearness.texture }), walls: facadeMaterial({ near: true, ...drawn, inside: this.rooms, walls: files.walls, detail }), solids: solidMaterial({ leaves, planted, fine }),
      street: solidMaterial({ leaves, planted, fine, signals: this.signals.texture }), low: solidMaterial({ leaves, planted, signals: this.signals.texture, cut: true }),
      wires: wireMaterial({ unit: WIRE, near: [2.5, 7], far: [LOW * 0.75, LOW], twist: !!quality.relief }),
      farGround: farGroundMaterial(!!files.floors), farWalls: facadeMaterial({ near: false, walls: files.walls, detail }), farSolids: solidMaterial(),
    };
    this.materials = Object.values(M);
    this.stream = new CityStream(index, new URL(files.base, location.href).href, index.towns.map((t) => lifeOf(t.name)), M, quality.reach, quality.shadows, planted, !!quality.things, townReading(), !!files.floors, !!quality.relief);
    this.physics = new CityPhysics(track, this.stream);
    this.lamps = new CityLamps(this.stream, detail > 1 ? TOWN_LAMPS : FIELD_LAMPS);
    lights.farShade.leave();
    this.light = new CityLight(lights.atlas);
    this.finer = townReading() ? new TownLight((key) => this.stream.expected(key)) : null;
    this.lamps.reset();
    this.trees = planted ? new CityTrees(quality.vegetation, lights, quality.reach.near) : null;
    this.relief = quality.relief ? new ReliefView(quality.relief.files, { shadows: quality.shadows, run: quality.relief.run }) : null;
    this.things = quality.things ? new Things(quality.things, { ...quality, lamps: lights.lamps }) : null;
    this.stream.onNear = (t) => (this.physics.add(t), this.finer?.add(t), this.sight.add(t), this.trees?.add(t), this.things?.add(t), this.relief?.add(t), this.rooms?.add(t), this.life.gates?.add(t.key, t.x, t.z, t.data.gates), this.lamps.changed(), this.roofed());
    this.stream.onDrop = (t) => (this.physics.remove(t), this.finer?.drop(t), this.sight.remove(t), this.trees?.remove(t), this.things?.remove(t), this.relief?.remove(t.key), this.rooms?.remove(t.key), this.life.gates?.remove(t.key), this.lamps.changed(), this.light.drop(t), this.nearness?.drop(t), this.roofed());
    this.stream.onShade = (t) => (this.light.ground(t), this.finer?.shade(t));
    this.stream.onFar = (name, x, z, things) => this.trees?.addFar(name, x, z, things);
    this.stream.onFarDrop = (name) => this.trees?.removeFar(name);
    this.far = new FarView(far);

    const grid = { x0: far.x0, z0: far.z0, cell: far.step, nx: far.nx, nz: far.nz, heights: far.y };
    this.terrain = { near: grid, far: grid, landform, heightAt: (x, z) => this.heightAt(x, z), roadDistAt: () => 1e6 };

    this.life = new TownLife(files, this.physics, (x, z) => farHeight(far, x, z), quality, () => this.clock());
    this.people = RELEASED.citypeople ? new People(files, this.physics, (x, z) => farHeight(far, x, z), quality, this.life.crossings) : null;
    this.life.onParked = (stands) => this.things?.parked(stands);
    this.life.onPutDown = (v) => this.things?.shoves?.putDown(v);
    if (this.people && this.things) this.people.goRound(this.things);

    const group = new THREE.Group();
    group.name = 'city-world';
    group.add(this.stream.group, this.far.group, this.life.group);
    if (this.trees) group.add(this.trees.group);
    if (this.people) group.add(this.people.group);
    if (this.things) group.add(this.things.group);
    if (this.relief) group.add(this.relief.group);
    this.visions = new Visions(landmarksOf(files.base), files.pictures.visions);
    if (this.visions.mesh) group.add(this.visions.mesh);
    this.reds = new RedLamps(far);
    group.add(this.reds.sprite);
    // (in the reflections of the shown car the tiles come and go with the distance, `CityStream`; the skyline and the
    // great screens are one draw call each)
    group.userData.mirrorsItself = true;
    if (probing()) for (const part of [this.far.group, this.visions.mesh]) if (part) reflects(part);
    // (the game's own handles on a course's road and ground: nothing here is drawn with them)
    const plain = new THREE.MeshStandardMaterial();
    this.scenery = {
      group, lamps: this.lamps.list as SceneryResult['lamps'], roadMaterial: plain, terrainMaterial: plain, nightEmissive: [], covers: new Float32Array(0), roofs: [],
      shadeBodies: this.life.near, movingLamps: this.life.movingLamps, imageClear: this.imageClear,
      update: (time, eye, camera) => this.update(time, eye, camera),
    };
  }

  /** the land, whatever is built over or under it */
  private readonly landAt = (x: number, z: number) => this.stream.heightAt(x, z);
  /**
   * The ground at a place, as whoever looks sees it: on a bridge the bridge, in an underpass its road, and under the
   * earth beside one nothing that would lift a camera through the roof.
   */
  private heightAt(x: number, z: number) {
    const y = this.stream.heightAt(x, z) ?? farHeight(this.files.far, x, z), eye = this.last.y + 1.5, floor = this.physics.floorUnder(x, z, eye);
    if (y <= eye) return floor !== null && floor > y ? floor : y;
    return floor ?? (this.under ? this.last.y - 2 : y);
  }
  private readonly sight = new CitySight();
  /** the ground under the eye whose images are asked for, and where that eye is */
  private readonly stood = new THREE.Vector3(NaN, 0, 0);
  private floor = 0;
  private aloft = false;
  /**
   * How much of a lamp's image in the wet road the town leaves: nothing where a house, a bridge or a train stands
   * between the lamp and the place on the road its image lies on.
   */
  private readonly imageClear = (eye: THREE.Vector3, lamp: THREE.Vector3): number => {
    // (a lamp of the street is looked for every few frames, not all in the same one: a metre or two of a drive)
    let k = this.known.get(lamp);
    if (k && k.x === lamp.x && k.z === lamp.z && this.frame < k.until) return k.seen;
    if (!k) this.known.set(lamp, (k = { x: 0, z: 0, seen: 1, until: 0 }));
    (k.x = lamp.x), (k.z = lamp.z), (k.until = this.frame + 3 + (this.turn++ & 3));
    return (k.seen = this.sees(eye, lamp));
  };
  private readonly known = new WeakMap<THREE.Vector3, { x: number; z: number; seen: number; until: number }>();
  private frame = 0;
  private turn = 0;
  private sees(eye: THREE.Vector3, lamp: THREE.Vector3): number {
    if (!this.stood.equals(eye)) {
      this.stood.copy(eye);
      const land = this.physics.heightAt(eye.x, eye.z, eye.y), y = this.physics.surface(eye.x, eye.z, eye.y);
      (this.floor = y ?? eye.y - 1.2), (this.aloft = y !== null && !(Math.abs((land ?? NaN) - y) < 1));
    }
    // (a lamp lower than the road under the eye: down the hill its own street shows it, from a bridge nothing does)
    const at = imageAt(eye, lamp, this.floor);
    if (!at && this.aloft) return 0;
    const seen = this.sight.clear(at ?? eye, lamp);
    return seen > 0 && this.life.trains ? seen * this.life.trains.shade.clear(at ?? eye, lamp) : seen;
  }
  /** the eye is in a cut or a tunnel; in a tunnel */
  private under = false;
  private inside = false;
  /** a street lamp's light where the eye is, beside one of a course: what the vehicles' lamps are weighed by (`render/lampShare.ts`) */
  lampShare = STREET_LAMP;
  private share = STREET_LAMP;

  /** the ceilings of the tunnels that are here now */
  private roofed() {
    const near = [...this.stream.near.values()].filter((t) => t.data.roofs.length), key = near.map((t) => t.key).join(' ');
    if (key === this.covered) return;
    this.covered = key;
    const all: number[] = [];
    // (nine numbers each: four corners x, z, then the height)
    for (const { x, z, data: { roofs } } of near) roofs.forEach((v, i) => all.push(v + (i % 9 === 8 ? 0 : (i % 9) % 2 ? z : x)));
    this.scenery.covers = Float32Array.from(all);
    this.onCovers(this.scenery.covers, this.scenery.lamps);
  }
  /**
   * Whose glow in the air and whose image in paint is drawn: the lamps of the streets; in a tunnel its own, without a
   * glow (its lights are drawn, what lights the road from over its ceiling is not to be seen there).
   */
  private shining() {
    const { list, halls } = this.lamps, field = this.lights.lamps;
    this.scenery.lamps = volume.lamps = (this.inside ? [] : list) as SceneryResult['lamps'];
    field.shown = this.inside ? halls : list;
    // (by day the streets' are off: the field works for the tunnels only)
    if (this.lamps.day) (field.intensity = halls.length ? LAMP_CANDELA * INDOOR.lamps : 0), (field.beam = halls.length ? LAMP_BEAM * INDOOR.lamps : 0);
    this.onCovers(this.scenery.covers, this.scenery.lamps);
  }

  /** everything within `r` of a place there (the loading screen waits for it, shows what is thrown, and may call it off); `hour`: the time of day it is to be shown in */
  async gather(x: number, z: number, r: number, progress?: (share: number) => void, off?: AbortSignal, hour?: { night: number; rain: number }) {
    const eye = new THREE.Vector3(x, this.terrain.heightAt(x, z), z);
    // (what could not be had counts as there and is asked for again after 5 s, `CityStream.missing`: once more for the ground at the place itself)
    let there = false, more = 200;
    // (in an open cut there is no ground, but the floor of the road)
    const now = () => this.clock() / 1000, life = Promise.all([this.life.gather(x, z), this.people?.gather(x, z, now, hour)]), bare = () => this.physics.surface(x, z, Infinity) === null;
    void this.stream.whole(x, z, r).then(() => (there = true));
    while (!there || (bare() && more-- > 0)) {
      off?.throwIfAborted();
      if (this.stream.outdated) throw new Error(OTHER_FORMAT);
      if (this.stream.failed) throw new Error('街を建てるプログラムがありません。ゲームが更新されたときは、ページを読み込み直してください');
      this.stream.update(eye, eye, 60e6);
      const [left, all] = this.stream.progress(x, z, r);
      progress?.(all ? 1 - left / all : 1);
      await new Promise((r2) => setTimeout(r2, 30));
    }
    if (bare()) throw new Error('地面と建物が届きませんでした');
    await orOff(life, off);
    // (their files may have come while the houses were still on their way)
    if (this.people) await orOff(this.people.gather(x, z, now, hour, true), off);
    this.start = eye;
    this.settle(eye);
  }
  private start = new THREE.Vector3();
  /** ends when the light round the place that was gathered is there (it wants the time of day: `dress`) */
  lit() {
    return this.finer?.first(this.start);
  }

  /** `lamps`: how many of them may be looked at in this frame (none said: all) */
  private settle(eye: THREE.Vector3, lamps?: number) {
    this.far.hide(this.stream.far.values()), this.reds.show(this.stream.far);
    this.light.update(eye, this.stream.near.values());
    this.nearness?.update(eye, this.stream.near.values());
    if (this.lamps.update(eye, this.lights.lamps, lamps)) this.shining();
  }
  /** shows, while a loading screen's compile looks, what may only turn up on the way */
  holdParts(on: boolean) {
    this.stream.sample.visible = on;
  }
  /** the light texture may hold something else's lamps: all of them again */
  relight() {
    this.lamps.reset();
  }

  /** Per frame. The tiles gather round a point ahead of the eye, the way it is going. */
  private update(time: number, eye: THREE.Vector3, camera?: THREE.Camera) {
    if (Number.isNaN(this.last.x)) this.last.copy(eye);
    this.frame++;
    const ground = this.stream.heightAt(eye.x, eye.z);
    this.under = ground !== null && eye.y < ground - 1 && this.physics.floorUnder(eye.x, eye.z, eye.y) !== null;
    const inside = this.under && this.physics.indoors(eye.x, eye.z, eye.y);
    if (inside !== this.inside) (this.inside = inside), this.shining();
    // (looked at now and then, followed slowly: from one street to the next the lamps' level changes over some ten metres)
    if (this.frame % 15 === 1) this.share = STREET_LAMP * (inside ? 1 : this.lamps.levelAt(eye.x, eye.z));
    this.lampShare += (this.share - this.lampShare) * (Math.abs(time - this.since) > 1 ? 1 : 0.04);
    const moved = this.ahead.subVectors(eye, this.last), dt = time - this.since;
    // (a jump is no direction of travel; `drift`: m/s, whatever the frame rate)
    if (moved.lengthSq() >= 400) this.drift.set(0, 0, 0);
    else if (dt > 1e-4) this.drift.lerp(moved.divideScalar(dt), 1 - Math.exp(-2.4 * dt));
    this.last.copy(eye);
    this.since = time;
    this.ahead.copy(eye).addScaledVector(this.drift, Math.min(1, 110 / Math.max(1e-3, this.drift.length())));
    this.stream.update(eye, this.ahead);
    const now = this.clock() / 1000;
    this.signals.update(now);
    this.visions.update(now), this.reds.update(now);
    this.settle(eye, A_FRAME);
    this.finer?.update(eye, time);
    this.life.update(time, eye, camera);
    this.people?.update(this.life.now, eye, camera, this.life);
    this.finer?.stood(eye, this.landAt, this.people ? (this.people.posed.length ? this.people.posed : this.people.walkers.shown) : [], this.life.traffic?.shown ?? [], this.life.players, this.things);
    this.things?.update(time, eye, camera);
    this.relief?.update(time, eye, camera, this.quality.shadows);
    this.rooms?.update(time, eye);
    if (this.trees) {
      vegetationFrame(time, eye);
      this.trees.update(eye, camera);
    }
  }

  /** the lights of the town at a time of day */
  dress(p: { lampsOn: number; night: number; rain: number; keyColor: string; keyIntensity: number }, key: THREE.Vector3) {
    const on = p.lampsOn, F = FACADE;
    const turned = this.stream.key([key.x, key.y, key.z]);
    this.life.dress(p);
    this.people?.dress(p);
    this.things?.dress(p);
    // (after the time of day's own: `Game.applyTimeOfDay`)
    if (p.night) setMetering(METERING.town);
    cityLight.on = 1;
    // (by day a lit room is two stops darker than the street, even one in the shade: on photographs shop windows are dim then, the
    // offices over them dark, and the picture's exposure opens for the street, not for them)
    cityLight.glow = p.night ? 3.2 : 0.12;
    // (walls send back four tenths of the sun, a little warmer; the moon's would not be seen)
    const c = new THREE.Color(p.keyColor);
    cityLight.bounce.set(c.r * 0.42, c.g * 0.39, c.b * 0.35).multiplyScalar(p.night ? 0 : p.keyIntensity);
    cityLight.from.set(-key.x, -key.z).normalize();
    F.lit.value = p.night ? 1 : 0.1;
    F.room.value = p.night ? 0.55 : 0.06;
    // (who stands before a shop throws his shade in the finer light itself, `Bystanders.ts`: not a second time out of the picture)
    NEAR.cast.value = this.finer ? 0 : 1;
    const truer = p.night && this.finer ? TRUER : { shop: 1, sends: 1, sign: 1, signs: 1, lamps: 1, round: 1, sky: 1 };
    cityLight.dim = truer.sky;
    F.sign.value = p.night ? 2.2 * truer.sign : 0.16;
    F.vision.value = p.night ? 2.4 : 1.6;
    F.shop.value = p.night ? truer.shop : 0.12, (F.day.value = p.night ? 0 : 1);
    F.lens.value = 22 * on;
    this.reds.dress(on);
    F.street.value = 0.05 * on * (truer === TRUER ? 0.6 : 1);
    (this.lights.lamps.intensity *= truer.lamps), (this.lights.lamps.beam *= truer.lamps), (this.lights.lamps.round = truer.round);
    F.glow.value = p.night ? 0.02 * on : 0;
    // (a lamp four times as bright as white has no colour left on a picture: at 6 and 3 green was white and red was salmon)
    F.signal.value = p.night ? 2 : 0.8;
    // (a tunnel's lights burn day and night)
    const day = on < 0.2;
    F.bounced.value = 0.2 * (day ? INDOOR.lamps : 1);
    F.tube.value = 7;
    const finer = truer === TRUER && !day;
    if (day !== this.lamps.day || finer !== this.lamps.finer) (this.lamps.day = day), (this.lamps.finer = finer), (this.lamps.scale = finer ? truer.lamps : 1), this.lamps.changed();
    this.shining();
    F.key.value.copy(key);
    F.sun.value.copy(c).multiplyScalar(p.night ? 0 : p.keyIntensity);
    const sun = !p.night ? [c.r, c.g, c.b].map((v) => v * p.keyIntensity) : [0, 0, 0];
    // (what `shops.ts` says of a sign is what is drawn by night)
    void this.finer?.dress(this.lights.hemi, key, sun, { glass: F.shop.value * truer.sends, sign: p.night ? truer.signs : F.sign.value / 2.2, rooms: F.lit.value, lamps: day ? 0 : on }, truer.sky, turned);
    if (p.night) F.sky.value.setRGB(0, 0, 0);
    else F.sky.value.setRGB(0.32, 0.4, 0.52);
  }

  dispose() {
    cityLight.on = 0;
    this.finer?.dispose();
    this.life.dispose();
    this.people?.dispose();
    this.things?.dispose();
    this.relief?.dispose();
    this.rooms?.dispose();
    this.stream.dispose();
    this.far.dispose();
    this.visions.dispose(), this.reds.dispose();
    for (const m of this.materials) m.dispose();
    this.signals.texture.dispose();
    this.files.walls?.dispose();
    this.nearness?.dispose();
    this.files.floors?.dispose();
    // (whatever still holds one of its parts, a kept shader or a list, no longer holds all the others through it)
    this.scenery.group.clear();
  }
}
