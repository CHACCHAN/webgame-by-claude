import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, If, abs, atan, attribute, cameraPosition, cameraViewMatrix, clamp, cos, dFdx, dFdy, float, floor, fract, fwidth, log2, mat4, max, min, mix, modelWorldMatrix, normalWorldGeometry, positionLocal, positionWorld, select, sin, smoothstep,
  sqrt, step, texture, uint, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { LAMP_GLINT } from '../render/lampFieldNode';
import { perObject } from '../render/ownRefresh';
import { whileProbing } from '../render/reflectionProbe';
import { retroreflective } from '../render/retroreflect';
import { layerTexture } from '../render/surfaceTextures';
import { citySky } from '../render/cityLight';
import { FACADE, inCell, intoRoom, keyOn, rnd, shine, table } from './facadeKit';
import { FRONT, GALLERY, HAS } from './fronts';
import { PANE } from './shops';
import { SECOND, THIRD } from './signs';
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
  /** the pictures of the signs and the rooms (`pictures.ts`) */
  signs?: THREE.Texture;
  names?: THREE.Texture;
  boards?: THREE.Texture;
  rooms?: THREE.Texture;
  /** what the walls are clad with (`wallSet.ts`), and how much of it is drawn (`surfaceDetail`: 1 … 3) */
  walls?: WallSet;
  detail?: number;
}

/** how the shops' frames are made, by PANE: [colour of the frames, m between the posts, a post's width] */
const FRAMES = table([new THREE.Vector4(0.3, 0.31, 0.32, 1.25), new THREE.Vector4(0.075, 0.04, 0.02, 0.92), new THREE.Vector4(0.3, 0.31, 0.31, 1), new THREE.Vector4(0.04, 0.042, 0.045, 2.1), new THREE.Vector4(0.2, 0.2, 0.2, 9)]);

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

export function facadeMaterial({ near, signs, names, boards, rooms, walls = plainWalls(), detail = 1 }: FacadeOptions): MeshStandardNodeMaterial {
  const mat = new MeshStandardNodeMaterial({ metalness: 0, roughness: 1 });
  mat.name = near ? 'city-walls' : 'city-walls-far';
  mat.userData.lampBeam = 1;
  mat.userData.lampGlint = LAMP_GLINT;
  // (what a board is painted on lies 4 mm behind it, and from 130 m on the depth cannot tell the two apart: they came
  // through each other in a pattern. So its points stand a little nearer on their way to the eye, which moves nothing
  // in the picture)
  if (!near) mat.positionNode = farMask();
  else mat.positionNode = positionLocal.add((cameraPosition as N).sub((modelWorldMatrix as N).mul(vec4(positionLocal, 1)).xyz).mul(step(abs((attribute('face', 'vec4') as N).x.sub(FRONT.board)), 0.5).mul(2.5e-4)));
  const macro = layerTexture('macro'), mirrors = near && detail >= 2;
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
    const facing: N = clamp(d.z, 0, 1), ray: N = vec3(d.x, d.y, eye.x.mul(nor.x).add(eye.z.mul(nor.z)).negate()).toVar();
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
    if (!near) wallFace();
    else {
      If(front.equal(FRONT.board), () => {
        // ---- a board: a cell of one of the three pictures, lit from within; or the sheeting of a traffic sign
        const c: N = vec3(0).toVar(), lit: N = face.z;
        If(u.greaterThan(THIRD - 0.5), () => {
          c.assign((texture(boards!, vec2(u.sub(THIRD), v)) as N).grad(dx, dy).rgb);
        }).ElseIf(u.greaterThan(SECOND - 0.5), () => {
          c.assign((texture(names!, vec2(u.sub(SECOND), v)) as N).grad(dx, dy).rgb);
        }).Else(() => {
          c.assign((texture(signs!, place) as N).grad(dx, dy).rgb);
        });
        albedo.assign(c.mul(0.75)), rough.assign(0.32);
        emit.assign(c.mul(max(lit, 0)).mul(FACADE.sign));
        sheeting.assign(step(lit, -0.5));
      }).ElseIf(front.equal(FRONT.pane), () => {
        // ---- a shop's glass front, or its shutter
        const w: N = wall.z, h: N = wall.w, shop: N = floor(face.z.add(0.5)), made: N = floor(face.w.add(0.5)).toVar(), light: N = grid.x;
        const kit: N = FRAMES.element(made.toInt()).toVar(), slatted: N = made.equal(PANE.shutter), airy: N = step(3.5, made);
        const m: N = max(floor(w.div(kit.w).add(0.5)), 1), pitch: N = w.div(m).toVar(), bay: N = floor(u.div(pitch)).toVar(), x: N = u.sub(bay.mul(pitch)).toVar();
        // one room behind the front, or several side by side behind a long one
        const parts: N = max(floor(w.div(7.5).add(0.6)), 1), span: N = w.div(parts), k: N = clamp(floor(u.div(span)), 0, parts.sub(1)), W: N = max(span, 3.6), rx: N = u.sub(k.mul(span)).add(W.sub(span).mul(0.5));
        const at: N = intoRoom(vec2(rx, v), d, vec3(W, h, 5.5)).toVar(), lod: N = max(log2(max(pu.div(W).mul(wide), pv.div(h).mul(tall))).sub(0.4), 0).toVar();
        at.assign(inCell(at, lod, float(wide), float(tall)));
        const picture: N = shine((texture(rooms!, vec2(fract(shop.div(4)).add(at.x.div(4)), float(1).sub(floor(shop.div(4)).add(float(1).sub(at.y)).div(8)))) as N).level(lod).rgb).toVar();
        const seen: N = picture.mul(FACADE.shop.mul(light).mul(1.9).add(FACADE.sky.mul(0.16))).mul(rnd(seed, 61).mul(0.5).add(0.75)).toVar();
        // frames: posts, a rail over the doors, the foot; a lattice of wood before some panes
        const line = (q: N, half: N, px: N): N => float(1).sub(smoothstep(half.sub(px.mul(0.5)), half.add(px.mul(0.5)), q)).mul(min(half.mul(2).div(px), 1));
        const post: N = select(made.equal(PANE.hall), float(0.012), float(0.028));
        const edge: N = min(x, pitch.sub(x)), rail: N = min(abs(v.sub(2.12)), min(v, h.sub(v)));
        const frame: N = max(line(edge, post, pu), line(rail, select(made.equal(PANE.hall), float(0.012), float(0.034)), pv)).mul(float(1).sub(airy)).toVar();
        const some: N = step(rnd(seed, bay, 62), 0.45).mul(made.equal(PANE.lattice).select(float(1), float(0)));
        frame.assign(max(frame, line(abs(fract(x.div(0.11)).sub(0.5)).mul(0.11), float(0.013), pu).mul(some).mul(step(0.6, v)).mul(step(v, 2.1))));
        // papers on some panes: a menu, a notice, an offer
        const px0: N = pitch.mul(rnd(seed, bay, 63).mul(0.3).add(0.12)), size: N = rnd(seed, bay, 64).mul(0.16).add(0.24), py0: N = rnd(seed, bay, 65).mul(0.5).add(0.75);
        const q: N = vec2(x.sub(px0), v.sub(py0)).div(size), paper: N = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1)).mul(step(rnd(seed, bay, 66), 0.32)).mul(step(made, 1.5)).toVar();
        const tile: N = floor(rnd(seed, bay, 67).mul(32));
        const sheet: N = (texture(signs!, vec2(fract(tile.div(16)).add(clamp(q.x, 0.02, 0.98).div(16)), float(1).sub(float(1664).add(floor(tile.div(16)).mul(128)).add(float(1).sub(clamp(q.y, 0.02, 0.98)).mul(128)).div(2048)))) as N).grad(dx.div(size.mul(16)), dy.div(size.mul(16))).rgb;
        const slats: N = sin(v.mul(78)).mul(smoothstep(0.05, 0.012, pv)), stain: N = texture(macro, vec2(u.div(3), v.div(5)).add(seed.mul(0.31))).r;
        If(slatted, () => {
          albedo.assign(vec3(0.33, 0.34, 0.34).mul(slats.mul(0.12).add(0.9)).mul(stain.mul(0.5).add(0.7)).mul(rnd(seed, 71).mul(0.5).add(0.6)));
          rough.assign(0.5), metal.assign(0.25), slope.y.assign(cos(v.mul(78)).mul(0.25).mul(smoothstep(0.05, 0.012, pv)));
        }).Else(() => {
          const solid: N = max(frame, paper);
          albedo.assign(mix(mix(vec3(0.012, 0.013, 0.014), kit.xyz, frame), sheet.mul(0.7), paper));
          rough.assign(mix(mix(float(0.05), float(1), airy), 0.5, solid));
          emit.assign(mix(seen.mul(float(1).sub(frame)).mul(float(1).sub(float(1).sub(facing).pow(5).mul(float(1).sub(airy)).mul(0.9))), sheet.mul(FACADE.shop).mul(light).mul(0.22), paper));
          if (mirrors) {
            // (a shop's great panes are flat; each hangs a little askew)
            const lean: N = vec2(rnd(seed, bay, 68), rnd(seed, bay, 69)).sub(0.5).mul(0.012), clear: N = float(1).sub(solid).mul(float(1).sub(airy)).toVar(), key: N = keyOn(nor).toVar();
            const r: N = vec3(ray.x.add(lean.x.mul(2).mul(ray.z)), ray.y.add(lean.y.mul(2).mul(ray.z)), ray.z);
            slope.assign(lean.mul(clear)), glass.assign(clear);
            mirror.assign(streetOpposite({ u, v, r, D: float(9), H: float(11), seed, px: max(pu, pv), key, shops: float(1) }).mul(clear));
          }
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
