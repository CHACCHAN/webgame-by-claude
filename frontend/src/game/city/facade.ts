import * as THREE from 'three';
import { MeshStandardNodeMaterial, PhysicalLightingModel, type NodeBuilder } from 'three/webgpu';
import {
  Fn, If, abs, atan, attribute, cameraPosition, cameraViewMatrix, clamp, dFdx, dFdy, float, floor, fract, fwidth, mat4, max, mix, modelWorldMatrix, normalWorldGeometry, positionLocal, positionView, positionWorld, select, smoothstep,
  sqrt, step, uint, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { LAMP_GLINT } from '../render/lampFieldNode';
import { flatShift, noImage } from '../render/mirrorMotion';
import { X } from '../x';
import { perObject } from '../render/ownRefresh';
import { whileProbing } from '../render/reflectionProbe';
import { retroreflective } from '../render/retroreflect';
import { citySky } from '../render/cityLight';
import { boardLook } from './boardLook';
import { FACADE, intoRoom, keyOn, rnd, roomWay } from './facadeKit';
import { FRONT, GALLERY, HAS } from './fronts';
import { PANE } from './glazing';
import type { NearRooms } from './rooms/RoomsView';
import { paneGlass, paneLook, paneMirror, paneSeen } from './shopFront';
import { StreetSurroundings, streetOpposite } from './streetMirror';
import { climb, colourOf, farWall, nearWall, unpack } from './wallFace';
import { plainWalls, type WallSet } from './wallSet';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The walls of the city. A wall is one flat face; what is on it is worked out per pixel from its building's grid of
 * bays and storeys (`houses.ts`): its cladding, the weather's marks and its windows (`wallFace.ts`), the rooms behind them
 * (the view ray is followed into a box and its end looked up in a picture of such a room,
 * `tools/blender/city/interiors.py`). The glass fronts of the shops and the boards with their names are faces of the same
 * mesh (`shops.ts`: FRONT.pane, FRONT.board), so a tile's fronts are one draw call. Everything thinner than a pixel is
 * averaged over the pixel, so a front a kilometre away keeps its brightness and does not flicker.
 */

export { FACADE };

/** the reflections' faces are being drawn (`render/reflectionProbe.ts`): fewer tiles stand near there */
let mirroring = false;
whileProbing((on) => void (mirroring = on));

/** a sheet's tiles that are shown near are left out of the far picture (`userData.mask`, `.mirrored` in the reflections; a bit per tile) */
export const farMask = () => {
  const mask: N = perObject((sheet) => (mirroring ? sheet?.userData.mirrored : sheet?.userData.mask) ?? 0);
  const k: N = uint(attribute('tile', 'vec4').x.mul(255).add(0.5));
  const gone: N = uint(mask).shiftRight(k).bitAnd(uint(1)).greaterThan(uint(0));
  return select(gone, vec3(0, -9000, 0), positionLocal) as N;
};

export interface FacadeOptions {
  /** rooms behind the glass, joints, stains, shops and signs; else flat panes */
  near: boolean;
  /** the sheets of the signs, one a layer, and the picture of the rooms (`pictures.ts`) */
  signs?: THREE.Texture;
  rooms?: THREE.Texture;
  /** the rooms that stand behind the shops' glass near the eye (quality ultra, `rooms/`) */
  inside?: NearRooms | null;
  /** what the walls are clad with (`wallSet.ts`), and how much of it is drawn (`surfaceDetail`: 1 … 3) */
  walls?: WallSet;
  detail?: number;
}

/**
 * A block's gallery (`FRONT.gallery`): the row of doors behind it, and what its lamps throw on its wall and its ceiling
 * by night, at every distance: from the street a lit storey behind its parapet, bay by bay. (They hang behind the
 * parapet and light nothing else: no light of the town's, `glow`.)
 */
function gallery({ u, v, L, grid, face, seed, nor }: { u: N; v: N; L: N; grid: N; face: N; seed: N; nor: N }, { albedo, rough, emit, slope, open }: { albedo: N; rough: N; emit: N; slope: N; open: N }) {
  const bays: N = float(uint(face.z.add(0.5)).bitAnd(uint(511))), storeys: N = float(uint(face.w.add(0.5)).bitAnd(uint(127))), bw: N = L.div(bays), col: N = floor(u.div(bw)), x: N = u.sub(col.mul(bw)).toVar();
  const tint: N = mix(vec3(0.9, 0.97, 1), vec3(1, 0.78, 0.54), step(0.62, rnd(seed, 91))).mul(FACADE.lens).mul(rnd(seed, 92).mul(0.03).add(0.035)).toVar(), along: N = x.sub(GALLERY.lamp).toVar();
  const shine2 = (r2: N, h: number): N => {
    const k: N = float(h * h).div(r2.add(h * h));
    return k.mul(sqrt(k));
  };
  If(nor.y.lessThan(-0.5), () => {
    // ---- the ceiling, `v` m out from the wall: a lamp close under it, and what comes up from the floor
    albedo.assign(colourOf(grid)), rough.assign(0.9), open.assign(0.55);
    const off: N = v.sub(GALLERY.out);
    emit.assign(albedo.mul(tint).mul(shine2(along.mul(along).add(off.mul(off)), 0.3).add(0.16)));
  }).Else(() => {
    const up: N = v.sub(grid.x).toVar(), row: N = floor(up.div(grid.y)).add(1).toVar(), over: N = select(up.greaterThan(0), up.sub(row.sub(1).mul(grid.y)), v).toVar(), under: N = select(up.greaterThan(0), grid.y, grid.x).sub(over).sub(GALLERY.slab).toVar();
    const housed: N = step(row, storeys.sub(0.5)).toVar();
    // (the first storey's: only the parts built near the player know how the ground lies before them)
    const door: N = step(abs(x.sub(GALLERY.door)), GALLERY.half).mul(step(over, GALLERY.tall)).mul(step(0.01, up)).mul(housed).toVar(), k: N = rnd(seed, 93).toVar();
    albedo.assign(mix(albedo, mix(mix(vec3(0.06, 0.045, 0.035), vec3(0.2, 0.21, 0.21), step(0.35, k)), vec3(0.05, 0.075, 0.07), step(0.75, k)), door)), rough.assign(mix(rough, 0.5, door)), slope.assign(slope.mul(float(1).sub(door)));
    emit.addAssign(albedo.mul(tint).mul(shine2(along.mul(along).add(under.mul(under)), GALLERY.out).mul(1.5).add(0.07)).mul(housed).mul(step(0, under)));
  });
}

/**
 * A wall with balconies or a gallery before it, storey by storey: how much of the sky it still sees between the board over
 * it and the breast wall (a wall 1.4 m behind an edge has little of it under the ceiling, most at a man's height), and what
 * its panes mirror: from the street one looks up into them and sees the underside of the board over them, no sky.
 */
function recessed({ v, grid, face, ray }: { v: N; grid: N; face: N; ray: N }, always: N, { open, glass, mirror }: { open: N; glass: N; mirror: N }) {
  const { storeys, gap } = unpack(face, grid), up: N = v.sub(grid.x).toVar(), above: N = step(0, up).toVar(), row: N = floor(max(up, 0).div(grid.y)).add(above).toVar();
  const deep: N = select(gap.greaterThanEqual(uint(4)), float(1.35), float(0.95)).toVar(), y: N = mix(v.max(0), up.sub(row.sub(1).mul(grid.y)), above).toVar();
  // (over the uppermost there is a roof as a rule only over a gallery)
  const lid: N = mix(grid.x, grid.y, above).sub(GALLERY.slab).toVar(), under: N = step(row, storeys.sub(mix(float(1.5), float(0.5), always))).toVar(), rim: N = above.mul(mix(float(0.62), float(0.85), always)).toVar();
  const sky = (t: N): N => atan(t).add(t.div(t.mul(t).add(1))).mul(2 / Math.PI);
  const seen: N = mix(float(1), sky(max(lid.sub(y), 0).div(deep)), under).sub(sky(max(rim.sub(y), 0).div(deep))).max(0);
  open.mulAssign(seen.mul(0.72).add(0.28));
  const at: N = y.add(ray.y.div(max(ray.z, 0.08)).mul(deep)).toVar(), shut: N = smoothstep(-0.04, 0.04, at.sub(lid)).mul(under).max(smoothstep(0.05, -0.05, at.sub(rim)).mul(above).mul(0.75)).toVar();
  mirror.assign(mix(mirror, vec4(vec3(1, 0.97, 0.92).mul(FACADE.sky).mul(0.05), 1).mul(glass), shut));
}

/**
 * How the walls take the light from all round. A pane shows two things at once: the mirror image, which has the street's houses in it already (`StreetSurroundings`),
 * and what hangs behind it, which sees as little of the sky as the wall beside it. So the occlusion holds for the second alone.
 */
class WallLight extends PhysicalLightingModel {
  constructor(private readonly glass: N) {
    super();
  }
  override ambientOcclusion(builder: NodeBuilder) {
    const { reflectedLight } = builder.context as unknown as { reflectedLight: { indirectSpecular: N } }, image: N = reflectedLight.indirectSpecular.toVar();
    super.ambientOcclusion(builder);
    reflectedLight.indirectSpecular.assign(mix(reflectedLight.indirectSpecular, image, this.glass));
  }
}

export function facadeMaterial({ near, signs, rooms, inside, walls = plainWalls(), detail = 1 }: FacadeOptions): MeshStandardNodeMaterial {
  const mat = new MeshStandardNodeMaterial({ metalness: 0, roughness: 1 });
  mat.name = near ? 'city-walls' : 'city-walls-far';
  mat.userData.lampBeam = 1;
  mat.userData.lampGlint = LAMP_GLINT;
  // (what a board is painted on lies 4 mm behind it, and from 130 m on the depth cannot tell the two apart: they came
  // through each other in a pattern. So its points stand a little nearer on their way to the eye, which moves nothing
  // in the picture)
  if (!near) mat.positionNode = farMask();
  else mat.positionNode = positionLocal.add((cameraPosition as N).sub((modelWorldMatrix as N).mul(vec4(positionLocal, 1)).xyz).mul(step(abs((attribute('face', 'vec4') as N).x.sub(FRONT.board)), 0.5).mul(2.5e-4)));
  const mirrors = near && detail >= 2;
  if (mirrors) mat.userData.mirrors = 'at rest';
  const drawWall = near && !X('flat') ? nearWall({ set: walls, signs, rooms: rooms!, detail }) : farWall(walls);
  // (a cell of the rooms' picture in pixels: a shop or an office takes a quarter of its width, a home an eighth)
  const wide = ((rooms?.image as { width?: number } | undefined)?.width ?? 2048) / 4, tall = wide / 2;

  // [albedo, roughness], [emitted, metalness], [the normal along and up, how open to the sky (64 steps) + how much of the sun reaches it, share of glass],
  // [what throws headlights back, or less than 0: the share of a pane's image that is the street's; that image]
  const surface = Fn(() => {
    const wall: N = attribute('wall', 'vec4'), face: N = (varying(attribute('face', 'vec4')) as N).setInterpolation('flat'), grid: N = (varying(attribute('grid', 'vec4')) as N).setInterpolation('flat');
    const u: N = wall.x.toVar(), v: N = wall.y.toVar(), L: N = wall.z;
    const front: N = floor(face.x.add(0.5)).toVar(), seed: N = floor(face.y.add(0.5)).toVar();
    const pu: N = fwidth(u).max(1e-5).toVar(), pv: N = fwidth(v).max(1e-5).toVar();
    const albedo: N = vec3(0.3, 0.3, 0.3).toVar(), rough: N = float(0.6).toVar(), metal: N = float(0).toVar(), emit: N = vec3(0, 0, 0).toVar(), slope: N = vec2(0, 0).toVar(), sheeting: N = float(0).toVar();
    if (near) paneSeen.assign(0), paneGlass.assign(0);
    const open: N = float(1).toVar(), sunny: N = float(1).toVar(), glass: N = float(0).toVar(), mirror: N = vec4(0, 0, 0, 0).toVar();

    // ---- the view ray in the wall's own frame: right, up, in
    const nor: N = normalWorldGeometry.toVar();
    const eye: N = positionWorld.sub(cameraPosition).normalize();
    const d: N = vec3(eye.x.mul(nor.z).sub(eye.z.mul(nor.x)), eye.y, max(eye.x.mul(nor.x).add(eye.z.mul(nor.z)).negate(), 0.04)).toVar();
    const ray: N = vec3(d.x, d.y, eye.x.mul(nor.x).add(eye.z.mul(nor.z)).negate()).toVar();
    // (set, not only declared: three.js does not see what only `grad` uses and would make it inside the first branch)
    const place: N = vec2(u, v).toVar(), dx: N = vec2(0, 0).toVar(), dy: N = vec2(0, 0).toVar();
    dx.assign(dFdx(place)), dy.assign(dFdy(place));
    const rise: N = float(0).toVar();
    rise.assign(climb(wall.w, dx, dy));

    const wallFace = () => {
      const wallIt = () => drawWall({ u, v, L, H: wall.w, rise, face, grid, front, seed, pu, pv, d, ray, nor, dx, dy }, { albedo, rough, emit, metal, slope, open, sunny, glass, mirror, sheeting });
      // (what looks down is a gallery's ceiling: there are some near the player only)
      if (near) If(nor.y.greaterThan(-0.5), wallIt);
      else wallIt();
      const back: N = select(front.equal(FRONT.gallery), float(1), float(0)).toVar();
      If(back.greaterThan(0.5).or(uint(grid.z.add(0.5)).bitAnd(uint(HAS.balcony)).greaterThan(uint(0))).and(nor.y.greaterThan(-0.5)), () => recessed({ v, grid, face, ray }, back, { open, glass, mirror }));
      If(front.equal(FRONT.gallery), () => gallery({ u, v, L, grid, face, seed, nor }, { albedo, rough, emit, slope, open }));
    };
    // (a room's picture lies metres behind the pane: gathered along the pane's motion it was a weave of dots beside the road, 12-26)
    const seen: N = vec3(0, 0, 0).toVar();
    if (mirrors) seen.assign(positionView), roomWay.assign(0), noImage();
    if (!near) wallFace();
    else {
      const metre: N = max(fwidth(wall.z), fwidth(wall.w)).max(1e-4).toVar();
      If(front.equal(FRONT.board), () => {
        // ---- a board: something written on a sign, a plate, a poster (`boardLook.ts`)
        boardLook({ wall, face, grid, dx, dy, px: metre, sheets: signs!, level: FACADE.sign, rnd }, { albedo, rough, metal, emit, slope, sheeting });
      }).ElseIf(front.equal(FRONT.pane), () => {
        // ---- a shop's glass front, or its shutter (`shopFront.ts`)
        paneLook({ wall, face, grid, d, pu, pv, rooms: rooms!, wide, tall, inside, level: FACADE.shop, sky: FACADE.sky, intoRoom, rnd }, { albedo, rough, metal, emit, slope });
        // (from how far before the eye what one sees there is, to how far behind the pane along the ray; 0 for a bar, a frame, a shutter)
        if (mirrors) roomWay.assign(seen.length().mul(paneSeen.div(seen.z.negate()).sub(1)).max(0));
        if (mirrors) If(floor(face.w.add(0.5)).equal(PANE.shutter).not(), () => {
          // (a shop's great panes are flat; each hangs a little askew. Through an open door one looks straight in)
          const bay: N = floor(u.div(1.7)), lean: N = vec2(rnd(seed, bay, 68), rnd(seed, bay, 69)).sub(0.5).mul(0.012), clear: N = paneGlass.toVar(), key: N = keyOn(nor).toVar();
          const r: N = vec3(ray.x.add(lean.x.mul(2).mul(ray.z)), ray.y.add(lean.y.mul(2).mul(ray.z)), ray.z);
          slope.assign(lean.mul(clear)), glass.assign(clear);
          mirror.assign(streetOpposite({ u, v, r, D: float(9), H: float(11), seed, px: max(pu, pv), key, shops: float(1) }).mul(clear));
          // (three.js mirrors with one surface; a pane has two, a hall's double glazing four. What a room shows is less by as much: `paneLook`)
          emit.addAssign(mirror.xyz.add(FACADE.sky.mul(0.6).mul(clear.sub(mirror.w).max(0))).mul(paneMirror(clamp(d.z, 0, 1), floor(face.w.add(0.5)).equal(PANE.hall)).y));
        });
      }).Else(wallFace);
    }
    if (mirrors) If(roomWay.greaterThan(0.05), () => flatShift(seen, roomWay, emit));
    return mat4(
      vec4(albedo, clamp(rough, 0.05, 1)), vec4(emit, metal), vec4(slope, floor(clamp(open, 0, 1).mul(63)).add(clamp(sunny, 0, 0.998)), glass),
      vec4(select(sheeting.greaterThan(0), sheeting, mirror.w.negate()), mirror.xyz),
    );
  })().toVar('cityWall') as N;

  mat.colorNode = vec4(surface.element(0).xyz, 1);
  mat.roughnessNode = surface.element(0).w;
  mat.emissiveNode = surface.element(1).xyz;
  mat.metalnessNode = surface.element(1).w;
  const shape: N = surface.element(2);
  mat.aoNode = near ? citySky().mul(floor(shape.z).div(63)) : floor(shape.z).div(63);
  if (near) mat.setupLightingModel = () => new WallLight(shape.w);
  if (near) {
    retroreflective(mat, 'sheet', max(surface.element(3).x, 0));
    const g: N = normalWorldGeometry, s: N = shape.xy;
    mat.normalNode = (vec3(g.z, 0, g.x.negate()).mul(shape.x).add(vec3(0, shape.y, 0)).add(g.mul(sqrt(max(float(1).sub(s.dot(s)), 0.01)))).normalize() as N).transformDirection(cameraViewMatrix);
    // the wall's own shape stands in the sun's way (by night the headlights' shadows go through here as well)
    if (detail >= 2) (mat as N).receivedShadowNode = (shadow: N): N => shadow.mul(mix(float(1), fract(shape.z), step(0.01, (FACADE.sun as N).y)));
  }
  if (X('nolight')) (mat as N).lights = false;
  if (mirrors || !near) (mat as N).envNode = new StreetSurroundings(vec4(surface.element(3).yzw, max(surface.element(3).x.negate(), 0)));
  return mat;
}
