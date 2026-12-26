import type { Material, Matrix4, Object3D, Texture } from 'three';
import { materialEnvIntensity, materialEnvRotation, materialRefractionRatio, modelNormalMatrix, modelWorldMatrixInverse, uniform } from 'three/tsl';
import type { WebGPURenderer } from 'three/webgpu';

/**
 * three.js 0.186 works out everything a shader reads anew for every object it draws. In the town that is some ninety
 * nodes, twenty values and fourteen textures for each of a hundred and fifty tiles, though tiles with one shader differ
 * by where they stand and by nothing else: most of the page's own time in a frame went there.
 *
 * `refreshOwn` leaves three.js its whole work for the first object of every shader and material in a picture. That
 * one brings the lights, the shadow maps and the camera up to date, and tells whether anything the objects share has
 * changed (its values and textures against those of the last picture). For the others only what is their own is worked
 * out: the matrices and what `perObject` numbers say; and nothing at all for one that stands where it stood.
 *
 * What an object brings along otherwise (`onObjectUpdate`) is worked out for every object, with its textures, unless
 * it is marked by `plainValue`. A shader with something in it this file does not know stays with three.js altogether.
 *
 * On a three.js update: `Renderer._renderObjectDirect` (what the kinds of refresh do), `Bindings._update`,
 * `Textures._destroyTexture`, and the nodes `study` names. `tools/refresh-check.cjs` proves it in the browser: it
 * works out what was left out and must find nothing to send.
 */

type When = 'none' | 'frame' | 'render' | 'object' | null;
/** three.js' nodes, as far as they are asked here */
interface Part {
  type: string;
  getUpdateType(): When;
  getUpdateBeforeType(): When;
  isUniformGroup?: boolean;
  isUniformNode?: boolean;
  isTextureNode?: boolean;
  scope?: string;
  /** `ReferenceNode`: whose property it reads; null = the drawn object's */
  object?: object | null;
  /** the uniform a `ReferenceNode`, a `ModelNode`, a `VelocityNode` writes */
  node?: object;
  uniformNode?: object;
  previousModelWorldMatrix?: object;
  value?: unknown;
  [plain]?: boolean;
}
interface Slot {
  offset: number;
  itemSize: number;
  nodeUniform: { node: object };
}
interface Binding {
  groupNode: { shared: boolean; updateType: When };
  isNodeUniformsGroup?: boolean;
  isSampler?: boolean;
  /** a texture the shader writes (three.js `SampledTexture.store`) */
  store?: boolean;
  uniforms: Slot[];
  /** the block's values as they are on the GPU */
  values: number[];
  updateRanges: unknown[];
  update(): boolean;
  clearUpdateRanges(): void;
  texture: Texture | null;
  version: number;
  generation: number | null;
}
interface Group {
  bindings: Binding[];
  /** a texture in it was freed: it has to be made again */
  [gone]?: boolean;
}
interface State {
  updateNodes: Part[];
  updateBeforeNodes: Part[];
  updateAfterNodes: Part[];
}
interface Drawn {
  object: Object3D & { material?: object };
  material: Material;
  getNodeBuilderState(): State;
  getBindings(): Group[];
  [mine]?: Own;
}
interface Frame {
  renderId: number;
  updateNode(n: Part): void;
}
interface Inside {
  _nodes: { nodeFrame: Frame; needsRefresh(r: Drawn): number };
  _geometries: { updateForRender(r: Drawn): void };
  _bindings: { updateForRender(r: Drawn): void; _update(g: Group, all: Group[]): void };
  _textures: { has(t: Texture): boolean; get(t: Texture): { bindGroups?: Iterable<Group> }; _destroyTexture(t: Texture): void };
  backend: { updateBinding(b: Binding): void };
}

const plain = Symbol('plain value'), gone = Symbol('bind group gone'), mine = Symbol('own refresh');
/** `RenderObjectRefreshType`; and ours, which three.js draws like any other and only asks to end what it began */
const NONE = 0, FULL = 2, OWN = 3;

/** Says that a value set per object is nothing but a value: working it out changes no texture and no other object's. */
export function plainValue<T>(node: T): T {
  (node as { [plain]?: boolean })[plain] = true;
  return node;
}
/** a number each object brings along: an object at rest is left alone for as long as it stays the same */
export const perObject = (pick: (object: Object3D | null) => number) => plainValue(uniform(0).onObjectUpdate(({ object }: { object: Object3D | null }) => pick(object)));

/** what is known of a built shader */
interface Shader {
  /** worked out for every object */
  each: Part[];
  /** the uniforms that differ from object to object */
  own: Set<object>;
  /** … of those the plain numbers, and the matrix of the picture before (for the motion vectors) */
  numbers: Part[];
  before: object | null;
  /** its textures may be other ones for the next object */
  pictures: boolean;
  /** may an object at rest be left alone? */
  rests: boolean;
  /** by material, and by the material it stands in for (a shadow map's) */
  shared: WeakMap<object, WeakMap<object, Shared>>;
}
/** what the objects of one shader and material have in common */
interface Shared {
  render: number;
  lead: Drawn | null;
  /** counted up when a shared value or texture is another one */
  values: number;
  textures: number;
  last: number[];
  seen: unknown[];
}
interface Own {
  state: State;
  source: object;
  shader: Shader | null;
  shared: Shared;
  /** its own bind groups, their uniform blocks and textures; `odd`: there is something else in them */
  groups: Group[];
  blocks: Binding[];
  samplers: Binding[];
  odd: boolean;
  /** what it was last worked out for (`Shared.values`, `.textures`) */
  values: number;
  textures: number;
  /** where it stood, and whether the block says so for the picture before as well */
  at: Float64Array;
  settled: boolean;
  before: { block: Binding; offset: number } | null;
  numbers: unknown[];
}

const COMMON = new Set<unknown>([materialEnvIntensity, materialEnvRotation, materialRefractionRatio]);
const BY_MATRIX = new Set<unknown>([modelNormalMatrix, modelWorldMatrixInverse]);

/** Sorts what a shader reads; null: there is something in it that is not known here. */
export function study(state: State): Shader | null {
  const s: Shader = { each: [], own: new Set(), numbers: [], before: null, pictures: false, rests: true, shared: new WeakMap() };
  for (const n of state.updateNodes) {
    const when = n.getUpdateType();
    if (when !== 'object') {
      // (three.js works these out once a picture, for whichever object comes first: unless they look at that object)
      if ((when === 'frame' || when === 'render') && (Object.hasOwn(n, 'updateReference') || n.object === null)) return null;
      continue;
    }
    if (n.isUniformGroup) continue;
    s.each.push(n);
    if (n.type === 'ModelNode') {
      s.own.add(n.uniformNode!);
      if (n.scope === 'viewPosition') s.rests = false;
    } else if (n.type === 'VelocityNode') s.own.add((s.before = n.previousModelWorldMatrix!));
    else if (BY_MATRIX.has(n)) s.own.add(n);
    else if (COMMON.has(n) || n.type === 'MaterialReferenceNode' || (n.isTextureNode && !Object.hasOwn(n, 'update'))) continue;
    else if (n.type === 'ReferenceNode' || n.type === 'ReferenceBaseNode') {
      if (n.object === null) (s.rests = false), s.own.add(n.node!);
    } else if (n.isUniformNode) {
      s.own.add(n);
      if (!n[plain]) (s.rests = false), (s.pictures = true);
      else if (typeof n.value === 'number') s.numbers.push(n);
      else s.rests = false;
    } else return null;
  }
  for (const n of state.updateBeforeNodes) if (n.getUpdateBeforeType() === 'object' || Object.hasOwn(n, 'updateReference')) return null;
  if (state.updateAfterNodes.some((n) => n.type !== 'VelocityNode')) s.rests = false;
  return s;
}

/** Puts it into the renderer; `on` = false: three.js does all of it again, as it is (to compare). */
export function refreshOwn(renderer: WebGPURenderer): { on: boolean } | null {
  const inside = renderer as unknown as Inside, { _nodes: nodes, _bindings: bindings, _geometries: geometries, _textures: textures, backend } = inside;
  if (!nodes || !bindings || !geometries || !textures || [nodes.needsRefresh, bindings.updateForRender, bindings._update, geometries.updateForRender, textures._destroyTexture].some((f) => typeof f !== 'function')) return null;
  const live = { on: true };
  const shaders = new WeakMap<State, { shader: Shader | null }>();

  const look = (r: Drawn): Own => {
    const state = r.getNodeBuilderState(), source = r.object.material ?? r.material;
    let known = shaders.get(state);
    if (!known) shaders.set(state, (known = { shader: study(state) }));
    // (an object with several materials is one thing to three.js in a shadow map, whichever of them it draws)
    const shader = Array.isArray(source) ? null : known.shader, shared: Shared = { render: -1, lead: null, values: 0, textures: 0, last: [], seen: [] };
    const d: Own = { state, source, shader, shared, groups: [], blocks: [], samplers: [], odd: false, values: -1, textures: -1, at: new Float64Array(16).fill(NaN), settled: false, before: null, numbers: [] };
    if (!shader) return d;
    let by = shader.shared.get(r.material);
    if (!by) shader.shared.set(r.material, (by = new WeakMap()));
    d.shared = by.get(source) ?? shared;
    by.set(source, d.shared);
    for (const g of r.getBindings()) {
      if (g.bindings[0]?.groupNode.shared === true) continue;
      d.groups.push(g);
      for (const b of g.bindings) {
        if (b.isNodeUniformsGroup && b.groupNode.updateType === 'object') {
          d.blocks.push(b);
          for (const u of b.uniforms) if (u.nodeUniform.node === shader.before) d.before = { block: b, offset: u.offset };
        } else if (b.isSampler && b.store !== true) d.samplers.push(b); // (how it is bound counts, not what it is: the town's table is a StorageTexture that is only read)
        else d.odd = true;
      }
    }
    return d;
  };

  /** Does it stand where it stood, with the numbers it had? (Asked once for every time it is drawn.) */
  const still = (d: Own, object: Object3D, frame: Frame) => {
    const m = (object.matrixWorld as Matrix4).elements, { at, before } = d;
    let same = true;
    for (let i = 0; i < 16; i++) if (at[i] !== m[i]) (same = false), (at[i] = m[i]);
    if (!same) d.settled = false;
    else if (!d.settled) {
      d.settled = true;
      if (before) for (let i = 0; i < 16; i++) if (before.block.values[before.offset + i] !== m[i]) d.settled = false;
    }
    const { numbers } = d.shader!;
    for (let i = 0; i < numbers.length; i++) {
      frame.updateNode(numbers[i]);
      if (d.numbers[i] !== numbers[i].value) (same = false), (d.numbers[i] = numbers[i].value);
    }
    return same && d.settled;
  };

  /** Is what the objects share what it was in the last picture? `d` has just been worked out in full. */
  const compare = (d: Own) => {
    const { shared: w, shader } = d;
    let k = 0, other = false;
    for (const b of d.blocks) for (const { offset, itemSize, nodeUniform } of b.uniforms) {
      if (shader!.own.has(nodeUniform.node)) continue;
      for (let i = 0; i < itemSize; i++, k++) if (w.last[k] !== b.values[offset + i]) (other = true), (w.last[k] = b.values[offset + i]);
    }
    if (other) w.values++;
    if (!shader!.pictures) {
      k = 0, other = false;
      for (const b of d.samplers) for (const v of [b.texture, b.version, b.generation]) {
        if (w.seen[k] !== v) (other = true), (w.seen[k] = v);
        k++;
      }
      if (other) w.textures++;
    }
  };

  const done = (d: Own) => {
    d.values = d.shared.values;
    d.textures = d.shared.textures;
    for (const g of d.groups) g[gone] = false;
  };

  const ask = nodes.needsRefresh;
  nodes.needsRefresh = function (r) {
    const type = ask.call(this, r);
    if (type !== FULL || !live.on) return type;
    let d = r[mine];
    if (!d || d.state !== r.getNodeBuilderState() || d.source !== (r.object.material ?? r.material)) r[mine] = d = look(r);
    const { shader, shared: w } = d;
    if (!shader) return FULL;
    const frame = this.nodeFrame, rests = still(d, r.object, frame);
    if (w.render !== frame.renderId) {
      w.render = frame.renderId;
      w.lead = r;
      return FULL;
    }
    if (d.values < 0) {
      done(d);
      return FULL;
    }
    geometries.updateForRender(r);
    const whole = d.odd || shader.pictures || d.textures !== w.textures || d.groups.some((g) => g[gone]);
    if (!whole && rests && shader.rests && d.values === w.values) return NONE;
    for (const n of shader.each) frame.updateNode(n);
    if (whole) {
      const all = r.getBindings();
      for (const g of d.groups) bindings._update(g, all);
    } else
      for (const b of d.blocks) {
        if (b.update()) backend.updateBinding(b);
        if (b.updateRanges.length > 0) b.clearUpdateRanges();
      }
    done(d);
    return OWN;
  };

  const update = bindings.updateForRender;
  bindings.updateForRender = function (r) {
    update.call(this, r);
    const d = r[mine];
    if (d?.shared.lead !== r) return;
    d.shared.lead = null;
    compare(d);
    done(d);
  };

  const destroy = textures._destroyTexture;
  textures._destroyTexture = function (t) {
    // (its bind groups are emptied: whoever has one makes it again)
    if (this.has(t)) for (const g of this.get(t).bindGroups ?? []) g[gone] = true;
    destroy.call(this, t);
  };
  return live;
}
