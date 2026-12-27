import * as THREE from 'three';
import { MeshBasicNodeMaterial, StorageBufferAttribute } from 'three/webgpu';
import {
  Discard, Fn, If, Loop, abs, cameraProjectionMatrix, clamp, dFdx, dFdy, dot, exp, exp2, float, floor, int, ivec2, max, min, mix, modelViewMatrix, pow, reflect, renderGroup, screenCoordinate, select, sin, smoothstep, step, storage, texture, textureLoad, uint, uniform, uniformArray,
  varyingProperty, vec2, vec3, vec4, vertexIndex,
} from 'three/tsl';
import { beforeScene } from '../../render/beforeScene';
import { whileProbing } from '../../render/reflectionProbe';
import { forgetShaders, freeBuffers } from '../../render/threeFixes';
import { FACADE, roomStrength, shine } from '../facadeKit';
import { TILE } from '../format';
import { CENTRED, DICE, DISPLAY, FLOORS, FRONT_NUMBERS, OUT, ROOM, ROOM_ROWS, STAFF, WALLS, coatOf, crowdOf, lightOf, outOf, partsOf, pieceIs, rnd, setOf } from './fronts';
import type { GameRenderer } from '../../render/RenderHost';
import type { RoomFiles } from './files';
import { THIRDS, WORDS } from './unpack';

/**
 * The rooms behind the shop windows near the eye, as they stand there: every shelf, table and lamp in its place, whatever way
 * one looks in (`tools/blender/city/shop_models.py`). All of them are one draw call into a picture of their own, before the scene is
 * drawn: what each pixel shows of a room (red, green, blue) and how far before the eye it lies. The glass (`shopFront.ts`) reads it at
 * its own pixel, and tells the frames' gathering over time how that moves. A room is cut to its own window: a point of it is there
 * where the way from the eye to it goes through the glass.
 *
 * The light was worked out with the rooms, at every face's corners: that of the lamps under the ceiling, that of what else
 * shines, and how much each corner sees of the street. So every shop is lit as its number says (`lightOf`), and a closed one has only its
 * fridges on.
 *
 * Which rooms: the nearest `SLOTS` fronts within `REACH`, looked for whenever the eye has gone a metre. There are as many as there are; a
 * list of a few numbers each is all that is sent. What stands at their windows is drawn as rooms of its own, before them. WebGPU only.
 */
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** rooms at once; m: how far off they are looked for, over how many metres they go over into their pictures */
const NEAREST = 24, REACH = 27, OVER = 5;
/** what is drawn at once: a room each, and for each what stands at its window; as many places in the list of where each begins (a power of two: it is halved until found) */
const SLOTS = 2 * NEAREST, PLACES = 64;
/** m: the depth a room's picture is laid on */
const DEEP = 5.5;
/** how rough, how much of a mirror, how strongly it mirrors straight on (`shop_pack.py` `FINISH`) */
const FINISH = [[0.85, 0, 0], [0.5, 0, 0.045], [0.3, 0, 0.05], [0.1, 0, 0.05], [0.045, 0, 0.055], [0.34, 1, 0], [0.1, 1, 0], [0.95, 0, 0], [0.45, 0, 0.04], [0.42, 0, 0.03], [0.01, 1, 0], [1, 0, 0]] as const;
const GOODS = 255, PRINTS = 254, REPEAT = 32, LAMP = 11;

/** live numbers for a probe (`game.city.rooms.live`): 0: the pictures everywhere; how much of the sky before the window comes in by day; from how many metres on the least seen third of a room's faces is left out, and the next; how far those in there lean from one leg to the other, m per m of height */
export const ROOMS = { show: 1, reach: REACH, sky: 0.52, mirror: 1, fewer: [10, 18], sway: 0.016 };

/** per room in the picture: where its glass begins (from the mesh's place) + its first face + `ROW` × which of its lamps are not on (`fronts.ts` `OUT`); the way along + where its part of the front begins and how wide it is; room → front: ×, +, up ×, the front's height; the ceiling's light, what else shines; where the eye is before it (along, up, off) + the cell of its picture + 32 × which of its groups are there + `COAT` × what its walls and its floor are painted */
const ROWS = 5;
const rows = Array.from({ length: SLOTS * ROWS }, () => new THREE.Vector4());
const starts = Array.from({ length: PLACES / 4 }, () => new THREE.Vector4(1e9, 1e9, 1e9, 1e9));
const slots: N = (uniformArray(rows, 'vec4') as N).setName('roomSlots'), startsAt: N = (uniformArray(starts, 'vec4') as N).setName('roomStarts');
const finishes: N = (uniformArray(FINISH.map((f) => new THREE.Vector4(...f, 0)), 'vec4') as N).setName('roomFinishes');

/** (roots of the colours, as the faces' own are) */
const out: N = (uniformArray(OUT.rows.map((r) => new THREE.Vector4(...r, 0)), 'vec4') as N).setName('roomRows');
const coats: N = (uniformArray([...WALLS, ...FLOORS].map((c) => new THREE.Vector4(...c.map(Math.sqrt) as [number, number, number], 0)), 'vec4') as N).setName('roomCoats');
/** (whole numbers up to 2^24 lie in a float as they are: 5 bits the cell, 12 the groups, 3 and 3 the coats) */
const COAT = 2 ** 17, ROW = 2 ** 20;

let probing = false;
whileProbing((on) => void (probing = on));
let reachNow = 0, timeNow = 0;
/** s (begun anew every hour: a float tells no hundredths of large numbers) */
const clock: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => timeNow % 3600), sway: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => ROOMS.sway);
/** m from the eye to where the last of the rooms stands whole (0: none does, or the reflections are being drawn) */
const reach: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => (probing || !ROOMS.show ? 0 : reachNow));

/** what the glass reads: the picture, and how much of it is taken at `far` m from the eye */
export interface NearRooms {
  picture: THREE.Texture;
}
/** what is behind the glass at this pixel: red, green, blue, how far before the eye (m; 0: no room there) */
export const roomSeen = (rooms: NearRooms): N => textureLoad(rooms.picture, ivec2((screenCoordinate as N).xy));
export const roomShare = (far: N): N => smoothstep(reach, max(reach.sub(OVER), 0.01), far).mul(step(0.5, reach));

interface Front {
  x: number;
  y: number;
  z: number;
  rx: number;
  rz: number;
  w: number;
  h: number;
  seed: number;
  cell: number;
  light: number;
  /** where one goes in: m from the corner to the door's middle, how wide it is */
  door: number;
  wide: number;
}
interface Slot {
  f: Front;
  k: number;
  parts: number;
  first: number;
  count: number;
  /** what stands at its window: first face, how many */
  set: readonly [number, number];
  /** who is there and which of those things: a bit for each group; its coats */
  who: number;
  /** how it lies: along the front = its x · `over` + `mid` */
  over: number;
  mid: number;
  /** m² from the eye when it was picked */
  d: number;
}

export class RoomsView implements NearRooms {
  private readonly target = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  private readonly scene = new THREE.Scene();
  private readonly mesh: THREE.Mesh;
  private readonly tiles = new Map<string, { x: number; z: number; fronts: Front[] }>();
  private readonly stood = new THREE.Vector3(NaN, 0, 0);
  private readonly picked: Slot[] = [];
  private readonly off: () => void;
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 5);
  private renderer: GameRenderer | null = null;
  private goal = 0;
  private last = 0;
  readonly live = ROOMS;
  /** rooms and faces in the last picture */
  readonly drawn = { rooms: 0, faces: 0 };

  constructor(private readonly files: RoomFiles, pictures: THREE.Texture) {
    this.target.texture.name = 'rooms near';
    this.target.texture.colorSpace = THREE.NoColorSpace;
    const g = new THREE.BufferGeometry();
    g.setDrawRange(0, 6);
    const faces = new StorageBufferAttribute(files.faces, 1);
    this.mesh = new THREE.Mesh(g, roomMaterial(faces, files, pictures));
    this.mesh.userData.buffers = [faces];
    (this.mesh.name = 'rooms'), (this.mesh.frustumCulled = false);
    this.scene.add(this.mesh);
    this.off = beforeScene((renderer, camera, target) => this.draw(renderer, camera, target));
  }
  get picture() {
    return this.target.texture;
  }

  /** a tile's fronts (`FRONT_NUMBERS`) */
  add({ key, x, z, data: { fronts } }: { key: string; x: number; z: number; data: { fronts?: Float32Array } }) {
    const list: Front[] = [];
    if (fronts) for (let i = 0; i < fronts.length; i += FRONT_NUMBERS) {
      const [a, y, b, rx, rz, w, h, seed, cell, light, door, wide] = fronts.subarray(i, i + FRONT_NUMBERS);
      if (this.files.rooms.has(cell)) list.push({ x: x + a, y, z: z + b, rx, rz, w, h, seed, cell, light, door, wide });
    }
    this.tiles.set(key, { x, z, fronts: list }), this.stood.setX(NaN);
  }
  remove(key: string) {
    this.tiles.delete(key), this.stood.setX(NaN);
  }

  /** the nearest rooms whose glass looks this way */
  private pick(eye: THREE.Vector3) {
    this.stood.copy(eye);
    const list = this.picked, most = REACH * REACH;
    list.length = 0;
    let missed = most;
    for (const t of this.tiles.values()) {
      if (!t.fronts.length || away(t, eye) > most) continue;
      for (const f of t.fronts) {
        // (before the glass: its normal is (−rz, 0, rx))
        const dx = eye.x - f.x, dz = eye.z - f.z;
        if (-dx * f.rz + dz * f.rx < -1.2) continue;
        const parts = partsOf(f.w), span = f.w / parts, along = dx * f.rx + dz * f.rz;
        for (let k = 0; k < parts; k++) {
          const u = Math.min(Math.max(along, k * span), (k + 1) * span), qx = eye.x - f.x - f.rx * u, qz = eye.z - f.z - f.rz * u, qy = Math.max(0, eye.y - f.y - f.h, f.y - eye.y), d = qx * qx + qz * qz + qy * qy;
          if (d > most) continue;
          const room = this.files.rooms.get(f.cell)!;
          let i = list.length;
          while (i && list[i - 1].d > d) i--;
          if (i === NEAREST) {
            missed = Math.min(missed, d);
            continue;
          }
          // (as large as it is; a front wider than the room, or higher, stretches it. A narrower one shows a part of it)
          const over = (rnd(f.seed, k + 3, DICE.turned) < 0.5 ? -1 : 1) * Math.max(1, span / ROOM[0]), aside = f.cell === CENTRED ? 0 : Math.max(ROOM[0] - span, 0) * (rnd(f.seed, k + 3, DICE.aside) - 0.5), mid = (k + 0.5) * span - aside;
          let who = f.light > 0.1 ? crowdOf(f.seed, k, room.who) : 0;
          const set = room.sets[setOf(f.seed, k)] ?? NOTHING;
          if (set[1]) for (let p = 0; p < DISPLAY.pieces; p++) if (pieceIs(f.seed, k, p, (p - (DISPLAY.pieces - 1) / 2) * DISPLAY.wide * over + mid - f.door, f.wide)) who |= 1 << (DISPLAY.group - 1 + p);
          const [walls, floor_] = coatOf(f.seed, f.cell);
          who += (COAT / 32) * (walls + 8 * floor_);
          list.splice(i, 0, { f, k, parts, first: room.first, count: room.count, set, who, over, mid, d });
          if (list.length > NEAREST) missed = Math.min(missed, list.pop()!.d);
        }
      }
    }
    this.goal = Math.sqrt(missed) - 1.2;
  }

  update(time: number, eye: THREE.Vector3) {
    if (!(this.stood.distanceToSquared(eye) < 1)) this.pick(eye);
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = timeNow = time;
    reachNow = Math.min(this.goal, ROOMS.reach, Math.max(reachNow, this.goal - 8) + 12 * dt);
  }

  private draw(renderer: GameRenderer, camera: THREE.PerspectiveCamera, scene: THREE.RenderTarget) {
    this.renderer = renderer;
    if (this.target.width !== scene.width || this.target.height !== scene.height) this.target.setSize(scene.width, scene.height);
    const eye = this.mesh.position.setFromMatrixPosition(camera.matrixWorld);
    this.mesh.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    let n = 0, faces = 0, seen = 0;
    for (const { f, k, parts, first, count, set, who, over, mid: at, d } of ROOMS.show ? this.picked : NONE) {
      if (d > reachNow * reachNow) break;
      const dx = eye.x - f.x, dz = eye.z - f.z, off = -dx * f.rz + dz * f.rx, span = f.w / parts;
      if (off < 0.02) continue;
      const mid = (k + 0.5) * span;
      this.ball.center.set(f.x + f.rx * mid + f.rz * DEEP * 0.5, f.y + f.h / 2, f.z + f.rz * mid - f.rx * DEEP * 0.5), (this.ball.radius = Math.hypot(span / 2, f.h / 2, DEEP / 2));
      if (!this.frustum.intersectsSphere(this.ball)) continue;
      lightOf(f.seed, f.cell, light), seen++;
      const row = outOf(f.seed, f.cell);
      const share = (d < ROOMS.fewer[0] ** 2 ? THIRDS : d < ROOMS.fewer[1] ** 2 ? THIRDS - 1 : THIRDS - 2) / THIRDS;
      // (what stands at the window first: it hides most)
      for (let part = set[1] ? 0 : 1; part < 2; part++, n++) {
        const r = n * ROWS;
        rows[r].set(f.x - eye.x, f.y - eye.y, f.z - eye.z, (part ? first : set[0]) + ROW * row);
        rows[r + 1].set(f.rx, f.rz, k * span, span);
        rows[r + 2].set(over, at, Math.max(1, (f.h + 0.02) / ROOM[1]), f.h);
        rows[r + 3].set(light[0] * f.light, light[1] * f.light, light[2] * f.light, f.light > 0.1 ? f.light : 0.35);
        rows[r + 4].set(dx * f.rx + dz * f.rz, eye.y - f.y, off, f.cell + 32 * who);
        starts[n >> 2].setComponent(n & 3, faces), (faces += Math.ceil((part ? count : set[1]) * share));
      }
    }
    for (let i = n; i < PLACES; i++) starts[i >> 2].setComponent(i & 3, 1e9);
    (this.drawn.rooms = seen), (this.drawn.faces = faces);
    // (at least one face, so that its shader is made behind the loading screen)
    this.mesh.geometry.setDrawRange(0, 6 * Math.max(1, faces));
    renderer.setMRT(null), renderer.setRenderTarget(this.target), (renderer.autoClear = true);
    renderer.render(this.scene, camera);
  }

  dispose() {
    this.off(), (reachNow = 0);
    const made = this.mesh.material as THREE.Material;
    this.mesh.geometry.dispose(), made.dispose(), this.target.dispose();
    // (the faces are no geometry's and the mesh stands in no world's group: 26 MB on the card, and a shader that nothing finds again, for every stay in the town)
    if (this.renderer) freeBuffers(this.renderer, this.mesh), forgetShaders(this.renderer, [made]);
    this.scene.clear();
  }
}
const NONE: Slot[] = [], NOTHING = [0, 0] as const, light = [1, 1, 1];
/** m² from `eye` to the tile */
const away = (t: { x: number; z: number }, eye: THREE.Vector3) => {
  const dx = Math.max(t.x - eye.x, 0, eye.x - t.x - TILE), dz = Math.max(t.z - eye.z, 0, eye.z - t.z - TILE);
  return dx * dx + dz * dz;
};

// ------------------------------------------------------------------------------------------------ the shader

/** the point in the room (along, up, in: m), how far before the eye; its place in the picture (the whole face's change of it from pixel to pixel is asked of it there); the ceiling's light, the rest's; colour, the sky's share; which way it faces, its picture, its finish */
const atV: N = varyingProperty('vec4', 'vRoomAt'), uvV: N = varyingProperty('vec4', 'vRoomUv'), overV: N = varyingProperty('vec3', 'vRoomOver'), restV: N = varyingProperty('vec3', 'vRoomRest'), toneV: N = varyingProperty('vec4', 'vRoomTone'), wayV: N = varyingProperty('vec4', 'vRoomWay');
const roomV: N = varyingProperty('vec4', 'vRoomIn');

/** straight up to `from`, then bending towards `top`; each colour by itself (`select` would ask red alone) */
const knee = (x: N, from: number, top: number): N => min(x, from).add(float(1).sub(exp(max(x.sub(from), 0).div(-(top - from)))).mul(top - from));

function roomMaterial(faces: StorageBufferAttribute, files: RoomFiles, pictures: THREE.Texture): THREE.Material {
  const mat = new MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
  mat.name = 'rooms';
  const words: N = (storage(faces, 'uint', faces.count) as N).toReadOnly();
  // The face buffer supplies every vertex. The default vertex stage would read a
  // position attribute before applying positionNode, but this geometry has none.
  mat.vertexNode = Fn(() => {
    const face: N = uint(vertexIndex).div(uint(6)).toVar(), i: N = int(uint(vertexIndex).mod(uint(6))).toVar(), c: N = uint(select(i.lessThan(int(3)), i, select(i.equal(int(3)), int(0), i.sub(int(2))))).toVar();
    // which room: the last whose faces begin before this one
    const s: N = uint(0).toVar(), from: N = float(0).toVar(), f: N = float(face).add(0.5).toVar();
    Loop({ start: uint(0), end: uint(Math.log2(PLACES)), type: 'uint', condition: '<', name: 'q' } as never, ({ q }: N) => {
      const next: N = s.add(uint(PLACES / 2).shiftRight(q)).toVar(), begins: N = startsAt.element(next.shiftRight(uint(2))).element(next.bitAnd(uint(3))).toVar();
      If(begins.lessThan(f), () => void (s.assign(next), from.assign(begins)));
    });
    const row = (k: number): N => slots.element(s.mul(uint(ROWS)).add(uint(k)));
    const A: N = row(0).toVar(), B: N = row(1).toVar(), M: N = row(2).toVar(), L: N = row(3).toVar();
    const first: N = uint(A.w).toVar(), at: N = first.bitAnd(uint(ROW - 1)).add(face.sub(uint(from))).mul(uint(WORDS)).toVar(), word = (k: N | number): N => words.element(at.add(typeof k === 'number' ? uint(k) : k));
    const half = (k: N): N => float(word(k.shiftRight(uint(1))).shiftRight(k.bitAnd(uint(1)).mul(uint(16))).bitAnd(uint(65535)));
    const byte = (w: N, k: number): N => float(w.shiftRight(uint(8 * k)).bitAnd(uint(255)));
    const three: N = c.mul(uint(3)).toVar(), P: N = vec3(half(three), half(three.add(uint(1))), half(three.add(uint(2)))).div(8192).sub(vec3(4, 2, 2)).toVar();
    const E: N = uint(row(4).w).toVar(), tone: N = word(19).toVar(), way: N = word(20).toVar();
    // (a print in a room that lies the other way round: its lettering is turned back)
    const back: N = select(M.x.lessThan(0).and(tone.shiftRight(uint(24)).equal(uint(PRINTS))), uint(1), uint(0)).toVar();
    // (nobody stands like a post: from one leg to the other, a while on each, and he breathes; those behind one counter not in step)
    const group: N = way.shiftRight(uint(24)).bitAnd(uint(127)).toVar();
    If(group.greaterThan(uint(0)).and(group.lessThanEqual(uint(STAFF))), () => {
      const own: N = float(group).mul(2.4).add(M.y.mul(7)).add(P.x.mul(0.9)).add(P.y.mul(1.1)).toVar(), leg: N = sin(clock.mul(0.52).add(own)).toVar(), high: N = max(P.z.sub(0.12), 0).mul(sway).toVar();
      P.addAssign(vec3(leg.mul(float(1.5).sub(leg.mul(leg).mul(0.5))), sin(clock.mul(0.37).add(own.mul(1.7))).mul(0.6).add(sin(clock.mul(1.6).add(own)).mul(0.12)), 0).mul(high));
    });
    const uv: N = word(c.bitXor(back).add(uint(6))).toVar(), o: N = word(c.add(uint(10))).toVar(), r: N = word(c.add(uint(14))).toVar(), sky: N = word(18).toVar();
    const rgbe = (w: N): N => vec3(byte(w, 0), byte(w, 1), byte(w, 2)).div(255).mul(exp2(byte(w, 3).sub(128)));
    uvV.assign(vec4(vec2(float(uv.bitAnd(uint(65535))), float(uv.shiftRight(uint(16)))).div(65535), float(E.bitAnd(uint(31))), 0));
    const lamps: N = out.element(first.div(uint(ROW))).toVar(), gone: N = smoothstep(lamps.z, lamps.z.add(OUT.over), P.x.div(ROOM[0]).add(0.5).mul(lamps.x).add(P.y.div(DEEP).mul(lamps.y)));
    overV.assign(rgbe(o).mul(L.xyz).mul(mix(1, OUT.left, gone))), restV.assign(rgbe(r).mul(L.w));
    // (its walls and its floor as this shop has them painted)
    const made: N = way.shiftRight(uint(16)).bitAnd(uint(255)).toVar(), coat: N = E.div(uint(COAT)).toVar(), painted: N = vec3(1, 1, 1).toVar();
    If(made.greaterThan(uint(31)), () => void painted.assign(coats.element(coat.shiftRight(uint(3)).bitAnd(uint(7)).add(uint(WALLS.length))).xyz)).ElseIf(made.greaterThan(uint(15)), () => void painted.assign(coats.element(coat.bitAnd(uint(7))).xyz));
    toneV.assign(vec4(vec3(byte(tone, 0), byte(tone, 1), byte(tone, 2)).div(255).mul(painted), float(sky.shiftRight(c.mul(uint(8))).bitAnd(uint(255))).div(255)));
    // the normal: an octahedron unfolded; right, up, in
    const e: N = vec2(byte(way, 0), byte(way, 1)).div(255 / 2).sub(1).toVar(), z: N = float(1).sub(abs(e.x)).sub(abs(e.y)).toVar(), fold: N = max(z.negate(), 0).toVar();
    const n: N = vec3(e.x.sub(step(0, e.x).mul(2).sub(1).mul(fold)), z, e.y.sub(step(0, e.y).mul(2).sub(1).mul(fold))).normalize();
    wayV.assign(vec4(n.xy, byte(tone, 3), float(made.bitAnd(uint(15))).add(n.z.mul(0.45)).add(0.5)));
    roomV.assign(vec4(P.x, P.z, P.y, float(s)));
    // in the front's frame, then in the world from the mesh's place
    const Q: N = vec3(P.x.mul(M.x).add(M.y), P.z.mul(M.z), P.y).toVar();
    const W: N = A.xyz.add(vec3(B.x, 0, B.y).mul(Q.x)).add(vec3(0, Q.y, 0)).add(vec3(B.y, 0, B.x.negate()).mul(Q.z)).toVar();
    // (whom and what the shop's dice do not have there is no larger than a point)
    If(group.greaterThan(uint(0)).and(E.shiftRight(group.add(uint(4))).bitAnd(uint(1)).equal(uint(0))), () => void W.assign(A.xyz));
    const view: N = (modelViewMatrix as N).mul(vec4(W, 1)).toVar();
    atV.assign(vec4(Q, view.z.negate()));
    return (cameraProjectionMatrix as N).mul(view);
  })() as never;
  mat.fragmentNode = Fn(() => {
    const uv: N = uvV.xy.toVar(), dx: N = vec2(0, 0).toVar(), dy: N = vec2(0, 0).toVar();
    dx.assign(dFdx(uv).mul(0.75)), dy.assign(dFdy(uv).mul(0.75));
    const s: N = uint(roomV.w.add(0.5)).toVar(), shop: N = floor(uvV.z.add(0.5)).toVar(), row = (k: number): N => slots.element(s.mul(uint(ROWS)).add(uint(k)));
    const B: N = row(1).toVar(), M: N = row(2).toVar(), L: N = row(3).toVar(), E: N = row(4).toVar(), at: N = atV.xyz.toVar();
    // the way from the eye to it, where it goes through the glass
    const t: N = E.z.div(E.z.add(max(at.z, 0.001))).toVar(), q: N = mix(E.xy, at.xy, t).toVar();
    Discard(at.z.lessThan(0).or(q.x.lessThan(B.z)).or(q.x.greaterThan(B.z.add(B.w))).or(q.y.lessThan(-0.02)).or(q.y.greaterThan(M.w.add(0.02))));
    const layer: N = floor(wayV.z.add(0.5)).toVar(), kind: N = floor(wayV.w).toVar(), print: N = vec3(1, 1, 1).toVar();
    If(layer.greaterThan(GOODS - 0.5), () => void print.assign((texture(files.goods, uv) as N).grad(dx, dy).rgb))
      .ElseIf(layer.greaterThan(PRINTS - 0.5), () => void print.assign((texture(files.prints, uv) as N).grad(dx, dy).rgb))
      .ElseIf(layer.lessThan(200), () => void print.assign(((texture(files.surfaces, uv.mul(REPEAT)) as N).depth(layer.toInt()) as N).grad(dx.mul(REPEAT), dy.mul(REPEAT)).rgb.mul(2)));
    const albedo: N = toneV.xyz.mul(toneV.xyz).mul(print).toVar(), lit: N = overV.add(restV).toVar();
    // ---- a gloss: the room's own picture, where the mirrored way meets its walls
    const look: N = finishes.element(kind.toInt()).toVar(), n: N = vec3(wayV.xy, wayV.w.sub(kind).sub(0.5).div(0.45)).normalize().toVar(), d: N = at.sub(vec3(E.xy, E.z.negate())).normalize().toVar();
    n.assign(n.mul(select(dot(n, d).greaterThan(0), float(-1), float(1))));
    const metal: N = look.y, facing: N = clamp(dot(n, d).negate(), 0, 1).toVar(), shy: N = float(1).sub(look.x).toVar();
    const f0: N = mix(vec3(look.z), albedo, metal).toVar(), back: N = f0.add(max(vec3(shy), f0).sub(f0).mul(pow(float(1).sub(facing), 5))).mul(ROOMS_mirror).toVar();
    const mirrored: N = vec3(0, 0, 0).toVar();
    If(max(back.x, max(back.y, back.z)).greaterThan(0.012), () => {
      const R: N = (reflect as N)(d, n).toVar(), p: N = roomV.xyz.toVar();
      R.assign(vec3(R.x.div(M.x), R.y.div(M.z), R.z)), R.assign(select(abs(R).lessThan(1e-3), vec3(1e-3), R));
      const wall: N = select(R.greaterThan(0), vec3(ROOM[0] / 2, ROOM[1], DEEP), vec3(-ROOM[0] / 2, 0, 0)).sub(p).div(R).toVar(), far: N = max(min(wall.x, min(wall.y, wall.z)), 0.01).toVar();
      const hit: N = p.add(R.mul(far)).toVar(), deep: N = clamp(hit.z, 0, DEEP).toVar(), k: N = float(DEEP).div(deep.add(DEEP)).toVar();
      const place: N = clamp(vec2(hit.x.div(ROOM[0]), hit.y.div(ROOM[1]).sub(0.5)).mul(k).add(0.5), 0.02, 0.98).toVar();
      const lod: N = clamp(max(look.x.mul(look.x).mul(6.5), 0.5).mul(far.mul(0.25).add(0.35)).log2().add(2.6), 0, 6);
      const seen: N = (texture(pictures, vec2(shop.div(4).fract().add(place.x.div(4)), float(1).sub(floor(shop.div(4)).add(step(15.5, shop).mul(4)).add(float(1).sub(place.y)).div(ROOM_ROWS)))) as N).level(lod).rgb;
      // (through the window goes what the street sends in: little)
      mirrored.assign(seen.mul(mix(float(1), float(0.25), step(hit.z, 0.01))).mul(L.xyz.mul(0.8).add(L.w.mul(0.2))));
    });
    const lamp: N = step(LAMP - 0.5, kind).toVar(), matt: N = albedo.mul(float(1).sub(metal.mul(0.85))).toVar();
    const own: N = roomStrength(shop).toVar(), plain: N = matt.mul(lit.add(toneV.w.mul(own.y))).add(mirrored.mul(back)).toVar(), shown: N = mix(knee(plain, 0.42, 0.75), knee(albedo.mul(lit), 0.62, 1.02), lamp).toVar();
    const night: N = shine(shown).mul((FACADE.shop as N).mul(own.x).mul(1.45)), day: N = matt.mul(toneV.w).mul(float(1).sub(lamp)).mul(FACADE.sky as N).mul(ROOMS_sky);
    return vec4(night.add(day), atV.w);
  })() as never;
  return mat;
}
const ROOMS_mirror: N = (uniform(1) as N).setGroup(renderGroup).onRenderUpdate(() => ROOMS.mirror), ROOMS_sky: N = (uniform(1) as N).setGroup(renderGroup).onRenderUpdate(() => ROOMS.sky);
