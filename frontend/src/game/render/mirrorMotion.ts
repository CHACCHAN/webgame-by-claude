import * as THREE from 'three';
import { cameraWorldMatrix, dFdx, dFdy, dot, float, luminance, max, min, positionView, uniform, vec3, vec4 } from 'three/tsl';
import { plainValue } from './ownRefresh';
import { gathering } from './grain';
import { imageAway, mirrored, pictureSize } from './temporalTargets';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * How a mirror image moves over the surface that shows it, for the anti-aliasing over time (quality ultra on WebGPU).
 *
 * The frames are gathered along the motion of the surfaces. A bonnet in the driver's view does not move at all, but the houses in it stream
 * over it: gathered in place each frame's image lay over the last ones', and what the hold to the neighbours' colours left of it was
 * a comb of steps and doubled edges (the judge of motion, 12-26: "the mirror image breaks into combs, steps and doubles"). The same in
 * a wet road, the other way round: the road rushes past under images of lamps and signs that hardly move.
 *
 * So a surface that shows more image than colour of its own is gathered along its image's motion. What the shader knows is
 * how far away the mirrored thing is (`reach`) and how its mirror direction turns from pixel to pixel; how the car went is a matrix per
 * vehicle (`carWay`). The rest is where on the surface the same thing was seen a frame ago (`imageShift`), to first order.
 */

/** a vehicle's place in this picture and the last one, and its way between them */
interface Way { now: THREE.Matrix4; before: THREE.Matrix4; way: THREE.Matrix4; turn: number }
const ways = new WeakMap<THREE.Object3D, Way>();
let turn = 0;
/** a move (m) in one frame that is a jump */
const JUMP = 4;
/** Once a frame, before anything is drawn. */
export const nextWays = () => void turn++;

const a = new THREE.Matrix4();
/**
 * What takes a place at rest in the world to where the vehicle saw it a frame ago, less the place itself: X ↦ R · (X − o) + t in the first three
 * rows, `o` (the vehicle's own place) in the fourth: small numbers, two kilometres from the land's middle too.
 */
export function wayOf(root: THREE.Object3D, at = turn): THREE.Matrix4 {
  let w = ways.get(root);
  if (!w) ways.set(root, (w = { now: root.matrixWorld.clone(), before: root.matrixWorld.clone(), way: new THREE.Matrix4(), turn: at })), w.way.elements.fill(0);
  if (w.turn === at) return w.way;
  const next = w.turn === at - 1, e = w.way.elements;
  w.before.copy(w.now);
  w.now.copy(root.matrixWorld);
  w.turn = at;
  const n = w.now.elements, b = w.before.elements, far = Math.hypot(n[12] - b[12], n[13] - b[13], n[14] - b[14]);
  let still = far < 1e-6;
  for (let i = 0; still && i < 12; i++) still = n[i] === b[i];
  if (!next || still || far > JUMP) return void e.fill(0), w.way;
  // (both turned about their own places: X' = N · B⁻¹ · X, with X = o + d: o + Rn · Rb⁻¹ · (d + on − ob))
  a.copy(w.before).setPosition(0, 0, 0).invert();
  w.way.copy(w.now).setPosition(0, 0, 0).multiply(a);
  const x = n[12] - b[12], y = n[13] - b[13], z = n[14] - b[14];
  const t0 = e[0] * x + e[4] * y + e[8] * z, t1 = e[1] * x + e[5] * y + e[9] * z, t2 = e[2] * x + e[6] * y + e[10] * z;
  e[0] -= 1;
  e[5] -= 1;
  e[10] -= 1;
  e[12] = t0;
  e[13] = t1;
  e[14] = t2;
  e[3] = n[12];
  e[7] = n[13];
  e[11] = n[14];
  return w.way;
}

const NONE = new THREE.Matrix4();
NONE.elements.fill(0);
/** `wayOf` the vehicle a mesh belongs to */
export const carWay = (rootOf: (object: THREE.Object3D) => THREE.Object3D | undefined): N =>
  plainValue(uniform(new THREE.Matrix4()) as N).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => {
    const root = object ? rootOf(object) : undefined;
    return root ? wayOf(root) : NONE;
  });

/** the longest way of an image over a surface that is followed (px a frame) */
const LONGEST = 90;

/** No image so far: to be said outside every branch, before the one that leaves its motion (`imageShift`, `flatShift`). */
export const noImage = () => mirrored.assign(vec3(0));

/** what the neighbouring pixels see: to be asked for outside every branch (`P` world, `D` the mirror direction) */
export function footprint(D: N) {
  const wide = (v: N): N => (cameraWorldMatrix as N).mul(vec4(v, 0)).xyz;
  return { px: wide(dFdx(positionView)).toVar() as N, py: wide(dFdy(positionView)).toVar() as N, dx: (dFdx(D) as N).toVar() as N, dy: (dFdy(D) as N).toVar() as N };
}

/**
 * Leaves the image's motion for the motion vector: at `P` the thing `reach` metres off along `D` is seen, of `light` in the picture. A frame ago
 * the vehicle had it `away` elsewhere: the pixel that showed it then is where place and direction make up for that (two pixels' steps
 * along the picture, least squares across the ray).
 */
export function imageShift(way: N, P: N, D: N, reach: N, f: ReturnType<typeof footprint>, light: N) {
  const from: N = vec3(way.element(0).w, way.element(1).w, way.element(2).w);
  const to: N = P.sub(from).add(D.mul(reach)).toVar();
  const away: N = way.element(0).xyz.mul(to.x).add(way.element(1).xyz.mul(to.y)).add(way.element(2).xyz.mul(to.z)).add(way.element(3).xyz).toVar();
  const across = (v: N): N => v.sub(D.mul(dot(D, v)));
  const x: N = across(f.px.add(f.dx.mul(reach))).toVar(), y: N = across(f.py.add(f.dy.mul(reach))).toVar();
  const xx: N = dot(x, x).toVar(), yy: N = dot(y, y).toVar(), xy: N = dot(x, y).toVar(), hold: N = xx.add(yy).mul(1e-3).add(1e-12).toVar();
  const ex: N = dot(x, away).toVar(), ey: N = dot(y, away).toVar();
  const p: N = xx.add(hold).toVar(), q: N = yy.add(hold).toVar(), det: N = max(p.mul(q).sub(xy.mul(xy)), 1e-24);
  const step: N = vec3(q.mul(ex).sub(xy.mul(ey)), p.mul(ey).sub(xy.mul(ex)), 0).div(det).toVar();
  const far: N = min(1, float(LONGEST).div(max(step.xy.length(), 1e-3)));
  mirrored.assign(vec3(step.xy.mul(far).mul(2).div(pictureSize).mul(gathering), luminance(light)));
}

/** The same for a flat mirror (`seen`: the pixel's place in the view) at rest (a wet road): its image stands behind it, `reach` metres further along the view ray, and moves as a thing there does. */
export function flatShift(seen: N, reach: N, light: N) {
  mirrored.assign(vec3((imageAway(seen, reach.div(max(seen.length(), 0.1)).add(1)) as N).mul(gathering), luminance(light)));
}
