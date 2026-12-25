import * as THREE from 'three';
import { NodeMaterial, NodeUpdateType, QuadMesh, RendererUtils, TempNode, type NodeBuilder, type NodeFrame, type TextureNode } from 'three/webgpu';
import { Fn, Loop, context, exp, exp2, float, int, ivec2, log2, luminance, mix, select, texture, uniform, uv, vec2, vec4 } from 'three/tsl';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** How a time of day is exposed: the light (log2 of the picture's mean) at which the preset's own exposure holds, and how far from it the camera goes. */
export interface Metering {
  /** log2 of the mean light (`METER`'s, before any exposure) the preset's exposure was set for */
  even: number;
  /** how much of a difference from it is made up for (0 none, 1 all: every picture as light as the next) */
  share: number;
  /** the least and the most of the preset's exposure */
  least: number;
  most: number;
}

/** as the shaders have it (`game.meter`, live for a probe; `read()`: [the factor, the mean light in stops] of the frame before) */
export const METER = { even: uniform(-3), share: uniform(0), bounds: uniform(new THREE.Vector2(0, 0)), read: async (): Promise<number[]> => [1, 0] };

/** how pictures are exposed from now on (with a time of day: `Environment`) */
export function setMetering(m: Metering) {
  METER.even.value = m.even;
  METER.share.value = m.share;
  METER.bounds.value.set(Math.log2(m.least), Math.log2(m.most));
}

/** the tiles the picture is cut into; each reads `TAPS` × `TAPS` places */
const TILES = [32, 18] as const, TAPS = 4;

/**
 * The camera's light meter (12-25): the mean of the picture's light in stops, weighed towards the road before the car, measured
 * on the card from the frame that is being made, and the exposure that follows it in about a second. Before, the picture had one
 * exposure per time of day and, in the town, a guess from the lamps' list: a street in the shade by day was as grey as its sky, and
 * a shopping street by night as light as the passes' brightest pool, where a camera takes the first a stop longer (its sky
 * burns out) and the second shorter (its road stays dark and only the signs are light).
 *
 * One pixel holds the factor (`factor`), for the renderer's life: every pipeline reads it, and what is drawn while nothing is
 * measured (`hold`: a photograph taken at another quality) keeps the last one.
 */
export class ExposureMeter extends TempNode<'float'> {
  static get type() {
    return 'ExposureMeter';
  }
  // (`_` names: three.js walks a node's other properties as parts of the graph)
  private readonly _tiles = target('meter.tiles', ...TILES);
  private readonly _now = target('meter', 1, 1);
  private readonly _then = target('meter.before', 1, 1);
  private readonly _measure = new NodeMaterial();
  private readonly _settle = new NodeMaterial();
  private readonly _lapse = uniform(0);
  private _colour: TextureNode | null = null;
  private _cut = true;
  private _last = 0;
  private _made = false;
  private _drawer: N = null;
  /** nothing is measured: the exposure stays */
  hold = false;

  constructor() {
    super('float');
    (this as N).updateBeforeType = NodeUpdateType.FRAME;
    for (const m of [this._measure, this._settle]) m.depthTest = m.depthWrite = false;
    this._measure.name = 'meter.tiles';
    this._settle.name = 'meter';
  }

  /** what is measured from now on: the scene's light */
  of(colour: TextureNode): this {
    this._colour = colour;
    this._made = false;
    this._measure.needsUpdate = true;
    return this;
  }

  /** the next frame is somewhere else: no time to get used to it */
  cut() {
    this._cut = true;
  }

  setup(builder: NodeBuilder) {
    const b = builder as N;
    b.getNodeProperties(this).colourNode = this._colour;
    if (!this._made) {
      this._made = true;
      this._measure.contextNode = context(b.getSharedContext());
      this._measure.fragmentNode = this._mean();
      this._settle.fragmentNode = this._follow();
      this._settle.needsUpdate = true;
    }
    return (texture(this._now.texture) as N).load(ivec2(0)).r;
  }

  /** a tile's mean light in stops */
  private _mean(): N {
    const colour = this._colour as N;
    return Fn(() => {
      const sum: N = float(0).toVar(), step: N = vec2(1 / (TILES[0] * TAPS), 1 / (TILES[1] * TAPS)), corner: N = uv().sub(step.mul(TAPS / 2 - 0.5)).toVar();
      Loop(TAPS * TAPS, ({ i }: N) => {
        const at: N = corner.add(step.mul(vec2(int(i).mod(TAPS), int(i).div(TAPS))));
        // (a lamp's lens counts as white and no more, the darkest corner as nearly black)
        sum.addAssign(log2(luminance(colour.sample(at).level(0).rgb).max(1 / 512).min(4)));
      });
      return vec4(sum.div(TAPS * TAPS), 0, 0, 1);
    })();
  }

  /** the frame's mean from the tiles', and the exposure on its way to what that asks for */
  private _follow(): N {
    const tiles = texture(this._tiles.texture) as N, before = texture(this._then.texture) as N;
    return Fn(() => {
      const sum: N = float(0).toVar(), weights: N = float(0).toVar();
      Loop(TILES[0] * TILES[1], ({ i }: N) => {
        const at: N = ivec2(int(i).mod(TILES[0]), int(i).div(TILES[0])).toVar();
        // (the sky and the picture's edges count little: what a driver looks at is before him, a little under the middle)
        const p: N = vec2(at).add(0.5).div(vec2(...TILES)).sub(vec2(0.5, 0.58)).div(vec2(0.42, 0.3)).toVar();
        const w: N = exp(p.dot(p).negate()).add(0.06).toVar();
        sum.addAssign(tiles.load(at).r.mul(w));
        weights.addAssign(w);
      });
      const mean: N = sum.div(weights).toVar();
      const aim: N = (METER.even as N).sub(mean).mul(METER.share).clamp(METER.bounds.x, METER.bounds.y).toVar();
      const was: N = log2(before.load(ivec2(0)).r.max(1e-3)).toVar();
      // (closing is quicker than opening, as an eye's)
      const rate: N = select(aim.lessThan(was), this._lapse.mul(2.2), this._lapse.mul(1.3)).negate().exp().oneMinus();
      return vec4(exp2(mix(was, aim, select(this._lapse.lessThan(0), 1, rate))), mean, 0, 1);
    })();
  }

  updateBefore(frame: NodeFrame) {
    if (this.hold || !this._colour) return false;
    const renderer = frame.renderer as N, now = performance.now();
    this._lapse.value = this._cut ? -1 : Math.min(0.1, (now - this._last) / 1000);
    this._cut = false;
    this._last = now;
    state = RendererUtils.resetRendererState(renderer, state);
    for (const [material, to] of [[this._measure, this._tiles], [this._settle, this._now]] as const) {
      renderer.setRenderTarget(to);
      quad.material = material;
      quad.name = material.name;
      quad.render(renderer);
    }
    renderer.setRenderTarget(null);
    renderer.copyTextureToTexture(this._now.texture, this._then.texture);
    RendererUtils.restoreRendererState(renderer, state);
    if (this._drawer !== renderer) (this._drawer = renderer), (METER.read = async () => [...(await renderer.readRenderTargetPixelsAsync(this._now, 0, 0, 1, 1))].slice(0, 2).map((v: number) => THREE.DataUtils.fromHalfFloat(v)));
    return true;
  }

  dispose() {
    super.dispose();
    this._tiles.dispose();
    this._now.dispose();
    this._then.dispose();
    this._measure.dispose();
    this._settle.dispose();
  }
}

const quad = new QuadMesh(undefined as never);
let state: ReturnType<typeof RendererUtils.resetRendererState>;

function target(name: string, w: number, h: number) {
  const t = new THREE.RenderTarget(w, h, { depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  t.texture.name = name;
  return t;
}
