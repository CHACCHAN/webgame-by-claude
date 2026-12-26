import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, StorageTexture, WebGPURenderer, WGSLNodeBuilder } from 'three/webgpu';
import { attribute, ivec2, modelViewPosition, mrt, output, renderGroup, texture, textureLoad, uniform, uniformArray, vec3, velocity } from 'three/tsl';
import { perObject, plainValue, refreshOwn } from './ownRefresh';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * three.js itself draws a scene here, with its own shaders, uniform blocks and bind groups; only the graphics card is
 * a stand-in that remembers what was sent to it. What a draw would have read (every value of its blocks as they lie
 * on the card, its textures and how new they are, its vertices) is the picture: it must be the same whether three.js
 * works everything out for every object or `ownRefresh` leaves out what has not changed.
 */
class Card {
  readonly isWebGPUBackend = true;
  readonly coordinateSystem = THREE.WebGPUCoordinateSystem;
  readonly log: string[] = [];
  /** what the writer of shaders asks about a texture */
  readonly utils = { getTextureSampleData: () => ({ samples: 1, primarySamples: 1, isMSAA: false }) };
  /** what went to the card: uniform blocks, bind groups */
  writes = 0;
  pass = '';
  private readonly data = new WeakMap<object, Record<string, unknown>>();
  private readonly memory = new WeakMap<object, Float32Array>();
  private readonly groups = new WeakMap<object, { block?: object; texture?: THREE.Texture; place?: number }[]>();
  private readonly uploaded = new WeakMap<object, number>();
  /** a texture's place on the card: another one after it was freed; a bind group goes on pointing to the old one */
  private readonly made = new WeakMap<object, number>();
  private count = 0;

  constructor(readonly canvas: object) {
    for (const k of ['setXRTarget', 'beginRender', 'finishRender', 'createProgram', 'destroyProgram', 'destroySampler', 'generateMipmaps', 'updateSize', 'updateViewport', 'updateTimeStampUID', 'setScissorTest',
      'initRenderTarget', 'deleteBindGroupData', 'destroyUniformBuffer', 'destroyAttribute', 'resetState', 'clear', 'copyFramebufferToTexture', 'getTimestampUID', 'needsRenderUpdate', 'hasFeature', 'hasCompatibility', 'isOccluded', 'getContext'])
      (this as unknown as Record<string, unknown>)[k] = () => undefined;
  }
  async init() {}
  get(o: object) {
    let d = this.data.get(o);
    if (!d) this.data.set(o, (d = {}));
    return d;
  }
  has(o: object) {
    return this.data.has(o);
  }
  delete(o: object) {
    this.data.delete(o);
  }
  getDomElement() {
    return this.canvas;
  }
  getDrawingBufferSize() {
    return new THREE.Vector2(64, 64);
  }
  getClearColor() {
    return { r: 0, g: 0, b: 0, a: 1 };
  }
  getRenderCacheKey(r: N) {
    return `${r.material.id}`;
  }
  createNodeBuilder(o: N, renderer: N) {
    return new WGSLNodeBuilder(o, renderer);
  }
  createRenderPipeline(r: N) {
    this.get(r.pipeline).pipeline = {};
  }
  updateSampler(b: N) {
    return `${b.texture.wrapS}`;
  }
  createTexture(t: THREE.Texture) {
    this.made.set(t, ++this.count);
    this.updateTexture(t);
  }
  createDefaultTexture = this.createTexture;
  updateTexture(t: THREE.Texture) {
    this.uploaded.set(t, t.version);
  }
  destroyTexture(t: THREE.Texture) {
    this.made.delete(t);
    this.data.delete(t);
  }
  private vertices = (a: N) => void this.uploaded.set(a.data ?? a, a.version);
  createAttribute = this.vertices;
  createIndexAttribute = this.vertices;
  createStorageAttribute = this.vertices;
  updateAttribute = this.vertices;
  createUniformBuffer(b: N) {
    this.memory.set(b, new Float32Array(b.byteLength / 4));
  }
  updateBinding(b: N) {
    const to = this.memory.get(b)!, from = b.buffer as Float32Array;
    this.writes++;
    if (!b.updateRanges.length) to.set(from);
    for (const { start, count } of b.updateRanges) to.set(from.subarray(start, start + count), start);
  }
  createBindings = (g: N) => void this.groups.set(g, g.bindings.map((b: N) => (b.isUniformBuffer ? { block: b } : { texture: b.texture, place: this.made.get(b.texture) })));
  updateBindings(g: N) {
    this.writes++;
    this.createBindings(g);
  }
  draw(r: N) {
    const at = [this.pass, r.object.name || r.object.type, r.material.name || r.material.type];
    for (const g of r.getBindings()) for (const { block, texture: t, place } of this.groups.get(g)!) {
      if (block) at.push(Array.from(this.memory.get(block)!).join());
      else at.push(`${t!.name}@${this.uploaded.get(t!)}${place === this.made.get(t!) ? '' : ' (freed)'}`);
    }
    for (const a of r.getAttributes()) at.push(`${a.name}@${this.uploaded.get(a.data ?? a)}/${a.version}`);
    this.log.push(at.join('|'));
  }
}

function dice(seed: number) {
  let s = seed;
  const next = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s / 4294967296);
  return { next, under: (n: number) => Math.floor(next() * n), often: (p: number) => next() < p };
}

const picture = (name: string) => {
  const t = new THREE.DataTexture(new Uint8Array([10, 20, 30, 255]), 1, 1);
  t.name = name;
  t.needsUpdate = true;
  return t;
};

/** A small town: every kind of value the game's materials bring along, three to five things of each. */
function town() {
  const scene = new THREE.Scene(), pictures = ['brick', 'glass', 'sign', 'leaf'].map(picture), level = uniform(0.5), wet = uniform(0.1), street = [new THREE.Vector4(1, 2, 3, 4), new THREE.Vector4(5, 6, 7, 8)], own = [new THREE.Vector4(4, 3, 2, 1)], feed = new THREE.RenderTarget(8, 8);
  feed.texture.name = 'feed';
  const make = (name: string, colour: () => N, m: N = new MeshStandardNodeMaterial()): THREE.Material => {
    m.name = name;
    m.colorNode = colour();
    return m;
  };
  const wall = texture(pictures[0]), leaves = texture(pictures[3]), table = new StorageTexture(2, 2);
  table.name = 'table';
  // (as `vegetation.ts` has it: the value is worked out per object, and the texture is changed on the way)
  const kin: N = (uniform(0) as N).onObjectUpdate(({ object }: N) => ((leaves.value = object.userData.leaf), object.userData.tone));
  const axis: N = plainValue(uniform(new THREE.Vector3()) as N).onObjectUpdate(({ object }: N) => object.userData.axis);
  const mask = perObject((o) => (o?.userData.mask as number) ?? 0);
  const materials: Record<string, THREE.Material> = {
    walls: make('walls', () => (wall as N).rgb.mul(level).add(mask).mul(wet)),
    solids: make('solids', () => vec3(level, wet, (uniformArray(street) as N).setGroup(renderGroup).element(1).x).add((textureLoad(table, ivec2(0, 0)) as N).rgb)), // (as the town's light: written elsewhere, only read here)
    trees: make('trees', () => (leaves as N).rgb.mul(kin)),
    cars: make('cars', () => axis.mul(wet)),
    boards: make('boards', () => (uniformArray(own) as N).element(0).xyz.mul(level), new MeshBasicNodeMaterial()),
    near: make('near', () => (modelViewPosition as N).mul(0.01).add(attribute('position', 'vec3')), new MeshBasicNodeMaterial()),
    plain: Object.assign(new THREE.MeshStandardMaterial({ map: pictures[2], roughness: 0.4, alphaTest: 0.5 }), { name: 'plain' }),
    glass: Object.assign(new THREE.MeshStandardMaterial({ map: feed.texture, transparent: true, opacity: 0.5, side: THREE.DoubleSide, alphaTest: 0.2 }), { name: 'glass' }),
    // (one shader in the shadow map, a value each)
    stone: Object.assign(new THREE.MeshStandardMaterial({ alphaTest: 0.5 }), { name: 'stone' }),
    wood: Object.assign(new THREE.MeshStandardMaterial({ alphaTest: 0.3 }), { name: 'wood' }),
  };
  const things: THREE.Mesh[] = [], boxes = [new THREE.BoxGeometry(1, 1, 1), new THREE.BoxGeometry(2, 1, 1)];
  const root = new THREE.Group();
  root.name = 'root';
  scene.add(root);
  for (const [k, m] of Object.entries(materials)) for (let i = 0; i < 4; i++) {
    const thing = new THREE.Mesh(boxes[i % 2], m);
    thing.name = `${k}-${i}`;
    thing.position.set(i * 3 - 4, 0, -Object.keys(materials).indexOf(k) * 2);
    thing.castShadow = thing.receiveShadow = true;
    Object.assign(thing.userData, { mask: i, tone: 0.1 * i, leaf: pictures[i % 3], axis: new THREE.Vector3(i, 0, 1) });
    (i === 3 ? root : scene).add(thing);
    things.push(thing);
  }
  // (two materials on one thing: in the shadow map they are one thing to three.js, with the value of the one drawn last)
  const both = new THREE.Mesh(boxes[0], [materials.stone, materials.wood]);
  both.name = 'both';
  both.position.set(3, 2, -9);
  both.castShadow = true;
  scene.add(both);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(5, 9, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(32, 32);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 90 }).updateProjectionMatrix();
  scene.add(sun, new THREE.HemisphereLight(0x223344, 0x111111, 1));
  const eyes = [[0, 3, 12], [9, 2, 0]].map(([x, y, z]) => {
    const c = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
    c.position.set(x, y, z);
    c.lookAt(0, 0, -6);
    return c;
  });
  return { scene, things, root, table, materials, pictures, level, wet, street, own, sun, eyes, wall, boxes, feed };
}

/** what happens between two pictures: the same for the same dice */
function happen(t: ReturnType<typeof town>, d: ReturnType<typeof dice>) {
  const any = <T>(list: T[]) => list[d.under(list.length)], one = (m: string) => any(t.things.filter((x) => x.material === t.materials[m])).userData;
  const events: [number, () => void][] = [
    [0.5, () => any(t.things).position.setX(d.next() * 6)],
    [0.06, () => t.root.position.setY(d.next())],
    [0.2, () => void (any(t.things).visible = d.often(0.6))],
    [0.12, () => void (t.level.value = d.next())],
    [0.08, () => void (t.wet.value = d.next())],
    [0.2, () => void (one('walls').mask = d.under(9))],
    [0.1, () => void (one('trees').tone = d.next())],
    [0.1, () => void (one('trees').leaf = any(t.pictures))],
    [0.1, () => one('cars').axis.setX(d.next())],
    [0.08, () => void (any(t.pictures).needsUpdate = true)],
    [0.06, () => t.table.dispose()],
    [0.04, () => any(t.pictures).dispose()],
    [0.06, () => t.feed.setSize(4 + d.under(9), 8)],
    [0.06, () => void (t.wall.value = any(t.pictures))],
    [0.06, () => t.street[1].setX(d.next())],
    [0.06, () => t.own[0].setY(d.next())],
    [0.08, () => void ((t.materials.plain as THREE.MeshStandardMaterial).roughness = d.next())],
    [0.06, () => (t.materials.glass as THREE.MeshStandardMaterial).color.setRGB(d.next(), 0.2, 0.3)],
    [0.1, () => void (t.materials.wood.alphaTest = 0.1 + d.next() * 0.5)],
    [0.06, () => void ((t.materials.plain as THREE.MeshStandardMaterial).map = any(t.pictures))],
    [0.05, () => void (any(t.things).material = any(Object.values(t.materials)))],
    [0.05, () => void (t.boxes[0].getAttribute('position').needsUpdate = true)],
    // (one that was never drawn stands in front of the others, and a picture they share was freed)
    [0.1, () => {
      const { plain, walls } = t.materials, old = any(t.things.filter(({ material: m }) => m === plain || m === walls)), young = old.clone();
      young.name = `${old.name}+`;
      young.position.set(d.next(), 1, 8);
      young.userData = { ...old.userData, axis: new THREE.Vector3(1, 1, 1) };
      t.scene.add(young);
      t.things.push(young);
      if (d.often(0.7)) (old.material === walls ? t.wall.value : (plain as THREE.MeshStandardMaterial).map!).dispose();
    }],
    [0.1, () => t.sun.position.setX(d.next() * 8)],
    [0.1, () => void (t.sun.shadow.autoUpdate = d.often(0.5))],
    [0.3, () => (t.eyes[0].position.setX(d.next() * 5), void 0)],
    [0.1, () => ((t.eyes[0].fov = 50 + d.next() * 20), t.eyes[0].updateProjectionMatrix())],
  ];
  for (const [often, act] of events) if (d.often(often)) act();
}

/** `frames` pictures of the town, as the card would have drawn them */
async function film(seed: number, frames: number, on: boolean, spoil?: (r: N) => void, quiet = false) {
  const globals = globalThis as unknown as { self?: unknown }, had = 'self' in globals, was = globals.self, complaints: string[] = [];
  // (three.js draws on with a stand-in shader when one could not be written, and only says so)
  const said = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')].map((spy) => spy.mockImplementation((...a) => void complaints.push(a.map(String).join(' '))));
  globals.self = { requestAnimationFrame: () => 0, cancelAnimationFrame() {} };
  try {
    const canvas = { width: 64, height: 64, style: {}, addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement;
    const renderer = new WebGPURenderer({ canvas }), card = new Card(canvas), inside = renderer as unknown as N;
    inside.backend = card;
    await renderer.init();
    renderer.shadowMap.enabled = true;
    const live = refreshOwn(renderer)!;
    live.on = on;
    spoil?.(renderer);
    const t = town(), d = dice(seed), target = new THREE.RenderTarget(64, 64, { count: 2 });
    target.textures[0].name = 'output', target.textures[1].name = 'velocity';
    renderer.setRenderTarget(target);
    renderer.setMRT(mrt({ output, velocity }) as never);
    const kinds = { whole: 0, own: 0, none: 0 }, ask = inside._nodes.needsRefresh;
    inside._nodes.needsRefresh = function (r: N) {
      const type = ask.call(this, r);
      kinds[type === 0 ? 'none' : type === 3 ? 'own' : 'whole']++;
      return type;
    };
    for (let i = 0; i < frames; i++) {
      inside._nodes.nodeFrame.update();
      if (i && !quiet) happen(t, d);
      card.pass = `picture ${i}`;
      renderer.render(t.scene, t.eyes[0]);
      // (the reflections: from elsewhere, not every time)
      if (i % 3 === 1) (card.pass = `picture ${i} from the side`), renderer.render(t.scene, t.eyes[1]);
    }
    return { log: card.log, writes: card.writes, kinds, complaints };
  } finally {
    for (const spy of said) spy.mockRestore();
    if (had) globals.self = was;
    else delete globals.self;
  }
}

/** the first draw that read something else */
const firstDifference = (a: string[], b: string[]) => {
  const k = a.findIndex((x, i) => x !== b[i]);
  if (k < 0) return a.length === b.length ? null : `${a.length} draws against ${b.length}`;
  const x = a[k].split('|'), y = (b[k] ?? '').split('|'), j = x.findIndex((v, i) => v !== y[i]);
  return `${x.slice(0, 3).join(' | ')}: [${j}] ${x[j].slice(0, 300)} ≠ ${y[j]?.slice(0, 300)}`;
};

describe('leaving out what has not changed for an object', () => {
  it('sends the card the same as three.js does by itself, whatever happens between the pictures', async () => {
    for (const seed of [1, 2, 3]) {
      const whole = await film(seed, 60, false), ours = await film(seed, 60, true);
      expect(whole.complaints).toEqual([]);
      expect(whole.log.filter((l) => l.includes('(freed)'))).toEqual([]);
      expect(firstDifference(whole.log, ours.log)).toBeNull();
      expect(whole.log.length).toBeGreaterThan(1500);
      expect(ours.kinds.none + ours.kinds.own).toBeGreaterThan(ours.kinds.whole * 0.5);
    }
  }, 60000);

  it('leaves alone what stands still, also where a shader reads a table that others write', async () => {
    const { kinds, complaints } = await film(1, 20, true, undefined, true);
    expect(complaints).toEqual([]);
    expect(kinds.own).toBeLessThan(kinds.none * 0.75);
  }, 60000);
});
