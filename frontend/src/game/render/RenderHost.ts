import * as THREE from 'three';
import { RenderPipeline, RTTNode, TextureNode, WebGPURenderer, type Node, type NodeBuilder } from 'three/webgpu';
import { Fn, convertToTexture, float, luminance, pass, rtt, screenUV, smoothstep, texture, uniform, vec4 } from 'three/tsl';
import { temporalFormats, temporalTargets } from './temporalTargets';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fsr1 } from 'three/addons/tsl/display/FSR1Node.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { TAA, TemporalAA } from './temporalAA';
import { ambientOcclusion, occlusionStrength, spared } from './ambientOcclusion';
import { scaledTexture } from './screenSpace';
import { BLOOM, finish, overThreshold, vignetted } from './lens';
import { ExposureMeter } from './meter';
import { nearLight, nextNear } from './nearLight';
import { developed } from './tone';
import { graded } from './grade';
import { beamCones, updateVolume, volume, volumetricLights } from './volumetricLights';
import { beforeDrawing, prepareBindings, compileAtPassDepth, compileHeldScene, countBuffers, fixInterleavedDispose, keepShaders, shareShadowShaders, steadyAsyncBuilds, withoutMetal } from './threeFixes';
import { shadowProxies, watchShadowPasses, type ShadowPass } from './shadowCompile';
import { ErrorBurst, wholeAdapter } from './backendChoice';
import { gpuRoom, limitsFor, roomOf } from './gpuRoom';
import { refreshOwn } from './ownRefresh';
import { oneBufferPerTable } from './tableBuffer';
import { Upscaler } from '@pmndrs/upscaler';
import { SceneUpscaler, biasSceneTextures, sceneTextureBias, steadyProjection } from './sceneUpscale';
import { DynamicResolution, scenePlan, type DrawingRule, type ScenePlan, type SceneRule } from './drawingRatio';
import { motionBlur, motionFrame, type MotionBlurPasses } from './motionBlur';
import { depthOfField, focusFrame, type FocusPasses } from './depthOfField';
import { nextGrain } from './grain';
import { runBeforeScene } from './beforeScene';
import { captureProbe, probeOnWater, probePace, probing } from './reflectionProbe';
import { REFLECTION_LAYER } from './viewLayers';
import { RELEASED } from '../release';

/** The renderer every engine module draws with (WebGPU, or its WebGL 2 backend where the browser has no WebGPU). */
export type GameRenderer = WebGPURenderer;

/**
 * SMAA reads its input in two materials, for edges and for blending. In three
 * r186 RTTNode.setup replaces the same quad's material context and invalidates
 * its shader on each read. The second reader thus rebuilt the entire composite,
 * including occlusion, volume and the blur, on the next frame. Each pipeline owns
 * one immutable composite, shared only by these two readers in the same context.
 * Both still register the texture and its per-frame update with their own builder.
 */
class SmaaInput extends RTTNode {
  private prepared = false;

  override setup(builder: NodeBuilder) {
    if (this.prepared) return TextureNode.prototype.setup.call(this, builder);
    const result = super.setup(builder);
    this.prepared = true;
    return result;
  }
}

export interface RenderOptions extends SceneRule {
  shadows: boolean;
  bloom: boolean;
  smaa: boolean;
  /** chromatic aberration and film grain */
  extraFx: boolean;
  /** ambient occlusion: creases, the underside of cars, where things meet the ground */
  ao: boolean;
  /** the lights' glow in the haze */
  volumetric: boolean;
  /** anti-aliasing over time where the scene is drawn at the output's size (WebGPU; `render/temporalAA.ts`), instead of SMAA */
  taa: boolean;
  /** the surroundings' cube (`render/reflectionProbe.ts`) in the post passes that mirror something */
  probe?: boolean;
  /** the garage's, the title's and the replay's lens: what lies before and behind the subject goes soft (`render/depthOfField.ts`) */
  focus?: boolean;
  /**
   * The scene drawn at `renderScale` of the output and brought up to it: over time from jittered frames (WebGPU:
   * FSR 3's upscaler from `@pmndrs/upscaler`, which is also the anti-aliasing; `render/sceneUpscale.ts`) or within
   * the frame (the WebGL 2 backend: three.js' `FSR1Node`). Off, the scene is still drawn smaller, and brought up
   * the same way, where the output has more pixels than a scene may have (`SCENE_PIXELS`, `drawingRatio.ts`).
   */
  upscale: boolean;
  /** the scene's resolution as a fraction of the output's, per axis (FSR's modes: 1 / 1.5, 1 / 1.7, 1 / 2 …; 1 = temporal anti-aliasing only) */
  renderScale: number;
  /** sharpening after the upscale (RCAS on both backends), 0 (none) … 1 */
  sharpness: number;
}

/** three.js' FSR 1 takes RCAS' strength in stops of attenuation: 0 = the most it does, 2 = next to none (the package's FSR 3 takes 0 … 1 and maps it the same way) */
const rcasStops = (sharpness: number) => 2 * (1 - Math.min(1, Math.max(0, sharpness)));

/**
 * The ambient occlusion (`ambientOcclusion`, at half the output's size) and above which light (linear) a pixel is
 * left alone: the occlusion is laid over the finished picture, and a lamp or a lit pool of road is not ambient light.
 * `strength`: live (`game.occlusion`).
 */
const AO = { scale: 0.5, radius: 1.4, maxScreen: 0.25, samples: 8, strength: occlusionStrength, keepAbove: [1.2, 3.5] as const };

/** `colour` darkened by the ambient occlusion's `shade` (0 … 1) where it is not lit brightly (`AO.keepAbove`) */
const occluded = Fn(([colour, shade]: [Node<'vec4'>, Node<'float'>]) => {
  const c = vec4(colour).toVar();
  const lit = smoothstep(AO.keepAbove[0], AO.keepAbove[1], luminance(c.rgb));
  return vec4(c.rgb.mul(shade.add(lit).min(1)), c.a);
});

/**
 * The scene's textures under `TemporalAA`, in mip levels: the jittered frames bring a pixel several samples of a
 * texture, so it can be read finer than one sample a pixel allows.
 */
const TAA_TEXTURE_BIAS = -0.5;

/** the size of the lights' glow in the haze (`volumetricLights`), as a fraction of the output's per axis */
const VOLUME_SCALE = 0.4;
/** … with a reflection probe, where that pass also has the car's own image in a wet road */
const VOLUME_SCALE_FULL = 0.5;

/** an effect of three.js' that draws at the output's size, drawn at `scale()` of it */
function sized<T extends { setSize(w: number, h: number): void }>(node: T, scale: () => number): T {
  const set = node.setSize.bind(node);
  node.setSize = (w, h) => set(Math.max(1, Math.floor(w * scale())), Math.max(1, Math.floor(h * scale())));
  return node;
}

/** which backend the renderer ended up with */
export type RenderBackend = 'webgpu' | 'webgl2';

/** what `RenderHost.create`'s `onTrouble` reports */
export type RenderTrouble = 'lost' | 'errors' | 'memory';

/** compiles side by side while the picture is held (`RenderHost.lanes`) */
const COMPILE_LANES = 6;
/** what stops a compile whose object is no longer wanted (`precompile`'s `stale`) */
const STALE = Symbol('stale compile');
/** ms of texture uploads in the time after a frame (`RenderHost.upload`; one 2048 px texture takes 3–20 ms by itself) */
const UPLOAD_SHARE = 4;

/**
 * Owns the canvas' renderer, the scene, the camera and the post-processing chain, and drives the frame loop:
 * `frame(dt)` (the game's update) then the render. Post-processing: scene (HDR) → (gathered over time:
 * `temporalAA.ts`, or the temporal upscaler; `drawingRatio.ts` `scenePlan` says which) → ambient occlusion, the lights' glow in the haze → (the title's and the replay's motion blur, `render/motionBlur.ts`; their and the garage's depth of field, `render/depthOfField.ts`) →
 * bloom, the lens's vignette → tone mapping (AgX), output colour space and the grade → (without either: SMAA, → FSR 1) → the lens's
 * lateral colour and grain, the dither (`render/lens.ts`).
 */
export class RenderHost {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.25, 16000);
  private pipeline!: RenderPipeline;
  private readonly passes: { dispose(): void }[] = [];
  private pendingOptions: RenderOptions | null = null;
  private closed = false;
  private scenePass!: ReturnType<typeof pass>;
  private upscaler: SceneUpscaler | null = null;
  private taa: TemporalAA | null = null;
  /**
   * The scene pass' outputs where frames are gathered: one node for the renderer's life. three.js keys every shader by
   * it (a render context per node): with a new one per pipeline each change between `taa` and `upscale` (the upscaler
   * switched, a window taken over 1920 × 1080 pixels to full screen and back) built all shaders of the scene again in
   * one frame, and kept those of before.
   */
  private targets: ReturnType<typeof temporalTargets> | null = null;
  /** the camera's light meter (one for the renderer's life: what is drawn while nothing is measured keeps the last exposure) */
  readonly meter = new ExposureMeter();
  /** told of a cut (`motionFrame`): whatever goes by the frames before begins anew */
  private readonly cuts = {
    resetHistory: () => {
      (this.upscaler?.upscaler ?? this.taa)?.resetHistory();
      this.meter.cut();
    },
  };
  private plan: ScenePlan = { mode: 'frame', scale: 1, limit: 1 };
  /** the passes whose size goes with the plan's, each with its own share of it */
  private readonly scaledPasses: { node: { setResolutionScale(scale: number): unknown }; share: number; of: 'scale' | 'limit' }[] = [];
  /** the motion blur's passes (with the lens: quality medium and up), drawn only while the blur is on */
  private motion: MotionBlurPasses | null = null;
  /** the depth of field's passes, drawn only while the camera has a subject and its lens blurs something */
  private focus: FocusPasses | null = null;
  /** the temporal upscaler's picture as a texture the motion blur reads (made when the blur's pass is built) */
  private upscaled: TextureNode | null = null;
  /** `?gputime`: the passes' GPU times are asked for (tools/perf-pass.cjs) */
  private timed = false;
  private observer: ResizeObserver | null = null;
  private last = 0;
  private width = 0;
  private height = 0;
  private readonly dynamic = new DynamicResolution();
  private options: RenderOptions;
  private readonly sharpness = uniform(0);
  /** a `precompile` is running (see there) */
  private compiling = false;
  /** textures are being uploaded to the GPU ahead of a compile (`upload`) */
  private uploading = false;
  /** … and nothing is drawn meanwhile (behind the loading screen: the compile is then not paced by the frames) */
  private holding = false;
  /** One frame sets up the post passes and discovers the scene pass' actual depth. The
   * rest of the loading screen is DOM. Drawing its empty scene kept compiling effects
   * with a partial light rig and the wrong fog, just before compiling them for real. */
  private startup: 'prime' | 'wait' | 'ready' = 'prime';
  private compileQueue: Promise<void> = Promise.resolve();
  /** runs the start of a compile so that it builds for the scene pass, or a shadow map (`compileAtPassDepth`) */
  private forPass: <T>(start: () => T, target?: THREE.RenderTarget | null) => T = (start) => start();
  /** the shadow maps as the frames draw them, by shadow camera (`shadowCompile.ts`) */
  private shadowPasses = new Map<THREE.Camera, ShadowPass>();
  /** the shadow map a compile is building for (`aim`), else the scene pass */
  private aimed: ShadowPass | null = null;
  /** called once after the next frame that was drawn (see `precompile`) */
  private drawn: (() => void) | null = null;
  private renderThrew: ((err: unknown) => void) | null = null;

  private constructor(readonly renderer: GameRenderer, readonly canvas: HTMLCanvasElement, options: RenderOptions) {
    this.options = options;
    this.sharpness.value = rcasStops(options.sharpness);
  }

  /**
   * Creates the renderer on `canvas` (sized by its parent element): WebGPU, or the WebGL 2 backend when `forceWebGL`
   * or when the machine has not all of WebGPU (or gives no device: three.js then takes its fallback by itself). Rejects
   * when the renderer could not be built: on WebGPU the caller tries again with `forceWebGL` on a new canvas (one that has given a
   * `webgpu` context gives no `webgl2` one). `onTrouble`: the running renderer stopped being usable
   * (`render/backendChoice.ts` decides what follows): the device or context is lost (nothing is drawn any more), or
   * the WebGPU device reports errors in a burst, or that it is out of memory.
   */
  static async create(canvas: HTMLCanvasElement, options: RenderOptions, forceWebGL = false, onTrouble?: (kind: RenderTrouble, message: string) => void) {
    // (`?gputime`: the passes' GPU times, for tools/perf-pass.cjs)
    const timed = new URLSearchParams(location.search).has('gputime');
    const adapter = forceWebGL ? null : await wholeAdapter();
    // (before any material is made: what may bind more than the promised sixteen textures asks there)
    Object.assign(gpuRoom, roomOf(adapter?.limits));
    const renderer = new WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, forceWebGL: !adapter, requiredLimits: limitsFor(gpuRoom), trackTimestamp: timed });
    try {
      await renderer.init();
      fixInterleavedDispose(renderer);
      keepShaders(renderer);
      prepareBindings(renderer);
      oneBufferPerTable(renderer);
      shareShadowShaders(renderer);
      steadyAsyncBuilds();
      countBuffers();
      withoutMetal();
      // (`game.renderer.ownRefresh.on = false`: three.js' own way, for a pair)
      Object.assign(renderer, { ownRefresh: refreshOwn(renderer) });
      const host = new RenderHost(renderer, canvas, options);
      host.timed = timed;
      // (the upscaler's compute passes are not three.js': the tool reads their times from the package's own object,
      // `gpuTimings`; its `settings` and debug views are there for probes as well)
      if (timed) Object.assign(globalThis, { __host: host, __upscaler: () => host.upscaler?.upscaler ?? null, __textureBias: sceneTextureBias, __taa: TAA });
      host.forPass = compileAtPassDepth(renderer, () => host.scenePass?.renderTarget ?? null);
      host.shadowPasses = watchShadowPasses(renderer);
      renderer.toneMapping = THREE.AgXToneMapping;
      renderer.setClearColor('#05070c');
      renderer.shadowMap.enabled = options.shadows;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      host.camera.position.set(0, 600, 0);
      // (the canvas' size first: how large the scene is drawn goes by it)
      host.resize();
      const parent = canvas.parentElement;
      if (parent && typeof ResizeObserver !== 'undefined') {
        host.observer = new ResizeObserver(() => host.resize());
        host.observer.observe(parent);
      }
      if (onTrouble) host.watch(onTrouble);
      return host;
    } catch (err) {
      try {
        renderer.dispose();
      } catch {
        // a renderer that never came up has nothing to free
      }
      throw err;
    }
  }

  /** three.js only logs these two and, on a loss, stops drawing: tell the page as well */
  private watch(onTrouble: (kind: RenderTrouble, message: string) => void) {
    // (three's typings give `onError` a string; the backends pass an object)
    const r = this.renderer as unknown as { onDeviceLost: (info: { message?: string }) => void; onError: (info: { type?: string; message?: string }) => void };
    const lost = r.onDeviceLost, report = r.onError;
    r.onDeviceLost = (info) => {
      lost.call(r, info);
      onTrouble('lost', String(info?.message ?? ''));
    };
    if (this.backend !== 'webgpu') return;
    // the device's uncaptured errors, and a render that throws: each is a frame (or a part of one) not drawn
    const burst = new ErrorBurst();
    const count = (what: string) => burst.add(performance.now() / 1000) && onTrouble('errors', what);
    r.onError = (info) => {
      report.call(r, info);
      // out of video memory is not a broken backend: the game gives back what it only keeps (`Game.releaseKept`)
      if (/OutOfMemory/i.test(info?.type ?? '')) onTrouble('memory', String(info?.message ?? ''));
      else count(`${info?.type ?? 'GPUError'}: ${info?.message ?? ''}`);
    };
    this.renderThrew = (err) => count(String(err));
  }

  get backend(): RenderBackend {
    return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  }

  /** Drawn by the processor (SwiftShader, llvmpipe: no GPU)? Then nothing but the game itself should draw. */
  get software(): boolean {
    const gl = (this.renderer.backend as { gl?: WebGL2RenderingContext }).gl;
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return /swiftshader|llvmpipe|softpipe|software/i.test(info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '');
  }

  /**
   * The WebGPU device the game is drawn with (null on the WebGL 2 backend): what else draws on the page draws with
   * it (the interface's grains, ui/fx), not with a context of its own.
   */
  get gpuDevice(): unknown {
    return this.backend === 'webgpu' ? ((this.renderer.backend as { device?: unknown }).device ?? null) : null;
  }

  /** Changes the drawing resolution and the effects (the settings screen). */
  configure(options: RenderOptions) {
    if (this.closed) return;
    const was = this.options;
    const rebuild = options.bloom !== was.bloom || options.smaa !== was.smaa || options.extraFx !== was.extraFx || options.ao !== was.ao || options.volumetric !== was.volumetric || !options.focus !== !was.focus
      || !this.fits(this.planned(options));
    // compileAsync uses the scene target across frames. Apply only the last change after detaching it.
    if (this.compiling && (rebuild || this.pendingOptions)) {
      this.pendingOptions = options;
      return;
    }
    this.options = options;
    this.renderer.shadowMap.enabled = options.shadows;
    this.sharpness.value = rcasStops(options.sharpness);
    if (this.upscaler) this.upscaler.sharpness = options.sharpness;
    if (rebuild) {
      this.buildPipeline();
      // (pipeline effects changed the frame cost: let dynamic resolution start fresh from the ceiling)
      this.dynamic.reset();
    }
    this.resize(rebuild);
  }

  /** how the scene is drawn with `o` on the canvas as it is */
  private planned(o: RenderOptions): ScenePlan {
    const device = this.gpuDevice as GPUDevice | null;
    return scenePlan(o, this.width, this.height, !!device && Upscaler.isSupported(device));
  }

  /** whether `plan` can be drawn with the pipeline there is (another size of the scene can: `rescale`) */
  private fits(plan: ScenePlan) {
    return plan.mode === this.plan.mode && (plan.mode !== 'frame' || plan.scale < 1 === this.plan.scale < 1);
  }

  /** the sizes of the passes as `plan` has them (each takes its new size when it is next drawn) */
  private rescale(plan: ScenePlan) {
    this.plan = plan;
    if (plan.mode === 'upscale') sceneTextureBias.value = Math.log2(plan.scale);
    for (const p of this.scaledPasses) p.node.setResolutionScale(plan[p.of] * p.share);
  }

  private releasePipeline() {
    // In r186 RenderPipeline.dispose frees only its last quad's material. The passes own their targets.
    this.pipeline?.dispose();
    this.upscaler?.dispose();
    this.taa?.dispose();
    while (this.passes.length) this.passes.pop()!.dispose();
    this.scaledPasses.length = 0;
  }

  private buildPipeline() {
    const o = this.options;
    this.releasePipeline();
    const own = <T extends { dispose(): void }>(part: T) => {
      this.passes.push(part);
      return part;
    };
    const plan = this.planned(o);
    this.plan = plan;
    /** a pass whose size goes with the plan's (`rescale`) */
    const sizes = <T,>(pass: T, share: number, of: 'scale' | 'limit') => {
      this.scaledPasses.push({ node: pass as { setResolutionScale(scale: number): unknown }, share, of });
      return pass;
    };
    // (the occlusion and the haze: a share of the picture's size, as far as the scene has the pixels for it)
    const scaled = (node: Parameters<typeof scaledTexture>[0], scale: number, ...rest: [string, boolean?]) => sizes(own(scaledTexture(node, scale * plan.limit, ...rest)), scale, 'limit');
    const pipeline = new RenderPipeline(this.renderer);
    // tone mapping happens inside the chain (SMAA and the lens effects work on the displayed colours)
    pipeline.outputColorTransform = false;
    const scenePass = sizes(own(pass(this.scene, this.camera)), 1, 'scale');
    this.scenePass = scenePass;
    // (the surroundings' pictures for the cars' mirror images, inside the scene pass' own update: `reflectionProbe.ts`)
    const draw = scenePass.updateBefore.bind(scenePass);
    scenePass.updateBefore = (frame) => {
      nextGrain(temporal);
      nextNear();
      runBeforeScene(this.renderer, this.camera, scenePass.renderTarget);
      draw(frame);
      captureProbe(this.renderer, this.scene, scenePass);
    };
    this.upscaler = null;
    this.taa = null;
    // over time where the backend has compute passes and the motion vectors' own blending (WebGPU), else within the frame
    const temporal = plan.mode !== 'frame';
    const near = o.ao && plan.mode === 'taa';
    const spatial = !temporal && plan.scale < 1;
    if (plan.scale < 1) scenePass.setResolutionScale(plan.scale);
    const colour = scenePass.getTextureNode('output');
    // Negative scene alpha describes the local water film. Drop it before the film,
    // which treats alpha as coverage and unpremultiplies the colour for tone mapping.
    let hdr: Node<'vec4'> = vec4(colour.rgb, 1);
    if (temporal) {
      scenePass.setMRT((this.targets ??= temporalTargets()));
      temporalFormats(scenePass);
      biasSceneTextures();
      // jitters the camera, gathers the frames at the output's resolution and sharpens: everything after it works at full size
      const inputs = [colour, scenePass.getTextureNode('depth'), scenePass.getTextureNode('velocity'), scenePass.getTextureNode('reactive'), this.camera] as [TextureNode & { renderTarget?: THREE.RenderTarget }, TextureNode, TextureNode, TextureNode, THREE.PerspectiveCamera];
      if (plan.mode === 'taa') {
        sceneTextureBias.value = TAA_TEXTURE_BIAS;
        if (near) {
          // (the near surroundings' shade and light, laid on each frame before the frames are gathered: `nearLight.ts`)
          const lit = nearLight(colour, inputs[1], inputs[2], this.camera, RELEASED.citypeople ? spared : () => float(0), scaled);
          inputs[0] = sizes(own(rtt(lit, null, null, { depthBuffer: false, resolutionScale: plan.scale }) as unknown as TextureNode), 1, 'scale');
          if (inputs[0].renderTarget) inputs[0].renderTarget.texture.name = 'near.laid';
        }
        this.taa = new TemporalAA(...inputs);
      } else {
        sceneTextureBias.value = Math.log2(plan.scale);
        this.upscaler = new SceneUpscaler(...inputs, 1 / plan.scale, this.timed);
        this.upscaler.sharpness = o.sharpness;
      }
      // (the scene's alpha is of no use after it)
      hdr = vec4(((this.taa ?? this.upscaler) as unknown as Node<'vec4'>).rgb, 1);
    }
    const metered = this.meter.of(colour) as unknown as Node<'float'>;
    const depth = scenePass.getTextureNode('depth');
    // (the wet ground's images, `roadReflection.ts`: the cube's too where frames are gathered over time. A game that takes
    // the probe's faces goes on with them when the quality is changed under way)
    const probe = probeOnWater(this.backend === 'webgpu') && (o.probe === true || probing());
    probePace(o.probe === true ? 1 : 3);
    // (the occlusion goes in where the picture is put together, not in a pass of its own: a full-size pass less)
    const shade = o.ao && !near ? ambientOcclusion(depth, this.camera, { ...AO, marked: RELEASED.citypeople ? colour : null }, scaled) : null;
    const glow = o.volumetric ? volumetricLights(depth, colour, this.camera, probe ? VOLUME_SCALE_FULL : VOLUME_SCALE, scaled, probe) : null;
    /** the scene's light seen at `at`: `colour` occluded, and the lights' glow in the haze over it, occluded or not */
    const litAt = (colour: Node<'vec4'>, at: Node<'vec2'>, ao = shade, volume = glow): Node<'vec4'> => {
      let l = ao ? occluded(colour, ao.sample(at).r) : colour;
      if (volume) l = l.add(vec4(volume.sample(at).rgb, 0));
      return l;
    };
    let lit: Node<'vec4'> = litAt(hdr, screenUV);
    // (the lens as before: with the bloom, from quality medium up; low draws neither)
    const lens = o.bloom;
    // what the bloom is fed: the scene without the haze's glow (a soft glow already: bloomed it would veil the
    // night), or the blurred light while the motion blur is on (a lamp's streak glows as a streak)
    let bloomed: Node<'vec4'> = hdr;
    this.motion = null;
    this.focus = null;
    this.upscaled = null;
    if (lens) {
      // the scene's light as a texture, read along the streaks: the scene pass' own, or the upscaler's picture (the
      // node itself would be built again inside the blur's pass, where it cannot jitter the camera)
      const taa = this.taa, gathered = taa && texture(taa.picture);
      const sourceAt = (at: Node<'vec2'>): Node<'vec4'> => gathered ? vec4(taa.light(gathered, at), 1)
        : temporal ? (this.upscaled ??= texture(this.upscaler!.upscaler!.outputTexture) as unknown as TextureNode).sample(at) : colour.sample(at);
      // Only the composite schedules these passes. When a second material imports the
      // RTT nodes, three calls RTTNode.setup again, invalidating the chain back to
      // the 30k-node volume shader. The blur runs after both surfaces are populated.
      const ao = shade && texture(shade.value);
      const volume = glow && texture(glow.value);
      const lightAt = (at: Node<'vec2'>) => litAt(sourceAt(at), at, ao, volume);
      const blur = own(motionBlur(depth, this.camera, lightAt, spatial ? plan.scale : 1));
      if (spatial) sizes(blur, 1, 'scale');
      this.motion = blur;
      lit = this.motion.over(lit);
      bloomed = this.motion.over(bloomed, true);
      if (o.focus) {
        const focus = own(depthOfField(depth, this.camera, (at) => blur.at(lightAt, at), temporal, spatial ? plan.scale : 1));
        if (spatial) sizes(focus, 1, 'scale');
        this.focus = focus;
        lit = focus.over(lit);
        bloomed = focus.over(bloomed, true);
      }
    }
    // (the metered exposure before the lens: what glows is what is bright on this picture)
    lit = vec4(this.meter.exposed(lit.rgb, metered), lit.a);
    if (o.bloom) {
      // (where the camera opens for a street in the shade by day the lamps, whose light is the night's, keep the halo they had)
      // (and of a lit window's light what is held back for the picture glows no more either: it laid a white veil over whoever stood before it)
      const bare = vec4(this.meter.exposed(bloomed.rgb, metered), 1), glows = lens && o.extraFx ? this.meter.held(bare, metered) : bare;
      const halo = own(sized(bloom(vec4(glows.rgb.mul(float(1.15).div(metered).min(1)), 1), BLOOM.strength, BLOOM.radius, BLOOM.threshold), () => this.plan.limit));
      halo.smoothWidth = BLOOM.smooth;
      halo.highPassFn = overThreshold as unknown as typeof halo.highPassFn;
      lit = lit.add(halo);
    }
    if (lens && o.extraFx) lit = this.meter.held(lit, metered);
    if (lens) lit = vignetted(lit);
    let out: Node<'vec4'> = graded(developed(lit));
    // the finished picture as a texture, where one is made anyway: the lens's lateral colour reads it off the pixel
    let picture: TextureNode | null = null;
    // (the temporal upscaler is the anti-aliasing, and sharpens by itself; FSR 1 wants an anti-aliased picture)
    // (each takes the one before as its texture: `convertToTexture` of an SMAA or FSR node is a copy of its result)
    if (o.smaa && !temporal) {
      // (at the scene's size: what FSR 1 enlarges must not have been enlarged before)
      const input = sizes(own(new SmaaInput(out, null, null, { depthBuffer: false, resolutionScale: plan.scale })), 1, 'scale');
      out = picture = own(sized(smaa(input), () => this.plan.scale)).getTextureNode() as TextureNode;
    }
    // (three.js' own node, as it is: EASU, then RCAS)
    // (`getTextureNode` is the node's, not in its typings)
    if (spatial) {
      // Make FSR's implicit input RTT explicit when it cannot reuse SMAA's output.
      const input = picture ?? sizes(own(rtt(out, null, null, { depthBuffer: false, resolutionScale: plan.scale }) as unknown as TextureNode), 1, 'scale');
      out = picture = (own(fsr1(input, this.sharpness)) as unknown as { getTextureNode(): TextureNode }).getTextureNode();
    }
    // the lateral colour reads the picture at other places: on a path that made none, the picture is put together in a texture of its own
    const fringe = lens && o.extraFx;
    if (fringe && !picture) picture = own(convertToTexture(out)) as TextureNode;
    pipeline.outputNode = finish(out, { fringe: fringe ? picture : null, grain: lens && o.extraFx });
    this.pipeline = pipeline;
  }

  /**
   * Compiles the shaders of everything in the scene, for the buffers the scene pass draws into (their formats and,
   * with the upscaler, the motion vectors' target are part of each pipeline): ahead of the first frame that shows
   * a thing, not as a hitch in it. `hold`: no frame is drawn until it is done (the loading screen is up). `what`: one
   * object that is not in the scene yet (a model about to be shown), compiled under the scene's lights.
   * `stale`: says when that object is no longer wanted (the car select has moved on): a compile whose turn comes
   * after that does not start, and one under way stops after the object it is at (three.js cannot stop a material's
   * build or a pipeline half-way). Either way the promise resolves, once nothing of it runs any more.
   * For one object, its textures are put on the GPU first, one a frame (`upload`), and the shaders its parts throw
   * shadows with are built as well (`compileShadows`).
   */
  precompile(hold = false, what: THREE.Object3D = this.scene, stale?: () => boolean): Promise<void> {
    // The renderer builds each shader for the target (and motion-vector outputs) it has *when that shader's turn
    // comes*, and that is spread over many frames: the scene pass' target stays set between the frames while a
    // compile runs (`aim`), the frame loop draws to the canvas and sets it again. One compile at a time, or the
    // second would hand back the first one's state.
    const run = async () => {
      // (its turn came after it stopped being wanted: a car select held down queued one for every vehicle passed)
      if (this.closed || stale?.()) return;
      const one = what !== this.scene && !hold;
      if (one) {
        this.uploading = true;
        try {
          if (!(await this.upload(what, stale)) || this.closed) return;
        } finally {
          this.uploading = false;
        }
      }
      this.compiling = true;
      this.holding = hold;
      this.aim();
      try {
        // (one object about to be shown is taken as in view as a whole: the camera may still be elsewhere)
        // (`compileAsync` reports after each object, between them nothing of its own is under way: a throw there
        // ends it cleanly, the objects before are built as they would be)
        const progress = stale ? () => { if (stale()) throw STALE; } : null;
        const build = async () => {
          const builds = this.seeAll(hold || what !== this.scene ? what : null, () =>
            (hold ? this.lanes(what) : [what]).map((part) => this.forPass(() => this.renderer.compileAsync(part, this.camera, this.scene, progress))),
          );
          await Promise.all(builds).catch(async (err) => {
            // A rejected lane may still have siblings compiling for the same target.
            if (builds.length > 1) await Promise.allSettled(builds);
            if (err !== STALE) throw err;
          });
        };
        if (hold) await compileHeldScene(this.renderer, build);
        else await build();
        if (one && !this.closed && !stale?.()) await this.compileShadows(what, progress);
        // three.js draws no shadow map while it compiles. A map first met in a compile therefore gets its depth
        // texture from a material's binding, as an ordinary texture, and the first drawing into the map replaces it
        // by a new one on the GPU. What three.js then takes for unchanged (a plain material on a thing that stands
        // still, no motion vectors) keeps its bind group with the destroyed texture: validation errors in every
        // frame, from the moment the headlights' map was first drawn (a race's start; the sun's is drawn in the
        // first frame anyway). So every map is drawn in the next frame, in which each of those bind groups is new.
        this.scene.traverse((o) => {
          const shadow = o.castShadow ? (o as THREE.DirectionalLight).shadow : null;
          if (shadow) shadow.needsUpdate = true;
        });
      } finally {
        this.compiling = false;
        this.holding = false;
        if (hold) this.startup = 'ready';
        this.aimed = null;
        this.renderer.setRenderTarget(null);
        this.renderer.setMRT(null);
        if (this.pendingOptions) {
          const options = this.pendingOptions;
          this.pendingOptions = null;
          this.configure(options);
        }
      }
      // What a compile leaves to the first frame (the shadow maps' own shaders, the passes after the scene's) is
      // built in that frame, at once: behind the loading screen it is waited for here, or the title would stand
      // still under it. (A tab in the background draws no frame: not waited for longer than a moment.)
      if (hold && !this.closed) {
        // (every thing that throws a shadow is drawn into the maps in that frame, wherever it stands: those that came
        // into a map further down the road built their shadow shaders in a race's countdown, four at dawn)
        const elsewhere: THREE.Object3D[] = [];
        this.scene.traverseVisible((o) => {
          if (o.castShadow && o.frustumCulled) elsewhere.push(o);
        });
        for (const o of elsewhere) o.frustumCulled = false;
        await new Promise<void>((resolve) => {
          const done = () => {
            this.drawn = null;
            clearTimeout(late);
            resolve();
          };
          const late = setTimeout(done, 1500);
          this.drawn = done;
        });
        for (const o of elsewhere) o.frustumCulled = true;
        // (that frame made the upscaler; its compute pipelines are built off the main thread, and until they are
        // there the scene is shown as it is drawn, small: not what the first picture after the loading screen should be)
        await Promise.race([this.upscaler?.ready(), new Promise((resolve) => setTimeout(resolve, 3000))]);
      }
    };
    this.compileQueue = this.compileQueue.then(run, run);
    return this.compileQueue;
  }

  /**
   * Puts the textures of `what` that are not on the GPU yet there, a few ms of them in the time after each frame
   * (`UPLOAD_SHARE`; a large one alone). A compile otherwise uploads all of an object's textures in one go when it
   * makes its bindings, and a 2048 px texture took 3–20 ms (the first F-15 shown: 40 ms for four, 96 ms in all with
   * its shader, 11-19); the frames then hand them over as they are. Nothing is uploaded before it is needed (a
   * vehicle's textures go to the GPU when it is first shown, as before: all vehicles' together are ~1.5 GB with
   * their mipmaps). False: `what` stopped being wanted meanwhile.
   */
  private async upload(what: THREE.Object3D, stale?: () => boolean): Promise<boolean> {
    const state = (this.renderer as unknown as { _textures?: { get(t: THREE.Texture): { initialized?: boolean; version?: number } } })._textures;
    if (typeof state?.get !== 'function') return true;
    const textures = new Set<THREE.Texture>();
    what.traverseVisible((o) => {
      const material = (o as THREE.Mesh).material;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) {
        for (const v of Object.values(m)) if ((v as THREE.Texture | null)?.isTexture && !(v as THREE.Texture).isRenderTargetTexture) textures.add(v as THREE.Texture);
      }
    });
    // (the time this frame's share began: a large one waits for the next frame once the share is spent; small ones go along)
    let since = -Infinity;
    for (const t of textures) {
      const image = t.image as { width?: number; height?: number } | null;
      if (!image?.width || !image.height) continue;
      const known = state.get(t);
      if (known.initialized && known.version === t.version) continue;
      if (image.width * image.height >= 512 * 512 && performance.now() - since > UPLOAD_SHARE) {
        await afterFrame();
        if (this.closed || stale?.()) return false;
        since = performance.now();
      }
      this.renderer.initTexture(t);
    }
    return true;
  }

  /**
   * Builds the shadow maps' shaders for the parts of `what` that throw a shadow, for every map the frames draw (each
   * light's own shadow material, the map as the target, at the map's depth: `shadowCompile.ts`). The scene's
   * compile builds none of them, and a vehicle shown for the first time built them in the frame that first drew it
   * into a map (11-19). A map no frame has drawn yet is left to its first drawing.
   */
  private async compileShadows(what: THREE.Object3D, progress: (() => void) | null) {
    if (!this.renderer.shadowMap.enabled) return;
    const vsm = this.renderer.shadowMap.type === THREE.VSMShadowMap;
    // (the lights' maps, and the key light's near one, which is not a light's: `LightRig.near`)
    const maps: THREE.LightShadow[] = [];
    this.scene.traverse((o) => {
      if (o.castShadow && (o as THREE.DirectionalLight).shadow) maps.push((o as THREE.DirectionalLight).shadow);
    });
    for (const { camera } of maps) {
      const pass = this.shadowPasses.get(camera);
      if (!pass) continue;
      const proxies = shadowProxies(what, pass, vsm);
      if (!proxies.root.children.length) continue;
      this.aimed = pass;
      this.aim();
      try {
        await this.forPass(() => this.renderer.compileAsync(proxies.root, camera, this.scene, progress), pass.target);
      } catch (err) {
        if (err !== STALE) throw err;
        return;
      } finally {
        // (the compile has settled: no build of it is under way)
        proxies.dispose();
        this.aimed = null;
      }
    }
  }

  /**
   * `what` in parts that are compiled side by side. A compile takes its objects one after the other and waits for
   * each one's pipeline before it starts on the next; those waits were half of a course's compile (53 pipelines,
   * 3.1 of 6.3 s), and the GPU process can make several at a time. Behind the loading screen, where no frame has to
   * fit in between, `COMPILE_LANES` compiles run at once, each on its share of the drawn objects; the shares go by
   * material, so that objects with one shader meet in one lane and the second finds what the first built.
   */
  private lanes(what: THREE.Object3D): THREE.Object3D[] {
    what.updateMatrixWorld();
    const lanes: THREE.Object3D[] = [];
    const lane = new Map<THREE.Material, number>();
    let next = 0;
    const walk = (o: THREE.Object3D) => {
      if (!o.visible) return;
      const material = (o as THREE.Mesh).material;
      if (!(o as THREE.Mesh).geometry || !material) {
        for (const child of o.children) walk(child);
        return;
      }
      // (a drawn object goes with what hangs on it: the compile walks down from it)
      const first = Array.isArray(material) ? material[0] : material;
      let k = lane.get(first);
      if (k === undefined) lane.set(first, (k = next++ % COMPILE_LANES));
      // a stand-in parent: the objects stay where they are in the scene, and their own places are up to date
      const part = (lanes[k] ??= Object.assign(new THREE.Object3D(), { matrixWorldAutoUpdate: false }));
      part.children.push(o);
    };
    walk(what);
    return lanes.filter(Boolean);
  }

  /**
   * Runs `start` (the start of compiles) with every object under `what` taken as in view. A compile leaves out what
   * lies outside the camera's frustum, and behind the loading screen the camera is wherever it was (after a change
   * of course: at the course that was left): what it did not see was built in the frame that first showed it, on
   * the main thread (the title's run 0.6 s at ~7 s, a race's first frame 0.9 s after a change of course, measured
   * 11-18). The frustum is read only while a compile starts (`compileAsync` sorts its objects before it first waits).
   */
  private seeAll<T>(what: THREE.Object3D | null, start: () => T): T {
    // (and what the car's reflections alone show, the stand-ins of `reflectionProbe.ts`)
    const layers = this.camera.layers.mask;
    if (what && probing()) this.camera.layers.enable(REFLECTION_LAYER);
    if (!what) return start();
    const culled: THREE.Object3D[] = [];
    what.traverseVisible((o) => {
      if (o.frustumCulled) {
        o.frustumCulled = false;
        culled.push(o);
      }
    });
    try {
      return start();
    } finally {
      for (const o of culled) o.frustumCulled = true;
      this.camera.layers.mask = layers;
    }
  }

  /** the renderer's target and outputs as the scene pass (or the shadow map being compiled for) has them when it draws */
  private aim() {
    this.renderer.setRenderTarget(this.aimed ? this.aimed.target : this.scenePass.renderTarget);
    this.renderer.setMRT(this.aimed ? null : this.scenePass.getMRT());
  }

  private resize(force = false) {
    const parent = this.canvas.parentElement;
    const w = Math.max(1, parent?.clientWidth ?? window.innerWidth), h = Math.max(1, parent?.clientHeight ?? window.innerHeight);
    const resized = w !== this.width || h !== this.height;
    this.width = w;
    this.height = h;
    // (a pixel budget depends on the canvas' size: worked out again at every change of it)
    const changed = this.dynamic.configure(this.options, w, h);
    if (force || resized || changed) {
      this.renderer.setPixelRatio(this.dynamic.ratio);
      this.renderer.setSize(w, h, false);
      // … and so do the scene's own pixels: another size of the passes, or another way to make the picture
      const plan = this.planned(this.options);
      if (!this.pipeline) this.buildPipeline();
      else if (this.fits(plan)) this.rescale(plan);
      else if (this.compiling) this.pendingOptions ??= this.options;
      else this.buildPipeline();
    }
    if (resized) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  private wanted: ((picture: HTMLCanvasElement) => void)[] = [];
  /**
   * The next frame drawn, as a canvas of its own. (WebGPU's canvas holds a picture only until it is shown: it is copied
   * in the same task it was drawn in.)
   */
  snapshot(): Promise<HTMLCanvasElement> {
    return new Promise((resolve) => this.wanted.push(resolve));
  }

  /**
   * Starts the frame loop: `frame(dt)` with the seconds since the previous frame, then the render. `rule`: how many
   * pixels are drawn, asked again when a CSS pixel has become another number of the screen's (the window dragged to
   * another screen, the browser's zoom).
   */
  start(frame: (dt: number) => void, rule?: () => DrawingRule) {
    this.last = 0;
    let dpr = globalThis.devicePixelRatio;
    let prevWall = 0;
    let prevNormal = false;
    void this.renderer.setAnimationLoop((ms: number) => {
      const now = performance.now();
      // (actual wall-clock frame interval: Chrome's rAF `ms` is the scheduled vsync timestamp and can read 16.7 ms even at 41 fps)
      const frameMs = prevWall ? now - prevWall : 0;
      prevWall = now;
      const dt = this.last ? Math.min((ms - this.last) / 1000, 0.25) : 1 / 60;
      this.last = ms;
      const wasNormal = prevNormal;
      prevNormal = false;
      const compiling = this.compiling;
      const busy = compiling || this.uploading;
      if (compiling) {
        this.renderer.setRenderTarget(null);
        this.renderer.setMRT(null);
      }
      if (rule && dpr !== globalThis.devicePixelRatio) {
        dpr = globalThis.devicePixelRatio;
        const { pixelRatio, pixelBudget, pixelFloor } = rule();
        this.configure({ ...(this.pendingOptions ?? this.options), pixelRatio, pixelBudget, pixelFloor });
      }
      frame(dt);
      if (this.options.volumetric) updateVolume(this.camera);
      beamCones.value = !this.options.volumetric && volume.cones ? 1 : 0;
      if (!this.holding && this.startup !== 'wait') {
        if (this.startup === 'prime') this.startup = 'wait';
        if (this.upscaler || this.taa) {
          // the motion vectors' projection: the camera's, here where it carries no jitter (see `steadyProjection`)
          this.camera.updateProjectionMatrix();
          steadyProjection.copy(this.camera.projectionMatrix);
        }
        this.moved();
        const giveBack = beforeDrawing(this.renderer, this.scene);
        try {
          this.pipeline.render();
        } catch (err) {
          giveBack();
          // (a backend that throws on every frame: counted with the device's errors, see `watch`)
          this.renderThrew?.(err);
          throw err;
        }
        this.drawn?.();
        if (this.wanted.length) {
          const picture = document.createElement('canvas');
          (picture.width = this.canvas.width), (picture.height = this.canvas.height);
          picture.getContext('2d')!.drawImage(this.canvas, 0, 0);
          for (const take of this.wanted.splice(0)) take(picture);
        }
        if (!busy && !this.compiling && !this.uploading) {
          if (wasNormal && this.dynamic.sample(frameMs)) {
            this.renderer.setPixelRatio(this.dynamic.ratio);
            this.renderer.setSize(this.width, this.height, false);
          } else {
            prevNormal = true;
          }
        }
      }
      if (this.compiling) this.aim();
    });
  }

  /**
   * The motion blur's state for the frame about to be drawn (here, where the camera carries no jitter): the motion
   * since the frame before, and whether its passes are drawn. With the temporal upscaler only once its picture is
   * there (until then it passes the scene through, and the texture the blur reads is empty).
   */
  private moved() {
    const size = this.renderer.getDrawingBufferSize(_size);
    const up = this.upscaler?.upscaler ?? null;
    const on = motionFrame(this.camera, size.x, size.y, !!this.motion && (!this.upscaler || !!up?.isReady), this.cuts);
    if (this.upscaled && up && this.upscaled.value !== up.outputTexture) this.upscaled.value = up.outputTexture;
    this.motion?.update(on);
    this.focus?.update(focusFrame(this.camera, size.x, size.y, !this.upscaler || !!up?.isReady));
  }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    void this.renderer.setAnimationLoop(null);
    this.observer?.disconnect();
    this.pendingOptions = null;
    const finish = () => {
      this.releasePipeline();
      this.meter.dispose();
      this.renderer.dispose();
    };
    if (this.compiling || this.uploading) void this.compileQueue.then(finish, finish);
    else finish();
  }
}

const _size = new THREE.Vector2();

/** resolves in the time after the next drawn frame (soon in any case: a tab in the background draws none) */
function afterFrame() {
  return new Promise<void>((resolve) => {
    const late = setTimeout(resolve, 100);
    requestAnimationFrame(() => {
      clearTimeout(late);
      setTimeout(resolve, 0);
    });
  });
}
