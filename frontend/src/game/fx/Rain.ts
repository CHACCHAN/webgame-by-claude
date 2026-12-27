import * as THREE from 'three';
import { LineBasicNodeMaterial } from 'three/webgpu';
import { Fn, If, Loop, attribute, float, fract, int, length, max, min, mod, positionGeometry, select, smoothstep, uniform, uniformArray, varying, vec3, vec4 } from 'three/tsl';
import type { Vec2, Vec3, Vec4 } from '../render/tslNoise';
import { lightTransmission } from '../render/atmosphere';
import type { FieldLamp } from '../render/lampField';
import { rng } from '../util/math';
import { particleLook, rainForward, rainLight } from './particleLight';
import { RAIN_PER_LAMP, RainShafts, SHAFT_RADIUS, SHAFTS } from './rainShafts';

/**
 * Streaks, and the box round the camera they fall in (m), its middle this far above the eye. Lit by what lights them
 * (`particleLight.ts`), a streak shows only where a lamp or a beam is, and a headlamp's beam is a sheet of light a
 * metre or two thick: with 7000 drops in a box of 70 × 34 × 70 m (half of it under the ground) two or three were in
 * it at a time. Twice the drops in a box two thirds as high, from under the road to well over the lamps' heads.
 */
const DROPS = 14000;
const BOX = new THREE.Vector3(70, 22, 70);
const BOX_LIFT = 4;
/** s: the exposure a streak is as long as (a camera's by night at the wheel) */
const EXPOSURE = 1 / 50;
/**
 * m: farther than this a drop is narrower than the line it is drawn with (one pixel: at 30 m three centimetres of the
 * world), and covers less of it the farther it is. Drawn at one level all the way out, the rain round a street lamp 30 m
 * off was a hundred thick bright dashes; on a photograph it is a fine even drizzle of light, more of them and fainter.
 */
const WHOLE = 8;
const WIND = 1.1;

/**
 * Visible drops (diameter roughly 1–4 mm, mostly small). A piecewise fit to
 * the terminal speed curve in NASA 20180002207 §1.2. Sample once per drop,
 * independently of its starting height to avoid sheets of falling rain.
 */
export function rainSpeed(sample: number) {
  const mm = 1 + 3 * sample * sample;
  return mm < 2 ? 4 + 3 * (mm - 1) : 7 + 0.9 * (mm - 2);
}
/** roof quads (rock sheds) the shader checks, the nearest to the camera: 16 × 6 m covers the visible rain both ways */
const MAX_COVERS = 16;
/** re-pick the nearest roof quads after the camera has moved this far (m) */
const REPICK = 3;

/**
 * GPU rain: line-segment streaks that fall and wrap inside a box that follows
 * the camera, so the cost is one draw call regardless of where you drive.
 * No rain under a roof: streaks below the slab of the nearest rock-shed quads are dropped.
 */
export class Rain {
  readonly mesh: THREE.LineSegments;
  private uTime = uniform(0);
  private uCam = uniform(new THREE.Vector3());
  private uVel = uniform(new THREE.Vector3());
  private uIntensity = uniform(0);
  private roofCount = uniform(0, 'int');
  private shafts = new RainShafts();
  private nearDrops = DROPS;
  distant = false;
  private previousTime = -Infinity;
  private readonly velocity = new THREE.Vector3();
  /** the light on the drops (`particleLight.ts`: the sky's, the lamps', the headlights'), set by `Game.applyTimeOfDay` */
  readonly look = particleLook();
  /**
   * the picked roof quads: corners a, b (x z, x z) and c, d, and the slab's height in x (a vec4 each:
   * narrower elements of a uniform array are padded differently by the two backends) */
  private coverA = Array.from({ length: MAX_COVERS }, () => new THREE.Vector4());
  private coverB = Array.from({ length: MAX_COVERS }, () => new THREE.Vector4());
  private coverY = Array.from({ length: MAX_COVERS }, () => new THREE.Vector4());
  private covers: Float32Array = new Float32Array(0);
  private picked = new THREE.Vector3(Infinity, 0, 0);
  private order: number[] = [];

  constructor() {
    const capacity = DROPS + SHAFTS * RAIN_PER_LAMP;
    const pos = new Float32Array(capacity * 2 * 3);
    const seeds = new Float32Array(capacity * 2 * 3);
    const random = rng(19473), size = rng(7931);
    for (let i = 0; i < capacity; i++) {
      // The same sequence in every distant slot. Its phase belongs to the fixture.
      const slot = i < DROPS ? 0 : 1 + Math.floor((i - DROPS) / RAIN_PER_LAMP);
      const j = i >= DROPS + RAIN_PER_LAMP ? 6 * (DROPS + (i - DROPS) % RAIN_PER_LAMP) : -1;
      const x = j < 0 ? random() : seeds[j], y = j < 0 ? random() : seeds[j + 1], z = j < 0 ? random() : seeds[j + 2];
      const speed = j < 0 ? rainSpeed(size()) : pos[j + 2];
      for (let e = 0; e < 2; e++) {
        const o = (i * 2 + e) * 3;
        pos.set([slot, e, speed], o); // y component marks the streak end (0 = head, 1 = tail)
        seeds.set([x, y, z], o);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
    geo.setDrawRange(0, 2 * DROPS);

    const { uTime, uCam, uVel } = this;
    const seed = attribute('seed', 'vec3') as unknown as Vec3;
    const end = (positionGeometry as unknown as Vec3).y;
    const speed = (positionGeometry as unknown as Vec3).z;
    const slot = (positionGeometry as unknown as Vec3).x;
    // both ends of a streak share its seed, so a drop under a roof loses the whole streak:
    // under one of the roof quads (corners a b c d in order, either winding) and below its slab
    // One vertex-stage binding for the three roof columns and the fixtures.
    // Keep references to the vectors set by pickCovers and RainShafts.pick.
    const street = uniformArray([...this.coverA, ...this.coverB, ...this.coverY, ...this.shafts.fixtures]);
    const side = (a: Vec2, b: Vec2, q: Vec2) => {
      const e = b.sub(a), d = q.sub(a);
      return e.x.mul(d.y).sub(e.y.mul(d.x));
    };
    const drop = Fn(() => {
      const head = vec3(0).toVar(), visibility = float(1).toVar();
      If(slot.greaterThan(0), () => {
        const lamp = (street.element(int(slot).add(3 * MAX_COVERS - 1)) as unknown as Vec4).toVar();
        const local = fract(seed.add(vec3(lamp.w, lamp.w.mul(3.7), lamp.w.mul(5.2)))
          .add(vec3(uTime.mul(WIND / (SHAFT_RADIUS * 2)), uTime.mul(speed).mul(-0.1), 0)))
          .sub(vec3(0.5, 0.91, 0.5)).mul(vec3(SHAFT_RADIUS * 2, 10, SHAFT_RADIUS * 2)).toVar();
        head.assign(lamp.xyz.add(local));
        const range = length(head.sub(uCam).xz);
        // Fade across the edge of the near box, then gently roll off towards the next bend.
        visibility.assign(smoothstep(15, 36, range).mul(smoothstep(57, 86, range).oneMinus())
          .mul(smoothstep(3.5, SHAFT_RADIUS, length(local.xz)).oneMinus()).mul(smoothstep(-0.4, 0.5, local.y).oneMinus()));
      }).Else(() => {
        // Wrap in world coordinates on all three axes. A climb or a cut to an aerial view
        // must not lift a sheet of drops by the camera's own displacement.
        const p = vec3(
          mod(seed.x.mul(BOX.x).sub(uCam.x).add(uTime.mul(WIND)), BOX.x).sub(BOX.x / 2),
          mod(seed.y.mul(BOX.y).sub(uCam.y).sub(uTime.mul(speed)), BOX.y).sub(BOX.y / 2 - BOX_LIFT),
          mod(seed.z.mul(BOX.z).sub(uCam.z), BOX.z).sub(BOX.z / 2),
        );
        head.assign(uCam.add(p));
        // Within a metre of the lens the drop is out of focus. Fade it on both
        // ends of the segment before it can stretch across the near plane.
        visibility.assign(smoothstep(10, 34, length(p.xz)).oneMinus().mul(smoothstep(1.2, 3.3, length(p))));
        // Normally there is no roof. Visit only occupied slots in the uniform bank.
        Loop({ start: int(0), end: this.roofCount, type: 'int', condition: '<' }, ({ i }) => {
          const A = street.element(i) as unknown as Vec4, B = street.element(i.add(MAX_COVERS)) as unknown as Vec4;
          const a = A.xy, b = A.zw, c = B.xy, d = B.zw, q = head.xz;
          const s1 = side(a, b, q), s2 = side(b, c, q), s3 = side(c, d, q), s4 = side(d, a, q);
          const inside = min(min(s1, s2), min(s3, s4)).greaterThanEqual(0).or(max(max(s1, s2), max(s3, s4)).lessThanEqual(0));
          const y = (street.element(i.add(2 * MAX_COVERS)) as unknown as Vec4).x;
          visibility.mulAssign(select(inside.and(head.y.lessThanEqual(y)), 0, 1));
        });
      });
      return vec4(head, visibility);
    })();
    const head = drop.xyz, seen = drop.w;
    // Displacement during the exposure, relative to the moving eye. Limit
    // exposure at aircraft speeds so the streaks stay within the lens fade.
    const relative = vec3(WIND, speed.negate(), 0).sub(uVel);
    const shutter = float(EXPOSURE).div(length(relative).mul(EXPOSURE / 1.15).max(1));
    const mat = new LineBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
    const at = head.sub(relative.mul(end).mul(shutter));
    mat.positionNode = at;
    // An additive streak loses light to the air. Adding the fog colour to every
    // streak would paint bright vertical lines even outside the active boxes.
    const glint = speed.sub(4).mul(0.19).add(0.65);
    const alpha = varying(seen.mul(glint).mul(lightTransmission(at)).mul(min(1, float(WHOLE).div(length(at.sub(uCam)).max(0.1)))));
    // (the drop comes out of the dark and goes back into it as it turns and falls through the light: no hard ends)
    const along = varying(end) as unknown as typeof end;
    const ends = along.mul(along.oneMinus()).mul(4);
    // A streak shows what lights the drops where it is, as a photograph shows rain: next to nothing of the sky,
    // bright in a lamp's cone or looking into a car's lamps, faint along one's own beam (`particleLight.ts`). It
    // was '#9fb2cc' × 0.35 everywhere until 12-16, a light of its own: the brightest thing in an unlit rain frame.
    // (in a lamp's light a drop also glints back towards it: `rainLight`'s backward lobe. A streak that is not seen,
    // under a roof or past the fade, is not lit: a quarter of the box lies beyond the fade's 34 m)
    const { ambient, direct } = this.look;
    const light = varying(
      Fn(() => {
        const lit = vec3(0).toVar();
        If(seen.greaterThan(0), () => {
          lit.assign(rainLight(at, rainForward));
        });
        return ambient.add(direct.mul(lit));
      })(),
    ) as unknown as Vec3;
    mat.colorNode = vec4(light.mul(alpha).mul(ends).mul(this.uIntensity), 1);
    // (the upscaler's reactive mask, RenderHost `surfaceReactive`: a streak is somewhere else every frame, so even a
    // faint one is most of its pixel; by its light alone the far and the fading ones were averaged away, 0.6 of
    // native's streak pixels; at 4 they stood bolder than native and left a copy behind, 1.4-1.6 of them; at 2: 0.9-1.2.
    // Since 12-26 the far ones are a third as bright and take three times the mark: with less the frames gathered over
    // time bent them into little hooks)
    mat.userData.reactive = 7;
    this.mesh = new THREE.LineSegments(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  /** the course's roofs (SceneryResult.covers: 9 floats per quad) */
  setCovers(covers: Float32Array, lamps: readonly FieldLamp[] = []) {
    this.covers = covers;
    this.shafts.setStreet(lamps, covers);
    this.roofCount.value = 0;
    this.order = Array.from({ length: covers.length / 9 }, (_, i) => i);
    this.picked.set(Infinity, 0, 0);
  }

  /** the roof quads nearest the camera (by their centres) into the shader's uniforms */
  private pickCovers(camera: THREE.Vector3) {
    if (this.picked.distanceToSquared(camera) < REPICK * REPICK) return;
    this.picked.copy(camera);
    const c = this.covers;
    const dist = (i: number) => {
      const o = i * 9;
      const x = (c[o] + c[o + 2] + c[o + 4] + c[o + 6]) / 4 - camera.x, z = (c[o + 1] + c[o + 3] + c[o + 5] + c[o + 7]) / 4 - camera.z;
      return x * x + z * z;
    };
    const near = this.order.filter((i) => dist(i) < 67 * 67).sort((i, j) => dist(i) - dist(j)).slice(0, MAX_COVERS);
    this.roofCount.value = near.length;
    for (let k = 0; k < near.length; k++) {
      const o = near[k] * 9;
      this.coverA[k].set(c[o], c[o + 1], c[o + 2], c[o + 3]);
      this.coverB[k].set(c[o + 4], c[o + 5], c[o + 6], c[o + 7]);
      this.coverY[k].x = c[o + 8];
    }
  }

  /**
   * The share of the drops drawn (quality low: half, the 7000 it had before 12-16; every streak works out its light
   * per vertex, and a phone at low has the least to spare). The drops are in random order, so any share is spread alike.
   */
  setShare(share: number, distant = false) {
    this.nearDrops = Math.round(DROPS * Math.min(1, Math.max(0, share)));
    this.distant = distant && this.nearDrops === DROPS;
    this.mesh.geometry.setDrawRange(0, this.nearDrops * 2);
  }

  setIntensity(v: number) {
    this.uIntensity.value = v;
    this.mesh.visible = v > 0.01;
  }

  update(time: number, camera: THREE.Vector3, forward: THREE.Vector3) {
    if (!this.mesh.visible) return;
    const dt = time - this.previousTime;
    this.previousTime = time;
    // The car is not the camera in replays, on the title, on the verge or when paused.
    if (dt > 0 && dt <= 0.1 && camera.distanceToSquared(this.uCam.value) < (dt * 300) ** 2) {
      this.velocity.subVectors(camera, this.uCam.value).divideScalar(dt);
      this.uVel.value.lerp(this.velocity, 1 - Math.exp(-dt * 8));
    } else this.uVel.value.set(0, 0, 0);
    this.uTime.value = time;
    this.uCam.value.copy(camera);
    const count = this.distant && this.nearDrops === DROPS ? this.shafts.pick(camera, forward) : 0;
    this.mesh.geometry.setDrawRange(0, (this.nearDrops + count * RAIN_PER_LAMP) * 2);
    if (this.covers.length) this.pickCovers(camera);
  }
}
