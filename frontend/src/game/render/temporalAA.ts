import * as THREE from 'three';
import { NodeMaterial, NodeUpdateType, QuadMesh, RendererUtils, TempNode, type Node, type NodeBuilder, type NodeFrame, type TextureNode } from 'three/webgpu';
import { Fn, If, OnAfterRenderPipeline, OnBeforeRenderPipeline, context, cos, dot, exp, float, fract, int, ivec2, max, min, mix, outputStruct, passTexture, perspectiveDepthToViewZ, property, select, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4, velocity } from 'three/tsl';
import { steadyProjection } from './sceneUpscale';
import { imaged, imagedAtRest, imagedOnGround } from './temporalTargets';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Anti-aliasing over time for a scene drawn at the picture's own size (quality ultra on WebGPU, and the upscaler's
 * ネイティブ): the camera is moved inside a pixel every frame, and each frame is averaged with the picture gathered
 * so far, brought to where its surfaces are now by the motion vectors. A still picture settles to eight samples a
 * pixel; what SMAA cannot do (it sees one sample a pixel: leaves, nets, wires and far lines crawl and sparkle) is
 * the reason for it.
 *
 * Why not the package's (`sceneUpscale.ts`, which stays for a scene drawn smaller than the picture): at native size
 * it kept half of the fine detail on the move (measured against the same frames drawn at four samples a pixel,
 * oboro at 120 km/h: the detail left is 47–53 %, the error a quarter above SMAA's), because a pixel gathers 24
 * frames however fast the picture moves, each brought over by a resampling that softens it, and with the motion of
 * the nearest of nine neighbours, which on a road is always the pixel below's. Here:
 *  - a pixel takes its own motion, and a neighbour's only at an edge in the depth (a thing's outline moves with it);
 *  - the frames gathered go down with the motion (`TAA.still` → `TAA.move`);
 *  - the resampling is a cubic a little sharper than Catmull-Rom (`TAA.cubic`), which passes detail of four pixels
 *    and more unweakened however often it is applied;
 *  - what softness is left is counted per pixel (how far between the pixels each resampling fell, and how much of
 *    the picture went through it) and taken back by as much sharpening (`sharpened`, limited to the neighbours'
 *    range: no halos).
 * A pixel's history is dropped where something nearer covered it a frame ago, and where what was seen there moved by
 * itself in another way than what is seen now (a foot on the paving, a wheel on the road: hardly nearer than what
 * they uncover); it is held to the colours of its surroundings now, and gives way where the scene says that motion
 * vectors do not describe a pixel (`reactive`: rain, smoke, beams; `temporalTargets.ts`).
 *
 * The gathered picture is kept in a range squeezed to 0 … 1 (`squeezed`), and so is the output texture: read it with
 * `light`. Everything that draws after it works at the picture's size without jitter.
 */
export const TAA = {
  /** frames gathered at rest, and in motion of `fast` pixels a frame and more */
  still: uniform(24),
  move: uniform(6),
  slow: uniform(0.25),
  fast: uniform(6),
  /** how far the history may lie from its surroundings' mean, in their standard deviations */
  clip: uniform(1.1),
  /** how far round a place at rest (m) something that goes by itself makes the frames before count for less */
  stir: uniform(1),
  /** the resampling's sharpness (a cubic's `a`: -0.5 is Catmull-Rom) */
  cubic: uniform(-0.62),
  /** 1: a history is also told by how its surface moved; 0: by its distance alone (for a pair) */
  own: uniform(1),
  /** sharpening (0 … 1) of a picture that was not resampled, and how much more at full softness */
  sharp: uniform(0.2),
  soft: uniform(0.55),
  /** how strongly what is brighter than the picture's white is held back along an outline (`modest`; 0: averaged as light, for a pair) */
  white: uniform(1),
};

/**
 * What the light is multiplied by before it is squeezed (`c / (1 + max c)`). The squeeze keeps the edge of something
 * bright smooth (in plain light one sample of a lamp in eight still burns the pixel out) but takes light from
 * things smaller than a pixel, and with it from their bloom: at 0.1 the sun's glints on a car lost half their halo
 * against SMAA's picture of the same frame, at this value nothing visible (the package's own is 0.01).
 */
const EXPOSURE = 0.02;

/** where round a place at rest something that goes by itself is looked for (shares of `TAA.stir`) */
const AROUND = [0.25, 0.6, 1];

/** the jitter: this many places inside a pixel, in turn (Halton 2, 3) */
const PHASES = 8;
const halton = (i: number, base: number) => {
  let f = 1, r = 0;
  for (; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
  return r;
};
const JITTER = Array.from({ length: PHASES }, (_, i) => new THREE.Vector2(halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5));

const squeezed = (c: N): N => {
  const e = c.mul(EXPOSURE);
  return e.div(max(e.r, max(e.g, e.b)).add(1));
};
/** Read the channels from the original vec3 or vec4. A swizzle of a swizzle fails in Chromium 153's Tint. */
const opened = (c: N): N => c.rgb.div(max(c.r, max(c.g, c.b)).min(0.999).oneMinus().mul(EXPOSURE));

/**
 * The least light a pixel keeps where one of the texels it is worked out from is a light of its own (a lamp's lens, the
 * sun's glint on paint): that of the darkest of them (`least`, `most`: squeezed). A resampling as sharp as this one
 * takes from a pixel what it gives to the next; beside something ten times as bright that is more than the pixel has,
 * and frame after frame it goes black. It comes in between 2 and 5 of light: what the day lights stays under it, and
 * keeps all of its detail. The same beside what is two to four times as light, however dark it all is: in motion every painted line
 * on a night road, white and yellow, had a black hair along both its edges (seen on 12-26 in eight frames running, 0.1 m apart).
 */
const besideLight = (least: N, most: N): N => {
  const top: N = max(most.r, max(most.g, most.b)).toVar(), under: N = max(least.r, max(least.g, least.b)).max(1e-5);
  return least.mul(max(smoothstep(0.04, 0.09, top), smoothstep(1.8, 4, top.div(under)).mul(0.9)));
};

/**
 * What a sample counts for beside others where something bright meets something dark: less, the more it outshines the picture's white. In plain light
 * a dark pole before a lit window has no smooth edge (a pixel a fifth of which is window is still burnt out: on 12-26 every such edge stood as a stair in
 * motion, and a gap thinner than a pixel as a row of white dots). Weighed so, half a pixel of window is a half-tone. Only along the outline of a thing or
 * of a bright area (`rim` in `_gather`): a lamp or a glint of a pixel or two keeps its light and its bloom.
 */
const modest = (c: N): N => {
  const top: N = max(c.r, max(c.g, c.b)).min(0.999);
  return top.oneMinus().div(top.mul(TAA.white.div(EXPOSURE)).add(top.oneMinus()));
};

const toYCoCg = (c: N): N => vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25)));
const fromYCoCg = (c: N): N => vec3(c.x.add(c.y).sub(c.z), c.x.add(c.z), c.x.sub(c.y).sub(c.z));

const quad = new QuadMesh(undefined as never);
let rendererState: ReturnType<typeof RendererUtils.resetRendererState>;

export class TemporalAA extends TempNode<'vec4'> {
  static get type() {
    return 'TemporalAA';
  }

  // (`_` names: three.js walks a node's other properties as parts of the graph; the inputs are given to it in `setup`)
  private readonly _resolve = target('taa', 'taa.surface');
  private readonly _history = target('taa.history', 'taa.history.surface');
  private readonly _material = new NodeMaterial();
  private readonly _jitter = uniform(new THREE.Vector2());
  /** how far a point of this frame's view (x right, y up, −z ahead, 1) was from the camera a frame ago, if it stands still */
  private readonly _before = uniform(new THREE.Vector4());
  private readonly _range = uniform(new THREE.Vector2());
  private readonly _half = uniform(new THREE.Vector2());
  /** … and where in that frame's picture it stood (clip space), if it stands still */
  private readonly _back = uniform(new THREE.Matrix4());
  /** the projection's middle (its third column, without the jitter) */
  private readonly _middle = uniform(new THREE.Vector2());
  /** 0: this frame starts the picture anew */
  private readonly _kept = uniform(0);
  private readonly _view = new THREE.Matrix4();
  private readonly _lens = new THREE.Matrix4();
  private readonly _output: TextureNode;
  private _frame = 0;
  private _reset = true;
  private _jittered = false;
  /** the projection's two entries the jitter moves, as they were */
  private readonly _centre = new THREE.Vector2();

  constructor(private readonly _colour: TextureNode, private readonly _depth: TextureNode, private readonly _motion: TextureNode, private readonly _reactive: TextureNode, private readonly _camera: THREE.PerspectiveCamera) {
    super('vec4');
    (this as unknown as { updateBeforeType: string }).updateBeforeType = NodeUpdateType.FRAME;
    velocity.setProjectionMatrix(steadyProjection);
    this._output = passTexture(this as never, this._resolve.textures[0]) as unknown as TextureNode;
    this._material.name = 'taa';
    this._material.depthTest = false;
    this._material.depthWrite = false;
  }

  /** the gathered picture as a texture (squeezed; `light` reads it), for passes that read it at places of their own */
  get picture(): THREE.Texture {
    return this._resolve.textures[0];
  }

  /** the scene's light at `at` (uv) of the gathered picture, `from` a texture node on `picture` */
  light(from: N, at: N): Node<'vec3'> {
    return opened(from.sample(at)) as Node<'vec3'>;
  }

  /** the picture starts anew with the next frame (a cut, a jump of the camera) */
  resetHistory() {
    this._reset = true;
  }

  private _shift(size: THREE.Vector2) {
    const j = JITTER[this._frame % PHASES], m = this._camera.projectionMatrix.elements;
    this._centre.set(m[8], m[9]);
    m[8] += (2 * j.x) / size.x;
    m[9] -= (2 * j.y) / size.y;
    this._camera.projectionMatrixInverse.copy(this._camera.projectionMatrix).invert();
    this._jitter.value.copy(j);
    this._jittered = true;
  }

  private _unshift() {
    if (!this._jittered) return;
    this._jittered = false;
    const m = this._camera.projectionMatrix.elements;
    m[8] = this._centre.x;
    m[9] = this._centre.y;
    this._camera.projectionMatrixInverse.copy(this._camera.projectionMatrix).invert();
    this._frame++;
  }

  setup(builder: NodeBuilder) {
    const b = builder as N, props = b.getNodeProperties(this) as Record<string, unknown>;
    props.colourNode = this._colour;
    props.depthNode = this._depth;
    props.motionNode = this._motion;
    props.reactiveNode = this._reactive;
    const state = b.context.renderPipelineState as { viewOffsetOwner?: unknown } | undefined;
    if (state && !state.viewOffsetOwner) {
      state.viewOffsetOwner = this;
      OnBeforeRenderPipeline(() => {
        const t = this._colour.value as THREE.Texture & { width: number; height: number };
        if (t.width > 1) this._shift(size.set(t.width, t.height));
      });
      OnAfterRenderPipeline(() => this._unshift());
    }
    const colour = property('vec4'), surface = property('vec4');
    this._material.contextNode = context(b.getSharedContext());
    this._material.colorNode = this._gather(colour, surface);
    this._material.outputNode = outputStruct(colour, surface) as never;
    return this._sharpened() as never;
  }

  /** the light of a texel of this frame, as it is averaged */
  private _light(p: N): N {
    const c: N = squeezed((this._colour as N).load(p).rgb.max(0).min(6e4)).toVar();
    return max(c.r, max(c.g, c.b));
  }

  /** one frame gathered into the picture: `colour` (squeezed, the frames gathered so far in a), `surface` (distance, softness, how far it went by itself in pixels) */
  private _gather(colour: N, surface: N): N {
    const history = texture(this._history.textures[0]) as N, before = texture(this._history.textures[1]) as N;
    const distanceAt = (p: N): N => perspectiveDepthToViewZ((this._depth as N).load(p).r, this._range.x, this._range.y).negate();
    return Fn(() => {
      const px: N = ivec2((this._colour as N).size(int(0))), full: N = vec2(px), at: N = uv();
      const p: N = ivec2(at.mul(full)).toVar();
      // the surroundings now: their mean and spread, a soft reading of the pixel itself, and the nearest surface
      const own: N = distanceAt(p).toVar();
      const near: N = own.toVar(), nearAt: N = p.toVar(), back: N = own.toVar();
      const self: N = (this._motion as N).load(p).toVar(), image: N = imaged(self).toVar();
      const clearest: N = this._light(p).mul(1.2).add(1e-4).toVar();
      const centre: N = vec3(0).toVar(), sum: N = vec3(0).toVar(), square: N = vec3(0).toVar();
      const soft: N = vec3(0).toVar(), weights: N = float(0).toVar(), calm: N = vec3(0).toVar(), calmed: N = float(0).toVar(), bright: N = float(0).toVar();
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        const q: N = p.add(ivec2(x, y)).clamp(ivec2(0), px.sub(1)).toVar();
        // (a NaN of a material must not stay in the picture: `max` first)
        const c: N = squeezed((this._colour as N).load(q).rgb.max(0).min(6e4)).toVar();
        const w: N = exp(dot(vec2(x, y).add(this._jitter), vec2(x, y).add(this._jitter)).mul(-2.29)).toVar();
        soft.addAssign(c.mul(w));
        weights.addAssign(w);
        const m: N = modest(c).toVar();
        calm.addAssign(c.mul(w).mul(m));
        calmed.addAssign(w.mul(m));
        bright.addAssign(smoothstep(0.6, 0.4, m));
        const o: N = toYCoCg(c).toVar();
        sum.addAssign(o);
        square.addAssign(o.mul(o));
        if (!x && !y) centre.assign(c);
        else {
          const d: N = distanceAt(q).toVar();
          If(d.lessThan(near), () => {
            near.assign(d);
            nearAt.assign(q);
          });
          back.assign(max(back, d));
          // (a frame, a joint or a lamp in a surface that shows an image, or a room behind a pane, lies before that image: its outline goes with it)
          const m: N = (this._motion as N).load(q).toVar(), other: N = imaged(m).toVar();
          If(image.notEqual(other).and(d.sub(own).abs().lessThan(own.mul(0.03))), () => {
            // (on a wet road neither lies before the other: the lighter one is what is seen there. Each pixel along the upper edge of a wall in the
            // water went with the asphalt in one frame and with the wall in the next: a row of dots along it at 90 km/h)
            If(imagedOnGround(m).or(imagedOnGround(self)), () => {
              const top: N = max(c.r, max(c.g, c.b)).toVar();
              If(top.greaterThan(clearest), () => {
                clearest.assign(top);
                self.assign(m);
              });
            }).ElseIf(image, () => {
              self.assign(m);
            });
          });
        }
      }
      // the motion of the pixel's own surface; along an outline, of the thing in front
      const edge: N = near.lessThan(own.mul(0.94)), seen: N = select(edge, nearAt, p).toVar();
      const ahead: N = select(edge, (this._motion as N).load(seen), self).toVar(), motion: N = ahead.xy.toVar();
      // (and that of a place at rest there, whatever the camera does)
      const spot: N = vec2(seen).add(0.5).add(this._jitter).div(full).mul(2).sub(1).mul(vec2(1, -1)).toVar(), far: N = select(edge, near, own).toVar();
      const then0: N = (this._back as N).mul(vec4(vec3(spot.add(this._middle).mul(this._half), -1).mul(far), 1)).toVar();
      const rest: N = spot.sub(then0.xy.div(then0.w)).toVar(), went: N = motion.sub(rest).mul(full).mul(0.5).toVar();
      // (and so does the outline of the thing itself: one at rest in the world goes as that does; the shown vehicle stands still in the picture. A dark lip
      // before the bonnet was a dashed line in motion. What such a surface did by itself is said the same way inside it and along its outline, whatever its
      // image does: said in two ways, a row of pixels that is outline in one frame and not in the next lost its history each time, a dashed edge again)
      If(imaged(ahead), () => {
        const outline: N = back.greaterThan(near.mul(1.06)).toVar();
        If(imagedAtRest(ahead), () => {
          motion.assign(select(outline, rest, motion));
          went.assign(vec2(0));
        }).ElseIf((before.load(p).x as N).sub(near).abs().lessThan(near.mul(0.03)), () => {
          motion.assign(select(outline, vec2(0), motion));
          went.assign(rest.mul(full).mul(-0.5));
        });
      });
      const from: N = at.sub(motion.mul(vec2(0.5, -0.5))).toVar();
      const moved: N = from.sub(at).mul(full).length().toVar();
      const inside: N = from.greaterThan(0).all().and(from.lessThan(1).all());

      // ---- the history there: a cubic through 4 × 4 texels by five bilinear readings (the corners left out)
      const s: N = from.mul(full).toVar(), base: N = s.sub(0.5).floor().add(0.5).toVar(), f: N = s.sub(base).toVar();
      const a: N = TAA.cubic;
      const cubic0: N = a.mul(f).mul(f.sub(1).pow2()).toVar();
      const cubic3: N = a.mul(f).mul(f).mul(f.oneMinus()).toVar();
      const cubic2: N = f.mul(f).mul(a.mul(2).add(3)).sub(f.mul(f).mul(f).mul(a.add(2))).sub(a.mul(f)).toVar();
      const cubic1: N = cubic0.add(cubic2).add(cubic3).oneMinus().toVar();
      const mid: N = cubic1.add(cubic2).toVar();
      const uv0: N = base.sub(1).div(full), uv3: N = base.add(2).div(full), uvM: N = base.add(cubic2.div(mid)).div(full);
      const cross: N[] = [[uv0.x, uvM.y, cubic0.x.mul(mid.y)], [uvM.x, uv0.y, mid.x.mul(cubic0.y)], [uvM.x, uvM.y, mid.x.mul(mid.y)], [uv3.x, uvM.y, cubic3.x.mul(mid.y)], [uvM.x, uv3.y, mid.x.mul(cubic3.y)]];
      const past: N = vec3(0).toVar(), pastWeight: N = float(0).toVar(), least: N = vec3(1).toVar(), most5: N = vec3(0).toVar();
      for (const [x, y, w] of cross) {
        const weight: N = (w as N).toVar(), tap: N = history.sample(vec2(x, y)).level(0).rgb.toVar();
        past.addAssign(tap.mul(weight));
        pastWeight.addAssign(weight);
        least.assign(min(least, tap));
        most5.assign(max(most5, tap));
      }
      past.assign(max(past.div(pastWeight), besideLight(least, most5)));
      const age: N = history.sample(from).level(0).a.toVar(), was: N = before.sample(from).level(0).toVar();

      // ---- what of it holds
      // (a thing that stood in front of this place a frame ago: nearer than the surface can have been, whether it
      // stands still in the world or goes along with the camera)
      const P: N = vec4(at.x.mul(2).sub(1).mul(this._half.x), at.y.mul(2).oneMinus().mul(this._half.y), -1, 0).mul(near).add(vec4(0, 0, 0, 1));
      const then: N = min(near, dot(this._before, P)).max(1e-3);
      const covered: N = smoothstep(0.06, 0.16, then.sub(was.x).div(then));
      // (a thing that lay on it or close before it: what is seen now went by itself so far, what was seen there then so
      // far. An outline has a share of both)
      const apart: N = went.sub(was.zw).length().toVar();
      const other: N = smoothstep(0.5, 1.5, apart).mul(smoothstep(0.35, 0.75, apart.div(max(went.length(), was.zw.length()).max(1e-3)))).mul(TAA.own);
      const reactive: N = (this._reactive as N).load(p).r.saturate().mul(0.9).toVar();
      const frames: N = age.mul(TAA.still).mul(covered.oneMinus()).mul(other.oneMinus()).mul(reactive.oneMinus()).mul(select(inside, this._kept, 0)).toVar();
      const speed: N = smoothstep(TAA.slow, TAA.fast, moved);
      // (what goes by itself close by takes its shade with it: beside a walker or a car the frames before are soon wrong, though this place is at rest.
      // The shade under a shoe stayed on the paving behind every step for a third of a second. For a camera at rest; in motion the frames are few anyway)
      const stirred: N = float(0).toVar();
      If(moved.lessThan(0.5).and(went.length().lessThan(0.5)), () => {
        const reach: N = full.y.div(this._half.y.mul(near).mul(2)).mul(TAA.stir).clamp(8, 200).toVar();
        const turn: N = fract(dot(vec2(p), vec2(0.7549, 0.5698))).add(this._jitter.x).mul(Math.PI / 4).toVar(), c: N = cos(turn).toVar(), d: N = sin(turn).toVar();
        for (let i = 0; i < 8; i++) {
          const x = Math.cos((i * Math.PI) / 4) * AROUND[i % 3], y = Math.sin((i * Math.PI) / 4) * AROUND[i % 3];
          const q: N = p.add(ivec2((vec2(c.mul(x).sub(d.mul(y)), d.mul(x).add(c.mul(y))) as N).mul(reach) as N)).clamp(ivec2(0), px.sub(1));
          stirred.assign(max(stirred, smoothstep(0.4, 1.2, (this._motion as N).load(q).xy.mul(full).mul(0.5).length())));
        }
      });
      const most: N = mix(mix(TAA.still, TAA.move, speed), TAA.move, stirred).toVar();
      const plain: N = mix(max(frames.add(1).reciprocal(), most.reciprocal()), 1, reactive).toVar();
      // (an outline of a thing, or of a bright area three texels of these nine and more: samples weighed by how they will look)
      const rim: N = max(select(edge, 1, 0), smoothstep(2, 4, bright)).toVar();
      // the history held to the surroundings' colours (at rest, once settled, the hold is loosened: each jittered
      // frame shows other samples of a fine pattern, and would pull a settled picture about)
      const mean: N = sum.div(9).toVar(), spread: N = square.div(9).sub(mean.mul(mean)).max(0).sqrt().toVar();
      const settled: N = smoothstep(0.05, 0.5, moved).oneMinus().mul(frames.div(TAA.still).saturate()).mul(stirred.oneMinus());
      const off: N = toYCoCg(past).sub(mean).toVar();
      // (but not where, close by, the picture has plainly become another one than these surroundings. Farther off that is a wire that this frame's
      // samples have missed)
      const amiss: N = max(off.x.abs().sub(spread.x.mul(3)), 0).div(max(max(mean.x, mean.x.add(off.x)), 1e-5));
      const loose: N = settled.mul(8).mul(smoothstep(0.1, 0.25, amiss).mul(smoothstep(14, 8, near)).oneMinus());
      const box: N = spread.mul(TAA.clip.mul(loose.add(1))).add(1e-5).toVar();
      const out: N = off.abs().div(box);
      const held: N = fromYCoCg(mean.add(off.div(max(out.x, max(out.y, out.z)).max(1)))).toVar();
      // (a pixel without a history shows its surroundings' soft average, not the raw sample)
      const now: N = mix(mix(soft.div(weights), calm.div(calmed.max(1e-6)), rim), centre, smoothstep(0, 3, frames)).toVar();
      const nowIs: N = plain.mul(modest(now)).toVar(), wasIs: N = plain.oneMinus().mul(modest(held)).toVar();
      const share: N = mix(plain, nowIs.div(nowIs.add(wasIs).max(1e-6)), rim).toVar();
      const result: N = mix(held, now, share).max(0).toVar();
      colour.assign(vec4(result, frames.add(1).min(most).div(TAA.still)));

      // ---- how soft it has become: a resampling half-way between two pixels softens most, one on a pixel not at all
      const h: N = fract(s.sub(0.5)), blur: N = dot(h.mul(h.oneMinus()), vec2(2)).toVar();
      surface.assign(vec4(near, was.y.mul(select(frames.greaterThan(0), 1, 0)).add(blur).mul(share.oneMinus()), went));
      return vec4(0);
    })();
  }

  /** the picture at the pixel being drawn, its softness taken back (AMD's RCAS: sharpens as far as the neighbours' range allows), as light */
  private _sharpened(): N {
    const picture = this._output as N, surface = texture(this._resolve.textures[1]) as N;
    return Fn(() => {
      const px: N = ivec2(picture.size(int(0))), p: N = ivec2(uv().mul(vec2(px))).toVar();
      const at = (x: number, y: number): N => picture.load(p.add(ivec2(x, y)).clamp(ivec2(0), px.sub(1))).rgb.toVar();
      const c = at(0, 0), n = at(0, -1), s = at(0, 1), e = at(1, 0), w = at(-1, 0);
      const low: N = min(min(n, s), min(e, w)), high: N = max(max(n, s), max(e, w));
      const down: N = low.div(high.mul(4).add(1e-5)).negate(), up: N = high.oneMinus().div(low.mul(4).sub(4));
      const lobe: N = max(down, up);
      const amount: N = TAA.sharp.add(TAA.soft.mul(surface.load(p).g.mul(0.5).saturate())).saturate();
      const l: N = max(-0.1875, max(lobe.r, max(lobe.g, lobe.b)).min(0)).mul(amount).toVar();
      return vec4(opened(max(n.add(s).add(e).add(w).mul(l).add(c).div(l.mul(4).add(1)), besideLight(min(low, c), high))), 1);
    })();
  }

  updateBefore(frame: NodeFrame) {
    const renderer = frame.renderer as unknown as THREE.WebGLRenderer & { initRenderTarget(t: THREE.RenderTarget): void; copyTextureToTexture(a: THREE.Texture, b: THREE.Texture): void };
    const input = this._colour.value as THREE.Texture & { width: number; height: number };
    const cam = this._camera, m = cam.projectionMatrix.elements;
    this._range.value.set(cam.near, cam.far);
    this._half.value.set(1 / m[0], 1 / m[5]);
    this._middle.value.set(steadyProjection.elements[8], steadyProjection.elements[9]);
    // (this frame's view into the last one's: the third row, the distance)
    matrix.multiplyMatrices(this._view, cam.matrixWorld);
    this._before.value.set(-matrix.elements[2], -matrix.elements[6], -matrix.elements[10], -matrix.elements[14]);
    this._back.value.multiplyMatrices(this._lens, matrix);
    this._view.copy(cam.matrixWorldInverse);
    this._lens.copy(steadyProjection);
    rendererState = RendererUtils.resetRendererState(renderer as never, rendererState);
    if (this._resolve.width !== input.width || this._resolve.height !== input.height) {
      this._resolve.setSize(input.width, input.height);
      this._history.setSize(input.width, input.height);
      renderer.initRenderTarget(this._history);
      this._reset = true;
    }
    this._kept.value = this._reset ? 0 : 1;
    this._reset = false;
    renderer.setRenderTarget(this._resolve as never);
    quad.material = this._material;
    quad.name = 'taa';
    quad.render(renderer as never);
    renderer.setRenderTarget(null);
    renderer.copyTextureToTexture(this._resolve.textures[0], this._history.textures[0]);
    renderer.copyTextureToTexture(this._resolve.textures[1], this._history.textures[1]);
    RendererUtils.restoreRendererState(renderer as never, rendererState);
    return true;
  }

  dispose() {
    velocity.setProjectionMatrix(null);
    super.dispose();
    this._resolve.dispose();
    this._history.dispose();
    this._material.dispose();
  }
}

const size = new THREE.Vector2(), matrix = new THREE.Matrix4();

/** the gathered picture and, next to it, what it was gathered on */
function target(name: string, surface: string) {
  const t = new THREE.RenderTarget(1, 1, { depthBuffer: false, type: THREE.HalfFloatType, count: 2 });
  t.textures[0].name = name;
  t.textures[1].name = surface;
  return t;
}
