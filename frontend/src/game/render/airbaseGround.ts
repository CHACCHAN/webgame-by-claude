import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, If, cameraViewMatrix, cross, dFdx, dFdy, dot, sign, abs, atan, attribute, cameraPosition, clamp, float, floor, fract, fwidth, max, min, mix, normalWorldGeometry, normalize, positionWorld, sin, smoothstep, step, vec2, vec3, vec4 } from 'three/tsl';
import { EDWARDS_FIELD, edwardsFrame } from '../track/courseDesign';
import { distantAir } from './farAir';
import { fbm, groundNoise, hash2, vnoise, type Float, type Vec2, type Vec3, type Vec4 } from './tslNoise';
import { wetness } from './weather';
import { waterFilm } from './wetRoad';
import { jetWash } from './jetGround';
import { GROUND_BACK } from './beamPattern';
import { desertFloor, desertTile, groundSlope, lakeClay, rangeRock, trackCover, type lakeTracks } from './mojave';

/**
 * The ground of the Edwards course in one material, drawn from the place alone (no photo layers; quality ultra puts
 * a tile of its own and the ranges' worn heights under it: mojave.ts): the Mojave's sandy floor with its creosote scrub, graded bare around the pavements, and Rogers
 * Dry Lake, a pale, level playa of cracked clay. On the playa, what is painted there in oil: the edges of the
 * lakebed runways, the compass rose, and the game's finish band. The shore is `edwardsShore` of
 * track/landforms.ts, written out again here. In rain the playa darkens and stands under a film of water.
 *
 * Geometry: `gridGeometry(…, layered = true)`: `surf.x` says how far beyond the road's edge a place is.
 */
export interface LakeMarks {
  /** lakebed runways: a point on the centre line, its direction (unit), where the lines begin and end along it (m) and half the width between them */
  runways: { x: number; z: number; dx: number; dz: number; from: number; to: number; half: number }[];
  /** the compass rose: its middle, its radius and where its north points (degrees east of true north: it is laid out to magnetic north) */
  rose: { x: number; z: number; radius: number; north: number };
  /** the finish: a chequered band across the lakebed runway (a point on the line, the road's direction, half its width) */
  finish: { x: number; z: number; dx: number; dz: number; half: number };
  /** quality ultra: the wheels' tracks across the clay (mojave.ts) */
  tracks?: ReturnType<typeof lakeTracks>;
}

/** the ranges at the grid's end stand for mountains much further off (`MOJAVE` in track/landforms.ts): the air of so many times
 * the way lies before them (it closes with the square of the way: at their true distance nothing of them would be left) */
const RANGES_FURTHER = 1.35;

const F = (n: unknown) => n as Float;
const V3 = (n: unknown) => n as Vec3;

/** A few centimetres of grit, fixed to the ground. Interpolate between grains so they have no square edges.
 * Integer seeds retain their low bits even kilometres down the lake. */
export function airfieldGrain(at: Vec2, pixel: Float) {
  return Fn(() => {
    const grit = float(0).toVar();
    If(pixel.lessThan(0.048), () => {
      grit.assign(groundNoise(at.mul(54)).sub(0.5).mul(smoothstep(0.048, 0.008, pixel)));
    });
    return grit;
  })();
}

/** Integrate across both edges of a thin crack so even a hairline fades continuously. */
export function crackCoverage(d: Float, width: Float, blur: Float) {
  return smoothstep(blur.negate(), blur, d.add(width)).sub(smoothstep(blur.negate(), blur, d.sub(width)));
}

/** Distance to a clay fissure in cells. Only the two closest points need their actual distances. */
function clayEdge(p: Vec2) {
  const ip = floor(p).toVar(), fp = fract(p).toVar();
  let f1: Float = float(8), f2: Float = float(8);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    // (cell numbers are wrapped: the hash loses its digits a few kilometres from the origin)
    const c = ip.add(vec2(dx, dz)).mod(512).toVar() as unknown as Vec2;
    const o = vec2(hash2(c), hash2(c.add(vec2(37.2, 11.9)) as Vec2));
    const v = vec2(dx, dz).add(o.mul(0.86).add(0.07)).sub(fp);
    const d = v.dot(v).toVar();
    f2 = F(min(f2, max(f1, d)).toVar());
    f1 = F(min(f1, d).toVar());
  }
  return f2.sqrt().sub(f1.sqrt());
}

/** Dry silt curls up at the lips of fine cracks. Dust obscures whole patches of them. Filter their coverage:
 * increasing the width with distance without losing contrast made the lake look like a paved courtyard. */
function clayRelief(at: Vec2, lake: Float, dust: Float, pixel: Float) {
  return Fn(() => {
    const relief = float(0).toVar();
    If(pixel.lessThan(0.16).and(lake.greaterThan(0)), () => {
      const broken = groundNoise(at.mul(9.3)).sub(0.5);
      const curl = groundNoise(at.mul(2.7)).sub(0.5);
      const warped = at.mul(2.85).add(vec2(curl, broken).mul(0.28)).add(vec2(broken, curl).mul(0.13));
      const edge = clayEdge(warped);
      // The difference of distances changes about twice as fast as the distance to the crack.
      const blur = max(0.024, pixel.mul(3.9));
      const width = curl.mul(0.028).add(0.025);
      const crack = crackCoverage(edge, width, blur);
      const rim = smoothstep(0.16, 0.03, edge).mul(0.055);
      const open = smoothstep(0.16, 0.025, pixel).mul(smoothstep(0.96, 0.32, dust.add(broken.mul(0.38))));
      relief.assign(rim.sub(crack.mul(0.59)).mul(open).add(broken.mul(0.15).mul(smoothstep(0.1, 0.025, pixel))));
    });
    return relief;
  })();
}

/**
 * `film`: the water as a film of its own (`wetRoad.ts`: a clear coat, with the lamps' images in it), at quality medium
 * and up near the camera; else (quality low, the far tiles) the wet look of before, gloss in the material's own
 * roughness: a coat costs a second highlight per light on every pixel, wet or dry.
 * `fine` (quality ultra, with its two pictures there): the ground and the ranges of mojave.ts.
 */
export function desertMaterial(marks: LakeMarks, far: boolean, film = !far, fine = false): MeshStandardNodeMaterial {
  const mat = film ? new MeshPhysicalNodeMaterial({ metalness: 0, roughness: 1 }) : new MeshStandardNodeMaterial({ metalness: 0, roughness: 1 });
  mat.name = far ? 'desert-far' : 'desert';
  const P = positionWorld as unknown as Vec3;
  const at = P.xz as unknown as Vec2;
  const N = normalize(normalWorldGeometry) as unknown as Vec3;
  const dist = F(P.sub(cameraPosition).length());
  const wet = wetness as unknown as Float;
  const e = edwardsFrame(), fld = EDWARDS_FIELD;
  const a = F(P.x.sub(fld.x).mul(e.ax).add(P.z.sub(fld.z).mul(e.az)));
  const b = F(P.x.sub(fld.x).mul(e.bx).add(P.z.sub(fld.z).mul(e.bz)));
  const shore = F(float(fld.runway.length).add(sin(b.div(700).add(0.4)).sub(Math.sin(0.4)).mul(70)).add(sin(b.div(230).add(2)).sub(Math.sin(2)).mul(30)));
  const n1 = fbm(at.div(170) as Vec2, 3, 2.3);
  const n2 = vnoise(at.div(13) as Vec2);
  // the shore is ragged: tongues of clay and sand a few metres deep
  // The salt crust ends where the foothills rise above the basin floor.
  const lake = F(smoothstep(-14, 14, a.sub(shore).add(n2.sub(0.5).mul(34))).mul(smoothstep(fld.lake + 15, fld.lake + 0.25, P.y)));
  // lines seen from far away are thinner than a pixel: they fade instead of flickering
  const aa = F(max(0.06, dist.mul(0.0011)));
  // (the lakebed's lines are oil poured onto silt: it crept out a finger's width here and a hand's there. From where a pixel spans
  // more of the line than such a tongue is long, one sees a softer edge: the tongues, one by one, tore it into strips)
  const pixel = max(fwidth(at.x), fwidth(at.y));
  const tongues = (rate: number, wide: number) => groundNoise(at.mul(rate)).sub(0.5).mul(wide).mul(smoothstep(0.7 / rate, 0.2 / rate, pixel));
  const fray = F(far ? float(0) : tongues(2.3, 0.2).add(tongues(8.7, 0.2)).add(tongues(29, 0.09)));
  const soft = F(far ? aa : aa.add(smoothstep(0.06, 0.3, pixel).mul(0.09)));
  const line = (d: Float, half: number) => F(smoothstep(soft.add(half), float(half).sub(soft), d.add(fray)));
  const between = (x: Float, lo: number, hi: number) => F(smoothstep(float(lo).sub(aa), float(lo).add(aa), x).mul(smoothstep(float(hi).add(aa), float(hi).sub(aa), x)));

  // ---- the desert floor (richer Mojave alluvial washes & desert mesa sedimentary strata)
  const wash = F(smoothstep(0.025, 0.14, abs(fbm(at.div(420) as Vec2, 3, 2.1).sub(0.44))));
  let desert = V3(mix(vec3(0.27, 0.20, 0.125), vec3(0.36, 0.285, 0.185), n1.mul(1.15)).mul(n2.mul(0.24).add(0.88)));
  desert = V3(mix(desert, vec3(0.21, 0.158, 0.105), float(1).sub(wash).mul(0.5)));
  // Ribbons of wind-blown dust, drifting across the graded ground and the exposed clay alike.
  const drift = vnoise(at.mul(vec2(0.41, 0.76)).add(vec2(n1, n2).mul(4.5)));
  const silt = groundNoise(at.mul(1.9));
  const resolved = smoothstep(0.14, 1.1, pixel).oneMinus();
  const dust = mix(n2, mix(drift, silt, 0.32), resolved.mul(0.8));
  const grain = airfieldGrain(at, pixel);
  const surf = attribute('surf', 'vec4') as unknown as Vec4;
  const tile = fine && !far ? desertTile(at) : null;
  if (tile) desert = desertFloor(tile, { n1, n2, wash }, F(float(1).sub(smoothstep(0.1, 0.8, surf.x))), a, b);
  else if (fine) desert = V3(mix(vec3(0.285, 0.227, 0.16), vec3(0.355, 0.286, 0.2), n1.mul(1.15)).mul(n2.mul(0.2).add(0.9)));
  else if (!far) {
    // bare, levelled ground around the pavements and where the course runs beside them
    const graded = F(float(1).sub(smoothstep(0.1, 0.8, surf.x)));
    const near = F(smoothstep(160, 40, dist));
    desert = V3(desert.mul(mix(float(1), silt.mul(0.23).add(0.885), near)));
    // Clumps of scrub follow the washes, fading to an even tint at a distance.
    const seen = F(smoothstep(320, 110, dist));
    const open = F(float(1).sub(graded).mul(smoothstep(305, 335, abs(b))));
    const scrub = smoothstep(0.57, 0.8, silt.mul(0.61).add(drift.mul(0.29)).add(float(1).sub(wash).mul(0.1)));
    desert = V3(mix(desert, vec3(0.085, 0.105, 0.058), scrub.mul(open).mul(seen).mul(0.59)));
    desert = V3(desert.mul(mix(float(1), float(0.88), open.mul(float(1).sub(seen)))));
    desert = V3(mix(desert, vec3(0.31, 0.255, 0.178).mul(n2.mul(0.24).add(0.88)), graded.mul(0.66)));
    desert = V3(desert.mul(dust.sub(n2).mul(0.28).add(grain.mul(0.24)).add(1)));
  } else desert = V3(desert.mul(0.88));
  // Buff alluvium on gentle fans, darker beds on steeper faces. At this
  // distance a pixel often spans 10–20 m of height. Filter the bedding out
  // before its light and dark bands become a one-pixel pattern.
  const rock = F(fine && far ? float(0) : smoothstep(0.008, 0.12, float(1).sub(N.y)));
  const bands = sin(P.y.mul(0.062).add(n1.mul(5)).add(wash.mul(1.65)));
  const strata = bands.mul(smoothstep(15, 43, fwidth(P.y)).oneMinus()).mul(0.5).add(0.5);
  const rockCol = V3(mix(vec3(0.143, 0.107, 0.082), vec3(0.276, 0.216, 0.164), strata).mul(n1.mul(0.55).add(0.72)));
  // The grid's curvature (surf.y) separates exposed spurs from sheltered
  // gullies. Keep the basin floor, the grading and the lake out of it.
  const exposure = clamp(surf.y.sub(0.5).mul(3.5), -0.25, 0.25).mul(smoothstep(fld.top + 8, fld.top + 64, P.y));
  desert = V3(mix(desert, rockCol, rock).mul(exposure.add(1)));

  // At this distance the last folds of the rock are below a survey cell.
  // Use the world-space height gradient of the same eroded beds as the colour.
  if (far && fine) {
    const foot = smoothstep(fld.top + 6, fld.top + 34, P.y), worn = rangeRock(at, foot, n1);
    mat.normalNode = normalize(cameraViewMatrix.mul(vec4(mix(N, worn.normal, foot), 0)).xyz);
    desert = V3(mix(desert, worn.colour, foot));
  } else if (far) {
    const high = smoothstep(fld.top + 30, fld.top + 136, P.y);
    const bed = groundNoise(vec2(P.x.mul(0.66).add(P.z.mul(0.75)), P.z.mul(0.66).sub(P.x.mul(0.75))).div(74));
    const relief = n1.mul(35).add(bands.mul(2.3)).add(bed.mul(21)).toVar();
    const x = dFdx(P), y = dFdy(P);
    const u = cross(y, N), v = cross(N, x);
    const det = dot(x, u);
    const grad = u.mul(dFdx(relief)).add(v.mul(dFdy(relief))).mul(sign(det)).div(abs(det).max(0.01));
    const amplitude = high.mul(smoothstep(39, 133, pixel).oneMinus());
    const normal = N.sub(grad.mul(amplitude.div(dot(grad, grad).mul(0.72).add(1))));
    mat.normalNode = normalize(cameraViewMatrix.mul(vec4(normal, 0)).xyz);
    const shelter = smoothstep(-0.14, 0.12, exposure);
    const vein = n1.sub(0.45).add(wash.sub(0.55).mul(0.21)).add(bed.sub(0.5).mul(0.41));
    const scarp = mix(vec3(0.088, 0.061, 0.042), vec3(0.265, 0.2, 0.144), strata.mul(0.7).add(vein.mul(1.53)).clamp());
    const colour = mix(desert, scarp, smoothstep(0.028, 0.16, float(1).sub(N.y)).mul(0.73));
    desert = V3(mix(desert, colour.mul(shelter.mul(0.46).add(0.71)), high));
  }

  // ---- the playa
  let playa = V3(mix(vec3(0.47, 0.42, 0.335), vec3(0.56, 0.51, 0.42), n1.mul(1.15)).mul(n2.mul(0.08).add(0.96)));
  let oil: Float = float(0);
  if (!far) {
    const relief = clayRelief(at, lake, dust, pixel);
    // Pale dust over compacted silt. The broad deposits outlast the tiny
    // fissures in a grazing view, then fade as the footprint grows.
    const deposits = n2.sub(0.78).mul(0.08).mul(smoothstep(2, 8, pixel).oneMinus())
      .add(drift.sub(0.5).mul(0.125).mul(resolved)).mul(wet.oneMinus());
    playa = tile ? lakeClay(tile, { n1, n2 }, wet) : V3(playa.mul(dust.sub(n2).mul(0.18).add(grain.mul(0.22)).add(relief).add(deposits).add(1)));
    if (marks.tracks) playa = V3(playa.mul(trackCover(at, marks.tracks).mul(0.17).oneMinus()));
    const frayed = silt.sub(0.5).mul(0.5).add(drift.sub(0.5).mul(0.3)).mul(resolved);
    const worn = smoothstep(0.3, 0.7, drift.mul(0.5).add(silt.mul(0.3)).add(n2.mul(0.2)));
    for (const r of marks.runways) {
      const u = F(P.x.sub(r.x).mul(r.dx).add(P.z.sub(r.z).mul(r.dz)));
      const v = F(P.x.sub(r.x).mul(r.dz).sub(P.z.sub(r.z).mul(r.dx)));
      const on = between(u, r.from, r.to);
      // 8 ft of oil along the edges, a dashed centre line, a tick every 300 m. It was sprayed on bare silt, by a lorry, years
      // ago: the rim is ragged, and along the middle, where everybody lands, the wheels have taken most of it. (With a
      // sharp rim and as black as fresh tar a dash before the nose was a second shadow of the car.)
      oil = F(max(oil, line(F(abs(abs(v).sub(r.half)).add(frayed)), 1.25).mul(on)));
      const clDash = F(step(fract(u.div(80)), 0.45));
      oil = F(max(oil, line(F(abs(v).add(frayed)), 0.62).mul(clDash).mul(on).mul(worn.mul(0.5).oneMinus()).mul(0.72)));
      const tick300 = F(line(F(abs(fract(u.div(300).add(0.5)).sub(0.5)).mul(300).add(frayed)), 1.0).mul(between(F(abs(v)), r.half - 7, r.half)));
      oil = F(max(oil, tick300.mul(on)));
      // a bar across each end
      for (const end of [r.from, r.to]) oil = F(max(oil, line(F(abs(u.sub(end))), 1.6).mul(step(abs(v), r.half))));
      // tyres have rolled the clay smooth and a shade darker between the lines
      playa = V3(playa.mul(float(1).sub(on.mul(smoothstep(r.half, r.half * 0.5, abs(v))).mul(0.07))));
    }
    // the compass rose: two rings, a tick every 10°, longer rays every 30° and 45°, the four points from near the middle
    const c = marks.rose, R = c.radius;
    const qx = F(P.x.sub(c.x)), qz = F(P.z.sub(c.z));
    const rr = F(vec2(qx, qz).length());
    const bearing = F(atan(qx, qz.negate()).sub((c.north * Math.PI) / 180));
    const ray = (deg: number, from: number, half: number) => {
      const st = (deg * Math.PI) / 180;
      const off = F(abs(fract(bearing.div(st).add(0.5)).sub(0.5)).mul(st).mul(rr));
      return F(line(off, half).mul(between(rr, R * from, R)));
    };
    let rose = F(max(line(F(abs(rr.sub(R))), 1.3), line(F(abs(rr.sub(R * 0.84))), 0.8)));
    rose = F(max(max(rose, ray(10, 0.84, 0.7)), max(ray(30, 0.6, 0.9), max(ray(45, 0.36, 1.1), ray(90, 0.1, 1.5)))));
    oil = F(max(oil, rose.mul(step(rr, R + 3))));
    // the finish: two rows of squares across the runway
    const fin = marks.finish;
    const fu = F(P.x.sub(fin.x).mul(fin.dx).add(P.z.sub(fin.z).mul(fin.dz)));
    const fv = F(P.x.sub(fin.x).mul(fin.dz).sub(P.z.sub(fin.z).mul(fin.dx)));
    const SQ = 5;
    const check = F(abs(floor(fu.div(SQ)).add(floor(fv.div(SQ))).mod(2)));
    oil = F(max(oil, check.mul(between(fu, 0, 2 * SQ)).mul(between(F(abs(fv)), -1, fin.half))));
    // It has bleached to a grey brown, the lake's dust has blown over it in patches, and the crust's cracks go through it.
    // (From far off one sees the mean of that.)
    const blown = smoothstep(0.36, 0.72, mix(n2, drift, 0.5).mul(0.55).add(mix(float(0.5), silt, resolved).mul(0.45))).mul(0.62);
    oil = F(oil.mul(blown.oneMinus()));
    playa = V3(playa.mul(mix(vec3(1, 1, 1), vec3(0.215, 0.205, 0.195), oil)));
  }

  let col = V3(mix(desert, playa, lake));
  // ---- rain: sand drinks it, the clay turns dark and a film of water stands on it (`wetRoad.ts`), in sheets
  const sheet = F(wet.mul(lake).mul(smoothstep(0.3, 0.62, vnoise(at.div(37) as Vec2).mul(0.6).add(n2.mul(0.4)))));
  col = V3(col.mul(mix(float(1), mix(float(0.6), float(0.5), lake), wet)));
  col = V3(mix(col, col.mul(film ? 0.85 : 0.72), sheet));
  mat.colorNode = vec4(col, 1);
  if (!far) mat.emissiveNode = jetWash;
  const clayRough = far ? float(0.9) : dust.mul(0.15).add(0.825).sub(oil.mul(0.07));
  // Oil soaked into dry silt follows the crust's roughness. A smooth oil
  // layer would turn the dark dashes white when looking into the rising sun.
  const dry = F(mix(mix(float(0.96), clayRough, lake), float(0.6), oil.mul(wet)));
  if (film) {
    mat.roughnessNode = clamp(dry, 0.05, 1);
    waterFilm(mat as MeshPhysicalNodeMaterial, { puddle: sheet, where: lake });
  } else mat.roughnessNode = clamp(mix(mix(dry, dry.mul(0.62), wet), float(0.07), sheet), 0.05, 1);
  // (the pools under the apron's lamps reach onto the ground beside it)
  if (tile) {
    const lean = groundSlope(tile, lake, F(pixel)).mul(oil.mul(0.35).oneMinus()).mul(sheet.oneMinus());
    // (standing water lies level whatever is under it)
    if (film) (mat as MeshPhysicalNodeMaterial).clearcoatNormalNode = normalize(cameraViewMatrix.mul(vec4(N, 0)).xyz);
    mat.normalNode = normalize(cameraViewMatrix.mul(vec4(N.sub(vec3(lean.x, 0, lean.y)), 0)).xyz);
  }
  mat.userData.lampBeam = 0.6;
  mat.userData.beamBack = GROUND_BACK.desert;
  if (far) distantAir(mat, fine ? RANGES_FURTHER : 1);
  return mat;
}
