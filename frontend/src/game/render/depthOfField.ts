import * as THREE from 'three';
import type { Node, TextureNode } from 'three/webgpu';
import { Fn, If, Loop, float, int, max, min, mix, renderGroup, rtt, screenSize, screenUV, select, smoothstep, sqrt, texture, uniform, uv, vec2, vec4 } from 'three/tsl';
import type { MotionBody } from './motionBlur';
import { screenView } from './screenSpace';
import { steadyProjection } from './sceneUpscale';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Depth of field in the garage, the waiting room, the title and the replay (quality ultra); never in a race, where a
 * driver looks at everything. It is a photograph's: the blur follows from the lens (its focal length is the camera's
 * field of view on a 24 mm high frame, its opening `FOCUS`' f-number) and from how far a thing stands from the subject.
 * So the title's wide shots stay sharp from front to back, as a wide lens leaves them; the long lens of the trackside
 * pan separates the car from the grass before it and the hills behind; and the garage's portrait lens lets the
 * background go soft by a few pixels, not into a haze.
 *
 * What is shown is sharp as a whole: the focus is not one distance but the range the subject fills (the corners of its
 * boxes, `MotionBody`), and the blur counts from the nearer end of it to what stands before, from the farther end to
 * what lies behind. (A lens focused on the middle of a car at 8 m would soften its nose and tail by under a pixel.)
 *
 * The passes (names as `tools/perf-pass.cjs` lists them), drawn only while the lens has something to blur:
 *  - `focus.light`: the scene's light as it stands (occlusion, haze, motion blur) with each pixel's blur radius in its
 *    alpha: px of the output, + behind the subject, − before it. At an outline against the background the radius goes to
 *    zero within the edge's own pixels: they hold the subject's colour, and its anti-aliased edge stays as it is. The
 *    depth is moved inside the pixel from frame to frame and the gathered picture is not, so a radius is the mean of
 *    the nine texels round the pixel, weighed by where they really lie: an edge taken from the pixel's own texel alone
 *    flickered;
 *  - `focus.front` (half size), `focus.tiles` and `focus.reach` (the widest blur in a tile of 16 px, and in those round
 *    it), `focus.near` (half size): what stands before the subject, cut out and blurred as a layer with its own coverage:
 *    its blur lies over what is sharp behind it, which no gather around a sharp pixel's own (zero) radius would find;
 *  - `focus`: a pixel behind the subject gathers its disc: what is sharper than the disc is wide does not reach it (the
 *    subject's colour never bleeds outwards), then the layer in front goes over it.
 * It sits after the anti-aliasing over time and the motion blur, before the bloom (a lamp's glow is that of its disc).
 */
export const FOCUS = {
  /**
   * the f-numbers: the garage's and the waiting room's lens (as shallow as a large plate camera draws at f/3.2: at f/1.2
   * a hill behind a car 8 m away went soft by a pixel or two), the title's and the replay's (a cine lens wide open)
   */
  garage: 0.8,
  film: 2,
  /** the frame's height (m): 24 mm, a still camera's full frame */
  frame: 0.024,
  /** the widest blur's radius, as a share of the picture's height */
  cap: 0.012,
};

/** a lens whose widest blur (its radius, px) is under this is not worth the passes */
const LEAST = 0.7;
/** how near the lens something may stand that `LEAST` counts with (m) */
const NEAREST = 1.5;
const BACK_TAPS = 40, FRONT_TAPS = 48, FILL_TAPS = 16;
/** px of the output per texel of the tiles */
const TILE = 16;
const GOLDEN = 2.399963;

// ---------------------------------------------------------------- the frame's lens (CPU)

const state = { on: 0, /** px · m */ gain: 0, /** 1 / m: the subject's nearer and farther end */ near: 0, far: 0, cap: 0, size: new THREE.Vector2(1, 1) };
let stop = 0;
let subject: readonly MotionBody[] = [];

/** Per game frame: the lens' f-number (0: everything sharp) and what it is focused on. */
export function focusScene(fNumber: number, bodies: readonly MotionBody[]) {
  stop = fNumber;
  subject = bodies;
}

const _p = new THREE.Vector3(), _axis = new THREE.Vector3(), _eye = new THREE.Vector3();

/** how near and how far along the view axis `bodies` reach (m), or null where nothing of them is before the camera */
export function depthRange(camera: THREE.Camera, bodies: readonly MotionBody[]): [number, number] | null {
  const e = camera.matrixWorld.elements;
  _axis.set(-e[8], -e[9], -e[10]).normalize();
  _eye.setFromMatrixPosition(camera.matrixWorld);
  let near = Infinity, far = -Infinity;
  for (const body of bodies) {
    if (!body.root.visible || !body.motion.length) continue;
    // (a train is framed on its leading car)
    const box = body.motion[0];
    box.node.updateWorldMatrix(true, false);
    for (let i = 0; i < 8; i++) {
      _p.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).multiply(box.half).add(box.center).applyMatrix4(box.node.matrixWorld);
      const d = _p.sub(_eye).dot(_axis);
      near = Math.min(near, d);
      far = Math.max(far, d);
    }
  }
  return far > 0.5 ? [Math.max(near, 0.3), far] : null;
}

/** Per drawn frame, before the render: the lens for `camera` and a picture of `width` × `height` px. Returns whether it blurs anything. */
export function focusFrame(camera: THREE.PerspectiveCamera, width: number, height: number, allowed = true): boolean {
  state.size.set(width, height);
  const range = allowed && stop > 0 ? depthRange(camera, subject) : null;
  state.on = 0;
  if (!range) return false;
  // a thin lens: a point at d is a disc of f² / N · |1 / focus − 1 / d| across on the frame (f far shorter than either distance)
  const f = (FOCUS.frame / 2) * camera.projectionMatrix.elements[5];
  state.gain = (((f * f) / stop / FOCUS.frame) * height) / 2;
  state.cap = FOCUS.cap * height;
  state.near = 1 / range[0];
  state.far = 1 / range[1];
  state.on = state.gain * Math.max(state.far, 1 / NEAREST - state.near) >= LEAST ? 1 : 0;
  return state.on > 0;
}

/** the blur's radius (px, + behind the subject, − before it) of something `d` metres away: the shader's own, for tests and probes */
export function blurRadius(d: number): number {
  const q = 1 / Math.max(d, 1e-3);
  return Math.min(state.cap, Math.max(-state.cap, state.gain * (Math.max(0, state.far - q) - Math.max(0, q - state.near))));
}

/** the lens now, for a probe (`game.focusNow`) */
export const focusState = () => ({ on: state.on > 0, near: 1 / state.near, far: 1 / state.far, farBlur: blurRadius(1e9), cap: state.cap });

// ---------------------------------------------------------------- the passes (GPU)

const value = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
let shared: Record<'on' | 'gain' | 'near' | 'far' | 'cap' | 'size', N> | null = null;
const u = () => (shared ??= {
  on: value(() => state.on), gain: value(() => state.gain), near: value(() => state.near), far: value(() => state.far), cap: value(() => state.cap),
  size: (uniform(state.size) as N).setGroup(renderGroup),
});

export interface FocusPasses {
  dispose(): void;
  /** `plain` while the lens blurs nothing, else the picture through the lens; `sampleOnly`: for a second reader in the same frame */
  over(plain: Node<'vec4'>, sampleOnly?: boolean): Node<'vec4'>;
  /** before each render: draw the passes this frame or not (`focusFrame`'s answer) */
  update(on: boolean): void;
  /** the picture's size against the output's, from now on */
  setResolutionScale(scale: number): void;
}

type Pass = TextureNode & { textureNeedsUpdate: boolean; renderTarget: THREE.RenderTarget; setResolutionScale(scale: number): void };

/**
 * The passes for one pipeline: `depth` the scene's depth, `light(at)` the picture at a uv, `jittered`: the camera is
 * moved inside a pixel from frame to frame (the depth with it, the picture not), `scale` the picture's size against
 * the output's.
 */
export function depthOfField(depth: TextureNode, camera: THREE.PerspectiveCamera, light: (at: Node<'vec2'>) => Node<'vec4'>, jittered: boolean, scale = 1): FocusPasses {
  const view = screenView(depth, camera);
  const s = u();
  const target = (name: string, node: N, share: number, nearest = false) => {
    const t = rtt(node, null, null, {
      resolutionScale: scale * share, autoUpdate: false, depthBuffer: false,
      ...(nearest && { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }),
    }) as unknown as Pass;
    t.renderTarget.texture.name = name;
    return { pass: t, share };
  };
  /** the signed radius (px) of what lies `d` away */
  const radius = (d: N): N => {
    const q: N = d.max(1e-3).reciprocal();
    return s.gain.mul(s.far.sub(q).max(0).sub(q.sub(s.near).max(0))).clamp(s.cap.negate(), s.cap);
  };
  /** where this frame's depth texels lie against the picture (texels) */
  const moved = new THREE.Vector2();
  const shift: N = (uniform(moved) as N).setGroup(renderGroup).onRenderUpdate(() => {
    const m = camera.projectionMatrix.elements, still = steadyProjection.elements, t = depth.value as THREE.Texture & { width: number; height: number };
    if (jittered) moved.set(((m[8] - still[8]) * t.width) / 2, ((still[9] - m[9]) * t.height) / 2);
  });

  const lit = target('focus.light', Fn(() => {
    const X: N = uv().toVar();
    const texels: N = vec2(depth.size(int(0)) as N);
    const at: N = X.mul(texels).toVar(), base: N = at.floor().toVar();
    // the surroundings' radii as they lie round this pixel, whatever the jitter: an edge keeps its place from frame to frame
    const around: { c: N; w: N }[] = [];
    const widest: N = float(1e-3).toVar(), all: N = float(1e-3).toVar();
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
      const q: N = base.add(vec2(x + 0.5, y + 0.5));
      const c: N = radius(view.distance(q.div(texels))).toVar();
      const off: N = q.add(shift).sub(at).abs().div(1.5).oneMinus().max(0);
      const w: N = off.x.mul(off.y).toVar();
      widest.assign(max(widest, c));
      all.addAssign(w);
      around.push({ c, w });
    }
    // (how much of the pixel, and its radius in px) of what is soft behind the subject, and of what stands before it
    const behind: N = vec2(0).toVar(), before: N = vec2(0).toVar();
    for (const { c, w } of around) {
      behind.addAssign(vec2(1, c).mul(w).mul(smoothstep(0.2, 0.5, c.div(widest))));
      before.addAssign(vec2(1, c.negate()).mul(select(c.lessThan(-0.25), w, 0)));
    }
    // where a part is sharp, the pixel is an edge of what is sharp
    const back: N = behind.y.div(behind.x.max(1e-3)).mul(smoothstep(0.55, 0.97, behind.x.div(all)));
    // an edge of what stands before it is in the layer in front by its share (`ahead`)
    const share: N = before.x.div(all).toVar(), full: N = before.y.div(before.x.max(1e-3)).toVar();
    const fore: N = min(full, mix(share.add(0.5), full, smoothstep(0.85, 1, share)));
    return vec4(vec4(light(X)).rgb.max(0).min(6e4), select(share.greaterThan(0.1), fore.negate(), back));
  })(), 1);
  const picture: N = lit.pass, pictureAgain: N = texture(lit.pass.renderTarget.texture);

  // ---- the layer in front
  /** how much of a pixel of radius `c` belongs to the layer in front */
  const ahead = (c: N): N => c.negate().sub(0.5).saturate();
  const front = target('focus.front', Fn(() => {
    const X: N = uv(), step: N = vec2(0.25).div(screenSize);
    const sum: N = vec4(0).toVar();
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const c: N = pictureAgain.sample(X.add(step.mul(vec2(x, y)))).toVar();
      sum.addAssign(vec4(c.rgb, 1).mul(ahead(c.a)));
    }
    return sum.mul(0.25);
  })(), 0.5);
  // the widest blur in front: in each tile, and in those a blur reaches it from
  const tiles = target('focus.tiles', Fn(() => {
    const X: N = uv(), most: N = float(0).toVar();
    const across = TILE / 2;
    Loop({ start: int(0), end: int(across * across), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
      const cell: N = vec2(float(i.mod(across)), float(i.div(across))).add(0.5).div(across).sub(0.5);
      most.assign(max(most, radius(view.distance(X.add(cell.div(screenSize)).clamp(0, 1))).negate()));
    });
    return vec4(most, 0, 0, 1);
  })(), 1 / TILE);
  const reach = target('focus.reach', Fn(() => {
    const X: N = uv(), step: N = s.cap.div(2 * TILE).max(1).toVar(), most: N = float(0).toVar();
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) most.assign(max(most, (tiles.pass as N).sample(X.add(vec2(x, y).mul(step).div(screenSize)).clamp(0, 1)).r));
    return vec4(most, 0, 0, 1);
  })(), 1 / TILE);
  const near = target('focus.near', Fn(() => {
    const X: N = uv().toVar();
    const r: N = (reach.pass as N).sample(X).r.toVar();
    const out: N = vec4(0).toVar();
    If(r.greaterThan(0.75), () => {
      const sum: N = vec4(0).toVar(), dir: N = vec2(1, 0).toVar();
      Loop({ start: int(0), end: int(FRONT_TAPS), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
        const Y: N = X.add(dir.mul(sqrt(float(i).add(0.5).div(FRONT_TAPS))).mul(r).div(s.size)).clamp(0, 1);
        sum.addAssign((front.pass as N).sample(Y));
        dir.assign(vec2(dir.x.mul(Math.cos(GOLDEN)).sub(dir.y.mul(Math.sin(GOLDEN))), dir.x.mul(Math.sin(GOLDEN)).add(dir.y.mul(Math.cos(GOLDEN)))));
      });
      out.assign(sum.div(FRONT_TAPS));
    });
    return out;
  })(), 0.5);

  // ---- behind, and all of it put together
  const whole = target('focus', Fn(() => {
    const X: N = uv().toVar();
    const c: N = picture.sample(X).toVar();
    const out: N = c.rgb.toVar(), r: N = c.a.toVar();
    const turn = (dir: N) => dir.assign(vec2(dir.x.mul(Math.cos(GOLDEN)).sub(dir.y.mul(Math.sin(GOLDEN))), dir.x.mul(Math.sin(GOLDEN)).add(dir.y.mul(Math.cos(GOLDEN)))));
    If(r.greaterThan(0.4), () => {
      const sum: N = c.rgb.toVar(), n: N = float(1).toVar(), dir: N = vec2(1, 0).toVar();
      Loop({ start: int(0), end: int(BACK_TAPS), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
        const off: N = sqrt(float(i).add(0.5).div(BACK_TAPS)).mul(r).toVar();
        const q: N = picture.sample(X.add(dir.mul(off).div(s.size)).clamp(0, 1)).toVar();
        // its disc reaches this pixel (something still further off no further than twice this pixel's own); what does not counts as what there is so far
        const reaches: N = smoothstep(off.sub(0.5), off.add(0.5), min(q.a, r.mul(2)));
        sum.addAssign(mix(sum.div(n), q.rgb, reaches));
        n.addAssign(1);
        turn(dir);
      });
      out.assign(sum.div(n));
    }).ElseIf(r.lessThan(-0.5), () => {
      // inside something blurred in front: what shows through its soft edge is the background beside it
      const sum: N = vec4(c.rgb, 1).mul(1e-3).toVar(), dir: N = vec2(1, 0).toVar();
      Loop({ start: int(0), end: int(FILL_TAPS), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
        const off: N = sqrt(float(i).add(0.5).div(FILL_TAPS)).mul(r.negate().mul(1.5));
        const q: N = picture.sample(X.add(dir.mul(off).div(s.size)).clamp(0, 1)).toVar();
        sum.addAssign(vec4(q.rgb, 1).mul(ahead(q.a).oneMinus()));
        turn(dir);
      });
      out.assign(sum.rgb.div(sum.a));
    });
    const over: N = (near.pass as N).sample(X).toVar();
    return vec4(out.mul(over.a.oneMinus()).add(over.rgb), 1);
  })(), 1);
  const result = texture(whole.pass.renderTarget.texture);

  const all = [lit, front, tiles, reach, near, whole];
  // (built in the pipeline's first frame, then drawn only while the lens blurs something)
  let primed = false;
  return {
    // (`plain` first: see `MotionBlurPasses.over`, whose passes it brings with it)
    over: (plain, sampleOnly) =>
      Fn(() => {
        const c: N = vec4(plain).toVar();
        If(s.on.greaterThan(0.5), () => {
          c.assign(((sampleOnly ? result : whole.pass) as N).sample(screenUV));
        });
        return c;
      })(),
    dispose() {
      for (const t of all) t.pass.dispose();
    },
    setResolutionScale(scale) {
      for (const t of all) t.pass.setResolutionScale(scale * t.share);
    },
    update(on) {
      const draw = on || !primed;
      primed = true;
      for (const t of all) t.pass.textureNeedsUpdate = draw;
    },
  };
}
