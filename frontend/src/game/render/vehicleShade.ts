import * as THREE from 'three';
import type { Material } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { output, Fn, If, Loop, abs, countTrailingZeros, float, int, max, min, mix, positionWorld, renderGroup, smoothstep, uint, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { renderTable } from './renderTable';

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
 * On Low the garage and lobby also use the pavement contact factor (`Game.updateShade`). A vehicle does not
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
 *  - `round`: the corner radius in the sky's shade and in a car's shadow under local lights (m);
 *  - `far`: bodies further than this from the camera (m) fade out (their shade is a few pixels there).
 */
export const VEHICLE_SHADE = { lamp: 1, beam: 1, sky: 1, contact: 0.81, edge: 0.07, face: 0.3, headFace: 0.12, round: 0.3, far: 160 };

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
/**
 * A vehicle's side is no hole in the sky: it sends light down to the ground itself, about this share of what it hides, from
 * a hand beside it on; and under a belly or a wing that hangs high the lit ground and the underside light each other.
 * (Without it the sun's light alone was left beside a train and round a fighter: a brown stain on grey concrete.)
 */
const SIDE_BACK = 0.45, HIGH_BACK = 0.5;

/** a box a vehicle's shade is worked out from: in the frame of `node`, its middle and half its sides (m) */
export interface ShadeBox {
  node: THREE.Object3D;
  center: THREE.Vector3;
  half: THREE.Vector3;
  /** On a road car's lower box only, in FL, FR, RL, RR order. Racers have suspension.
   * Traffic instances have a fixed footprint in the chassis frame, shared across cars. */
  tyres?: readonly ({ pivot: THREE.Object3D; radius: number; halfWidth: number } | { foot: THREE.Vector3; halfWidth: number })[];
}

/** a vehicle as the shade sees it (`CarVisual`): its boxes, and the slots of the list it got this frame (−1: none) */
export interface ShadeBody {
  /** Paint and lamp anchors for roadside mirrors, if the vehicle has them. */
  mirrorAppearance?(colour: THREE.Vector4, bulbs: THREE.Vector4[], first: number): void;
  readonly root: THREE.Object3D;
  readonly shade: readonly ShadeBox[];
  shadeSlot: number;
  shadeSlots: number;
  /** how much it counts (0 … 1), where the list it comes from ends near by; 1 when it says nothing */
  readonly shadeShare?: number;
}

/**
 * Four rows per box: the box's three axes in the world with the offset that puts a world point into its frame
 * (`axis · p + w`), then its half sides and its weight (0 … 1: fading out). A negative half-width tags both
 * boxes of a road car with wheel contacts. Decode it in box() before any use of the half sides.
 */
// The second half of the same buffer carries the feet of the tyres in each box's
// frame and their half widths. Zero width on roofs, scenery traffic and other rigs.
const TYRE_BASE = SHADE_BODIES * 4;
const rows = Array.from({ length: TYRE_BASE * 2 }, () => new THREE.Vector4(0, 0, 0, 0));
const colours = Array.from({ length: SHADE_BODIES }, () => new THREE.Vector4());
const bulbs = Array.from({ length: 4 * SHADE_BODIES }, () => new THREE.Vector4(0, 0, 0, 0));
const paints = renderTable(colours);
const lights = renderTable(bulbs);
let used = 0;

const _m = new THREE.Matrix4(), _c = new THREE.Vector3(), _a = new THREE.Vector3();
const _order: { body: ShadeBody; d: number }[] = [];

/** how many boxes are listed this frame, and the weight of box `k` (for probes and tests) */
export const shadeCount = () => used;
export const shadeWeight = (k: number) => rows[k * 4 + 3].w;
export const shadeTyre = (box: number, wheel: number) => rows[TYRE_BASE + box * 4 + wheel].clone();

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
export function shadeBodies(eye: THREE.Vector3, bodies: readonly ShadeBody[], dt = Infinity, mirrors = false) {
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
    const target = (1 - THREE.MathUtils.smoothstep(d, edge * 0.8, edge)) * (body.shadeShare ?? 1);
    const was = weights.get(body);
    const weight = Math.min(target, (was && was.call === call - 1 ? was.weight : 0) + dt / SHADE_FADE);
    weights.set(body, { weight, call });
    // Only the chassis has lights. The greenhouse above it shades the glass.
    const first = used;
    if (mirrors) {
      colours[first].set(0.08, 0.08, 0.08, 0);
      body.mirrorAppearance?.(colours[first], bulbs, first * 4);
    }
    const car = body.shade[0].tyres?.length === 4;
    for (const box of body.shade) {
      box.node.updateWorldMatrix(true, false);
      if (mirrors && used !== first) colours[used].copy(colours[first]).multiplyScalar(0.45).setW(0);
      writeBox(used++, box, box.node.matrixWorld, weight, car);
    }
  }
}

/** a box into its four rows, from its node's matrix (rotation, translation and a scale per axis) */
function writeBox(k: number, box: ShadeBox, matrix: THREE.Matrix4, weight: number, car: boolean) {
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
  rows[k * 4 + 3].set(car ? -half[0] : half[0], half[1], half[2], weight);
  for (let j = 0; j < 4; j++) {
    const tyre = box.tyres?.[j], at = rows[TYRE_BASE + k * 4 + j];
    if (!tyre) {
      at.w = 0;
      continue;
    }
    if ('foot' in tyre) _a.copy(tyre.foot).applyMatrix4(_m);
    // The box can now roll and pitch separately from the axle. Move down
    // along the wheel pivot's up axis before changing to the box frame.
    else tyre.pivot.localToWorld(_a.set(0, -tyre.radius, 0));
    _a.sub(_c);
    for (let i = 0; i < 3; i++) {
      const axis = rows[k * 4 + i];
      at.setComponent(i, axis.x * _a.x + axis.y * _a.y + axis.z * _a.z);
    }
    at.w = tyre.halfWidth;
  }
}

/**
 * How far the segment from `o` to `o + d` stays from a box of half sides `h` round the origin (in the box's frame,
 * metres): the least, over the segment, of the box's distance as a box grows (each side pushed out by as much);
 * below 0 the segment passes through it, as deep as that. Each pair of the three slabs, and each slab with the
 * segment's own ends, says how far the box must grow before their stretches of the line meet; the largest of those
 * is the answer (stretches on a line meet all together once they meet in pairs).
 */
export function clearance(o: THREE.Vector3, d: THREE.Vector3, h: THREE.Vector3, round = 0): number {
  const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z], H = [h.x, h.y, h.z], A = D.map(Math.abs);
  let m = -Math.min(H[0], H[1], H[2]);
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
    const span = A[i] + A[j];
    if (span > 0) m = Math.max(m, (Math.abs(O[j] * D[i] - O[i] * D[j]) - H[i] * A[j] - H[j] * A[i]) / span);
  }
  for (let i = 0; i < 3; i++) m = Math.max(m, Math.abs(O[i] + 0.5 * D[i]) - 0.5 * A[i] - H[i]);
  // The optional car correction in lightClearance. Keep the plain box for mirrors.
  const r = Math.min(round, h.x, h.y, h.z);
  if (r > 0 && m > -r) {
    const k = h.clone().subScalar(r), u = new THREE.Vector3().crossVectors(o, d);
    const x = Math.max(Math.abs(u.x) - k.y * A[2] - k.z * A[1], 0);
    const y = Math.max(Math.abs(u.y) - k.z * A[0] - k.x * A[2], 0);
    const z = Math.max(Math.abs(u.z) - k.x * A[1] - k.y * A[0], 0);
    const foot = Math.max(Math.abs(o.x) - h.x, Math.abs(o.y) - h.y - r, Math.abs(o.z) - h.z + 2 * r);
    const corner = Math.hypot(x, y, z) / Math.max(d.length(), 1e-3) - r;
    m += smooth(-0.25 * r, r, foot) * Math.max(corner - m, 0);
  }
  return m;
}

/** `clearance` in a shader */
function clearanceNode(o: N, d: N, h: N): N {
  const a: N = abs(d);
  const pair = (oi: N, oj: N, di: N, dj: N, hi: N, hj: N, ai: N, aj: N): N => {
    // A pair of parallel slabs places no further limit. A zero here instead of
    // a negative value turned a dead-centre, axis-aligned hit half transparent.
    const span = ai.add(aj);
    const gap = abs(oj.mul(di).sub(oi.mul(dj))).sub(hi.mul(aj)).sub(hj.mul(ai));
    return span.greaterThan(0).select(gap.div(span.max(1e-20)), min(hi, hj).negate());
  };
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
 * a hand over the road: under its middle the sky shows only through the gap at the sides). A corner gradually takes less as its two walls recede.
 * (What the shader works out: for tests.)
 */
export function skyShade(o: THREE.Vector3, h: THREE.Vector3, round = VEHICLE_SHADE.round): number {
  const top = h.y - o.y;
  if (top <= 0) return 0;
  const r = Math.min(round, h.x, h.z);
  const qx = Math.abs(o.x) - (h.x - r), qz = Math.abs(o.z) - (h.z - r);
  const sd = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
  const gap = Math.max(0, -h.y - o.y);
  const fade = (1 - smooth(0.8, 1, Math.max(sd / SKY_REACH, gap / SKY_BELOW))) * (1 - HIGH_BACK * smooth(0.4, 1.2, gap));
  // (a bumper hangs a quarter of a metre up, whatever the box says: nearer to the road its shade ended in a hard edge. A floor `gap` over the road that begins `sd` metres away is what a long slot leaves of the sky; one sees through a motorcycle)
  if (sd <= 0) return Math.min(0.5 + (0.5 * -sd) / Math.hypot(sd, Math.max(gap, 0.24)), 0.6 + (0.4 - SKY_LEAST) * smooth(0.45, 0.7, h.x)) * fade;
  const wall = 0.5 * (1 - sd / Math.hypot(sd, top));
  const x = Math.max(qx, 0), z = Math.max(qz, 0);
  const end = z / Math.max(x + z, 1e-6);
  const span = 1.28 * (h.z + (h.x - h.z) * end);
  const corner = 2 * Math.min(end, 1 - end) * smooth(0, Math.max(r, 0.01), sd);
  return wall * (span / Math.hypot(span, sd)) * (1 - 0.5 * corner) * (1 - SIDE_BACK * smooth(0, 0.6, sd)) * fade;
}
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

/** `skyShade` in a shader */
function skyShadeNode(o: N, h: N, round: N): N {
  const top: N = h.y.sub(o.y);
  const r: N = min(round, min(h.x, h.z));
  const q: N = abs(o.xz).sub(vec2(h.x, h.z).sub(r));
  const sd: N = max(q, 0).length().add(min(max(q.x, q.y), 0)).sub(r);
  const gap: N = max(h.y.negate().sub(o.y), 0);
  const under: N = min(sd.min(0).negate().div(vec2(sd, gap.max(0.24)).length()).mul(0.5).add(0.5), smoothstep(0.45, 0.7, h.x).mul(0.4 - SKY_LEAST).add(0.6));
  const out: N = max(sd, 0);
  const wall: N = out.div(vec2(out, top).length().max(1e-6)).oneMinus().mul(0.5);
  // Blend the two faces around a corner. At the footprint the outside must meet the inside at ½,
  // even on the diagonal, where switching faces and halving the sky abruptly drew a seam.
  const qq: N = max(q, 0);
  const end: N = qq.y.div(qq.x.add(qq.y).max(1e-6));
  const span: N = mix(h.z, h.x, end).mul(1.28);
  const corner: N = min(end, end.oneMinus()).mul(smoothstep(0, r.max(0.01), sd));
  const beside: N = wall.mul(span.div(span.mul(span).add(out.mul(out)).sqrt())).mul(corner.oneMinus()).mul(smoothstep(0, 0.6, out).mul(SIDE_BACK).oneMinus());
  // The reach tests in vehicleSky should only skip pixels whose occlusion has fallen to zero.
  const fade: N = smoothstep(0.8, 1, max(sd.mul(1 / SKY_REACH), gap.mul(1 / SKY_BELOW))).oneMinus().mul(smoothstep(0.4, 1.2, gap).mul(HIGH_BACK).oneMinus());
  return sd.greaterThan(0).select(beside, under).mul(fade);
}

interface Shared {
  rows: N;
  count: N;
  lamp: N;
  beam: N;
  sky: N;
  contact: N;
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
      rows: renderTable(rows),
      count: value(() => used),
      lamp: value(() => VEHICLE_SHADE.lamp),
      beam: value(() => VEHICLE_SHADE.beam),
      sky: value(() => VEHICLE_SHADE.sky),
      contact: value(() => VEHICLE_SHADE.contact),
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
    half: abs(r3.xyz) as N,
    car: r3.x.lessThan(0) as N,
    weight: r3.w as N,
  };
}

const boxes = (body: (i: N) => void) => Loop({ start: int(0), end: int(u().count), type: 'int', condition: '<' }, ({ i }: { i: N }) => body(i));

/** A vehicle in a small convex mirror, from the same oriented boxes as the lamp shade.
 * D ends at the landscape in the mirror. Smooth across the reflected pixel footprint.
 * The first box carries the lamp centres. Return linear light and silhouette coverage. */
export function reflectedVehicle(P: N, D: N, spread: N, sky: N, spill: N): N {
  const near = float(1e5).toVar();
  const result = vec4(0).toVar();
  boxes((i) => {
    const b = box(i);
    const o: N = b.at(P).toVar();
    const d2 = o.dot(o).toVar();
    If(d2.lessThan(near), () => {
      const soft: N = d2.sqrt().mul(spread).max(0.12);
      const dir: N = b.along(D).toVar();
      const coverage: N = smoothstep(soft.negate(), soft, clearanceNode(o, dir, b.half)).oneMinus().mul(b.weight);
      If(coverage.greaterThan(0.01), () => {
        const paint = (paints.element(i) as N).toVar();
        // First face in the vehicle's frame, with a softened transition across the shoulder.
        const t: N = o.negate().mul(dir).sub(abs(dir).mul(b.half)).div(dir.mul(dir).max(1e-6));
        const top: N = smoothstep(soft.negate(), soft, t.y.sub(max(t.x, t.z)).mul(d2.sqrt()));
        const lit: N = sky.mul(paint.rgb.mul(0.44).add(0.037).add(top.mul(0.28))).add(spill).toVar();
        If(paint.w.greaterThan(0), () => {
          // +Z is forward. See the front pair or the rear pair, facing us.
          const back = dir.z.greaterThan(0);
          const start = i.mul(4).add(back.select(int(0), int(2)));
          const direction = D.div(D.length().max(0.001));
          const r2 = soft.mul(soft).mul(2.6).add(0.034);
          const lens = (k: N) => {
            const l = (lights.element(k) as N).toVar();
            const p = l.xyz.sub(P), d = p.sub(direction.mul(p.dot(direction)));
            return smoothstep(0, r2, d.dot(d)).oneMinus().mul(l.w).mul(0.034).div(r2);
          };
          const facing = smoothstep(0.08, 0.66, abs(dir.z).div(D.length().max(0.001)));
          const glow = lens(start).add(lens(start.add(1))).mul(facing);
          lit.addAssign(back.select(vec3(1, 0.035, 0.008), vec3(1, 0.86, 0.69)).mul(glow));
        });
        result.assign(vec4(lit, max(result.a, coverage)));
        near.assign(d2);
      });
    });
  });
  return result;
}

/**
 * Round the corners that the box projects onto the road, without weakening the shadow at the wheels.
 * For a unit ray n, p × n is constant along it and its length is the distance to the line. For every
 * point in the box inset by r, each component is bounded by the two corresponding half-sides times
 * |n| in the opposite order. The distance outside those bounds, less r for the rounded edge, is a
 * conservative extra separation test. Keep the segment test, and its full contact across the tread
 * between the rounded ends. Only the penumbra and the outer r of the box can change.
 */
function lightClearance(o: N, d: N, length: N, b: ReturnType<typeof box>, soft: N): N {
  const h = b.half, r = min(u().round, min(h.x, min(h.y, h.z)));
  const m: N = clearanceNode(o, d, h).toVar();
  If(b.car.and(m.lessThan(soft)).and(m.greaterThan(r.negate())).and(r.greaterThan(0)), () => {
    const k: N = h.sub(r), a: N = abs(d);
    const miss: N = abs(o.cross(d)).sub(k.yzx.mul(a.zxy)).sub(k.zxy.mul(a.yzx));
    const corner = max(miss, 0).length().div(length).sub(r);
    const q: N = abs(o).sub(h);
    // Fade out the correction at the tread. On the measured cars its centre is at least 10 cm
    // inside the side and 82 cm from the end. The default r is 30 cm.
    const foot = max(q.x, max(q.y.sub(r), q.z.add(r.mul(2))));
    m.addAssign(smoothstep(r.mul(-0.25), r, foot).mul(max(corner.sub(m), 0)));
  });
  return m;
}

/** Light from one street lamp reaching P, in the same box order as the sky. */
export function lampShade(P: N, head: N, candidates: N): N {
  const s = u();
  const seen: N = float(1).toVar(), left: N = uint(candidates).toVar();
  Loop(left.notEqual(uint(0)), () => {
    const i: N = int(countTrailingZeros(left) as N).toVar();
    left.assign(left.bitAnd(left.sub(uint(1))));
    const b = box(i);
    const o: N = b.at(P).toVar(), D: N = head.sub(P), length = D.length().max(1e-3);
    // A smoothstep with equal edges is undefined when a probe sets edge and face to zero.
    const soft: N = s.edge.add(s.face.mul(o.length()).div(length)).max(1e-3);
    const through: N = smoothstep(soft.negate(), soft, lightClearance(o, b.along(D), length, b, soft));
    seen.mulAssign(mix(float(1), through, b.weight));
  });
  return mix(float(1), seen, s.lamp).clamp().toVar();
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
          const length = D.length().max(1e-3);
          const soft: N = s.edge.add(s.headFace.mul(o.length()).div(length)).max(1e-3);
          seen.mulAssign(mix(float(1), smoothstep(soft.negate(), soft, lightClearance(o, d, length, b, soft)), b.weight));
        });
      });
    });
  });
  return mix(float(1), seen, s.beam).clamp();
}

/** the vehicle the reflections are taken round (`reflectionProbe.ts`): its first slot in the list and how many (`Game.followReflections`) */
export const shownBody = { slot: 0, slots: 0 };
let own: N = null;
/**
 * How much of what lies `reach` metres from `P` along `D` (world, unit) is seen past the shown vehicle's own body, for
 * a mirror image taken from the cube, which does not hold that vehicle. `spread`: half the width of a rough image as a
 * share of the distance.
 */
export function pastShown(P: N, D: N, reach: N, spread: N): N {
  own ??= (uniform(new THREE.Vector2()) as N).setGroup(renderGroup).onRenderUpdate((_: unknown, self: { value: THREE.Vector2 }) => void self.value.set(shownBody.slot, shownBody.slot + shownBody.slots));
  const seen: N = float(1).toVar(), d: N = D.mul(reach).toVar();
  const parts = { name: 'part', start: int(own.x), end: int(own.y), type: 'int', condition: '<' } as const;
  Loop(parts, ({ part }: Record<string, N>) => {
    const b = box(part), o: N = b.at(P).toVar();
    const soft: N = u().edge.add(o.length().mul(spread)).max(1e-3).toVar();
    seen.mulAssign(mix(float(1), smoothstep(soft.negate(), soft, clearanceNode(o, b.along(d), b.half)), b.weight));
  });
  return seen;
}

let sky: N = null;
/**
 * The sky reaching the ground, and the vehicles close enough to intercept a street
 * lamp there. The distance test is independent of the lamp. Do it once with the
 * very same local coordinates as the sky, including both the roof and the chassis.
 * The second component carries the 16 flags exactly in f32. One node for every
 * material that takes it (a node is part of a shader's key by its id).
 */
function skyAndLamps(): N {
  if (!sky)
    sky = Fn(() => {
      const s = u();
      const P: N = positionWorld;
      const seen: N = float(1).toVar(), candidates: N = uint(0).toVar();
      boxes((i) => {
        const b = box(i);
        const o: N = b.at(P).toVar();
        const h: N = b.half;
        const reach: N = h.length().add(max(h.y.mul(2 * LAMP_THROW), LAMP_REACH));
        candidates.assign(candidates.bitOr(o.dot(o).lessThan(reach.mul(reach)).select(uint(1).shiftLeft(uint(i)), uint(0))));
        If(max(abs(o.x).sub(h.x), abs(o.z).sub(h.z)).lessThan(SKY_REACH).and(o.y.lessThan(h.y)).and(o.y.greaterThan(h.y.add(SKY_BELOW).negate())), () => {
          const open: N = skyShadeNode(o, h, s.round).oneMinus().toVar();
          // The tyre blocks most of the remaining low-angle sky immediately at
          // its tread. Only the wheel in this quadrant can reach the pixel. A
          // suspended wheel loses that contact instead of painting the road below.
          If(abs(o.x).lessThan(h.x.add(0.36)).and(abs(o.z).lessThan(h.z)).and(o.y.lessThan(h.y.negate().add(0.26))), () => {
            const index = i.mul(4).add(TYRE_BASE).add(o.z.lessThan(0).select(int(2), int(0))).add(o.x.lessThan(0).select(int(1), int(0)));
            const tyre: N = s.rows.element(index).toVar();
            const d: N = o.sub(tyre.xyz);
            const side: N = abs(d.x).sub(tyre.w.mul(0.71)).max(0);
            const end: N = abs(d.z).sub(0.045).max(0);
            const miss: N = vec3(side, end.mul(0.79), d.y.min(0).mul(1.55)).length();
            const contact: N = smoothstep(0, 0.235, miss).oneMinus().mul(tyre.w.greaterThan(0).select(s.contact, float(0)));
            open.mulAssign(contact.oneMinus());
          });
          seen.mulAssign(mix(float(1), open, b.weight));
        });
      });
      // (never quite 0: what is under a car still gets the light the road around it throws back; the lamps' pool
      // is divided by it again, `LampFieldNode`)
      return vec2(mix(float(1), seen, s.sky).clamp(SKY_LEAST, 1), float(candidates));
    })();
  return sky;
}

export const vehicleSky = (): N => skyAndLamps().x;
/** Bind before entering either lamp loop, including on a dry road. */
export const lampCandidates = (): N => uint(skyAndLamps().y).toVar();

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

/** The low profile has no shadow maps. Apply one soft contact factor
 * to the finished pavement under each chassis, including reflected light
 * and direct light. No extra draw or per-light box tests. */
export function contactShade(material: Material) {
  const m = material as MeshStandardNodeMaterial;
  m.userData.contactShade = true;
  m.outputNode = vec4(output.rgb.mul(vehicleSky()), output.a);
}

export function plainPavement(params: THREE.MeshStandardMaterialParameters) {
  const m = new MeshStandardNodeMaterial(params);
  contactShade(m);
  return m as unknown as THREE.MeshStandardMaterial;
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
  if (!o.visible || o.userData.shadowHull || o.userData.wheelMatrices) return true;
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
 * A box (`measureBox` of `frame` itself) drawn in at its ends to where the body stands half its height: a Shinkansen's nose is
 * a wedge fifteen metres long, and a box to its tip lay as a brown patch on the sunlit road before it.
 */
export function drawIn(box: ShadeBox | null): ShadeBox | null {
  if (!box) return null;
  const { node: frame, center, half } = box, over = center.y, v = new THREE.Vector3();
  let from = Infinity, to = -Infinity;
  _inv.copy(frame.matrixWorld).invert();
  const walk = (o: THREE.Object3D) => {
    if (shadeless(o)) return;
    const at = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry.getAttribute('position') : null;
    if (at) {
      _pm.multiplyMatrices(_inv, o.matrixWorld);
      for (let i = 0; i < at.count; i += 5) {
        v.fromBufferAttribute(at as THREE.BufferAttribute, i).applyMatrix4(_pm);
        if (v.y > over) (from = Math.min(from, v.z)), (to = Math.max(to, v.z));
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(frame);
  if (to - from > half.z) (center.z = (from + to) / 2), (half.z = (to - from) / 2);
  return box;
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
  const steps = measuringCar(frame, of);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** vertices read in one step of `measuringCar` */
const PIECE = 20_000;

/**
 * `measureCar` a piece at a time: all of a car's 120 000 vertices at once, by code that has not run before, stopped the
 * free mode's picture for 50–100 ms when the first car of a model came by. The car must not move meanwhile.
 */
export function* measuringCar(frame: THREE.Object3D, of: THREE.Object3D = frame): Generator<void, ShadeBox[] | null> {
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
  const at = new Float32Array(n * 3);
  let k = 0, y0 = Infinity, y1 = -Infinity, za = Infinity, zb = -Infinity;
  for (const { position, matrix } of parts) {
    // (off the buffer itself: three.js' getters took 25–130 ms for a car's 120 000 vertices, a whole stop of the picture)
    const own = 'data' in position ? position : null, array = (own ? own.data.array : position.array) as Float32Array | Int16Array;
    const stride = own ? own.data.stride : position.itemSize, e = matrix.elements;
    // (whole numbers stand for −1…1)
    const full = position.normalized ? Math.round(1 / THREE.MathUtils.denormalize(1, array)) : 1, least = position.normalized ? -1 : -Infinity;
    for (let i = 0, j = own?.offset ?? 0; i < position.count; i++, j += stride, k += 3) {
      if (k && k % (3 * PIECE) === 0) yield;
      const px = Math.max(least, array[j] / full), py = Math.max(least, array[j + 1] / full), pz = Math.max(least, array[j + 2] / full);
      const x = e[0] * px + e[4] * py + e[8] * pz + e[12], y = e[1] * px + e[5] * py + e[9] * pz + e[13], z = e[2] * px + e[6] * py + e[10] * pz + e[14];
      at[k] = x, at[k + 1] = y, at[k + 2] = z;
      y0 = Math.min(y0, y), y1 = Math.max(y1, y), za = Math.min(za, z), zb = Math.max(zb, z);
    }
  }
  if (!(y1 - y0 > 0.3)) return null;
  const yBelt = y0 + CAR_BELT * (y1 - y0), yRoof = y0 + CAR_ROOF * (y1 - y0);
  // what stands above the roof's line, by slices along the car
  const bins = Math.max(1, Math.ceil((zb - za) / ROOF_SLICE)), count = new Uint32Array(bins);
  const slice = (z: number) => Math.min(bins - 1, Math.floor((z - za) / ROOF_SLICE));
  // … and the body below the belt, and its middle along the car
  const low = new THREE.Box3(), top = new THREE.Box3();
  for (let i = 0; i < n * 3; i += 3) {
    if (i % (3 * PIECE) === 0) yield;
    if (at[i + 1] >= yRoof) count[slice(at[i + 2])]++;
    if (at[i + 1] <= yBelt) widen(low, at[i], at[i + 1], at[i + 2]);
  }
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
    if (i % (3 * PIECE) === 0) yield;
    if (at[i + 1] < yRoof) continue;
    const z = slice(at[i + 2]);
    if (whole || (z >= best.from && z <= best.to)) widen(top, at[i], at[i + 1], at[i + 2]);
  }
  if (top.isEmpty()) return null;
  low.min.y = y0;
  low.max.y = yBelt;
  top.min.y = yBelt;
  top.max.y = y1;
  const box = (b: THREE.Box3): ShadeBox => ({ node: frame, center: b.getCenter(new THREE.Vector3()), half: b.getSize(new THREE.Vector3()).multiplyScalar(0.5) });
  return [box(low), box(top)];
}

function widen({ min, max }: THREE.Box3, x: number, y: number, z: number) {
  if (x < min.x) min.x = x;
  if (y < min.y) min.y = y;
  if (z < min.z) min.z = z;
  if (x > max.x) max.x = x;
  if (y > max.y) max.y = y;
  if (z > max.z) max.z = z;
}
/**
 * A car's belt line and the line above which its roof is looked for, as shares of its height (`measureCar`; the
 * nine cars' roofs are 1.3–1.6 m wide above 0.8 of their height, a U9's 2.1; the wings of four of them reach to
 * 0.86–0.93, apart from the roof at 0.84 on all of them but the U9's at 0.8).
 */
export const CAR_BELT = 0.6, CAR_ROOF = 0.84;
/** slices along the car (m) for the roof's run, and the gap (slices) still bridged */
const ROOF_SLICE = 0.04, ROOF_GAP = 2;
