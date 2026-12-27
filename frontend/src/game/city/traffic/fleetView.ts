import * as THREE from 'three';
import type { NodeBuilder } from 'three/webgpu';
import { Fn, abs, cameraPosition, cameraProjectionMatrix, cos, dFdx, dFdy, dot, exp, float, floor, fract, int, max, min, mix, normalLocal, normalWorld, normalize, positionPrevious, positionView, positionWorld, saturate, screenSize, select, sin, smoothstep, step, texture, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { trafficSky } from '../../render/cityLight';
import { DRAW_ORDER } from '../../render/drawOrder';
import { LAMP_GLINT } from '../../render/lampFieldNode';
import { probing } from '../../render/reflectionProbe';
import { wetness } from '../../render/weather';
import { asset } from '../../../files';
import { markChanged } from '../../fx/SpritePool';
import { PLACE, SEAM, STRIDE, readFleet, type Fleet } from './fleetFile';
import { AMBER, HEAD_COOL, HEAD_WARM, RECORD, ROOM, Shell, aglow, before, blink, data, fromBehind, fwd, heads, kind, level, mirrored, more, now, paint, at, tails, taken, turned, vary } from './record';

/**
 * The town's own vehicles from near (`tools/blender/fleet`): real panes with a cabin behind them, lamps with an inside, shut lines. All
 * kinds are one body of corners and one material that reads what a corner is made of from a table; all that are near are one object for
 * the renderer, however many kinds there are: on WebGPU a draw may begin at any triangle and any record, so that object is a list of
 * them (three.js' own way for its `BatchedMesh`, whose matrices are not used here). WebGL 2 cannot begin at a record: there every kind
 * is a mesh of its own.
 * What stands before a pane is drawn after everything else, as a second such object.
 */
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface FleetModels {
  fleet: Fleet;
  atlas: ImageBitmap;
}
export async function loadFleet(): Promise<FleetModels> {
  const get = async (file: string) => {
    const res = await fetch(asset(`/models/traffic/${file}`));
    if (!res.ok || res.headers.get('content-type')?.includes('text/html')) throw new Error(`/models/traffic/${file}: ${res.status}`);
    return res;
  };
  const [bytes, atlas] = await Promise.all([get('fleet.bin').then((r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), get('fleet.webp').then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })), MeshoptDecoder.ready]);
  return { fleet: readFleet(new Uint8Array(bytes), MeshoptDecoder), atlas };
}

const whole = (x: N): N => int(x.mul(32767).add(0.5));
/** m: half a shut line */
const HALF = 0.0021;

/** what all that draws a corner shares: where it is, what it is made of */
class Corners {
  readonly place: N;
  readonly c: N;
  readonly s: N;
  readonly u: N;
  readonly shine: N;
  constructor(head: Fleet['head'], hubs: THREE.Vector4[]) {
    const A = data('fleetA'), B = data('fleetB'), C = data('fleetC'), table = (name: string, list: THREE.Vector4[]): N => (uniformArray(list) as N).setName(name);
    const L = head.looks, look0 = table('fleetColour', L.map((l) => new THREE.Vector4(...l.c, l.paint ? 1 : 0))), look1 = table('fleetSurface', L.map((l) => new THREE.Vector4(l.r, l.m, l.g, l.paint === 2 ? 1 : l.see))), look2 = table('fleetLamp', L.map((l) => new THREE.Vector4(...l.lamp))), look3 = table('fleetGlow', L.map((l) => new THREE.Vector4(...l.glow, 0)));
    const picks = table('fleetPick', head.picks.map((p) => new THREE.Vector4(...p))), hub = table('fleetHub', hubs);
    const code: N = whole(C.w), node: N = code.bitAnd(7), dice: N = code.shiftRight(3), pick: N = picks.element(dice), nth: N = select(pick.z.lessThan(-0.5), taken, floor(fract(more.z.mul(pick.z)).mul(pick.y)).add(pick.w)), dress: N = dice.greaterThan(7).and(dice.lessThan(11));
    const made: N = whole(A.w).add((select as N)(dress, int(nth.add(0.5)), int(0)));
    this.place = Fn((builder: NodeBuilder) => {
      const h: N = hub.element(int(kind.add(0.5)).mul(4).add((max as N)(node.sub(1), int(0)))), on: N = select(node.greaterThan(0), float(1), float(0)).toVar(), o: N = h.xyz.mul(on).toVar();
      const a: N = at.w.mul(on).toVar(), b: N = fwd.w.mul(on).mul(h.w).toVar(), ca: N = cos(a).toVar(), sa: N = sin(a).toVar(), cb: N = cos(b).toVar(), sb: N = sin(b).toVar();
      const spin = (v: N): N => {
        const y: N = v.y.mul(ca).sub(v.z.mul(sa)), z: N = v.y.mul(sa).add(v.z.mul(ca)).toVar();
        return vec3(v.x.mul(cb).add(z.mul(sb)), y, z.mul(cb).sub(v.x.mul(sb)));
      };
      const p: N = spin(A.xyz.mul(32767 / PLACE).sub(o)).add(o).toVar(), n: N = spin(B.xyz).toVar();
      p.y.addAssign(p.z.mul(more.x).add(p.x.mul(more.y)).mul(float(1).sub(on)));
      normalLocal.assign(turned(n));
      if (builder.renderer.getMRT()?.has('velocity')) positionPrevious.assign(before(p));
      return now(p);
    })();
    const colour: N = look0.element(made), surface: N = look1.element(made), lamp: N = look2.element(made), glow: N = look3.element(made);
    // (four numbers at a time: WebGPU hands a fragment shader sixteen things)
    // (what the road throws up lies on the paint below the doors' middle, on one more than on another: a black car's flank is no hole)
    const dust: N = smoothstep(0.62, 0.14, A.y.mul(32767 / PLACE)).mul(fract(more.z.mul(37.7)).pow(3).mul(0.13).add(0.012));
    // (a wheel stands in its house: half of what lights a flank does not come to it, and white rims in a dark street are a toy's)
    this.c = vary(vec4(mix(colour.xyz.mul(select(node.greaterThan(0), float(0.68), float(1))), mix(paint.xyz, vec3(0.115, 0.105, 0.092), dust), colour.w), colour.w));
    this.s = vary(vec4(surface.x, max(surface.y, colour.w.mul(paint.w).mul(0.7)), surface.z, surface.w));
    this.u = vary(vec4(C.x.add(select(dress, float(0), nth.mul(pick.x))), C.y, C.z.mul(SEAM), B.w));
    const right: N = step(A.x, 0), turns: N = select(blink.greaterThan(1.5), float(1), select(blink.greaterThan(0.5), right, select(blink.lessThan(-0.5), float(1).sub(right), float(0))));
    const white: N = mix(vec3(HEAD_COOL.r, HEAD_COOL.g, HEAD_COOL.b), vec3(HEAD_WARM.r, HEAD_WARM.g, HEAD_WARM.b), step(0.62, more.z)).mul(2.3);
    const burns: N = white.mul(lamp.x.mul(heads)).add(vec3(0.9, 0.03, 0.02).mul(lamp.y.mul(tails).add(lamp.z.mul(smoothstep(0.4, 1, tails)).mul(1.5)))).add(vec3(AMBER.r, AMBER.g, AMBER.b).mul(lamp.w.mul(turns).mul(1.5)));
    const glows: N = glow.x.mul(aglow).add(glow.y).add(glow.z.mul(float(1).sub(taken))).mul(level('glow'));
    this.shine = vary(vec4(burns.add(colour.xyz.mul(glows)), fromBehind(B.xyz, A.y.mul(32767 / PLACE))));
  }
}

/** the texels' size on the surface (m), for a line that is thinner than one */
const footprint = (): N => positionView.z.negate().div((cameraProjectionMatrix as N).element(1).y.mul(screenSize.y).mul(0.5));

/** three.js takes a list of draws for a `BatchedMesh` and would lay that one's matrices over ours */
abstract class Listed extends Shell {
  override setupPosition(builder: NodeBuilder) {
    const o = (builder as unknown as { object: { isBatchedMesh?: boolean } }).object, was = o.isBatchedMesh;
    o.isBatchedMesh = false;
    try {
      return super.setupPosition(builder);
    } finally {
      o.isBatchedMesh = was;
    }
  }
}

class SolidMaterial extends Listed {
  protected readonly shine: N;
  protected readonly image: N;
  constructor(k: Corners, map: THREE.Texture) {
    super({ clearcoatRoughness: 0.05 });
    this.name = 'town-fleet';
    this.userData.mirrors = probing();
    this.userData.lampGlint = LAMP_GLINT;
    this.positionNode = k.place;
    const t: N = texture(map, k.u.xy).toVar(), d: N = k.u.z.toVar(), sky: N = k.u.w.toVar(), px: N = max(footprint(), vec2(dFdx(d), dFdy(d)).length()).toVar();
    // a shut line, as wide as it is and no darker than the part of the pixel it takes; and the soft shade on the rolled edges beside it
    const line: N = min(saturate(px.mul(0.5).add(HALF).sub(d).div(px)), min(float(1), float(2 * HALF).div(px))).toVar(), beside: N = exp(max(d.sub(HALF), 0).div(-0.0035)).mul(0.42).mul(saturate(float(0.009).div(px))).mul(float(1).sub(line));
    const open: N = float(1).sub(line.mul(0.93)).mul(float(1).sub(beside)).toVar(), here: N = sky.pow(0.8).toVar();
    // (what is stuck on the paint: the picture where its alpha says so, else the paint)
    // (what stands in a cabin or a wheel house is shaded from the lamps and the sun too, which know nothing of its roof: `here`)
    const base: N = mix(k.c.xyz.mul(mix(t.rgb, vec3(1), k.s.w)), t.rgb, k.s.w.mul(t.a)).toVar(), albedo: N = base.mul(open).mul(mix(here.mul(0.75).add(0.25), here.mul(0.55).add(0.45), k.c.w)).toVar();
    this.colorNode = albedo as never;
    this.metalnessNode = k.s.y as never;
    this.roughnessNode = k.s.x.mul(float(1).sub(wetness.mul(0.25))) as never;
    this.clearcoatNode = k.c.w.mul(open) as never;
    // (under its clear coat paint has no gloss of its own: with it a dark car stood in a haze of sky, and with a sixth of it a black door in the
    // low sun was as light as a grey bumper)
    this.specularIntensityNode = float(1).sub(k.c.w.mul(0.97)) as never;
    // (bare metal has no coat; the flakes in a paint lie under one)
    this.image = mirrored(k.s.z.mul(open).mul(smoothstep(0.05, 0.55, sky)).mul(float(1).sub(k.s.y.mul(float(1).sub(k.c.w)))), 1, true, { colour: albedo.mul(k.s.y).mul(smoothstep(0.02, 0.6, sky)), rough: k.s.x });
    this.shine = k.shine.xyz.mul(t.rgb);
    this.emissiveNode = albedo.mul(k.shine.w) as never;
    this.aoNode = trafficSky().mul(here) as never;
  }
}

/** glass: what it mirrors lies over what one sees through it, and more so the flatter one looks */
class PaneMaterial extends Listed {
  protected readonly shine: N;
  protected readonly image: N;
  constructor(k: Corners) {
    super({ transparent: true, premultipliedAlpha: true });
    this.name = 'town-panes';
    this.userData.mirrors = probing();
    this.userData.lampGlint = 0.05;
    this.positionNode = k.place;
    const n: N = normalize(normalWorld), V: N = normalize(cameraPosition.sub(positionWorld)), rim: N = float(1).sub(saturate(abs(dot(n, V)))).pow(5).toVar();
    const hides: N = mix(k.s.w, 1, saturate(rim.mul(1.15).add(0.05))).toVar();
    this.colorNode = k.c.xyz.mul(k.s.w) as never;
    this.opacityNode = hides as never;
    this.metalnessNode = float(0) as never;
    this.roughnessNode = k.s.x as never;
    this.image = mirrored(float(1), 1).mul(1.5);
    this.shine = k.shine.xyz;
    this.aoNode = trafficSky() as never;
  }
  /** (its colour is told as it is to be added: an image must not fade with what the pane hides) */
  setupPremultipliedAlpha(_: NodeBuilder, out: N) {
    return out;
  }
}

type Drawn = THREE.Mesh<THREE.InstancedBufferGeometry> & { isBatchedMesh?: boolean };
/** near vehicles a frame can show */
const MOST = 72;

/** the vehicles near enough to be shown whole: each frame a list of (kind, how fine), each with its record */
export class FleetView {
  readonly group = new THREE.Group();
  /** how many it draws */
  n = 0;
  private glazed = 0;
  private readonly trash: { dispose(): void }[] = [];
  private readonly data = new Float32Array(ROOM * MOST);
  private readonly records: THREE.InstancedInterleavedBuffer;
  private readonly which = new Int32Array(MOST);
  private readonly whole: { mesh: Drawn; starts: Int32Array; counts: Int32Array }[] = [];
  private readonly single: { mesh: Drawn; data: Float32Array; buffer: THREE.InstancedInterleavedBuffer; range: number; n: number }[] = [];
  private readonly ranges: Fleet['ranges'][number];
  private readonly offset: number[] = [];

  /** `types`: which vehicle of the traffic's list each kind of the file is */
  constructor(private readonly files: FleetModels, hubs: THREE.Vector4[], several: boolean) {
    const { fleet, atlas } = files, map = new THREE.Texture(atlas as unknown as HTMLImageElement);
    (map.flipY = false), (map.colorSpace = THREE.SRGBColorSpace), (map.minFilter = THREE.LinearMipmapLinearFilter), (map.anisotropy = 8), (map.needsUpdate = true);
    const nodes = new Corners(fleet.head, hubs), solid = new SolidMaterial(nodes, map), panes = new PaneMaterial(nodes), corners = new THREE.InterleavedBuffer(fleet.corners, STRIDE), index = new THREE.BufferAttribute(fleet.index, 1);
    this.group.name = 'traffic-near';
    for (const list of fleet.ranges) this.offset.push(this.offset.length ? this.offset[this.offset.length - 1] + fleet.ranges[this.offset.length - 1].length : 0), void list;
    this.ranges = fleet.ranges.flat();
    this.trash.push(map, solid, panes);
    const geometry = (records: THREE.InstancedInterleavedBuffer) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(index);
      for (const [name, o] of [['position', 0], ['normal', 4], ['fleetA', 0], ['fleetB', 4], ['fleetC', 8]] as const) g.setAttribute(name, new THREE.InterleavedBufferAttribute(corners, 4, o, true));
      RECORD.forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(records, 4, 4 * i)));
      g.instanceCount = 1;
      this.trash.push(g);
      return g;
    };
    const mesh = (g: THREE.InstancedBufferGeometry, m: Shell, name: string) => {
      const o = new THREE.Mesh(g, m as THREE.Material) as Drawn;
      (o.name = name), (o.frustumCulled = false), (o.matrixAutoUpdate = false), (o.receiveShadow = true), (o.renderOrder = m === (panes as Shell) ? 2.5 : DRAW_ORDER.vehicle);
      this.group.add(o);
      return o;
    };
    this.records = new THREE.InstancedInterleavedBuffer(this.data, ROOM, 1);
    // (one far below, so that everything there is is built behind the loading screen)
    (this.data[1] = -4000), (this.data[6] = this.data[8] = 1);
    if (several) {
      const g = geometry(this.records);
      for (const m of [solid, panes]) {
        const o = mesh(g, m, `traffic-near-${m.name}`), starts = new Int32Array(MOST), counts = new Int32Array(MOST);
        Object.assign(o, { isBatchedMesh: true, _matricesTexture: { uuid: 'fleet', version: 0 }, _colorsTexture: null, _indirectTexture: { version: 0 }, _multiDrawStarts: starts, _multiDrawCounts: counts, _multiDrawCount: 1, _multiDrawBytesPerElement: 4 });
        this.whole.push({ mesh: o, starts, counts });
      }
      this.n = 1;
      this.glazed = Number(this.ranges[0].panes > 0);
      this.lists();
    } else this.ranges.forEach((r, range) => {
      const data = this.data.slice(0, ROOM * 24), buffer = new THREE.InstancedInterleavedBuffer(data, ROOM, 1);
      for (const [m, first, count] of [[solid, r.first, r.count - r.panes], [panes, r.first + r.count - r.panes, r.panes]] as const) {
        if (!count) continue;
        const g = geometry(buffer);
        g.setDrawRange(first, count);
        this.single.push({ mesh: mesh(g, m, `traffic-near-${range}`), data, buffer, range, n: 0 });
      }
    });
  }

  begin() {
    this.n = this.glazed = 0;
  }
  /** kind and level: as in the file */
  add(kind: number, lod: number, record: Float32Array) {
    if (this.n >= MOST) return false;
    const range = this.offset[kind] + lod;
    // The draw index selects the vehicle record for both batches. Keep all glazed vehicles in order
    // at the front by moving the displaced roof lamp to the free slot. The pane batch stops at the
    // last glazed vehicle, so it never needs zero-count draws to keep the two lists in sync.
    const row = this.whole.length && this.ranges[range].panes ? this.glazed++ : this.n;
    if (row !== this.n) {
      this.which[this.n] = this.which[row];
      this.data.copyWithin(ROOM * this.n, ROOM * row, ROOM * (row + 1));
    }
    this.which[row] = range;
    this.data.set(record, ROOM * row);
    this.n++;
    return true;
  }
  /** of one that is wrapped only the lamp on its roof: the third level of a kind that has one */
  lamp(kind: number, record: Float32Array) {
    if (this.files.fleet.ranges[kind].length > 2) this.add(kind, 2, record);
  }
  commit() {
    const { n } = this;
    if (this.whole.length) {
      this.lists();
      if (n) markChanged(this.records as unknown as THREE.BufferAttribute, 0, n * ROOM);
      return;
    }
    for (const s of this.single) {
      s.n = 0;
      for (let i = 0; i < n && s.n < 24; i++) if (this.which[i] === s.range) s.data.set(this.data.subarray(ROOM * i, ROOM * (i + 1)), ROOM * s.n++);
      (s.mesh.visible = s.n > 0), (s.mesh.geometry.instanceCount = s.n);
      if (s.n) markChanged(s.buffer as unknown as THREE.BufferAttribute, 0, s.n * ROOM);
    }
  }
  private lists() {
    const { which, ranges } = this;
    this.whole.forEach(({ mesh, starts, counts }, pane) => {
      const n = pane ? this.glazed : this.n;
      mesh.visible = n > 0;
      for (let i = 0; i < n; i++) {
        const r = ranges[which[i]], solid = r.count - r.panes;
        (starts[i] = 4 * (pane ? r.first + solid : r.first)), (counts[i] = pane ? r.panes : solid);
      }
      (mesh as unknown as { _multiDrawCount: number })._multiDrawCount = n;
    });
  }

  /** a kind's corners from a dozen metres on, for whoever measures it */
  shape(kind: number): THREE.BufferGeometry {
    const { corners, index, ranges } = this.files.fleet, r = ranges[kind][1], p = new Float32Array(3 * r.corners), ix: number[] = [], g = new THREE.BufferGeometry();
    for (let i = 0; i < r.corners; i++) for (let k = 0; k < 3; k++) p[3 * i + k] = corners[STRIDE * (r.corner + i) + k] / PLACE;
    for (let i = r.first; i < r.first + r.count; i++) ix.push(index[i] - r.corner);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)), g.setIndex(ix);
    return g;
  }
  dispose() {
    for (const t of this.trash) t.dispose();
    this.group.clear();
  }
}
