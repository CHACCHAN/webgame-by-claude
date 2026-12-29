import type * as THREE from 'three';
import { MeshStandardNodeMaterial, NodeBuilder, ReferenceBaseNode, ReferenceNode, RendererUtils, WGSLNodeBuilder, type WebGPURenderer } from 'three/webgpu';
import { float } from 'three/tsl';

type Stored = { buffer?: { destroy(): void } };
type Backend = {
  isWebGPUBackend?: boolean;
  get(o: object): Stored;
  delete(o: object): void;
  attributeUtils?: { destroyAttribute(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): void };
};

/**
 * three.js 0.186, WebGPU backend: freeing an interleaved attribute (`geometry.dispose()`; every meshopt GLB has
 * them) destroys the GPU buffer but keeps the destroyed buffer on the shared `InterleavedBuffer`, and the next
 * object drawn with that geometry gets it back. A model's clones share their geometry, so the car picked in the
 * garage came up on the grid with destroyed buffers: WebGPU then refuses the whole frame, every frame (the picture
 * stood still on the garage). The WebGL 2 backend forgets the shared buffer; this makes the WebGPU one do the same.
 */
export function fixInterleavedDispose(renderer: WebGPURenderer) {
  const backend = renderer.backend as unknown as Backend;
  const utils = backend.attributeUtils;
  if (!backend.isWebGPUBackend || !utils) return;
  utils.destroyAttribute = (attribute) => {
    const shared = (attribute as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (attribute as THREE.InterleavedBufferAttribute).data : attribute;
    // the attributes of one interleaved buffer arrive one after the other: the buffer is gone after the first
    backend.get(shared).buffer?.destroy();
    backend.delete(shared);
    backend.delete(attribute);
  };
}

/** what three.js changes while it draws, besides what its own `RendererUtils` keep */
const WHILE_DRAWING = ['_callDepth', '_currentRenderContext', '_currentSourceMaterial', 'autoClearColor', 'autoClearDepth', 'autoClearStencil', 'transparent', 'opaque', 'lighting', 'contextNode'];

/**
 * The renderer and the scene as they are before a frame; the function it returns puts them back after one that threw.
 * three.js gives back what a render call changes at the call's end, not when something throws in between: after one
 * such frame (a buffer that could not be made because memory was short) the tone mapping stayed off and the scene's
 * target set, and the picture was black for good; and as the depth of the nested calls is part of every shader's key,
 * all of the scene's were built again. On a three.js update: do the names above still exist?
 */
export function beforeDrawing(renderer: WebGPURenderer, scene: THREE.Scene): () => void {
  const r = renderer as unknown as Record<string, unknown>;
  const state = RendererUtils.saveRendererState(renderer as never), own = RendererUtils.saveSceneState(scene), rest = WHILE_DRAWING.map((k) => r[k]), xr = renderer.xr.enabled;
  return () => {
    RendererUtils.restoreRendererState(renderer as never, state);
    RendererUtils.restoreSceneState(scene, own);
    WHILE_DRAWING.forEach((k, i) => (r[k] = rest[i]));
    renderer.xr.enabled = xr;
  };
}

type BuiltShader = { usedTimes: number };
type NodeManager = {
  get(o: object): { nodeBuilderState?: BuiltShader };
  delete(o: object): unknown;
  getForRenderCacheKey(o: object): number;
  nodeBuilderCache: Map<number, BuiltShader>;
};
type RenderObjectLike = { isRenderObject?: boolean; object?: THREE.Object3D & { count?: number; isBatchedMesh?: boolean; material?: THREE.Material | THREE.Material[] }; geometry?: THREE.BufferGeometry };
type Pipelines = { _releasePipeline?: (p: unknown) => void; _releaseProgram?: (p: unknown) => void; _getComputeCacheKey?: (node: { id: number }, stage: { id: number }) => string };

type UniformSpan = { start: number; count: number };
type Slot = { offset: number; itemSize: number };
type UniformBlock = {
  isNodeUniformsGroup: boolean;
  updateRanges: UniformSpan[];
  addUniformUpdateRange(u: Slot): void;
  [span]?: UniformSpan;
};
const span = Symbol('uniform span');

function extendSpan(this: UniformBlock, { offset, itemSize }: Slot) {
  const ranges = this.updateRanges;
  if (ranges.length === 0) {
    const r = (this[span] ??= { start: 0, count: 0 });
    r.start = offset;
    r.count = itemSize;
    ranges.push(r);
  } else {
    const r = ranges[0];
    const end = Math.max(r.start + r.count, offset + itemSize);
    r.start = Math.min(r.start, offset);
    r.count = end - r.start;
  }
}

/**
 * r186 keeps a complete CPU copy of each node uniform block, including
 * padding. A typical light block updates 20 disjoint fields every frame.
 * Send the span from the first change to the last in one queue write.
 * Keep the engine's writers, upload path and clearing of updateRanges.
 * Exclude uniform arrays and storage buffers (different owners and sizes).
 */
function coalesceUniforms(binding: object) {
  const group = binding as UniformBlock;
  if (group.isNodeUniformsGroup && typeof group.addUniformUpdateRange === 'function' && Array.isArray(group.updateRanges)) {
    group.addUniformUpdateRange = extendSpan;
  }
}

type TextureBinding = {
  isSampler?: boolean;
  textureNode?: { value?: THREE.Texture };
  texture?: THREE.Texture;
};
type BindGroup = { bindings: TextureBinding[] };
type Bindings = { get(group: BindGroup): { bindGroup?: unknown }; _createBindings(groups: BindGroup[]): void };

/**
 * three r186. A cached shader clones bindings with the first material's texture.
 * NodeManager has already set textureNode.value to the current material when
 * Bindings._createBindings uploads that clone. Only *after* creating the GPU
 * resources does NodeSampledTexture.update replace the old texture. If its GLB
 * has left the vehicle cache, the first upload re-creates an orphan GPU texture
 * from a closed bitmap. The driver warns, or the next car loses its maps.
 *
 * Set the current reference on the new group before that first upload. The
 * sampler setter resets generation & version as in NodeSampler.update. Never
 * touch a live shared group. Also coalesce the ranges of new uniform groups.
 */
export function prepareBindings(renderer: WebGPURenderer) {
  const manager = (renderer as unknown as { _bindings?: Bindings })._bindings;
  if (!manager || typeof manager._createBindings !== 'function' || typeof manager.get !== 'function') return;
  const create = manager._createBindings;
  manager._createBindings = function (groups) {
    for (const group of groups) {
      if (this.get(group).bindGroup !== undefined) continue;
      for (const binding of group.bindings) {
        coalesceUniforms(binding);
        // SampledTexture also inherits Sampler.
        if (!binding.isSampler) continue;
        const next = binding.textureNode?.value;
        if (next?.isTexture && next !== binding.texture) binding.texture = next;
      }
    }
    return create.call(this, groups);
  };
}

/**
 * Built shaders are kept. three.js counts the objects drawn with a shader (a material's shape × a geometry's layout
 * × the lights) and throws the built shader away with the last of them: a car taken out of the garage took its
 * 22–32 shaders along, and the next car, or the same one again, built them all anew in one frame (~0.5 s, every
 * time a car was shown and at every race start). One use that never ends keeps them; the GPU's pipelines and shader
 * modules likewise. What can pile up is bounded by the shapes of material the game has: shaders whose key names
 * one object (an `InstancedMesh`, morph targets) are left to three.js, or every course's trees would stay.
 *
 * A material with nodes made for one world (a uniform of its own, a texture drawn for it) is a shape of its own as
 * well, a node being part of the key by its id: once that world is gone nothing finds its shaders again, and through
 * their nodes and bindings they held all of it (the free mode's town: some 60 MB of arrays left behind per stay).
 * Whoever throws such materials away says so with `forgetShaders`.
 */
export function keepShaders(renderer: WebGPURenderer) {
  const inner = renderer as unknown as { _nodes?: NodeManager; _pipelines?: Pipelines };
  const nodes = inner._nodes;
  if (nodes && typeof nodes.delete === 'function' && typeof nodes.get === 'function') {
    const drop = nodes.delete.bind(nodes);
    /** the shaders our use keeps: their place in three.js' cache and the material (its uuid) they were kept for */
    const kept = new Map<BuiltShader, { key: number; material?: string }>();
    nodes.delete = (o: object) => {
      const ro = o as RenderObjectLike;
      if (ro.isRenderObject && ro.object) {
        const own = (ro.object as THREE.InstancedMesh).isInstancedMesh || (ro.object.count ?? 1) > 1 || ro.object.isBatchedMesh || Object.keys(ro.geometry?.morphAttributes ?? {}).length > 0;
        const state = nodes.get(o).nodeBuilderState;
        if (!own && state && state.usedTimes === 1) {
          state.usedTimes++;
          // (the object's own material: in a shadow map it is drawn with the light's)
          kept.set(state, { key: nodes.getForRenderCacheKey(o), material: [ro.object.material].flat()[0]?.uuid });
        }
      }
      return drop(o);
    };
    forgetting.set(renderer, (gone) => {
      for (const [state, { key, material }] of kept) {
        if (material === undefined || !gone.has(material)) continue;
        kept.delete(state);
        if (--state.usedTimes === 0) nodes.nodeBuilderCache.delete(key);
      }
    });
  }
  const pipelines = inner._pipelines;
  if (pipelines?._releasePipeline && pipelines._releaseProgram) {
    pipelines._releasePipeline = () => {};
    pipelines._releaseProgram = () => {};
    // (a compute pass is found by its text alone, as a drawing shader is: three.js puts the node's number before it, so a pass made anew with its town got another pipeline each time)
    if (typeof pipelines._getComputeCacheKey === 'function') pipelines._getComputeCacheKey = (_node, stage) => `compute,${stage.id}`;
  }
}

const forgetting = new WeakMap<WebGPURenderer, (gone: Set<string>) => void>();

/** These materials are gone for good (disposed) and nothing like them comes again: their shaders are not kept. */
export function forgetShaders(renderer: WebGPURenderer, materials: Iterable<THREE.Material>) {
  forgetting.get(renderer)?.(new Set(Array.from(materials, (m) => m.uuid)));
}

/**
 * Says which buffers a sprite's nodes read per instance. three.js frees such buffers together with the object's geometry,
 * and all sprites draw one shared quad that is never freed: what is not named here stays on the GPU, and its array with
 * it, for good (a course's lamps in the distance: 0.4 MB at every course given back).
 */
export function ownBuffers(sprite: THREE.Object3D, ...nodes: object[]) {
  sprite.userData.buffers = nodes.map((n) => (n as { value: THREE.BufferAttribute }).value);
}

/** Frees them, once the sprite's material is disposed. Reaches into `Renderer._attributes`: look at it on a three.js update. */
export function freeBuffers(renderer: WebGPURenderer, sprite: THREE.Object3D) {
  const buffers = sprite.userData.buffers as THREE.BufferAttribute[] | undefined;
  if (!buffers) return;
  const { _attributes: attributes } = renderer as unknown as { _attributes: { has(a: object): boolean; delete(a: object): void } };
  for (const a of buffers) if (attributes.has(a)) attributes.delete(a);
}

type ShadowNodes = { version: number; colorNode: unknown; depthNode: unknown; positionNode: unknown };
type Caster = THREE.Material & { alphaHash?: boolean; alphaMap?: unknown; castShadowNode?: unknown; maskShadowNode?: unknown; maskNode?: unknown };
type ShadowRenderer = { _getShadowNodes?: (material: THREE.Material) => ShadowNodes; shadowMap: { transmitted?: boolean } };

/**
 * One shadow shader for all opaque casters of a shape (a vertex layout, a side, a light). three.js 0.186 draws a
 * caster with a map or a colour node into a shadow map with a colour made for that material (its map's or colour
 * node's alpha), and a node is part of a shader's key by its id: every material instance had shadow shaders of its
 * own. A vehicle's materials are cloned for each showing, so each car shown in the garage and each car of a race
 * built 3–5 shadow shaders again in the frame that first drew it, and `keepShaders` kept them all (11-19). That alpha
 * is read only to cut a shadow out (alpha test or hash, an alpha map, a mask node) or for coloured shadows
 * (`shadowMap.transmitted`): any other caster's depth is the same with the shadow material's own colour, which it
 * gets here. What it reaches into: `Renderer._getShadowNodes`; check when three.js is updated.
 */
export function shareShadowShaders(renderer: WebGPURenderer) {
  const r = renderer as unknown as ShadowRenderer;
  const own = r._getShadowNodes;
  if (typeof own !== 'function') return;
  const plain = new WeakMap<THREE.Material, ShadowNodes>();
  r._getShadowNodes = function (this: ShadowRenderer, material) {
    const nodes = own.call(this, material);
    if (nodes.colorNode === null || !plainCaster(material) || this.shadowMap.transmitted) return nodes;
    let shared = plain.get(material);
    if (!shared || shared.version !== nodes.version) plain.set(material, (shared = { ...nodes, colorNode: null }));
    return shared;
  };
}

/** A caster whose shadow is its depth alone: no cut-outs, no alpha, no shadow nodes of its own. */
export function plainCaster(material: THREE.Material) {
  const m = material as Caster;
  return !(m.alphaTest > 0) && !m.alphaHash && !m.alphaMap && !m.castShadowNode && !m.maskShadowNode && !m.maskNode;
}

type Contexts = { get(target?: THREE.RenderTarget | null, mrt?: unknown, depth?: number): unknown };

/**
 * A compile that builds what the frames then draw with. three.js 0.186 keeps a render context per (the target's
 * formats, the outputs, **how deep the `render` call is nested**), and a context's id is part of every shader's key.
 * `compileAsync` asks for the context of a call at the top; the scene is drawn one level in, by a pass inside the
 * drawing of the pipeline's screen quad. So nothing a compile built was what a frame looked for: each material's
 * shader was built by the compile and once more, in one go, by the first frame that drew it (only the GPU's
 * pipelines were found again, by their code). At a course's load that was the whole world twice.
 *
 * The returned function runs the start of a compile (`start`: the call of `compileAsync`, which takes its context
 * before it first waits) with the context of the depth at which `target` (by default `sceneTarget`) is drawn into: as
 * seen in the frames, one level in before the first of them. A shadow map is drawn one level deeper than the scene,
 * from inside its pass: a compile for a shadow pass names the map (`RenderHost.compileShadows`). It reaches into
 * `renderer._renderContexts`: check when three.js is updated (`~/.local/opt/quality/builds2.cjs`: a material's shader
 * must not be built again by the frame after a compile).
 */
export function compileAtPassDepth(renderer: WebGPURenderer, sceneTarget: () => THREE.RenderTarget | null): <T>(start: () => T, target?: THREE.RenderTarget | null) => T {
  const contexts = (renderer as unknown as { _renderContexts?: Contexts })._renderContexts;
  if (!contexts || typeof contexts.get !== 'function') return (start) => start();
  const get = contexts.get.bind(contexts);
  // (how deep each target was last drawn into; the scene's is kept when its target is made anew)
  const depths = new WeakMap<THREE.RenderTarget, number>();
  let sceneDepth = 1;
  let at: number | null = null;
  contexts.get = (target = null, mrt = null, callDepth = 0) => {
    if (at !== null) return get(target, mrt, at);
    if (target !== null && callDepth > 0) {
      depths.set(target, callDepth);
      if (target === sceneTarget()) sceneDepth = callDepth;
    }
    return get(target, mrt, callDepth);
  };
  return (start, target = null) => {
    at = target ? (depths.get(target) ?? sceneDepth + 1) : sceneDepth;
    try {
      return start();
    } finally {
      at = null;
    }
  };
}

type Reference = { node: unknown; updateReference(state: unknown): unknown; updateValue(): void };
type AsyncBuilder = {
  nodes: Set<object>;
  addNode(node: object): void;
  setBuildStage(stage: string | null): void;
  setShaderStage(stage: string | null): void;
  buildAsync(): Promise<unknown>;
};

/**
 * A shader built in the background (`compileAsync` → `NodeBuilder.buildAsync`, the garage's and the waiting room's
 * object compiles) is built from the material it is for, all through. three.js 0.186 yields to the frames between
 * the stages of such a build, and a material's textures are read through one reference node per property for ALL
 * materials (`MaterialNode`'s `_propertyCache`: `map`, `metalnessMap`, …), whose value every drawn object sets to
 * its own. So the frames in between left the build looking at whatever they drew last: the bindings were made with
 * the train's palette textures (nearest: no sampler), the code a stage later with a roadside prop's (filtered: a
 * sampler), and the pipeline failed (`Async render pipeline creation failed (renderPipeline_PaletteMaterial001…)`:
 * a sampler, depth or comparison type in the shader against another in the layout). Its draw was then skipped for
 * the rest of the session: a part of the E231 missing (11-19). Materials whose textures are filtered alike were
 * built with another material's texture without an error. Here every reference the build has met is set to the
 * build's own material and object again whenever the build changes stage, which is where it resumes after a yield.
 * It reaches into `NodeBuilder.buildAsync` / `addNode` / `setBuildStage` / `setShaderStage`: check them when three.js
 * is updated (`~/.local/opt/wt/garage-pipeline/repro.cjs` logs a texture that changed in a build, as DRIFT).
 */
export function steadyAsyncBuilds() {
  const proto = NodeBuilder.prototype as unknown as AsyncBuilder & { buildAsync: { steady?: boolean } };
  const { buildAsync, addNode, setBuildStage, setShaderStage } = proto;
  if (typeof buildAsync !== 'function' || buildAsync.steady || ![addNode, setBuildStage, setShaderStage].every((f) => typeof f === 'function')) return;
  // (the builds under way, with the references each has met; patched on the prototype, not on the builder: methods
  // of its own on one builder would make every builder's calls slower)
  const building = new Map<AsyncBuilder, Reference[]>();
  const again = (builder: AsyncBuilder) => {
    const refs = building.size ? building.get(builder) : undefined;
    if (!refs) return;
    for (const r of refs) {
      if (r.node === null) continue;
      r.updateReference(builder);
      r.updateValue();
    }
  };
  proto.addNode = function (node) {
    if (building.size && !this.nodes.has(node) && (node instanceof ReferenceNode || node instanceof ReferenceBaseNode)) building.get(this)?.push(node as unknown as Reference);
    addNode.call(this, node);
  };
  proto.setBuildStage = function (stage) {
    again(this);
    setBuildStage.call(this, stage);
  };
  proto.setShaderStage = function (stage) {
    again(this);
    setShaderStage.call(this, stage);
  };
  const steady = function (this: AsyncBuilder) {
    building.set(this, []);
    return buildAsync.call(this).finally(() => building.delete(this));
  };
  proto.buildAsync = Object.assign(steady, { steady: true });
}

type NamingBuilder = {
  getUniformFromNode: ((node: object, type: string, stage: string, name?: string | null) => { name: string }) & { counted?: boolean };
  getDataFromNode(node: object, stage: string, cache: unknown): { uniformGPU?: { setVisibility?(stages: number): void } };
  globalCache: unknown;
};
/** GPUShaderStage's vertex, fragment and compute (Node has no such global): what three.js gives the block of a group's plain numbers */
const ALL_STAGES = 7;

/**
 * A thing made anew finds the shaders it had (WebGPU). three.js 0.186 looks a program up by its text, and writes a
 * uniform buffer without a name into it as `NodeBuffer_<the node's id>`: the matrices of an `InstancedMesh` of up to
 * 1024 are one. So whatever stood in such meshes had other shaders each time its course was built again, word for
 * word the same but for that number: a pipeline each for the driver to build, and never freed (`keepShaders`): 8 for
 * every way into the free mode's town and out, 15–20 for every course left and built again (12-25). Here they are
 * numbered within their shader. (The bindings go by the nodes, not by these names. On WebGL 2 the name is also what
 * finds the block, and one node shares it with every shader: there it stays as it is.) Storage buffers are written the
 * same way and are numbered too since 12-26: the parts on the town's houses and what else reads its places from one had
 * other shaders at every stay, 8–11 pipelines more each time.
 *
 * And a buffer that all shaders share (`renderTable`) may be read in every stage. Shaders with the same set of shared bindings use
 * one bind group (`NodeBuilder._getBindGroup`: found by the nodes alone), and its layout names the stage in which the first of them
 * read the buffer: was that one of those that read it in the vertices only (rain, spray, a far town's lights), the next that reads it
 * in its fragments got no pipeline ("Entry point's stage is not in the binding visibility in the layout"), and that thing (a skyline,
 * a crossing's arm, the far land) was not drawn for the session. Which one it hit went by the order the shaders came in (12-26).
 */
export function countBuffers() {
  const proto = WGSLNodeBuilder.prototype as unknown as NamingBuilder;
  const own = proto.getUniformFromNode;
  if (typeof own !== 'function' || own.counted) return;
  const met = new WeakMap<object, Map<object, string>>();
  const counted = function (this: object, node: object, type: string, stage: string, name?: string | null) {
    const uniform = own.call(this as NamingBuilder, node, type, stage, name);
    if ((type === 'buffer' || type === 'storageBuffer' || type === 'indirectStorageBuffer') && !name) {
      let names = met.get(this);
      if (!names) met.set(this, (names = new Map()));
      if (!names.has(node)) names.set(node, `${type === 'buffer' ? 'Uniform' : 'Storage'}Buffer_${names.size}`);
      uniform.name = names.get(node)!;
    }
    if (type === 'buffer' && (node as { groupNode?: { shared?: boolean } }).groupNode?.shared) {
      const builder = this as NamingBuilder;
      builder.getDataFromNode(node, stage, builder.globalCache).uniformGPU?.setVisibility?.(ALL_STAGES);
    }
    return uniform;
  };
  proto.getUniformFromNode = Object.assign(counted, { counted: true });
}

/** what stands in for the uniform in a material without any metal */
const NO_METAL = float(0);

/**
 * A surface without any metal says so in its shader. three.js 0.186 reads `metalness` from a uniform, so the compiler cannot know it
 * is 0 and carries the metal's share along: a colour of its own for the matt light and one for the gloss, each in three numbers, through every
 * light there is (some ten of the hundred vector registers in which the road's shader must stay to be worked on ten waves at a
 * time, `docs/realism/round-2.md`). A shader's key tells 0 from every other number (`RenderObject.getMaterialCacheKey`), so
 * a material with metal never shares one with these. Whoever gives a drawn material metal that had none sets `needsUpdate`.
 */
export function withoutMetal() {
  const proto = MeshStandardNodeMaterial.prototype as unknown as { setupVariants: ((this: MeshStandardNodeMaterial, builder: NodeBuilder) => void) & { bare?: boolean } };
  const own = proto.setupVariants;
  if (typeof own !== 'function' || own.bare) return;
  const variants = function (this: MeshStandardNodeMaterial, builder: NodeBuilder) {
    const plain = this.metalnessNode === null && this.metalness === 0;
    if (plain) this.metalnessNode = NO_METAL;
    try {
      own.call(this, builder);
    } finally {
      if (plain) this.metalnessNode = null;
    }
  };
  proto.setupVariants = Object.assign(variants, { bare: true });
}

type CompileNodes = {
  getForRenderCacheKey(o: object): unknown;
  getForRenderAsync(o: object): Promise<unknown>;
};
type CompileBackend = {
  isWebGPUBackend?: boolean;
  createRenderPipeline(o: object, promises?: Promise<unknown>[] | null): void;
};

/**
 * r186's compileAsync waits after *each* pipeline. During a held course load
 * no draw can use a partial result. Keep building nodes while up to sixteen
 * driver jobs run. At capacity each lane waits for its own next job as usual.
 * No deferred work in the garage, in a running game, or on WebGL.
 *
 * The caller serialises compiles on this renderer and waits for all lanes even
 * on failure. Restore its exact hooks and drain the driver before the caller
 * changes target, disposes resources or releases the first frame.
 */
export async function compileHeldScene(renderer: WebGPURenderer, build: () => Promise<void>) {
  const { backend, _nodes: nodes } = renderer as unknown as { backend: CompileBackend; _nodes?: CompileNodes };
  if (!backend.isWebGPUBackend || typeof backend.createRenderPipeline !== 'function' ||
      typeof nodes?.getForRenderAsync !== 'function' || typeof nodes.getForRenderCacheKey !== 'function') return build();

  const create = backend.createRenderPipeline, get = nodes.getForRenderAsync;
  const ownCreate = Object.hasOwn(backend, 'createRenderPipeline'), ownGet = Object.hasOwn(nodes, 'getForRenderAsync');
  const pending = new Set<Promise<void>>();
  const building = new Map<unknown, Promise<unknown>>();
  let failure: { error: unknown } | undefined;
  backend.createRenderPipeline = function (o, waits) {
    if (!waits || pending.size >= 16) return create.call(this, o, waits);
    const jobs: Promise<unknown>[] = [];
    create.call(this, o, jobs);
    for (const job of jobs) {
      const done = job.then(
        () => { pending.delete(done); },
        (error) => { pending.delete(done); failure ??= { error }; },
      );
      pending.add(done);
    }
  };
  // Distinct materials in different lanes can still have the same shader
  // key. Wait for its first build, then let three register the cache hit
  // on the second object (bindings and reference counts belong to it).
  nodes.getForRenderAsync = function (o) {
    const key = this.getForRenderCacheKey(o);
    const first = building.get(key);
    if (first) return first.then(() => get.call(this, o));
    const job = get.call(this, o);
    building.set(key, job);
    const clear = () => building.delete(key);
    job.then(clear, clear);
    return job;
  };
  try {
    await build();
  } finally {
    if (ownCreate) backend.createRenderPipeline = create;
    else Reflect.deleteProperty(backend, 'createRenderPipeline');
    if (ownGet) nodes.getForRenderAsync = get;
    else Reflect.deleteProperty(nodes, 'getForRenderAsync');
    await Promise.all(pending);
  }
  if (failure) throw failure.error;
}
