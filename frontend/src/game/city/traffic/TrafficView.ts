import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, type NodeBuilder } from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, clamp, cos, cross, dot, exp, float, floor, fract, int, ivec2, max, min, mix, mx_noise_float, normalLocal, normalWorld, normalize, positionGeometry, positionLocal, positionPrevious, positionWorld,
  reflect, saturate, select, sin, smoothstep, step, texture, textureLoad, uniform, uniformArray, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { lightTransmission } from '../../render/atmosphere';
import { cityFronts, trafficSky } from '../../render/cityLight';
import { DRAW_ORDER } from '../../render/drawOrder';
import { LAMP_GLINT } from '../../render/lampFieldNode';
import { probeLight, probeMirror, probeNear, probeTrace, probing } from '../../render/reflectionProbe';
import { TRAFFIC_LAMP_GAIN, TRAFFIC_PARTS, loadTrafficModels, trafficModel, trafficShell, type TrafficModel } from '../../render/trafficModels';
import { measureCar, shadeWeight, type ShadeBody, type ShadeBox } from '../../render/vehicleShade';
import { CASTER_LAYER } from '../../render/viewLayers';
import { wetness } from '../../render/weather';
import type { MovingLamps } from '../../render/wetRoad';
import { CAR_SPECS, type CarId } from '../../vehicle/carSpecs';
import { paintFinishOf, trafficPaints } from '../../vehicle/paints';
import { Batch } from './batch';
import type { Kind } from './fleet';
import { roll } from './timetable';
import type { Parked } from './Parked';
import { LAY, MODE, type Build, type Car } from './Traffic';
import { COLUMNS, CORNERS, FACES, PX, PY, corner, readWrap, size, texel, triangles, type Wrap } from './wrap';
import { asset } from '../../../files';

/**
 * Draws the town's vehicles: whatever `Traffic.shown` holds, and those that stand parked. A vehicle is a record of
 * `ROOM` numbers; the meshes differ only in which records they are given:
 *  - near ones their model (`trafficModels.ts`), a mesh per kind that is there, its wheels turning and steering; the
 *    town's own vehicles (switch `cityfleet`) with their texture, all by one material;
 *  - from `NEAR` m on all kinds together in one mesh (`wrap.ts`), and once more with a few triangles beyond `FAR`;
 *  - all of them the same way in the shadow maps;
 *  - the lamps' glare as one mesh of quads that face the camera, the light of their lamps on the road before them and
 *    the dark under them as another, the lines between the parked ones' bays as a third.
 * Nothing is made while driving: the meshes, their buffers and their shaders are there from the loading screen on (they
 * hold one vehicle far below the ground until the first frame), and no light is added to the scene.
 */
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** m: a vehicle is its whole model up to here (and stays it for a little longer), and a handful of triangles from there on; a longer one than `CAR` m is so from farther off, as its picture from afar has no more texels than a car's */
const NEAR = 27, KEEP = 4, FAR = 120, CAR = 4.7;
/** vehicles a mesh can hold: near ones of a kind, all of them */
const FEW = 14, MANY = 256;
/** numbers a vehicle: its place + how far its wheels have turned, its axis forward + how far they are steered, its axis to
 * the left + the head lamps' level, the same three a frame ago + the tail lamps' level, its kind, its indicators; its
 * paint + how much of a metal that is; nod and lean of the body, the head lamps' tone, how much its tail is lit by the
 * lamps of the one behind */
const ROOM = 32;
/** m: no light on the road is drawn beyond this; a vehicle nearer ahead than this stands in one's lamps */
const GROUND = 240, AHEAD = 16;
/** m: … nor the dark under one that is parked beyond this */
const DARK = 80;
/** the shade of so many (by the quality's detail), and so near (m), is worked out by the road itself: a loop in every pixel of it, `vehicleShade.ts` (0.3 ms each in a queue at 1080p); the others have that dark patch */
const SHADED = [2, 2, 3, 3], SHADED_TO = 60;

/** the lamps as they are drawn (live numbers for a probe): glare of head lamps, tail lamps, brake lights, indicators; light on the road; the dark under a vehicle; what glows on the town's own (a taxi's lamp and display, a bus' boards), and how much brighter a lit cabin is than its windows by day */
export const LAMPS = { head: 2.1, tail: 0.75, brake: 2.6, blink: 1.7, pool: 0.055, red: 0.03, under: 0.95, behind: 1.6, glow: 1.5, cabin: 8 };
/** of a hundred taxis so many have a fare: 賃走, and no light on the roof */
const TAKEN = 45;

export interface TownModels {
  models: TrafficModel[];
  wrap: Wrap;
  picture: ImageBitmap;
}

/** What the view needs: the kinds' models and their pictures from afar. */
export async function loadTownModels(fleet: readonly Kind[]): Promise<TownModels> {
  const ids = fleet.map((k) => k.id), from = fleet[0].town ? 'town' : 'wrap', get = async (file: string) => {
    const res = await fetch(asset(`/models/traffic/${file}`));
    if (!res.ok || res.headers.get('content-type')?.includes('text/html')) throw new Error(`/models/traffic/${file}: ${res.status}`);
    return res;
  };
  const [wrap, picture] = await Promise.all([
    get(`${from}.bin`).then((r) => r.arrayBuffer()).then((b) => readWrap(new Uint8Array(b))),
    get(`${from}.webp`).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })),
    loadTrafficModels(ids),
  ]);
  const models = ids.map((id) => trafficModel(id));
  const missing = ids.filter((id, i) => !models[i] || !wrap.ids.includes(id));
  if (missing.length) throw new Error(`no traffic models: ${missing.join()}`);
  return { models: models as TrafficModel[], wrap, picture };
}

// ---- the record in the vertex stage
const data = (name: string): N => attribute(name, 'vec4');
const vary = (node: N): N => varying(node);
/** a live number (`LAMPS`) */
const level = (key: keyof typeof LAMPS): N => (uniform(0) as N).onRenderUpdate(() => LAMPS[key]);
const at = data('carAt'), fwd = data('carFwd'), left = data('carLeft'), at0 = data('carAt0'), fwd0 = data('carFwd0'), left0 = data('carLeft0'), paint = data('carPaint'), more = data('carMore');
/** a place in the vehicle's frame (+x left, +y up, +z forward), in the world; and where it was a frame ago */
const now = (p: N): N => at.xyz.add(left.xyz.mul(p.x)).add(cross(fwd.xyz, left.xyz).mul(p.y)).add(fwd.xyz.mul(p.z));
const before = (p: N): N => at0.xyz.add(left0.xyz.mul(p.x)).add(cross(fwd0.xyz, left0.xyz).mul(p.y)).add(fwd0.xyz.mul(p.z));
const turned = (n: N): N => left.xyz.mul(n.x).add(cross(fwd.xyz, left.xyz).mul(n.y)).add(fwd.xyz.mul(n.z));
// (the head lamps' level; −1: a taxi that waits, its position lamps on and what glows by night as bright as ever)
const heads: N = max(left.w, left.w.mul(-0.12)), aglow: N = abs(left.w), tails: N = at0.w, kind: N = fwd0.w, blink: N = left0.w;
/** the lamps' level by the end of the vehicle they are at */
const burning = (z: N): N => mix(tails, heads, step(0, z));
/** what the dipped lamps of the one behind throw on a vehicle's tail: up to their cut-off, a little under the lamps' height */
const fromBehind = (n: N, y: N): N => vary(saturate(n.z.negate()).mul(smoothstep(0.95, 0.3, y).add(0.06)).mul(more.w)).mul(level('behind'));

/** how much of a polished coat's image is left on what works in the streets every day: as clean as a player's car, the black taxis were of chrome */
const USED = 0.55;
/**
 * What paint, glass and bright metal mirror of the lit street (`gloss`: how much of the surface they are): in the traffic
 * round the player what the reflection probe's cube holds (quality ultra), else the fronts beside the street. Without
 * it a dark car in a street of signs was a black shape: the environment map is the night sky. `level`: the cube's, at least
 * (as sharp as the picture can show it: a car twenty metres off is a few dozen pixels, and every edge of it glittered).
 */
const mirrored = (gloss: N, level: number): N => Fn(() => {
  const P: N = positionWorld.toVar(), n: N = normalWorld.toVar(), V: N = normalize(cameraPosition.sub(P)).toVar(), g: N = gloss.toVar();
  const out: N = vec3(0).toVar(), R: N = reflect(V.negate(), n).toVar(), sharp: N = probing() ? max(probeMirror(R, float(0)), float(level)).toVar() : null;
  If(g.greaterThan(0.02), () => {
    const light: N = cityFronts(P, R).toVar();
    if (sharp) {
      const share: N = probeNear(P, 32, 60).toVar();
      If(share.greaterThan(0), () => {
        // (walked through the cube to the thing itself: guessed in three steps, the shops in a taxi's panes ran like wax, 12-26)
        const found: N = probeTrace(P, R, null, true).toVar();
        light.assign(mix(light, probeLight(P, R, found.x, max(sharp, found.y), true).mul(USED), share));
      });
    }
    out.assign(light.mul(float(1).sub(saturate(dot(n, V))).pow(5).mul(0.95).add(0.045)).mul(g));
  });
  return out;
})() as N;

/** Lenses shine by themselves where their lamp burns, and are coloured glass in any case. */
abstract class Shell extends MeshPhysicalNodeMaterial {
  /** what a lens looks like with its lamp on, × how bright that burns (0: no lens, or its lamp is off) */
  protected abstract readonly shine: N;
  /** the street in its paint and panes (`mirrored`) */
  protected abstract readonly image: N;
  override setupLighting(builder: NodeBuilder) {
    return (super.setupLighting(builder) as unknown as N).add(this.shine).add(this.image) as never;
  }
}
/**
 * A lens' colour (`skin`: as baked, of a burning lamp). Behind (`front` 0) red glass: a quarter lit, 0.7 braking, and
 * hardly any green or blue; the tone mapping makes pink of a brighter red.
 */
const shining = (skin: N, front: N, lens: N): N => skin.mul(mix(vec3(0.39, 0.04, 0.04), vec3(1), front)).mul(lens);
/** … and under other lamps, in part the reflector behind it */
const GLASS = 0.3;

/** the whole model: vertex colours, wheels that turn, pop-up lamps that are down while they are off */
class NearMaterial extends Shell {
  protected readonly shine: N;
  protected readonly image: N;
  constructor() {
    super({ side: THREE.DoubleSide, clearcoatRoughness: 0.06 });
    this.name = 'town-car';
    this.userData.lampGlint = LAMP_GLINT;
    // finish: paint, glass or bright metal, the rest, lens; wheel: its middle, 1 = turns, 2 = turns and is steered;
    // 3 = no wheel but a pop-up lamp's pod: the angle that closes it (it is modelled raised), its axis' y and z
    const finish = data('carFinish'), wheel = data('carWheel');
    this.positionNode = Fn((builder: NodeBuilder) => {
      const pod: N = step(2.5, wheel.w).toVar(), down: N = wheel.x.mul(float(1).sub(heads));
      const a: N = mix(at.w.mul(step(0.5, wheel.w)), down, pod).toVar(), b: N = fwd.w.mul(step(1.5, wheel.w).sub(pod)).toVar(), ca: N = cos(a).toVar(), sa: N = sin(a).toVar(), cb: N = cos(b).toVar(), sb: N = sin(b).toVar();
      const spin = (v: N): N => {
        const y: N = v.y.mul(ca).sub(v.z.mul(sa)), z: N = v.y.mul(sa).add(v.z.mul(ca)).toVar();
        return vec3(v.x.mul(cb).add(z.mul(sb)), y, z.mul(cb).sub(v.x.mul(sb)));
      };
      const p: N = spin(positionLocal.sub(wheel.xyz)).add(wheel.xyz).toVar(), n: N = spin(normalLocal).toVar();
      // (the body nods and leans on its springs, the wheels stay on the road)
      p.y.addAssign(p.z.mul(more.x).add(p.x.mul(more.y)).mul(step(wheel.w, 0.5).add(pod)));
      normalLocal.assign(turned(n));
      if (builder.renderer.getMRT()?.has('velocity')) positionPrevious.assign(before(p));
      return now(p);
    })();
    const base: N = attribute('color', 'vec3');
    const skin: N = vary(base.mul(mix(vec3(1), paint.xyz, finish.x)));
    this.shine = vary(shining(base, step(0, positionGeometry.z), finish.w.mul(burning(positionGeometry.z))));
    // (together: `TownMaterial`) how glossy it is, how much of its colour glass shows, metal, roughness
    const surface: N = vary(vec4(max(finish.x, finish.y), mix(float(1), GLASS, finish.w), finish.x.mul(paint.w).mul(0.7).add(finish.y.mul(0.5)), finish.x.mul(0.42).add(finish.y.mul(0.16)).add(finish.z.mul(0.72)).add(finish.w.mul(0.2))));
    this.image = mirrored(surface.x, 1);
    this.colorNode = skin.mul(surface.y) as never;
    this.metalnessNode = surface.z as never;
    this.roughnessNode = surface.w.mul(float(1).sub(wetness.mul(0.25))) as never;
    this.clearcoatNode = vary(finish.x) as never;
    this.emissiveNode = skin.mul(fromBehind(attribute('normal', 'vec3'), positionGeometry.y)) as never;
    this.aoNode = trafficSky() as never;
  }
}

/**
 * The texture of the kind being drawn: one material and one shader for all of the town's own vehicles (as the forest's
 * species share theirs: `vegetation.ts`). A texture cannot ask to be brought up to date for each object; the number
 * beside it does so for it, and is asked for before the object's textures are bound.
 */
const own = (() => {
  const map: N = texture();
  return { map, glow: (uniform(1) as N).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => (object?.userData.skin && (map.value = object.userData.skin), LAMPS.glow)) as N };
})();
/** 1: this taxi has a fare (its number is the dice all its pictures are drawn by) */
const taken: N = step(1 - TAKEN / 100, fract(more.z.mul(13.7)));

/**
 * One of the town's own vehicles from near. What lies on it is in its texture (`TrafficModel.skin`): paint is added where
 * the texture leaves room for it, and the corners' colours say when a place glows or burns (on what is matt or glass: by
 * night, always; on lamps: with the position lamps, with the brake, with the indicator), how matt a matt one is and how much
 * light gets to paint.
 */
class TownMaterial extends Shell {
  protected readonly shine: N;
  protected readonly image: N;
  constructor() {
    super({ side: THREE.DoubleSide, clearcoatRoughness: 0.05 });
    this.name = 'town-vehicle';
    this.userData.lampGlint = LAMP_GLINT;
    // wheel: its middle and 1 or 2 as above; 4 = one of z pictures that lie xy apart, by the vehicle's dice (its number);
    // 5 = the second of two while it has a fare
    const finish = data('carFinish'), wheel = data('carWheel'), says: N = attribute('color', 'vec3');
    this.positionNode = Fn((builder: NodeBuilder) => {
      const on: N = step(0.5, wheel.w).mul(step(wheel.w, 2.5)).toVar(), hub: N = wheel.xyz.mul(on).toVar();
      const a: N = at.w.mul(on).toVar(), b: N = fwd.w.mul(on).mul(step(1.5, wheel.w)).toVar(), ca: N = cos(a).toVar(), sa: N = sin(a).toVar(), cb: N = cos(b).toVar(), sb: N = sin(b).toVar();
      const spin = (v: N): N => {
        const y: N = v.y.mul(ca).sub(v.z.mul(sa)), z: N = v.y.mul(sa).add(v.z.mul(ca)).toVar();
        return vec3(v.x.mul(cb).add(z.mul(sb)), y, z.mul(cb).sub(v.x.mul(sb)));
      };
      const p: N = spin(positionLocal.sub(hub)).add(hub).toVar(), n: N = spin(normalLocal).toVar();
      p.y.addAssign(p.z.mul(more.x).add(p.x.mul(more.y)).mul(float(1).sub(on)));
      normalLocal.assign(turned(n));
      if (builder.renderer.getMRT()?.has('velocity')) positionPrevious.assign(before(p));
      return now(p);
    })();
    const nth: N = mix(floor(fract(more.z.mul(7.13)).mul(wheel.z)), taken, step(4.5, wheel.w)).mul(step(3.5, wheel.w));
    const t: N = own.map.sample(vary(uv().add(wheel.xy.mul(nth)))).toVar(), f: N = vary(vec2(finish.x, mix(float(1), says.x, finish.x))), tint: N = vary(paint);
    // (f.x: here is paint; f.y: how much light gets there, less in the fold of a wheel arch's edge)
    const skin: N = t.rgb.add(tint.xyz.mul(t.a.mul(f.x))).mul(f.y);
    // ---- lamps: red behind, white in front, amber on the side it turns to
    const z: N = positionGeometry.z, front: N = step(0, z), right: N = step(positionGeometry.x, 0);
    const turns: N = select(blink.greaterThan(1.5), float(1), select(blink.greaterThan(0.5), right, select(blink.lessThan(-0.5), float(1).sub(right), float(0))));
    const white: N = mix(vec3(HEAD_COOL.r, HEAD_COOL.g, HEAD_COOL.b), vec3(HEAD_WARM.r, HEAD_WARM.g, HEAD_WARM.b), step(0.62, more.z)).mul(2.3);
    const lamp: N = mix(vec3(0.75, 0.045, 0.03), white, front).mul(says.x.mul(burning(z)).add(says.y.mul(smoothstep(0.4, 1, tails)))).add(vec3(AMBER.r, AMBER.g, AMBER.b).mul(says.z.mul(turns).mul(1.5)));
    const glows: N = finish.y.add(finish.z).mul(says.y.mul(aglow).mul(level('cabin')).add(says.z)).mul(own.glow);
    // (single numbers go to the pixels four at a time: WebGPU hands a fragment shader sixteen things, one more and the
    // vehicle is not drawn at all) how much it glows, glass, roughness, and: grained black plastic throws half as much
    // light back as a smooth thing, else it is brown in a low sun
    const surface: N = vary(vec4(glows, finish.y, finish.x.mul(0.42).add(finish.y.mul(0.07)).add(finish.z.mul(says.x.mul(0.5).add(0.24))).add(finish.w.mul(0.12)), float(1).sub(finish.z.mul(0.55))));
    this.shine = vary(lamp.mul(finish.w)).mul(t.a).add(t.rgb.mul(float(1).sub(t.a)).mul(surface.x));
    this.image = mirrored(max(f.x.mul(f.y), surface.y), 1);
    this.colorNode = skin as never;
    this.metalnessNode = t.a.mul(f.x).mul(tint.w).mul(0.7) as never;
    this.roughnessNode = surface.z.mul(float(1).sub(wetness.mul(0.25))) as never;
    this.specularIntensityNode = surface.w as never;
    this.clearcoatNode = f.x.mul(f.y) as never;
    this.emissiveNode = skin.mul(fromBehind(attribute('normal', 'vec3'), positionGeometry.y)) as never;
    this.aoNode = trafficSky() as never;
  }
}

/** all kinds from afar: the corners and what lies on them out of two textures */
class WrapMaterial extends Shell {
  protected readonly shine: N;
  protected readonly image: N;
  constructor(shape: THREE.Texture, picture: THREE.Texture, rows: number) {
    super({ side: THREE.DoubleSide });
    this.name = 'town-car-far';
    this.userData.lampGlint = LAMP_GLINT;
    const place: N = data('wrapAt'), which: N = int(kind.add(0.5)), four = (k: number): N => textureLoad(shape, ivec2(int(place.x.add(0.5)), which.mul(2).add(k)) as N), row = (k: number): N => four(k).xyz;
    this.positionNode = Fn((builder: NodeBuilder) => {
      const p: N = row(0).toVar();
      normalLocal.assign(turned(row(1)));
      if (builder.renderer.getMRT()?.has('velocity')) positionPrevious.assign(before(p));
      return now(p);
    })();
    // (of some kinds one can tell from here too which one it is: by the same dice as from near, `TownMaterial`)
    const others: N = four(1).w, nth: N = floor(fract(more.z.mul(7.13)).mul(others.mod(16))), seen: N = int(mix(which.toFloat(), floor(others.div(16)).add(nth).sub(1), step(0.5, nth)).add(0.5));
    const column: N = seen.mod(COLUMNS).toFloat(), line: N = seen.div(COLUMNS).toFloat();
    const spot: N = vary(vec2(column.mul(PX).add(place.y).div(2 * COLUMNS * PX), line.mul(4 * PY).add(place.z).div(rows * 4 * PY)));
    const c: N = texture(picture, spot).toVar(), m: N = texture(picture, spot.add(vec2(0.5, 0))).toVar(), rest: N = saturate(float(1).sub(m.r).sub(m.g).sub(m.b));
    const tint: N = vary(paint);
    // (the picture is black where there is paint)
    const skin: N = c.rgb.mul(c.rgb).add(tint.xyz.mul(m.r));
    // (`place.w`: 0 at the tail … 1 at the nose)
    const front: N = vary(vec2(step(0.5, place.w), mix(tails, heads, step(0.5, place.w))));
    // (what glows by night and what always does: 1 − the alpha of either half, on the town's own vehicles only; on a taxi while it is free)
    const glow: N = vary(vec2(aglow.mul(level('cabin')), float(1).sub(taken.mul(four(0).w))).mul(level('glow')));
    this.shine = shining(skin.mul(TRAFFIC_LAMP_GAIN), front.x, m.b.mul(front.y)).add(c.rgb.mul(c.rgb).mul(float(1).sub(c.a).mul(glow.x).add(float(1).sub(m.a).mul(glow.y))));
    this.image = mirrored(max(m.r, m.g), 2.5);
    this.colorNode = skin.mul(mix(float(1), GLASS * TRAFFIC_LAMP_GAIN, m.b)) as never;
    this.metalnessNode = m.r.mul(tint.w).mul(0.7).add(m.g.mul(0.5)) as never;
    this.emissiveNode = skin.mul(fromBehind(row(1), row(0).y)) as never;
    // (paint with its clear coat in one lobe)
    this.roughnessNode = m.r.mul(0.26).add(m.g.mul(0.16)).add(rest.mul(0.72)).add(m.b.mul(0.2)) as never;
    this.aoNode = trafficSky() as never;
  }
}

const RECORD = ['carAt', 'carFwd', 'carLeft', 'carAt0', 'carFwd0', 'carLeft0', 'carPaint', 'carMore'];

/** what the view remembers of a vehicle */
class Look {
  readonly record = new Float32Array(ROOM);
  frame = -2;
  near = false;
  /** NaN: not said yet */
  head = NaN;
  tail = 0;
  /** m to whoever is before it in the light of its lamps; how much its own tail is lit, and in which frame that was said */
  gap = 99;
  back = 0;
  lit = 0;
  litAt = -9;
  /** 0 … 1: this one has its lamps on by day */
  readonly early: number;
  constructor(car: Car, paints: readonly number[][]) {
    const r = this.record, k = car.epoch * 7 + car.id;
    r.set(paints[Math.floor(roll(k, 3, 0x7a1) * paints.length)], 24);
    r[16 + 3] = car.type;
    // (how warm its lamps are: older ones have bulbs)
    r[28 + 2] = roll(k, 5, 0x11f);
    // (one that waits is free: `taken`)
    if (car.home?.waits) r[28 + 2] = (Math.floor(r[28 + 2] * 13.7) + ((r[28 + 2] * 13.7) % 1) * (0.98 - TAKEN / 100)) / 13.7;
    this.early = roll(k, 9, 0x3d);
  }
}

/** a vehicle for the shade on the ground (`vehicleShade.ts`): a frame set each frame and its boxes in it */
class Shade implements ShadeBody {
  readonly root = new THREE.Object3D();
  shade: ShadeBox[] = [];
  shadeSlot = -1;
  shadeSlots = 0;
  car: Car | null = null;
  constructor() {
    this.root.matrixAutoUpdate = false;
  }
}

const _f = new THREE.Vector3(), _l = new THREE.Vector3(), _u = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color(), _sphere = new THREE.Sphere(), _m = new THREE.Matrix4();
const HEAD_WARM = new THREE.Color(1, 0.86, 0.66), HEAD_COOL = new THREE.Color(0.9, 0.95, 1), TAIL = new THREE.Color(1, 0.055, 0.03), AMBER = new THREE.Color(1, 0.42, 0.05);
/** s an indicator's round lasts (85 a minute) */
const BLINK = 0.705;

export class TrafficView {
  readonly group = new THREE.Group();
  /** what the traffic must know of each kind's model */
  readonly builds: Build[] = [];
  readonly tune = LAMPS;
  /** live numbers for a probe */
  readonly count = { near: 0, mid: 0, far: 0, casters: 0, lit: 0 };

  private readonly close: Batch[];
  /** m: from here on a kind is drawn wrapped */
  private readonly from: number[];
  /** the lamps on the taxis' roofs, as they are, on those that are wrapped; and which kind has them */
  private readonly roofs: Batch | null = null;
  private readonly roofed: number;
  private readonly mid: Batch;
  private readonly away: Batch;
  private readonly casters: Batch | null;
  private readonly lamps: Batch;
  private readonly ground: Batch;
  private readonly bays: Batch;
  private bayStamp = -1;
  private readonly boxes: Omit<ShadeBox, 'node'>[][] = [];
  private readonly paints: number[][][];
  private readonly looks = new WeakMap<Car, Look>();
  private readonly shades = new Map<Car, Shade>();
  private readonly spare: Shade[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly lampAt: THREE.Vector4[] = [];
  private readonly trash: { dispose(): void }[] = [];
  private frame = 0;
  private cars: readonly Car[] = [];
  // the time of day
  private lampsOn = 1;
  private rain = 0;
  /** how much of their lamps' light shows on the road: none by day (ten lux in a street that has thousands) */
  private shows = 1;

  /** `near`: where the nearest vehicles are listed for their shade on the ground */
  constructor(fleet: readonly Kind[], files: TownModels, { detail, shadows }: { detail: number; shadows: boolean }, private readonly near: ShadeBody[]) {
    this.shaded = SHADED[Math.min(3, Math.max(0, detail))];
    // (the garage's camera knows the name: traffic does not stand in its way)
    this.group.name = 'traffic';
    const { models, wrap, picture } = files, own = models.some((m) => m.skin), material = own ? new TownMaterial() : new NearMaterial(), row = fleet.map((k) => wrap.ids.indexOf(k.id));
    this.paints = fleet.map(paintsOf);
    this.from = fleet.map((k) => NEAR * Math.max(1, k.length / CAR));
    this.close = models.map((m, i) => this.put(new Batch(`traffic-${m.id}`, this.nearGeometry(m, fleet[i]), material, ROOM, FEW, RECORD), DRAW_ORDER.vehicle));
    models.forEach((m, i) => (this.close[i].mesh.userData.skin = m.skin));
    this.roofed = models.findIndex((m) => m.variants.some((v) => v[7] === 2));
    if (this.roofed >= 0) {
      const { mesh } = this.close[this.roofed];
      this.roofs = this.put(new Batch('traffic-roofs', roofOnly(mesh.geometry, models[this.roofed]), material, ROOM, MANY, RECORD), DRAW_ORDER.vehicle + 0.03);
      this.roofs.mesh.userData.skin = mesh.userData.skin;
    }
    models.forEach((m, i) => this.builds.push(buildOf(m, fleet[i], wheelOf(fleet[i]))));
    models.forEach((m, i) => {
      const heads = m.glare.slice(0, 2).sort((a, b) => b.x - a.x), tails = m.glare.slice(2).sort((a, b) => b.x - a.x), half = fleet[i].width / 2 - 0.03, out = (v: THREE.Vector3, by: number) => Math.sign(v.x) * Math.min(half, Math.abs(v.x) + by);
      for (const v of heads) this.lampAt.push(new THREE.Vector4(v.x, v.y, v.z, 0.5));
      for (const v of tails) this.lampAt.push(new THREE.Vector4(v.x, v.y, v.z, 0.36));
      if (m.turns) for (const v of m.turns) this.lampAt.push(new THREE.Vector4(v.x, v.y, v.z, 0.3));
      else {
        for (const v of heads) this.lampAt.push(new THREE.Vector4(out(v, 0.16), v.y - 0.03, v.z - 0.12, 0.3));
        for (const v of tails) this.lampAt.push(new THREE.Vector4(out(v, 0.1), v.y - 0.02, v.z + 0.03, 0.3));
      }
    });
    // ---- the wrapped ones: the kinds in the fleet's order
    const shape = new THREE.DataTexture(new Float32Array(CORNERS * 2 * fleet.length * 4), CORNERS, 2 * fleet.length, THREE.RGBAFormat, THREE.FloatType);
    row.forEach((from, i) => {
      for (let c = 0; c < CORNERS; c++) for (let q = 0; q < 3; q++) {
        shape.image.data![4 * (2 * i * CORNERS + c) + q] = wrap.shape[6 * (from * CORNERS + c) + q] / 1000;
        shape.image.data![4 * ((2 * i + 1) * CORNERS + c) + q] = wrap.shape[6 * (from * CORNERS + c) + 3 + q] / 30000;
      }
      const [first, n] = wrap.looks?.[fleet[i].id] ?? [0, 0];
      for (let c = 0; c < CORNERS; c++) (shape.image.data![4 * (2 * i * CORNERS + c) + 3] = i === this.roofed ? 1 : 0), (shape.image.data![4 * ((2 * i + 1) * CORNERS + c) + 3] = 16 * first + n);
    });
    shape.needsUpdate = true;
    const map = new THREE.Texture(picture as unknown as HTMLImageElement);
    (map.flipY = false), (map.colorSpace = THREE.NoColorSpace), (map.generateMipmaps = true), (map.minFilter = THREE.LinearMipmapLinearFilter), (map.anisotropy = 4), (map.needsUpdate = true);
    const body = new WrapMaterial(shape, map, picture.height / (4 * PY)), whole = wrapGeometry(1), little = wrapGeometry(4);
    this.mid = this.put(new Batch('traffic-mid', whole, body, ROOM, MANY, RECORD), DRAW_ORDER.vehicle + 0.02);
    this.away = this.put(new Batch('traffic-far', little, body, ROOM, MANY, RECORD), DRAW_ORDER.vehicle + 0.04);
    this.casters = shadows ? this.put(new Batch('traffic-shadow', whole, body, ROOM, MANY, RECORD), 0) : null;
    if (this.casters) this.casters.mesh.layers.set(CASTER_LAYER), (this.casters.mesh.castShadow = true);
    for (const b of [...this.close, this.mid]) b.mesh.receiveShadow = shadows;
    this.lamps = this.put(new Batch('traffic-lamps', lampGeometry(), this.lampMaterial(), ROOM, MANY, RECORD), 3);
    this.ground = this.put(new Batch('traffic-light', groundGeometry(), this.groundMaterial(), 28, 128, ['carAt', 'carFwd', 'carLeft', 'landA', 'landB', 'landC', 'carSize']), 2);
    this.bays = this.put(new Batch('parking-lines', bayGeometry(), this.bayMaterial(), 8, 320, ['bayA', 'bayB']), 1.5);
    this.trash.push(material, body, shape, map);
  }
  private put(b: Batch, order: number) {
    b.mesh.renderOrder = order;
    this.group.add(b.mesh);
    return b;
  }

  /** the shell with each corner's finish, and which wheel or pop-up lamp it belongs to */
  private nearGeometry(m: TrafficModel, k: Kind) {
    const g = trafficShell(m), p = (g.getAttribute('position') as THREE.BufferAttribute).clone(), at = g.getAttribute('normal'), n = p.count, finish = new Uint8Array(n * 4), wheel = new Float32Array(n * 4), r = wheelOf(k);
    let i = 0;
    for (const [q, part] of TRAFFIC_PARTS.entries()) for (const end = i + m.parts[part]!.getAttribute('position').count; i < end; i++) {
      finish[4 * i + q] = 255;
      // (a lens lies within a millimetre or two of its cover and its rim: a little before them, or they shine through by turns)
      if (part === 'lamp') p.setXYZ(i, p.getX(i) + at.getX(i) * 0.006, p.getY(i) + at.getY(i) * 0.006, p.getZ(i) + at.getZ(i) * 0.006);
    }
    g.setAttribute('position', p);
    for (i = 0; i < n; i++) m.tyres.forEach(({ foot, halfWidth }, w) => {
      const y = p.getY(i) - r, z = p.getZ(i) - foot.z;
      if (Math.abs(p.getX(i) - foot.x) < halfWidth + 0.035 && y * y + z * z < (r + 0.006) ** 2) wheel.set([foot.x, r, foot.z, w < 2 ? 2 : 1], 4 * i);
    });
    const { pods, variants } = m, on = g.getAttribute('uv');
    if (pods) for (i = 0; i < n; i++) if (pods.on[i]) wheel.set([pods.closed, pods.y, pods.z, 3], 4 * i);
    for (const v of variants) for (i = 0; i < n; i++) if (lies(on, i, v)) wheel.set([v[4], v[5], v[6], v[7] ? 5 : 4], 4 * i);
    g.setAttribute('carFinish', new THREE.BufferAttribute(finish, 4, true));
    g.setAttribute('carWheel', new THREE.BufferAttribute(wheel, 4));
    // (one box a car and not its body and its roof: the road works out every box for every lamp near it, and the roofs
    // were half of that, 0.8 ms in a queue at 1080p; the top of the one is where its shadow is as long as the two's behind the car)
    const [body, roof] = measureCar(new THREE.Mesh(g, new THREE.MeshBasicMaterial())) ?? [], up = 0.35 * (roof?.half.y ?? 0);
    this.boxes.push(body ? [{ center: body.center.setY(body.center.y + up), half: body.half.setY(body.half.y + up), tyres: m.tyres.length === 4 ? m.tyres : undefined }] : []);
    return g;
  }

  /** a quad a lamp: heads, tails, indicators in front and behind, left and right each */
  private lampMaterial() {
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    mat.name = 'town-lamps';
    const k: N = positionGeometry.z, lamp: N = (uniformArray(this.lampAt).setName('townLampAt') as N).element(int(kind.mul(8).add(k).add(0.5)));
    const is = (a: number, b: number): N => step(a - 0.5, k).mul(step(k, b + 0.5));
    const isHead = is(0, 1), isTail = is(2, 3), isBlink = is(4, 7), forward: N = isHead.add(is(4, 5));
    // (0: left, 1: right; both for the hazard lights)
    const side: N = k.mod(2), on: N = select(blink.greaterThan(1.5), float(1), select(blink.greaterThan(0.5), side, select(blink.lessThan(-0.5), float(1).sub(side), float(0))));
    const P: N = now(lamp.xyz).toVar(), to: N = P.sub(cameraPosition).toVar(), ray: N = normalize(to).toVar(), dist: N = (cameraViewMatrix as N).mul(vec4(P, 1)).z.negate().toVar();
    const facing: N = dot(fwd.xyz.mul(forward.mul(2).sub(1)), ray.negate());
    // a lamp shines where it faces, an indicator far to the side too
    const face: N = mix(smoothstep(0.04, 0.7, facing), smoothstep(-0.25, 0.35, facing), isBlink);
    // tail lamps: lit up to 0.35, braking at 1
    const bright: N = isHead.mul(heads).mul(level('head')).add(isTail.mul(mix(tails.div(0.35).mul(level('tail')), level('brake'), smoothstep(0.4, 1, tails)))).add(isBlink.mul(on).mul(level('blink')));
    const px: N = lamp.w.mul(900).div(max(dist, 0.5)), shown: N = bright.mul(face).greaterThan(0.004).and(dist.greaterThan(0.6));
    // close up the lenses themselves shine (an indicator has none of its own)
    const glare: N = mix(isHead.mul(0.3).add(isTail.mul(0.08)).add(isBlink.mul(0.9)), float(1), smoothstep(4, 26, dist));
    const tone: N = mix(vec3(HEAD_COOL.r, HEAD_COOL.g, HEAD_COOL.b), vec3(HEAD_WARM.r, HEAD_WARM.g, HEAD_WARM.b), step(0.62, more.z)).mul(isHead).add(vec3(TAIL.r, TAIL.g, TAIL.b).mul(isTail)).add(vec3(AMBER.r, AMBER.g, AMBER.b).mul(isBlink));
    const lit: N = vary(tone.mul(bright).mul(face).mul(lightTransmission(P)).mul(saturate(px.div(1.6))).mul(glare)), q: N = vary(positionGeometry.xy);
    const high: N = select(shown, clamp(px, 1.6, 44).div(1080).mul(2).mul(dist).div((cameraProjectionMatrix as N).element(1).y), float(0));
    const right: N = (cameraWorldMatrix as N).element(0).xyz, up: N = (cameraWorldMatrix as N).element(1).xyz;
    // (in front of the lens on the way to the eye)
    mat.positionNode = P.sub(ray.mul(min(0.14, dist.mul(0.1)))).add(right.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).mul(high));
    const r2: N = dot(q, q).mul(4);
    mat.colorNode = vec4(lit.mul(exp(r2.mul(-7)).add(exp(r2.mul(-2.2)).mul(0.35)).mul(saturate(float(1).sub(r2)))), 1) as never;
    this.trash.push(mat);
    return mat;
  }

  /** on the road round a vehicle: the dark under it, the light of its lamps before it, red behind it */
  private groundMaterial() {
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    mat.name = 'town-light';
    const heads: N = at.w, tails: N = fwd.w, under: N = left.w, box: N = data('carSize'), land = [data('landA'), data('landB'), data('landC')], row: N = positionGeometry.y, side: N = positionGeometry.x;
    // the rows: behind it, its tail, its nose, then the places the ground was measured at; its height left and right of the middle at each
    const pick = (list: N[]): N => list.reduce((s, v, i) => s.add(v.mul(step(i - 0.5, row).mul(step(row, i + 0.5)))), float(0));
    const z: N = pick([box.y.sub(1.7), box.y, box.x, ...LAY.map((m) => box.x.add(m))]).toVar(), half: N = pick([box.z.add(0.9), box.z.add(0.9), box.z.add(0.9), float(2.7), float(4.7), float(6.6)]).toVar();
    const l: N = pick([land[0].x, land[0].z, land[1].x, land[1].z, land[2].x, land[2].z]), r: N = pick([land[0].y, land[0].w, land[1].y, land[1].w, land[2].y, land[2].w]), x: N = side.mul(half).toVar();
    const flat = (v: N): N => normalize(vec3(v.x, 0, v.z)), P: N = at.xyz.add(flat(left).mul(x)).add(flat(fwd).mul(z)).add(vec3(0, l.add(r).mul(0.5).add(l.sub(r).mul(0.5).mul(x)).add(0.005), 0)).toVar();
    // Towards the eye along the line of sight until it is 7 cm higher: the picture is the same, and the road does not hide
    // it (its long triangles lie up to 4 cm over or under the ground the vehicles stand on: what lay 2 cm up was gone there).
    // Who is under that road (it lies on a bridge) sees nothing of it: moved towards them it hung as a black board under the deck.
    const eye: N = cameraPosition.sub(P), high: N = dot(eye, cross(fwd.xyz, left.xyz));
    mat.positionNode = P.add(eye.mul(min(float(0.07).div(max(high, 0.5)), 0.12).mul(step(0, high))));
    const q: N = vary(vec2(x, z)), size: N = vary(box), clear: N = vary(lightTransmission(P)), lv: N = vary(vec3(heads, tails, under));
    const dx: N = abs(q.x).sub(size.z.sub(0.22)), dz: N = max(q.y.sub(size.x.sub(0.25)), size.y.add(0.25).sub(q.y)), d: N = max(vec2(dx, dz), 0).length().add(min(max(dx, dz), 0));
    // (as the road works it out for the nearest: dark up to the outline, d = 0.22, and a faint band beside it)
    const dark: N = mix(smoothstep(1.1, 0.2, d).mul(0.22), 1, smoothstep(0.6, 0.15, d)).mul(level('under')).mul(lv.z);
    // (`size.w`: m to the one before it, who stands in the light)
    const t: N = max(q.y.sub(size.x), 0), wide: N = t.mul(0.2).add(0.72), side2: N = q.x.div(wide).toVar(), beam: N = exp(side2.mul(side2).negate()).mul(smoothstep(0.4, 3.2, t)).mul(smoothstep(15, 8, t)).mul(smoothstep(size.w.add(0.1), size.w.sub(0.9), t)).div(t.mul(t).mul(0.02).add(1));
    const b: N = max(size.y.sub(q.y), 0), red: N = exp(q.x.mul(q.x).mul(-1.1)).mul(smoothstep(0.02, 0.3, b)).mul(smoothstep(1.7, 0.7, b));
    const wet: N = wetness;
    // (light alone, added to the picture, knows no stones: the road before a car lay under a smooth pale veil. More than half of it now goes by what the road
    // there sends back already, `more`)
    const pool: N = beam.mul(lv.x).mul(level('pool')).toVar(), more: N = pool.mul(20).mul(float(1).sub(wet.mul(0.6)));
    const light: N = vec3(1, 0.95, 0.88).mul(pool.mul(0.4)).add(vec3(1, 0.06, 0.03).mul(red.mul(lv.y).mul(level('red')))).mul(float(1).sub(wet.mul(0.6)));
    mat.colorNode = vec4(light.mul(clear), dark.sub(more).mul(clear)) as never;
    this.trash.push(mat);
    return mat;
  }

  /**
   * The lines between parked vehicles' bays. Nothing lights them: paint throws back so many times what the asphalt under
   * it does, so what the picture holds there already is multiplied.
   */
  private bayMaterial() {
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    mat.name = 'parking-lines';
    mat.userData.reactive = 0;
    const a: N = data('bayA').xyz, b: N = data('bayB').xyz, way: N = b.sub(a), f: N = positionGeometry.y, x: N = positionGeometry.x, across: N = normalize(vec3(way.z.negate(), 0, way.x));
    // (never thinner than a pixel, however flat it is seen; so much paler then)
    const to: N = mix(a, b, f).sub(cameraPosition).toVar(), far: N = to.length().toVar(), flat: N = dot(across, to).div(far), px: N = (cameraProjectionMatrix as N).element(1).y.mul(540).div(far).mul(float(1).sub(flat.mul(flat)).add(flat.mul(to.y).div(far).pow2()).sqrt());
    const wide: N = max(float(0.055), min(float(0.62).div(px), 0.3)).toVar(), P: N = mix(a, b, f).add(across.mul(x.mul(wide))).add(vec3(0, 0.03, 0)).toVar();
    // (a yard's ground is drawn to 7 cm only)
    mat.positionNode = P.add(cameraPosition.sub(P).mul(0.016));
    // worn where the wheels cross it, thinner than a pixel far away; the wet road is nearly as bright as they are
    const at: N = vary(P.xz), worn: N = mx_noise_float(at.mul(2.3)).mul(0.35).add(mx_noise_float(at.mul(19)).mul(0.3)).add(0.62), wet: N = wetness;
    mat.colorNode = vec4(vec3(2.9, 2.85, 2.7).mul(saturate(worn)).mul(vary(smoothstep(95, 70, far).mul(float(0.055).div(wide)))).mul(float(1).sub(wet.mul(0.62))), 1) as never;
    this.trash.push(mat);
    return mat;
  }
  /** the lines round the player, when others are there than before */
  stripe(p: Parked) {
    if (p.stamp === this.bayStamp) return;
    this.bayStamp = p.stamp;
    const { bays } = this;
    bays.n = 0;
    for (let i = 0; i < p.count; i++) {
      const o = bays.add();
      if (o < 0) break;
      for (let k = 0; k < 3; k++) (bays.data[o + k] = p.lines[6 * i + k]), (bays.data[o + 4 + k] = p.lines[6 * i + 3 + k]);
    }
    bays.commit();
  }

  /** the time of day: lamps by night and in the rain, a few by day */
  dress(p: { lampsOn: number; rain: number }) {
    (this.lampsOn = p.lampsOn), (this.rain = p.rain), (this.shows = p.lampsOn > 0.5 || p.rain > 0.5 ? 1 : 0);
  }

  /** A frame: `seconds` = the clock everybody shares (the indicators' beat). */
  update(cars: readonly Car[], seconds: number, dt: number, camera: THREE.Camera | undefined) {
    const { close, mid, away, casters, roofs, lamps, ground, count } = this, prev = this.frame++, night = this.lampsOn > 0.5 || this.rain > 0.5, ease = 1 - Math.exp(-dt / 0.05);
    if (camera) this.frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    for (const b of [...close, mid, away, lamps, ground]) b.n = 0;
    if (casters) casters.n = 0;
    if (roofs) roofs.n = 0;
    this.cars = cars;
    for (const c of cars) {
      let l = this.looks.get(c);
      if (!l) this.looks.set(c, (l = new Look(c, this.paints[c.type])));
      if (Number.isNaN(c.y)) continue;
      const r = l.record, parked = c.home !== null;
      // ---- where it is, and where it was (one that has stood still for two frames keeps its numbers)
      if (l.frame === prev) r.copyWithin(12, 0, 3), r.copyWithin(16, 4, 7), r.copyWithin(20, 8, 11);
      if (l.frame !== prev || c.mode !== MODE.parked || r[0] !== c.x || r[1] !== Math.fround(c.y) || r[2] !== c.z) {
        const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), sh = Math.sin(c.heading), ch = Math.cos(c.heading), cr = Math.cos(c.roll), sr = Math.sin(c.roll);
        _f.set(sh * cp, sp, ch * cp), _l.set(ch, 0, -sh), _u.crossVectors(_f, _l);
        _l.multiplyScalar(cr).addScaledVector(_u, sr);
        (r[0] = c.x), (r[1] = c.y), (r[2] = c.z), (r[3] = c.spin), (r[4] = _f.x), (r[5] = _f.y), (r[6] = _f.z), (r[7] = c.steer), (r[8] = _l.x), (r[9] = _l.y), (r[10] = _l.z);
        if (l.frame !== prev) r.copyWithin(12, 0, 3), r.copyWithin(16, 4, 7), r.copyWithin(20, 8, 11);
      }
      l.frame = this.frame;
      // ---- its lamps
      const waits = c.mode === MODE.parked && c.home!.waits && night, on = waits ? -1 : !parked && (night || c.indoors || l.early < 0.1) ? 1 : 0, back = c.brake ? 1 : on ? 0.35 : 0;
      if (Number.isNaN(l.head)) (l.head = on), (l.tail = back);
      (l.head += (on - l.head) * ease), (l.tail += (back - l.tail) * ease);
      const phase = (seconds / BLINK + ((c.id * 0.618034) % 1)) % 1;
      l.back += ((this.frame - l.litAt < 6 ? l.lit : 0) - l.back) * ease;
      (r[11] = l.head), (r[15] = l.tail), (r[23] = phase < 0.5 ? c.blink : 0), (r[28] = c.nod), (r[29] = c.lean), (r[31] = l.back * this.shows);
      // ---- into which meshes it goes
      if (casters && c.far < 110) push(casters, r);
      const wide = c.kind.length * 0.5;
      const seen = !camera || (_sphere.center.set(c.x, c.y + 0.8, c.z), (_sphere.radius = wide + 0.6), this.frustum.intersectsSphere(_sphere));
      l.near = c.far < this.from[c.type] + (l.near ? KEEP : 0) && close[c.type].n < FEW;
      if (seen) push(l.near ? close[c.type] : c.far < FAR ? mid : away, r);
      if (seen && roofs && c.type === this.roofed && !l.near) push(roofs, r);
      if (seen && (!parked || waits || c.blink)) push(lamps, r);
      if (!parked && c.far < GROUND && (c.id + this.frame) % 4 === 0) this.before(c, l, cars);
      if (c.far < (parked ? DARK : GROUND) && (seen || (_sphere.radius = wide + 17, this.frustum.intersectsSphere(_sphere)))) this.light(ground, c, l);
    }
    for (const b of [...close, mid, away, lamps, ground]) b.commit();
    casters?.commit(), roofs?.commit();
    count.near = close.reduce((s, b) => s + b.n, 0), (count.mid = mid.n), (count.far = away.n), (count.casters = casters?.n ?? 0), (count.lit = ground.n);
    this.shade(cars);
  }

  /** Who stands in the light of its lamps, a queue's next one: the light ends there, on his tail. */
  private before(c: Car, l: Look, cars: readonly Car[]) {
    const r = l.record, fx = r[4], fz = r[6], half = c.build.nose;
    let gap = AHEAD, who: Car | null = null;
    for (const q of cars) {
      const dx = q.x - c.x, dz = q.z - c.z, s = dx * fx + dz * fz;
      if (s < half || s > half + AHEAD + 6 || Math.abs(dx * fz - dz * fx) > 1.5 || q === c) continue;
      const d = s - half - q.kind.length / 2;
      if (d < gap) (gap = Math.max(0, d)), (who = q);
    }
    l.gap = who ? gap : 99;
    const b = who && this.looks.get(who);
    if (b && l.head > 0.5) (b.lit = 1 / (1 + (gap * gap) / 14)), (b.litAt = this.frame);
  }

  /** the ground it lights, and shades */
  private light(b: Batch, c: Car, l: Look) {
    const o = b.add();
    if (o < 0) return;
    const d = b.data, r = l.record, { build } = c, half = c.kind.length / 2, slot = this.shades.get(c)?.shadeSlot ?? -1;
    d.set(r.subarray(0, 11), o);
    (d[o + 3] = Math.max(0, l.head) * this.shows), (d[o + 7] = l.tail * this.shows);
    // (the nearest ones' shade the road works out itself)
    d[o + 11] = (1 - (slot >= 0 ? shadeWeight(slot) : 0)) * Math.min(1, (GROUND - c.far) / 25);
    // the ground under its axles, and ahead where that is known (m over the middle)
    const tan = Math.tan(c.pitch), side = Math.tan(c.roll);
    for (let i = 0; i < 6; i++) {
      const z = i < 3 ? [-half - 1.7, -half, half][i] : half + LAY[i - 3], k = 2 * (i - 3), known = i > 2 && !Number.isNaN(c.lay[k]);
      (d[o + 12 + 2 * i] = known ? c.lay[k] - c.y : tan * z + side), (d[o + 13 + 2 * i] = known ? c.lay[k + 1] - c.y : tan * z - side);
    }
    (d[o + 24] = build.nose), (d[o + 25] = -half), (d[o + 26] = c.kind.width / 2), (d[o + 27] = l.gap);
  }

  private readonly nearest: Car[] = [];
  private readonly shaded: number;
  /** the nearest ones for `vehicleShade.ts` */
  private shade(cars: readonly Car[]) {
    const { nearest, near, shades, shaded } = this;
    nearest.length = near.length = 0;
    for (const c of cars) if (c.far < SHADED_TO && !Number.isNaN(c.y)) {
      let k = nearest.length;
      if (k === shaded && nearest[k - 1].far <= c.far) continue;
      while (k > 0 && nearest[k - 1].far > c.far) k--;
      nearest.splice(k, 0, c), nearest.length > shaded && nearest.pop();
    }
    for (const [c, s] of shades) if (!nearest.includes(c)) (s.car = null), shades.delete(c), this.spare.push(s);
    for (const c of nearest) {
      let s = shades.get(c);
      if (!s) {
        shades.set(c, (s = this.spare.pop() ?? new Shade()));
        const { root } = s;
        (s.car = c), (s.shade = this.boxes[c.type].map((b) => ({ node: root, ...b })));
      }
      const r = this.looks.get(c)!.record;
      _f.fromArray(r, 4), _l.fromArray(r, 8), _u.crossVectors(_f, _l), _p.fromArray(r, 0);
      s.root.matrix.makeBasis(_l, _u, _f).setPosition(_p);
      s.root.position.copy(_p), (s.root.matrixWorldNeedsUpdate = true);
      near.push(s);
    }
  }

  /** the lamps near a place, for their images in the wet road */
  readonly movingLamps: MovingLamps = (eye, reach, add) => {
    for (const c of this.cars) {
      if (c.far > reach + 6 || Number.isNaN(c.y)) continue;
      const l = this.looks.get(c)!, r = l.record;
      _f.fromArray(r, 4), _l.fromArray(r, 8), _u.crossVectors(_f, _l);
      for (let k = 0; k < 4; k++) {
        const v = this.lampAt[8 * c.type + k], front = k < 2, level = front ? l.head : l.tail;
        if (level < 0.02) continue;
        _p.fromArray(r, 0).addScaledVector(_l, v.x).addScaledVector(_u, v.y).addScaledVector(_f, v.z);
        if (_p.distanceTo(eye) > reach) continue;
        if (front) _c.copy(r[30] > 0.62 ? HEAD_WARM : HEAD_COOL).multiplyScalar(LAMPS.head);
        else _c.copy(TAIL).multiplyScalar(level > 0.4 ? LAMPS.brake : LAMPS.tail);
        add(front, _p, front ? _f : _u.copy(_f).negate(), _c, 1);
        if (!front) _u.crossVectors(_f, _l);
      }
    }
  };

  dispose() {
    for (const m of this.group.children) (m as THREE.Mesh).geometry.dispose();
    for (const t of this.trash) t.dispose();
    this.group.clear();
  }
}

function push(b: Batch, r: Float32Array) {
  const o = b.add();
  if (o >= 0) b.data.set(r, o);
}

/** m: the radius of a kind's wheels */
const wheelOf = (k: Kind) => k.wheel ?? CAR_SPECS[k.id as CarId].wheelRadius;

/** whether a corner of a model takes its picture from a part of the texture that differs from one vehicle to the next */
const lies = (uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, [u0, v0, u1, v1]: number[]) => uv.getX(i) > u0 - 1e-3 && uv.getX(i) < u1 + 1e-3 && uv.getY(i) > v0 - 1e-3 && uv.getY(i) < v1 + 1e-3;
/** of a taxi the lamp on its roof: the wrapped one's corners are too far apart for it */
function roofOnly(g: THREE.BufferGeometry, m: TrafficModel) {
  const out = new THREE.BufferGeometry(), on = g.getAttribute('uv'), v = m.variants.find((q) => q[7] === 2)!, ix = g.index!.array, kept: number[] = [];
  for (let i = 0; i < ix.length; i += 3) if ([0, 1, 2].every((k) => lies(on, ix[i + k], v))) kept.push(ix[i], ix[i + 1], ix[i + 2]);
  const used = [...new Set(kept)], at = new Map(used.map((c, i) => [c, i]));
  for (const [name, a] of Object.entries(g.attributes)) {
    if (RECORD.includes(name)) continue;
    const from = a as THREE.BufferAttribute, array = new (from.array.constructor as Float32ArrayConstructor)(used.length * from.itemSize);
    used.forEach((c, i) => array.set((from.array as Float32Array).subarray(c * from.itemSize, (c + 1) * from.itemSize), i * from.itemSize));
    out.setAttribute(name, new THREE.BufferAttribute(array, from.itemSize, from.normalized));
  }
  out.setIndex(kept.map((c) => at.get(c)!));
  return out;
}

/** a kind's measures for the traffic, from its model */
function buildOf(m: TrafficModel, k: Kind, radius: number): Build {
  const { position } = m.vertices, box = new THREE.Box3().setFromBufferAttribute(position), front = (m.tyres[0].foot.z + m.tyres[1].foot.z) / 2, rear = (m.tyres[2].foot.z + m.tyres[3].foot.z) / 2;
  return { nose: Math.min(box.max.z, k.length / 2 + 0.2), front, rear, track: Math.abs(m.tyres[0].foot.x - m.tyres[1].foot.x) / 2, radius, height: Math.min(box.max.y, 3.6) };
}

/** a kind's colours: linear, and how much of a metal the paint is */
function paintsOf(k: Kind): number[][] {
  const spec = CAR_SPECS[k.id as CarId], list = k.paints ?? trafficPaints(spec);
  return list.map((hex) => {
    // (of the town's own the greys are metallic, black, white and the firms' colours plain)
    _c.set(hex);
    const grey = Math.max(_c.r, _c.g, _c.b) - Math.min(_c.r, _c.g, _c.b) < 0.06 && _c.g > 0.02 && _c.g < 0.62;
    const f = k.town ? (grey ? 'metallic' : 'solid') : paintFinishOf(spec, hex).finish;
    return [_c.r, _c.g, _c.b, f === 'metallic' ? 1 : f === 'pearl' ? 0.25 : 0.03];
  });
}

/** the wrapped body's corners: their numbers and where each lies in the picture */
function wrapGeometry(step: number) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(CORNERS * 4), p = new Float32Array(CORNERS * 3);
  for (let f = 0; f < FACES; f++) {
    const [n, m] = size(f);
    for (let v = 0; v <= m; v++) for (let u = 0; u <= n; u++) {
      const c = corner(f, u, v), [x, y] = texel(f, u / n, v / m);
      a.set([c, x, y, f < 3 ? u / n : f === 3 ? 1 : 0], 4 * c);
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(p.slice(), 3));
  g.setAttribute('wrapAt', new THREE.BufferAttribute(a, 4));
  g.setIndex(new THREE.BufferAttribute(triangles(step), 1));
  return g;
}

/** eight quads: x, y −½ … ½, z = which lamp */
function lampGeometry() {
  const g = new THREE.BufferGeometry(), p: number[] = [], q: number[] = [];
  for (let k = 0; k < 8; k++) p.push(-0.5, -0.5, k, 0.5, -0.5, k, 0.5, 0.5, k, -0.5, 0.5, k), q.push(4 * k, 4 * k + 1, 4 * k + 2, 4 * k, 4 * k + 2, 4 * k + 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.setIndex(q);
  return g;
}
/** a line on the ground: x −1 and 1 across, y 0 and 1 along */
function bayGeometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)), g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
/** a strip of six rows: x −1, 0, 1 across, y = which row */
function groundGeometry() {
  const g = new THREE.BufferGeometry(), p: number[] = [], q: number[] = [];
  for (let k = 0; k < 6; k++) p.push(-1, k, 0, 0, k, 0, 1, k, 0);
  for (let k = 0; k < 5; k++) for (let i = 0; i < 2; i++) q.push(3 * k + i, 3 * k + i + 1, 3 * k + i + 4, 3 * k + i, 3 * k + i + 4, 3 * k + i + 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.setIndex(q);
  return g;
}
