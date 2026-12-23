import * as THREE from 'three';
import type { Node, TextureNode } from 'three/webgpu';
import { Fn, If, Loop, abs, float, fract, frameId, int, max, min, mix, renderGroup, rtt, screenCoordinate, screenUV, select, smoothstep, texture, uniform, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl';
import { screenView } from './screenSpace';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Motion blur in the title and the replay (the owner's answer of 12-17: there only, never in a race, the garage or
 * the waiting room): what a film camera's shutter leaves on the picture, the motion while it is open, not the motion
 * from one rendered frame to the next. The shutter is `MOTION.exposure` seconds (a 180° shutter at 24 fps: 1/48 s),
 * the same at any frame rate: a frame's motion is scaled by exposure / the frame's time. The streak is centred on the
 * frame's moment and never longer than `MOTION.cap` of the picture's height on either side.
 *
 * Nothing in the scene writes a motion vector for it (that would be a second set of scene shaders, or a velocity
 * target on every frame of every race): the motion is worked out from the depth buffer. A pixel's point is put back
 * where it was a frame ago:
 *  - the world stands still: the point is seen through the camera of the frame before (the sky, at the far plane,
 *    then moves by the camera's turn alone);
 *  - a vehicle near the camera is a box (`MotionBody`: the whole vehicle, its wheels and gun, a box per car of a
 *    train): a point inside it moves with it, from the box's frame now to the box's frame a frame ago. So the car
 *    the camera follows stays sharp (it hardly moves on the screen) while the road, the land and the roadside
 *    streak, as in a panning photograph, and a rival the camera does not follow blurs by its own motion.
 *  - on the followed road car, the visible wheel faces rotate in the steered wheels' planes. The calipers and
 *    arches keep the motion of the body. Only the light visible now can be gathered through a spoke opening.
 * The weights of the gather (McGuire et al., "A Reconstruction Filter for Plausible Motion Blur", 2012, with the
 * neighbourhood's largest motion from a tile pass, and every other sample along the pixel's own motion as in
 * Jimenez 2014): a sample smears over the pixel only as far as its own streak reaches; what lies behind a moving
 * thing shows through its streak; a sample on another object takes nothing by being near in depth. And never a
 * vehicle as the background of the world (a car's colour pulled into the road under its bumper, a ghost edge).
 *
 * Where it sits (`RenderHost.buildPipeline`, from quality medium up, with the lens): on the scene's light with the
 * occlusion and the haze's glow, before the bloom (fed the blurred light, so a lamp's streak glows as a streak) and
 * the vignette, the tone mapping, SMAA or FSR 1, and the lens's grain and dither; after the temporal upscaler (it
 * never sees the blur, its history stays clean). Its two passes (`motion.tiles`, `motion`) are drawn only while the
 * blur is on: off, nothing of it runs but one uniform branch in the composite and the bloom's first pass, and no
 * pipeline is built or changed when it comes on (both are built in the pipeline's first frame).
 *
 * What it cannot do: a vehicle's shadow and lamp pool lie on the road, so they streak with the road (a real shadow
 * would stay with the car); see-through things (rain, smoke, beams) take the motion of the surface behind them.
 * Without the temporal upscaler it reads the scene before SMAA, aliased: an edge across the streak (a start line
 * crossed at speed) shows the raster's steps, softened, and SMAA no longer finds them (with the upscaler the picture
 * it reads is smooth). The followed car is sharp only where it does not move on the screen: in a hairpin the camera
 * keeps its middle and its nose swings, 5–10 px a frame in the replay, and blurs as a real shutter would.
 */

/** the shutter and the streak's limit (live on `game.motionBlur`, for a probe and the owner's choice) */
export const MOTION = {
  /** how long the shutter is open (s): 1/48 is a 180° shutter at 24 fps; 0 = no blur */
  exposure: 1 / 48,
  /** the longest streak's half, as a share of the picture's height (0.03: 32 px of a 1080-line picture either side) */
  cap: 0.03,
  /** a probe's: keeps this frame's motion as it is (the game stands still, the strength can be changed and drawn again) */
  hold: false,
};

/** the boxes the blur knows (a car one, a train one per car), the nearest first */
export const MOTION_BOXES = 8;
/** the gather's samples a pixel (besides itself) */
export const MOTION_SAMPLES = 12;
/** the tile pass' size: one texel for this many pixels across (its texel takes the largest motion within reach of it) */
const TILE = 32;
/** samples per side of the tile pass' grid (over the tile and the streak's reach round it) */
const TILE_GRID = 8;
/** how far round a box a point still moves with the vehicle (m), and how far over the box's floor (the road under the wheels is the world's) */
const BOX_MARGIN = 0.1, BOX_FLOOR = 0.12;
/**
 * How much nearer than a vehicle's surface the world must be to pass in front of it (m, and as a share of the
 * distance): the road round a car is nearer than its bonnet or bumper seen from above, and its streak was laid over
 * the car (the replay's swing shots: headlamps and plate smeared with the road); a rail or post a few metres in
 * front still is.
 */
const WORLD_FRONT = 1, WORLD_FRONT_SHARE = 0.1;
/** a camera or a box that moved this far (m) or turned this much (rad) in a frame was put somewhere else: no motion */
const JUMP_M = 25, JUMP_RAD = 1;

/** a vehicle as the blur sees it: boxes in the frames that move with it */
export interface MotionBody {
  readonly root: THREE.Object3D;
  readonly motion: readonly MotionBox[];
}
/** a box round the whole of a vehicle (or a part that moves of its own: a train's car), in the frame of `node` */
export interface MotionBox {
  node: THREE.Object3D;
  center: THREE.Vector3;
  half: THREE.Vector3;
  wheels?: MotionWheel[];
}

/**
 * A measured box (round a whole vehicle, in its own frame) as the blur takes it: `BOX_MARGIN` larger, and its floor
 * `BOX_FLOOR` over the wheels' bottom (the road a car stands on is not the car).
 */
export function motionBox(node: THREE.Object3D, center: THREE.Vector3, half: THREE.Vector3): MotionBox {
  const top = center.y + half.y + BOX_MARGIN, floor = center.y - half.y + BOX_FLOOR;
  return {
    node,
    center: new THREE.Vector3(center.x, (top + floor) / 2, center.z),
    half: new THREE.Vector3(half.x + BOX_MARGIN, Math.max(0.05, (top - floor) / 2), half.z + BOX_MARGIN),
  };
}

/**
 * The uniform rows: 0–2 put a point of the screen space (`screenSpace.ts`: x right, y down, z the distance along the
 * view axis) into the clip space of the frame before (x, y, w) as the world stands still; then per box eight: three
 * rows into the box's frame (x, y, z, its middle at 0), its half sides, three rows into the clip space of the frame
 * before as the box moved, and its footprint on the screen now (uv: min x, min y, max x, max y).
 */
const WHEEL_BASE = 3 + MOTION_BOXES * 8, WHEEL_ROWS = 5;
const ROWS = WHEEL_BASE + 2 * WHEEL_ROWS;
const rows = Array.from({ length: ROWS }, () => new THREE.Vector4());
/** what the shaders read besides the rows */
let focal = 0;
const state = { wheels: 0, count: 0, scale: 0, cap: 0, on: 0, size: new THREE.Vector2(1, 1) };

// ---------------------------------------------------------------- the frame's motion (CPU)

let sceneActive = false, sceneDt = 0, cutAsked = false, wasActive = false, held = false, heldDt = 0;
let sceneBodies: readonly MotionBody[] = [];
let frameNo = 0;
const prevBox = new WeakMap<MotionBox, { m: THREE.Matrix4; frame: number }>();
const cam = { vp: new THREE.Matrix4(), world: new THREE.Matrix4(), pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
/** the camera of the frame before (for a jump), and its view-projection when the blur was on in it */
const prev = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), valid: false };
const lastVp = new THREE.Matrix4();
let lastDt = 0;

/**
 * Per game frame (`Game.update`): whether the camera is the title's or the replay's (`active`), the vehicles near it
 * (the camera's own subject first) and the game's time of the frame (s; the motion of the frames drawn until the next
 * `motionFrame` took that long).
 */
export function motionScene(active: boolean, bodies: readonly MotionBody[], dt: number) {
  sceneActive = active;
  sceneBodies = bodies;
  sceneDt += Math.max(0, dt);
}

/** The view or its subject changed abruptly: discard the preceding frame on the next draw. */
export function motionCut() {
  cutAsked = true;
}

const S = new THREE.Matrix4().makeScale(1, -1, -1);
const _camS = new THREE.Matrix4(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _p = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion();
const _corner = new THREE.Vector4();

/** row `r` of `m` into `out` */
function row(m: THREE.Matrix4, r: number, out: THREE.Vector4) {
  const e = m.elements;
  return out.set(e[r], e[4 + r], e[8 + r], e[12 + r]);
}

/**
 * Per drawn frame, before the render (`RenderHost`, where the camera carries no jitter): the motion from the frame
 * before, into the uniforms. `width` × `height`: the picture's pixels; `allowed`: the pipeline has the blur's passes
 * (and what they read is there). Returns whether the blur is drawn.
 */
export function motionFrame(camera: THREE.Camera, width: number, height: number, allowed = true, history?: { resetHistory(): void } | null): boolean {
  state.size.set(width, height);
  state.cap = MOTION.cap * height;
  if (MOTION.hold) {
    // (the motion of the frame held, at the shutter asked for now)
    if (!held) heldDt = lastDt;
    held = true;
    sceneDt = 0;
    state.scale = heldDt > 1e-5 ? MOTION.exposure / (2 * heldDt) : 0;
    state.on = allowed && wasActive && MOTION.exposure > 0 ? 1 : 0;
    return state.on > 0;
  }
  if (held) {
    held = false;
    cutAsked = true;
  }
  frameNo++;
  camera.updateMatrixWorld();
  cam.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  cam.world.copy(camera.matrixWorld);
  camera.matrixWorld.decompose(cam.pos, cam.quat, _p);
  const dt = sceneDt;
  sceneDt = 0;
  const active = allowed && sceneActive && MOTION.exposure > 0;
  const jumped = prev.valid && (cam.pos.distanceTo(prev.pos) > JUMP_M || cam.quat.angleTo(prev.quat) > JUMP_RAD);
  // A discontinuity invalidates the temporal upscale even with blur off (garage, low).
  // Consume it once here, before the upscaler starts its next jittered frame.
  if (cutAsked || jumped) history?.resetHistory();
  const cut = cutAsked || !wasActive || !prev.valid || jumped;
  cutAsked = false;
  wasActive = active;
  prev.pos.copy(cam.pos);
  prev.quat.copy(cam.quat);
  prev.valid = true;
  state.wheels = 0;
  if (!active) {
    state.on = 0;
    state.count = 0;
    return false;
  }
  // the camera of the frame before (this one's after a cut: no motion of the camera)
  const before = cut ? cam.vp : _before.copy(lastVp);
  lastVp.copy(cam.vp);
  lastDt = dt;
  _camS.multiplyMatrices(cam.world, S);
  writeStatic(before, _camS);
  focal = dt > 1e-5 ? height * camera.projectionMatrix.elements[5] * 0.5 : 0;
  let k = 0;
  for (const body of sceneBodies) {
    if (!body.root.visible) continue;
    const boxes = body.motion;
    if (k + boxes.length > MOTION_BOXES) break;
    for (const box of boxes) writeBox(k++, box, before, cut);
  }
  state.count = k;
  state.scale = dt > 1e-5 ? MOTION.exposure / (2 * dt) : 0;
  state.on = 1;
  return true;
}
const _before = new THREE.Matrix4();

function writeStatic(before: THREE.Matrix4, camS: THREE.Matrix4) {
  _m.multiplyMatrices(before, camS);
  row(_m, 0, rows[0]);
  row(_m, 1, rows[1]);
  row(_m, 3, rows[2]);
}

function writeBox(k: number, box: MotionBox, before: THREE.Matrix4, cut: boolean) {
  const b = 3 + k * 8;
  box.node.updateWorldMatrix(true, false);
  const now = box.node.matrixWorld;
  _inv.copy(now).invert();
  // into the box's frame, its middle at 0
  _m.makeTranslation(-box.center.x, -box.center.y, -box.center.z).multiply(_inv).multiply(_camS);
  row(_m, 0, rows[b]);
  row(_m, 1, rows[b + 1]);
  row(_m, 2, rows[b + 2]);
  rows[b + 3].set(box.half.x, box.half.y, box.half.z, 0);
  // where the box was a frame ago (as it is now when it was not listed then, or was put somewhere else)
  const was = prevBox.get(box);
  let then = now;
  if (!cut && was && was.frame === frameNo - 1) {
    const moved = _p.setFromMatrixPosition(now).distanceTo(_w.setFromMatrixPosition(was.m));
    const turned = _q.setFromRotationMatrix(_m.extractRotation(now)).angleTo(_r.setFromRotationMatrix(_m.extractRotation(was.m)));
    if (moved < JUMP_M && turned < JUMP_RAD) then = was.m;
  }
  _m.multiplyMatrices(before, then).multiply(_inv).multiply(_camS);
  row(_m, 0, rows[b + 4]);
  row(_m, 1, rows[b + 5]);
  row(_m, 3, rows[b + 6]);
  if (k === 0 && box.wheels) writeWheels(box.wheels, before, then === now);
  if (was) was.m.copy(now), (was.frame = frameNo);
  else prevBox.set(box, { m: now.clone(), frame: frameNo });
  // its footprint now: the eight corners on the screen (all of it if one is behind the camera)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    _p.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).multiply(box.half).add(box.center).applyMatrix4(now);
    _corner.set(_p.x, _p.y, _p.z, 1).applyMatrix4(cam.vp);
    if (_corner.w < 0.05) {
      x0 = y0 = -1e9;
      x1 = y1 = 1e9;
      break;
    }
    const u = (_corner.x / _corner.w) * 0.5 + 0.5, v = 0.5 - (_corner.y / _corner.w) * 0.5;
    x0 = Math.min(x0, u), x1 = Math.max(x1, u), y0 = Math.min(y0, v), y1 = Math.max(y1, v);
  }
  rows[b + 7].set(x0, y0, x1, y1);
}

/** The followed road car's wheels. Spin is the rig's unwrapped angle, including slip and locked brakes. */
interface MotionWheel {
  pivot: THREE.Object3D;
  spin: THREE.Object3D;
  radius: number;
  halfWidth: number;
  back: number;
  brake: { center: THREE.Vector3; half: THREE.Vector3 };
}

const wheelLast = new WeakMap<MotionWheel, { frame: number; angle: number; hub: THREE.Vector3 }>();
const toView = new THREE.Matrix4(), wheelView = new THREE.Matrix4();
const up = new THREE.Vector3(), axis = new THREE.Vector3(), hub = new THREE.Vector3(), oldHub = new THREE.Vector3();

/** Two outward faces can be seen at once. Keep all four angles current even when a face is hidden. */
function writeWheels(wheels: readonly MotionWheel[], before: THREE.Matrix4, cut: boolean) {
  toView.copy(_camS).invert();
  for (const wheel of wheels) {
    const { pivot, spin, radius, halfWidth, brake } = wheel;
    pivot.updateWorldMatrix(true, false);
    const angle = spin.rotation.x, side = Math.sign(pivot.position.x);
    let last = wheelLast.get(wheel);
    if (!last) {
      last = { frame: -1, angle, hub: new THREE.Vector3() };
      wheelLast.set(wheel, last);
    }
    const turn = (angle - last.angle) * side;
    const moving = !cut && last.frame === frameNo - 1 && Number.isFinite(turn) && Math.abs(turn) > 1e-5;
    oldHub.copy(last.hub);
    last.angle = angle;
    last.frame = frameNo;
    last.hub.setFromMatrixPosition(pivot.matrixWorld);
    if (!moving || state.wheels === 2) continue;
    wheelView.multiplyMatrices(toView, pivot.matrixWorld);
    hub.setFromMatrixPosition(wheelView);
    axis.setFromMatrixColumn(wheelView, 0).normalize().multiplyScalar(side);
    // Skip an edge-on face (the ray scarcely intersects the spoke plane), and tiny wheels.
    if (hub.z < 2 * radius || axis.dot(hub) > -0.3 * hub.length() || radius * focal < 8 * hub.z) continue;
    oldHub.applyMatrix4(before);
    if (!Number.isFinite(oldHub.x + oldHub.y)) continue;
    _p.copy(last.hub).applyMatrix4(cam.vp);
    const b = WHEEL_BASE + WHEEL_ROWS * state.wheels++;
    // Centre + angle, outward axle + half width, upright + radius, fixed caliper bounds
    // in the face plane, hub motion (px) + outermost brake depth + inner depth limit.
    rows[b].set(hub.x, hub.y, hub.z, turn);
    rows[b + 1].set(axis.x, axis.y, axis.z, halfWidth);
    up.setFromMatrixColumn(wheelView, 1).normalize();
    rows[b + 2].set(up.x, up.y, up.z, radius);
    const { center, half } = brake;
    rows[b + 3].set(center.y, center.z * side, half.y + 0.004, half.z + 0.004);
    rows[b + 4].set((_p.x - oldHub.x) * 0.5 * state.size.x, (oldHub.y - _p.y) * 0.5 * state.size.y,
      Math.max(halfWidth * 0.31, center.x * side + half.x + 0.004), wheel.back);
  }
}

/**
 * What the shader works out at a point of the screen (`at`: uv, y down; `d`: its distance along the view axis, m):
 * its streak's half (px, along the motion, capped) and the box it is in (−1: the world). For tests.
 */
export function motionAt(at: THREE.Vector2, d: number, half: THREE.Vector2): { v: THREE.Vector2; id: number } {
  const P = new THREE.Vector4((at.x * 2 - 1) * half.x * d, (at.y * 2 - 1) * half.y * d, d, 1);
  let cx = rows[0].dot(P), cy = rows[1].dot(P), cw = rows[2].dot(P), id = -1;
  for (let k = 0; k < state.count; k++) {
    const b = 3 + k * 8, r = rows[b + 7], h = rows[b + 3];
    if (at.x < r.x || at.y < r.y || at.x > r.z || at.y > r.w) continue;
    if (Math.abs(rows[b].dot(P)) > h.x || Math.abs(rows[b + 1].dot(P)) > h.y || Math.abs(rows[b + 2].dot(P)) > h.z) continue;
    cx = rows[b + 4].dot(P);
    cy = rows[b + 5].dot(P);
    cw = rows[b + 6].dot(P);
    id = k;
    break;
  }
  if (!(cw > 1e-4)) return { v: new THREE.Vector2(), id };
  const v = new THREE.Vector2(at.x - (cx / cw * 0.5 + 0.5), at.y - (0.5 - cy / cw * 0.5)).multiply(state.size).multiplyScalar(state.scale);
  const len = v.length();
  if (len > state.cap) v.multiplyScalar(state.cap / len);
  return { v, id };
}

/** what a sample's light counts for in the gather (the shader's weights, for tests): see `sampleWeight` in the shader */
export function sampleWeight(o: { dist: number; dX: number; dY: number; lenX: number; lenY: number; idX: number; idY: number }): number {
  const lenX = Math.max(o.lenX, 0.5), lenY = Math.max(o.lenY, 0.5);
  const same = o.idX === o.idY;
  const ext = same ? Math.max(o.dX * 0.03, 0.05) : Math.max(o.dX * 0.003, 0.01);
  const sat = (x: number) => Math.min(1, Math.max(0, x));
  const gap = o.idX >= 0 && o.idY < 0 ? Math.max(WORLD_FRONT, o.dX * WORLD_FRONT_SHARE) : 0;
  const front = sat(1 - (o.dY - (o.dX - gap)) / ext), back = sat(1 - (o.dX - o.dY) / ext);
  const cone = (len: number) => sat(1 - o.dist / len);
  const cyl = (len: number) => 1 - THREE.MathUtils.smoothstep(o.dist, 0.95 * len, 1.05 * len);
  const behind = o.idX >= 0 || o.idY < 0 ? 1 : 0;
  return front * cone(lenY) + back * cone(lenX) * behind + (same ? 2 * cyl(lenY) * cyl(lenX) : 0);
}

/** the blur's state now, for a probe (`game.motionBlur`) */
export const motionState = () => ({
  on: state.on > 0, boxes: state.count, wheels: state.wheels, scale: state.scale, cap: state.cap, held,
  // Signed angles swept during the exposure, before the per-pixel streak limit.
  wheelSweep: Array.from({ length: state.wheels }, (_, i) => rows[WHEEL_BASE + i * WHEEL_ROWS].w * state.scale * 2),
});

// ---------------------------------------------------------------- the passes (GPU)

interface Shared {
  rows: N;
  count: N;
  wheels: N;
  scale: N;
  cap: N;
  size: N;
  on: N;
}
let shared: Shared | null = null;
function u(): Shared {
  if (!shared) {
    const value = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
    shared = {
      rows: (uniformArray(rows) as N).setGroup(renderGroup),
      count: value(() => state.count),
      wheels: value(() => state.wheels),
      scale: value(() => state.scale),
      cap: value(() => state.cap),
      size: (uniform(state.size) as N).setGroup(renderGroup),
      on: value(() => state.on),
    };
  }
  return shared;
}

export interface MotionBlurPasses {
  dispose(): void;
  /** `plain` while the blur is off; the blurred scene light (with the occlusion and the haze's glow) while it is on */
  over(plain: Node<'vec4'>, sampleOnly?: boolean): Node<'vec4'>;
  /** the same at a place (uv) of one's own, for a pass that is drawn after them; `plain(at)`: the scene's light there */
  at(plain: (at: Node<'vec2'>) => Node<'vec4'>, at: Node<'vec2'>): Node<'vec4'>;
  /** before each render: draw the two passes this frame or not (`motionFrame`'s answer) */
  update(on: boolean): void;
  /** the blurred picture's size against the output's, from now on */
  setResolutionScale(scale: number): void;
}

/**
 * The blur's passes for one pipeline: `depth` the scene's depth, `lit(at)` the scene's light at a uv (the colour
 * with the occlusion and the haze's glow: what the composite shows), `scale` the size of the blurred picture against
 * the output (the scene's own when it is drawn smaller and brought up after).
 */
export function motionBlur(depth: TextureNode, camera: THREE.PerspectiveCamera, lit: (at: Node<'vec2'>) => Node<'vec4'>, scale = 1): MotionBlurPasses {
  const view = screenView(depth, camera);
  const s = u();

  /** a point's streak half (px), distance and box (−1: the world): (vx, vy, d, id). Statements: inside a Fn */
  const motionOf = (p: N) => {
    const size: N = vec2(depth.size(int(0)) as N);
    // (the depth of a texel's middle, as written: between texels a depth stands on another place's ray)
    const q: N = p.mul(size).floor().add(0.5).div(size).toVar();
    const d: N = view.distance(q).toVar();
    const P: N = vec4(view.point(q, d), 1).toVar();
    const r = (i: N): N => s.rows.element(i);
    const clip: N = vec3(r(int(0)).dot(P), r(int(1)).dot(P), r(int(2)).dot(P)).toVar();
    const id: N = float(-1).toVar();
    Loop({ start: int(0), end: int(s.count), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
      const b: N = i.mul(8).add(3);
      const rect: N = r(b.add(7));
      If(id.lessThan(0).and(q.x.greaterThanEqual(rect.x)).and(q.y.greaterThanEqual(rect.y)).and(q.x.lessThanEqual(rect.z)).and(q.y.lessThanEqual(rect.w)), () => {
        const l: N = vec3(r(b).dot(P), r(b.add(1)).dot(P), r(b.add(2)).dot(P));
        const h: N = r(b.add(3)).xyz;
        const out: N = abs(l).sub(h);
        If(max(max(out.x, out.y), out.z).lessThanEqual(0), () => {
          clip.assign(vec3(r(b.add(4)).dot(P), r(b.add(5)).dot(P), r(b.add(6)).dot(P)));
          id.assign(float(i));
        });
      });
    });
    const w: N = clip.z.max(1e-4);
    const before: N = vec2(clip.x.div(w).mul(0.5).add(0.5), clip.y.div(w).mul(-0.5).add(0.5));
    const v: N = q.sub(before).mul(s.size).mul(s.scale).toVar();
    const len: N = v.length();
    const capped: N = v.mul(min(float(1), s.cap.div(len.max(1e-4))));
    return { motion: vec4(select(clip.z.greaterThan(1e-4), capped, vec2(0)), d, id), point: P.xyz };
  };

  // The neighbourhood's largest motion, a texel per `TILE` pixels: a pixel that stands still beside something that
  // moves is reached by that thing's streak (a tree against the sky on the move) only if it knows of it.
  const tiles = rtt(
    Fn(() => {
      const c: N = uv();
      // (the tile and the longest streak round it, in uv)
      const reach: N = vec2(TILE / 2).add(s.cap).div(s.size);
      const best: N = vec3(0).toVar();
      Loop({ start: int(0), end: int(TILE_GRID * TILE_GRID), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
        const cell: N = vec2(float(i.mod(TILE_GRID)), float(i.div(TILE_GRID))).add(0.5).div(TILE_GRID).mul(2).sub(1);
        const m: N = motionOf(c.add(reach.mul(cell)).clamp(0, 1)).motion.toVar();
        const len: N = m.xy.length();
        If(len.greaterThan(best.z), () => {
          best.assign(vec3(m.xy, len));
        });
      });
      return vec4(best.xy, 0, 1);
    })(),
    null,
    null,
    { resolutionScale: 1 / TILE, autoUpdate: false, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false },
  ) as unknown as TextureNode & { textureNeedsUpdate: boolean; renderTarget: THREE.RenderTarget };
  tiles.renderTarget.texture.name = 'motion.tiles';

  // Test the aperture in the plane of the spokes. A ray between them can hit the disc, a fixed
  // caliper, even the road behind the wheel. None of those depths alone gives the aperture.
  const wheelAt = (b: N) => {
    const C: N = s.rows.element(b), A: N = s.rows.element(b.add(1)), U: N = s.rows.element(b.add(2));
    const brake: N = s.rows.element(b.add(3)), drive: N = s.rows.element(b.add(4));
    const centre: N = C.xyz.add(A.xyz.mul(A.w.mul(0.78)));
    const radius = (ray: N): N => ray.mul(centre.dot(A.xyz).div(ray.dot(A.xyz).min(-0.01))).sub(centre);
    const yz = (D: N): N => vec2(D.dot(U.xyz), D.dot(A.xyz.cross(U.xyz)));
    const brakeAt = (p: N): N => {
      const off: N = abs(p.sub(brake.xy)).sub(brake.zw);
      return max(off.x, off.y).lessThanEqual(0);
    };
    // The bead overlaps the metal rim slightly. Exclude it at either end of a tap.
    const limit2: N = U.w.mul(U.w).mul(0.94);
    const layer = (P: N) => {
      const D: N = P.sub(C.xyz), axial: N = D.dot(A.xyz), plane: N = yz(D);
      const valid: N = axial.greaterThan(drive.w).and(axial.lessThan(A.w.add(0.004))).and(plane.dot(plane).lessThan(limit2));
      const spoke: N = axial.greaterThan(drive.z);
      return { valid, spoke, fixed: spoke.not().and(brakeAt(plane)) };
    };
    return { C, A, U, drive, centre, radius, layer, yz, brakeAt, limit2 };
  };

  const blurred = rtt(
    Fn(() => {
      const X: N = uv().toVar();
      const { motion, point: P } = motionOf(X);
      const mx: N = motion.toVar();
      const still: N = vec4(lit(X)).toVar();
      const vN: N = (tiles as N).sample(X).xy.toVar();
      const out: N = vec4(0).toVar();
      // Wheel motion stays local. Putting it into the tile maximum would drag the arch and road with it.
      const wheel: N = int(-1).toVar();
      const rect: N = s.rows.element(int(10)); // the followed vehicle's screen bounds
      const texels: N = vec2(depth.size(int(0)) as N);
      const atDepth = (p: N): N => p.mul(texels).floor().add(0.5).div(texels);
      const ray: N = view.point(X, float(1));
      If(s.wheels.greaterThan(0).and(X.x.greaterThanEqual(rect.x)).and(X.y.greaterThanEqual(rect.y)).and(X.x.lessThanEqual(rect.z)).and(X.y.lessThanEqual(rect.w)), () => {
        Loop({ start: int(0), end: int(s.wheels), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
          const b: N = i.mul(WHEEL_ROWS).add(WHEEL_BASE);
          const { C, A, U, radius, limit2 } = wheelAt(b);
          const R: N = radius(ray).toVar();
          const D: N = P.sub(C.xyz), axial: N = D.dot(A.xyz);
          const rim: N = D.dot(D).sub(axial.mul(axial)).lessThan(limit2);
          // In the projected opening, keep the tyre out but allow the view through to the background.
          const visible: N = axial.lessThan(A.w.add(0.004)).and(rim.or(axial.lessThan(A.w.mul(-1.2))));
          If(visible.and(R.dot(R).lessThan(U.w.mul(U.w).mul(0.86))), () => {
            wheel.assign(b);
          });
        });
      });
      If(wheel.greaterThanEqual(0), () => {
        const { C, A, drive, centre, radius, layer, yz, brakeAt } = wheelAt(wheel);
        const R: N = radius(ray).toVar(), T: N = A.xyz.cross(R).toVar();
        const px: N = s.size.y.mul(0.5).div((view.half as N).y.mul(centre.z));
        const limit: N = s.cap.div(R.length().mul(px).max(1)).min(Math.PI);
        const turn: N = C.w.mul(s.scale).clamp(limit.negate(), limit).toVar();
        const here = layer(P);
        const fixed: N = here.valid.not().or(here.fixed).toVar();
        // Intersect this ray with the front of the caliper. Its colour can fill an opening
        // hidden by a spoke, but only where the caliper actually lies, never around the wheel.
        const onBrake: N = ray.mul(C.xyz.dot(A.xyz).add(drive.z).div(ray.dot(A.xyz).min(-0.01)));
        const overBrake: N = here.spoke.and(brakeAt(yz(onBrake.sub(C.xyz)))).toVar();
        const weight: N = float(1).toVar(), sum: N = still.toVar();
        Loop({ start: int(0), end: int(MOTION_SAMPLES), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
          // Skip t = 0, already counted at the centre.
          const t: N = float(i.add(i.div(MOTION_SAMPLES / 2))).mul(2 / MOTION_SAMPLES).sub(1);
          const angle: N = turn.mul(t);
          const p: N = centre.add(R.mul(angle.cos())).add(T.mul(angle.sin()));
          const arc: N = p.xy.div(p.z).div(view.half).mul(0.5).add(0.5).sub(X).mul(s.size);
          const delta: N = arc.add(drive.xy.mul(s.scale).mul(t)).toVar();
          const Y: N = X.add(delta.mul(min(float(1), s.cap.div(delta.length().max(1e-4)))).div(s.size)).clamp(0, 1).toVar();
          const q: N = atDepth(Y).toVar();
          const sample = layer(view.point(q, view.distance(q)));
          // A gap shows this pixel's background whenever a spoke is not in front of it.
          const keep: N = fixed.and(sample.valid.and(sample.spoke).not());
          const take: N = sample.valid.and(sample.fixed.not().or(overBrake));
          const a: N = select(keep.or(take), float(1), float(0));
          sum.addAssign(select(keep, still, vec4(lit(Y)).min(6e4)).mul(a));
          weight.addAssign(a);
        });
        out.assign(sum.div(weight));
      }).ElseIf(vN.length().lessThan(0.5), () => {
        out.assign(still);
      }).Else(() => {
        const vX: N = mx.xy, dX: N = mx.z, idX: N = mx.w;
        const lenX: N = vX.length().max(0.5).toVar();
        const weight: N = float(1).div(lenX).toVar();
        const sum: N = still.mul(weight).toVar();
        // a different place along the streak in every pixel and every frame: no row of copies (interleaved gradient noise)
        const n: N = screenCoordinate.xy.add(float(frameId).mod(64).mul(5.588238));
        const jitter: N = fract(fract(n.x.mul(0.06711056).add(n.y.mul(0.00583715))).mul(52.9829189)).sub(0.5);
        Loop({ start: int(0), end: int(MOTION_SAMPLES), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
          const t: N = mix(float(-1), float(1), float(i).add(jitter).add(1).div(MOTION_SAMPLES + 1));
          // (every other sample along the pixel's own motion: the neighbourhood's may go another way)
          const dir: N = select(i.mod(2).equal(0), vN, vX);
          const off: N = dir.mul(t).toVar();
          const Y: N = X.add(off.div(s.size)).clamp(0, 1).toVar();
          const my: N = motionOf(Y).motion.toVar();
          const dist: N = off.length();
          const lenY: N = my.xy.length().max(0.5);
          const dY: N = my.z, idY: N = my.w;
          const same: N = abs(idY.sub(idX)).lessThan(0.5);
          // (one object: soft in depth; two: whichever is in front)
          const ext: N = select(same, max(dX.mul(0.03), 0.05), max(dX.mul(0.003), 0.01));
          // (the world in front of a vehicle: only clearly in front, see `WORLD_FRONT`)
          const gap: N = select(idX.greaterThanEqual(0).and(idY.lessThan(0)), max(dX.mul(WORLD_FRONT_SHARE), WORLD_FRONT), float(0));
          const front: N = dY.sub(dX.sub(gap)).div(ext).oneMinus().saturate();
          const back: N = dX.sub(dY).div(ext).oneMinus().saturate();
          const coneY: N = dist.div(lenY).oneMinus().saturate(), coneX: N = dist.div(lenX).oneMinus().saturate();
          const cyl: N = smoothstep(lenY.mul(0.95), lenY.mul(1.05), dist).oneMinus().mul(smoothstep(lenX.mul(0.95), lenX.mul(1.05), dist).oneMinus());
          // (a vehicle is never the world's background: its colour pulled into the road under it was a ghost edge)
          const behind: N = select(idX.greaterThanEqual(0).or(idY.lessThan(0)), float(1), float(0));
          const a: N = front.mul(coneY).add(back.mul(coneX).mul(behind)).add(select(same, cyl.mul(2), float(0)));
          sum.addAssign(vec4(lit(Y)).min(6e4).mul(a));
          weight.addAssign(a);
        });
        out.assign(sum.div(weight));
      });
      return vec4(out.rgb, 1);
    })(),
    null,
    null,
    { resolutionScale: scale, autoUpdate: false, depthBuffer: false },
  ) as unknown as TextureNode & { textureNeedsUpdate: boolean; renderTarget: THREE.RenderTarget };
  blurred.renderTarget.texture.name = 'motion';
  // The bloom runs later in the same frame. Sample the texture there without
  // registering this RTT pass again in its high-pass material.
  const result = texture(blurred.renderTarget.texture);

  // (built in the pipeline's first frame, then drawn only while the blur is on)
  let primed = false;
  return {
    // `plain` first, the blurred light only after it: a material's passes are drawn in the order the build met them,
    // and the passes are nested `render` calls whose depth is in every shader's key (`compileAtPassDepth`). Met
    // first, the blur's pass drew the scene pass from inside itself while it was on: the scene, its shadow maps, the
    // occlusion and the haze one level deeper than while it was off, every vehicle's shaders built again at a race's
    // countdown. So the scene and the passes it feeds are drawn by the composite, in the same place whatever the blur
    // does (a few reads of the plain light per pixel while it is on).
    over: (plain, sampleOnly) =>
      Fn(() => {
        const c: N = vec4(plain).toVar();
        If(s.on.greaterThan(0.5), () => {
          c.assign(((sampleOnly ? result : blurred) as N).sample(screenUV));
        });
        return c;
      })(),
    at: (plain, at) =>
      Fn(() => {
        const p: N = vec2(at).toVar(), c: N = vec4(0).toVar();
        If(s.on.greaterThan(0.5), () => {
          c.assign((result as N).sample(p));
        }).Else(() => {
          c.assign(plain(p));
        });
        return c;
      })(),
    dispose() {
      blurred.dispose();
      tiles.dispose();
    },
    setResolutionScale(scale) {
      (blurred as unknown as { setResolutionScale(scale: number): void }).setResolutionScale(scale);
    },
    update(on) {
      const draw = on || !primed;
      primed = true;
      tiles.textureNeedsUpdate = draw;
      blurred.textureNeedsUpdate = draw;
    },
  };
}
