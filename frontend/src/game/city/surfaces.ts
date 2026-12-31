import * as THREE from 'three';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, If, abs, atan, attribute, cameraPosition, cameraViewMatrix, clamp, cos, dFdx, dFdy, dot, float, floor, fract, fwidth, ivec2, mat4, max, min, mix, modelWorldMatrix, normalWorldGeometry, positionGeometry, positionLocal, positionWorld,
  reflect, renderGroup, round, screenCoordinate, select, sin, smoothstep, step,
  texture, textureLoad, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { GROUND_BACK, beamBackPerPixel, groundBack, lineBack } from '../render/beamPattern';
import { LAMP_GLINT } from '../render/lampFieldNode';
import type { SurfaceArray } from '../render/surfaceArray';
import { layerTexture } from '../render/surfaceTextures';
import { cityFrontsGlow, citySky } from '../render/cityLight';
import { byNight } from '../render/vegetation';
import { receiveVehicleShade, vehicleSky } from '../render/vehicleShade';
import { WHITE_GLOSS } from '../render/dielectric';
import { waterFilm } from '../render/wetRoad';
import { wetness } from '../render/weather';
import { GLYPH, KIND } from './format';
import { FACADE, farMask } from './facade';
import { furnitureLook, signalFace } from './furnitureLook';
import { BARS } from './glazing';
import { SIGNALS_ACROSS } from './SignalLamps';
import { masonry } from './masonryLook';
import { STUFF } from './mesh';
import { WAY_LEVEL } from './mounds';
import { GLYPH_CELLS, LANE_ARROW, LANE_BLUE, LANE_RED, MARK, RESIN } from './paving';
import { roofing } from './roofing';
import { HIGH, LOW } from './tunnels';
import { roadGlyphs } from './glyphs';
import { BANK, BANK_FACE, KERB_FACE, WALL_FACE, cellRnd, streetFloor, zebraCover } from './streetFloor';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The city's ground in one material: carriageways, pavements, lots, planted ground, and on them what is laid or
 * painted (`paving.ts`), which is part of the same mesh and only says so in its vertices. In rain it carries the
 * roads' film of water (`render/wetRoad.ts`). `planted`: there are trees' pits and planting strips in it. `floors`: the
 * photographed floors and what each place is near to; with them it is laid by `streetFloor.ts`, else plainly, here.
 */
export function groundMaterial(detail: number, planted: boolean, floors: { set: SurfaceArray; near: THREE.Texture } | null = null): MeshPhysicalNodeMaterial {
  const mat = new MeshPhysicalNodeMaterial({ metalness: 0, roughness: 1 });
  mat.name = 'city-ground';
  mat.specularColorNode = WHITE_GLOSS;
  mat.userData.lampBeam = 1;
  // (a kerb with its back to the lamps: half of what it faces is the lit gutter and asphalt at its foot)
  mat.userData.lampBack = 0.16;
  const surface: N = floors ? streetFloor(floors.set, floors.near, planted) : plainFloor(planted);

  mat.colorNode = vec4(surface.element(0).xyz, 1);
  mat.roughnessNode = surface.element(0).w;
  mat.metalnessNode = surface.element(2).w;
  const g: N = normalWorldGeometry;
  // (a kerb's upright face leans back a little: so much of a lamp's light over it comes back up from the gutter at its foot.
  // An upright face's slope runs along it and up)
  const asNormal = (xy: N): N => (g.add(mix(vec3(g.z.mul(xy.x).negate(), xy.y.add(0.22), g.x.mul(xy.x)), vec3(xy.x, 0, xy.y), step(0.5, g.y))).normalize() as N).transformDirection(cameraViewMatrix);
  mat.normalNode = asNormal(surface.element(1));
  beamBackPerPixel(mat, mix((groundBack(1) as N).mul(surface.element(2).x), lineBack, surface.element(2).y).mul(float(1).sub(surface.element(1).z.mul(0.7))));
  if (detail >= 1) waterFilm(mat, { puddle: surface.element(1).z, where: surface.element(1).w, tops: surface.element(2).z, bumps: surface.element(1).xy, rings: null, normal: asNormal });
  const dark: N = surface.element(3).x;
  mat.aoNode = mix(citySky(), indoors(float(1).sub(dark)), step(0.002, dark));
  // (wet ground has its film; planted ground and metal have no such shine; a vehicle on the ground stands before the fronts)
  if (detail >= 2) mat.emissiveNode = vehicleSky().mul(sheen(float(1).sub((wetness as N).mul(surface.element(1).w)).mul(smoothstep(0.98, 0.9, surface.element(0).w)).mul(float(1).sub(surface.element(2).w)))) as never;
  receiveVehicleShade(mat);
  return mat;
}

/** the plain way: one surface a kind, the same everywhere */
function plainFloor(planted: boolean): N {
  const macro = layerTexture('macro'), marksMap = layerTexture('roadmarks'), glyphs = roadGlyphs();
  const asphalt = layerTexture('street_c'), asphaltN = layerTexture('asphalt_normal'), concrete = layerTexture('concrete_c'), concreteN = layerTexture('concrete_n');
  const grass = layerTexture('grass_c'), gravel = layerTexture('gravel_c');

  // [albedo, roughness], [slope x, slope z, standing water, how far water covers it], [share of light thrown back (asphalt, line), stones' tops, metal]
  return Fn(() => {
    const area: N = attribute('area', 'vec4'), at: N = attribute('at', 'vec2');
    const kind: N = floor(area.x.mul(255).add(0.5)).toVar(), mark: N = floor(area.y.mul(255).add(0.5)).toVar(), shade: N = area.z;
    const p: N = positionWorld.xz.toVar(), ddx: N = dFdx(p).toVar(), ddy: N = dFdy(p).toVar();
    const px: N = max(ddx.length(), ddy.length()).max(1e-4).toVar();
    const lay = (t: THREE.Texture, size: number, turn = 0, off: N = vec2(0, 0)): N => {
      const c = Math.cos(turn) / size, s = Math.sin(turn) / size;
      const go = (q: N): N => vec2(q.x.mul(c).add(q.y.mul(s)), q.y.mul(c).sub(q.x.mul(s)));
      return (texture(t, go(p).add(off)) as N).grad(go(ddx), go(ddy));
    };
    const slow: N = lay(macro, 61).toVar(), mid: N = lay(macro, 13, 0.6).toVar(), up: N = (normalWorldGeometry as N).toVar();
    const col: N = vec3(0.2, 0.2, 0.2).toVar(), rough: N = float(0.9).toVar(), slope: N = vec2(0, 0).toVar(), basin: N = float(0).toVar(), cover: N = float(1).toVar(), tops: N = float(0).toVar(), back: N = float(GROUND_BACK.asphalt).toVar(), metal: N = float(0).toVar();

    If(kind.equal(KIND.road).or(kind.equal(KIND.void)).or(kind.equal(KIND.tarred)), () => {
      // ---- the carriageway; a car park's asphalt is older, paler and more cracked
      const lot: N = select(kind.equal(KIND.tarred), float(1), float(0)).toVar();
      const base: N = lay(asphalt, 2.7, 0.52).rgb.toVar(), g: N = lay(asphaltN, 2.7, 0.52).xy.mul(2).sub(1);
      const wear: N = slow.r.mul(0.7).add(mid.g.mul(0.3)).toVar();
      // (a town's asphalt, driven on for years, sends back up to 9 or 10 %, a stretch laid anew 6: the photograph is of new one)
      const age: N = smoothstep(0.36, 0.62, slow.g.mul(0.75).add(mid.r.mul(0.25)));
      col.assign(base.mul(vec3(0.98, 0.99, 1.05)).mul(wear.mul(0.26).add(0.78)).mul(age.mul(0.52).add(1)));
      rough.assign(float(0.86).add(wear.sub(0.5).mul(0.14)));
      slope.assign(g.mul(wear.mul(0.4).add(0.9)));
      const cr: N = lay(marksMap, 2.9, 0.9, vec2(mid.r, mid.b).mul(0.08)).toVar();
      const crack: N = cr.r.mul(smoothstep(0.64, 0.9, slow.b.mul(0.7).add(mid.b.mul(0.3)).add(lot.mul(0.18)))).toVar();
      col.mulAssign(lot.mul(mid.g.mul(0.3).add(0.12)).add(1));
      const sealed: N = step(0.5, mid.a);
      col.mulAssign(float(1).sub(crack.mul(mix(float(0.45), float(0.75), sealed))));
      rough.assign(mix(rough, mix(float(0.97), float(0.7), sealed), crack));
      basin.assign(slow.g.mul(0.62).add(mid.r.mul(0.38)));
      tops.assign(clamp(dot(base, vec3(0.2126, 0.7152, 0.0722)).sub(0.04).div(0.12), 0, 1));
    }).ElseIf(kind.equal(KIND.pavement).or(kind.equal(KIND.island)).or(kind.equal(KIND.tiled)), () => {
      // ---- pavements, and the forecourts of shops and towers: laid along their kerb (`at` holds the direction), by the
      // look of the street
      const court: N = kind.equal(KIND.tiled).toVar();
      const a: N = at.x, c: N = cos(a), s: N = sin(a), q: N = vec2(p.x.mul(c).add(p.y.mul(s)), p.y.mul(c).sub(p.x.mul(s))).toVar();
      const plain: N = step(0.5, mark).toVar();
      const style: N = floor(at.y.mul(4)).toVar();
      const grain: N = lay(concrete, 1.9, 0.3).toVar();
      const w: N = px.mul(0.7).toVar();
      const joints = (sx: N, sy: N, gap: number): { line: N; cell: N } => {
        const r: N = floor(q.y.div(sy)), x: N = q.x.div(sx).add(r.mul(0.5)), cell: N = vec2(floor(x), r);
        const e: N = min(min(fract(x), float(1).sub(fract(x))).mul(sx), min(fract(q.y.div(sy)), float(1).sub(fract(q.y.div(sy)))).mul(sy));
        return { line: smoothstep(float(gap).add(w), float(gap), e).mul(smoothstep(0.06, 0.02, px)), cell };
      };
      const by = (a: N, b: N, c: N, d: N): N => select(style.lessThan(1), a, select(style.lessThan(2), b, select(style.lessThan(3), c, d)));
      const sx: N = select(court, by(float(0.6), float(0.4), float(0.6), float(0.2)), by(float(0.3), float(0.2), float(0.6), float(0.6))).toVar(), sy: N = select(court, by(float(0.3), float(0.4), float(0.6), float(0.1)), by(float(0.3), float(0.1), float(0.3), float(0.3))).toVar();
      const big = joints(sx, sy, 0.0035);
      const tone: N = cellRnd(big.cell, 5).toVar();
      const near: N = smoothstep(0.12, 0.03, px);
      const slabs: N = vec3(0.3, 0.292, 0.283), paint: N = select(court,
        by(vec3(0.31, 0.306, 0.298), vec3(0.35, 0.315, 0.262), vec3(0.135, 0.136, 0.14), mix(vec3(0.27, 0.165, 0.12), vec3(0.2, 0.125, 0.095), tone)),
        by(vec3(0.265, 0.26, 0.248), mix(vec3(0.27, 0.205, 0.165), vec3(0.23, 0.23, 0.228), step(0.62, tone)), slabs, slabs));
      col.assign(paint.mul(grain.rgb.mul(0.7).add(0.55)).mul(mix(float(1), tone.mul(0.2).add(0.9), near)));
      // (one in four is asphalt, fine and dark)
      const tar: N = select(court, float(0), step(3, style));
      const fine: N = lay(asphalt, 1.7, 0.2).rgb;
      col.assign(mix(col.mul(float(1).sub(big.line.mul(0.42))), fine.mul(0.9), tar));
      slope.assign(lay(concreteN, 1.9, 0.3).xy.mul(2).sub(1).mul(0.5));
      rough.assign(select(court, float(0.7), float(0.84)).add(slow.g.sub(0.5).mul(0.12)));
      // chewing gum, spills, rust: a pavement is never clean
      const spots: N = smoothstep(0.62, 0.8, mid.b.mul(0.6).add(slow.a.mul(0.4)));
      col.mulAssign(float(1).sub(spots.mul(0.26)));
      basin.assign(slow.g.mul(0.45).add(mid.r.mul(0.35)));
      back.assign(0.5);
      void plain;
    }).ElseIf(kind.equal(KIND.green).or(kind.equal(KIND.wood)), () => {
      const g: N = lay(grass, 2.2).rgb.toVar();
      col.assign(mix(g, vec3(0.1, 0.075, 0.05).mul(mid.g.add(0.5)), smoothstep(0.45, 0.75, mid.r.mul(0.7).add(slow.b.mul(0.4))).mul(select(kind.equal(KIND.wood), float(1), float(0.55)))));
      cover.assign(0), back.assign(GROUND_BACK.verge);
      rough.assign(0.95);
    }).ElseIf(kind.equal(KIND.gravel).or(kind.equal(KIND.ballast)).or(kind.equal(KIND.dirt)).or(kind.equal(KIND.site)).or(kind.equal(KIND.earth)), () => {
      const g: N = lay(gravel, 1.6).rgb.toVar();
      const soil: N = vec3(0.17, 0.135, 0.1).mul(mid.g.mul(0.6).add(0.7));
      col.assign(mix(g, soil, select(kind.equal(KIND.ballast).or(kind.equal(KIND.gravel)), float(0.12), select(kind.equal(KIND.earth), smoothstep(0.35, 0.65, mid.a).mul(0.7).add(0.15), float(0.75)))));
      // (weeds and moss in a yard nobody has covered)
      col.assign(mix(col, lay(grass, 1.4).rgb.mul(0.85), select(kind.equal(KIND.earth), smoothstep(0.56, 0.78, mid.r.mul(0.6).add(slow.b.mul(0.4))).mul(0.8), float(0))));
      col.assign(mix(col, col.mul(vec3(0.8, 0.62, 0.5)), select(kind.equal(KIND.ballast), float(0.75), float(0))));
      cover.assign(0.35), rough.assign(0.95);
    }).ElseIf(kind.equal(KIND.water), () => {
      col.assign(vec3(0.012, 0.02, 0.016));
      rough.assign(0.12);
      slope.assign(vec2(mid.r, mid.g).sub(0.5).mul(0.1));
      cover.assign(0), back.assign(0);
    }).ElseIf(kind.equal(KERB_FACE).or(kind.equal(KIND.wall)), () => {
      const g: N = lay(concrete, 1.3).rgb;
      col.assign(g.mul(vec3(0.44, 0.44, 0.42)).mul(slow.r.mul(0.3).add(0.75)));
      back.assign(0.5);
    }).ElseIf(kind.greaterThan(WALL_FACE - 0.5), () => {
      // ---- retaining walls, river walls: `at` = metres along and over the foot
      const u: N = at.x.toVar(), v: N = at.y.toVar(), w: N = px.mul(0.7).toVar(), near: N = smoothstep(0.07, 0.02, px).toVar();
      const q: N = vec2(u, v), wide: N = texture(macro, q.div(vec2(7, 11))).grad(dFdx(q).div(vec2(7, 11)), dFdy(q).div(vec2(7, 11))).toVar(), fine: N = texture(concrete, q.div(1.7)).grad(dFdx(q).div(1.7), dFdy(q).div(1.7)).r.toVar();
      // (one wall is one kind of wall: by the place, some 60 m)
      const pick: N = cellRnd(floor(p.add(vec2(p.y, p.x).mul(0.2)).div(60)), 11).toVar(), bank: N = step(abs(kind.sub(BANK_FACE)), 0.5).toVar();
      // blocks laid on their corners (間知石), or cast concrete with the marks of its forms, a joint every 9 m
      const s: N = vec2(u.add(v), v.sub(u)).div(0.44).toVar(), stone: N = floor(s).toVar(), e: N = min(min(fract(s.x), float(1).sub(fract(s.x))), min(fract(s.y), float(1).sub(fract(s.y)))).mul(0.31).toVar();
      const seam: N = smoothstep(float(0.014).add(w), 0.008, e).mul(near), tone: N = cellRnd(stone, 3);
      const blocks: N = vec3(0.23, 0.225, 0.21).mul(tone.mul(0.4).add(0.78)).mul(smoothstep(0, 0.09, e).mul(0.3).add(0.7)).mul(float(1).sub(seam.mul(0.55)));
      const form: N = vec2(u.div(1.8), v.div(0.9)), f: N = min(min(fract(form.x), float(1).sub(fract(form.x))).mul(1.8), min(fract(form.y), float(1).sub(fract(form.y))).mul(0.9));
      const tie: N = vec2(fract(u.div(0.6)).sub(0.5).mul(0.6), fract(v.div(0.45)).sub(0.5).mul(0.45)).length(), gap: N = abs(fract(u.div(9)).sub(0.5)).mul(-1).add(0.5).mul(9);
      const cast: N = vec3(0.3, 0.297, 0.285).mul(float(1).sub(smoothstep(float(0.006).add(w), 0.003, f).mul(near).mul(0.3))).mul(float(1).sub(smoothstep(0.02, 0.013, tie).mul(smoothstep(0.03, 0.01, px)).mul(0.5))).mul(float(1).sub(smoothstep(float(0.012).add(w), 0.008, gap).mul(near).mul(0.6)));
      col.assign(mix(cast, blocks, step(pick, 0.45).mul(float(1).sub(bank))));
      // weep holes with what has run out of them, rain's streaks from above, damp at the foot
      const hole: N = vec2(fract(u.div(2)).sub(0.5).mul(2), fract(v.div(1.5)).sub(0.4).mul(1.5)).toVar(), run: N = smoothstep(0.09, 0.02, abs(hole.x)).mul(smoothstep(0.9, 0, hole.y.negate())).mul(step(hole.y, 0));
      col.mulAssign(float(1).sub(run.mul(0.35)).mul(float(1).sub(smoothstep(0.036, 0.028, hole.length()).mul(0.9))));
      const streak: N = texture(macro, vec2(u.div(2.3), v.div(26))).grad(vec2(dFdx(u).div(2.3), dFdx(v).div(26)), vec2(dFdy(u).div(2.3), dFdy(v).div(26))).g;
      col.mulAssign(fine.mul(0.7).add(0.62).mul(float(1).sub(smoothstep(0.45, 0.8, streak).mul(0.42))).mul(wide.r.mul(0.35).add(0.8)));
      col.assign(mix(col, col.mul(vec3(0.62, 0.72, 0.5)), smoothstep(1.4, 0.1, v).mul(mix(float(0.45), float(0.9), bank))));
      rough.assign(0.93), cover.assign(0), back.assign(0.5);
    }).Else(() => {
      // ---- concrete round a building: floated by hand, cut into bays of some three metres, stained by tyres and rain
      const a: N = at.x, c: N = cos(a), s: N = sin(a), q: N = vec2(p.x.mul(c).add(p.y.mul(s)), p.y.mul(c).sub(p.x.mul(s))).div(vec2(3.1, 2.7)).toVar();
      const e: N = min(min(fract(q.x), float(1).sub(fract(q.x))).mul(3.1), min(fract(q.y), float(1).sub(fract(q.y))).mul(2.7));
      const cutAt: N = smoothstep(float(0.006).add(px.mul(0.7)), 0.003, e).mul(smoothstep(0.09, 0.02, px)), bay: N = cellRnd(floor(q), 3);
      const g: N = lay(concrete, 2.4, 0.2).rgb.toVar(), stain: N = smoothstep(0.5, 0.8, mid.b.mul(0.55).add(slow.a.mul(0.45)));
      col.assign(g.mul(vec3(0.43, 0.424, 0.408)).mul(bay.mul(0.16).add(0.92)).mul(slow.r.mul(0.3).add(0.8)).mul(float(1).sub(stain.mul(0.28))).mul(float(1).sub(cutAt.mul(0.6))));
      slope.assign(lay(concreteN, 2.4, 0.2).xy.mul(2).sub(1).mul(0.6));
      basin.assign(slow.g.mul(0.4).add(mid.b.mul(0.35)));
      back.assign(0.5);
    });

    // ---- a yard that stands too steep to be one: a bank, for which the survey's outlines have no edge. It is planted,
    // and from some 40° on faced with stone
    If(up.y.lessThan(BANK.from + 0.02).and(mark.lessThan(0.5)).and(abs(shade.sub(WAY_LEVEL)).greaterThan(0.02)).and(kind.equal(KIND.lot).or(kind.equal(KIND.tarred)).or(kind.equal(KIND.tiled)).or(kind.greaterThan(KIND.wood + 0.5).and(kind.lessThan(KIND.gravel + 0.5))).or(kind.equal(KIND.site)).or(kind.equal(KIND.earth))), () => {
      // (the plants hang over the yard's edge as they grow, a shadow under them)
      const bush: N = lay(macro, 2.3, 0.4).toVar(), leaf: N = lay(grass, 1.3, 0.8).rgb.toVar(), over: N = float(BANK.from).sub(up.y).add(bush.g.mul(0.6).add(mid.b.mul(0.4)).sub(0.5).mul(0.034)).add(leaf.g.sub(0.12).mul(0.03)).toVar();
      const on: N = smoothstep(0, px.mul(0.06).add(0.0015), over).toVar(), under: N = smoothstep(-0.012, 0, over).mul(float(1).sub(on));
      const clump: N = smoothstep(0.26, 0.66, bush.r.mul(0.5).add(lay(macro, 7.1, 1.9).g.mul(0.5))).toVar();
      const plants: N = byNight(leaf.mul(clump.mul(0.5).add(0.36)).mul(mix(vec3(0.86, 0.9, 0.76), vec3(1.12, 0.98, 0.86), slow.g)));
      // blocks laid on their corners along the bank: by the nearest of four ways it can run
      const steps: N = floor(atan(up.z, up.x).div(Math.PI / 4).add(0.5)).mul(Math.PI / 4).toVar(), u: N = p.x.mul(sin(steps).negate()).add(p.y.mul(cos(steps))).toVar(), v: N = positionWorld.y.div(0.72).toVar();
      const q: N = vec2(u.add(v), v.sub(u)).div(0.44).toVar(), e: N = min(min(fract(q.x), float(1).sub(fract(q.x))), min(fract(q.y), float(1).sub(fract(q.y)))).mul(0.31).toVar();
      const seam: N = smoothstep(float(0.016).add(px.mul(0.7)), 0.008, e).mul(smoothstep(0.07, 0.02, px));
      const stones: N = vec3(0.22, 0.216, 0.2).mul(cellRnd(floor(q), 3).mul(0.4).add(0.72)).mul(float(1).sub(seam.mul(0.6))).mul(lay(concrete, 1.7).r.mul(0.6).add(0.7)).mul(mix(vec3(1, 1, 1), vec3(0.62, 0.72, 0.5), smoothstep(0.45, 0.7, mid.b).mul(0.7)));
      const faced: N = smoothstep(0, px.mul(0.06).add(0.004), over.sub(BANK.from - BANK.stone)).toVar();
      col.assign(mix(col.mul(float(1).sub(under.mul(0.4))), mix(plants, stones, faced), on));
      rough.assign(mix(rough, 0.95, on)), slope.assign(mix(slope, bush.rg.sub(0.5).mul(mix(float(1.1), float(0.1), faced)), on));
      basin.mulAssign(float(1).sub(on)), tops.mulAssign(float(1).sub(on));
      cover.assign(mix(cover, 0, on)), back.assign(mix(back, mix(float(GROUND_BACK.verge), float(0.5), faced), on));
    });

    // ---- what is laid or painted on it
    const paintIt: N = float(0).toVar();
    If(mark.greaterThan(0.5), () => {
      const u: N = at.x.toVar(), v: N = at.y.toVar(), pu: N = max(fwidth(u), 1e-4).toVar(), pv: N = max(fwidth(v), 1e-4).toVar();
      const worn: N = smoothstep(0.52, 0.72, mid.a.mul(0.45).add(lay(marksMap, 1.3, 0.4).b.mul(0.4)).add(slow.a.mul(0.2))).toVar();
      const keep: N = float(1).sub(worn.mul(0.6)).toVar();
      const white: N = vec3(0.78, 0.78, 0.74), stone: N = vec3(0.47, 0.465, 0.44);
      const grit = (): N => lay(concrete, 1.3, 0.1).r;
      const laid = If(mark.equal(MARK.white).or(mark.equal(MARK.yellow)).or(mark.equal(MARK.stripe)), () => {
        const c: N = smoothstep(pu.mul(0.6), pu.mul(-0.6), abs(u).sub(shade.mul(0.5))).mul(keep);
        paintIt.assign(c);
        col.assign(mix(col, select(mark.equal(MARK.yellow), vec3(0.8, 0.42, 0.03), white), c));
      }).ElseIf(mark.equal(MARK.zebra), () => {
        const c: N = zebraCover(u, step(0.5, shade), pu).mul(keep);
        paintIt.assign(c), col.assign(mix(col, white, c));
      }).ElseIf(mark.equal(MARK.colour).and(shade.lessThan((LANE_ARROW + LANE_RED) / 2)), () => {
        // The coloured lanes are laid at every quality. Keep the road
        // grain and return fewer headlamp beads than a white stripe.
        const resin = select(shade.lessThan((LANE_BLUE + LANE_RED) / 2), vec3(...RESIN.blue), vec3(...RESIN.red));
        col.assign(mix(col, resin, keep.mul(0.86)));
        rough.assign(0.82), paintIt.assign(keep.mul(0.12));
      }).ElseIf(mark.equal(MARK.band), () => {
        const j: N = smoothstep(float(0.006).add(pv), 0.004, abs(fract(v.div(0.6)).sub(0.5)).mul(-1).add(0.5).mul(0.6)).mul(smoothstep(0.08, 0.03, pv));
        col.assign(stone.mul(grit().mul(0.6).add(0.7)).mul(slow.r.mul(0.3).add(0.76)).mul(float(1).sub(j.mul(0.5)))), rough.assign(0.85), slope.mulAssign(0.5);
      }).ElseIf(mark.equal(MARK.glyph), () => {
        const id: N = floor(fract(shade.mul(2)).mul(GLYPH_CELLS).add(0.5)), g: N = vec2(fract(id.div(8)).mul(8).add(clamp(u, 0.01, 0.99)), floor(id.div(8)).add(clamp(v, 0.01, 0.99))).div(vec2(8, 4));
        const c: N = smoothstep(0.35, 0.65, (texture(glyphs, g) as N).r).mul(keep);
        paintIt.assign(c);
        // (speed limits are yellow, the rest is white)
        col.assign(mix(col, select(id.greaterThan(GLYPH.limit20 - 0.5).and(id.lessThan(GLYPH.limit60 + 0.5)), vec3(0.8, 0.42, 0.03), white), c));
      }).ElseIf(mark.equal(MARK.kerb), () => {
        const j: N = smoothstep(float(0.006).add(pv), 0.004, abs(fract(v.div(0.6)).sub(0.5)).mul(-1).add(0.5).mul(0.6)).mul(smoothstep(0.08, 0.03, pv));
        col.assign(stone.mul(grit().mul(0.6).add(0.7)).mul(slow.r.mul(0.3).add(0.8)).mul(float(1).sub(j.mul(0.55))));
        rough.assign(0.82), slope.mulAssign(0.5);
      }).ElseIf(mark.equal(MARK.gutter), () => {
        const j: N = smoothstep(float(0.006).add(pv), 0.004, abs(fract(v.div(0.6)).sub(0.5)).mul(-1).add(0.5).mul(0.6)).mul(smoothstep(0.08, 0.03, pv));
        const drain: N = step(fract(v.div(20)).mul(20), 0.5).mul(step(0.06, abs(u))).mul(step(abs(u), 0.42)).toVar();
        const slots: N = step(0.5, fract(v.mul(24)));
        col.assign(stone.mul(0.9).mul(grit().mul(0.55).add(0.6)).mul(slow.g.mul(0.45).add(0.62)).mul(float(1).sub(j.mul(0.5))));
        col.assign(mix(col, mix(vec3(0.12, 0.115, 0.11), vec3(0.01, 0.01, 0.01), slots.mul(smoothstep(0.03, 0.01, pv))), drain));
        metal.assign(drain.mul(0.6)), rough.assign(mix(float(0.86), float(0.5), drain)), slope.mulAssign(0.5);
        basin.addAssign(0.12);
      }).ElseIf(mark.equal(MARK.guide).or(mark.equal(MARK.warn)), () => {
        // tactile paving: four bars, or five by five knobs, on a block of 30 cm
        const f: N = vec2(fract(u.div(0.3).add(0.5)), fract(v.div(0.3))).toVar(), seen: N = smoothstep(0.03, 0.008, max(pu, pv));
        const bars: N = smoothstep(0.2, 0.32, abs(fract(f.x.mul(4)).sub(0.5)).mul(-1).add(0.5)).mul(smoothstep(0.03, 0.06, min(f.y, float(1).sub(f.y))));
        const knob: N = smoothstep(0.36, 0.26, vec2(fract(f.x.mul(5)).sub(0.5), fract(f.y.mul(5)).sub(0.5)).length());
        const up: N = mix(float(0.4), select(mark.equal(MARK.warn), knob, bars), seen);
        const joint: N = smoothstep(0.035, 0.015, min(min(f.x, float(1).sub(f.x)), min(f.y, float(1).sub(f.y)))).mul(seen);
        col.assign(vec3(0.62, 0.42, 0.04).mul(up.mul(0.25).add(0.72)).mul(grit().mul(0.4).add(0.75)).mul(float(1).sub(joint.mul(0.6))).mul(float(1).sub(worn.mul(0.3))));
        rough.assign(0.8);
      }).ElseIf(mark.equal(MARK.cover), () => {
        // an iron cover: a ring, a rim and its pattern
        const R: N = select(shade.greaterThan(0.5), float(0.31), float(0.19)), r: N = vec2(u, v).length();
        const on: N = smoothstep(pu, pu.negate(), r.sub(R)).toVar(), rim: N = smoothstep(0.012, 0.004, abs(r.sub(R.sub(0.035)))), seen: N = smoothstep(0.02, 0.006, pu);
        const studs: N = smoothstep(-0.15, 0.15, sin(u.mul(72)).mul(sin(v.mul(72)))).mul(seen).add(float(0.5).mul(float(1).sub(seen)));
        const round: N = smoothstep(R.add(0.1).add(pu), R.add(0.1), r);
        col.mulAssign(mix(float(1), float(0.78), round));
        col.assign(mix(col, vec3(0.085, 0.078, 0.07).mul(studs.mul(0.8).add(0.55)).mul(float(1).sub(rim.mul(0.7))), on));
        rough.assign(mix(rough, float(0.46), on)), metal.assign(on.mul(0.8)), basin.assign(mix(basin, float(0), on)), back.assign(mix(back, float(0.1), on));
      }).ElseIf(mark.equal(MARK.patch), () => {
        // a cut that has been closed: asphalt of another day, dark while it is new, its long seams sealed with tar
        const id: N = floor(shade.mul(255).add(0.5)).toVar(), wide: N = id.sub(floor(id.div(16)).mul(16)).toVar(), tone: N = floor(id.div(16)).div(15).toVar();
        const half: N = select(wide.greaterThan(14.5), float(1.65), wide.mul(0.05).add(0.25));
        const own: N = lay(asphalt, 2.2, 1.3, vec2(tone.mul(3.7), tone.mul(1.9))).rgb;
        col.assign(own.mul(vec3(0.98, 0.99, 1.04)).mul(tone.mul(0.95).add(0.72)).mul(slow.r.mul(0.2).add(0.86)).mul(mid.g.mul(0.16).add(0.92)));
        const seam: N = smoothstep(pu.add(0.02), 0.02, abs(abs(u.add(mid.r.sub(0.5).mul(0.02))).sub(half.sub(0.03)))).mul(smoothstep(0.09, 0.025, pu));
        col.assign(mix(col, vec3(0.013, 0.013, 0.014), seam.mul(0.85)));
        rough.assign(mix(float(0.9), float(0.7), seam)), basin.mulAssign(0.8);
      }).ElseIf(mark.equal(MARK.tar), () => {
        const c: N = smoothstep(pu, pu.negate(), abs(u.add(mid.r.sub(0.5).mul(0.03))).sub(shade.mul(0.5))).mul(smoothstep(0.1, 0.03, pu));
        col.assign(mix(col, vec3(0.012, 0.012, 0.013), c.mul(0.9))), rough.assign(mix(rough, float(0.7), c));
      }).ElseIf(mark.equal(MARK.joint), () => {
        // the joint between two decks: two steel combs whose teeth reach into each other, set in bands of concrete
        const seen: N = smoothstep(0.05, 0.015, max(pu, pv)).toVar(), teeth: N = abs(fract(v.div(0.11)).sub(0.5)).mul(4).sub(1).mul(0.055);
        const steel: N = smoothstep(pu, pu.negate(), abs(u).sub(0.15)).toVar(), gap: N = smoothstep(float(0.012).add(pu), 0.006, abs(u.sub(teeth))).mul(seen).add(float(0.22).mul(float(1).sub(seen))).mul(steel).toVar();
        const seam: N = smoothstep(float(0.012).add(pu), 0.004, min(abs(abs(u).sub(0.15)), abs(abs(u).sub(0.385)))).mul(smoothstep(0.06, 0.02, pu));
        col.assign(mix(vec3(0.24, 0.235, 0.222).mul(grit().mul(0.7).add(0.6)).mul(slow.r.mul(0.3).add(0.8)), vec3(0.13, 0.126, 0.12).mul(grit().mul(0.4).add(0.75)), steel));
        col.mulAssign(float(1).sub(gap.mul(0.9)).mul(float(1).sub(seam.mul(0.6))));
        rough.assign(mix(float(0.85), float(0.48), steel)), metal.assign(steel.mul(0.7).mul(float(1).sub(gap))), slope.mulAssign(float(1).sub(steel.mul(0.8))), basin.assign(mix(basin, float(0), steel));
        back.assign(mix(float(0.5), float(0.1), steel));
      }).ElseIf(mark.equal(MARK.track), () => {
        // sleepers of concrete every 60 cm, brown from the rails that lie on them; in a road only the rails and the
        // grooves beside them for the wheels' flanges
        const half: N = mix(float(0.566), float(0.7185), step(0.2, fract(shade.mul(2)))), bed: N = step(0.45, shade).toVar(), a: N = abs(u).toVar(), side: N = abs(a.sub(half)).toVar();
        const rail: N = smoothstep(pu, pu.negate(), side.sub(0.0325)).toVar(), groove: N = smoothstep(pu, pu.negate(), abs(a.sub(half.sub(0.066))).sub(0.032)).mul(float(1).sub(bed)).toVar();
        const row: N = mix(smoothstep(pv, pv.negate(), abs(fract(v.div(0.6)).sub(0.5)).mul(0.6).sub(0.12)), float(0.4), smoothstep(0.12, 0.35, pv));
        const sleeper: N = row.mul(smoothstep(pu, pu.negate(), a.sub(half.add(0.45)))).mul(bed).toVar(), foot: N = smoothstep(0.34, 0.06, side).toVar();
        col.assign(mix(col, col.mul(vec3(0.72, 0.52, 0.4)), foot.mul(bed).mul(0.6)));
        col.assign(mix(col, mix(vec3(0.25, 0.24, 0.222), vec3(0.15, 0.1, 0.07), foot.mul(0.75)).mul(grit().mul(0.7).add(0.6)).mul(slow.r.mul(0.4).add(0.75)), sleeper));
        col.assign(mix(col, vec3(0.012, 0.012, 0.012), groove)), col.assign(mix(col, vec3(0.3, 0.29, 0.275), rail));
        rough.assign(mix(mix(rough, float(0.85), sleeper), float(0.4), rail)), metal.assign(rail.mul(0.7)), slope.mulAssign(float(1).sub(max(sleeper.mul(0.6), rail)));
        basin.mulAssign(float(1).sub(max(rail, bed.mul(0.6)))), back.assign(mix(back, float(0.1), rail));
      });
      if (planted) laid.ElseIf(mark.equal(MARK.pit), () => {
        // a planting strip or a tree's pit: trodden soil, moss where nobody steps; or an iron grate over it: bars with
        // bridges between them, a frame, a round opening for the stem
        const g: N = lay(gravel, 0.8, 0.4).g, moss: N = smoothstep(0.5, 0.72, mid.g.mul(0.6).add(slow.a.mul(0.4)));
        const soil: N = mix(vec3(0.085, 0.062, 0.042), vec3(0.05, 0.058, 0.022), moss.mul(0.7)).mul(g.mul(4).add(0.45));
        const edge: N = min(float(0.5).sub(abs(u)), float(0.65).sub(abs(v))), r: N = vec2(u, v).length().sub(0.27);
        const line = (x: N, every: number, half: number, px: N): N => smoothstep(float(half).add(px), float(half).sub(px), abs(fract(x.div(every)).sub(0.5)).mul(every));
        const solid: N = mix(float(0.7), max(max(line(u, 0.045, 0.014, pu.mul(0.6)), line(v, 0.216, 0.012, pv.mul(0.6))), max(step(edge, 0.04), step(r, 0.04))), smoothstep(0.03, 0.01, max(pu, pv)));
        const grate: N = step(0.5, shade).mul(smoothstep(pu.negate(), pu, r)).toVar(), iron: N = grate.mul(solid).toVar();
        col.assign(mix(soil.mul(float(1).sub(grate.mul(0.75))), vec3(0.075, 0.064, 0.055).mul(grit().mul(0.6).add(0.7)), iron));
        rough.assign(mix(float(0.96), float(0.6), iron)), metal.assign(iron.mul(0.5)), slope.mulAssign(float(1).sub(grate));
        basin.mulAssign(0.4), cover.assign(0.35), back.assign(mix(float(GROUND_BACK.verge), float(0.1), iron));
      });
      slope.mulAssign(float(1).sub(paintIt.mul(0.6)));
      rough.assign(mix(rough, 0.66, paintIt));
    });
    // (a tunnel's road says how little of the daylight gets to it: `build.ts` `joined`; the rain does not get far either)
    const dark: N = area.w, wet: N = (wetness as N).mul(float(1).sub(smoothstep(0, 0.6, dark))), puddle: N = smoothstep(0.56, 0.66, basin).mul(wet).mul(cover).toVar();
    cover.mulAssign(float(1).sub(smoothstep(0, 0.6, dark)));
    col.mulAssign(mix(float(1), mix(float(0.55), float(0.68), paintIt), wet));
    return mat4(vec4(col, clamp(rough, 0.04, 1)), vec4(slope, puddle, cover), vec4(back, paintIt, tops.mul(float(1).sub(paintIt)), metal), vec4(dark, 0, 0, 0));
  })().toVar('cityGround') as N;
}

/** how much of the lit fronts beside it a dry road shows to whoever looks right along it (a live number) */
export const SHEEN = { level: 0.09 };
// (one for all: three.js keeps such a number for as long as the page is open)
const sheenLevel: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => SHEEN.level);
/**
 * The shine of dry ground at a flat angle: from above asphalt is matt, along a street it carries the shops' and signs'
 * light towards the eye. (three.js takes a rough thing's shine from the environment map, and that is the night sky.)
 * `share`: how much of the ground is dry and stone.
 */
const sheen = (share: N): N => Fn(() => {
  const P: N = positionWorld.toVar(), V: N = cameraPosition.sub(P).normalize().toVar(), n: N = normalWorldGeometry.toVar(), flat: N = float(1).sub(clamp(dot(n, V), 0, 1)).toVar(), part: N = share.toVar(), out: N = vec3(0).toVar();
  // (from some 6 m on, for an eye at the height of the chase camera)
  If(flat.greaterThan(0.68).and(part.greaterThan(0.02)), () => {
    out.assign(cityFrontsGlow(P, reflect(V.negate(), n)).mul(flat.sub(0.68).div(0.32).pow(1.7)).mul(part));
  });
  return out.mul(sheenLevel);
})() as N;

/** the share of the light round a place in a tunnel that it gets from outside, by how far the daylight comes in */
const indoors = (light: N): N => light.mul(0.8).add(0.015);

/** the ground from further off: a colour per kind, no pieces; `floors`: those of the photographed floors as `streetFloor.ts` lays them */
export function farGroundMaterial(floors = false): MeshStandardNodeMaterial {
  const mat = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.92 });
  mat.name = 'city-ground-far';
  mat.userData.lampBeam = 1;
  mat.positionNode = farMask();
  const macro = layerTexture('macro');
  const area: N = attribute('area', 'vec4'), kind: N = floor(area.x.mul(255).add(0.5)), open: N = float(1).sub(step(0.002, area.w)), p: N = positionWorld.xz, slow: N = texture(macro, p.div(61)), mid: N = texture(macro, p.div(17));
  const is = (k: number): N => step(abs(kind.sub(k)), 0.5);
  const road: N = floors ? vec3(0.096, 0.096, 0.099) : vec3(0.105, 0.105, 0.108), tarred: N = floors ? vec3(0.108, 0.108, 0.11) : vec3(0.13, 0.13, 0.133), paved: N = floors ? vec3(0.19, 0.18, 0.17) : vec3(0.24, 0.235, 0.225), green: N = floors ? vec3(0.055, 0.071, 0.028) : vec3(0.045, 0.062, 0.024), yard: N = floors ? vec3(0.152, 0.149, 0.141) : vec3(0.17, 0.165, 0.155);
  const col: N = road.mul(is(KIND.road)).add(tarred.mul(is(KIND.tarred))).add(paved.mul(is(KIND.pavement).add(is(KIND.island)).add(is(KIND.tiled)))).add(green.mul(is(KIND.green).add(is(KIND.wood))))
    .add(vec3(0.012, 0.02, 0.016).mul(is(KIND.water))).add(vec3(0.15, 0.115, 0.09).mul(is(KIND.ballast).add(is(KIND.gravel)).add(is(KIND.dirt)).add(is(KIND.site)).add(is(KIND.earth)))).add(yard.mul(is(KIND.lot))).add(vec3(0.24, 0.235, 0.225).mul(is(KERB_FACE).add(is(KIND.wall)))).add(vec3(0.2, 0.197, 0.187).mul(step(WALL_FACE - 0.5, kind)));
  // (the banks of `groundMaterial`)
  const yards: N = is(KIND.lot).add(is(KIND.tarred)).add(is(KIND.tiled)).add(is(KIND.earth)).add(is(KIND.dirt)).add(is(KIND.gravel)).add(is(KIND.site)), lean: N = (normalWorldGeometry as N).y;
  const steep = floors ? BANK.grass : BANK.from, bank: N = smoothstep(steep + 0.008, steep - 0.008, lean).mul(yards), ground: N = mix(col, mix(floors ? green : vec3(0.045, 0.057, 0.026), vec3(0.17, 0.168, 0.15), smoothstep(BANK.stone + 0.02, BANK.stone - 0.02, lean)), bank);
  const seen: N = ground.mul(slow.r.mul(0.4).add(mid.g.mul(0.3)).add(0.62)).mul(float(1).sub((wetness as N).mul(0.35))), street: N = is(KIND.road).add(is(KIND.pavement)).add(is(KIND.island)).add(is(KERB_FACE)).add(is(KIND.lot).add(is(KIND.tarred)).add(is(KIND.tiled)).add(is(KIND.earth)).mul(0.35).mul(float(1).sub(bank)));
  mat.colorNode = vec4(seen.mul(open.mul(0.9).add(0.1)), 1);
  // (the lamp field does not reach this far: its streets' light by itself)
  mat.emissiveNode = seen.mul(street).mul(open).mul(FACADE.street as N).mul(slow.g.mul(0.8).add(0.6));
  mat.roughnessNode = mix(float(0.92), float(0.35), (wetness as N).mul(is(KIND.road).add(is(KIND.pavement))));
  return mat;
}

/** the leaves' tile (`tools/city/leaves.cjs`): its side in metres, its mean brightness */
const LEAVES = { side: 0.6, mean: 0.52 };
/** what near parts are drawn with: the signals' states (street furniture), the leaves, and whether nets and outer leaves are cut out */
export interface SolidOptions {
  signals?: THREE.Texture;
  leaves: THREE.Texture;
  cut?: boolean;
  /** hedges and climbers stand among the town's trees: by night they darken as those do */
  planted?: boolean;
  /** concrete and block walls have a skin of their own close by (`masonryLook.ts`) */
  fine?: boolean;
}
/** a condenser's fan (`STUFF.fan`) at the place (0 … 1, 0 … 1) of its square: the dark mouth, three blades, the rings of wire before it, its rim */
const fanFace = Fn(([at, px]: N[]) => {
  const p: N = at.mul(2).sub(1).toVar(), r: N = p.length().toVar(), a: N = atan(p.y, p.x).toVar(), w: N = px.mul(2).toVar();
  const ivory: N = vec3(0.686, 0.665, 0.578);
  const blade: N = smoothstep(-0.25, 0.35, sin(a.mul(3).add(r.mul(2.6)))).mul(smoothstep(0.98, 0.86, r)), hub: N = smoothstep(w, w.negate(), r.sub(0.2));
  const deep: N = mix(vec3(0.012, 0.013, 0.014), vec3(0.055, 0.058, 0.06), blade).toVar();
  deep.assign(mix(deep, vec3(0.075, 0.078, 0.08), hub));
  // (wires of 3 mm, 17 mm apart; where they are thinner than a pixel, their share of it)
  const line = (off: N, half: number): N => clamp(float(half).sub(off).div(w).add(0.5), 0, 1);
  const rings: N = line(abs(fract(r.mul(14)).sub(0.5)).div(14), 0.0065), stays: N = line(abs(sin(a.mul(4))).div(4).mul(r), 0.008);
  const wires: N = mix(max(rings, stays), float(0.2), smoothstep(0.03, 0.08, w)).mul(step(0.12, r));
  const rim: N = smoothstep(w.negate(), w, r.sub(0.94)), edge: N = smoothstep(0.05, 0.01, abs(r.sub(0.95))).mul(0.35);
  return mix(mix(deep, ivory.mul(0.72), wires), ivory.mul(float(1).sub(edge)), rim);
});
/** solid parts: roofs, balconies, plant, poles …: a colour each and what they are made of (`STUFF`) */
export function solidMaterial(close?: SolidOptions): MeshStandardNodeMaterial {
  const mat = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.8 }), near = !!close, signals = close?.signals;
  mat.name = close?.cut ? 'city-street-low' : signals ? 'city-street' : near ? 'city-solids' : 'city-solids-far';
  mat.userData.lampBeam = 1;
  mat.userData.lampGlint = LAMP_GLINT;
  if (!near) mat.positionNode = farMask();
  // (a window's thin bars go into the ground where the pane itself draws them)
  if (close?.cut) mat.positionNode = (positionLocal as N).sub(vec3(0, 3.5, 0).mul(step(abs((attribute('look', 'vec4') as N).w.mul(255).sub(STUFF.bars)), 0.5)).mul(step(BARS.far, (modelWorldMatrix as N).mul(vec4(positionLocal, 1)).xz.sub((cameraPosition as N).xz).length())));
  // (`Solids`: the colour's square root; or a signal's numbers)
  const look: N = attribute('look', 'vec4'), stuff: N = floor(look.w.mul(255).add(0.5)), g: N = normalWorldGeometry, P: N = positionWorld;
  const is = (k: number): N => step(abs(stuff.sub(k)), 0.5);
  const paint: N = mix(look.xyz.mul(look.xyz), close ? fanFace(look.xy, max(fwidth(look.x), fwidth(look.y))) : vec3(0.2, 0.2, 0.19), is(STUFF.fan));
  const flat: N = step(0.6, abs(g.y));
  // places on the face in metres: along and up a wall, x and z on a roof (along one of sixteen ways: with the face's own the stains of a
  // curved wall jumped at each of its pieces, two kilometres from the origin by metres)
  const way: N = round(atan(g.z, g.x.add(1e-5)).mul(8 / Math.PI)).mul(Math.PI / 8);
  const q: N = mix(vec2(P.x.mul(sin(way)).sub(P.z.mul(cos(way))), P.y), P.xz, flat);
  const macro = layerTexture('macro'), slow: N = texture(macro, q.div(vec2(11, 17)));
  let metalness: N = is(STUFF.metal).mul(0.35).add(is(STUFF.rust).mul(0.2));
  let col: N = paint.mul(slow.r.mul(0.36).add(0.8));
  // (how much smoother the rain makes it: what lies flat holds the water; plaster, cloth, a door's mat drink it: they get dark, not smooth)
  let soaks: N = flat.mul(0.35).add(0.15).mul(float(1).sub(is(STUFF.plaster).mul(0.75)));
  // (concrete's skin; a block wall's courses at a distance and at lower qualities are worked out plainly below)
  const skin: N | null = close?.fine ? (masonry(stuff, g, q, flat) as N).toVar('cityMasonry') : null;
  let rough: N = float(0.88).sub(is(STUFF.metal).mul(0.4)).sub(is(STUFF.glass).mul(0.76)).sub(is(STUFF.tile).mul(0.3)).sub(is(STUFF.roofTile).mul(0.25)).sub(is(STUFF.paint).add(is(STUFF.fan)).mul(0.42));
  if (close) {
    const c: N = texture(layerTexture('concrete_c'), q.div(2.2)).r, px: N = max(fwidth(q.x), fwidth(q.y));
    if (skin) (col = mix(col, paint.mul(skin.element(0)), is(STUFF.concrete).add(is(STUFF.block)))), (rough = rough.add(skin.element(2).x));
    col = col.mul(mix(float(1), c.mul(0.7).add(0.62), (skin ? is(STUFF.plaster) : is(STUFF.concrete).add(is(STUFF.plaster))) as N));
    // courses of siding boards
    const course: N = fract(q.y.div(0.24)), line: N = smoothstep(0.12, 0.02, course).mul(smoothstep(0.1, 0.03, px));
    col = col.mul(float(1).sub(line.mul(0.5).mul(is(STUFF.siding))));
    const dirt: N = smoothstep(0.45, 0.85, texture(macro, q.div(vec2(1.7, 9)).add(0.4)).g.mul(0.7).add(slow.b.mul(0.3)));
    col = col.mul(float(1).sub(dirt.mul(skin ? mix(float(0.3), float(0.1), is(STUFF.concrete).add(is(STUFF.block))) : 0.3)));
    rough = rough.add(dirt.mul(0.1));
    // a block wall's courses (20 × 40 cm)
    if (!skin) {
      const by: N = q.y.div(0.2), bx: N = q.x.div(0.4).add(floor(by).mul(0.5)), joint: N = max(smoothstep(0.07, 0.02, min(fract(by), float(1).sub(fract(by)))), smoothstep(0.035, 0.01, min(fract(bx), float(1).sub(fract(bx))))).mul(smoothstep(0.08, 0.03, px));
      col = col.mul(float(1).sub(joint.mul(0.35).mul(is(STUFF.block)))).mul(mix(float(1), c.mul(0.6).add(0.65), is(STUFF.block)));
    }
    // leaves, laid on along the axis the face looks along most (the tile's own metres: finer than the world's)
    const L: N = positionGeometry, Lx: N = dFdx(L), Ly: N = dFdy(L), level: N = abs(g.y).greaterThan(0.6), east: N = abs(g.x).greaterThan(abs(g.z));
    const on = (v: N): N => select(level, v.xz, select(east, v.zy, v.xy)).div(LEAVES.side);
    const leaf: N = (texture(close.leaves, on(L)) as N).grad(on(Lx), on(Ly)).toVar(), sprig: N = is(STUFF.sprig), green: N = is(STUFF.leaf).add(sprig).toVar();
    const lit: N = leaf.r.div(LEAVES.mean);
    // (the topmost are this year's: paler and yellower; under the outer ones it is dark)
    const grown: N = paint.mul(lit).mul(mix(vec3(0.92, 0.98, 1), vec3(1.22, 1.12, 0.72), smoothstep(1.1, 1.75, lit))).mul(sprig.mul(0.3).add(0.85));
    col = mix(col, close.planted ? byNight(grown) : grown, green);
    // (a leaf shines, a hedge does not: what its leaves' slopes scatter goes into the roughness as they get smaller than a pixel)
    const small: N = smoothstep(0.004, 0.03, px);
    // roofs: what they are covered with, course by course
    const cover: N = signals || close.cut ? null : (roofing(stuff, paint, g, positionGeometry) as N).toVar('cityRoofing');
    if (cover) (col = mix(col, cover.element(0).xyz, cover.element(1).w)), (rough = mix(rough, cover.element(0).w, cover.element(1).w));
    rough = mix(rough, mix(float(0.72), float(0.97), small), green);
    soaks = mix(soaks, mix(float(0.35), float(0.2), small), green);
    const tilt: N = leaf.yz.sub(0.5).mul(vec2(1.7, -1.7)).mul(green).mul(float(1).sub(small.mul(0.6))), leaning: N = select(level, vec3(tilt.x, 0, tilt.y), select(east, vec3(0, tilt.y, tilt.x), vec3(tilt.x, tilt.y, 0))), turned: N = skin ? leaning.add(skin.element(1)) : leaning;
    mat.normalNode = ((cover ? g.add(turned).add(cover.element(1).xyz) : g.add(turned)).normalize() as N).transformDirection(cameraViewMatrix);
    // poles, zinc, chipped paint: what stands in the street
    if (signals) ({ albedo: col, rough, metal: metalness } = furnitureLook({ look, stuff, paint, g, L, Lx, Ly, albedo: col, rough, metal: metalness }));
    if (close.cut) {
      // a net of wire: diamonds of 5 cm; where a wire is thinner than a pixel, a share of the pixels
      const wire = 0.0016, mesh: N = vec2(q.x.add(q.y), q.x.sub(q.y)).div(0.0707), off: N = abs(fract(mesh).sub(0.5)), way: N = float(0.5).sub(max(off.x, off.y)).mul(0.05);
      const grain: N = fract((fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))) as N).mul(52.9829189));
      const netted: N = step(way, max(px.mul(0.5), wire)).mul(step(grain.mul(px.mul(0.5)), wire));
      // (sums, not a select: what is first read inside one of its branches is nothing in the rest of the shader)
      mat.maskNode = mix(max(step(sprig, 0.5), step(0.5, leaf.a)), netted, is(STUFF.net)).greaterThan(0.5);
    }
  }
  let wet: N = wetness as N;
  if (near && !signals) {
    // a tunnel's lining (`tunnels.ts`): a dark kerb at its foot, pale panels up to where a lorry's side ends, bare
    // concrete over them and the ceiling, all of it black with what the traffic leaves. By itself it shows what the road
    // and the walls send back to each other: no lamp lights the ceiling
    const lined: N = is(STUFF.lining), high: N = look.y.mul(HIGH).add(LOW), lid: N = step(0.5, look.z), px: N = max(fwidth(q.x), fwidth(q.y)).mul(0.7), c: N = texture(layerTexture('concrete_c'), q.div(2.6)).r;
    const between = (v: N, every: number): N => min(fract(v.div(every)), float(1).sub(fract(v.div(every)))).mul(every);
    const board: N = smoothstep(float(0.92).sub(px), float(0.92).add(px), high).mul(smoothstep(float(3.2).add(px), float(3.2).sub(px), high)).mul(float(1).sub(lid));
    const seam: N = max(smoothstep(float(0.008).add(px), 0.004, between(q.x, 1.5)), smoothstep(float(0.008).add(px), 0.004, abs(high.sub(2.06)))).mul(smoothstep(0.12, 0.03, px));
    const form: N = smoothstep(float(0.012).add(px), 0.006, between(q.x, 9)).mul(float(1).sub(lid)).mul(smoothstep(0.12, 0.03, px));
    const soot: N = texture(macro, q.div(vec2(5.3, 2.1)).add(0.2)).g.mul(0.6).add(slow.b.mul(0.4)).toVar(), low: N = smoothstep(1.9, 0.7, high).mul(float(1).sub(lid));
    const bare: N = mix(vec3(0.125, 0.122, 0.115), vec3(0.29, 0.282, 0.264), max(step(0.92, high), lid)).mul(c.mul(0.5).add(0.72)).mul(float(1).sub(form.mul(0.5)));
    const panel: N = vec3(0.56, 0.545, 0.49).mul(float(1).sub(seam.mul(0.55)));
    const skin: N = mix(bare, panel, board).mul(float(1).sub(smoothstep(0.3, 0.85, soot).mul(mix(float(0.28), float(0.16), lid)))).mul(float(1).sub(low.mul(0.22))).toVar();
    col = mix(col, skin, lined);
    rough = mix(rough, mix(float(0.93), float(0.62), board), lined);
    wet = wet.mul(float(1).sub(lined));
    mat.aoNode = mix(citySky(), indoors(look.x), lined);
    mat.emissiveNode = skin.mul(lined).mul(FACADE.bounced as N).mul(mix(float(0.4), float(1), lid)).mul(vec3(1, 0.96, 0.88));
  } else if (near) mat.aoNode = citySky();
  mat.colorNode = vec4(col.mul(float(1).sub(wet.mul(0.25))), 1);
  mat.roughnessNode = clamp(rough.mul(float(1).sub(wet.mul(soaks))), 0.06, 1);
  mat.metalnessNode = metalness;
  // The few distant rooftop signs use coloured geometry. As in the
  // street mesh, only the illuminated faces follow the sign level.
  if (!near) mat.emissiveNode = paint.mul(is(STUFF.board)).mul(FACADE.sign as N);
  if (signals) {
    // what shines: the street lamps' lenses, lit boards, the signals' lamps (their colour numbers are not a colour)
    // (a lamp's numbers carry the place on it as well: `furniture.ts` `lens`)
    const own: N = look.mul(255), high: N = floor(own.y.div(16)), which: N = floor(own.z.div(32)), at2: N = vec2(own.z.sub(which.mul(32)).sub(1).div(29), own.y.sub(high.mul(16)).sub(1).div(13)), over: N = floor(high.div(2)), ctl: N = floor(own.x.add(0.5)).add(over.mul(256)).add(0.5).toInt();
    const state: N = (textureLoad(signals, ivec2(ctl.mod(SIGNALS_ACROSS), ctl.div(SIGNALS_ACROSS))) as N).mul(255).add(0.5).floor();
    const p1: N = high.sub(over.mul(2)), shown: N = mix(state.x, state.y, p1), walk: N = mix(state.z, state.w, p1);
    const at = (v: N, k: number): N => step(abs(v.sub(k)), 0.5);
    const on: N = at(which, 0).mul(at(shown, 0)).add(at(which, 1).mul(at(shown, 1))).add(at(which, 2).mul(at(shown, 2))).add(at(which, 3).mul(at(walk, 0))).add(at(which, 4).mul(at(walk, 2)));
    const tone: N = (vec3(0.02, 0.95, 0.62) as N).mul(at(which, 0).add(at(which, 3))).add(vec3(1, 0.62, 0.03).mul(at(which, 1))).add(vec3(1, 0.05, 0.03).mul(at(which, 2).add(at(which, 4))));
    const isSignal: N = is(STUFF.signal), px2: N = max(fwidth(own.y).div(13), fwidth(own.z).div(29)), face: N = signalFace(at2, which, tone, px2).toVar();
    mat.emissiveNode = paint.mul(is(STUFF.lamp)).mul(FACADE.lens as N).add(paint.mul(is(STUFF.tube)).mul(FACADE.tube as N)).add(paint.mul(is(STUFF.board)).mul(FACADE.sign as N)).add(face.xyz.mul(on).mul(isSignal).mul(FACADE.signal as N)) as N;
    // (a dark lamp is near black, its diodes a shade lighter; round it the case's front)
    mat.colorNode = vec4(mix(col.mul(float(1).sub((wetness as N).mul(0.25))), mix(face.xyz.mul(0.035).add(0.014), vec3(0.52, 0.54, 0.51), face.w), isSignal) as N, 1);
  }
  return mat;
}
