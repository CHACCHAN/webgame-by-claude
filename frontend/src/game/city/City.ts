import * as THREE from 'three';
import { RELEASED } from '../release';
import type { LightRig } from '../render/LightRig';
import type { SceneryResult } from '../render/TrackScenery';
import type { Landform } from '../track/landforms';
import type { TerrainData } from '../track/terrain';
import type { Track } from '../track/Track';
import { FRONTS, cityLight } from '../render/cityLight';
import { FIELD_LAMPS, LAMP_BEAM, LAMP_CANDELA, TOWN_LAMPS, lampOnGround, type FieldLamp } from '../render/lampField';
import { probing, reflects } from '../render/reflectionProbe';
import { townLight, townReading } from '../render/townLight';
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
import { cityPictures, type CityPictures } from './pictures';
import { CitySight, imageAt } from './sight';
import { SignalLamps } from './SignalLamps';
import { SHEEN, farGroundMaterial, groundMaterial, solidMaterial } from './surfaces';
import { Things } from './things/Things';
import type { ThingFiles } from './things/shapes';
import { lifeOf } from './towns';
import { TownLight } from './TownLight';
import { TownLife } from './traffic/TownLife';
import { CityTrees } from './trees';
import { Visions } from './Visions';
import { landmarksOf } from './landmarks';

/** what is loaded once for the whole city */
export interface CityFiles {
  base: string;
  index: CityIndex & { stamp: string };
  far: FarField;
  /** null for a pack made without its streets */
  roads: Roads | null;
  pictures: CityPictures;
}

async function unzip(res: Response): Promise<Uint8Array> {
  if (!res.ok) throw new Error(`${res.url}: ${res.status}`);
  const b = new Uint8Array(await res.arrayBuffer());
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** `p`, or an end at once when it is called off, however long `p` itself still takes */
export const orOff = <T>(p: Promise<T>, off?: AbortSignal): Promise<T> => (off ? Promise.race([p, new Promise<never>((_, no) => (off.aborted ? no(off.reason) : off.addEventListener('abort', () => no(off.reason), { once: true })))]) : p);

/** `small`: the pictures of signs and rooms at half their size; `off` calls the downloads off */
export async function openCity(base: string, small = false, off?: AbortSignal): Promise<CityFiles> {
  const drawn = cityPictures(small);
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
  return { base, index, far, roads, pictures };
}

export interface CityQuality {
  /** 1 … 3 (`surfaceDetail`) */
  detail: number;
  shadows: boolean;
  reach: Reach;
  vegetation: VegetationQuality;
  /** the small loose things of the streets (`things/`); none: the streets stay bare */
  things?: ThingFiles | null;
}

/**
 * The eye in the streets (`City.adapt`): where it looks (tangents, m); by day and by night, the light it is at rest in,
 * how far it follows, its bounds. (By night it is at rest in a street of shops: in a lane with one lamp every thirty
 * metres a camera, and an eye, opens. The headlights are left out: they are the same everywhere.)
 */
const ADAPT = {
  sides: [-0.4, 0, 0.4], along: [3, 8, 15, 25, 40, 60],
  day: { even: 2.2, share: 0.5, least: 0.92, most: 1.8 }, night: { even: 1.5, share: 0.3, least: 0.92, most: 1.6 },
};
/** the tunnels' lamps by day, beside their light by night; and what the eye takes a place in there for (as `CityLight.day` counts) */
const INDOOR = { lamps: 0.6, light: 1.2 };
/**
 * By night with the finer light (quality ultra), where a pavement gets just what the fronts before it send: a shop's room and
 * a lit sign burn as bright beside the street lamps as they do. (A street lamp gives the road 10 to 20 lx, a shop its
 * pavement 100 to 300, and its lit room is a hundred times as bright as that road: on a photograph taken for the street the
 * fronts are over the top. Beside lamps as bright as the coarser light has them the road looked evenly lit; a street without
 * shops has them as they are: `lampLevel.ts`. `lamps`: what the lamps' field shines with, and so the most one of them can have
 * (its table has 255 steps). `sky`: how much of the night sky's light, as it is drawn, reaches the streets: a town's sky gives
 * them a hundredth of what its lamps do, and the dark corners are dark.)
 */
const TRUER = { shop: 2.4, sign: 1.35, lamps: 0.42, sky: 0.2 };
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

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
  /** null without the release switch `citytrees` */
  readonly trees: CityTrees | null;
  /** null at quality low, and without the release switch `citythings` */
  readonly things: Things | null;
  readonly visions: Visions;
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
  /** what a place gets by day from the sun, the whole sky and walls in the sun; null by night */
  private day: { sun: number; sky: number; walls: number } | null = null;
  private readonly seen = new THREE.Vector3(NaN, 0, 0);
  private readonly look = new THREE.Vector3();
  private open = 1;
  /** where it is on its way to, and how long until it is asked again (s) */
  private aim = 1;
  private wait = 0;
  /** the light the eye sees (`adapt`): for a probe */
  mean = 0;
  /** live numbers for a probe */
  readonly tune = { light: cityLight, fronts: FRONTS, sheen: SHEEN, facade: FACADE, adapt: ADAPT, indoor: INDOOR, town: townLight, truer: TRUER };
  /** told what keeps the rain off (the ceilings of the tunnels that are here) and which lamps it falls past, whenever that changes */
  onCovers: (covers: Float32Array, lamps: SceneryResult['lamps']) => void = () => {};
  private covered = '';

  constructor(readonly files: CityFiles, track: Track, landform: Landform, private readonly lights: LightRig, readonly quality: CityQuality) {
    const { index, far } = files, detail = Math.max(1, quality.detail), planted = RELEASED.citytrees, leaves = files.pictures.leaves;
    this.signals = new SignalLamps(files.roads?.controllers ?? []);
    const M = {
      ground: groundMaterial(detail, planted), walls: facadeMaterial({ near: true, ...files.pictures }), solids: solidMaterial({ leaves, planted }),
      street: solidMaterial({ leaves, planted, signals: this.signals.texture }), low: solidMaterial({ leaves, planted, signals: this.signals.texture, cut: true }),
      wires: wireMaterial({ unit: WIRE, near: [2.5, 7], far: [LOW * 0.75, LOW] }),
      farGround: farGroundMaterial(), farWalls: facadeMaterial({ near: false }), farSolids: solidMaterial(),
    };
    this.materials = Object.values(M);
    this.stream = new CityStream(index, new URL(files.base, location.href).href, index.towns.map((t) => lifeOf(t.name)), M, quality.reach, quality.shadows, planted, !!quality.things, townReading());
    this.physics = new CityPhysics(track, this.stream);
    this.lamps = new CityLamps(this.stream, detail > 1 ? TOWN_LAMPS : FIELD_LAMPS);
    lights.farShade.leave();
    this.light = new CityLight(lights.atlas);
    this.finer = townReading() ? new TownLight((key) => this.stream.expected(key)) : null;
    this.lamps.reset();
    this.trees = planted ? new CityTrees(quality.vegetation, lights, quality.reach.near) : null;
    this.things = quality.things ? new Things(quality.things, { ...quality, lamps: lights.lamps }) : null;
    this.stream.onNear = (t) => (this.physics.add(t), this.finer?.add(t), this.sight.add(t), this.trees?.add(t), this.things?.add(t), this.life.gates?.add(t.key, t.x, t.z, t.data.gates), this.lamps.changed(), this.roofed());
    this.stream.onDrop = (t) => (this.physics.remove(t), this.finer?.drop(t), this.sight.remove(t), this.trees?.remove(t), this.things?.remove(t), this.life.gates?.remove(t.key), this.lamps.changed(), this.light.drop(t), this.roofed());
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
    this.visions = new Visions(landmarksOf(files.base), files.pictures.visions);
    if (this.visions.mesh) group.add(this.visions.mesh);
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
    this.far.hide(this.stream.far.values());
    this.light.update(eye, this.stream.near.values());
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
    this.visions.update(now);
    this.settle(eye, A_FRAME);
    this.finer?.update(eye, time);
    this.life.update(time, eye, camera);
    this.people?.update(this.life.now, eye, camera, this.life);
    this.finer?.stood(eye, this.landAt, this.people ? (this.people.posed.length ? this.people.posed : this.people.walkers.shown) : [], this.life.traffic?.shown ?? [], this.life.players, this.things);
    this.things?.update(time, eye, camera);
    if (this.trees) {
      vegetationFrame(time, eye);
      this.trees.update(eye, camera);
    }
  }

  /**
   * The eye gets used to the light of a street: how much brighter the picture is shown in the shade between the houses
   * than out in the sun (1), and by night in a lane than among shops, from the light on the ground ahead. It follows in
   * about a second.
   */
  adapt(camera: THREE.Camera, dt: number): number {
    // (somewhere else at once: no time to get used to)
    const e = camera.position, jump = !(this.seen.distanceToSquared(e) < 400);
    this.seen.copy(e);
    // (an eye takes its time: it need not be asked every frame)
    if (jump || (this.wait -= dt) <= 0) (this.wait = 0.12), (this.aim = this.wanted(e, camera.getWorldDirection(this.look)));
    return (this.open = jump ? this.aim : this.open + (this.aim - this.open) * (1 - Math.exp(-dt / (this.aim > this.open ? 0.8 : 0.5))));
  }
  /** how far the eye wants to open for what lies before it */
  private wanted(e: THREE.Vector3, f: THREE.Vector3): number {
    const h = Math.hypot(f.x, f.z) || 1, day = this.day, eye = day ? ADAPT.day : ADAPT.night;
    const lit = day ? null : this.lamps.list.filter((l) => Math.abs(l.position.x - e.x) < 90 && Math.abs(l.position.z - e.z) < 90);
    let sum = 0;
    for (const side of ADAPT.sides) for (const d of ADAPT.along) {
      const x = e.x + ((f.x - side * f.z) / h) * d, z = e.z + ((f.z + side * f.x) / h) * d;
      if (!day) sum += this.byNight(x, z, e.y, lit!);
      else sum += this.physics.indoors(x, z, e.y) ? INDOOR.light : this.light.day(x, z, day.sun, day.sky, day.walls);
    }
    this.mean = sum / (ADAPT.sides.length * ADAPT.along.length);
    return Math.min(eye.most, Math.max(eye.least, (eye.even / Math.max(0.02, this.mean)) ** eye.share));
  }
  /** the light on the ground at a place by night: the shops', and that of the street lamps near the eye */
  private byNight(x: number, z: number, y: number, lamps: readonly FieldLamp[]): number {
    if (this.physics.indoors(x, z, y)) return ADAPT.night.even;
    let light = this.light.night(x, z);
    for (const { position: p, color: c } of lamps) {
      const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d2 < 900) light += lampOnGround(Math.sqrt(d2), Math.max(2.5, p.y - this.light.groundAt(x, z))) * Math.max(c.r, c.g, c.b);
    }
    return light;
  }

  /** the lights of the town at a time of day */
  dress(p: { lampsOn: number; night: number; rain: number; keyColor: string; keyIntensity: number }, key: THREE.Vector3) {
    const on = p.lampsOn, F = FACADE;
    const turned = this.stream.key([key.x, key.y, key.z]);
    this.life.dress(p);
    this.people?.dress(p);
    this.things?.dress(p);
    cityLight.on = 1;
    cityLight.glow = p.night ? 3.2 : 0.5;
    // (walls send back four tenths of the sun, a little warmer; the moon's would not be seen)
    const c = new THREE.Color(p.keyColor);
    cityLight.bounce.set(c.r * 0.42, c.g * 0.39, c.b * 0.35).multiplyScalar(p.night ? 0 : p.keyIntensity);
    cityLight.from.set(-key.x, -key.z).normalize();
    this.day = p.night ? null : { sun: luma(c.r, c.g, c.b) * p.keyIntensity * key.y, sky: 1.5, walls: luma(...cityLight.bounce.toArray()) };
    F.lit.value = p.night ? 1 : 0.35;
    F.room.value = p.night ? 0.55 : 0.4;
    const truer = p.night && this.finer ? TRUER : { shop: 1, sign: 1, lamps: 1, sky: 1 };
    cityLight.dim = truer.sky;
    F.sign.value = p.night ? 2.2 * truer.sign : 0.4;
    F.vision.value = p.night ? 2.4 : 1.6;
    F.shop.value = p.night ? truer.shop : 0.6;
    F.lens.value = 22 * on;
    F.street.value = 0.05 * on * (truer === TRUER ? 0.6 : 1);
    (this.lights.lamps.intensity *= truer.lamps), (this.lights.lamps.beam *= truer.lamps);
    F.signal.value = p.night ? 6 : 3;
    // (a tunnel's lights burn day and night)
    const day = on < 0.2;
    F.bounced.value = 0.2 * (day ? INDOOR.lamps : 1);
    F.tube.value = 7;
    const finer = truer === TRUER && !day;
    if (day !== this.lamps.day || finer !== this.lamps.finer) (this.lamps.day = day), (this.lamps.finer = finer), (this.lamps.scale = finer ? truer.lamps : 1), this.lamps.changed();
    this.shining();
    const sun = this.day ? [c.r, c.g, c.b].map((v) => v * p.keyIntensity) : [0, 0, 0];
    // (what `shops.ts` says of a sign is what is drawn by night)
    void this.finer?.dress(this.lights.hemi, key, sun, { glass: F.shop.value, sign: F.sign.value / 2.2, rooms: F.lit.value, lamps: day ? 0 : on }, truer.sky, turned);
    if (p.night) F.sky.value.setRGB(0, 0, 0);
    else F.sky.value.setRGB(0.32, 0.4, 0.52);
  }

  dispose() {
    cityLight.on = 0;
    this.finer?.dispose();
    this.life.dispose();
    this.people?.dispose();
    this.things?.dispose();
    this.stream.dispose();
    this.far.dispose();
    this.visions.dispose();
    for (const m of this.materials) m.dispose();
    this.signals.texture.dispose();
    // (whatever still holds one of its parts, a kept shader or a list, no longer holds all the others through it)
    this.scenery.group.clear();
  }
}
