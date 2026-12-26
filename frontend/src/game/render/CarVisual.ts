import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, clamp as clampNode, dot, normalView, positionViewDirection, pow, uv, vec3, vec4 } from 'three/tsl';
import type { CarSpec } from '../vehicle/carSpecs';
import { trainCars, trainNoseZ } from '../vehicle/trains';
import { kindOf, lampColorOf, traitsOf } from '../vehicle/kinds';
import type { VehicleSim } from '../vehicle/VehicleSim';
import { RidePose } from '../vehicle/ride';
import { poseShell } from './rideClearance';
import { reverseSockets, TAIL_LEVEL, wireOptics } from './rearOptics';
import type { RearLamp } from './rearGround';
import { insideGlass, sameSurroundings } from './carSurface';
import { buildCar, paintFinish, paintParts, type CarRig } from './CarModel';
import { clamp, damp } from '../util/math';
import { beamCones, type VolumeSpot } from './volumetricLights';
import { HEADLIGHT, type BeamLamps } from './LightRig';
import { LAMP_SHARE } from './lampShare';
import { BEAM } from './beamPattern';
import { drawIn, measureBox, measureCar, measuringCar, type ShadeBody, type ShadeBox } from './vehicleShade';
import { ROACH_BODY } from './RoachModel';
import { motionBox, type MotionBody, type MotionBox } from './motionBlur';
import { addShadowHulls, namedModel, throwsShadow } from './shadowHull';
import { joinWheels } from './wheelDraw';
import { DRAW_ORDER } from './drawOrder';
import { perObject } from './ownRefresh';
import { releaseVehicleTemplate } from './vehicleCache';

const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _aim = new THREE.Vector3(), _up = new THREE.Vector3();
const AXIS_Y = new THREE.Vector3(0, 1, 0), AXIS_X = new THREE.Vector3(1, 0, 0);
// Count the meshes as built, including shared shadow hulls and ghosts. Disposing a compile copy must not
// destroy a buffer that another visual is still drawing or compiling.
const geometryUsers = new WeakMap<THREE.BufferGeometry, number>();
/** a vehicle with one headlamp (the motorcycles) against a pair's level (`HEADLIGHT.intensity`) */
const SINGLE_LAMP = 0.55;
/**
 * How far out (m) a vehicle's lamps count as one point at the least (`BeamLight.near`). Optics would say 5 m for a
 * car's pair (where the two hot spots have run into one) and 2 m for a single lens; with that, whatever stood in
 * the hot spot within 20 m (the rail at a hairpin, a wall, the car ahead) got four times a street lamp's pool and
 * was a white slab with a halo, as it is in a photograph on main beam. The picture has one exposure, set for the
 * street lamps: the near field is held down instead (the reviews of 12-16, which also takes the blob off the road
 * before the nose). 12 m still left the galvanised rail a hairpin puts 6 m before the nose burnt out under the street
 * lamps' light (tenrou / kirifuri night 02-hairpin: 290 / 150 px at 250 of 255 and more, v3.4.1 had 69 / 58); at
 * 15 m it is 44 / 30, and the road has 38 % of the optics' light at 10 m, 68 % at 20 m, 89 % at 40 m (12 m: 51 %,
 * 78 %, 93 %).
 */
const NEAR_FIELD = 15;
/** how fast the lamps go from main beam to dipped and back (1/s: most of the way in 0.3 s) */
const DIP_RATE = 8;
/**
 * The share of the beam that lamps under `LIGHTS_ON` throw (daytime: running lights). The game's light levels are a
 * night's: next to the dawn's sun a full beam lit the road before the car brighter than the sun did. Running lights give
 * a road in the sun some 5 lx beside its 20 000 and more: nothing of them may be seen on it (0.2 until 12-26: a warm pool
 * went before the car in broad daylight). Not 0: the light stays in the set.
 */
const DAY_BEAM = 0.002;
/**
 * A pair of tail lamps' light on what is behind the vehicle (spray, smoke, rain: `fx/particleLight.ts`) in the street
 * lamps' units, which are about real candela (`lampField.ts`: the road under a lamp gets about the 20 lx a real one
 * does): position lamps of ~10 cd, stop lamps of ~80. These levels drive particles. The pavement uses `rearGround`.
 * Until 12-17 they were in the headlights' units (`HEADLIGHT.intensity`, about a twentieth of real
 * candela, held down so that one exposure holds the hot spot and the lamps' pools): 0.5 / 4 gave a puff 2 m behind
 * the bumper a fiftieth of a street lamp's light, and the spray behind a car on an unlit road was not seen at all,
 * not even red. 10 / 80 (12-17, fix-1) then stood as dense red blobs behind the car at 120 km/h, braking as a red
 * cloud over the lower third of the picture; 5 / 40 (the low end of ECE R7's position and stop lamps, the ratio
 * kept) reads as a red mist that thickens under the brakes (strip at 10 / 5 / 3 and 80 / 40 / 25 on the same rain
 * frames, Oboro s 1934 unlit and s 1086 under a lamp). Live for a probe: `game.tailLamp`.
 */
export const TAIL_LAMP = { lit: 5, brake: 40 };
/** headlight level from which pop-up lamps open and position lamps count as "on" (below: daytime) */
const LIGHTS_ON = 0.75;
/**
 * The headlights flashed at somebody (`flash`): the lamps' glow × `glow` (× `rest` between two flashes at night; at
 * × 2.6 nobody who came the other way saw it, 12-24), the beam's level at night (more than this is a white slab of
 * the car ahead) and by day (the sun is brighter than the lamps: `DAY_BEAM`), and the glow of a pop-up car's bumper
 * lamps while its headlamps are folded away.
 */
const FLASHED = { glow: 10, rest: 0.4, beam: 1.35, day: 0.6, bumper: 14 };
/** a lamp that is out but may be lit while somebody drives: three.js keys a shader by whether a number is exactly 0 */
const OUT = 1e-3;
/** pop-up pod: width, height, depth (m); hinge angle closed / open (rad, + = folded into the bonnet) */
const POD = { w: 0.36, h: 0.13, d: 0.25, closed: 1.45, open: -0.06 };

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
/** a cone's brightness: its own `userData.beamLevel`, read as it is drawn */
const beamLevel: N = perObject((cone) => (cone?.userData.beamLevel as number | undefined) ?? 0);
let beamColour: N = null;
/**
 * The beam cones' colour: ONE node for every vehicle's cones. A node is part of a shader's key by its id: with a
 * node (a uniform) per vehicle, every vehicle shown built the cones' two shaders again (6–15 ms each, 11-19).
 */
function beamColourNode(): N {
  if (!beamColour) {
    // brightest seen along the cone's wall, fading to nothing at its far rim. The clamp matters: interpolation
    // leaves v a hair below 0 at the rim, pow() of a negative base is NaN, and one NaN pixel spread by the bloom
    // blur blacked out the whole frame
    const edge = pow(abs(dot(normalView, positionViewDirection)), 1.5);
    // (with the lights' glow in the haze on, that pass draws the beams: render/volumetricLights.ts)
    const a = pow(clampNode(uv().y, 0, 1), 2.2).mul(edge).mul(beamLevel).mul(beamCones);
    beamColour = vec4(vec3(1, 0.93, 0.8).mul(a), 1);
  }
  return beamColour;
}

/** Pose source for a car visual: a live simulation or a ghost replay. */
export interface CarPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  /** Measured body and wheel pose in an immediate replay. */
  ride?: RidePose;
  wheelRotations?: number[];
  steer?: number;
  braking?: boolean;
  reversing?: boolean;
  /** a fighter's engines (the flames), when no simulation is behind the pose */
  engines?: { spool: number; afterburner: number };
  /** a creature airborne in a remote pose (Edwards take-off: opens & beats the wings) */
  airborne?: boolean;
}

/**
 * Renderable car: procedural model + headlight spotlights + beam cones.
 * The visual pose is interpolated between physics steps.
 */
export class CarVisual implements ShadeBody, MotionBody {
  readonly rig: CarRig;
  readonly root: THREE.Group;
  readonly spec: CarSpec;
  /** the body colour (a train's or the cockroach's livery swatch) */
  color: string | undefined;
  /**
   * Where the headlights' real light starts and what it is aimed at; the light itself is one of the game's pooled
   * spots (render/LightRig.ts): one per vehicle, so it starts between the lamps, at their height, just ahead of
   * the nose (inside the body the shell would throw its shadow over all of it).
   */
  private lampOrigin: THREE.Object3D | null = null;
  private lampAim: THREE.Object3D | null = null;
  /** the lamps themselves, in the frame of what they hang on: where the glow in the haze starts (a cone each) */
  private lampSources: THREE.Vector3[] = [];
  private lampParent: THREE.Object3D | null = null;
  /** the lamps' level (1 = night, `setHeadlights`), their light's colour and `BeamLight.near` */
  private beamLevel = 0;
  private readonly lampColor = new THREE.Color(HEADLIGHT.color);
  private lampNear = NEAR_FIELD;
  private lampShare = 1;
  /** whether the dipped cut-off rises towards the kerb: the kind's (`KindTraits.kink`) */
  private readonly lampKink: number;
  /** dipped (`Game.updateBeams` says when): asked for, and how far the lamps have followed (0 = main beam … 1) */
  private dipAsked = false;
  private dipped = 0;
  /** the lamps are being flashed: how far the main beam is on now (null: they are not) */
  private flashed: number | null = null;
  /** how far behind its origin the vehicle ends (m): a train's origin is its leading bogie, three cars ahead of its tail */
  readonly tail: number;
  private beams: THREE.Mesh[] = [];
  private readonly ride = new RidePose();
  private readonly hubs: number[];
  /** Origin at the road, below the simulation centre. On a car the shell carries all lamp anchors. */
  readonly shell: THREE.Object3D;
  private ghostMaterials: THREE.Material[] = [];
  readonly rideHeight: number;
  /** retractable headlamp pods (hinges), their lens material and opening state 0..1 */
  private pods: THREE.Object3D[] = [];
  private podLens: THREE.MeshStandardMaterial | null = null;
  /** hinge angles; runtime pods are hidden while folded, the model's own fold into the bonnet */
  private podAngles = { closed: POD.closed, open: POD.open };
  private podHide = true;
  private podOpen = 0;
  private podTarget = 0;
  private lightLevel = 0;
  /** tail lamp glow when not braking (position lamps at night) */
  private tailBase = TAIL_LEVEL.day;
  private braking = false;
  /** Reverse, centre stop lamp, rear plate. Read through one per-object uniform. */
  private readonly rearLights = new THREE.Vector3();
  private readonly reverseLamps: THREE.Vector3[];
  /** the live sim this visual follows (a bike's wheelie / stoppie), if any */
  private live: VehicleSim | null = null;
  private engines: { spool: number; afterburner: number } | null = null;
  /**
   * What the vehicle's shade on the ground is worked out from (`render/vehicleShade.ts`), measured on the model the
   * first time it is needed, before the suspension moves. A car's vertices are read once per model
   * (5–10 ms, the very first time up to 100: `measureShade` does it in pieces), usually by `Game.prepareRace`'s copy
   * before a race.
   */
  get shade(): readonly ShadeBox[] {
    if (this.shadeBoxes) return this.shadeBoxes;
    const boxes = shadeBoxes(this.root, this.rig, this.spec, this.rideHeight, this.hubs);
    // (nothing to measure yet: asked again next time)
    if (boxes.length) this.shadeBoxes = boxes;
    return boxes;
  }
  private shadeBoxes: ShadeBox[] | null = null;
  /**
   * `shade`, worked out before it is asked for: the first car of a model a piece at a time, `pause` between them (it
   * says false once nobody wants it any more). The vehicle must not move meanwhile.
   */
  async measureShade(pause: () => Promise<boolean>) {
    if (!this.shadeBoxes && kindOf(this.spec) === 'car' && !CAR_BOXES.has(carBoxesKey(this.rig, this.spec))) {
      const steps = measuringCar(this.root);
      for (;;) {
        const s = steps.next();
        if (s.done) {
          keepCarBoxes(this.root, this.rig, this.spec, this.rideHeight, s.value);
          break;
        }
        if (!(await pause())) return;
      }
    }
    void this.shade;
  }
  mirrorAppearance(colour: THREE.Vector4, bulbs: THREE.Vector4[], first: number) {
    const { materials, anchors } = this.rig;
    const paint = materials.paint.color;
    const lit = kindOf(this.spec) === 'car' && (this.braking || this.lightLevel >= LIGHTS_ON);
    colour.set(paint.r, paint.g, paint.b, lit ? 1 : 0);
    if (!lit) return;
    this.shell.updateWorldMatrix(true, false);
    const pair = (lamps: THREE.Vector3[], level: number, k: number) => {
      for (let j = 0; j < 2; j++) {
        const slot = bulbs[first + k + j];
        if (!lamps[j]) slot.w = 0;
        else {
          _p.copy(lamps[j]).applyMatrix4(this.shell.matrixWorld);
          slot.set(_p.x, _p.y, _p.z, level);
        }
      }
    };
    pair(anchors.taillights, this.braking ? 5 : 1.2, 0);
    pair(anchors.headlights, this.lightLevel >= LIGHTS_ON ? 4 : 0, 2);
  }

  /**
   * What the title's and the replay's motion blur takes for the vehicle (`render/motionBlur.ts`): a box round all of
   * it (its wheels, mirrors and gun too: whatever is outside streaks with the world), a train's per car, a
   * motorcycle's in the frame that leans; measured the first time the blur lists it.
   */
  get motion(): readonly MotionBox[] {
    const boxes = this.motionBoxes ?? this.measureMotion();
    const box = boxes[0];
    if (box?.wheels?.length) {
      // A spinning tyre's transformed bounding box reaches below the road by a different
      // amount at each angle. Use the actual suspension contacts instead. Allow half the
      // difference again for the overhangs, and 55 mm for the road's curvature between them.
      let high = 0, low = 0;
      for (let i = 0; i < this.rig.wheels.length; i++) {
        const stroke = this.rig.wheels[i].pivot.position.y - this.hubs[i];
        high = Math.max(high, stroke);
        low = Math.min(low, stroke);
      }
      // A hard landing can lift the shell beyond the blur box's 100 mm margin.
      const top = this.motionRoof + this.rig.body.position.y;
      const floor = -this.rideHeight + Math.min(0.22, 0.055 + high + 0.5 * (high - low));
      box.center.y = (top + floor) * 0.5;
      box.half.y = (top - floor) * 0.5;
    }
    return boxes;
  }

  private measureMotion() {
    const boxes: MotionBox[] = [];
    const add = (b: ShadeBox | null) => void (b && boxes.push(motionBox(b.node, b.center, b.half)));
    if (this.rig.train) for (const car of this.rig.train.cars) add(measureBox(car, car));
    else if (this.rig.bike && this.rig.lampParent) add(measureBox(this.rig.lampParent));
    else add(measureBox(this.root));
    if (boxes[0] && this.rig.fromModel && kindOf(this.spec) === 'car') {
      this.motionRoof = boxes[0].center.y + boxes[0].half.y - this.rig.body.position.y;
      const tyres = this.shade[0]?.tyres;
      if (tyres) boxes[0].wheels = tyres.flatMap((tyre, i) => {
        const { pivot, spin } = this.rig.wheels[i];
        const brake = measureBox(pivot, pivot, { skip: o => o === spin });
        const rim = measureBox(spin, spin, { skip: o => (o as THREE.Mesh).isMesh && !o.name.endsWith('_rim') });
        if (!brake || !rim) return [];
        return [{ pivot, spin, brake, back: -0.38 * tyre.halfWidth, halfWidth: tyre.halfWidth, radius: rim.half.y }];
      });
    }
    if (boxes.length) this.motionBoxes = boxes;
    return boxes;
  }
  private motionBoxes: MotionBox[] | null = null;
  private motionRoof = 0;
  private moveWheels?: () => void;
  /** the slots of the shade's list this vehicle has this frame (`shadeBodies`; −1: none) */
  shadeSlot = -1;
  shadeSlots = 0;

  /** `driven`: somebody sits at the wheel (on the road; not in the garage, the waiting room or a ghost) */
  constructor(spec: CarSpec, opts: { headlights: boolean; shadows: boolean; ghost?: boolean; driven?: boolean; bodyColor?: string; rideHeight: number }) {
    this.spec = spec;
    this.color = opts.bodyColor;
    this.rideHeight = opts.rideHeight;
    this.lampKink = traitsOf(spec).kink;
    this.rig = buildCar(spec, { bodyColor: opts.bodyColor });
    this.reverseLamps = opts.ghost ? [] : reverseSockets(this.rig.root);
    this.root = new THREE.Group();
    this.root.add(this.rig.root);
    this.rig.root.position.y = -opts.rideHeight;
    if (this.rig.driver && opts.driven && !opts.ghost) this.rig.driver.visible = true;
    this.shell = kindOf(spec) === 'car' ? this.rig.body : this.rig.bike?.chassis ?? this.rig.root;
    this.hubs = this.rig.wheels.map(w => w.pivot.position.y);
    this.tail = spec.train ? trainCars(spec.train).reduce((sum, c) => sum + c.length, 0) - trainNoseZ(spec.train) : 2;

    const meshes: THREE.Mesh[] = [];
    this.rig.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    if (!opts.ghost && this.rig.fromModel && kindOf(spec) === 'car') {
      for (const m of meshes) {
        insideGlass(m, this.rig.materials.glass);
        const source = m.material;
        const optic = wireOptics(m, spec.id, this.rearLights);
        if (optic && source === this.rig.materials.taillight) {
          this.rig.materials.taillight = optic as unknown as THREE.MeshStandardMaterial;
        }
      }
    }
    // on our car models (their materials carry the contract's names) only the shell, the glass and the wheels throw
    // shadows: every caster is a draw call in every shadow map, and the lamps, the cabin and the brakes sit inside
    // (a fighter's model is one atlas, `airframe`, a tank's `armor` with its tracks: their lamps and the afterburner's
    // plume throw none); the hulls take them over below
    const sorted = namedModel(meshes);
    for (const m of meshes) {
      m.castShadow = opts.shadows && !opts.ghost && throwsShadow(m, sorted);
      m.receiveShadow = !opts.ghost;
    }

    if (opts.ghost) {
      this.makeGhost();
      // (a ghost is see-through: it throws no shade)
      this.shadeBoxes = [];
    }
    if (this.rig.popUps && !opts.ghost) this.useModelPods(this.rig.popUps);
    else if (spec.popUpLamps && this.rig.fromModel && !opts.ghost) this.buildPods(spec.popUpLamps);

    if (opts.headlights && !opts.ghost) {
      // a train's lamps sit on its leading car, which follows the path and not the simulated bogie's yaw
      const lamps = (this.lampParent = this.rig.lampParent ?? this.shell);
      // the beams come out of the raised pods on pop-up cars
      const sources = this.pods.length ? this.pods.map((h) => new THREE.Vector3(h.position.x, h.position.y + POD.h * 0.55, h.position.z + POD.d)) : this.rig.anchors.headlights;
      // The light comes from where the lamps are (owner 11-12: every vehicle's light started in the wrong place:
      // at one height per kind — above a car's bonnet, at a motorcycle's front wheel, under a train's roof lamps).
      const height = sources.length ? sources.reduce((sum, v) => sum + v.y, 0) / sources.length : traitsOf(spec).lampHeight;
      const lens = sources.length ? Math.max(...sources.map((v) => v.z)) : 2;
      let front = lens + 0.1;
      if (spec.train) {
        // a train's lamps can sit back on a long nose: its light starts at the tip, clear of the body's shadow
        front = trainNoseZ(spec.train) + 0.3;
      } else {
        // just ahead of whatever of the body stands before the lamps (a bumper, a bike's front wheel); a skinned
        // model's box is its rest pose's, in another scale
        const box = new THREE.Box3();
        this.rig.root.traverse((o) => {
          const m = o as THREE.SkinnedMesh;
          if (m.isMesh && !m.isSkinnedMesh) box.expandByObject(m);
        });
        if (!box.isEmpty()) front = Math.max(front, Math.min(box.max.z, lens + 0.6) + 0.05);
      }
      const origin = (this.lampOrigin = new THREE.Object3D());
      const aim = (this.lampAim = new THREE.Object3D());
      origin.position.set(0, height, front);
      // aimed at the road `BEAM.meet` ahead, as a main beam is: just under the horizontal from a car's lamps, lower
      // from lamps that sit higher (it was at a point 0.4 m under the road 30 m ahead: 2° down from a car's lamps,
      // 7° from a train's roof, where the hot spot would light nothing but the road before the cab)
      aim.position.set(0, 0, front + BEAM.meet);
      lamps.add(origin, aim);
      // (two lamps close together glow as one: a Shinkansen's pair on the cab roof)
      const spread = sources.length ? Math.max(...sources.map((v) => v.x)) - Math.min(...sources.map((v) => v.x)) : 0;
      this.lampSources = spread >= 0.5 ? sources.map((v) => v.clone()) : [new THREE.Vector3(0, height, lens)];
      // Two lamps are two beams side by side: straight ahead of the vehicle their hot spots have run into one only
      // where the lamps' distance apart is small against the hot spot's width (`BeamLight.near`: 5 m for a car,
      // more for lamps far apart), and never nearer than the picture's exposure bears
      this.lampNear = Math.max(NEAR_FIELD, spread / 2 / BEAM.hotAcross);
      this.lampColor.set(lampColorOf(spec));
      // (one lamp is half a pair)
      this.lampShare = sources.length === 1 ? SINGLE_LAMP : 1;
      // volumetric-ish beam cones
      // (both faces in one pass: added light does not depend on the order, and three.js draws a see-through
      // two-sided material in two passes, back then front, whose shaders a compile does not build: it builds the
      // one-pass shader, so the first frame that showed the cones built two more, 12-16)
      const beamMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, forceSinglePass: true });
      beamMat.colorNode = beamColourNode();
      for (const hl of sources) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(3.2, 22, 24, 1, true), beamMat);
        cone.userData.beamLevel = 0;
        // apex at the lamp, dipping towards the road 22 m ahead (more from high lamps, e.g. a train's roof lamps)
        const dip = clamp((hl.y - 0.3) / 22, 0.03, 0.15);
        cone.rotation.x = -Math.PI / 2 + dip;
        cone.position.set(hl.x, hl.y - 11 * Math.sin(dip), hl.z + 11 * Math.cos(dip));
        lamps.add(cone);
        this.beams.push(cone);
      }
    }

    // Measure motorcycle tyres before spin inflates their transformed bounds.
    if (this.rig.bike && !opts.ghost) void this.shade;

    // the shadows of the model's parts thrown by merged hulls, now that everything above has measured the parts
    // (`shadowHull.ts`: the same triangles, a draw call per moving part and side in each map)
    if (!opts.ghost && opts.shadows) for (const source of this.rig.hullSources ?? []) addShadowHulls(source);
    if (this.rig.fromModel && !opts.ghost && kindOf(spec) === 'car') this.moveWheels = joinWheels(this.rig);
    // the vehicle is drawn before the road and the land it stands in front of (`drawOrder.ts`); not what is seen through
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      geometryUsers.set(m.geometry, (geometryUsers.get(m.geometry) ?? 0) + 1);
      if (!opts.ghost && m.renderOrder === 0 && !([] as THREE.Material[]).concat(m.material).some((x) => x.transparent)) m.renderOrder = DRAW_ORDER.vehicle;
    });
  }

  /**
   * Headlight level (1 at night; ~0.5 by day = daytime running lights). Pop-up lamps open only at
   * night and stay shut (and dark) by day; `instant` skips their animation (garage).
   */
  setHeadlights(on: number, instant = false) {
    this.lightLevel = on;
    this.tailBase = on >= LIGHTS_ON ? TAIL_LEVEL.night : TAIL_LEVEL.day;
    this.rearLights.z = on >= LIGHTS_ON ? 1 : 0;
    this.rig.train?.setInterior(on >= LIGHTS_ON ? 1 : 0);
    if (this.pods.length) {
      this.podTarget = on >= LIGHTS_ON ? 1 : 0;
      if (instant) this.podOpen = this.podTarget;
      this.applyPods();
    } else {
      this.applyBeams(on);
      this.rig.jet?.setLights(on >= LIGHTS_ON ? 1 : 0);
    }
    this.applyLamps();
    this.setBrakeLights(this.braking, this.rearLights.x > 0);
  }

  /** the headlamps' own glow: as the time of day has it, or flashed */
  private applyLamps() {
    const night = this.lightLevel >= LIGHTS_ON, { headlight } = this.rig.materials;
    // (the bumper lamps of a pop-up car are only parking lamps, but by day it has no others to flash)
    if (this.pods.length) headlight.emissiveIntensity = night ? 1.2 : Math.max(OUT, FLASHED.bumper * (this.flashed ?? 0));
    else headlight.emissiveIntensity = 4 * this.lightLevel * this.flashGlow();
  }

  /** how much brighter the lamps' faces are for being flashed */
  private flashGlow() {
    if (this.flashed === null) return 1;
    return THREE.MathUtils.lerp(this.lightLevel >= LIGHTS_ON ? FLASHED.rest : 1, FLASHED.glow, this.flashed);
  }

  /**
   * The headlights flashed at somebody (パッシング), per frame: `on` 1 = the whole main beam, 0 = dipped between two
   * flashes (by day: as they were), null = over. The rhythm is the caller's (`roam/flash.ts`). Only numbers of what is
   * lit anyway change (the lamps' glow, the pooled spot's level, the cones in the haze): no shader is built. A vehicle
   * without lamps does nothing.
   */
  flash(on: number | null) {
    if (on === this.flashed) return;
    this.flashed = on;
    if (this.pods.length) this.applyPods();
    this.applyLamps();
  }

  /** how far the lamps are dipped now (0 = main beam … 1): a flash is main beam */
  private get dipNow() {
    return this.flashed === null ? this.dipped : (this.lightLevel >= LIGHTS_ON ? 1 : this.dipped) * (1 - this.flashed);
  }

  /**
   * The headlights' cones, for the glow in the haze (render/volumetricLights.ts): one from each lamp, into `pool`
   * from `at` on, as many as fit. Returns how many (0 when the car has no lamps or they are off).
   */
  beamsInto(pool: VolumeSpot[], at: number): number {
    const intensity = this.beamNow() * LAMP_SHARE.beam;
    if (!this.lampOrigin || !this.lampParent || !(intensity > 0) || !this.root.visible) return 0;
    // (this also brings the lamps' parent up to date)
    this.lampOrigin.getWorldPosition(_p);
    this.lampAim!.getWorldPosition(_aim).sub(_p).normalize();
    _up.setFromMatrixColumn(this.lampParent.matrixWorld, 1).normalize();
    const n = Math.min(this.lampSources.length, pool.length - at);
    for (let k = 0; k < n; k++) {
      const out = pool[at + k];
      out.position.copy(this.lampSources[k]).applyMatrix4(this.lampParent.matrixWorld);
      out.direction.copy(_aim);
      out.up.copy(_up);
      out.color.copy(this.lampColor);
      // (together they are the one real light)
      out.intensity = intensity / this.lampSources.length;
      out.angle = HEADLIGHT.haze.angle;
      out.penumbra = HEADLIGHT.haze.penumbra;
      out.pattern = 1;
      out.dip = this.dipNow;
      out.kink = this.lampKink;
      out.near = this.lampNear;
    }
    return n;
  }

  /**
   * The tail lamps as a light on the spray, smoke and rain behind the vehicle (`fx/particleLight.ts`; no light of the
   * scene): where they are (the middle of the pair, world) and which way they shine (world, unit). Returns their
   * level: `TAIL_LAMP.brake` while braking, `lit` with the lamps on at night, 0 by day (the sky's light is a hundred
   * times as strong) or without tail lamps (a train's and a fighter's are not where `anchors` says).
   */
  tailLamps(position: THREE.Vector3, back: THREE.Vector3): number {
    const tails = this.rig.anchors.taillights;
    if (!tails.length || this.rig.train || this.rig.jet || !this.root.visible || this.ghostMaterials.length) return 0;
    if (this.lightLevel < LIGHTS_ON) return 0;
    const level = this.braking ? TAIL_LAMP.brake : TAIL_LAMP.lit;
    position.set(0, 0, 0);
    for (const t of tails) position.add(t);
    this.shell.updateWorldMatrix(true, false);
    position.divideScalar(tails.length).applyMatrix4(this.shell.matrixWorld);
    back.set(0, 0, -1).transformDirection(this.shell.matrixWorld);
    // (not `tailLampGain`: that makes up for a dark lens texture in the glow, up to 2.3×; the lamps behind it are alike)
    return level;
  }

  /** The headlights as a real light, for one of the game's pooled spots (`LightRig.beams`): 0 when dark or absent. */
  headlight(position: THREE.Vector3, target: THREE.Vector3, lamps: BeamLamps): number {
    const intensity = this.beamNow() * LAMP_SHARE.beam;
    if (!this.lampOrigin || !this.lampParent || !(intensity > 0) || !this.root.visible) return 0;
    this.lampOrigin.getWorldPosition(position);
    this.lampAim!.getWorldPosition(target);
    lamps.color.copy(this.lampColor);
    lamps.bodyUp.setFromMatrixColumn(this.lampParent.matrixWorld, 1).normalize();
    lamps.near = this.lampNear;
    lamps.dip = this.dipNow;
    lamps.kink = this.lampKink;
    lamps.own?.set(this.shadeSlot, this.shadeSlots);
    return intensity;
  }

  /**
   * Per frame: whether another vehicle is in this one's beam. The lamps follow in a moment (`DIP_RATE`), to the
   * dipped pattern and its level (`beamPattern.ts`).
   */
  dip(on: boolean, dt: number) {
    this.dipAsked = on;
    this.dipped = damp(this.dipped, on ? 1 : 0, DIP_RATE, dt);
    if (Math.abs(this.dipped - (on ? 1 : 0)) < 0.01) this.dipped = on ? 1 : 0;
  }
  get dipping() {
    return this.dipAsked;
  }

  /**
   * the headlights' strength now: dipped lamps are weaker, a fighter's taxi lamp goes out with its gear (only the
   * spot's intensity changes)
   */
  private beamNow() {
    let share = this.beamLevel * (1 + (BEAM.dipLevel - 1) * this.dipped);
    if (this.flashed !== null) {
      // (by day the lamps are no beam: the flash is one for its length; pop-up lamps throw what they are up for)
      share = this.lightLevel >= LIGHTS_ON
        ? this.beamLevel * THREE.MathUtils.lerp(BEAM.dipLevel, FLASHED.beam, this.flashed)
        : this.beamLevel > 0 ? THREE.MathUtils.lerp(share, FLASHED.day, this.flashed) : 0;
    }
    const level = this.lampOrigin ? HEADLIGHT.intensity * this.lampShare * share : 0;
    return this.rig.jet ? level * this.rig.jet.taxiLamp() : level;
  }

  private applyBeams(level: number) {
    // by day the lamps are running lights: they are seen, they do not light the road as a beam does
    this.beamLevel = level >= LIGHTS_ON ? level : level * DAY_BEAM;
    for (const b of this.beams) {
      b.userData.beamLevel = 0.05 * level;
      b.visible = level > 0.05;
    }
  }

  /** Pods hinged at the rear edge of their lid, lying folded inside the bonnet until they open. */
  private buildPods(cfg: { x: number; z: number }) {
    const body = this.rig.body;
    this.rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(body);
    const toRig = this.rig.root.matrixWorld.clone().invert();
    const meshes: THREE.Object3D[] = [];
    body.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o);
    });
    const ray = new THREE.Raycaster();
    const front = box.clone().applyMatrix4(toRig).max.z;
    this.podLens = new THREE.MeshStandardMaterial({ color: '#dfe6ee', emissive: '#fff4e0', emissiveIntensity: 0, roughness: 0.1, metalness: 0.3 });
    const geoBox = new THREE.BoxGeometry(POD.w, POD.h, POD.d).translate(0, POD.h / 2, POD.d / 2);
    const geoBezel = new THREE.PlaneGeometry(POD.w * 0.94, POD.h * 0.86).translate(0, POD.h / 2, POD.d + 0.002);
    const geoLens = new THREE.PlaneGeometry(POD.w * 0.8, POD.h * 0.62).translate(0, POD.h / 2, POD.d + 0.004);
    for (const side of [1, -1]) {
      const x = side * cfg.x, zc = front - cfg.z;
      // bonnet height at the lid centre: cast down onto the body
      const from = new THREE.Vector3(x, box.max.y + 1, zc).applyMatrix4(this.rig.root.matrixWorld);
      ray.set(from, new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObjects(meshes, false)[0];
      const y = hit ? hit.point.applyMatrix4(toRig).y : box.clone().applyMatrix4(toRig).max.y - 0.5;
      const hinge = new THREE.Group();
      hinge.name = 'popup_pod';
      hinge.position.set(x, y - 0.012, zc - POD.d / 2);
      const shell = new THREE.Mesh(geoBox, this.rig.materials.paint);
      const bezel = new THREE.Mesh(geoBezel, this.rig.materials.trim);
      const lens = new THREE.Mesh(geoLens, this.podLens);
      for (const m of [shell, bezel, lens]) {
        m.castShadow = true;
        hinge.add(m);
      }
      body.add(hinge);
      this.pods.push(hinge);
    }
    this.applyPods();
  }

  /** Pop-up lamps that are part of the model (modelled raised): they fold forward into the bonnet by day. */
  private useModelPods(p: NonNullable<CarRig['popUps']>) {
    this.pods = p.hinges;
    this.podLens = p.lens;
    this.podAngles = { closed: p.closed, open: 0 };
    this.podHide = false;
    this.applyPods();
  }

  private applyPods() {
    const k = this.podOpen;
    const { closed, open } = this.podAngles;
    for (const h of this.pods) {
      h.rotation.x = closed + (open - closed) * k;
      h.visible = !this.podHide || k > 0.02;
    }
    // full beam only once the pods are (nearly) up
    const lit = this.lightLevel * THREE.MathUtils.smoothstep(k, 0.6, 1);
    if (this.podLens) this.podLens.emissiveIntensity = 5 * lit * this.flashGlow();
    this.applyBeams(lit);
  }

  /**
   * For a compile ahead of a race (`Game.prepareRace`, on a copy given the race's `setHeadlights`): stand-ins for
   * the parts a race shows later in another shader than the copy shows them now. A pop-up lamp's lens is dark while
   * its pods rise and lit once they are up, and three.js keys a shader by whether a number is 0
   * (`emissiveIntensity`): without the lit one, a race frame at night built it (the FD rival). The stand-ins share
   * the copy's geometry; their materials are the caller's to free once the compile has settled.
   */
  laterStates(): THREE.Mesh[] {
    const lens = this.podLens;
    if (!lens || this.podTarget < 1 || lens.emissiveIntensity > 0) return [];
    let part: THREE.Mesh | null = null;
    for (const h of this.pods) h.traverse((o) => {
      if (!part && (o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === lens) part = o as THREE.Mesh;
    });
    const from = part as THREE.Mesh | null;
    if (!from) return [];
    const lit = sameSurroundings(lens.clone(), lens);
    lit.emissiveIntensity = 1;
    const standIn = new THREE.Mesh(from.geometry, lit);
    standIn.castShadow = from.castShadow;
    standIn.receiveShadow = from.receiveShadow;
    standIn.userData = { ...from.userData };
    return [standIn];
  }

  /** Re-place the parts that follow the pose (a train's cars) after moving the root by hand (garage). */
  refresh() {
    this.rig.train?.update(this.rig.root);
  }

  /** Recolour: the paint, a train's livery or a creature's colouring. */
  setColor(color: string) {
    this.color = color;
    if (this.rig.train) this.rig.train.setLivery(color);
    else if (this.rig.creature) this.rig.creature.setLivery(color);
    else {
      paintFinish(this.rig.materials.paint, this.spec, color);
      paintParts(this.rig.root, this.spec, color);
    }
  }

  /** Per-frame animation (pop-up lamps take ~0.6 s; a train's cars follow the leading bogie; a creature's legs run). */
  private tick(dt: number) {
    this.moveWheels?.();
    this.rig.train?.update(this.rig.root, dt);
    this.rig.creature?.update(this.root, dt, this.live ? this.live.airborne : this.poseAirborne);
    this.rig.bike?.update(this.root, dt, this.live ?? undefined);
    this.rig.tank?.update(this.root, dt);
    this.rig.jet?.update(this.root, dt, this.live ?? this.engines);
    if (!this.pods.length || this.podOpen === this.podTarget) return;
    const step = dt / 0.6;
    this.podOpen = this.podTarget > this.podOpen ? Math.min(this.podTarget, this.podOpen + step) : Math.max(this.podTarget, this.podOpen - step);
    this.applyPods();
  }

  private makeGhost() {
    this.rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const ghostMats = mats.map(() => {
        const gm = new THREE.MeshBasicMaterial({
          color: '#7fd4ff',
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        this.ghostMaterials.push(gm);
        return gm;
      });
      m.material = Array.isArray(m.material) ? ghostMats : ghostMats[0];
      m.castShadow = false;
    });
  }

  setGhostOpacity(o: number) {
    for (const m of this.ghostMaterials) (m as THREE.MeshBasicMaterial).opacity = o;
  }

  /** Update from a live simulation with interpolation factor alpha (0..1). */
  syncFromSim(sim: VehicleSim, alpha: number, dt: number) {
    this.root.position.lerpVectors(sim.prevPosition, sim.position, alpha);
    this.root.quaternion.slerpQuaternions(sim.prevQuaternion, sim.quaternion, alpha);
    if (sim.ride) {
      this.applyRide(this.ride.interpolate(sim.ride.previous, sim.ride.current, alpha), sim.wheels[0].steer);
    } else {
      sim.wheels.forEach((w, i) => {
        const wv = this.rig.wheels[i];
        const y = w.mount.y - w.length + this.rideHeight;
        wv.pivot.position.y = damp(wv.pivot.position.y, Math.max(this.spec.wheelRadius * 0.8, y), 30, dt);
        wv.pivot.rotation.y = w.steer;
        wv.spin.rotation.x = w.rotation;
      });
    }
    this.setBrakeLights(sim.stopLights, sim.gear === -1);
    this.live = sim;
    this.tick(dt);
  }

  private applyRide(p: RidePose, steer: number) {
    // A direct replay seek can show a hard landing first. Measure the shared body at rest.
    if (!this.shadeBoxes) void this.shade;
    poseShell(this.rig, this.spec.id, p, steer);
    for (let i = 0; i < 4; i++) {
      const w = this.rig.wheels[i];
      w.pivot.position.y = this.hubs[i] + p.travel[i];
      w.pivot.rotation.y = i < 2 ? steer : 0;
      w.spin.rotation.x = p.spin[i];
    }
  }

  /** a bike's lean (rad, + = left; 0 for anything else): the rider's view rolls with it */
  get lean() {
    return this.rig.bike?.lean ?? 0;
  }

  /** what is not drawn for an eye inside the vehicle: a rider's own helmet */
  bare(eye: THREE.Vector3) {
    this.rig.bike?.bare(eye);
  }

  /** how far a creature's wings are out (0…1; 0 for anything else): its sound flutters with them */
  get flight() {
    return this.rig.creature?.flight ?? 0;
  }

  private poseAirborne = false;

  /** Update from a ghost pose. */
  syncFromPose(p: CarPose, dt: number) {
    this.live = null;
    this.engines = p.engines ?? null;
    this.poseAirborne = !!p.airborne;
    if (p.braking !== undefined || p.reversing !== undefined) this.setBrakeLights(!!p.braking, !!p.reversing);
    this.root.position.copy(p.position);
    this.root.quaternion.copy(p.quaternion);
    if (p.ride) this.applyRide(p.ride, p.steer ?? 0);
    else if (p.wheelRotations) this.rig.wheels.forEach((w, i) => (w.spin.rotation.x = p.wheelRotations![i]));
    if (!p.ride && p.steer !== undefined) {
      this.rig.wheels[0].pivot.rotation.y = damp(this.rig.wheels[0].pivot.rotation.y, p.steer, 10, dt);
      this.rig.wheels[1].pivot.rotation.y = this.rig.wheels[0].pivot.rotation.y;
    }
    this.tick(dt);
  }

  setBrakeLights(on: boolean, reversing = false) {
    this.rearLights.x = reversing ? 1 : 0;
    this.rearLights.y = on ? 1 : 0;
    this.braking = on;
    this.rig.materials.taillight.emissiveIntensity = (on ? TAIL_LEVEL.brake : this.tailBase) * (this.spec.tailLampGain ?? 1);
  }

  /** Actual luminous apertures for the pavement. Daytime red lens colour
   * without braking contributes no light. */
  rearLamps(add: RearLamp) {
    if (!this.root.visible || this.rig.train || this.rig.jet || this.ghostMaterials.length) return;
    const on = this.braking || this.lightLevel >= LIGHTS_ON;
    if (!on && !this.rearLights.x) return;
    this.shell.updateWorldMatrix(true, false);
    const matrix = this.shell.matrixWorld;
    _back.set(0, 0, -1).transformDirection(matrix);
    if (on) for (const p of this.rig.anchors.taillights)
      add(_p.copy(p).applyMatrix4(matrix), _back, this.braking ? 'brake' : 'lit');
    if (this.rearLights.x) for (const p of this.reverseLamps)
      add(_p.copy(p).applyMatrix4(matrix), _back, 'reverse');
  }

  /**
   * The tail lamps (world), where they shine (back, world, unit) and their colour × level as drawn now: for their
   * images in a wet road (`wetRoad.ts`). Not a train's (its tail lamps are three cars back, in that car's frame).
   */
  tailImages(add: (position: THREE.Vector3, back: THREE.Vector3, color: THREE.Color, radius?: number) => void) {
    if (!this.root.visible || this.rig.train || this.ghostMaterials.length) return;
    const mat = this.rig.materials.taillight;
    // The model's origin is at tyre contact. The simulation root is higher by rideHeight.
    const model = this.shell;
    model.updateWorldMatrix(true, false);
    _back.set(0, 0, -1).transformDirection(model.matrixWorld);
    if (this.rig.jet) {
      for (const { pos, radius, flame } of this.rig.jet.nozzles) {
        const dry = flame.mil * flame.mil, hot = flame.ab;
        if (hot + dry < 0.001) continue;
        _tail.setRGB(3.7 * hot + 0.35 * dry, 1.97 * hot + 0.08 * dry, 1.32 * hot + 0.01 * dry);
        add(_p.copy(pos).applyMatrix4(model.matrixWorld).addScaledVector(_back, radius * hot), _back, _tail, radius * 0.73);
      }
      return;
    }
    if (mat.emissiveIntensity > 0) {
      // Lens texture compensation (a smoked bar) must not multiply the light reaching the road.
      _tail.copy(mat.emissive).multiplyScalar(mat.emissiveIntensity / (this.spec.tailLampGain ?? 1));
      for (const a of this.rig.anchors.taillights) add(_p.copy(a).applyMatrix4(model.matrixWorld), _back, _tail);
    }
    if (this.rearLights.x > 0)
      for (const a of this.reverseLamps) add(_p.copy(a).applyMatrix4(model.matrixWorld), _back, _reverse);
  }

  private disposed = false;
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const count = geometryUsers.get(m.geometry) ?? 1;
        if (count > 1) geometryUsers.set(m.geometry, count - 1);
        else {
          geometryUsers.delete(m.geometry);
          m.geometry.dispose();
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((x) => x.dispose());
      }
    });
    this.rig.tank?.disposeTracks();
    releaseVehicleTemplate(this.rig.root);
    void _q;
    void _p;
    void AXIS_X;
    void AXIS_Y;
  }
}

/**
 * The boxes a vehicle's shade on the ground is worked out from (`render/vehicleShade.ts`), in the frames that move
 * with it: a car as its body and its roof (`measureCar`); a tank as its hull and its turret; a creature its body (from
 * its eyes back, `ROACH_BODY`) in the root's frame; a motorcycle with its rider in the frame that leans; a train one per car, under its
 * pantographs and as long as it is half its height; a fighter its fuselage (the collision box's section on the model's length) and its wings as a slab of
 * their area round the main gear, a little under the fuselage's top.
 */
function shadeBoxes(root: THREE.Object3D, rig: CarRig, spec: CarSpec, rideHeight: number, hubs: readonly number[]): ShadeBox[] {
  const out: (ShadeBox | null)[] = [];
  if (rig.train) for (const car of rig.train.cars) out.push(drawIn(measureBox(car, car, { top: 4 })));
  else if (rig.bike) out.push(measureBox(rig.bike.chassis));
  else if (spec.jet) {
    const all = measureBox(root);
    if (all) {
      const ground = -rideHeight, belly = ground + (spec.clearance ?? 0.16), h = spec.size.height;
      out.push({ node: root, center: new THREE.Vector3(0, belly + h / 2, all.center.z), half: new THREE.Vector3(spec.size.width / 2, h / 2, all.half.z) });
      const w = spec.jet.wing, chord = w.area / w.span;
      out.push({ node: root, center: new THREE.Vector3(0, belly + h * 0.7, -spec.wheelbase / 2), half: new THREE.Vector3(w.span / 2, 0.15, chord * 0.6) });
    }
  } else if (rig.tank && spec.tank) {
    const d = spec.tank.dims, turret = rig.tank.turret;
    // the hull up to the turret ring; the turret in its own frame (it turns) up to a hand over its roof: hatches and
    // sights, not its masts and aerials; the gun left out (a box round a barrel 5 m ahead throws a hull's shadow there)
    // (its nose and tail overhang the tracks, a metre over the road: with them the black under it began a metre before it)
    const hull = measureBox(root, root, { skip: (o) => o === turret, top: -rideHeight + d.ringY });
    if (hull) hull.half.z = Math.max(1, hull.half.z - 0.5);
    out.push(hull);
    out.push(measureBox(turret, turret, { skip: (o) => o.name === 'gun', top: d.turret[2] + 0.25 }));
  } else if (kindOf(spec) === 'car') {
    // (a car's every vertex is read: once per model, not for every car shown, ~150 000 for the R34; kept as at ride
    // height 0 and lowered by the visual's own: the race's copies in `prepareRace` measure for the race's cars)
    const boxes = CAR_BOXES.get(carBoxesKey(rig, spec)) ?? keepCarBoxes(root, rig, spec, rideHeight, measureCar(root));
    // A model's body and the wheel pivots are siblings in the road frame.
    // Its lamp shadows and mirror silhouette rise and roll with the shell.
    const frame = rig.fromModel ? rig.body : root;
    for (const { center, half } of boxes) {
      out.push({ node: frame, center: center.clone().setY(center.y - (rig.fromModel ? 0 : rideHeight)), half: half.clone() });
    }
    // Suspension moves the contact independently of the car's two shade boxes.
    // Measure across the spinning parts in their own frame, before steering/lean.
    if (out[0]) out[0].tyres = rig.wheels.map(({ pivot, spin }, i) => ({
      pivot, radius: hubs[i],
      halfWidth: clamp(measureBox(spin)?.half.x ?? 0.115, 0.075, 0.19),
    }));
  } else if (spec.creature) {
    // the body, from the head (its eyes are the lamps) back to the wing tips, as high as `size`: not the legs
    // spread round it and the feelers ahead (a box round all of it, 5.4 × 6.8 m, threw a slab three times the body's
    // width under a lamp, reaching a metre and a half ahead of the head); legs that thin throw next to nothing
    const eye = rig.anchors.headlights[0];
    if (eye) {
      const { length, width, belly } = ROACH_BODY, h = spec.size.height;
      const head = rig.root.position.z + eye.z;
      out.push({ node: root, center: new THREE.Vector3(0, -rideHeight + belly + h / 2, head - length / 2), half: new THREE.Vector3(width / 2, h / 2, length / 2) });
    }
  } else out.push(measureBox(root));
  return out.filter((b): b is ShadeBox => !!b);
}

/** the cars' boxes as measured, by model, in their roots' frames at ride height 0 (`shadeBoxes`) */
const CAR_BOXES = new Map<string, { center: THREE.Vector3; half: THREE.Vector3 }[]>();
const carBoxesKey = (rig: CarRig, spec: CarSpec) => `${spec.id}|${rig.fromModel ? 'model' : 'plain'}`;
/** (`measured` null: no roof was found, one box round it all) */
function keepCarBoxes(root: THREE.Object3D, rig: CarRig, spec: CarSpec, rideHeight: number, measured: ShadeBox[] | null) {
  const boxes = (measured ?? [measureBox(root)]).filter((b): b is ShadeBox => !!b).map(({ center, half }) => ({ center: center.clone().setY(center.y + rideHeight), half }));
  if (boxes.length) CAR_BOXES.set(carBoxesKey(rig, spec), boxes);
  return boxes;
}

/** (`CarVisual.tailImages`) */
const _back = new THREE.Vector3(), _tail = new THREE.Color();
// A small clear reverse lens covers less of the wet road's source disc than a tail light.
const _reverse = new THREE.Color(2.25, 2.1, 1.74);
