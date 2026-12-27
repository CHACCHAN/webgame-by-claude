import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type NodeBuilder } from 'three/webgpu';
import {
  Fn, If, abs, attribute, cross, dFdx, dFdy, dot, float, floor, fract, int, inverseSqrt, ivec2, max, min, mix, normalLocal, normalViewGeometry, positionGeometry, positionPrevious, positionView, renderGroup, saturate, sin, smoothstep, step, texture,
  textureLoad, uniform, varyingProperty, vec2, vec3, vec4, clamp, exp, getDistanceAttenuation,
} from 'three/tsl';
import { markChanged } from '../../fx/SpritePool';
import { lightTransmission } from '../../render/atmosphere';
import { citySky, streetLightAt } from '../../render/cityLight';
import { DRAW_ORDER } from '../../render/drawOrder';
import { grain } from '../../render/grain';
import { lampOcclusion } from '../../render/lampDepthNode';
import { BEAM_SHAPE, FIELD_LAMPS, LAMP_CUT, LAMP_DECAY, LAMP_LIGHT_DROP, LAMP_REACH, TOWN_LAMPS, type LampField } from '../../render/lampField';
import { LAMP_GLINT, eachLamp, fieldUniforms } from '../../render/lampFieldNode';
import { retroreflective } from '../../render/retroreflect';
import { byNight } from '../../render/vegetation';
import { CASTER_LAYER } from '../../render/viewLayers';
import { wetness } from '../../render/weather';
import { FACADE } from '../facade';
import { ACROSS, FLAG, MOST_PIECES, PIECE, type ThingFiles } from './shapes';

/**
 * Draws the small loose things of the streets. A thing is a record of `ROOM` numbers in a texture; a frame's picture is a
 * list of (thing, piece of a shape), one number each, and the corners of the pieces come out of the shapes' table
 * (`shapes.ts`). So whatever stands about is four draw calls:
 *  - what is solid or cut out (leaves) and, from the same list's shorter twin, what of it throws a shadow;
 *  - what is thinner than a pixel or lets light through (spokes, wire, a net, film): blended, for a cut-out of it
 *    flickers wherever frames are not gathered over time;
 *  - the dark under each thing, and its shade in the light of the street lamp that lights its place most (`dark`).
 * No light is added: a lit stand shines as the town's signs do (`FACADE.sign`). Which things, at which level of detail,
 * is `Things.ts`'s business. Buffers and shaders are there from the loading screen on; each list always holds one piece
 * of record 0, far below the ground, so that its shaders are among those built there.
 */
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** things there can be at once (records), pieces a list can hold, things on the move at once */
export const MOST_THINGS = 12288, MOST_DRAWN = 16384, MOST_CAST = 6144, BODIES = 64;
/** texels a record; records side by side in the texture */
const TEXELS = 4, SIDE = 64;
/** numbers a record: where it is + its size; its turn (a quaternion); its colour, which cells its pictures are, m to where it is not drawn any more, 1 + its place among those on the move; half its width and length on the ground, how dark it is under it (`darkness`), its own beat (below 0: a vehicle had it, its plug is pulled and its cloth hangs) */
export const ROOM = 4 * TEXELS;
export const REC = { x: 0, y: 1, z: 2, size: 3, qx: 4, qy: 5, qz: 6, qw: 7, colour: 8, cells: 9, far: 10, body: 11, wide: 12, long: 13, dark: 14, beat: 15 } as const;
/** a thing on the move: where it is and its turn now, the same a frame ago */
export const MOVE = 16;

/** live numbers for a probe: how dark it is under things, and in their shade from a street lamp; the wind in the banners (m); how bright a lit stand is against the signs on the houses */
export const LOOK = { under: 0.7, cast: 0.85, wind: 0.1, lit: 0.5 };
/** `REC.dark`: how dark it is under a thing (0 … 1), how high it stands (m, in steps of 2 cm) and how much of a lamp's light it holds back (0 … 1, in fifteenths) */
export const darkness = (under: number, high: number, dense: number) => Math.round(dense * 15) * 128 + Math.min(127, Math.round(high * 50)) + Math.min(0.99, under * 0.99);

const spotV: N = varyingProperty('vec4', 'vThingSpot'), toneV: N = varyingProperty('vec4', 'vThingTone'), kindV: N = varyingProperty('vec4', 'vThingKind'), patchV: N = varyingProperty('vec4', 'vThingUnder'), sizeV: N = varyingProperty('vec4', 'vThingSize');
/** the eye of the scene pass (in a shadow pass the camera is the light) */
const eyeAt = new THREE.Vector3(), eye: N = (uniform(eyeAt) as N).setGroup(renderGroup);
const clock: N = (uniform(0) as N).setGroup(renderGroup), clockWas: N = (uniform(0) as N).setGroup(renderGroup);
/**
 * A live number all materials share. These are made out here, never inside the view: three.js keeps what such a number is
 * read with for as long as the page is open, and a function made in there holds the view with it, and so the whole town.
 */
const live = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
const windNow = live(() => LOOK.wind), litNow = live(() => LOOK.lit), underNow = live(() => LOOK.under), castNow = live(() => LOOK.cast);
const levelsOf = (l: LampField) => ({ candela: live(() => l.intensity), beam: live(() => l.beam), spill: live(() => l.spill), walls: live(() => (l.hasDepth ? l.shade : 0)) });
/** v turned by a quaternion */
const spin = (q: N, v: N): N => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

/** one list of (thing, piece): a whole number each, thing · `MOST_PIECES` + piece (32-bit floats end at 2^24, which three thousand things were near) */
export class List {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  readonly picks: Uint32Array;
  n = 0;
  private readonly buffer: THREE.InstancedBufferAttribute;
  constructor(name: string, base: THREE.BufferGeometry, material: THREE.Material, readonly most: number) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a);
    this.picks = new Uint32Array(most);
    g.setAttribute('pick', (this.buffer = new THREE.InstancedBufferAttribute(this.picks, 1)));
    g.instanceCount = 1;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }
  /** the pieces of a thing, as many as there is room for */
  add(thing: number, pieces: Uint16Array) {
    const base = thing * MOST_PIECES, { picks } = this;
    let { n } = this;
    for (let i = 0, k = Math.min(pieces.length, this.most - n); i < k; i++) picks[n++] = base + pieces[i];
    this.n = n;
  }
  commit() {
    if (!this.n) this.picks[this.n++] = 0;
    this.mesh.geometry.instanceCount = this.n;
    markChanged(this.buffer, 0, this.n);
  }
}

/** 96 corners without a place: their numbers */
function corners() {
  const g = new THREE.BufferGeometry(), p = new Float32Array(9 * PIECE);
  for (let i = 0; i < 3 * PIECE; i++) p[3 * i] = i;
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9 * PIECE), 3));
  return g;
}
function quad() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export class ThingsView {
  readonly group = new THREE.Group();
  readonly solid: List;
  readonly thin: List;
  readonly under: List;
  readonly casters: List | null;
  readonly records = new Float32Array(MOST_THINGS * ROOM);
  readonly moves = new Float32Array(BODIES * MOVE);
  private readonly recordTexture: THREE.DataTexture;
  private readonly moveTexture: THREE.DataTexture;
  private readonly trash: { dispose(): void }[] = [];

  constructor(files: ThingFiles, { shadows, detail = 3, lamps = null }: { shadows: boolean; detail?: number; lamps?: LampField | null }) {
    const { shapes } = files, data = (a: Float32Array, w: number, h: number) => {
      const t = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.FloatType);
      t.needsUpdate = true;
      this.trash.push(t);
      return t;
    };
    const table = data(shapes.table, shapes.width, shapes.height);
    this.recordTexture = data(this.records, SIDE * TEXELS, MOST_THINGS / SIDE);
    this.moveTexture = data(this.moves, MOVE / 4, BODIES);
    // (record 0 stands for nothing: a place far below)
    this.records.set([0, -4000, 0, 1, 0, 0, 0, 1, 0xffffff, 2048 * 4097, 1, 0, 0.1, 0.1, 0, 0]);
    const picture = (b: ImageBitmap, space: THREE.ColorSpace) => {
      const t = new THREE.Texture(b as unknown as HTMLImageElement);
      (t.flipY = false), (t.colorSpace = space), (t.generateMipmaps = true), (t.minFilter = THREE.LinearMipmapLinearFilter), (t.anisotropy = 4), (t.needsUpdate = true);
      this.trash.push(t);
      return t;
    };
    const pictures = [picture(files.colour, THREE.SRGBColorSpace), picture(files.surface, THREE.NoColorSpace)], base = corners(), flat = quad();
    const place = this.place(table), solid = material(place, pictures, false), thin = material(place, pictures, true), dark = this.dark(lamps, detail > 1 ? TOWN_LAMPS : FIELD_LAMPS);
    this.group.name = 'things';
    const put = (l: List, order: number) => ((l.mesh.renderOrder = order), this.group.add(l.mesh), l);
    this.solid = put(new List('things', base, solid, MOST_DRAWN), DRAW_ORDER.vehicle + 0.06);
    this.thin = put(new List('things-thin', base, thin, MOST_DRAWN / 2), 1.6);
    this.under = put(new List('things-under', flat, dark, MOST_THINGS / 2), 1.4);
    this.casters = shadows ? put(new List('things-shadow', base, solid, MOST_CAST), 0) : null;
    if (this.casters) this.casters.mesh.layers.set(CASTER_LAYER), (this.casters.mesh.castShadow = true);
    this.solid.mesh.receiveShadow = this.thin.mesh.receiveShadow = shadows;
    this.trash.push(solid, thin, dark);
  }

  /** a record's texel */
  private record(thing: N) {
    const at: N = ivec2(thing.mod(SIDE).mul(TEXELS), thing.div(SIDE)).toVar();
    return (k: number): N => (textureLoad(this.recordTexture, at.add(ivec2(k, 0))) as N).toVar();
  }

  /** the vertex stage: a corner of a piece of a thing, in the world */
  private place(table: THREE.Texture): N {
    return Fn((builder: NodeBuilder) => {
      const n: N = int(attribute('pick', 'uint') as N).toVar(), thing: N = n.div(MOST_PIECES).toVar(), piece: N = n.mod(MOST_PIECES).toVar(), k: N = int(positionGeometry.x.add(0.5));
      const c: N = ivec2(piece.mod(ACROSS).mul(6 * PIECE).add(k.mul(2)), piece.div(ACROSS)).toVar();
      const a: N = (textureLoad(table, c) as N).toVar(), b: N = (textureLoad(table, c.add(ivec2(1, 0))) as N).toVar();
      const rec = this.record(thing), at = rec(0), turn = rec(1), look = rec(2), more = rec(3);
      const flags: N = floor(b.w).toVar(), loose: N = fract(b.w).toVar(), is = (bit: number): N => floor(flags.div(2 ** bit)).mod(2);
      const o: N = vec3(at.xyz).toVar(), q: N = vec4(turn).toVar(), o0: N = vec3(at.xyz).toVar(), q0: N = vec4(turn).toVar();
      // (what is bolted to the road stays there when the rest of a post is bent over)
      If(look.w.greaterThan(0.5).and(is(FLAG.bolt).lessThan(0.5)), () => {
        const s: N = int(look.w.sub(0.5)).toVar(), move = (i: number): N => textureLoad(this.moveTexture, ivec2(int(i), s));
        o.assign(move(0).xyz), q.assign(move(1)), o0.assign(move(2).xyz), q0.assign(move(3));
      });
      // the wind in a banner: it swings out from its pole and ripples, more the further from it
      const whole: N = step(0, more.w).toVar(), cloth: N = is(FLAG.cloth).mul(loose).mul(whole).toVar(), level: N = windNow;
      const blown = (t: N): N => {
        const s: N = t.add(more.w.mul(40)), gust: N = sin(s.mul(0.53)).mul(0.5).add(sin(s.mul(0.31).add(1.7)).mul(0.5)).add(0.35);
        return sin(s.mul(3.1).sub(a.x.mul(5)).add(a.y.mul(1.7))).mul(0.55).add(gust.mul(1.1)).mul(cloth).mul(level);
      };
      const p: N = vec3(a.x, a.y, a.z.add(blown(clock))).mul(at.w).toVar(), p0: N = vec3(a.x, a.y, a.z.add(blown(clockWas))).mul(at.w).toVar();
      // the normal: two numbers of 12 bits, an octahedron unfolded
      const e: N = vec2(floor(a.w.div(4096)), a.w.mod(4096)).div(4095 / 2).sub(1).toVar(), up: N = float(1).sub(abs(e.x)).sub(abs(e.y)).toVar(), fold: N = max(up.negate(), 0).toVar();
      const nrm: N = vec3(e.x.sub(step(0, e.x).mul(2).sub(1).mul(fold)), e.y.sub(step(0, e.y).mul(2).sub(1).mul(fold)), up).normalize().toVar();
      normalLocal.assign(spin(q, nrm));
      // (another cell of the picture: by so many of its 2048 px)
      const cell: N = vec2(floor(look.y.div(4096)), look.y.mod(4096)).sub(2048).div(2048).mul(is(FLAG.shift));
      spotV.assign(vec4(b.xy.add(cell), b.z, is(FLAG.cut)));
      const root: N = vec3(floor(look.x.div(65536)), floor(look.x.div(256)).mod(256), look.x.mod(256)).div(255);
      toneV.assign(vec4(root.mul(root), is(FLAG.tint)));
      const P: N = spin(q, p).add(o).toVar();
      kindV.assign(vec4(is(FLAG.leaf), is(FLAG.lit).mul(whole), is(FLAG.retro), saturate(look.z.sub(P.sub(eye).length()).div(look.z.mul(0.13)))));
      if (builder.renderer.getMRT()?.has('velocity')) positionPrevious.assign(spin(q0, p0).add(o0));
      return P;
    })();
  }

  /**
   * The dark under a thing: a soft patch on the ground it stands on, darkest where it touches. By night its shade in the
   * light of the one street lamp that gives its place most, as long as it is high against how high the lamp hangs, by as
   * much as that lamp's share of all the light there: a box dragged over the ground away from the lamp. (The lamps have
   * no shadow maps of what moves: `lampDepth.ts` knows the houses only.)
   */
  private dark(lamps: LampField | null, most: number) {
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    mat.name = 'things-under';
    mat.userData.reactive = 0;
    const SOFT = 0.22, LUMA: N = vec3(0.2126, 0.7152, 0.0722);
    mat.positionNode = Fn(() => {
      const rec = this.record(int(attribute('pick', 'uint') as N).div(MOST_PIECES).toVar()), at = rec(0), turn = rec(1), look = rec(2), more = rec(3);
      const half: N = more.xy.mul(at.w).toVar(), foot: N = vec3(at.xyz).add(vec3(0, 0.06, 0)).toVar(), dense: N = floor(more.z.div(128)).toVar(), high: N = floor(more.z.sub(dense.mul(128))).div(50).mul(at.w).toVar();
      const cast: N = vec2(0).toVar(), share: N = float(0).toVar();
      if (lamps) {
        const all: N = float(0).toVar(), best: N = float(0).toVar(), way: N = vec3(0, 1, 0).toVar(), { candela, beam, spill, walls } = levelsOf(lamps);
        eachLamp(lamps, foot, fieldUniforms(lamps), (fixture, tint, id) => {
          // (what the lamp gives level ground: `LampFieldNode`)
          const up: N = fixture.sub(foot).toVar(), to: N = up.sub(vec3(0, LAMP_LIGHT_DROP, 0)).toVar(), far: N = to.length().max(0.1).toVar(), sine: N = max(to.y, 0).div(far).toVar(), d2: N = up.dot(up).max(0.01).toVar();
          const fade: N = getDistanceAttenuation({ lightDistance: far, cutoffDistance: float(LAMP_REACH), decayExponent: float(LAMP_DECAY) } as never);
          const down: N = max(up.y, 0).div(d2.sqrt()).toVar(), pool: N = min(down.mul(down).mul(down).mul(BEAM_SHAPE).div(d2.add(4)), 1);
          let light: N = candela.mul(fade).mul(mix(spill, 1, smoothstep(0, LAMP_CUT.sine, sine))).mul(sine).add(beam.mul(pool)).mul(dot(tint, LUMA));
          if (lamps.atlas.lampShadows) light = light.mul(float(1).sub(lampOcclusion(lamps, to, far, id).mul(walls)));
          const E: N = light.toVar();
          all.addAssign(E);
          If(E.greaterThan(best), () => {
            best.assign(E), way.assign(to);
          });
        }, most);
        // (the shops' light, and what the sky gives by night)
        const flat: N = way.xz.length().max(0.01).toVar(), away: N = vec3(way.x, 0, way.z).div(flat).negate().toVar();
        share.assign(best.div(all.add(dot(streetLightAt(foot).xyz, LUMA)).add(0.15)).mul(dense.div(15)));
        cast.assign(vec2(dot(away, spin(turn, vec3(1, 0, 0))), dot(away, spin(turn, vec3(0, 0, 1)))).mul(min(high.mul(flat).div(max(way.y, 0.5)), min(high.mul(1.5), 1.6))));
      }
      const corner: N = positionGeometry.xz.toVar(), p: N = corner.mul(half.add(SOFT)).add(cast.mul(step(0, corner.mul(cast)))).toVar();
      const P: N = spin(turn, vec3(p.x, 0.004, p.y)).add(at.xyz).toVar(), to: N = eye.sub(P).toVar(), there: N = lightTransmission(P).mul(smoothstep(look.z.mul(0.62), look.z.mul(0.42), to.length())).toVar();
      patchV.assign(vec4(p, (fract(more.z) as N).mul(there), share.mul(there))), sizeV.assign(vec4(half, cast));
      // (towards the eye along the line of sight: the picture is the same, and the ground's own triangles do not hide it)
      return P.add(to.mul(min(float(0.035).div(max(to.y, 0.4)), 0.05)));
    })();
    const box = (p: N): N => {
      const o: N = abs(p).sub(sizeV.xy).toVar();
      return max(o, 0).length().add(min(max(o.x, o.y), 0));
    };
    const p: N = patchV.xy, s: N = sizeV.zw, long: N = dot(s, s).toVar(), t: N = clamp(dot(p, s).div(max(long, 1e-4)), 0, 1).toVar(), under = underNow, cast = castNow;
    const d: N = max(box(p), 0).toVar(), wide: N = float(1).sub(smoothstep(0, SOFT, d)), foot: N = exp(d.div(-0.04)).mul(0.6).add(wide.mul(wide).mul(0.4)).mul(patchV.z).mul(under);
    // (sharp at its foot, softer the further its edge is from what throws it)
    const soft: N = t.mul(long.sqrt()).mul(0.12).add(0.05).toVar(), shade: N = float(1).sub(smoothstep(soft.mul(-0.8), soft, box(p.sub(s.mul(t))))).mul(float(1).sub(t.mul(0.35))).mul(patchV.w).mul(cast);
    mat.colorNode = vec4(vec3(0), float(1).sub(float(1).sub(foot).mul(float(1).sub(shade)))) as never;
    return mat;
  }

  /** things came, went or settled */
  recorded() {
    this.recordTexture.needsUpdate = true;
  }
  moved() {
    this.moveTexture.needsUpdate = true;
  }
  /** once a frame, before the lists are shown: where the scene is looked at from, the wind's clock */
  frame(at: THREE.Vector3, time: number) {
    eyeAt.copy(at);
    (clockWas.value = Math.abs(time - clock.value) < 0.5 ? clock.value : time), (clock.value = time);
  }

  dispose() {
    for (const m of this.group.children) (m as THREE.Mesh).geometry.dispose();
    for (const t of this.trash) t.dispose();
    this.group.clear();
  }
}

function material(place: N, [colour, surface]: THREE.Texture[], thin: boolean) {
  const mat = new MeshStandardNodeMaterial(thin ? { transparent: true, depthWrite: false } : {});
  mat.name = thin ? 'things-thin' : 'things';
  mat.userData.lampBeam = 1;
  mat.userData.lampGlint = LAMP_GLINT;
  mat.positionNode = place;
  const uv: N = spotV.xy, open: N = spotV.z, cut: N = spotV.w, leaf: N = kindV.x, lit: N = kindV.y, there: N = kindV.w;
  const c: N = (texture(colour, uv) as N).toVar(), s: N = (texture(surface, uv) as N).toVar(), wet: N = wetness, metal: N = saturate(s.w.mul(2).sub(1));
  // its own colour where the picture says so (a leaf's alpha and a net's say where it is, and it is all of its own colour)
  const own: N = c.rgb.mul(mix(vec3(1), toneV.xyz, thin ? toneV.w : toneV.w.mul(mix(saturate(c.a.mul(2).sub(1)), float(1), cut)))).toVar();
  // (greyer by night as the town's trees are, half as much: they stand in the light of lamps and shop windows)
  const seen: N = mix(own, byNight(own), leaf.mul(0.5)).mul(mix(float(0.62), float(1), open)).mul(float(1).sub(wet.mul(0.2).mul(float(1).sub(metal))));
  mat.colorNode = vec4(seen.mul(float(1).sub(lit.mul(0.5))), 1) as never;
  // (leaves are dull: a whole plant of cards that mirror the sky is a plant of tin)
  mat.roughnessNode = max(saturate(s.z.mul(float(1).sub(wet.mul(0.3)))), mix(float(0.09), float(0.82), leaf)) as never;
  mat.metalnessNode = metal as never;
  mat.aoNode = citySky().mul(open) as never;
  mat.emissiveNode = own.mul(lit).mul(FACADE.sign as N).mul(litNow) as never;
  mat.normalNode = Fn(() => {
    // (its picture's own bumps, turned with it: the picture's axes on the surface from how both change from pixel to pixel)
    const g: N = normalViewGeometry.toVar(), px: N = dFdx(positionView), py: N = dFdy(positionView), ux: N = dFdx(uv).toVar(), uy: N = dFdy(uv).toVar();
    const a: N = cross(py, g).toVar(), b: N = cross(g, px).toVar(), t: N = a.mul(ux.x).add(b.mul(uy.x)).toVar(), w: N = a.mul(ux.y).add(b.mul(uy.y)).toVar();
    const k: N = inverseSqrt(max(max(dot(t, t), dot(w, w)), 1e-20)), n: N = s.xy.mul(2).sub(1).toVar();
    return g.add(t.mul(k.mul(n.x))).sub(w.mul(k.mul(n.y))).normalize();
  })() as never;
  if (thin) mat.opacityNode = c.a.mul(there) as never;
  else {
    // (a leaf's edge as sharp as its pixels are small; from pixel to pixel fewer of a thing towards where it ends)
    mat.maskNode = mix(float(1), step(0.42, c.a), cut).mul(step(grain(), there)).greaterThan(0.5) as never;
    // (of a cone's or a post's skin only the white bands are sheeting)
    retroreflective(mat, 'sheet', kindV.z.mul(smoothstep(0.25, 0.5, c.b)));
  }
  return mat;
}
