import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, PhysicalLightingModel, type NodeBuilder } from 'three/webgpu';
import {
  Fn, If, abs, atan, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, cross, dFdx, dFdy, diffuseColor, dot, float, floor, fract, frontFacing, int, ivec2, log2, max, min, mix, mod, normalLocal, normalView, normalViewGeometry, normalize, output, positionGeometry, positionPrevious,
  positionView, positionViewDirection, property, screenSize, sign, sin, smoothstep, sqrt, step, texture, textureLoad, uniform, varying, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import { asset } from '../../../files';
import { spare } from '../../render/ambientOcclusion';
import { lightTransmission } from '../../render/atmosphere';
import { citySky } from '../../render/cityLight';
import { DRAW_ORDER } from '../../render/drawOrder';
import { gathering, grain } from '../../render/grain';
import { LAMP_GLINT } from '../../render/lampFieldNode';
import { CASTER_LAYER } from '../../render/viewLayers';
import { wetness } from '../../render/weather';
import { onDoorstep } from '../doorSteps';
import { Batch } from '../traffic/batch';
import { LEVELS, SLOTS, STRIDE, WIDE, readFigures, type Figures } from './figures';
import { Gait, repertoire, type Person, type Repertoire } from './gait';
import { CLOTH, FINE, LAYER, LOOKS, WORN, makeLook, outfits, wardrobe, type Look } from './looks';

/**
 * Draws the people `Walkers.ts` moves about. A person is a record of `ROOM` numbers; everybody in the picture is in one of
 * `LEVELS` draw calls (by the distance, all of one material), those near the player once more for the shadow maps, once for
 * the dark under their feet, and with their umbrellas when it rains. What a person looks like stands in textures:
 *  - `places`: every shape's vertices (`figures.ts`); a vertex of a level's list picks the one of the shape that is worn;
 *  - `looks`: which shape lies in each slot, and its colours (`looks.ts`), a row an outfit;
 *  - `clips`: the bones' matrices, a column a row of a matrix, a row a frame of a gait or a pose (`gait.ts` says which);
 *  - `cloth` and `dye`: the folds, the hollows, where the second and third colour go;
 *  - `weave`: what the clothes are woven of, for who is near (`WOVEN`).
 * How skin, hair and cloth take a light is `FleshModel`'s; what light there is comes from outside (`citySky`, the lamps, the key).
 * From one level to the next, and where somebody comes or goes, the pixels change over one by one (`grain`); where frames
 * are not gathered over time that would stand as a chequered figure: there he comes and goes at once. Nothing is
 * made while driving: meshes, buffers and shaders are there from the loading screen on, and no light is added.
 */
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** m up to which each level is drawn, and over how many m to each side it changes over to the next (× the quality's reach) */
const REACH = [10, 26, 62, 160], OVER = [1, 2.2, 5, 10];
/** people a level can hold; who does not find room is drawn a level coarser */
const MOST = [24, 130, 320, 640];
/** m a second at which the finest level reaches out again after a crowd */
const BACK = 3;
/** m: who throws a shadow into the maps, who stands in the dark of his feet; so many of them at most */
const CASTS = 38, SHADES = 70, CASTERS = 120, UNDER = 320, UMBRELLAS = 420;
/** m a shadow reaches from who throws it: outside the picture by more than that nobody is asked for his */
const THROWN = 4;
/** numbers a person: his place and the way he faces; look (+ `LOOKS` × the telephone's shape), height, breadth, where the grain begins to show him; the two
 * clips and their phases; the share of the second, what the left arm, the right one and the head do instead (from + 4096 ×
 * to); his place a frame ago; how far the phases went since then, how far the head is turned, where the grain ends */
const ROOM = 24;
const RECORD = ['manAt', 'manIs', 'manDo', 'manArms', 'manWas', 'manMore'];
/** how bright a lamp's image is at most on cloth, skin and hair (a point light's highlight stood on locks and leather like splinters of glass; the pavement under a lamp has about as much) */
const SHEEN = 0.12;
/** live numbers for a probe: how bright a telephone is and the face over it; how dark it is under the feet */
export const PEOPLE = { screen: 0.9, face: 0.05, under: 0.62, hollow: 0.65, soft: 1, strand: 1, fuzz: 1, weave: 1, gloss: 1, crease: 1, own: 1, lids: 1, warm: 1, sheen: 1, oil: 1, flush: 1, tress: 1, bearing: 1, fair: 1 };
/** the squares of `weave` (`tools/people-weave.cjs`): cotton, knitwear, denim, wool, leather, skin; m each is wide in reality; the last: hair */
const WOVEN = [0.16, 0.062, 0.2, 0.11, 0.17, 0.05], WEAVES = WOVEN.length + 1;
/** m a texel of a garment's square covers (`people_lay.py`), and one of a head's */
const TEXEL = 0.0024, TEXEL_HEAD = [0.0011, 0.0006];
/** texels: only the square with the kinds of locks is this wide (`people_groom.py` `LOCK_SQUARE`) */
const LOCKS = 900;
/** m the inner side of a strip lies behind its outer one (or the hair would lie in its own shade) */
const HAIR_DEEP = 0.004;
/** how often the square of strands goes round a head, m it is long, a head's middle, and where the hair runs together: at the crown, at a pony tail's band, at a bun */
const STRANDS = 7, STRAND = 0.16, MIDDLE_OF_HEAD = [0, 1.45, -0.018] as const, CROWN = [0, 1, 0] as const, BAND = [0, 0.41, -0.912] as const, BUN = [0, 0.8, -0.6] as const;

export interface PeopleFiles {
  figures: Figures;
  cloth: ImageBitmap;
  dye: ImageBitmap;
  /** RGBA, `WEAVES` squares one after the other; without it nobody's clothes have threads */
  weave?: Uint8Array;
  /** what they wear (none: worked out when the view is made) */
  outfits?: { looks: Look[]; table: Uint8Array };
}

/** What the view needs. `small`: the pictures at half their size. */
export async function loadPeopleFiles(small: boolean): Promise<PeopleFiles> {
  const get = async (file: string) => {
    const res = await fetch(asset(`/models/people/${file}`));
    if (!res.ok || res.headers.get('content-type')?.includes('text/html')) throw new Error(`/models/people/${file}: ${res.status}`);
    return res;
  };
  const picture = async (file: string) => {
    const b = await (await get(file)).blob(), plain = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } as const, whole = await createImageBitmap(b, plain);
    if (!small) return whole;
    const half = await createImageBitmap(whole, { ...plain, resizeWidth: whole.width >> 1, resizeHeight: whole.height >> 1, resizeQuality: 'high' });
    whole.close();
    return half;
  };
  /** (texels, not a picture: a texture of several layers is filled from memory) */
  const texels = async (file: string) => {
    const b = await createImageBitmap(await (await get(file)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!;
    c.drawImage(b, 0, 0), b.close();
    return new Uint8Array(c.getImageData(0, 0, c.canvas.width, c.canvas.height).data.buffer);
  };
  // (without threads they are still dressed)
  const weave = small ? undefined : texels('weave.avif').catch(() => undefined);
  const [figures, cloth, dye] = await Promise.all([get('people.bin').then(unzip).then(readFigures), picture('cloth.webp'), picture('dye.webp')]);
  return { figures, cloth, dye, weave: await weave, outfits: await outfits(figures) };
}
async function unzip(res: Response): Promise<Uint8Array> {
  const b = new Uint8Array(await res.arrayBuffer());
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// ---- the record in the vertex stage
const data = (name: string): N => attribute(name, 'vec4');
const vary = (node: N): N => varying(node);
const at = data('manAt'), is = data('manIs'), does = data('manDo'), arms = data('manArms'), was = data('manWas'), more = data('manMore');
/** a live number (`PEOPLE`) */
const level = (key: keyof typeof PEOPLE): N => (uniform(0) as N).onRenderUpdate(() => PEOPLE[key]);
/** 1 by night */
const dark: N = uniform(1);
/** s: the clock everybody shares, as far as eyelids need it */
const clock: N = uniform(0);
/** a place in a figure's own frame (he looks along z), in the world */
const stand = (p: N, a: N, spot: N): N => {
  const c: N = cos(a), s: N = sin(a);
  return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))).add(spot);
};

/**
 * A number and how much of it came in this frame, as one (24 bits: half each; no change, both ends and the middle are exact). How far a head has turned and
 * one pose has gone over into the next has to be known for the frame before as well: a face that looked round was wiped across the picture by its own past.
 */
const HALF = 4094;
function both(v: number, from: number, to: number, by: number, most: number) {
  const q = (x: number, a: number, b: number) => Math.round((Math.max(0, Math.min(1, (x - a) / (b - a))) * HALF));
  return q(v, from, to) + 4096 * q(by, -most, most);
}
/** rad a head turns at most, and in one frame; how much of one pose goes over into the other in one frame at most */
const YAW = 1, YAW_BY = 0.25, MIX_BY = 0.3;
const lower = (v: N): N => v.sub(floor(v.div(4096)).mul(4096)).div(HALF), upper = (v: N): N => floor(v.div(4096)).div(HALF).mul(2).sub(1);
/** the share of the second pose */
const mixed = (): N => lower(arms.x);

/** the textures, and how a figure is put together from them in the vertex stage */
class Figure {
  readonly places: THREE.DataTexture;
  readonly clips: THREE.DataTexture;
  readonly looks: THREE.DataTexture;
  constructor(readonly f: Figures, table: Uint8Array) {
    const make = (data: BufferSource, w: number, h: number, type: THREE.TextureDataType) => {
      const t = new THREE.DataTexture(data as never, w, h, THREE.RGBAFormat, type);
      t.needsUpdate = true;
      return t;
    };
    this.places = make(f.places as never, WIDE, f.rows, THREE.FloatType);
    this.looks = make(table as never, WORN, LOOKS, THREE.UnsignedByteType);
    this.clips = make(f.clips as never, f.columns, f.frames, THREE.HalfFloatType);
    this.clips.minFilter = this.clips.magFilter = THREE.LinearFilter;
  }
  dispose() {
    this.places.dispose(), this.clips.dispose(), this.looks.dispose();
  }

  /** a row of a matrix at a phase of its clip */
  private row(column: N, phase: N): N {
    const { columns, frames } = this.f;
    return (texture(this.clips, vec2(column.add(0.5).div(columns), phase.mul(frames - 1).add(0.5).div(frames))) as N).level(0);
  }
  /** the three rows of a bone's matrix */
  private bone(column: N, bone: N, phase: N): N[] {
    const c: N = column.add(bone.mul(3)).toVar();
    return [0, 1, 2].map((q) => this.row(c.add(q), phase));
  }
  /** what the look's texel `k` says (`WORN` of them) */
  look(k: N): N {
    return textureLoad(this.looks, ivec2(int(k.add(0.5)), int(mod(is.x, LOOKS).add(0.5))));
  }
  /** the texel of the places' texture with this number */
  texel(i: N): N {
    const k: N = int(i);
    return textureLoad(this.places, ivec2(k.mod(WIDE), k.div(WIDE)));
  }

  /**
   * Bends a place (and a normal) of the body at rest. `cls`: 0 the trunk's and the legs' bones, 1 and 2 the left and the
   * right arm's, 3 the head's, which are told relative to the chest; `bones`, `shares`: three of each, the strongest first
   * (31: the chest itself). `before`: also where it was a frame ago (from the strongest bone alone). `pressed`: how much the
   * cloth is pushed together here, in the crook of a bent joint (0 … 1).
   */
  bend(p: N, n: N | null, cls: N, bones: N, shares: N, before: boolean): { now: N; turned: N | null; was: N; pressed: N | null } {
    const { f } = this, body: N = step(cls, 0.5).toVar(), head: N = step(2.5, cls).toVar(), right: N = step(1.5, cls).mul(float(1).sub(head)).toVar();
    // ---- the two columns: a clip's own arm or head, or what it does instead
    const over: N = mix(mix(arms.y, arms.z, right), arms.w, head).toVar(), to: N = floor(over.div(4096)).toVar(), from: N = over.sub(to.mul(4096)).toVar();
    const own: N = mix(float(f.arms), float(f.neck), head).toVar(), side: N = right.mul(f.right);
    const column = (clip: N, instead: N): N => clip.add(mix(mix(own, instead.sub(clip), step(0.5, instead)).add(side), 0, body)).toVar();
    const a: N = column(does.x, from), b: N = column(does.z, to), second: N = mixed().toVar();
    const rows = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()] as N[], unit = [vec4(1, 0, 0, 0), vec4(0, 1, 0, 0), vec4(0, 0, 1, 0)] as N[];
    const add = (bone: N, column: N, phase: N, w: N) => {
      const self: N = step(30.5, bone).mul(float(1).sub(body)).toVar(), m = this.bone(column, bone.mul(float(1).sub(self)), phase);
      rows.forEach((r, q) => r.addAssign(mix(m[q], unit[q], self).mul(w)));
    };
    const all = (column: N, phase: N, by: N) => {
      // (made before the three `If`s that read it)
      const much: N = by.toVar();
      for (const k of ['x', 'y', 'z']) If(shares[k].greaterThan(0.004), () => add(bones[k], column, phase, shares[k].mul(much)));
    };
    all(a, does.y, float(1).sub(second));
    If(second.greaterThan(0.002), () => all(b, does.w, second));
    let pressed: N | null = null;
    if (n) {
      // (two bones that point apart, mixed, are less than a turn: how much less says how far the joint is bent. An elbow's crook
      // is ahead, a knee's behind, the groin's on the side the thigh is lifted to)
      const whole: N = dot(cross(rows[0].xyz, rows[1].xyz), rows[2].xyz), most: N = max(shares.x, max(shares.y, shares.z)).toVar();
      const of = (from_: number, to_: number): N => dot(shares, step(vec3(from_ - 0.5), bones).mul(step(bones, vec3(to_ + 0.5)))), shin: N = of(4, 4).add(of(8, 8)), foot: N = of(5, 6).add(of(9, 10));
      const crook: N = mix(mix(n.z.mul(clamp(rows[2].y.mul(-8), -1, 1)), n.z.negate(), step(0.01, shin)), n.z, step(0.5, cls));
      pressed = sqrt(max(float(1).sub(whole), 0)).mul(min(most.mul(float(1).sub(most)).mul(4), 1)).mul(smoothstep(-0.3, 0.6, crook)).mul(mix(1, step(bones.x, 10.5).mul(max(float(1).sub(foot), 0)), body)).mul(float(1).sub(head)).mul(1.9).toVar() as N;
    }
    // ---- the chest carries the arms and the head
    const CHEST = 2, chest = [vec4(1, 0, 0, 0).toVar(), vec4(0, 1, 0, 0).toVar(), vec4(0, 0, 1, 0).toVar()] as N[];
    If(body.lessThan(0.5), () => {
      const m = this.bone(does.x, float(CHEST), does.y), k = this.bone(does.z, float(CHEST), does.w);
      chest.forEach((r, q) => r.assign(mix(m[q], k[q], second)));
    });
    const by = (m: N[], v: N, w: number): N => {
      const q: N = vec4(v, w).toVar();
      return vec3(dot(m[0], q), dot(m[1], q), dot(m[2], q)).toVar();
    };
    // the head turns about the neck's middle, the neck half as far (told relative to the chest: turned before it)
    const yaw_: N = head.mul(dot(shares, step(abs(bones.sub(1)), vec3(0.5)).add(step(abs(bones), vec3(0.5)).mul(0.5)))).toVar(), yaw: N = lower(more.z).mul(2 * YAW).sub(YAW).mul(yaw_).toVar(), cy: N = cos(yaw).toVar(), sy: N = sin(yaw).toVar(), NECK = -0.036;
    const turn = (v: N, middle: number): N => vec3(v.x.mul(cy).add(v.z.sub(middle).mul(sy)), v.y, v.z.sub(middle).mul(cy).sub(v.x.mul(sy)).add(middle)).toVar();
    // (a broad body has no broader head; the neck's foot is the body's)
    const slim: N = mix(float(1), float(1).div(is.z), head.mul(dot(shares, step(bones, vec3(1.5)))).mul(0.8)), P: N = vec3(p.x.mul(slim), p.y, p.z.mul(slim)).toVar(), straight: N = by(rows, P, 1);
    const now: N = by(chest, turn(straight, NECK), 1), turned: N | null = n && by(chest, turn(by(rows, n, 0), 0), 0);
    const bearing: N = carriage(now, yaw_, mix(float(NAPE[0]), float(NAPE[1]), womanly(this))).toVar(), past: N = now.toVar();
    if (before) {
      const later: N = step(0.5, second).toVar(), col: N = mix(a, b, later).toVar(), clip: N = mix(does.x, does.z, later).toVar(), phase: N = mix(does.y, does.w, later).toVar(), ago: N = fract(phase.sub(mix(more.x, more.y, later)).add(1)).toVar();
      const self: N = step(30.5, bones.x).mul(float(1).sub(body)).toVar(), bone: N = bones.x.mul(float(1).sub(self));
      const place = (at_: N, col_: N = col, clip_: N = clip): N => {
        const m = this.bone(col_, bone, at_), q: N = mix(by(m, P, 1), P, self).toVar();
        If(body.lessThan(0.5), () => void q.assign(by(this.bone(clip_, float(CHEST), at_), q, 1)));
        return q;
      };
      past.addAssign(place(ago).sub(place(phase)));
      // (and how far the head has turned in this frame, and one pose has gone over into the next)
      const turns: N = upper(more.z).mul(YAW_BY).mul(yaw_).toVar(), z: N = straight.z.sub(NECK), side_: N = vec3(z.mul(cy).sub(straight.x.mul(sy)), 0, z.mul(sy).add(straight.x.mul(cy)).negate()).mul(turns).toVar();
      past.subAssign(by(chest, side_, 0));
      const goes: N = upper(arms.x).mul(MIX_BY).toVar();
      If(abs(goes).greaterThan(5e-4), () => void past.subAssign(place(does.w, b, does.z).sub(place(does.y, a, does.x)).mul(goes)));
    }
    const size: N = vec3(is.y.mul(is.z), is.y, is.y.mul(is.z));
    return { now: now.add(bearing).mul(size), turned, was: past.add(bearing).mul(size), pressed };
  }
}

/** a level's list of vertices as a geometry (the places are zeros: they come out of the texture) */
function levelGeometry({ vertices, index }: Figures['levels'][number]) {
  const g = new THREE.BufferGeometry(), n = vertices.length / STRIDE, both = new THREE.InterleavedBuffer(vertices, STRIDE);
  g.setAttribute('position', new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(n * 4), 4, true));
  g.setAttribute('manVertex', new THREE.InterleavedBufferAttribute(both, 4, 0));
  g.setAttribute('manSquare', new THREE.InterleavedBufferAttribute(both, 4, 4));
  g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(index) : index, 1));
  return g;
}

const FACE = SLOTS.indexOf('face'), THING = SLOTS.indexOf('thing'), BOTTOM = SLOTS.indexOf('bottom'), SKIRT = SLOTS.indexOf('skirt'), BAG = SLOTS.indexOf('bag'), TOP = SLOTS.indexOf('top'), HAND_L = SLOTS.indexOf('hand_l'), HAND_R = SLOTS.indexOf('hand_r');
/** how narrow trousers are under a hem and under a coat, m over which they are drawn in and a skirt under a jacket, and which way a shoulder bag hangs off the hip (`people_shapes.py` `HIP_BAG`) */
const DRAWN = 0.9, DRAWN_LONG = 0.8, DRAWN_IN = 0.08, SKIRT_IN = 0.36, HIP = [Math.sin((-128 * Math.PI) / 180), Math.cos((-128 * Math.PI) / 180)] as const;
/** the bags with a strap over each shoulder, and from what height on those go over it (m) */
const PACKS = ['m:pack', 'w:pack', 'm:cube'], STRAP_UP = 1.32;
/** a bag that is carried: where the hand holds it, how long it hangs, and how far out a skirt or a coat may stand beside it (m) */
const HAND_AT = 0.74, HANGS = 0.42, BESIDE = 0.145;
/** m from one crease to the next where a bent joint pushes the cloth together */
const CREASE = 0.034;
/** m: where the middle between the eyes is at rest, over the ground and ahead of the figure's middle: a man's, a woman's (`people_head.py` `head_middle` + `EYE`) */
const EYES = [[1.6595, 0.0508], [1.538, 0.0489]] as const;
/** m: about where a head turns on its neck, over the ground: a man's, a woman's */
const NAPE = [1.49, 1.38] as const;
/** m: the left wrist at rest (`people_body.py` `JOINTS`) */
const WRISTS = [[0.246, 0.864, 0.034], [0.222, 0.8, 0.034]] as const;
/** m from the middle of the eye to its upper lid and to its lower one, open */
const LIDS = [0.0062, 0.0052] as const;
/** m: half the thickness of a glasses' rim (`people_shapes.py`), and how much is put round it at most */
const RIM = 0.00135, PUT_ROUND = 0.006;

/** 0 … 1, another number for every outfit and `k` */
const chance = (k: number): N => fract(mod(is.x, LOOKS).add(1).mul([0.61803, 0.75488, 0.56984, 0.81917, 0.67104, 0.85667, 0.73489, 0.90093][k]).add(0.137 * k));
/**
 * How he carries himself, whatever he does (m to add to a place of the bent figure): he leans a little ahead or back from the hips, to one side,
 * one shoulder hangs lower, some are round in the back with the head ahead of them, the head is held aslant, the chin up or down. A crowd whose
 * clips differ and whose backs are all plumb marches. It is a matter of the place alone: the clothes, a bag's strap and the hand on it go together.
 * `head`: how much of the place goes with the head; `nape`: `NAPE` of who is drawn.
 */
function carriage(p: N, head: N, nape: N): N {
  const d = (k: number, by: number, more = 0): N => chance(k).sub(0.5).mul(2 * by).add(more), high: N = max(p.y.sub(0.98), 0).toVar(), over: N = high.mul(high).div(high.add(0.12)).toVar(), round: N = max(p.y.sub(1.2), 0).toVar();
  const lean: N = d(3, 0.05, 0.012), aside: N = d(1, 0.03), hangs: N = d(6, 0.045).mul(smoothstep(1.02, 1.32, p.y)).mul(float(1).sub(head)), back: N = max(d(5, 0.32, -0.06), 0);
  // (the head about the neck's middle, small turns as shears)
  const y: N = p.y.sub(nape).toVar(), goes: N = head.mul(smoothstep(-0.07, 0.03, y)).toVar(), tilt: N = d(2, 0.085), nod: N = d(4, 0.085, 0.035);
  return vec3(over.mul(aside).sub(y.mul(tilt).mul(goes)), p.x.mul(hangs).add(goes.mul(p.x.mul(tilt).sub(p.z.sub(0.02).mul(nod)))), over.mul(lean).add(round.mul(round).mul(back)).add(y.mul(nod).mul(goes))).mul(level('bearing')) as N;
}

/**
 * A face of his own: eleven heads are too few for a crowd in which everybody stands two metres from the next, so each outfit pulls its head
 * a little out of shape, hair, hat and glasses with it. `h`: the place from the middle between the eyes (m). What tells two people apart is
 * how their faces are proportioned: broad or narrow, the jaw, how far down the chin is, how wide the eyes stand, the nose, the mouth.
 */
function own(h: N): N {
  const d = (k: number): N => chance(k).sub(0.5).mul(2), bell = (v: N, wide: number): N => { const t: N = v.div(wide); return max(float(1).sub(t.mul(t)), 0).pow(2); };
  const x: N = abs(h.x), top: N = smoothstep(-0.135, -0.1, h.y).toVar(), front: N = smoothstep(-0.055, 0.0, h.z).mul(top).toVar(), low: N = smoothstep(-0.012, -0.092, h.y).mul(top).toVar();
  // (the whole head narrower or broader, and the jaw by itself; the lower half of the face longer or shorter)
  const wide: N = d(0).mul(0.045).mul(top).add(d(1).mul(0.1).mul(bell(h.y.add(0.07), 0.065)).mul(top)).add(d(2).mul(0.045).mul(bell(h.y.add(0.022), 0.05)).mul(front));
  const down: N = d(3).mul(-0.0075).mul(low);
  // (the eyes nearer or further apart, higher or lower corners, larger or smaller)
  const eyes: N = bell(h.y, 0.03).mul(bell(x.sub(0.032), 0.032)).mul(front).toVar(), apart: N = d(4).mul(0.0017).mul(eyes), open: N = h.y.mul(d(5).mul(0.2)).add(x.sub(0.032).mul(d(6).mul(0.09))).mul(eyes);
  const brow: N = bell(h.y.sub(0.019), 0.017).mul(front).mul(d(7)).mul(0.0024);
  // (the nose's back and its wings; the mouth: its breadth, its height; no face is the same on both sides)
  const middle: N = bell(x, 0.026).mul(front).toVar(), nose: N = middle.mul(bell(h.y.add(0.03), 0.032)).toVar(), mouth: N = bell(h.y.add(0.069), 0.024).mul(bell(x, 0.045)).mul(front).toVar();
  const across: N = h.x.mul(wide.add(nose.mul(d(5)).mul(0.13)).add(mouth.mul(d(6)).mul(0.11))).add(sign(h.x).mul(apart));
  const high: N = down.add(open).add(brow).add(mouth.mul(d(2)).mul(0.0026)).add(h.x.mul(d(7)).mul(0.03).mul(front));
  const out: N = nose.mul(d(1)).mul(0.0026).add(bell(h.y.add(0.103), 0.028).mul(bell(x, 0.04)).mul(front).mul(d(4)).mul(0.004)).add(bell(h.y.add(0.03), 0.03).mul(bell(x.sub(0.05), 0.03)).mul(front).mul(d(6)).mul(0.0025));
  return vec3(across, high, out).mul(level('own'));
}

/** `EYES` of who is drawn */
const womanly = (fig: Figure): N => step(7.5, floor(fig.look(float(WORN - 1)).w.mul(255).add(0.5))) as N, eyesOf = (fig: Figure): N => mix(vec2(...EYES[0]), vec2(...EYES[1]), womanly(fig)) as N, wristOf = (fig: Figure): N => mix(vec3(...WRISTS[0]), vec3(...WRISTS[1]), womanly(fig)) as N;

/**
 * How far over the middle of the eye the upper lid's edge is (m): everybody blinks every few seconds, a sixth of a second long; some eyes are
 * wider open than others, and over a telephone the lids are half down.
 */
function lid(): N {
  const every: N = chance(3).mul(3.6).add(2.4), since: N = fract(clock.div(every).add(chance(5))).mul(every), shut: N = smoothstep(0, 0.07, since).mul(float(1).sub(smoothstep(0.1, 0.25, since)));
  return mix(float(LIDS[0]), float(-LIDS[1]), max(shut, max(chance(6).mul(0.22), step(LOOKS - 0.5, is.x).mul(0.42))).mul(level('lids')));
}

/** what a vertex is, before anything is bent: read once, first thing in the vertex stage */
function vertex(fig: Figure) {
  const v: N = data('manVertex'), slot: N = v.z;
  const a: N = fig.look(slot.mul(3)).toVar();
  // (the telephone is in nobody's outfit: it is in the hand while he looks at it)
  const shape: N = mix(floor(a.w.mul(255).add(0.5)), floor(is.x.div(LOOKS)), step(THING - 0.5, slot)).toVar();
  // (the hand round an umbrella's handle closes on it, whatever it does in dry weather)
  const right: N = step(abs(slot.sub(HAND_R)), 0.5).toVar(), hand: N = right.add(step(abs(slot.sub(HAND_L)), 0.5)).toVar(), plays = (clip: string): N => {
    const o: N = mix(arms.y, arms.z, right), to: N = floor(o.div(4096)), at: N = mix(float(fig.f.over('m', 'arm', clip)), float(fig.f.over('w', 'arm', clip)), womanly(fig)), in_ = (q: N): N => step(abs(q.sub(at)), 0.5);
    return in_(o.sub(to.mul(4096))).mul(float(1).sub(mixed())).add(in_(to).mul(mixed()));
  };
  shape.assign(mix(shape, mix(float(fig.f.shape('hand_l', 'm:grip')), float(fig.f.shape('hand_l', 'w:grip')), womanly(fig)), hand.mul(step(0.5, plays('umbrella')))));
  const i: N = v.x.add(shape.mul(v.y)).mul(2).toVar(), one: N = fig.texel(i.add(0.5)).toVar(), two: N = fig.texel(i.add(1.5)).toVar();
  const cls: N = floor(one.w.div(32768)).toVar(), bits: N = one.w.sub(cls.mul(32768)).toVar(), b2: N = floor(bits.div(1024)).toVar(), b1: N = floor(bits.sub(b2.mul(1024)).div(32)).toVar(), b0: N = bits.sub(b2.mul(1024)).sub(b1.mul(32));
  // the right side is the left one's mirror image (what lies between the legs goes with both: each of them is the other's other)
  const arm: N = step(abs(cls.sub(1)), 0.5), mirrored: N = step(v.w, 0).toVar(), flip: N = float(1).sub(mirrored.mul(2)).toVar();
  const legs: N = step(cls, 0.5).mul(mirrored), other = (b: N): N => b.add(step(2.5, b).mul(step(b, 10.5)).mul(step(b, 6.5).mul(8).sub(4)).mul(legs));
  const bones: N = vec3(other(b0), other(b1), other(b2)).toVar(), shares: N = vec3(two.z, two.w, max(float(1).sub(two.z).sub(two.w), 0)).toVar();
  const y: N = float(1).sub(abs(two.x)).sub(abs(two.y)).toVar(), back: N = step(y, 0).toVar();
  const n: N = normalize(vec3(mix(two.x, float(1).sub(abs(two.y)).mul(sign(two.x)), back), y, mix(two.y, float(1).sub(abs(two.x)).mul(sign(two.y)), back))).toVar();
  // (the inner side of a strip of hair)
  const inner: N = data('manSquare').w.toVar();
  n.mulAssign(float(1).sub(inner.mul(2)));
  const p: N = one.xyz.add(n.mul(inner).mul(HAIR_DEEP)).mul(vec3(flip, 1, 1)).toVar(), is_ = (k: number): N => step(abs(slot.sub(k)), 0.5), skirt: N = is_(SKIRT).toVar(), bag: N = is_(BAG).toVar(), four = (k: N): N => mod(floor(fig.look(k).w.mul(255).add(0.5)), 16);
  If(is_(BOTTOM).add(skirt).greaterThan(0.5), () => {
    // (legs under a skirt go in with it, or the thighs would stand through)
    const hem: N = four(float(3 * BOTTOM + 2)).toVar(), narrow: N = four(float(3 * SKIRT + 2)).toVar(), skirted: N = max(skirt, step(0.5, narrow)).toVar();
    const k: N = mix(mix(float(DRAWN), float(DRAWN_LONG), step(hem.mul(LAYER.step).add(LAYER.low), 0.62)), float(1).sub(narrow.mul(LAYER.narrow)), skirted), top: N = hem.mul(LAYER.step).add(LAYER.low - 0.02);
    p.xz.mulAssign(mix(float(1), k, smoothstep(top.sub(mix(float(DRAWN_IN), float(SKIRT_IN), skirted)), top, p.y).mul(step(0.5, hem))));
  });
  // (beside a bag in the hand a skirt or a coat is pressed in)
  If(is_(TOP).add(skirt).mul(step(p.x, -BESIDE)).mul(step(p.y, 0.8)).greaterThan(0.5), () => {
    const carried: N = step(3.5, mod(floor(fig.look(float(WORN - 1)).w.mul(255).add(0.5)), 8)), by: N = carried.mul(smoothstep(0.27, 0.15, abs(p.z))).mul(smoothstep(0.8, 0.7, p.y));
    p.x.subAssign(p.x.add(BESIDE).mul(0.75).mul(by));
  });
  If(bag.greaterThan(0.5), () => {
    // (one at the hip lies further out over a coat; one in the hand leans on what it hangs beside)
    const far: N = four(float(3 * BAG + 2)).toVar(), inHand: N = step(0.5, cls);
    // (and a pack's straps over a jacket and its lapels: ahead before the chest, up on the shoulder)
    const pack: N = PACKS.map((k) => step(abs(shape.sub(fig.f.shape('bag', k))), 0.5) as N).reduce((a, b) => a.add(b)).toVar(), held: N = far.mul(LAYER.out).mul(float(1).sub(inHand)).toVar();
    p.addAssign(normalize(vec3(p.x.mul(0.5), max(p.y.sub(STRAP_UP), 0).mul(1.6), max(p.z, 0).add(0.02))).mul(held.mul(pack).mul(smoothstep(-0.11, -0.05, p.z))));
    p.xz.addAssign(vec2(HIP[0], HIP[1]).mul(held.mul(float(1).sub(pack))).mul(smoothstep(0.03, -0.09, p.x.add(p.z.mul(0.6)))));
    p.x.subAssign(far.mul(LAYER.lean).mul(clamp(float(HAND_AT).sub(p.y).div(HANGS), 0, 1)).mul(inHand));
  });
  // (a hand in a pocket: the wrist lies at its mouth, the rest is not to be seen, and stretched out its finger tips stood through a coat)
  If(hand.greaterThan(0.5), () => {
    p.assign(mix(p, wristOf(fig).mul(vec3(flip, 1, 1)), plays('pocket').mul(0.75)));
  });
  // (everything on a head: its bones are the neck's and the head's)
  const rest: N = vec3(p).toVar();
  If(cls.greaterThan(2.5), () => {
    p.addAssign(own(vec3(p.x, p.yz.sub(eyesOf(fig))).toVar()));
  });
  return { a, shape, slot, p, rest, n: vec3(n.x.mul(flip), n.y, n.z).toVar() as N, cls: cls.add(arm.mul(mirrored)).toVar() as N, bones, shares };
}

/** what the lights' part of the shader asks of the colours': how much of a pixel is skin, how much hair, how much the wet of an eye; the way the hair lies */
interface Flesh {
  skin: N;
  hair: N;
  eye: N;
  strand: N;
  /** how much of a plain surface's shine there is: cloth is rough below what a normal says, most of its shine ends in it */
  gloss: N;
  /** what a strand is brighter or darker than the next (1 on the average) */
  lustre: N;
}

/**
 * How people take a light that has a direction (the key, a lamp, a headlight), over what three.js works out for anything rough:
 *  - skin lets it in and out again beside where it fell: the shade begins later than on plaster, and red goes furthest;
 *    on cloth it begins softly too, in no colour;
 *  - hair is a bundle of thin rods: it shines in a band across the strands, in the light's colour, and in a second one a
 *    little further to the tips, in its own;
 *  - an eye is wet: a lamp stands in it as a point.
 * What is added is kept from burning out: a street lamp is a point to this shader and a lantern to who looks at it.
 */
class FleshModel extends PhysicalLightingModel {
  /** (`coatGlint.ts` `LightReads`) */
  readonly reads: N[];
  constructor(private readonly flesh: Flesh) {
    super();
    this.reads = [flesh.skin, flesh.hair, flesh.eye, flesh.strand, flesh.lustre];
  }
  /** (after all lights: three.js' own specular colour does not reach what a light mirrors at a flat angle) */
  override start(builder: NodeBuilder) {
    super.start(builder);
    const { reflectedLight } = builder.context as unknown as { reflectedLight: { directSpecular: N; indirectSpecular: N } }, { gloss } = this.flesh;
    reflectedLight.directSpecular.mulAssign(gloss), reflectedLight.indirectSpecular.mulAssign(gloss);
  }
  /**
   * The light from all sides: a face between a collar, a chest and its own cheeks takes much of it at the second try, and what went in comes out
   * warm. Without that share Japanese skin was as dark as leather in the blue shade of a house (a tenth of the shirt under it; on photographs a third).
   * Hair in the shade is no black hole either: the sky lies on it in a soft band where the strands run across the way it falls, and what went in between
   * them comes out brown.
   */
  override indirectDiffuse(builder: NodeBuilder) {
    super.indirectDiffuse(builder);
    const { irradiance, reflectedLight } = builder.context as unknown as { irradiance: N; reflectedLight: { indirectDiffuse: N } }, grey: N = vec3(dot(irradiance, vec3(0.2126, 0.7152, 0.0722)));
    reflectedLight.indirectDiffuse.addAssign(mix(irradiance, grey, 0.7).mul((diffuseColor as N).xyz).mul(vec3(1.25, 0.98, 0.85)).mul(this.flesh.skin).mul(level('warm').div(Math.PI)));
    const { hair, strand, lustre } = this.flesh, above: N = normalize((cameraViewMatrix.mul(vec4(0, 1, 0, 0)) as N).xyz.add(positionViewDirection)), t: N = dot(normalize(strand.sub((normalView as N).mul(0.12))), above).toVar();
    const band: N = max(float(1).sub(t.mul(t)), 0).pow(9).mul(0.055).add(0.006);
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(vec3(band).mul(lustre.mul(lustre)).add((diffuseColor as N).xyz.sqrt().mul(vec3(0.115, 0.095, 0.08)))).mul(hair).mul(level('sheen').div(Math.PI)));
  }
  override direct(...args: Parameters<PhysicalLightingModel['direct']>) {
    const [{ lightDirection, lightColor, reflectedLight }] = args, { skin, hair, eye, strand, lustre } = this.flesh, L: N = lightDirection, light: N = lightColor, sum: N = reflectedLight.directDiffuse, V: N = positionViewDirection;
    super.direct(...args);
    const nl: N = dot(normalView, L).toVar(), own: N = (diffuseColor as N).xyz;
    // (Lambert's cosine, wrapped round by a share of its own for red, green and blue, each keeping its sum)
    // (cloth is a nap of threads that take light from the side as well: without it a knit's shade begins in a row of black stitches)
    const far: N = mix(vec3(0.1), vec3(0.082, 0.052, 0.04), skin), round: N = max(nl.add(far).div(far.add(1).mul(far.add(1))), 0).sub(max(nl, 0));
    sum.addAssign(light.mul(own).mul(round).mul(level('soft').div(Math.PI)));
    const H: N = normalize(L.add(V)).toVar(), lobe = (shift: number, power: number): N => {
      const t: N = dot(normalize(strand.add((normalView as N).mul(shift))), H).toVar();
      return max(float(1).sub(t.mul(t)), 0).pow(power / 2);
    };
    const shines: N = vec3(lobe(-0.1, 90).mul(0.014)).add(own.sqrt().mul(lobe(0.16, 28)).mul(0.026)).mul(smoothstep(-0.25, 0.55, nl)).mul(hair).mul(lustre).mul(level('strand')).add(max(dot(normalView, H), 0).pow(420).mul(1.6).mul(eye)).mul(light).toVar();
    // (fair hair with the light behind it glows: some of it comes through a lock)
    sum.addAssign(light.mul(own).mul(own.sqrt()).mul(max(nl.negate(), 0).mul(0.6).add(0.12)).mul(hair).mul(level('fair').div(Math.PI)));
    sum.addAssign(shines.div(max(max(shines.x, shines.y), shines.z).mul(1.6).add(1)));
  }
}

/** everybody, at any distance */
class PeopleMaterial extends MeshStandardNodeMaterial {
  /** (`_`: no part of the shader's key) */
  private readonly _flesh: Flesh;
  /** the two large pictures, where `RenderHost.upload` looks for them: when people come late they go to the GPU a frame each (`_`: no part of the shader's key) */
  _cloth: THREE.Texture;
  _dye: THREE.Texture;
  constructor(fig: Figure, cloth: THREE.Texture, dye: THREE.Texture, weave: THREE.Texture | null) {
    super({ metalness: 0, roughness: 0.85 });
    this.name = 'town-people';
    (this._cloth = cloth), (this._dye = dye);
    this.userData.lampBeam = 1;
    this.userData.stands = true;
    this.userData.lampGlint = SHEEN;
    const { atlas } = fig.f;
    // what the vertex stage hands on: three colours (linear) with the roughness, the cloth and the light of a telephone;
    // the place in the pictures; the place on the body at rest, and how much the cloth is pushed together there
    const A: N = varyingProperty('vec4', 'manA'), B: N = varyingProperty('vec4', 'manB'), C: N = varyingProperty('vec4', 'manC'), spotOf: N = varyingProperty('vec3', 'manSpot'), laid: N = varyingProperty('vec4', 'manRest'), rest: N = laid.xyz;
    this.positionNode = Fn((builder: NodeBuilder) => {
      const v = vertex(fig), moves = builder.renderer.getMRT()?.has('velocity') ?? false, sq: N = data('manSquare');
      const b: N = fig.look(v.slot.mul(3).add(1)).toVar(), c: N = fig.look(v.slot.mul(3).add(2)).toVar(), square: N = fig.texel(sq.z.add(v.shape).add(0.5)).toVar();
      spotOf.assign(vec3(square.x.add(sq.x.mul(square.z)).div(atlas[0]), square.y.add(sq.y.mul(square.w)).div(atlas[1]), (step(LOCKS, square.z) as N).mul(sq.w.add(1))));
      const isPhone: N = step(THING - 0.5, v.slot), phone: N = step(LOOKS - 0.5, is.x).mul(dark);
      // (the light of a telephone on the face over it, from before and below)
      const lit: N = max(dot(v.n, vec3(0.1, -0.5, 0.86)), 0).mul(step(2.5, v.cls)).mul(phone);
      A.assign(vec4(mix(v.a.xyz.mul(v.a.xyz), vec3(0.012), isPhone) as N, mix(b.w, 0.3, isPhone)));
      // (glasses: a rim thinner than a pixel breaks up into dashes, so it is drawn a pixel wide, and paler in the same measure: nearer to
      // the skin before which it lies)
      const weave: N = floor(c.w.mul(255).add(0.5).div(16)).toVar(), rim: N = step(abs(v.slot.sub(FACE)), 0.5).mul(step(abs(weave.sub(CLOTH.leather)), 0.5)).toVar();
      const pixel: N = (cameraViewMatrix.mul(vec4(at.xyz, 1)) as N).z.negate().max(0.2).mul(2).div((screenSize as N).y.max(1)).div((cameraProjectionMatrix as N)[1][1]);
      const wider: N = clamp(pixel.mul(0.55).sub(RIM), 0, PUT_ROUND).mul(rim).toVar(), second: N = b.xyz.mul(b.xyz).toVar();
      If(rim.greaterThan(0.5), () => {
        const skin: N = fig.look(float(0)).toVar();
        second.assign(mix(skin.xyz.mul(skin.xyz), second, float(RIM).div(wider.add(RIM))));
      });
      B.assign(vec4(mix(second, vec3(0.03), isPhone), weave));
      C.assign(vec4(c.xyz.mul(c.xyz), mix(lit, step(LOOKS - 0.5, is.x).mul(-1), isPhone)));
      const { now, turned, was: before, pressed } = fig.bend(v.p, v.n, v.cls, v.bones, v.shares, moves);
      // (on a head: how far over the edge of the upper lid, ten metres down, where nothing is taken for a crease)
      laid.assign(vec4(v.rest, pressed as N));
      If(v.cls.greaterThan(2.5), () => void laid.w.assign(v.rest.y.sub(eyesOf(fig).x).sub(lid()).sub(10)));
      const round: N = turned.mul(wider).toVar();
      normalLocal.assign(stand(turned, at.w, vec3(0)));
      if (moves) positionPrevious.assign(stand(before.add(round), was.w, was.xyz));
      return stand(now.add(round), at.w, at.xyz);
    })();
    // ---- the pictures: no smaller than an eighth (their squares lie four texels apart)
    const spot: N = spotOf.xy.toVar(), lock: N = step(0.5, spotOf.z).toVar(), inner: N = step(1.5, spotOf.z).toVar(), size = vec2(atlas[0], atlas[1]), dx: N = dFdx(spot).toVar(), dy: N = dFdy(spot).toVar(), small: N = cloth.image ? (cloth.image as ImageBitmap).width / atlas[0] : 1;
    const lod: N = clamp(log2(max(max(dot(dx.mul(size), dx.mul(size)), dot(dy.mul(size), dy.mul(size))), 1e-6)).mul(0.5).add(Math.log2(small)).sub(0.4), 0, small < 1 ? 2 : 3).toVar();
    const fold: N = (texture(cloth, spot) as N).level(lod).toVar(), ink: N = (texture(dye, spot) as N).level(lod).toVar();
    const kind = (k: number): N => step(abs(B.w.sub(k)), 0.5);
    // ---- what the place is of: skin on a head and on hands, and on arms and legs that are bare (there both shares are whole), an eye
    // (whole both, on a head: its own light and dark stand in the brightness)
    const head: N = kind(CLOTH.skin).toVar(), tied: N = kind(CLOTH.tied).toVar(), bun: N = kind(CLOTH.bun).toVar(), hair: N = kind(CLOTH.hair).add(tied).add(bun).toVar(), both: N = smoothstep(0.55, 0.9, min(ink.x, ink.y)).mul(float(1).sub(hair)).toVar(), seen: N = both.mul(head).toVar(), bare: N = both.mul(float(1).sub(head)).toVar();
    // (a lid is what lies over the eye: skin, with its lashes at the edge)
    const over: N = laid.w.add(10).toVar(), soft: N = max(dFdx(laid.w).abs(), dFdy(laid.w).abs()).max(2e-4).toVar(), shut: N = smoothstep(soft.negate(), soft, over).mul(seen).toVar(), eye: N = seen.mul(float(1).sub(shut)).toVar();
    // (what is painted with the second colour on a head is hair: brows, a beard, the roots)
    const skin: N = head.mul(float(1).sub(eye)).mul(float(1).sub(ink.x.mul(0.8).mul(float(1).sub(shut)))).add(bare).toVar();
    // (oily between the brows and the hair and down the nose: by the place on the head)
    const oily: N = max(smoothstep(0.014, 0.032, over).mul(smoothstep(0.082, 0.055, over)).mul(smoothstep(0.052, 0.022, abs(rest.x))).mul(0.8), smoothstep(0.017, 0.008, abs(rest.x)).mul(smoothstep(-0.055, -0.045, over)).mul(smoothstep(0.004, -0.012, over))).mul(skin).mul(head).mul(smoothstep(0.045, 0.075, rest.z)).mul(level('oil')).toVar();
    // ---- threads and pores, for who is near
    let thread: N = vec4(0, 0, 0.5, 0);
    // (hair runs from the crown down whatever way its net was laid: by the place on the head)
    const restX: N = dFdx(rest).toVar(), restY: N = dFdy(rest).toVar(), pole: N = mix(mix(vec3(...CROWN), vec3(...BAND), tied) as N, vec3(...BUN), bun).toVar(), front: N = vec3(0, pole.z.negate(), pole.y).toVar(), q: N = rest.sub(vec3(...MIDDLE_OF_HEAD)).toVar();
    const ahead: N = dot(q, front).toVar(), out: N = vec2(q.x, ahead).length().max(1e-4).toVar(), combed: N = vec2(atan(q.x, ahead).mul(STRANDS / (2 * Math.PI)), dot(q, pole).sub(out).div(STRAND));
    if (weave) {
      // (what is worn under a cardigan or a coat is a shirt: its second colour is of plain cloth)
      const of = [[CLOTH.knit, 1], [CLOTH.denim, 2], [CLOTH.tweed, 3], [CLOTH.leather, 4]] as const, itself: N = float(1).sub(step(0.5, ink.x)).toVar(), layer: N = of.reduce((l: N, [cloth_, k]) => l.add(kind(cloth_).mul(k)), float(0)).mul(itself).toVar(), wide: N = of.reduce((l: N, [cloth_, k]) => l.add(kind(cloth_).mul(1 / WOVEN[k] - 1 / WOVEN[0])), float(0)).mul(itself).add(1 / WOVEN[0]).toVar();
      const texels: N = spot.mul(size), flesh: N = max(head, bare);
      const uv: N = mix(mix(texels.mul(wide).mul(TEXEL), texels.mul(vec2(TEXEL_HEAD[0], TEXEL_HEAD[1])).div(WOVEN[5]), flesh), combed, hair);
      const drawn: N = (texture(weave, uv) as N).depth(int(mix(mix(layer, float(5), flesh), float(6), hair).add(0.5))).toVar(), much: N = level('weave').mul(float(1).sub(max(hair.mul(max(ink.y, lock.mul(0.65))), eye))).mul(float(1).sub(kind(CLOTH.knit).mul(step(A.w, FINE + 0.02)).mul(0.7))).toVar();
      thread = vec4(drawn.xy.mul(2).sub(1).mul(much), mix(float(0.5), drawn.z, much), 0);
    }
    thread = thread.toVar();
    // (hair lies in strands a finger's breadth and less wide, each with its own light: combed back smooth it was a band of cloth)
    const tress = (n: number, wide: N): N => {
      const t: N = combed.x.mul(n).add(sin(combed.y.mul(2.3).add(combed.x)).mul(0.3)).toVar(), i: N = floor(t).toVar(), any = (k: N): N => fract(sin(k.mul(12.9898)).mul(43758.5453));
      return mix(any(i), any(i.add(1)), smoothstep(0, 1, fract(t))).sub(0.5).mul(wide);
    };
    const wisps: N = max(restX.length(), restY.length()).toVar(), tresses: N = tress(9, smoothstep(0.008, 0.003, wisps)).mul(1.1).add(tress(23, smoothstep(0.0035, 0.0012, wisps)).mul(0.9)).mul(hair).mul(level('tress')).toVar();
    // ---- the creases in the crook of a bent joint, across it: round ridges and narrow valleys, none of them level
    const px: N = max(restX.length(), restY.length()).max(1e-5).toVar();
    const creased: N = clamp(laid.w, 0, 1).mul(float(1).sub(max(max(head, hair), bare))).mul(smoothstep(0.45, 0.15, px.div(CREASE))).mul(level('crease')).toVar();
    const wave: N = sin(rest.y.mul(Math.PI / CREASE).add(sin(rest.x.mul(38).add(rest.z.mul(21))).mul(0.75)).add(sin(rest.z.mul(47).sub(rest.x.mul(17)).add(rest.y.mul(19))).mul(0.6))).toVar(), ridge: N = sqrt(wave.mul(wave).add(0.05)).toVar(), heave: N = ridge.mul(creased).mul(CREASE * 0.2).toVar(), heaveX: N = dFdx(heave).toVar(), heaveY: N = dFdy(heave).toVar();
    // ---- the folds: a slope in the net's own directions, which the picture's derivatives give
    const strand: N = property('vec3', 'manStrand');
    this.normalNode = Fn(() => {
      const N0: N = normalViewGeometry, q0: N = dFdx(positionView).toVar(), q1: N = dFdy(positionView).toVar(), det: N = dx.x.mul(dy.y).sub(dy.x.mul(dx.y)).toVar(), f: N = sign(det).toVar();
      const du: N = q0.mul(dy.y).sub(q1.mul(dx.y)).mul(f).toVar(), dv: N = q1.mul(dx.x).sub(q0.mul(dy.x)).mul(f).toVar();
      const along: N = du.sub(N0.mul(dot(du, N0))).toVar(), long: N = along.length().toVar();
      const U: N = along.div(max(long, 1e-12)).toVar(), across: N = cross(N0, U).toVar(), V: N = across.mul(sign(dot(across, dv)).add(1e-4)).toVar();
      const s: N = fold.xy.mul(2).sub(1).mul(float(1).sub(hair.mul(0.25))).add(thread.xy.mul(mix(mix(float(0.8), float(0.35), max(head, bare)), float(0), hair))).toVar();
      const r0: N = cross(q1, N0).toVar(), dent: N = r0.mul(heaveX).add(cross(N0, q0).mul(heaveY)).mul(sign(dot(q0, r0))).div(max(abs(dot(q0, r0)), 1e-12));
      const n: N = U.mul(s.x).add(V.mul(s.y)).add(N0.mul(max(float(1).sub(dot(s, s)), 0.04).sqrt())).sub(dent);
      // (which way on the picture the strands run: where the angle round the pole stays the same)
      const turns = (d: N): N => ahead.mul(d.x).sub(q.x.mul(dot(d, front))), nearer = (d: N): N => dot(d, pole).sub(q.x.mul(d.x).add(ahead.mul(dot(d, front))).div(out));
      const ux: N = turns(restX).toVar(), uy: N = turns(restY).toVar(), way: N = q1.mul(ux).sub(q0.mul(uy)).mul(sign(ux.mul(nearer(restY)).sub(uy.mul(nearer(restX))))).toVar(), comb: N = normalize(way.sub(N0.mul(dot(way, N0))).add(V.mul(1e-9))).toVar();
      // (a lock's own picture has them run down it)
      const down: N = mix(comb, V, lock).toVar();
      strand.assign(mix(V, down, hair));
      const bent: N = normalize(mix(N0, n, step(1e-11, long)).add(cross(down, N0).mul(thread.x.mul(hair).mul(0.7))) as N).toVar(), up: N = (cameraViewMatrix.mul(vec4(0, 1, 0, 0)) as N).xyz.toVar();
      // (skin that looks down, under a chin and a nose, gets light from the breast and the shoulders below it, which no light here knows of)
      return normalize(bent.add(up.mul(max(dot(bent, up).negate(), 0).mul(skin).mul(0.55))) as N);
    })() as never;
    // ---- woven patterns, as far as they are not finer than the pixels
    const light: N = dot(A.xyz, vec3(0.2126, 0.7152, 0.0722)).toVar();
    const lines = (v: N, period: number, share: number): N => {
      const w: N = px.div(period), t: N = abs(fract(v.div(period)).sub(0.5)).mul(2);
      return mix(smoothstep(float(1 - share).sub(w), float(1 - share).add(w), t), float(share), smoothstep(0.18, 0.42, w));
    };
    // (stripes lie straight on the cloth: made to go up and down with the folds they were saws on the ribs of every hem and cuff)
    const stripes: N = lines(rest.y, 0.042, 0.42).mul(kind(CLOTH.stripes)), check: N = lines(rest.y, 0.07, 0.4).add(lines(spot.x.mul(atlas[0] * TEXEL), 0.07, 0.4)).mul(0.5).mul(kind(CLOTH.check)), pin: N = lines(spot.x.mul(atlas[0] * TEXEL), 0.016, 0.1).mul(kind(CLOTH.pin));
    const other: N = mix(vec3(0.6, 0.59, 0.56) as N, vec3(0.03, 0.035, 0.05), step(0.2, light));
    // (jeans are worn pale on the thighs)
    const worn: N = kind(CLOTH.denim).mul(smoothstep(0.02, 0.09, rest.z)).mul(smoothstep(0.42, 0.6, rest.y)).mul(smoothstep(0.86, 0.72, rest.y));
    // (a face is not of one colour: blood shows on the nose, the cheeks, the ears and the lids, with one more than with another; the brow is yellower)
    const beside: N = abs(rest.x).toVar(), spotAt = (x: number, y: number, r: number): N => smoothstep(r, r * 0.2, vec2(beside.sub(x), over.sub(y)).length());
    const flush: N = max(max(spotAt(0, -0.041, 0.021), spotAt(0.037, -0.035, 0.03).mul(0.75)), max(max(smoothstep(0.066, 0.072, beside), spotAt(0.032, -0.003, 0.02).mul(0.55)), spotAt(0, -0.098, 0.024).mul(0.4))).mul(fract(dot(A.xyz, vec3(37, 91, 53)).add(dot(B.xyz, vec3(71, 23, 47)))).mul(0.9).add(0.55)).sub(smoothstep(0.012, 0.035, over).mul(0.15));
    const own: N = mix(A.xyz, other, stripes.mul(0.85).add(check.mul(0.4)).add(pin.mul(0.16))).mul(worn.mul(0.45).add(1)).mul(mix(vec3(1), vec3(1.05, 0.84, 0.8), flush.mul(head).mul(level('flush'))) as N);
    const wet: N = wetness.mul(smoothstep(1.3, 0.15, rest.y).mul(0.6).add(0.25)).toVar();
    // (a lock's inner side is dark where the hair is; fair hair lets the light through)
    const fair: N = smoothstep(0.03, 0.2, light).mul(hair).mul(level('fair')).toVar();
    // (hollows get less light from all sides, and a fold's bottom from a lamp too)
    const hollow: N = min(fold.z.mul(1.1), 1).mul(mix(1, ridge.mul(0.55).add(0.5).min(1), creased)).toVar(), deep: N = mix(float(1), hollow, level('hollow')).mul(float(1).sub(inner.mul(mix(0.6, 0.12, fair)))).toVar(), lamplit: N = mix(deep, float(1), skin.mul(0.7)).toVar();
    // (an eye's own light: up to a quarter the iris' brown, over a half the white)
    const painted: N = mix(mix(own, B.xyz, ink.x), C.xyz, ink.y.mul(float(1).sub(both))).mul(ink.z.mul(2)), iris: N = mix(vec3(0.62, 0.36, 0.22) as N, vec3(0.8, 0.76, 0.73), smoothstep(0.22, 0.47, ink.z)).mul(ink.z);
    // (what stands off cloth, wool most, catches light where one looks along it)
    const fuzz: N = float(1).sub(max(dot(normalView, positionViewDirection), 0)).pow(3).mul(kind(CLOTH.knit).add(kind(CLOTH.tweed)).mul(0.5).add(0.3)).mul(float(1).sub(max(max(head, hair), max(bare, kind(CLOTH.leather))))).mul(level('fuzz'));
    const lashes: N = smoothstep(0.0016, 0.0004, over).mul(smoothstep(0.004, 0.001, soft)), shown: N = mix(mix(painted.mul(thread.z.mul(2)).mul(fuzz.add(1)).mul(tresses.mul(0.45).add(1)), iris, seen), own.mul(mix(0.88, 0.16, lashes)), shut).toVar();
    this.colorNode = vec4(shown.mul(lamplit).mul(float(1).sub(wet.mul(0.32))), 1) as never;
    // (lips are smoother than the skin round them, and it is oily where it is thick: over the brows and on the nose)
    this.roughnessNode = clamp(mix(A.w, float(0.5), bare).sub(ink.y.mul(head).mul(0.12)).sub(oily.mul(0.17)).add(ink.x.mul(head).mul(0.2)).add(thread.z.sub(0.5).mul(-0.3)).mul(float(1).sub(wet.mul(0.35))).mul(float(1).sub(eye.mul(0.8))), 0.1, 1) as never;
    this.aoNode = citySky().mul(deep) as never;
    this._flesh = { skin, hair: hair.mul(float(1).sub(ink.y)), eye, strand, lustre: thread.z.mul(2).mul(tresses.mul(0.7).add(1)), gloss: mix(1, mix(mix(mix(float(0.38), float(1), smoothstep(0.72, 0.42, A.w)), float(0.24), hair), mix(float(0.72), float(1.15), oily), skin).max(eye), level('gloss')).toVar() };
    // a telephone's glass, and what it throws on a face
    this.emissiveNode = vec3(0.72, 0.85, 1).mul(step(C.w, -0.5).mul(ink.x).mul(level('screen')).mul(dark.mul(0.75).add(0.25)).add(shown.mul(max(C.w, 0)).mul(level('face')))) as never;
    // Where hair ends, in tips or single hairs, it is left out (its second share says where): the scalp under it is of its
    // colour. The edge is as soft as a pixel where frames are gathered over time, else it is cut.
    const lo: N = vary(is.w), hi: N = vary(more.w), d: N = grain(), ends: N = hair.mul(ink.x);
    this.maskNode = d.greaterThanEqual(lo).and(d.lessThan(hi)).and(ends.lessThan(d.mul(0.5).add(0.25))) as never;
    // (a face has its hollows painted on: the picture's occlusion would stand on it in blotches, and round every loose lock)
    this.outputNode = vec4(output.rgb, spare(max(head, hair))) as never;
  }

  override setupLightingModel() {
    return new FleshModel(this._flesh);
  }
}

/** the same figure for the shadow maps: only where it is */
function casterMaterial(fig: Figure) {
  const mat = new MeshBasicNodeMaterial();
  mat.name = 'town-people-shadow';
  mat.positionNode = Fn(() => {
    const v = vertex(fig);
    return stand(fig.bend(v.p, null, v.cls, v.bones, v.shares, false).now, at.w, at.xyz);
  })();
  return mat;
}

/** the bone of the left foot, and where the middle of its sole lies at rest (`people_body.py` `JOINTS`: between the man's and the woman's) */
const FOOT = 5, SOLE = [0.096, 0, 0.044] as const;
/**
 * The dark under somebody: a wide faint one, which his body takes from the sky, and a dark one under each shoe, which goes
 * where the shoe goes and pales as it is lifted.
 */
function underMaterial(fig: Figure) {
  const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  mat.name = 'town-people-ground';
  // (it goes where they go: what frames before had of it would stay behind on the paving as a torn dark mark at every step)
  mat.userData.reactive = 1;
  const q: N = varyingProperty('vec3', 'manUnder');
  mat.positionNode = Fn(() => {
    const g: N = positionGeometry, foot: N = step(0.5, abs(g.z)).toVar(), side: N = sign(g.z).toVar();
    // (by day it is the sky alone that he takes away, and the sun's own shade is in the shadow map: at night's strength it stood round every shoe as a brown stain)
    // (the right leg's bones follow the left one's)
    const bone: N = vec3(mix(float(FOOT + 4), float(FOOT), step(0, side)), 0, 0).toVar(), one: N = vec3(1, 0, 0);
    const { now } = fig.bend(vec3(side.mul(SOLE[0]), SOLE[1], SOLE[2]), null, float(0), bone, one, false), sole: N = now.toVar();
    const at_: N = stand(vec3(sole.x, 0, sole.z).mul(foot).add(vec3(g.x, 0, g.y)), at.w, at.xyz).toVar();
    const lifted: N = smoothstep(0.075, 0.012, max(sole.y, 0)).toVar(), P: N = at_.add(vec3(0, 0.004, 0)).toVar();
    const wide: N = mix(float(0.54), float(0.1), foot), long: N = mix(float(0.54), float(0.19), foot), much: N = level('under').mul(mix(float(0.6) as N, lifted.mul(1.25), foot)).mul(dark.mul(0.6).add(0.4)), air: N = lightTransmission(P);
    q.assign(vec3(g.x.div(wide), g.y.div(long), much.mul(more.w).mul(air)) as N);
    // (towards the eye along the line of sight until it is 5 cm higher: the paving under it is drawn that exactly at best)
    const eye: N = cameraPosition.sub(P);
    return P.add(eye.mul(min(float(0.05).div(max(eye.y, 0.4)), 0.1)));
  })();
  const r: N = q.xy.length();
  mat.colorNode = vec4(vec3(0), smoothstep(1, 0.12, r).mul(q.z) as N) as never;
  return mat;
}
/** three discs of eight corners: z = 0 the body's, 1 and −1 the left and the right shoe's */
function underGeometry() {
  const g = new THREE.BufferGeometry(), p: number[] = [], index: number[] = [];
  for (const [side, x, y] of [[0, 0.54, 0.54], [1, 0.1, 0.19], [-1, 0.1, 0.19]]) {
    const o = p.length / 3;
    for (let k = 0; k < 8; k++) p.push(Math.sin((k * Math.PI) / 4) * x, Math.cos((k * Math.PI) / 4) * y, side);
    for (let k = 1; k < 7; k++) index.push(o, o + k, o + k + 1);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.setIndex(index);
  return g;
}

/** an umbrella's canopy: eight ribs of 58 cm; m from the hand up to its top */
const RIBS = 8, WIDTH = 0.5, SHAFT = 0.8, DOME = 0.2;
/**
 * An umbrella in its own frame (the hand at the origin, the shaft along y): `uv.x` 0 = frame, 1 = canopy, `uv.y` how far out
 * on it; `whole`: with shaft, handle and tip.
 */
function umbrellaGeometry(whole: boolean) {
  const g = new THREE.BufferGeometry(), p: number[] = [], n: number[] = [], uv: number[] = [], q: number[] = [];
  const rows = [0, 0.3, 0.56, 0.8, 1], B = 0.95, PANEL = 3;
  // (the cloth hangs from rib to rib: flat across a panel, drawn in at its edge, with a fold over every rib)
  const at = (a: number, t: number, f: number): [number, number, number] => {
    const between = Math.sin(Math.PI * f), r = ((WIDTH * Math.sin(t * B)) / Math.sin(B)) * (1 - 0.085 * between * (0.55 + 0.45 * t)), y = SHAFT - (DOME * (1 - Math.cos(t * B))) / (1 - Math.cos(B)) + 0.016 * t * t * between;
    return [r * Math.sin(a), y, r * Math.cos(a)];
  };
  for (let k = 0; k < RIBS; k++) {
    const o = p.length / 3;
    for (const t of rows) for (let c = 0; c <= PANEL; c++) {
      const E = 1e-3, turn = (f: number) => ((k + f) / RIBS) * 2 * Math.PI, f = c / PANEL, g0 = Math.min(1 - E, f), t0 = Math.max(0.02, t), A = at(turn(g0), t0, g0), U = at(turn(g0 + E), t0, g0 + E).map((v, i) => v - A[i]), V = at(turn(g0), t0 + E, g0).map((v, i) => v - A[i]);
      const m = [V[1] * U[2] - V[2] * U[1], V[2] * U[0] - V[0] * U[2], V[0] * U[1] - V[1] * U[0]], l = Math.hypot(m[0], m[1], m[2]) * Math.sign(m[1] || 1);
      p.push(...at(turn(f), t, f)), n.push(m[0] / l, m[1] / l, m[2] / l), uv.push(1, t);
    }
    for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c < PANEL; c++) {
      const a = o + r * (PANEL + 1) + c, b = a + 1, d = a + PANEL + 1, e = d + 1;
      if (r) q.push(a, d, b);
      q.push(b, d, e);
    }
  }
  if (whole) {
    // shaft, tip and a hooked handle as one bent rod
    const line: [number, number, number][] = [[SHAFT + 0.05, 0, 0.003], [SHAFT, 0, 0.0045], [0.05, 0, 0.0045], [0.045, 0, 0.0115], [-0.06, 0, 0.0115], [-0.085, 0.012, 0.0115], [-0.093, 0.035, 0.0115], [-0.078, 0.058, 0.0105]], sides = 5;
    const first = p.length / 3;
    line.forEach(([y, z, r]) => {
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * 2 * Math.PI;
        p.push(r * Math.sin(a), y, z + r * Math.cos(a)), n.push(Math.sin(a), 0, Math.cos(a)), uv.push(0, y < 0.049 ? 1 : 0);
      }
    });
    for (let r = 0; r + 1 < line.length; r++) for (let k = 0; k < sides; k++) {
      const a = first + r * (sides + 1) + k, b = a + 1, d = a + sides + 1, e = d + 1;
      q.push(a, d, b, b, d, e);
    }
    // the stays, from the slide on the shaft out to the ribs
    for (let k = 0; k < RIBS; k++) {
      const a = (k / RIBS) * 2 * Math.PI, o = p.length / 3, out = at(a, 0.52, 0), wide = 0.0022;
      for (const [x, y, z] of [[0.006 * Math.sin(a), SHAFT - 0.21, 0.006 * Math.cos(a)], out]) for (const e of [-wide, wide]) p.push(x + e * Math.cos(a), y - 0.004, z - e * Math.sin(a)), n.push(0, -1, 0), uv.push(0, 0);
      q.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)), g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)), g.setIndex(q);
  return g;
}
/** An umbrella's cloth lets through some of the light that falls on its other side (a black one's hardly any). */
class CanopyModel extends PhysicalLightingModel {
  /** (`coatGlint.ts` `LightReads`) */
  readonly reads: N[];
  constructor(private readonly cloth: N, private readonly below: N) {
    super();
    this.reads = [cloth, below, normalViewGeometry];
  }
  override direct(...args: Parameters<PhysicalLightingModel['direct']>) {
    const [{ lightDirection, lightColor, reflectedLight }] = args;
    super.direct(...args);
    const through: N = max(dot(normalViewGeometry as N, lightDirection as N).negate(), 0).mul(this.below.mul(0.6).add(0.2)).mul(this.cloth.w);
    (reflectedLight.directDiffuse as N).addAssign((lightColor as N).mul(this.cloth.xyz).mul(this.cloth.xyz.sqrt()).mul(through).div(Math.PI));
  }
}

/** `clear`: the canopies of clear foil alone, over what is seen through them; else everything of the others, and the clear ones' frames */
function umbrellaMaterial(fig: Figure, clear: boolean) {
  const mat = new MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide, transparent: clear, depthWrite: !clear });
  mat.name = clear ? 'town-umbrella-clear' : 'town-umbrella';
  mat.userData.lampBeam = 1;
  mat.userData.stands = true;
  mat.userData.lampGlint = LAMP_GLINT;
  const part: N = attribute('uv', 'vec2'), shade: N = varyingProperty('vec4', 'manShade'), rest: N = vary(positionGeometry), { m, w } = fig.f.figures;
  mat.positionNode = Fn((builder: NodeBuilder) => {
    const o: N = fig.look(float(WORN - 1)).toVar(), type: N = floor(o.w.mul(255).add(0.5)).toVar(), woman: N = step(7.5, type).toVar(), left: N = step(3.5, type.sub(woman.mul(8))).toVar();
    const foil: N = step(type.sub(woman.mul(8)).sub(left.mul(4)), 1.5).toVar(), grip: N = mix(vec3(...m.grip), vec3(...w.grip), woman).toVar();
    grip.x.mulAssign(left.mul(2).sub(1));
    const { now } = fig.bend(grip, null, mix(float(2), float(1), left), vec3(3, 0, 0), vec3(1, 0, 0), false);
    const hand: N = now.toVar();
    // the shaft leans to the head: its top is over it, however the hand moves
    // (everybody holds his a little otherwise, further ahead, aslant, higher: in a crowd they lie over one another, not in one plane)
    // (and away from the next one's, one of the two higher: what the head does otherwise stands in no umbrella's record, `apart` does)
    const long: N = chance(2).mul(0.2).add(0.88).add(more.z), aslant: N = vec2(chance(4).sub(0.5).mul(0.2), chance(6).mul(0.24).sub(0.06)).add(more.xy);
    const top: N = vec3(hand.x.mul(0.18).add(aslant.x), hand.y.add(SHAFT), hand.z.mul(0.42).add(0.01).add(aslant.y)), Y: N = normalize(top.sub(hand)).toVar(), X: N = normalize(cross(Y, vec3(0, 0, 1))).toVar(), Z: N = cross(X, Y).toVar();
    // (turned any way in the hand)
    const a: N = chance(0).mul(Math.PI / 4), c: N = cos(a), s: N = sin(a), spin = (v: N): N => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    const place = (v: N): N => X.mul(v.x).add(Y.mul(v.y.mul(mix(1, long, step(0.06, v.y))))).add(Z.mul(v.z));
    // a canopy that is the other mesh's to draw is drawn together in one point
    const here: N = mix(float(1), clear ? foil : float(1).sub(foil), part.x), g: N = positionGeometry, q: N = hand.add(place(spin(mix(vec3(0, SHAFT, 0), g, here)))).toVar();
    shade.assign(vec4(mix(mix(vec3(0.045), vec3(0.55), step(part.y, 0.5)), o.xyz.mul(o.xyz), part.x), part.x));
    normalLocal.assign(stand(place(spin(attribute('normal', 'vec3'))), at.w, vec3(0)));
    if (builder.renderer.getMRT()?.has('velocity')) positionPrevious.assign(stand(q, was.w, was.xyz));
    return stand(q, at.w, at.xyz);
  })();
  mat.aoNode = citySky() as never;
  const turn: N = fract(atan(rest.x, rest.z).mul(RIBS / (2 * Math.PI)).add(8.5)).sub(0.5).mul((2 * Math.PI) / RIBS), r: N = rest.xz.length(), px: N = max(dFdx(rest).length(), dFdy(rest).length()).max(1e-5).toVar();
  const rib: N = smoothstep(px.mul(0.8).add(0.003), px.mul(0.2), abs(turn).mul(r)).mul(min(float(0.006).div(px), 1)).toVar();
  if (clear) {
    // ---- foil: hardly there but for its ribs, its rim and what shines on it
    const rim: N = smoothstep(px.add(0.012), px.mul(0.3), abs(r.sub(WIDTH * 0.965))).mul(min(float(0.01).div(px), 1));
    const flat: N = abs(dot(normalView, positionViewDirection)), edge: N = float(1).sub(flat).pow(3);
    mat.colorNode = vec4(0.72, 0.75, 0.77, 1) as never;
    mat.roughnessNode = float(0.16) as never;
    mat.opacityNode = clamp(max(rib.mul(0.7), rim.mul(0.5)).add(edge.mul(0.42)).add(0.1), 0, 0.85) as never;
  } else {
    // ---- cloth: from below one sees the ribs, and the light that comes through it
    const below: N = float(1).sub(float(frontFacing as N)).mul(shade.w).toVar();
    mat.colorNode = vec4(mix(shade.xyz, vec3(0.24), rib.mul(below).mul(0.85)), 1) as never;
    mat.setupLightingModel = () => new CanopyModel(shade, below);
    mat.normalNode = normalize((normalView as N).add((cameraViewMatrix.mul(vec4(0, 1, 0, 0)) as N).xyz.mul(below.mul(0.8)).mul(shade.xyz.sqrt()))) as never;
    mat.roughnessNode = mix(float(0.4), float(0.62), shade.w) as never;
  }
  const lo: N = vary(is.w), hi: N = vary(more.w), d: N = grain();
  mat.maskNode = d.greaterThanEqual(lo).and(d.lessThan(hi)) as never;
  return mat;
}

/** what the view remembers of somebody */
export class Drawn {
  readonly record = new Float32Array(ROOM);
  readonly gait: Gait;
  readonly umbrella: number;
  /** how his umbrella gives way to the next one's: m to the side and ahead, and how much higher it is held (of its shaft) */
  readonly apart = [0, 0, 0];
  frame = -2;
  /** how far his head was turned and one pose had gone over into the next, a frame ago */
  yaw = 0;
  mix = 0;
  /** too far off to be shown (where he is not faded out) */
  beyond = false;
  constructor(who: Person, looks: readonly Look[], all: Repertoire) {
    const l = looks[who.look], r = this.record;
    this.gait = new Gait(who, l, all);
    this.umbrella = l.umbrella;
    (r[5] = l.scale), (r[6] = l.girth);
  }
}

const _m = new THREE.Matrix4(), _frustum = new THREE.Frustum();
/** m round somebody's middle (so high over his feet) that he and what he carries take up */
const MIDDLE = 0.95, ROUND = 1.25;
/** m within which two umbrellas are in each other's way; how far each goes aside for it (m) and up or down (of the shaft); from how far away nobody sees it */
const CANOPY = 1.15, ASIDE = 0.24, UP = 0.12, CROWDED = 45;

export class PeopleView {
  readonly group = new THREE.Group();
  readonly tune = PEOPLE;
  /** live numbers for a probe */
  /** who holds an umbrella near by; how many of them this frame has seen so far */
  private readonly close: Person[] = [];
  private open = 0;
  readonly count = { drawn: 0, levels: [0, 0, 0, 0], casters: 0, umbrellas: 0, triangles: 0 };
  readonly looks: readonly Look[];

  private readonly levels: Batch[];
  private readonly casters: Batch | null;
  private readonly under: Batch;
  private readonly umbrellas: Batch;
  private readonly foils: Batch;
  private readonly all: Repertoire;
  /** the picture's six planes, four numbers each */
  private readonly planes = new Float64Array(24);
  private readonly trash: { dispose(): void }[] = [];
  private readonly triangles: number[];
  private readonly reach: number;
  private readonly ends: number[];
  /** how far (m) the nearest are, as many as the finest level has room for and one more; where that level ends now */
  private readonly nearest = new Float64Array(MOST[0] + 1);
  private finest: number;
  /** how many it has drawn */
  frame = 0;
  private rain = 0;

  /** `reach`: × the distances of the levels, `near`: × that of the finest once more (it has five times the triangles of the next) */
  constructor(files: PeopleFiles, { shadows, reach = 1, near = 1 }: { shadows: boolean; reach?: number; near?: number }) {
    this.group.name = 'people';
    this.reach = reach;
    this.ends = REACH.map((m, k) => m * (k ? 1 : near));
    this.finest = this.ends[0];
    const { figures } = files;
    this.looks = files.outfits?.looks ?? Array.from({ length: LOOKS }, (_, i) => makeLook(i));
    this.all = repertoire(figures);
    const fig = new Figure(figures, files.outfits?.table ?? wardrobe(this.looks, figures)), cloth = pictureOf(files.cloth), dye = pictureOf(files.dye), weave = files.weave ? wovenOf(files.weave) : null, body = new PeopleMaterial(fig, cloth, dye, weave), shapes = figures.levels.map(levelGeometry);
    this.triangles = figures.levels.map((l) => l.index.length / 3);
    this.levels = shapes.map((g, l) => this.put(new Batch(`people-${l}`, g, body, ROOM, MOST[l], RECORD), DRAW_ORDER.vehicle + 0.06 + 0.01 * l));
    for (const b of this.levels) b.mesh.receiveShadow = shadows;
    const thin = casterMaterial(fig), feet = underMaterial(fig), closed = umbrellaMaterial(fig, false), foil = umbrellaMaterial(fig, true);
    this.casters = shadows ? this.put(new Batch('people-shadow', shapes[2], thin, ROOM, CASTERS, RECORD), 0) : null;
    if (this.casters) this.casters.mesh.layers.set(CASTER_LAYER), (this.casters.mesh.castShadow = this.casters.mesh.userData.shadowAhead = true);
    this.under = this.put(new Batch('people-ground', underGeometry(), feet, ROOM, UNDER, RECORD), 2.1);
    this.umbrellas = this.put(new Batch('people-umbrellas', umbrellaGeometry(true), closed, ROOM, UMBRELLAS, RECORD), DRAW_ORDER.vehicle + 0.1);
    this.foils = this.put(new Batch('people-umbrellas-clear', umbrellaGeometry(false), foil, ROOM, UMBRELLAS, RECORD), 2.6);
    this.trash.push(fig, cloth, dye, body, thin, feet, closed, foil, ...shapes, ...(weave ? [weave] : []));
  }
  private put(b: Batch, order: number) {
    b.mesh.renderOrder = order;
    this.group.add(b.mesh);
    return b;
  }

  /** the time of day: telephones shine by night; umbrellas are up in the rain */
  dress(p: { night: number; rain: number }) {
    (dark.value = p.night), (this.rain = p.rain);
  }

  /** A frame: `now` = the clock everybody shares. */
  update(people: readonly Person[], now: number, dt: number, camera: THREE.Camera | undefined, relieved = false) {
    const { levels, casters, under, umbrellas, foils, count, reach, ends, rain, planes } = this, prev = this.frame++, farthest = (REACH[3] + OVER[3]) * reach, fades = gathering.value > 0.5;
    clock.value = now % 4096;
    if (camera) {
      _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      _frustum.planes.forEach(({ normal: n, constant }, k) => planes.set([n.x, n.y, n.z, constant], 4 * k));
    }
    for (const b of levels) b.n = 0;
    under.n = umbrellas.n = foils.n = count.drawn = 0;
    if (casters) casters.n = 0;
    const finest = this.crowd(people, dt);
    for (const p of people) {
      const there = fades ? p.there : +(p.there > 0.5);
      if (there <= 0.01 || p.far > farthest) continue;
      const y = onDoorstep(p.x, p.y, p.z, relieved);
      const out = camera ? outside(planes, p.x, y + MIDDLE, p.z) : 0, seen = out < ROUND, throws = casters !== null && p.far < CASTS && there > 0.5 && out < ROUND + THROWN;
      if (!seen && !throws) continue;
      const far = p.far / reach, l = (p.drawn ??= new Drawn(p, this.looks, this.all)) as Drawn, r = l.record, g = l.gait;
      if (!fades && (l.beyond = far > REACH[3] + (l.beyond ? -OVER[3] : 0))) continue;
      // (what somebody's body does is worked out only while he is seen)
      if (l.frame !== prev) g.forget();
      g.update(dt, now, rain);
      // ---- where he is, and where he was
      if (l.frame === prev) (r[16] = r[0]), (r[17] = r[1]), (r[18] = r[2]), (r[19] = r[3]);
      (r[0] = p.x), (r[1] = y), (r[2] = p.z), (r[3] = p.heading + g.turn);
      const yaw = Math.max(-0.95, Math.min(0.95, p.head + g.glance - 0.6 * g.turn));
      if (l.frame !== prev) (r[16] = r[0]), (r[17] = r[1]), (r[18] = r[2]), (r[19] = r[3]), (l.yaw = yaw), (l.mix = g.mix);
      l.frame = this.frame;
      (r[4] = p.look + (g.phone > 0.5 ? (this.looks[p.look].sex === 'm' ? LOOKS : 2 * LOOKS) : 0)), (r[8] = g.a), (r[9] = g.pa), (r[10] = g.b), (r[11] = g.pb), (r[12] = both(g.mix, 0, 1, Math.abs(g.mix - l.mix) < MIX_BY ? g.mix - l.mix : 0, MIX_BY)), (r[13] = g.left), (r[14] = g.right), (r[15] = g.head), (r[20] = g.da), (r[21] = g.db), (r[22] = both(yaw, -YAW, YAW, yaw - l.yaw, YAW_BY));
      (l.yaw = yaw), (l.mix = g.mix);
      if (throws) (r[7] = 0), (r[23] = 1), push(casters!, r);
      if (!seen) continue;
      count.drawn++, (p.drawnAt = this.frame);
      // ---- which levels: at a boundary both, each with its share of the pixels
      let hi = 1;
      for (let k = 0; k < LEVELS && hi > 0; k++) {
        const lo = k === LEVELS - 1 && !fades ? 0 : Math.min(1, Math.max(0, (far - (k ? ends[k] : finest) + OVER[k]) / (2 * OVER[k])));
        if (lo < hi) {
          (r[7] = lo * there), (r[23] = hi * there);
          let to = k;
          while (to < LEVELS - 1 && levels[to].n >= levels[to].most) to++;
          push(levels[to], r);
        }
        hi = lo;
      }
      if (p.far < SHADES) (r[23] = there * Math.min(1, (SHADES - p.far) / 15)), push(under, r);
      if (rain > 0.5 && l.umbrella) {
        if (p.far < CROWDED) this.giveWay(p, l, dt);
        (r[7] = fades ? Math.min(1, Math.max(0, (far - REACH[3] + OVER[3]) / (2 * OVER[3]))) * there : 0), (r[23] = there), (r[20] = l.apart[0]), (r[21] = l.apart[1]), (r[22] = l.apart[2]);
        push(umbrellas, r);
        if (l.umbrella === 1) push(foils, r);
      }
    }
    this.close.length = this.open;
    this.open = 0;
    for (const b of levels) b.commit();
    under.commit(), umbrellas.commit(), foils.commit(), casters?.commit();
    count.triangles = 0;
    for (let k = 0; k < LEVELS; k++) (count.levels[k] = levels[k].n), (count.triangles += levels[k].n * this.triangles[k]);
    (count.casters = casters?.n ?? 0), (count.umbrellas = umbrellas.n);
  }

  /**
   * Whoever stands nearest is drawn finest: with more people about than the finest level has room for, it ends sooner (places went by the list's order, and in a
   * crowd the man right in front was the coarse one). It gives way at once, and comes back slowly.
   */
  private crowd(people: readonly Person[], dt: number) {
    const { nearest, ends, reach, planes } = this, most = MOST[0], edge = ends[0] + OVER[0];
    let n = 0;
    for (const p of people) {
      const far = p.far / reach;
      if (far >= edge || p.there <= 0.01 || (n > most && far >= nearest[most]) || outside(planes, p.x, p.y + MIDDLE, p.z) >= ROUND) continue;
      let i = Math.min(n++, most);
      for (; i > 0 && nearest[i - 1] > far; i--) nearest[i] = nearest[i - 1];
      nearest[i] = far;
    }
    const to = n > most ? nearest[most] - OVER[0] : ends[0];
    return (this.finest = Math.min(to, this.finest + BACK * dt));
  }

  /** Two umbrellas side by side: each is held away from the other, one of them higher (they went through each other). Who stands near is known from a frame ago. */
  private giveWay(p: Person, l: Drawn, dt: number) {
    const { close, open } = this, c = Math.cos(p.heading), s = Math.sin(p.heading), to = [0, 0, 0];
    this.open++;
    for (const q of close) {
      const x = p.x - q.x, z = p.z - q.z, d = Math.hypot(x, z);
      if (q === p || d > CANOPY || d < 0.05) continue;
      const w = Math.min(1, 1.5 * (1 - d / CANOPY)) / d;
      (to[0] += w * (x * c - z * s)), (to[1] += w * (x * s + z * c)), (to[2] = p.id > q.id ? UP : to[2] || -0.4 * UP);
    }
    close[open] = p;
    const long = Math.max(1, Math.hypot(to[0], to[1])), k = 1 - Math.exp(-3 * dt);
    for (let i = 0; i < 3; i++) l.apart[i] += ((i < 2 ? (ASIDE * to[i]) / long : to[i]) - l.apart[i]) * k;
  }

  dispose() {
    for (const b of [...this.levels, this.under, this.umbrellas, this.foils, this.casters]) b?.mesh.geometry.dispose();
    for (const t of this.trash) t.dispose();
  }
}

function push(b: Batch, r: Float32Array) {
  const o = b.add(), d = b.data;
  if (o >= 0) for (let k = 0; k < ROOM; k++) d[o + k] = r[k];
}

/** m a place lies outside the picture (0: in it) */
function outside(q: Float64Array, x: number, y: number, z: number) {
  let out = 0;
  for (let k = 0; k < 24; k += 4) {
    const d = -(q[k] * x + q[k + 1] * y + q[k + 2] * z + q[k + 3]);
    if (d > out && (out = d) > ROUND + THROWN) break;
  }
  return out;
}

function pictureOf(b: ImageBitmap) {
  const t = new THREE.Texture(b as unknown as HTMLImageElement);
  (t.flipY = false), (t.colorSpace = THREE.NoColorSpace), (t.generateMipmaps = true), (t.minFilter = THREE.LinearMipmapLinearFilter), (t.needsUpdate = true);
  return t;
}

function wovenOf(texels: Uint8Array) {
  const wide = Math.sqrt(texels.length / 4 / WEAVES), t = new THREE.DataArrayTexture(texels as never, wide, wide, WEAVES);
  (t.colorSpace = THREE.NoColorSpace), (t.wrapS = t.wrapT = THREE.RepeatWrapping), (t.magFilter = THREE.LinearFilter), (t.minFilter = THREE.LinearMipmapLinearFilter), (t.generateMipmaps = true), (t.anisotropy = 4), (t.needsUpdate = true);
  return t;
}
