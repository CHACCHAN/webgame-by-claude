import * as THREE from 'three';
import type { Material } from 'three';
import { Fn, If, Loop, abs, float, int, max, min, mix, positionWorld, renderGroup, smoothstep, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The shade of the vehicles on the ground: what makes a car stand on the road and not float over it.
 *
 * The street lamps are one light without a shadow map (`lampField.ts`: a map per lamp is out of the question), only
 * the sun / moon and the followed car's headlights have maps, and the screen's ambient occlusion is cut where a
 * pixel is bright, which is just where a lamp's pool lies (`RenderHost` `AO.keepAbove`). So under a lamp the road
 * under and beside a car was as orange as the open road, and at quality medium (no ambient occlusion) in rain (no
 * moon shadow) a car had no shade at all (the five critics' pictures of 12-15, all courses). Here each vehicle is a
 * few boxes (a car its body and its roof, a train one per car; `CarVisual.shade`, the autobahn's traffic
 * `AutobahnTraffic.near`), measured once on its model, set each frame in
 * world space (`shadeBodies`, the nearest `SHADE_BODIES` to the camera) and handed to the shaders as one shared
 * uniform array. The ground (`receiveVehicleShade`: the road and the land at quality medium and up) works out
 *  - for every street lamp of its cell (`lampShade`, in `LampFieldNode`): whether the line from the pixel to the
 *    lamp's head passes through a box, softly: by how far it misses the box (`clearance`), against a penumbra
 *    that widens with the distance from the box as a lamp head's face does (`face`), never sharper than a car's
 *    rounded edges (`edge`). Its light and its pool both;
 *  - for the headlights of other vehicles (the spots without a shadow map, `beamShade`, in `BeamLightNode`): the
 *    same, so a car's shadow runs ahead of it in the lights of the one behind; a vehicle never shades its own;
 *  - for the sky (`vehicleSky`, the material's `aoNode`: three.js lays it on the light from the sky and the
 *    environment, never on the sun, the moon, the lamps or the beams, which have their own): the dark under a car
 *    and the soft band beside it, as a camera sees it on an overcast day or by night between the lamps.
 * Nothing is drawn, no light is added, no texture is read (16 a fragment may have): the boxes are numbers, and a
 * pixel far from every box (most of the picture) tests the distance to each and goes on.
 *
 * The garage and the waiting room keep their own look (no bodies there: `Game.updateShade`). A vehicle does not
 * shade another vehicle, nor itself: what lies on a body is the shadow maps' and the screen's occlusion's.
 */

/** boxes the shaders know: the nearest to the camera first; a car takes two, a train three */
export const SHADE_BODIES = 16;

/**
 * The shade's numbers (uniforms: live on `game.vehicleShade` for a probe).
 *  - `lamp`, `beam`, `sky`: how much of a street lamp's light, of another vehicle's headlights, of the sky's light a
 *    body takes away (1 = what the geometry says, 0 = none);
 *  - `edge`: the penumbra's least half width (m): a car's body is rounded, a box is not;
 *  - `face`, `headFace`: a lamp head's and a headlamp's luminous face as a radius (m): the penumbra at a distance d
 *    from the body, with the light L away, is `face` × d / L;
 *  - `round`: the footprint's corner radius in the sky's shade (m);
 *  - `far`: bodies further than this from the camera (m) fade out (their shade is a few pixels there).
 */
export const VEHICLE_SHADE = { lamp: 1, beam: 1, sky: 1, edge: 0.07, face: 0.3, headFace: 0.12, round: 0.3, far: 160 };

/**
 * How far from a box (m, besides its own half diagonal) a street lamp's shadow is looked for: at least `LAMP_REACH`,
 * and `LAMP_THROW` × the box's height. A lamp lights nothing further off than the field's reach (42 m), so a shadow
 * thrown by a body h high from a lamp H up ends within 42 h / H of it: 7 h for the lowest lamp heads (6 m) a road
 * has. A car's is 9 m, a train car's (3.7 m) 26 m; cut shorter, the shadow of a long body ended in a line.
 */
const LAMP_REACH = 12, LAMP_THROW = 7;
/** how far beside a box (m) the sky's shade is looked for, and how far below its floor (a road under a bridge a car stands on is not under the car) */
const SKY_REACH = 3.5, SKY_BELOW = 1.5;
/** the least the sky's shade leaves (the light a lit road around throws under a car) */
export const SKY_LEAST = 0.03;

/** a box a vehicle's shade is worked out from: in the frame of `node`, its middle and half its sides (m) */
export interface ShadeBox {
  node: THREE.Object3D;
  center: THREE.Vector3;
  half: THREE.Vector3;
}

/** a vehicle as the shade sees it (`CarVisual`): its boxes, and the slots of the list it got this frame (−1: none) */
export interface ShadeBody {
  readonly root: THREE.Object3D;
  readonly shade: readonly ShadeBox[];
  shadeSlot: number;
  shadeSlots: number;
}

/**
 * Four rows per box: the box's three axes in the world with the offset that puts a world point into its frame
 * (`axis · p + w`), then its half sides and its weight (0 … 1: fading out).
 */
const rows = Array.from({ length: SHADE_BODIES * 4 }, () => new THREE.Vector4(0, 0, 0, 0));
let used = 0;

const _m = new THREE.Matrix4(), _c = new THREE.Vector3(), _a = new THREE.Vector3();
const _order: { body: ShadeBody; d: number }[] = [];

/** how many boxes are listed this frame, and the weight of box `k` (for probes and tests) */
export const shadeCount = () => used;
export const shadeWeight = (k: number) => rows[k * 4 + 3].w;

/** how long (s) a body's shade takes to come in, when it is listed anew or its weight would jump up */
export const SHADE_FADE = 0.4;
/** each listed body's weight, and the call it was listed in (a body missing from a call starts again from 0) */
const weights = new WeakMap<ShadeBody, { weight: number; call: number }>();
let call = 0;

/**
 * Per frame: the vehicles whose shade the ground shows, nearest to `eye` first, until the list is full. The list
 * ends where the first body that did not fit (or `far`) begins, and a body counts for nothing there: bodies that
 * trade places at the end do so at the same distance, so none pops in or out. What can still jump (a body
 * appearing, teleported or taken out of the list without passing that end: the edge moves) only comes in over
 * `SHADE_FADE` from the weight it had (`dt`: the frame's real time; without it, at once). Hidden roots are left out.
 */
export function shadeBodies(eye: THREE.Vector3, bodies: readonly ShadeBody[], dt = Infinity) {
  _order.length = 0;
  for (const body of bodies) {
    body.shadeSlot = -1;
    body.shadeSlots = 0;
    if (!body.root.visible || !body.shade.length) continue;
    _order.push({ body, d: body.root.position.distanceTo(eye) });
  }
  _order.sort((a, b) => a.d - b.d);
  let slot = 0, edge = VEHICLE_SHADE.far;
  for (const { body, d } of _order) {
    if (d >= edge) break;
    if (slot + body.shade.length > SHADE_BODIES) {
      edge = d;
      break;
    }
    body.shadeSlot = slot;
    body.shadeSlots = body.shade.length;
    slot += body.shade.length;
  }
  used = 0;
  call++;
  for (const { body, d } of _order) {
    if (body.shadeSlot < 0) continue;
    const target = 1 - THREE.MathUtils.smoothstep(d, edge * 0.8, edge);
    const was = weights.get(body);
    const weight = Math.min(target, (was && was.call === call - 1 ? was.weight : 0) + dt / SHADE_FADE);
    weights.set(body, { weight, call });
    for (const box of body.shade) {
      box.node.updateWorldMatrix(true, false);
      writeBox(used++, box, box.node.matrixWorld, weight);
    }
  }
}

/** a box into its four rows, from its node's matrix (rotation, translation and a scale per axis) */
function writeBox(k: number, box: ShadeBox, matrix: THREE.Matrix4, weight: number) {
  _m.copy(matrix);
  _c.copy(box.center).applyMatrix4(_m);
  const half = [box.half.x, box.half.y, box.half.z];
  for (let i = 0; i < 3; i++) {
    _a.setFromMatrixColumn(_m, i);
    const scale = _a.length() || 1;
    _a.divideScalar(scale);
    rows[k * 4 + i].set(_a.x, _a.y, _a.z, -_a.dot(_c));
    half[i] *= scale;
  }
  rows[k * 4 + 3].set(half[0], half[1], half[2], weight);
}

/**
 * How far the segment from `o` to `o + d` stays from a box of half sides `h` round the origin (in the box's frame,
 * metres): the least, over the segment, of the box's distance as a box grows (each side pushed out by as much);
 * below 0 the segment passes through it, as deep as that. Each pair of the three slabs, and each slab with the
 * segment's own ends, says how far the box must grow before their stretches of the line meet; the largest of those
 * is the answer (stretches on a line meet all together once they meet in pairs).
 */
export function clearance(o: THREE.Vector3, d: THREE.Vector3, h: THREE.Vector3): number {
  const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z], H = [h.x, h.y, h.z], A = D.map(Math.abs);
  let m = -Math.min(H[0], H[1], H[2]);
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) m = Math.max(m, (Math.abs(O[j] * D[i] - O[i] * D[j]) - H[i] * A[j] - H[j] * A[i]) / (A[i] + A[j] + 1e-5));
  for (let i = 0; i < 3; i++) m = Math.max(m, Math.abs(O[i] + 0.5 * D[i]) - 0.5 * A[i] - H[i]);
  return m;
}

/** `clearance` in a shader */
function clearanceNode(o: N, d: N, h: N): N {
  const a: N = abs(d);
  const pair = (oi: N, oj: N, di: N, dj: N, hi: N, hj: N, ai: N, aj: N): N => abs(oj.mul(di).sub(oi.mul(dj))).sub(hi.mul(aj)).sub(hj.mul(ai)).div(ai.add(aj).add(1e-5));
  const xy = pair(o.x, o.y, d.x, d.y, h.x, h.y, a.x, a.y);
  const xz = pair(o.x, o.z, d.x, d.z, h.x, h.z, a.x, a.z);
  const yz = pair(o.y, o.z, d.y, d.z, h.y, h.z, a.y, a.z);
  const ends: N = abs(o.add(d.mul(0.5))).sub(a.mul(0.5)).sub(h);
  return max(max(max(xy, xz), max(yz, ends.x)), max(max(ends.y, ends.z), min(min(h.x, h.y), h.z).negate()));
}

/**
 * What a box takes of the sky's light at a point on the ground (`o`: the point in the box's frame, `h`: its half
 * sides): 0 … ~0.95. Beside it, a wall of its height as seen from that far off (½ (1 − cos) of the angle up to its
 * top) and only over the part of the horizon its length fills; under it, more the further in (a car's floor is
 * a hand over the road: under its middle the sky shows only through the gap at the sides). Corners take half.
 * (What the shader works out: for tests.)
 */
export function skyShade(o: THREE.Vector3, h: THREE.Vector3, round = VEHICLE_SHADE.round): number {
  const top = h.y - o.y;
  if (top <= 0) return 0;
  const r = Math.min(round, h.x, h.z);
  const qx = Math.abs(o.x) - (h.x - r), qz = Math.abs(o.z) - (h.z - r);
  const sd = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
  const gap = Math.max(0, -h.y - o.y);
  if (sd <= 0) return 0.5 + 0.45 * smooth(0, 0.35 + 2 * gap, -sd);
  const wall = 0.5 * (1 - sd / Math.hypot(sd, top));
  const side = qx > qz ? 2 * h.z : 2 * h.x;
  const u = (0.64 * side) / sd;
  const corner = Math.min(Math.max(qx, 0), Math.max(qz, 0)) / Math.max(qx, qz, 1e-6);
  return wall * (u / Math.hypot(1, u)) * (1 - 0.5 * corner);
}
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

/** `skyShade` in a shader */
function skyShadeNode(o: N, h: N, round: N): N {
  const top: N = h.y.sub(o.y);
  const r: N = min(round, min(h.x, h.z));
  const q: N = abs(o.xz).sub(vec2(h.x, h.z).sub(r));
  const sd: N = max(q, 0).length().add(min(max(q.x, q.y), 0)).sub(r);
  const gap: N = max(h.y.negate().sub(o.y), 0);
  const under: N = smoothstep(0, gap.mul(2).add(0.35), sd.negate()).mul(0.45).add(0.5);
  const out: N = max(sd, 1e-3);
  const wall: N = out.div(out.mul(out).add(top.mul(top)).sqrt()).oneMinus().mul(0.5);
  const side: N = q.x.greaterThan(q.y).select(h.z, h.x).mul(2);
  const u: N = side.mul(0.64).div(out);
  const qq: N = max(q, 0);
  const corner: N = min(qq.x, qq.y).div(max(max(q.x, q.y), 1e-6));
  const beside: N = wall.mul(u.div(u.mul(u).add(1).sqrt())).mul(corner.mul(-0.5).add(1));
  return sd.greaterThan(0).select(beside, under).mul(top.greaterThan(0).select(float(1), float(0)));
}

interface Shared {
  rows: N;
  count: N;
  lamp: N;
  beam: N;
  sky: N;
  edge: N;
  face: N;
  headFace: N;
  round: N;
}
let shared: Shared | null = null;
function u(): Shared {
  if (!shared) {
    const value = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
    shared = {
      rows: (uniformArray(rows) as N).setGroup(renderGroup),
      count: value(() => used),
      lamp: value(() => VEHICLE_SHADE.lamp),
      beam: value(() => VEHICLE_SHADE.beam),
      sky: value(() => VEHICLE_SHADE.sky),
      edge: value(() => VEHICLE_SHADE.edge),
      face: value(() => VEHICLE_SHADE.face),
      headFace: value(() => VEHICLE_SHADE.headFace),
      round: value(() => VEHICLE_SHADE.round),
    };
  }
  return shared;
}

/** box `i` of the list: the point `P` (world) in its frame, a direction `D` (world) in its frame, its half sides and weight */
function box(i: N) {
  const { rows: r } = u();
  const b: N = i.mul(4);
  const r0: N = r.element(b).toVar(), r1: N = r.element(b.add(1)).toVar(), r2: N = r.element(b.add(2)).toVar(), r3: N = r.element(b.add(3)).toVar();
  return {
    at: (P: N): N => vec3(r0.xyz.dot(P).add(r0.w), r1.xyz.dot(P).add(r1.w), r2.xyz.dot(P).add(r2.w)),
    along: (D: N): N => vec3(r0.xyz.dot(D), r1.xyz.dot(D), r2.xyz.dot(D)),
    half: r3.xyz as N,
    weight: r3.w as N,
  };
}

const boxes = (body: (i: N) => void) => Loop({ start: int(0), end: int(u().count), type: 'int', condition: '<' }, ({ i }: { i: N }) => body(i));

/**
 * The share of each street lamp's light that reaches `P` (world) past the vehicles: `heads` are the lamp heads
 * (world), one per slot of the lamp field's cell. A vec4, one per lamp. Statements: call it where a stack is open
 * (a light's set-up, a `Fn`).
 */
export function lampShade(P: N, heads: N[]): N {
  const s = u();
  const seen: N = vec4(1).toVar();
  boxes((i) => {
    const b = box(i);
    const o: N = b.at(P).toVar();
    const reach: N = b.half.length().add(max(b.half.y.mul(2 * LAMP_THROW), LAMP_REACH));
    If(o.dot(o).lessThan(reach.mul(reach)), () => {
      const far: N = o.length();
      const one = (head: N): N => {
        const D: N = head.sub(P);
        // (never quite 0: a smoothstep with equal edges is undefined, and `edge` / `face` 0 are a probe's values)
        const soft: N = s.edge.add(s.face.mul(far).div(D.length().max(1e-3))).max(1e-3);
        return smoothstep(soft.negate(), soft, clearanceNode(o, b.along(D), b.half));
      };
      seen.mulAssign(mix(vec4(1), vec4(one(heads[0]), one(heads[1]), one(heads[2]), one(heads[3])), b.weight));
    });
  });
  return mix(vec4(1), seen, s.lamp).clamp().toVar();
}

/**
 * The share of a headlight's light (from `L`, world) that reaches `P` past the vehicles other than its own (`own`:
 * the first slot and the count of the boxes of the vehicle it belongs to), worked out only where `lit` > 0.
 * Statements: call it where a stack is open.
 */
export function beamShade(P: N, L: N, own: N, lit: N): N {
  const s = u();
  const seen: N = float(1).toVar();
  If(lit.greaterThan(0), () => {
    boxes((i) => {
      const k: N = float(i);
      If(k.lessThan(own.x).or(k.greaterThanEqual(own.x.add(own.y))), () => {
        const b = box(i);
        const o: N = b.at(P).toVar();
        const D: N = L.sub(P).toVar();
        const d: N = b.along(D).toVar();
        // (the nearest the segment comes to the box's middle: further than its half diagonal, it misses)
        const t: N = o.dot(d).negate().div(d.dot(d).max(1e-6)).clamp();
        const q: N = o.add(d.mul(t));
        const reach: N = b.half.length().add(0.5);
        If(q.dot(q).lessThan(reach.mul(reach)), () => {
          const soft: N = s.edge.add(s.headFace.mul(o.length()).div(D.length().max(1e-3))).max(1e-3);
          seen.mulAssign(mix(float(1), smoothstep(soft.negate(), soft, clearanceNode(o, d, b.half)), b.weight));
        });
      });
    });
  });
  return mix(float(1), seen, s.beam).clamp();
}

let sky: N = null;
/**
 * The ground's `aoNode`: what the vehicles leave of the sky's light at the pixel. ONE node for every material that
 * takes it (a node is part of a shader's key by its id).
 */
export function vehicleSky(): N {
  if (!sky)
    sky = Fn(() => {
      const s = u();
      const P: N = positionWorld;
      const seen: N = float(1).toVar();
      boxes((i) => {
        const b = box(i);
        const o: N = b.at(P).toVar();
        const h: N = b.half;
        If(max(abs(o.x).sub(h.x), abs(o.z).sub(h.z)).lessThan(SKY_REACH).and(o.y.lessThan(h.y)).and(o.y.greaterThan(h.y.add(SKY_BELOW).negate())), () => {
          seen.mulAssign(skyShadeNode(o, h, s.round).mul(b.weight).oneMinus());
        });
      });
      // (never quite 0: what is under a car still gets the light the road around it throws back; the lamps' pool
      // is divided by it again, `LampFieldNode`)
      return mix(float(1), seen, s.sky).clamp(SKY_LEAST, 1);
    })();
  return sky;
}

/**
 * A ground that shows the vehicles' shade: under the street lamps (`LampFieldNode`), in other vehicles' headlights
 * (`BeamLightNode`) and from the sky (its `aoNode`). Node materials only (quality medium and up); set before the
 * shader is built.
 */
export function receiveVehicleShade(material: Material) {
  const m = material as Material & { isNodeMaterial?: boolean; aoNode?: N };
  if (!m.isNodeMaterial) return;
  m.userData.vehicleShade = true;
  m.aoNode = m.aoNode ? m.aoNode.mul(vehicleSky()) : vehicleSky();
}

/** whether a material takes the vehicles' shade (`receiveVehicleShade`) */
export const takesVehicleShade = (material: Material) => material.userData.vehicleShade === true;

const _inv = new THREE.Matrix4(), _part = new THREE.Box3(), _pm = new THREE.Matrix4();
/**
 * What a vehicle's shade leaves out: glow that is drawn over the picture (a see-through material that writes no
 * depth: the headlamps' beam cones, 22 m long, a lamp's halo), whatever is hidden.
 */
function shadeless(o: THREE.Object3D) {
  // (a shadow hull, `shadowHull.ts`, repeats the parts it stands for: they count once)
  if (!o.visible || o.userData.shadowHull) return true;
  const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  const first = Array.isArray(material) ? material[0] : material;
  return !!first && first.transparent && !first.depthWrite;
}
/**
 * The box round the meshes under `of`, in the frame of `frame` (both as they stand now: build them at rest), less
 * the subtrees `skip` names; `top` (m, in `frame`) cuts what stands higher (a train's pantographs). A skinned mesh
 * counts as posed. Null when there is nothing.
 */
export function measureBox(frame: THREE.Object3D, of: THREE.Object3D = frame, opts: { skip?: (o: THREE.Object3D) => boolean; top?: number } = {}): ShadeBox | null {
  frame.updateWorldMatrix(true, true);
  of.updateWorldMatrix(true, true);
  _inv.copy(frame.matrixWorld).invert();
  const box = new THREE.Box3();
  const walk = (o: THREE.Object3D) => {
    if (opts.skip?.(o) || shadeless(o)) return;
    const mesh = o as THREE.Mesh & { isSkinnedMesh?: boolean };
    if (mesh.isMesh && mesh.geometry?.getAttribute('position')) {
      let bb: THREE.Box3 | null;
      if (mesh.isSkinnedMesh) {
        // (three.js poses a skinned vertex in the world and takes it back into the mesh's frame through
        // `bindMatrixInverse`, which only the mesh's own `updateMatrixWorld` renews, never `updateWorldMatrix`: kept
        // from the last frame drawn, it put a tank's running gear and the cockroach as far off as the vehicle had
        // moved since then, from the garage to the start grid: a hull's box 39 m wide, 17.9 m to the side, the
        // cockroach's 430 m over it)
        const skinned = mesh as unknown as THREE.SkinnedMesh;
        for (const bone of skinned.skeleton.bones) bone.updateWorldMatrix(true, false);
        if (skinned.bindMode === THREE.AttachedBindMode) skinned.bindMatrixInverse.copy(skinned.matrixWorld).invert();
        skinned.computeBoundingBox();
        bb = skinned.boundingBox;
      } else {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        bb = mesh.geometry.boundingBox;
      }
      if (bb && !bb.isEmpty()) box.union(_part.copy(bb).applyMatrix4(_pm.multiplyMatrices(_inv, mesh.matrixWorld)));
    }
    for (const c of o.children) walk(c);
  };
  walk(of);
  if (box.isEmpty()) return null;
  if (opts.top !== undefined) box.max.y = Math.max(box.min.y + 0.1, Math.min(box.max.y, opts.top));
  return { node: frame, center: box.getCenter(new THREE.Vector3()), half: box.getSize(new THREE.Vector3()).multiplyScalar(0.5) };
}

/**
 * A car as two boxes in the frame of `frame` (at rest): the body up to its belt line (`CAR_BELT` of the height)
 * round everything below it, and over it the roof, from the belt line to the top, as long and wide as what stands
 * above `CAR_ROOF` of the height in one piece along the car (the piece nearest the body's middle: a rear wing at that
 * height is a piece of its own behind a gap; a piece shorter than a quarter of the car, all of it). One box round the whole car threw a slab: its shadow from a
 * lamp ahead ran a car length too far behind it at full width, where a car's is the roof's, narrower and shorter;
 * and the light that comes through the glass between belt and roof is there in a real car's shadow too. Mirrors lie
 * between the two heights and count for neither. Null when the model gives no roof (then one box is better).
 */
export function measureCar(frame: THREE.Object3D, of: THREE.Object3D = frame): ShadeBox[] | null {
  frame.updateWorldMatrix(true, true);
  of.updateWorldMatrix(true, true);
  _inv.copy(frame.matrixWorld).invert();
  const parts: { position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute; matrix: THREE.Matrix4 }[] = [];
  let n = 0;
  const walk = (o: THREE.Object3D) => {
    if (shadeless(o)) return;
    const mesh = o as THREE.Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean };
    const position = mesh.isMesh && !mesh.isSkinnedMesh && !mesh.isInstancedMesh ? mesh.geometry?.getAttribute('position') : undefined;
    if (position) {
      parts.push({ position, matrix: new THREE.Matrix4().multiplyMatrices(_inv, mesh.matrixWorld) });
      n += position.count;
    }
    for (const c of o.children) walk(c);
  };
  walk(of);
  const at = new Float32Array(n * 3), v = new THREE.Vector3();
  let k = 0, y0 = Infinity, y1 = -Infinity, za = Infinity, zb = -Infinity;
  for (const { position, matrix } of parts)
    for (let i = 0; i < position.count; i++, k += 3) {
      v.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(at, k);
      y0 = Math.min(y0, v.y), y1 = Math.max(y1, v.y), za = Math.min(za, v.z), zb = Math.max(zb, v.z);
    }
  if (!(y1 - y0 > 0.3)) return null;
  const yBelt = y0 + CAR_BELT * (y1 - y0), yRoof = y0 + CAR_ROOF * (y1 - y0);
  // what stands above the roof's line, by slices along the car
  const bins = Math.max(1, Math.ceil((zb - za) / ROOF_SLICE)), count = new Uint32Array(bins);
  const slice = (z: number) => Math.min(bins - 1, Math.floor((z - za) / ROOF_SLICE));
  for (let i = 0; i < n * 3; i += 3) if (at[i + 1] >= yRoof) count[slice(at[i + 2])]++;
  // the body below the belt, and its middle along the car
  const low = new THREE.Box3(), top = new THREE.Box3();
  for (let i = 0; i < n * 3; i += 3) if (at[i + 1] <= yBelt) low.expandByPoint(v.fromArray(at, i));
  if (low.isEmpty()) return null;
  const middle = slice((low.min.z + low.max.z) / 2);
  // the run of slices (gaps of up to `ROOF_GAP` bridged) nearest the middle
  let best = { from: 0, to: -1, off: Infinity };
  for (let i = 0; i < bins; ) {
    if (!count[i]) {
      i++;
      continue;
    }
    let j = i, last = i;
    while (j < bins && j - last <= ROOF_GAP) {
      if (count[j]) last = j;
      j++;
    }
    const off = Math.max(0, i - middle, middle - last);
    if (off < best.off) best = { from: i, to: last, off };
    i = last + 1;
  }
  if (best.to < 0) return null;
  // (a run shorter than a quarter of the car: a model too coarse to tell its roof from its wing; all of it then)
  const whole = (best.to - best.from + 1) * ROOF_SLICE < 0.25 * (zb - za);
  for (let i = 0; i < n * 3; i += 3) {
    v.fromArray(at, i);
    if (v.y >= yRoof && (whole || (slice(v.z) >= best.from && slice(v.z) <= best.to))) top.expandByPoint(v);
  }
  if (top.isEmpty()) return null;
  low.min.y = y0;
  low.max.y = yBelt;
  top.min.y = yBelt;
  top.max.y = y1;
  const box = (b: THREE.Box3): ShadeBox => ({ node: frame, center: b.getCenter(new THREE.Vector3()), half: b.getSize(new THREE.Vector3()).multiplyScalar(0.5) });
  return [box(low), box(top)];
}
/**
 * A car's belt line and the line above which its roof is looked for, as shares of its height (`measureCar`; the
 * nine cars' roofs are 1.3–1.6 m wide above 0.8 of their height, a U9's 2.1; the wings of four of them reach to
 * 0.86–0.93, apart from the roof at 0.84 on all of them but the U9's at 0.8).
 */
export const CAR_BELT = 0.6, CAR_ROOF = 0.84;
/** slices along the car (m) for the roof's run, and the gap (slices) still bridged */
const ROOF_SLICE = 0.04, ROOF_GAP = 2;
