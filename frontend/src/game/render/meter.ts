import * as THREE from 'three';
import { NodeMaterial, NodeUpdateType, QuadMesh, RendererUtils, TempNode, type NodeBuilder, type NodeFrame, type TextureNode } from 'three/webgpu';
import { Fn, Loop, context, cos, exp, exp2, float, int, ivec2, log2, luminance, mix, screenUV, select, sin, texture, toneMappingExposure, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { TONE } from './tone';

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
  /** how early the light half of the picture reaches white (`TONE.open`) */
  open: number;
}

/**
 * as the shaders have it (`game.meter`, live for a probe; `read()`: [the factor, the mean light in stops] of the frame before). `shade`: the
 * white balance where the camera has opened by a stop or more: that is a place in the shade, lit by the blue of the sky, and a camera
 * takes a good part of that blue away (white paint in a street was as blue as (130, 145, 174)). By night it never opens (`METERING`).
 */
export const METER = { even: uniform(-3), share: uniform(0), bounds: uniform(new THREE.Vector2(0, 0)), shade: uniform(new THREE.Vector3(1.05, 1, 0.92)), read: async (): Promise<number[]> => [1, 0] };

/** how pictures are exposed from now on (with a time of day: `Environment`) */
export function setMetering(m: Metering) {
  METER.even.value = m.even;
  METER.share.value = m.share;
  METER.bounds.value.set(Math.log2(m.least), Math.log2(m.most));
  TONE.open.value = m.open;
}

/**
 * How what is bright is held back where it stands (`ExposureMeter.held`; `game.held`, live for a probe): of every stop its surroundings
 * lie over `from` (log2 of the light under the exposure; white paper in the light the picture is exposed for is about 0), `share` is
 * taken away. `like`: how near in light (stops) a surrounding must be to count as the same thing.
 */
export const HELD = { share: uniform(0.45), from: uniform(-0.6), like: uniform(1.3) };

/** the tiles the picture is cut into; each reads `TAPS` × `TAPS` places */
const TILES = [160, 90] as const, TAPS = 4;
/** the tiles are gathered into so many blocks first (one pixel that reads all the tiles by itself took 0.6 ms: its reads go one after another) */
const BLOCKS = [16, 9] as const, ACROSS = TILES[0] / BLOCKS[0] / 2;
/** how far round a pixel its surroundings reach (tiles), and at how many places they are read (with 14 the picture is the same) */
const ROUND = 4.2, PLACES = 7;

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
  private readonly _tiles = target('meter.tiles', ...TILES, THREE.LinearFilter);
  private readonly _blocks = target('meter.blocks', ...BLOCKS);
  private readonly _now = target('meter', 1, 1);
  private readonly _then = target('meter.before', 1, 1);
  private readonly _measure = new NodeMaterial();
  private readonly _gather = new NodeMaterial();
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
    for (const m of [this._measure, this._gather, this._settle]) m.depthTest = m.depthWrite = false;
    this._measure.name = 'meter.tiles';
    this._gather.name = 'meter.blocks';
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
      this._gather.fragmentNode = this._weigh();
      this._settle.fragmentNode = this._follow();
      this._gather.needsUpdate = this._settle.needsUpdate = true;
    }
    return (texture(this._now.texture) as N).load(ivec2(0)).r;
  }

  /** a tile's mean light in stops (and, `y`, with its brightest as they are) */
  private _mean(): N {
    const colour = this._colour as N;
    return Fn(() => {
      const sum: N = vec2(0).toVar(), step: N = vec2(1 / (TILES[0] * TAPS), 1 / (TILES[1] * TAPS)), corner: N = uv().sub(step.mul(TAPS / 2 - 0.5)).toVar();
      Loop(TAPS * TAPS, ({ i }: N) => {
        const at: N = corner.add(step.mul(vec2(int(i).mod(TAPS), int(i).div(TAPS))));
        // (for the exposure a lamp's lens counts as white and no more; the darkest corner as nearly black)
        sum.addAssign(log2(vec2(luminance(colour.sample(at).level(0).rgb).max(1 / 512)).min(vec2(4, 256))));
      });
      return vec4(sum.div(TAPS * TAPS), 0, 1);
    })();
  }

  /** a block's light, weighed by where it stands in the picture (x), and the weights (y) */
  private _weigh(): N {
    const tiles = texture(this._tiles.texture) as N;
    return Fn(() => {
      const sum: N = vec2(0).toVar(), step: N = vec2(2 / TILES[0], 2 / TILES[1]), corner: N = uv().sub(step.mul(ACROSS / 2 - 0.5)).toVar();
      // (between four tiles each: every one counts)
      Loop(ACROSS * ACROSS, ({ i }: N) => {
        const at: N = corner.add(step.mul(vec2(int(i).mod(ACROSS), int(i).div(ACROSS)))).toVar();
        // (the sky and the picture's edges count little: what a driver looks at is before him, a little under the middle)
        const p: N = at.sub(vec2(0.5, 0.58)).div(vec2(0.42, 0.3)).toVar();
        const w: N = exp(p.dot(p).negate()).add(0.06).toVar();
        sum.addAssign(vec2(tiles.sample(at).level(0).r, 1).mul(w));
      });
      return vec4(sum.div(ACROSS * ACROSS), 0, 1);
    })();
  }

  /** the frame's mean from the blocks', and the exposure on its way to what that asks for */
  private _follow(): N {
    const blocks = texture(this._blocks.texture) as N, before = texture(this._then.texture) as N;
    return Fn(() => {
      const sum: N = vec2(0).toVar();
      Loop(BLOCKS[0] * BLOCKS[1], ({ i }: N) => {
        sum.addAssign(blocks.load(ivec2(int(i).mod(BLOCKS[0]), int(i).div(BLOCKS[0]))).xy);
      });
      const mean: N = sum.x.div(sum.y).toVar();
      const aim: N = (METER.even as N).sub(mean).mul(METER.share).clamp(METER.bounds.x, METER.bounds.y).toVar();
      const was: N = log2(before.load(ivec2(0)).r.max(1e-3)).toVar();
      // (closing is quicker than opening, as an eye's)
      const rate: N = select(aim.lessThan(was), this._lapse.mul(2.2), this._lapse.mul(1.3)).negate().exp().oneMinus();
      return vec4(exp2(mix(was, aim, select(this._lapse.lessThan(0), 1, rate))), mean, 0, 1);
    })();
  }

  /** `light` under the metered exposure `metered` and its white balance (`METER.shade`) */
  exposed(light: N, metered: N): N {
    return light.mul(metered).mul(mix(vec3(1), METER.shade, log2((metered as N).max(1)).min(1)));
  }

  /**
   * `lit` (the scene's light under the metered exposure `metered`) with what is bright held back where it stands, as a phone's
   * camera and a printer's hands do it (dodging and burning): a shop's window in a night street is five stops brighter than the
   * pavement before it, and on one curve for the whole picture its shelves, its signs' colours and a dawn's clouds burn out. The
   * light is lowered by the mean of what is alike round a pixel, so what is drawn in a window keeps its own contrast, nothing gets a
   * dark rim, and a lamp alone in the dark still burns out.
   */
  held(lit: N, metered: N): N {
    const tiles = texture(this._tiles.texture) as N;
    return Fn(() => {
      const here: N = log2(luminance(lit.rgb).mul(toneMappingExposure as N).max(1 / 4096)).toVar();
      const by: N = log2(metered.mul(toneMappingExposure as N)).toVar(), where: N = screenUV.toVar();
      const sum: N = float(0).toVar(), weights: N = float(0).toVar();
      Loop({ start: int(0), end: int(PLACES), name: 'heldPlace', type: 'int', condition: '<' } as N, ({ heldPlace }: N) => {
        const i: N = heldPlace;
        const turn: N = float(i).mul(2.39996).toVar();
        const at: N = vec2(cos(turn), sin(turn)).mul(float(i).add(0.5).div(PLACES).sqrt().mul(ROUND)).div(vec2(...TILES));
        const there: N = tiles.sample(where.add(at)).level(0).g.add(by).toVar();
        const off: N = there.sub(here).div(HELD.like).toVar();
        // (nothing alike round it: what is round it counts, and a lamp in the dark stays as it is)
        const w: N = exp(off.mul(off).mul(-0.5)).add(0.015).toVar();
        sum.addAssign(there.mul(w));
        weights.addAssign(w);
      });
      const over: N = sum.div(weights).sub(HELD.from).toVar();
      return vec4(lit.rgb.mul(exp2(over.add(over.mul(over).add(0.25).sqrt()).mul(-0.5).mul(HELD.share))), lit.a);
    })();
  }

  updateBefore(frame: NodeFrame) {
    if (this.hold || !this._colour) return false;
    const renderer = frame.renderer as N, now = performance.now();
    this._lapse.value = this._cut ? -1 : Math.min(0.1, (now - this._last) / 1000);
    this._cut = false;
    this._last = now;
    state = RendererUtils.resetRendererState(renderer, state);
    for (const [material, to] of [[this._measure, this._tiles], [this._gather, this._blocks], [this._settle, this._now]] as const) {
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
    this._blocks.dispose();
    this._now.dispose();
    this._then.dispose();
    this._measure.dispose();
    this._gather.dispose();
    this._settle.dispose();
  }
}

const quad = new QuadMesh(undefined as never);
let state: ReturnType<typeof RendererUtils.resetRendererState>;

function target(name: string, w: number, h: number, filter: THREE.MagnificationTextureFilter = THREE.NearestFilter) {
  const t = new THREE.RenderTarget(w, h, { depthBuffer: false, type: THREE.HalfFloatType, minFilter: filter, magFilter: filter });
  t.texture.name = name;
  return t;
}
