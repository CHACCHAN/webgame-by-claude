import * as THREE from 'three';
import { CubeRenderTarget, NodeMaterial, QuadMesh } from 'three/webgpu';
import { renderTable } from './renderTable';
import { Break, Fn, If, Loop, cameraWorldMatrix, cos, cubeTexture, dFdx, dFdy, dot, float, floor, fract, int, log2, max, min, renderGroup, select, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { GameRenderer } from './RenderHost';
import { REFLECTION_LAYER } from './viewLayers';
import { perObject } from './ownRefresh';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What stands round the car, for the mirror images in its paint, glass and metal and for the light its surroundings
 * throw on it (quality ultra): a cube of pictures taken from the middle of the shown car, of road, rails, walls,
 * trees, signs, houses, traffic, water and sky.
 *
 * `carSurface.ts` gave the reasons against such a cube up to 12-24, and this is what is done about each:
 *  - *a second drawing of the scene*: one face of the six a frame (two at speed), `SHOT` px square, of the objects on
 *    `REFLECTION_LAYER` only. What is heavy or picked for the picture's own view has a stand-in there.
 *  - *every shader built again for another target*: three.js keys a shader by the attachments of its target, the
 *    outputs and how deep the `render` call is nested, not by the target itself. The faces are taken into a target
 *    like the scene pass' own, inside that pass' update (`captureProbe`), so what is drawn in both is one shader.
 *  - *the shadow maps again*: they are not drawn for it; the faces read the ones of the frame.
 *  - *a face some frames old at speed*: each face keeps the place it was taken from and how far away everything in it
 *    was (1 / distance, in the alpha channel). A look-up (`probeReach`) follows the mirror ray from the car's surface
 *    to the thing the picture shows there, so what stands still stays where it is whatever the picture's age, and a
 *    rail two metres off shifts along the car's side as it should.
 *  - *one car's view for all of them*: a car `NEAR` metres and more from the cube's middle fades to the worked-out
 *    mirror image (`carSurface.ts`), which is every car's on the other qualities.
 *
 * ## Which objects take part (`REFLECTION_LAYER`)
 *  - `reflects(object)`: the object and all under it are drawn in the faces as in the picture (same material, same
 *    shader, one draw call more in the faces that see it). For what stands within ~100 m of the road and is a few
 *    draw calls: a merged block of houses, a sign, a wall.
 *  - `standIn(mesh)`: a mesh only the faces see, in place of something too heavy or whose instances or index are
 *    picked for the picture's view each frame (the land, the forests: `reflectedScenery.ts`, `Forest`). Give it the
 *    original's material and the same vertex attributes and it costs no shader. Of a city: a box per block with the
 *    block's lit windows in its texture, at the block's place; the block itself then stays off the layer.
 *  - `whileProbing(fn)`: called with true before a face is drawn and with false after it, for a uniform that has to
 *    differ (the forest's impostors stand from 0 m on, the sky is without sun and stars).
 *  - Other vehicles near the shown one take part as they are drawn (`reflectedScenery.ts` `reflectVehicles`, each frame).
 *  - Not on it: the shown car itself, the street lamps' heads (every clear coat has their streaks,
 *    `SurroundingsNode.lampStreaks`: they would count twice), the sun's and the moon's disc (their highlight is
 *    `coatGlint.ts`'s), smoke, rain, light cones, sprites.
 *  - Lights reach what is drawn on the layer only if they are on it too: `makeProbe` puts the game's set there.
 * Something streamed in later is compiled with the layer on (`RenderHost.precompile` does it), or its shader is built
 * in the frame of the first face that sees it.
 *
 * ## Following
 * `followProbe(place, velocity)` once a frame; a jump of more than `JUMP` metres over what it drives (a respawn),
 * `probeCut()` (another course, time of day) and the first frame take all six faces at once.
 */

/**
 * A face of the cube and the picture it is averaged from (px): the faces have no other anti-aliasing. (256 from 512
 * costs 0.27 ms of GPU time a face, 512 from 768 0.55 ms on a RX 5700 XT; a door panel's image is crisper with it.)
 */
const SIZE = 512, SHOT = 896;
/** … and of the vehicles' own cube (`bright`): in a flat pane a texel of 512 was seven pixels of the picture wide (1024 cost the town 0.8 ms of GPU time a frame more than 768) */
const FINE = 896;
/** a car up to `NEAR` metres from the cube's middle mirrors the cube, from `FAR` on the worked-out surroundings */
const NEAR = 14, FAR = 36;
/** a move (m) between two frames over what the car drives in the longest one the game counts (s): everything is taken anew */
const JUMP = 9, LONGEST = 0.25;
/** from this speed (m/s) on two faces a frame */
const FAST = 24;
/** where the cube's middle is over the ground under the car (m) */
const HEIGHT = 0.85;

/** live, for a probe (`game.reflections`) */
export const PROBE = {
  /** the brightest a face keeps (linear, before exposure): a lamp's glass or a lit window would sparkle in the blurred levels */
  cap: 10,
  /** 0: the worked-out surroundings everywhere, for a pair */
  share: 1,
  /** 0: what is mirrored within a mirror image is worked out like the picture's own (`inFace`), for a pair */
  plain: 1,
  /** how much brighter what shines by itself is by night in the pictures the vehicles mirror (`bright`); 1: as it is drawn */
  lift: 1,
  /** the cube itself, for a look at its faces */
  get cube() {
    return cube;
  },
  get bright() {
    return bright;
  },
  /** where the last picture was taken from (world) */
  get middle() {
    return eye.position;
  },
  /** all six faces in the next frame: what the images would be without their round (for a pair) */
  cut: () => probeCut(),
};

/** the world axis each picture is taken along, and the camera's up for it */
const FACES: readonly { along: THREE.Vector3; up: THREE.Vector3 }[] = [
  { along: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0) },
  { along: new THREE.Vector3(-1, 0, 0), up: new THREE.Vector3(0, 1, 0) },
  { along: new THREE.Vector3(0, 1, 0), up: new THREE.Vector3(0, 0, 1) },
  { along: new THREE.Vector3(0, -1, 0), up: new THREE.Vector3(0, 0, 1) },
  { along: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) },
  { along: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0) },
];
/** the order they are taken in: opposite sides never more than half a round apart */
const ROUND = [0, 4, 3, 1, 5, 2];

/** a cube map's layers as the hardware reads them: along, s and t (the table of the WebGPU and OpenGL specifications) */
const LAYERS: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
  [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0)],
  [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)],
  [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)],
  [new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)],
  [new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)],
  [new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0)],
];

/** where each picture was taken from (world), by the world axis of `FACES`; w: 1 once it holds something */
const taken = FACES.map(() => new THREE.Vector4(0, 0, 0, 0));
const centres: N = renderTable(taken);

let cube: CubeRenderTarget | null = null;
/**
 * The same pictures for the vehicles' own mirror images, with the range of light a night has. A lit sign is drawn some forty times as
 * bright as the road under it (it has to stay a colour in the picture); in the street it is a thousand times and more. A clear coat
 * shows four per cent of what stands before it: of the sign as drawn that is no more than the road, and a car stood there
 * flat, as if of plastic, among all those lights. What is brighter than anything lit by the night's lamps is here as bright as such
 * a thing is (`LIFT`). By day both are the same.
 */
let bright: CubeRenderTarget | null = null;
/** from this light on (linear) a thing is taken to shine by itself; what `over` above that is `times` as bright again, up to `most` */
const LIFT = { from: 0.35, over: 0.75, times: 6, most: 22 };
/** 1 by night, 0 by day (`probeNight`) */
let night = 0;
/** Tells the pictures whether it is night (`showSurroundings`): by day nothing that shines is brighter than the sky. */
export const probeNight = (share: number) => void (night = share);
/** the game takes the faces (`makeProbe`), not only a post pass that has asked for the cube's texture */
let live = false;
let shot: THREE.RenderTarget | null = null;
/** the target `shot` is a copy of */
let like: THREE.RenderTarget | null = null;
let quad: QuadMesh | null = null;
/** the resolve's inputs */
const look = { along: uniform(new THREE.Vector3()), s: uniform(new THREE.Vector3()), t: uniform(new THREE.Vector3()), right: uniform(new THREE.Vector3()), up: uniform(new THREE.Vector3()), cap: uniform(PROBE.cap), lift: uniform(0), high: uniform(HEIGHT) };
let shotColour: N = null, shotDepth: N = null;
const eye = new THREE.PerspectiveCamera(90, 1, 0.15, 16000);
eye.layers.set(REFLECTION_LAYER);
eye.name = 'reflection-probe';

const place = new THREE.Vector3(), speed = new THREE.Vector3();
let following = false, stale = true, turn = 0, height = HEIGHT;
/** the faces are taken every so many frames, and how many have gone by */
let every = 1, waited = 0;
/** the time from one to the next, for where a face is taken from (s) */
let frame = 1 / 60, last = 0;
/** what has a shadow map (the lights, the key light's near map): the faces read them as they are */
let casting: { shadow: THREE.LightShadow }[] = [];
const watchers = new Set<(on: boolean) => void>();

/** Makes the probe (once, before the first vehicle's materials): `lights` is the game's fixed set. */
export function makeProbe(lights: THREE.Object3D) {
  cubeTarget();
  brightTarget();
  live = true;
  casting = [];
  stale = true;
  lights.traverse((o) => {
    o.layers.enable(REFLECTION_LAYER);
    if ((o as THREE.DirectionalLight).shadow) casting.push(o as THREE.DirectionalLight);
  });
}

const newCube = (name: string, size: number) => {
  const target = new CubeRenderTarget(size, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace, depthBuffer: false,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  target.texture.name = name;
  return target;
};
const cubeTarget = () => (cube ??= newCube('reflection-probe', SIZE));
const brightTarget = () => (bright ??= newCube('reflection-probe-bright', FINE));

/** the game mirrors a probe's cube (quality ultra) */
export const probing = () => live;

/**
 * What was made with the cube goes on reading it when the quality is lowered under way (a page keeps its materials). Whoever
 * does that wants time, so the faces then come in every `n`th frame only; each keeps the place it was taken from.
 */
export const probePace = (n: number) => void (every = n);

let onWater = true;
/**
 * Wet ground mirrors the cube only where the frames are gathered over time (`gathered`: WebGPU; the renderer says so
 * before the first material is made): the ray's steps are hidden by a pattern from pixel to pixel (`grain.ts`), which
 * stood still on WebGL 2 and showed as a dotted band along the top of every wall's image. There wet ground keeps the
 * images from the picture itself, as at quality high (`roadReflection.ts`); paint, glass and metal have the cube on both.
 */
export const probeOnWater = (gathered: boolean) => (onWater = gathered);
export const waterProbing = () => live && onWater;

/** `object` and what is under it are drawn in the reflections as in the picture (see the file's header) */
export function reflects<T extends THREE.Object3D>(object: T, on = true): T {
  object.traverse((o) => (on ? o.layers.enable(REFLECTION_LAYER) : o.layers.disable(REFLECTION_LAYER)));
  return object;
}

/** a mesh the reflections alone show, for something too heavy or picked for the picture's own view */
export function standIn<T extends THREE.Object3D>(mesh: T): T {
  mesh.traverse((o) => {
    o.layers.set(REFLECTION_LAYER);
    o.castShadow = false;
  });
  return mesh;
}

/**
 * 1 while a face of the cube is drawn: what costs much and is hardly seen in an image within an image is left out there. (Wet ground walked its rays and
 * took eight places of its lobe for the faces too: a third of their time in the rain.)
 */
export const inFace: N = (uniform(0) as N).setGroup(renderGroup);

/** calls `fn(true, middle)` before the faces of a frame are drawn and `fn(false, middle)` after them; returns its removal */
export function whileProbing(fn: (on: boolean, middle: THREE.Vector3) => void) {
  const watch = (on: boolean) => fn(on, eye.position);
  watchers.add(watch);
  return () => void watchers.delete(watch);
}

/** Everything is taken anew in the next frame: another course, another time of day, a car put elsewhere. */
export function probeCut() {
  stale = true;
}

/**
 * Per frame: the ground under the car whose surroundings are mirrored, how it moves (m/s; null: it stands) and how
 * high over the ground its middle is (m).
 */
export function followProbe(at: THREE.Vector3 | null, velocity: THREE.Vector3 | null = null, middle = HEIGHT) {
  if (!at) {
    following = false;
    return;
  }
  // (the cockroach at Mach 1 comes 11 m far in a 30th of a second: six faces in each of its frames made them longer still)
  if (!following || Math.hypot(at.x - place.x, at.y - place.y, at.z - place.z) > JUMP + speed.length() * LONGEST || Math.abs(middle - height) > 0.2) stale = true;
  following = true;
  place.copy(at);
  height = middle;
  if (velocity) speed.copy(velocity);
  else speed.set(0, 0, 0);
}

function resolver() {
  const mat = new NodeMaterial();
  mat.name = 'reflection-probe-resolve';
  mat.depthTest = false;
  mat.depthWrite = false;
  shotColour = texture(shot!.texture);
  shotDepth = texture(shot!.depthTexture!);
  // four samples a texel, each held down before they are averaged; the distance as its inverse, which averages and
  // interpolates as perspective does
  mat.fragmentNode = Fn(() => {
    const st: N = (uv() as N).mul(2).sub(1);
    const d: N = look.along.add((look.s as N).mul(st.x)).add((look.t as N).mul(st.y)).toVar();
    const at: N = vec2(dot(d, look.right), dot(d, look.up).negate()).mul(0.5).add(0.5).toVar();
    const near = eye.near, far = eye.far;
    const slant: N = d.length();
    const sum: N = vec4(0).toVar();
    for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      const p: N = at.add(vec2(x / SHOT, y / SHOT));
      const c: N = max((shotColour as N).sample(p).rgb, 0).toVar();
      // one over the depth
      const z: N = float(far).sub((shotDepth as N).sample(p).r.mul(far - near)).div(near * far).toVar();
      const shine: N = max(c.r, max(c.g, c.b)).sub(LIFT.from).div(LIFT.over).clamp(0, 1.6);
      // (nothing on the ground near by shines by itself: a yellow line under a strong lamp stood in a door as if of neon)
      const above: N = max(smoothstep(0.1, 0.4, (look.high as N).add(d.y.sub(0.03).div(max(z, 1e-5)))), smoothstep(1 / 20, 1 / 35, z));
      c.mulAssign(shine.pow(1.5).mul(LIFT.times).mul(look.lift).mul(above).add(1));
      const top: N = max(c.r, max(c.g, c.b));
      sum.addAssign(vec4(c.mul(min(1, (look.cap as N).div(max(top, 1e-4)))), z.div(slant)));
    }
    return sum.mul(0.25);
  })();
  return new QuadMesh(mat);
}

type Pass = { readonly renderTarget: THREE.RenderTarget | null; getMRT(): unknown };
const _along = new THREE.Vector3(), _to = new THREE.Vector3();

/**
 * Takes this frame's faces. Called from inside the scene pass' update, straight after the scene itself was drawn
 * (`RenderHost`): the shadow maps and all matrices are the frame's, and the `render` call is as deep in the frame as
 * the scene's own (what is drawn in both then has one shader).
 */
export function captureProbe(renderer: GameRenderer, scene: THREE.Scene, pass: Pass) {
  const target = pass.renderTarget;
  if (!live || !cube || !bright || !target || !following || !(PROBE.share > 0)) return;
  if (!stale && ++waited < every) return;
  waited = 0;
  if (like !== target || !shot) {
    shot?.dispose();
    like = target;
    shot = target.clone();
    shot.setSize(SHOT, SHOT);
    shot.scissorTest = false;
    shot.depthTexture!.isRenderTargetTexture = true;
    if (quad) {
      shotColour.value = shot.texture;
      shotDepth.value = shot.depthTexture;
    } else quad = resolver();
  }
  const r = renderer as unknown as { getMRT(): unknown; setMRT(m: unknown): void };
  const was = {
    target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace(), mip: renderer.getActiveMipmapLevel(), mrt: r.getMRT(),
    clear: renderer.autoClear, colour: renderer.autoClearColor, depth: renderer.autoClearDepth, matrices: scene.matrixWorldAutoUpdate,
    shadows: casting.map((l) => [l.shadow.autoUpdate, l.shadow.needsUpdate] as const),
  };
  // (given back even if something throws: the shadow maps and the matrices would stand still from then on)
  try {
    renderer.autoClear = renderer.autoClearColor = renderer.autoClearDepth = true;
    scene.matrixWorldAutoUpdate = false;
    for (const l of casting) l.shadow.autoUpdate = l.shadow.needsUpdate = false;
    const flip = renderer.coordinateSystem === THREE.WebGPUCoordinateSystem;
    const now = performance.now() / 1000;
    frame += (Math.min(0.1, Math.max(0.004, now - last)) - frame) * 0.1;
    last = now;
    const n = stale ? 6 : speed.length() > FAST && every === 1 ? 2 : 1;
    // (a face is looked at until its next turn: it is taken from where the car will be half way there)
    eye.position.copy(place).addScaledVector(speed, stale ? 0 : (3 / n) * frame);
    eye.position.y += height;
    inFace.value = PROBE.plain;
    for (const w of watchers) w(true);
    for (let i = 0; i < n; i++) {
      const k = ROUND[turn++ % 6];
      const { along, up } = FACES[k];
      taken[k].set(eye.position.x, eye.position.y, eye.position.z, 1);
      eye.up.copy(up);
      eye.lookAt(_to.copy(eye.position).add(along));
      eye.updateMatrixWorld();
      renderer.setRenderTarget(shot);
      r.setMRT(pass.getMRT());
      renderer.render(scene, eye);
      // the layer of the cube whose directions three.js will ask for with this axis: WebGPU's cube maps are read mirrored in x
      _along.copy(along);
      if (flip) _along.x *= -1;
      const layer = LAYERS.findIndex(([a]) => a.x === _along.x && a.y === _along.y && a.z === _along.z);
      const [, s, t] = LAYERS[layer];
      look.along.value.copy(along);
      look.s.value.copy(s);
      look.t.value.copy(t);
      if (flip) for (const v of [look.s.value, look.t.value]) v.x *= -1;
      // (OpenGL fills a layer from the bottom)
      else look.t.value.negate();
      look.up.value.copy(up);
      look.right.value.crossVectors(along, up);
      look.high.value = height;
      r.setMRT(null);
      for (const to of [cube, bright]) {
        look.lift.value = to === bright ? night * PROBE.lift : 0;
        look.cap.value = to === bright ? Math.max(PROBE.cap, LIFT.most * night) : PROBE.cap;
        renderer.setRenderTarget(to, layer);
        quad!.render(renderer);
      }
    }
    stale = false;
  } finally {
    inFace.value = 0;
    for (const w of watchers) w(false);
    casting.forEach((l, i) => ([l.shadow.autoUpdate, l.shadow.needsUpdate] = was.shadows[i]));
    scene.matrixWorldAutoUpdate = was.matrices;
    renderer.autoClear = was.clear;
    renderer.autoClearColor = was.colour;
    renderer.autoClearDepth = was.depth;
    renderer.setRenderTarget(was.target, was.face, was.mip);
    r.setMRT(was.mrt);
  }
}

// ------------------------------------------------------------------------------------------------ look-ups

/** the world axis (`FACES`) a direction falls on */
const faceOf = (d: N): N => {
  const a: N = d.abs();
  return select(
    a.x.greaterThanEqual(a.y).and(a.x.greaterThanEqual(a.z)),
    select(d.x.greaterThan(0), int(0), int(1)),
    select(a.y.greaterThanEqual(a.z), select(d.y.greaterThan(0), int(2), int(3)), select(d.z.greaterThan(0), int(4), int(5))),
  );
};
/** where the picture `d` (from the middle) falls into was taken */
const middleOf = (d: N): N => centres.element(faceOf(d)).xyz;
/**
 * From where a picture shows the place `p` to that place (what the cube is to be read by). Every picture was taken from a place of its own, at 100 km/h
 * a metre and a half apart: a place near the edge between two of them may lie outside both. It is then what stands at that edge of the first
 * (`near`: the middle of the picture the ray points into). Read by the wrong picture, a rock shed's posts stood in the bonnet beside themselves, 12-26.
 */
const towards = (p: N, near: N): N => {
  const k: N = faceOf(p.sub(near)).toVar(), d: N = p.sub(centres.element(k).xyz).toVar(), other: N = faceOf(d).toVar();
  If(other.notEqual(k), () => {
    const e: N = p.sub(centres.element(other).xyz).toVar();
    If(faceOf(e).equal(other), () => {
      d.assign(e);
    }).Else(() => {
      const along: N = select(k.lessThan(int(2)), d.x, select(k.lessThan(int(4)), d.y, d.z)).abs().toVar(), held: N = d.clamp(along.mul(-0.998), along.mul(0.998)).toVar();
      d.assign(vec3(select(k.lessThan(int(2)), d.x, held.x), select(k.greaterThan(int(1)).and(k.lessThan(int(4))), d.y, held.y), select(k.greaterThan(int(3)), d.z, held.z)));
    });
  });
  return d;
};
let read: N = null, readBright: N = null;
/** what a look-up reads: `lit` the vehicles' own cube (`bright`), else the pictures as they were drawn */
const seen = (d: N, level: N, lit = false): N =>
  (lit ? (readBright ??= cubeTexture(brightTarget().texture, vec3(0, 1, 0))) : (read ??= cubeTexture(cubeTarget().texture, vec3(0, 1, 0)))).sample(d).level(level);

/** how much of the probe a mesh mirrors: all of it near the middle, none far from it (its vehicle's place, `rootOf`) */
export const probeShare = (rootOf: (object: THREE.Object3D) => THREE.Object3D | undefined): N =>
  perObject((object) => {
    const root = object ? (rootOf(object) ?? object) : null;
    if (!root || taken[0].w === 0) return 0;
    const e = root.matrixWorld.elements;
    const d = Math.hypot(e[12] - place.x, e[13] - place.y, e[14] - place.z);
    return PROBE.share * (1 - THREE.MathUtils.smoothstep(d, NEAR, FAR));
  });

/**
 * How far along `D` (world, unit) from `P` the thing is that the pictures show there: the ray is followed to the sphere
 * of the distance seen where it points, three times. `start`: a first guess (the ground, where the ray goes down); where the
 * pictures show a thing just there, that is it. (Followed on from there all the same, a ray at a flat angle went further astray with every
 * step: in the lower doors the edge of a road marking was torn into feathers.)
 */
export function probeReach(P: N, D: N, start: N, lit = false): N {
  const t: N = float(start).toVar(), from: N = P.toVar(), way: N = D.toVar(), range: N = { start: 0, end: 3, name: 'again', type: 'int', condition: '<' };
  Loop(range, () => {
    const p: N = from.add(way.mul(t)).toVar(), c: N = middleOf(p.sub(middleOf(way))).toVar(), out: N = p.sub(c).toVar();
    const r: N = float(1).div(max(seen(out, float(1), lit).a, 1 / 3000)).toVar();
    If(out.length().sub(r).abs().lessThan(r.mul(0.04).add(0.03)), () => {
      Break();
    });
    const q: N = from.sub(c).toVar(), b: N = dot(q, way).toVar();
    t.assign(max(max(b.mul(b).sub(dot(q, q)).add(r.mul(r)), 0).sqrt().sub(b), 0.02));
  });
  return t;
}

/**
 * How far along `D` from `P` the distance is that the pictures show (at the cube's `level`) where the ray has come
 * `reach` metres. At a blurred level it goes over from a sign to the sky beside it, where the ray's own reach jumps:
 * a rough image of both would jump with it.
 */
export function reachAgain(P: N, D: N, reach: N, level: N, lit = false): N {
  const p: N = P.add(D.mul(reach)).toVar();
  const c: N = middleOf(p.sub(middleOf(D))).toVar();
  const r: N = float(1).div(max(seen(p.sub(c), level, lit).a, 1 / 3000)).toVar();
  const q: N = P.sub(c).toVar(), b: N = dot(q, D).toVar();
  return max(max(b.mul(b).sub(dot(q, q)).add(r.mul(r)), 0).sqrt().sub(b), 0.02);
}

/** 1 while there is a cube that holds the surroundings of a car (`PROBE.share` over it), for what is not a vehicle's */
export const probeOn: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => (following && taken.every((t) => t.w > 0) ? PROBE.share : 0));

/** how much of the cube something at `P` mirrors that is no player's vehicle: all of it up to `near` metres from the cube's middle, nothing from `far` on */
export const probeNear = (P: N, near: number, far: number): N => (centres.element(0).xyz.sub(P).length() as N).smoothstep(near, far).oneMinus().mul(probeOn);

/**
 * steps of `probeTrace`: from `FIRST` metres on, each `NEARER` times as far up to `CLOSE` metres and `WIDER` times beyond; a crossing is halved
 * `REFINE` times, one that turns out to be an outline `CLOSER` times more. (A ray that leaves the road at a flat angle is under the kerb and the
 * pavement for a metre or two only: with steps of 1.45 all the way one pixel in ten stepped over it and showed the lit window beyond, rows of
 * bright dots along the gutter, 12-26.)
 */
const STEPS = 21, FIRST = 0.7, NEARER = 1.25, CLOSE = 10, WIDER = 1.55, REFINE = 4, CLOSER = 5;
/** the cube's level for a ray whose end the cube cannot see: the light of a few degrees round its direction */
const UNSEEN = 4.5;

/**
 * For a ray from anywhere (the ground far ahead of the car): (how far along it the first thing is that the pictures
 * show there, the least blurred level of the cube to read there, 1 if that distance is not to be asked again). The ray
 * is walked through the pictures' distances as through a depth buffer. It has met something where it goes through what
 * is seen: there both are at one place. Where it only passes behind a thing (a sign, a post, the rail beside the car)
 * the two are apart however fine the step, and it goes on. A ray that ends behind something is seen as far as it went
 * in: what the pictures show beside the thing's outline is the best guess of what goes on behind it.
 *
 * `first` (0 … 1, `grain.ts`): where in the first step's width the walk begins, from pixel to pixel. With the same
 * steps for all, what is thinner than a step (the shade under a wall's coping, a sign before the wall) was met in one
 * strip of the ground and missed in the next, and its image in the wet road had a torn edge.
 */
export function probeTrace(P: N, D: N, first: N | null = null, lit = false): N {
  const near: N = middleOf(D).toVar();
  /** (how far behind what the pictures show in its direction the ray's point is, negative in front of it; how far along the ray that distance from the middle is) */
  const look = (t: N): N => {
    const from: N = towards(P.add(D.mul(t)), near).toVar(), q: N = from.sub(D.mul(t)).toVar();
    const r: N = float(1).div(max(seen(from, float(0), lit).a, 1 / 3000)).toVar(), b: N = dot(q, D).toVar();
    return vec2(from.length().sub(r), max(b.mul(b).sub(dot(q, q)).add(r.mul(r)), 0).sqrt().sub(b));
  };
  const t: N = (first ? float(NEARER).pow(first).mul(FIRST) : float(FIRST)).toVar(), before: N = float(0).toVar(), hit: N = float(0).toVar();
  const off: N = float(-1).toVar(), outline: N = float(0).toVar();
  Loop(STEPS, () => {
    const now: N = look(t).toVar(), next: N = t.mul(select(t.lessThan(CLOSE), float(NEARER), float(WIDER))).toVar();
    If(now.x.greaterThan(0).and(off.lessThanEqual(0)), () => {
      const lo: N = before.toVar(), hi: N = t.toVar(), gap: N = now.x.toVar(), short: N = off.negate().toVar();
      // (an index of its own: the loop round it has `i`)
      const halving = { name: 'halving', start: int(0), end: int(REFINE), type: 'int', condition: '<' } as const;
      Loop(halving, () => {
        const mid: N = lo.add(hi).mul(0.5).toVar(), o: N = look(mid).x.toVar();
        If(o.greaterThan(0), () => {
          hi.assign(mid);
          gap.assign(o);
        }).Else(() => {
          lo.assign(mid);
          short.assign(o.negate());
        });
      });
      // (met, if a little farther in it is still about there. At an outline the picture's distances go from the near thing to the far
      // one within a texel, and one pixel in five or ten ended its halving just inside that slope, was told it had met something and showed
      // the lit window beside it: rows of bright dots on the wet road next to every bright image, 12-26)
      If(gap.lessThan(hi.mul(0.05).add(0.12)).and(look(hi.mul(1.03).add(0.05)).x.lessThan(hi.mul(0.11).add(0.28))), () => {
        // (between the last two points on a straight line. Halved four times it ends up to a thirtieth of the way too far, by how much jumps
        // with the ray, and what is mirrored twelve metres from the cube's middle leapt back forty times over a windscreen: one sign in as many
        // rows, 12-26)
        hit.assign(lo.add(hi.sub(lo).mul(short.div(max(short.add(gap), 1e-5)))));
        Break();
      });
      // (behind something: the last place before its outline is where every such ray looks. Halved as coarsely as above it leapt to and fro by up
      // to a degree: a strip of wall stood beside itself twenty-five times in a taxi's panes. In coats and panes only: elsewhere nobody sees it, and every road would carry the code)
      const closer = { name: 'closer', start: int(0), end: int(CLOSER), type: 'int', condition: '<' } as const;
      if (lit && !first)
        Loop(closer, () => {
          const mid: N = lo.add(hi).mul(0.5).toVar();
          If(look(mid).x.greaterThan(0), () => {
            hi.assign(mid);
          }).Else(() => {
            lo.assign(mid);
          });
        });
      outline.assign(lo);
    }).ElseIf(now.x.lessThanEqual(0).and(now.y.lessThan(next)), () => {
      // before something nearer than the next step: is it what the ray meets? (a sign far ahead is lower than a step
      // is long, and the next point would already be over it)
      const at: N = now.y.mul(1.012).add(0.02).toVar(), o: N = look(at).x.toVar();
      If(o.greaterThan(0).and(o.lessThan(at.mul(0.05).add(0.12))).and(look(at.mul(1.03).add(0.05)).x.lessThan(at.mul(0.11).add(0.28))), () => {
        hit.assign(t.add(at.sub(t).mul(now.x.negate().div(max(o.sub(now.x), 1e-5)))));
        Break();
      });
    });
    off.assign(now.x);
    before.assign(t);
    t.assign(next);
  });
  // (nothing met: the sky, if that is what is seen at the end; else the ray ended behind something, or began there)
  return select(hit.greaterThan(0), vec3(hit, 0, 0), select(off.lessThan(0), vec3(600, 0, 0), select(outline.greaterThan(1), vec3(outline, 0, 1), vec3(600, UNSEEN, 0))));
}

/** the light seen from `P` along `D`, `reach` metres away, at the cube's `level` */
export function probeLight(P: N, D: N, reach: N, level: N, lit = false): N {
  return seen(towards(P.add(D.mul(reach)), middleOf(D).toVar()), level, lit).rgb;
}

/** the level of the cube whose texel is as wide as the GGX lobe of a surface of roughness `rough` */
export const probeLevel = (rough: N, lit = false): N => max(log2(max(rough.mul(rough), 1e-4)).add(Math.log2(lit ? FINE : SIZE) + 1.1), 0);

/**
 * The level for the image in a coat or a pane along `D`: as sharp as the picture can show it. three.js never lets a surface be
 * smoother than 0.0525 (its lamps are points) and widens it where it bends; read by that, every image on a flat door lay out
 * of focus by six texels, and one on a crease flickered. What counts is how far apart two neighbouring pixels look.
 * (Derivatives: outside every `If`.)
 */
export function probeMirror(D: N, rough: N): N {
  const apart: N = max((dFdx(D) as N).length(), (dFdy(D) as N).length());
  const pixel: N = log2(max(apart, 1e-6)).add(Math.log2(FINE / 2) - 0.25);
  return max(max(pixel, log2(max((rough as N).mul(rough).sub(0.0525 ** 2), 1e-6)).add(Math.log2(FINE) + 1.1)), 0);
}

/**
 * The surroundings in a rough metal or paint: `taps` directions of the GGX lobe round the mirror direction, so that at
 * a flat angle the image is drawn out towards the viewer as it is on a real surface. `P` world, `V` to the viewer and
 * `M` the normal in the view's frame; `reach`: as far as the mirror direction's thing; `least`: the least blurred
 * level it may read (`probeTrace`); `spin` (0 … 1, `grain.ts`): turns the directions from pixel to pixel, where
 * the lobe is wide and what it shows has edges (a lit sign in a wet road came out as so many copies of itself); each
 * then has its own reach too, but where `fixed` is 1. `taps`: at most 8 (three bits of the point's number are used).
 * (A loop of the shader: written out sample by sample, the paints, lamps, glass and wet ground of one course took the
 * page over a second longer to make.)
 */
export function probeLobe(P: N, V: N, M: N, rough: N, reach: N, taps = 8, least: N = float(0), spin: N | null = null, fixed: N = float(0), lit = false): N {
  const size = lit ? FINE : SIZE, a2: N = max(rough.mul(rough), 0.002).pow2().toVar();
  const X: N = select(M.y.abs().lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0)).cross(M).normalize().toVar();
  const Y: N = M.cross(X).toVar(), eye: N = V.toVar(), from: N = P.toVar(), far: N = float(reach).toVar(), finest: N = float(least).toVar();
  const sum: N = vec4(0).toVar();
  // Hammersley's points: a full turn in even steps, and i / 2, 4, 8 … mirrored at the point
  const turn = (Math.PI * 2) / taps, c = Math.cos(turn), s = Math.sin(turn);
  const angle: N = (spin ? spin.mul(Math.PI * 2) : float(0)).add(turn / 2).toVar(), way: N = vec2(cos(angle), sin(angle)).toVar();
  const range: N = { start: 0, end: taps, name: 'ray', type: 'int', condition: '<' };
  Loop(range, ({ ray }: Record<string, N>) => {
    const i: N = float(ray).toVar(), half = (n: number): N => fract(floor(i.div(n)).mul(0.5)).div(n);
    const v: N = min(half(1).add(half(2)).add(half(4)).add(0.5 / taps), 0.97);
    const u: N = (spin ? min(fract(spin.add(v)), 0.97) : v).toVar();
    const cos2: N = u.oneMinus().div(a2.sub(1).mul(u).add(1)).toVar();
    const cosT: N = cos2.sqrt().toVar(), sinT: N = max(cos2.oneMinus(), 0).sqrt().toVar();
    const H: N = X.mul(sinT.mul(way.x)).add(Y.mul(sinT.mul(way.y))).add(M.mul(cosT)).toVar();
    const VH: N = max(dot(eye, H), 0.02).toVar();
    const L: N = H.mul(VH.mul(2)).sub(eye).toVar();
    const w: N = max(dot(M, L), 0).toVar();
    If(w.greaterThan(0), () => {
      // (a sample stands for 1 / (n · pdf) of the sphere: the level whose texel is about as wide, half a level blurrier)
      const k: N = cos2.mul(a2.sub(1)).add(1).toVar();
      const pdf: N = a2.div(k.mul(k).mul(Math.PI)).mul(cosT).div(VH.mul(4));
      const level: N = log2(float((6 * size * size) / (4 * Math.PI * taps)).div(max(pdf, 1e-4))).mul(0.5).add(0.5).clamp(finest, Math.log2(size) - 1).toVar();
      const d: N = (cameraWorldMatrix as N).mul(vec4(L, 0)).xyz.normalize().toVar();
      const reached: N = spin ? select(fixed.greaterThan(0), far, reachAgain(from, d, far, level, lit)) : far;
      sum.addAssign(vec4(probeLight(from, d, reached, level, lit), 1).mul(w));
    });
    way.assign(vec2(way.x.mul(c).sub(way.y.mul(s)), way.x.mul(s).add(way.y.mul(c))));
  });
  return sum.rgb.div(max(sum.a, 1e-3));
}

/** the diffuse light on a surface facing `n` (world): the surroundings averaged by the cosine, over π (as three.js takes it) */
export function probeDiffuse(n: N, lit = false): N {
  const m: N = n.normalize().toVar();
  const X: N = select(m.y.abs().lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0)).cross(m).normalize().toVar();
  const Y: N = m.cross(X).toVar();
  // one sample along the normal and four at 55 degrees, each on a level about as wide as the space between them
  const level = float(Math.log2(lit ? FINE : SIZE) - 1.4);
  const sum: N = seen(m, level, lit).rgb.mul(0.32).toVar();
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) sum.addAssign(seen(m.mul(0.574).add(X.mul(0.819 * x)).add(Y.mul(0.819 * y)), level, lit).rgb.mul(0.17));
  return sum;
}
