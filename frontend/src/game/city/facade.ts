import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, cameraViewMatrix, clamp, dFdx, dFdy, float, floor, fract, fwidth, mat4, max, mix, modelWorldMatrix, normalWorldGeometry, positionLocal, positionWorld, select,
  sqrt, step, uint, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { LAMP_GLINT } from '../render/lampFieldNode';
import { perObject } from '../render/ownRefresh';
import { whileProbing } from '../render/reflectionProbe';
import { retroreflective } from '../render/retroreflect';
import { citySky } from '../render/cityLight';
import { boardLook } from './boardLook';
import { FACADE, intoRoom, keyOn, rnd } from './facadeKit';
import { FRONT } from './fronts';
import { PANE } from './glazing';
import { paneLook } from './shopFront';
import { StreetSurroundings, streetOpposite } from './streetMirror';
import { climb, farWall, nearWall } from './wallFace';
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
  /** the shops as one looks into them from three sides, one a layer (quality ultra) */
  shops?: THREE.Texture | null;
  /** what the walls are clad with (`wallSet.ts`), and how much of it is drawn (`surfaceDetail`: 1 … 3) */
  walls?: WallSet;
  detail?: number;
}

export function facadeMaterial({ near, signs, rooms, shops, walls = plainWalls(), detail = 1 }: FacadeOptions): MeshStandardNodeMaterial {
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
  const drawWall = near ? nearWall({ set: walls, rooms: rooms!, detail }) : farWall(walls);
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

    const wallFace = () => drawWall({ u, v, L, H: wall.w, rise, face, grid, front, seed, pu, pv, d, ray, nor, dx, dy }, { albedo, rough, emit, metal, slope, open, sunny, glass, mirror, sheeting });
    if (!near) wallFace();
    else {
      const metre: N = max(fwidth(wall.z), fwidth(wall.w)).max(1e-4).toVar();
      If(front.equal(FRONT.board), () => {
        // ---- a board: something written on a sign, a plate, a poster (`boardLook.ts`)
        boardLook({ wall, face, grid, dx, dy, px: metre, sheets: signs!, level: FACADE.sign, rnd }, { albedo, rough, metal, emit, slope, sheeting });
      }).ElseIf(front.equal(FRONT.pane), () => {
        // ---- a shop's glass front, or its shutter (`shopFront.ts`)
        paneLook({ wall, face, grid, d, pu, pv, rooms: rooms!, wide, tall, shops, mirrors, level: FACADE.shop, sky: FACADE.sky, intoRoom, rnd }, { albedo, rough, metal, emit, slope });
        if (mirrors) If(floor(face.w.add(0.5)).equal(PANE.shutter).not(), () => {
          // (a shop's great panes are flat; each hangs a little askew. Through an open door one looks straight in)
          const bay: N = floor(u.div(1.7)), lean: N = vec2(rnd(seed, bay, 68), rnd(seed, bay, 69)).sub(0.5).mul(0.012), clear: N = float(1).sub(grid.w.mul(step(abs(u.sub(grid.y)), grid.z.mul(0.5)))).toVar(), key: N = keyOn(nor).toVar();
          const r: N = vec3(ray.x.add(lean.x.mul(2).mul(ray.z)), ray.y.add(lean.y.mul(2).mul(ray.z)), ray.z);
          slope.assign(lean.mul(clear)), glass.assign(clear);
          mirror.assign(streetOpposite({ u, v, r, D: float(9), H: float(11), seed, px: max(pu, pv), key, shops: float(1) }).mul(clear));
        });
      }).Else(wallFace);
    }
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
  mat.aoNode = near ? mix(citySky().mul(floor(shape.z).div(63)), 1, shape.w) : floor(shape.z).div(63);
  if (near) {
    retroreflective(mat, 'sheet', max(surface.element(3).x, 0));
    const g: N = normalWorldGeometry, s: N = shape.xy;
    mat.normalNode = (vec3(g.z, 0, g.x.negate()).mul(s.x).add(vec3(0, s.y, 0)).add(g.mul(sqrt(max(float(1).sub(s.dot(s)), 0.01)))).normalize() as N).transformDirection(cameraViewMatrix);
    // the wall's own shape stands in the sun's way (by night the headlights' shadows go through here as well)
    if (detail >= 2) (mat as N).receivedShadowNode = (shadow: N): N => shadow.mul(mix(float(1), fract(shape.z), step(0.01, (FACADE.sun as N).y)));
  }
  if (mirrors || !near) (mat as N).envNode = new StreetSurroundings(vec4(surface.element(3).yzw, max(surface.element(3).x.negate(), 0)));
  return mat;
}
