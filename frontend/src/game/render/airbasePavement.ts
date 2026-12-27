import * as THREE from 'three';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, If, abs, attribute, cameraViewMatrix, clamp, dot, float, floor, fract, fwidth, max, min, mix, normalize, normalWorldGeometry, positionWorld, smoothstep, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import { EDWARDS_FIELD, edwardsFrame, edwardsHeight, type Slab } from '../track/courseDesign';
import type { HeightGrid } from '../track/terrain';
import type { Track } from '../track/Track';
import { groundNoise, hash2, vnoise, type Float, type Vec2, type Vec3, type Vec4 } from './tslNoise';
import { airfieldGrain, crackCoverage } from './airbaseGround';
import { PARKING, paintParking, yardPoint, type Parked } from './airfieldParking';
import { hangar, serviceAreas, sunshade, underServiceArea } from './airfieldSites';
import { wetness } from './weather';
import { BLOWN, blownSand } from './mojave';
import { waterFilm } from './wetRoad';
import { jetWash } from './jetGround';
import { GROUND_BACK, beamBackPerPixel, groundBack, paintBack } from './beamPattern';
import { levelSteps, naturePhotos, photoOf } from './naturePhotos';

/**
 * The pavements of an airfield in one material and one mesh: the taxiways (asphalt, a strip along the course), the
 * runway and the apron (concrete slabs). Every vertex says where it is on its surface: `pv` = (metres right of the
 * surface's centre line, metres along it, the kind, half the surface's width).
 *
 * Runway: the markings of a precision runway at their real sizes (FAA AC 150/5340-1, widened as for a 300 ft
 * runway): threshold bars, the designation (number and letter from `runwayNumbers`), centre line (120 ft on, 80 ft
 * off), aiming points at 1,000 ft, touchdown zone bars to 3,000 ft, side stripes; the tyres' rubber where aircraft
 * touch down. Taxiway: yellow centre line, double yellow edge lines, the holding position before the runway.
 * Apron: the taxi lane, the lead-off to the taxiway, lead-ins to the parking spots and the game's start line.
 */
export const PAVE_TAXI = 0, PAVE_RUNWAY = 1, PAVE_APRON = 2, PAVE_SERVICE = 3;
const HARDSTAND = 4, DRIVE = 5, HALL = 6;

/** The concrete and the taxiways are just above the tyre contacts. Make room
 * under them in the visible ground, leaving the survey and its colliders alone.
 * A four-centimetre offset on the slabs used to swallow a third of the tyre wall.
 */
export const LIFT_SLAB = 0.008, LIFT_STRIP = 0.005;

export function pavementBed(g: HeightGrid): HeightGrid {
  const { nx, nz, x0, z0, cell, roadDist } = g;
  const heights = g.heights.slice();
  const f = edwardsFrame(), { apron, runway } = EDWARDS_FIELD;
  // One diagonal includes all vertices of a triangle crossed by a pavement edge.
  // On bends the strip follows the track's grade, which differs from the field's.
  const pad = Math.SQRT2 * cell + 0.5;
  for (let j = 0, k = 0; j < nz; j++) {
    const z = z0 + j * cell - EDWARDS_FIELD.z;
    for (let i = 0; i < nx; i++, k++) {
      const x = x0 + i * cell - EDWARDS_FIELD.x;
      const a = x * f.ax + z * f.az;
      if (a < -pad || a > runway.length + pad) continue;
      const b = x * f.bx + z * f.bz;
      // Leave a recess under the yards, including the driveways. The bay
      // curbs are on the field grade even near the taxiway's crossfall.
      const yard = b >= 392 - pad && ((a >= 90 - pad && a <= 152 + pad && b <= 472 + pad) ||
        (a >= 748 - pad && a <= 816 + pad && b <= 472 + pad) ||
        (a >= 1293 - pad && a <= 1347 + pad && b <= 493 + pad));
      const concrete = yard || Math.abs(b) <= runway.width / 2 + pad ||
        (a >= apron.a0 - pad && a <= apron.a1 + pad && b >= apron.b0 - pad && b <= apron.b1 + pad) ||
        underServiceArea(a, b, pad);
      const taxi = a <= apron.a1 && b >= -pad && b < apron.b1 + pad && roadDist && roadDist[k] <= 11.5 + pad;
      // At the beginning of the course part of the apron also lies *behind* the
      // first sample. Its closest track height can be 11 cm above the actual slab.
      // Along the runway the broad road clearing can cut 34 cm below it.
      // The level lake meets 22L. Leave a small clearance below the slab
      // without carrying the full taxiway recess out onto the clay.
      if (concrete || taxi) heights[k] = Math.max(edwardsHeight(a) - 0.055, EDWARDS_FIELD.lake - 0.003);
    }
  }
  return { ...g, heights };
}

export interface PaveMarks {
  runwayLength: number;
  /** track distance of the holding position on the taxiway */
  hold: number;
  /** the apron's taxi lane (m right of the apron's centre line), where the lead-off bend begins along it, its radius */
  lane: number;
  leadOff: number;
  turn: number;
  /** the parking spots' lead-ins: every this many metres along the apron, this far to the left of the lane */
  spots: { every: number; depth: number };
  /** the start line: metres along the apron */
  start: number;
}

/** numbers block on the runway (m): its width, its length, and where it begins behind the threshold */
const NUM_W = 22, NUM_H = 44, NUM_AT = 62;

// UFC 3-260-04 figs. 6-3 and 6-10. This is a 23 m taxiway. A pair of
// signs leaves room for the centre stripe. Use the short inscription (2.74 m)
// to fit the full paired runway designators between centre and edge.
const HOLD_W = 8.9, HOLD_L = 3.5, HOLD_FROM = -4.4, HOLD_MARGIN = 0.38;
const HOLD_CENTRE = 5.55, YELLOW_HALF = 0.1524;
/** the share of the mask's height the hold sign's strip takes (at the bottom; the designations are above it) */
const HOLD_V = 0.2;

/**
 * The runway's designations as a mask: left half "04" over "R", right half "22" over "L" (the letter nearer the
 * threshold), drawn as strokes (no font: the page's may not be there yet). Below them a strip with the taxiway's
 * surface-painted holding position sign, "04R-22L" in one line.
 */
export function runwayNumbers(near: [string, string], far: [string, string], lane: number, vehicles: readonly Parked[]): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 640;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#f00';
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
  const kx = 256 / NUM_W, ky = 512 / NUM_H;
  g.lineWidth = 1.5 * kx;
  // glyphs on a 3 × 5 grid (x right, y up)
  const GLYPHS: Record<string, [number, number][][]> = {
    '0': [[[0.4, 0], [2.6, 0], [3, 0.6], [3, 4.4], [2.6, 5], [0.4, 5], [0, 4.4], [0, 0.6], [0.4, 0], [2.6, 0]]],
    '2': [[[0, 4.1], [0.6, 5], [2.4, 5], [3, 4.2], [3, 3.2], [0, 0], [3.2, 0]]],
    '4': [[[2.3, -0.2], [2.3, 5], [0, 1.5], [3.2, 1.5]]],
    R: [[[0, -0.2], [0, 5], [2.3, 5], [3, 4.4], [3, 3.2], [2.3, 2.6], [0, 2.6]], [[1.3, 2.6], [3, -0.2]]],
    L: [[[0, 5.2], [0, 0], [3.2, 0]]],
  };
  const glyph = (ch: string, block: number, x0: number, y0: number, w: number, h: number) => {
    for (const path of GLYPHS[ch] ?? []) {
      g.beginPath();
      path.forEach(([px, py], k) => {
        const X = block * 256 + (x0 + (px / 3) * w) * kx, Y = 512 - (y0 + (py / 5) * h) * ky;
        if (k) g.lineTo(X, Y);
        else g.moveTo(X, Y);
      });
      g.stroke();
    }
  };
  [near, far].forEach(([num, letter], block) => {
    glyph(num[0], block, 3.2, 24, 5.4, 17);
    glyph(num[1], block, 13.4, 24, 5.4, 17);
    glyph(letter, block, 8.3, 2.5, 5.4, 17);
  });
  // A tall inscription for the very low viewing angle of an approaching
  // aircraft. Fill outlines so tightly spaced strokes have clear counters.
  const text = `${near.join('')}-${far.join('')}`;
  const sx = 512 / HOLD_W, sy = (640 * HOLD_V) / HOLD_L;
  const unit = (HOLD_L - 2 * HOLD_MARGIN) / 20;
  const pitch = (HOLD_W - 2 * HOLD_MARGIN - unit * 6) / (text.length - 1);
  g.fillStyle = '#f00';
  for (let i = 0; i < text.length; i++) {
    g.setTransform(unit * sx, 0, 0, unit * sy, sx * (HOLD_MARGIN + pitch * i), 512 + sy * HOLD_MARGIN);
    g.beginPath();
    switch (text[i]) {
      case '0':
        g.ellipse(3, 10, 3, 10, 0, 0, 2 * Math.PI);
        g.ellipse(3, 10, 1.48, 6.7, 0, 0, 2 * Math.PI);
        break;
      case '2':
        g.moveTo(0, 5.9);
        g.bezierCurveTo(0.4, -2.4, 6, -1.9, 6, 5.5);
        g.bezierCurveTo(6, 10.7, 2.5, 13.2, 1.73, 16.76);
        g.lineTo(6, 16.76);
        g.lineTo(6, 20);
        g.lineTo(0.03, 20);
        g.bezierCurveTo(0.03, 12.1, 4.4, 9.8, 4.4, 5.8);
        g.bezierCurveTo(4.4, 2.1, 1.85, 2, 1.45, 6.8);
        break;
      case '4':
        g.moveTo(3.65, 0);
        g.lineTo(5.06, 0);
        g.lineTo(5.06, 11.8);
        g.lineTo(6, 11.8);
        g.lineTo(6, 14.9);
        g.lineTo(5.06, 14.9);
        g.lineTo(5.06, 20);
        g.lineTo(3.55, 20);
        g.lineTo(3.55, 14.9);
        g.lineTo(0, 14.9);
        g.lineTo(0, 11.8);
        g.closePath();
        g.moveTo(3.55, 5.55);
        g.lineTo(3.55, 11.8);
        g.lineTo(1.65, 11.8);
        break;
      case 'R':
        g.moveTo(0, 0);
        g.lineTo(3.75, 0);
        g.bezierCurveTo(6.52, 0, 6.81, 9.6, 4.39, 11);
        g.lineTo(6, 20);
        g.lineTo(4.28, 20);
        g.lineTo(2.9, 11.3);
        g.lineTo(1.5, 11.3);
        g.lineTo(1.5, 20);
        g.lineTo(0, 20);
        g.closePath();
        g.moveTo(1.5, 3.3);
        g.lineTo(3.55, 3.3);
        g.bezierCurveTo(4.82, 3.3, 4.82, 8.1, 3.55, 8.1);
        g.lineTo(1.5, 8.1);
        break;
      case 'L':
        g.moveTo(0.3, 0);
        g.lineTo(1.85, 0);
        g.lineTo(1.85, 16.75);
        g.lineTo(6, 16.75);
        g.lineTo(6, 20);
        g.lineTo(0.3, 20);
        break;
      case '-':
        g.rect(0.75, 8.6, 4.5, 2.8);
    }
    g.fill('evenodd');
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  paintParking(g, lane, vehicles);
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

const F = (n: unknown) => n as Float;
const V3 = (n: unknown) => n as Vec3;

/**
 * Exact covered share of a pixel crossing a periodic stripe. Integrate in
 * cycles, with the origin translated into the current cycle for precision a
 * few kilometres down the runway. The dash may wrap or span multiple periods.
 */
export function stripeCover(position: Float, footprint: Float, period: number, duty: number) {
  const u = fract(position.div(period));
  const r = max(footprint.mul(0.5 / period), 0.0001);
  const area = (x: Float) => floor(x).mul(duty).add(min(fract(x), duty));
  return area(u.add(r)).sub(area(u.sub(r))).div(r.mul(2)).clamp(0, 1);
}

/** `film`: the water as a film of its own (`wetRoad.ts`), at quality medium and up; else the wet look of before (`desertMaterial`) */
export function pavementMaterial(marks: PaveMarks, numbers: THREE.Texture, film = true, blown = false): MeshStandardNodeMaterial {
  const mat = film ? new MeshPhysicalNodeMaterial({ metalness: 0, roughness: 1 }) : new MeshStandardNodeMaterial({ metalness: 0, roughness: 1 });
  Object.assign(mat, { _runwayNumbers: numbers }); // TSL-only texture owned by this course
  mat.name = 'pavement';
  // (the pavement lies a hand's breadth over the ground it is laid on: it wins where the two are too close to tell)
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -4;
  mat.userData.lampBeam = 1;
  const pv = attribute('pv', 'vec4') as unknown as Vec4;
  const lat = pv.x as Float, along = pv.y as Float, kind = pv.z as Float, half = pv.w as Float;
  const at = (positionWorld as unknown as Vec3).xz as unknown as Vec2;
  const { b0, b1 } = EDWARDS_FIELD.apron;
  const recess = float((b0 + b1) / 2 - hangar.front).sub(lat);
  const hall = step(HALL - 0.5, kind).mul(smoothstep(-0.25, 2.8, recess));
  const isTaxi = F(step(kind, 0.5)), isRunway = F(step(0.5, kind).mul(step(kind, 1.5))), isApron = F(step(1.5, kind).mul(step(kind, 2.5)));
  const blacktop = isTaxi.add(step(DRIVE - 0.5, kind).mul(step(kind, DRIVE + 0.5)));
  // a pixel's size on the surface, across and along: what a line's edge is smoothed over
  const aL = F(clamp(fwidth(lat), 0.004, 4)), aA = F(clamp(fwidth(along), 0.004, 40));
  const across = (x: Float, lo: number, hi: number) => F(smoothstep(float(lo).sub(aL), float(lo).add(aL), x).mul(smoothstep(float(hi).add(aL), float(hi).sub(aL), x)));
  const lengthwise = (x: Float, lo: number, hi: number) => F(smoothstep(float(lo).sub(aA), float(lo).add(aA), x).mul(smoothstep(float(hi).add(aA), float(hi).sub(aA), x)));
  const pixel = max(aL, aA);
  const n1 = vnoise(at.div(19) as Vec2), n2 = groundNoise(at.mul(0.83));
  const fine = groundNoise(at.mul(6.4).add(n2.mul(1.4))).sub(0.5).mul(smoothstep(0.18, 0.025, pixel));
  const grain = airfieldGrain(at, pixel);
  const inside = F(half.sub(abs(lat)));
  const dl = F(lat.sub(marks.lane));
  const p = F(abs(lat));
  const spot = F(abs(fract(along.div(marks.spots.every)).sub(0.5)).mul(marks.spots.every));
  const canopy = isApron.mul(step(along, sunshade.pitch * sunshade.bays))
    .mul(smoothstep(sunshade.width / 2, sunshade.width / 2 - 2.5, spot))
    .mul(smoothstep(sunshade.span, sunshade.span - 2.5, abs(dl.add(sunshade.offset))));
  const exposed = hall.add(canopy).oneMinus();
  const wet = F(wetness.mul(exposed));

  // ---- the surfaces
  // Concrete, 25 ft squares. Sealant collects dirt and the edges spall unevenly.
  // A joint spans only a few centimetres: filter its two directions independently at a grazing angle.
  const SL = 7.62;
  const slabs = vec2(lat, along).div(SL);
  const cell = floor(slabs), xy = fract(slabs).mul(SL);
  const age = hash2(cell);
  const edge = min(xy, float(SL).sub(xy));
  const width = fine.mul(0.015).add(grain.mul(0.009)).add(0.014);
  const seal = (d: Float, px: Float) => smoothstep(width.add(px), width.sub(px), d).mul(min(1, width.mul(1.6).div(px)));
  const joint = max(seal(edge.x, aL), seal(edge.y, aA));
  const dirt = float(1).sub(n2).mul(0.56).add(n1.mul(0.32)).add(age.mul(0.12)).sub(fine.mul(0.31)).sub(grain.mul(0.13));
  const lip = smoothstep(0.36, 0.015, min(edge.x, edge.y)).mul(dirt).mul(smoothstep(0.8, 0.12, pixel));
  // An occasional corner break, confined to the slab where it started. Worn, dust-filled stretches fade away.
  const crack = Fn(() => {
    const broken = float(0).toVar();
    If(blacktop.lessThan(0.5).and(pixel.lessThan(0.19)).and(age.greaterThan(0.46)), () => {
      const corner = hash2(cell.add(vec2(11, 37)));
      const offset = abs(xy.sub(step(vec2(0.5), vec2(corner, fract(corner.mul(2)))).mul(SL)));
      const slope = fract(corner.mul(17)).mul(1.15).add(0.56);
      const fault = offset.x.add(offset.y.mul(slope)).sub(fract(corner.mul(4)).mul(2.4).add(0.65))
        .add(n2.sub(0.5).mul(0.76)).add(fine.mul(0.13)).add(grain.mul(0.016));
      const blur = aL.add(aA.mul(slope)).mul(0.85).add(0.009);
      const line = crackCoverage(fault, float(0.016), blur);
      broken.assign(line.mul(smoothstep(0.46, 0.7, age)).mul(smoothstep(0.13, 0.45, dirt)).mul(smoothstep(0.19, 0.065, pixel)));
    });
    return broken;
  })();
  // Oil and hydraulic fluid mostly where aircraft park, a softer stain on the working apron.
  const parked = smoothstep(15, 3, spot).mul(smoothstep(21, 8, abs(dl.add(78))));
  const stain = smoothstep(0.61, 0.85, dirt).mul(isApron.mul(parked.mul(0.2).add(0.14)).add(0.075));
  // (quality ultra: the broomed face of the slabs and the asphalt's stones from photographs: the grain of the noise is soft
  // from two metres on)
  const shot = blown && naturePhotos() ? { slab: photoOf('slab', at, { cells: 1.1, ...levelSteps() }), tar: photoOf('asphaltOld', at, levelSteps()) } : null;
  const aggregate = fine.mul(0.15).add(grain.mul(0.35)).mul(shot ? 0.3 : 1);
  const resolved = smoothstep(1.2, 5, pixel).oneMinus();
  // (poured one after another, each slab has a tone of its own and is even in itself; now and then one was poured anew)
  const tone = shot
    ? mix(float(0.5), age, resolved).mul(0.23).add(smoothstep(0.93, 0.95, fract(age.mul(37.1))).mul(resolved).mul(0.2)).add(n1.mul(0.13)).add(n2.mul(0.05)).add(0.79)
    : mix(float(0.5), age, resolved).mul(0.17).add(n1.mul(0.2)).add(n2.mul(0.095)).add(0.77);
  let concrete = V3((shot ? vec3(0.36, 0.33, 0.278) : vec3(0.33, 0.325, 0.31)).mul(max(0.18, tone.add(aggregate).sub(stain).sub(lip.mul(0.29)))));
  concrete = V3(mix(concrete, vec3(0.053, 0.048, 0.042), max(joint.mul(0.72), crack.mul(0.58))));
  if (shot) concrete = V3(concrete.mul(mix(vec3(1), shot.slab.colour.div(shot.slab.mean), resolved.mul(0.7))));
  const asphalt = shot
    ? V3(mix(vec3(0.114, 0.104, 0.088), shot.tar.colour.div(shot.tar.mean).mul(vec3(0.114, 0.104, 0.088)), resolved).mul(n1.mul(0.3).add(0.85)))
    : V3(vec3(0.068, 0.069, 0.075).mul(n1.mul(0.3).add(0.85).add(aggregate.mul(1.6))));
  let col = V3(mix(concrete, asphalt, blacktop));
  let rough = F(mix(float(0.9), float(0.85), blacktop).add(aggregate.mul(0.43)).sub(stain.mul(0.2)));

  // Windblown fines settle on weathered asphalt, most at the edges where
  // tyres rarely run. On concrete the broken lip is coarser than the sealant.
  const dry = wet.oneMinus();
  const verge = smoothstep(0, 1.6, inside).oneMinus();
  const fines = max(0, n1.mul(0.11).add(n2.sub(0.5).mul(0.13).mul(resolved)).add(verge.mul(dirt).mul(0.35)))
    .mul(blacktop).mul(dry);
  col = V3(mix(col, vec3(0.255, 0.2, 0.135), fines));
  rough = F(rough.add(fines.mul(0.26)).add(lip.mul(0.08).sub(joint.mul(0.055)).mul(blacktop.oneMinus()).mul(dry)));

  // Tyres polish the taxi lane, and deposit rubber in long streaks where the main wheels touch down.
  const L = marks.runwayLength;
  const fromEnd = F(min(along, float(L).sub(along)));
  const streak = vnoise(vec2(lat.mul(2.2).add(n1), along.div(27)));
  const wheel = abs(abs(mix(lat, dl, isApron)).add(n1).sub(2.8));
  const roll = smoothstep(1.7, 0.2, wheel).mul(streak.mul(0.75).add(0.25)).mul(float(1).sub(isRunway));
  col = V3(col.mul(float(1).sub(roll.mul(0.24))));
  rough = F(rough.sub(roll.mul(0.12)));
  const touchdown = smoothstep(130, 320, fromEnd).mul(smoothstep(1170, 560, fromEnd));
  const rubber = F(touchdown.mul(smoothstep(17, 3, p)).mul(streak.mul(0.68).add(0.235)).mul(isRunway));
  col = V3(mix(col, vec3(0.022, 0.022, 0.024), rubber.mul(0.82)));
  rough = F(mix(rough, float(0.7), rubber));

  // One atlas read. The runway designations face their own ends and the hold box is on the taxiway only.
  const h = F(along.sub(marks.hold));
  const numX = lat.div(NUM_W).mul(0.5).add(0.25);
  const designation = vec2(mix(float(1).sub(numX), numX, step(along, L / 2)), fromEnd.sub(NUM_AT).div(NUM_H).mul(1 - HOLD_V).add(HOLD_V));
  // Mirror the centre offsets, keeping the text upright in both boxes.
  const panel = F(mix(float(HOLD_CENTRE), float(-HOLD_CENTRE), step(0, lat)).add(lat));
  const holdUV = vec2(panel.add(HOLD_W / 2).div(HOLD_W), h.sub(HOLD_FROM).div(HOLD_L).mul(HOLD_V));
  // Reuse the same filtered lookup for the loss of skylight under stationary
  // equipment. One band holds three bays. Clamp the transverse coordinate in
  // the clear margin so the shade cannot repeat across the apron.
  const apron = step(1.5, kind).mul(step(kind, HARDSTAND - 0.5));
  const row = floor(along.div(PARKING.metres));
  const band = lat.sub(isApron.mul(marks.lane - PARKING.centre)).div(PARKING.depth).clamp(-0.47, 0.47);
  const uv = vec2(fract(along.div(PARKING.metres)), row.add(0.5).sub(band).div(PARKING.bands).oneMinus());
  const ink = texture(numbers, mix(mix(designation, holdUV, isTaxi), uv, apron));
  const shade = ink.g.mul(apron).add(hall.mul(smoothstep(0, 26, recess).mul(0.69).add(0.2)));
  // An opaque wheel touches the slab even where the roof and wing already
  // mask most of the sky. Keep its tight footprint out of the broad channel.
  const contact = ink.b.mul(apron).mul(0.87).oneMinus();
  mat.aoNode = shade.mul(0.79).oneMinus();

  // Kind is constant across each triangle. Resolve the footprint and the
  // atlas lookup before branching, then shade only that surface's markings.
  const lines = Fn(() => {
    const glyph = ink.r.toVar();
    const result = vec3(0).toVar();
    If(isRunway.greaterThan(0.5), () => {
      // centre line: 120 ft stripes, 80 ft gaps, 3 ft wide
      const dash = stripeCover(along.sub(115), aA, 60.96, 0.6);
      let white = F(across(p, -1, 0.46).mul(dash).mul(lengthwise(fromEnd, 115, 1e6)));
      // side stripes
      white = F(max(white, across(inside, 0.6, 1.5)));
      // threshold: sixteen bars
      const bars = F(stripeCover(p.sub(2.6), aL, 5.2, 0.5).mul(across(p, 2.6, 41.6)));
      white = F(max(white, bars.mul(lengthwise(fromEnd, 6, 51.7))));
      // aiming points
      white = F(max(white, across(p, 11, 20).mul(lengthwise(fromEnd, 305, 351))));
      // touchdown zone: three, two, two, one, one bars a side
      const stripe = stripeCover(p.sub(11), aL, 3.3, 1.8 / 3.3);
      for (const [atFt, count] of [[500, 3], [1500, 2], [2000, 2], [2500, 1], [3000, 1]] as const) {
        const s0 = atFt * 0.3048;
        const group = F(across(p, 11, 11 + count * 3.3 - 1.5).mul(stripe));
        white = F(max(white, group.mul(lengthwise(fromEnd, s0, s0 + 22.9))));
      }
      const inBlock = F(step(p, NUM_W / 2 - 0.2).mul(step(NUM_AT + 0.2, fromEnd)).mul(step(fromEnd, NUM_AT + NUM_H - 0.2)));
      white = F(max(white, glyph.mul(inBlock)));
      // BAK-12 arresting gear (a ≈ 460 m & L - 460 m): the cable's marking, yellow discs 10 ft across, 30 ft apart, across the
      // runway's whole width (FAA AC 150/5340-1)
      const bakDist = F(min(abs(along.sub(460)), abs(along.sub(L - 460))));
      const bakLat = F(fract(lat.div(9.144).add(0.5)).sub(0.5).mul(9.144));
      const bakDisc = F(smoothstep(1.6, 1.45, vec2(bakDist, bakLat).length()).mul(step(1.6, inside)));
      result.assign(vec3(white, bakDisc, 0));
    }).ElseIf(isTaxi.greaterThan(0.5), () => {
      // Interrupt both edge lines at the holding position. The centre line
      // stops a little earlier and resumes beyond the two broken stripes.
      const centre = across(p, -1, YELLOW_HALF).mul(lengthwise(h, -0.1524, 3.0).oneMinus());
      const edgeLines = max(across(inside, 0.35, 0.5024), across(inside, 0.6548, 0.8072));
      const taxiYellow = F(max(centre, edgeLines.mul(lengthwise(h, 0, 2.1).oneMinus())));
      const solid = F(max(lengthwise(h, 0, 0.3), lengthwise(h, 0.6, 0.9)));
      const dashed = F(max(lengthwise(h, 1.2, 1.5), lengthwise(h, 1.8, 2.1)).mul(stripeCover(lat, aL, 1.8, 0.5)));
      const holdBox = F(lengthwise(h, HOLD_FROM, HOLD_FROM + HOLD_L).mul(across(p, HOLD_CENTRE - HOLD_W / 2, HOLD_CENTRE + HOLD_W / 2)));
      result.assign(vec3(glyph.mul(holdBox), max(taxiYellow, max(solid, dashed)), holdBox));
    }).ElseIf(isApron.greaterThan(0.5), () => {
      let lane = across(F(abs(dl)), -1, YELLOW_HALF);
      // the lead-off to the taxiway: a quarter circle from the lane, then straight to the apron's edge
      const cA = F(along.sub(marks.leadOff)), cL = F(dl.sub(marks.turn));
      const onArc = F(step(cA, 0).mul(step(cL, 0)));
      const arcD = F(abs(vec2(cA, cL).length().sub(marks.turn)));
      const aBoth = F(max(aL, aA));
      lane = F(max(lane, smoothstep(aBoth.add(YELLOW_HALF), float(YELLOW_HALF).sub(aBoth), arcD).mul(onArc)));
      lane = F(max(lane, lengthwise(F(abs(cA.add(marks.turn))), -1, YELLOW_HALF).mul(step(0, cL))));
      // the parking spots' lead-ins + cross nose-wheel stop bars + red safety clearance boundary line along the flight line!
      lane = F(max(lane, lengthwise(spot, -1, 0.15).mul(across(dl, -marks.spots.depth, 0))));
      lane = F(max(lane, lengthwise(spot, -1, 4.2).mul(across(dl, -78.6, -77.6))));
      // Red flight-line restricted-area safety stripe with crisp white border separating the taxi lane from the parked fighters
      const red = across(dl, -50.2, -49.1);
      const border = max(across(dl, -50.5, -50.2), across(dl, -49.1, -48.8));
      // the start line: two crisp white bars across the lane + red/white starting box tick accents
      const st = F(along.sub(marks.start));
      const start = max(lengthwise(st, -0.9, -0.3), lengthwise(st, 0.3, 0.9)).mul(across(F(abs(dl)), -1, 55));
      result.assign(vec3(max(border, start), lane, red));
    });
    return result;
  })();
  const white = lines.x, yellow = lines.y, redPaint = lines.z;

  // paint: worn by the weather and by tyres
  const worn = F(clamp(n2.mul(0.18).add(0.82).add(aggregate.mul(0.55)).sub(joint.mul(float(1).sub(isTaxi)).mul(0.22)), 0, 1)
    .mul(float(1).sub(rubber.mul(0.75))));
  // Paint the red panels before their white inscriptions.
  col = V3(mix(col, vec3(0.54, 0.09, 0.07), redPaint.mul(worn)));
  col = V3(mix(col, vec3(0.75, 0.75, 0.71), white.mul(worn)));
  col = V3(mix(col, vec3(0.74, 0.53, 0.045), yellow.mul(worn)));
  let paint = F(max(max(white, yellow), redPaint));
  // quality ultra: the desert comes over the edge (mojave.ts), over the lines too; the wheels keep the rest clear
  if (blown) {
    const sand = blownSand(at, inside, 2.3).mul(step(kind, 1.5)).mul(dry.mul(0.86).add(0.06));
    col = V3(mix(col, BLOWN, sand));
    rough = F(mix(rough, float(0.96), sand));
    paint = F(paint.mul(sand.oneMinus()));
  }
  // Weathered paint scatters the sun. Where it is worn through, the
  // substrate contributes its roughness as well as its colour.
  rough = F(mix(rough, mix(float(0.58), float(0.74), dry), paint.mul(mix(float(1), worn, dry))));

  // Rain runs off the crown of the runway. Each slab drains towards its
  // own low edge. Sealant, eroded lips and shallow wheel paths retain water.
  // Fade the changing slope as individual slabs become smaller than a pixel.
  const pitch = vec2(fract(age.mul(7.21)), fract(age.mul(15.43))).sub(0.5);
  const fall = dot(xy.div(SL).sub(0.5), pitch).mul(0.31);
  const concretePool = fall.add(lip.mul(0.18)).add(crack.mul(0.09)).add(joint.mul(0.21))
    .mul(smoothstep(4.5, 1.2, pixel)).mul(blacktop.oneMinus());
  const crown = smoothstep(5.2, 0.15, p).mul(0.115).mul(isRunway);
  const wornPath = streak.sub(0.5).mul(0.12).mul(smoothstep(19, 4, p)).mul(isRunway);
  const water = n1.mul(0.28).add(n2.mul(0.47)).add(0.125).add(fine.mul(0.11))
    .add(concretePool).add(wornPath).add(roll.mul(0.045)).sub(crown);
  const puddle = F(smoothstep(0.575, 0.735, water).mul(wet));
  col = V3(col.mul(mix(float(1), mix(float(0.55), float(0.68), paint), wet)));
  col = V3(mix(col, col.mul(film ? 0.85 : 0.75), puddle));
  // Low has no shadow maps, so it needs more of the broad occlusion.
  mat.colorNode = vec4(col.mul(shade.mul(film ? 0.23 : 0.59).oneMinus()).mul(contact), 1);
  mat.emissiveNode = jetWash;
  if (film) {
    mat.roughnessNode = clamp(rough, 0.04, 1);
    // The triangles have no UVs. Work directly in the
    // horizontal plane. The film flattens out as water fills the hollows.
    const grit = vec2(grain.mul(0.14).add(fine.mul(0.085)), fine.mul(0.18).sub(grain.mul(0.063)))
      .mul(float(1).sub(paint.mul(0.57)));
    const relief = shot ? grit.mul(0.3).add(mix(shot.slab.slope, shot.tar.slope, blacktop).mul(0.7).mul(float(1).sub(paint.mul(0.5)))) : grit;
    const normal = (xy: Vec2) => {
      const n = normalWorldGeometry.add(vec3(xy.x, 0, xy.y));
      return normalize((cameraViewMatrix.mul(vec4(n, 0)) as unknown as Vec4).xyz);
    };
    waterFilm(mat as MeshPhysicalNodeMaterial, { puddle, where: contact.mul(exposed), bumps: relief as Vec2, normal });
  } else mat.roughnessNode = clamp(mix(mix(rough, rough.mul(0.35), wet), float(0.04), puddle), 0.04, 1);
  // what comes back towards a vehicle's own lamps (`beamPattern.ts`): the slabs' grain, the paint's own share
  // (`BEAM.paint`), a third of it from standing water
  beamBackPerPixel(mat, mix(groundBack(GROUND_BACK.asphalt), paintBack, paint).mul(float(1).sub(puddle.mul(0.7))));
  return mat;
}

type Out = { pos: number[]; pv: number[]; idx: number[] };

/** rows of points (left → right), one row after another along the surface: triangles facing up */
function grid(out: Out, rows: number, cols: number, base: number) {
  for (let r = 0; r < rows - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const a = base + r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      out.idx.push(a, b, d, b, e, d);
    }
  // Close the edge with a chamfer down into the graded bed. Continue the same
  // surface coordinates so there is no separate side material or draw call.
  const firstLip = out.pos.length / 3;
  let lastLip = firstLip;
  const lip = (start: number, count: number, stride: number, inward: number) => {
    if (start) out.idx.push(base + start, lastLip, out.pos.length / 3);
    for (let j = 0; j < count; j++) {
      const i = base + start + j * stride, k = out.pos.length / 3;
      const dx = out.pos[i * 3] - out.pos[(i + inward) * 3];
      const dz = out.pos[i * 3 + 2] - out.pos[(i + inward) * 3 + 2];
      const scale = 0.085 / Math.hypot(dx, dz);
      out.pos.push(out.pos[i * 3] + scale * dx, out.pos[i * 3 + 1] - 0.135, out.pos[i * 3 + 2] + scale * dz);
      out.pv.push(out.pv[i * 4], out.pv[i * 4 + 1], out.pv[i * 4 + 2], out.pv[i * 4 + 3]);
      if (j) out.idx.push(i - stride, lastLip, i, lastLip, k, i);
      lastLip = k;
    }
  };
  lip(0, cols, 1, cols);
  lip(cols - 1, rows, cols, -1);
  lip(cols * rows - 1, cols, -1, -cols);
  lip(cols * (rows - 1), rows, -cols, 1);
  out.idx.push(base, lastLip, firstLip);
}

/** A paved rectangle: `heightAt` is the ground's height, `lift` what the pavement lies over it. */
export function addSlab(out: Out, slab: Slab, kind: number, heightAt: (x: number, z: number) => number, lift: number, step = 40, cols = 5) {
  const fx = Math.sin(slab.heading), fz = Math.cos(slab.heading), rx = -fz, rz = fx;
  const rows = Math.ceil(slab.length / step) + 1;
  const base = out.pos.length / 3;
  for (let r = 0; r < rows; r++) {
    const along = Math.min(slab.length, r * step);
    for (let c = 0; c < cols; c++) {
      const lat = (c / (cols - 1) - 0.5) * slab.width;
      const x = slab.x + fx * along + rx * lat, z = slab.z + fz * along + rz * lat;
      out.pos.push(x, heightAt(x, z) + lift, z);
      out.pv.push(lat, along, kind, slab.width / 2);
    }
  }
  grid(out, rows, cols, base);
}

// The fire bays, fuel farm and observation post stand on the field grade. Their
// driveway mouths start on the drawn edge, halfway between two blue posts.
// Each section is [depth in the field frame, left, right], in metres.
const STATION = [
  [403, 1319, 1333], [419, 1319, 1333], [423, 1317, 1335],
  [429, 1309, 1343], [431, 1297, 1346], [434, 1293, 1347], [493, 1293, 1347],
] as const;
const POST = [
  [403, 120, 132], [416, 120, 132], [420, 118, 134], [424, 114, 138],
  [428, 96, 148], [432, 90, 152], [472, 90, 152],
] as const;
const FUEL = [
  [403, 780, 792], [416, 780, 792], [423, 776, 797], [427, 771, 802],
  [432, 757, 810], [438, 750, 815], [447, 748, 816], [472, 748, 816],
] as const;

/** Concrete yards and their service drives. Use the taxiway's own samples
 * at the join. Beyond it the parked wheels and the pavement share one grade.
 * The coordinates on these slabs continue beyond the end of the apron, so
 * there are no taxi or runway marks on them. */
export function addServicePavement(out: Out, track: Track) {
  const f = edwardsFrame();
  for (const [middle, half, profile] of [[1469, 11, STATION], [2009, 10, FUEL], [2669, 9, POST]] as const) {
    const base = out.pos.length / 3, cols = 5;
    const point = (a: number, b: number, y: number, w: number) => {
      const [x, z] = f.at(a, b);
      out.pos.push(x, y, z);
      const [along, lat] = yardPoint(a, b);
      out.pv.push(lat, along, PAVE_SERVICE, w);
    };
    for (let i = 0; i < cols; i++) {
      const d = (2 * i / (cols - 1) - 1) * half;
      const p = track.pointAt(middle - d, 11.5);
      const [a, b] = f.of(p.x, p.z);
      point(a, b, p.y + LIFT_STRIP, half);
    }
    for (const [depth, lo, hi] of profile) {
      for (let i = 0; i < cols; i++) {
        const width = hi - lo;
        const a = lo + width * i / (cols - 1);
        point(a, depth, edwardsHeight(a) + LIFT_SLAB, width / 2);
      }
    }
    grid(out, profile.length + 1, cols, base);
  }
  // Continue the concrete grid past the edge of the apron. Use the same
  // material and draw as the taxiways without repeating the parking atlas.
  const { a0, b0, b1 } = EDWARDS_FIELD.apron;
  for (const { from, to, near, far, asphalt, covered, radius } of serviceAreas) {
    const base = out.pos.length / 3;
    if (radius) {
      // Run both curbs of a branch into the street and its forecourt on
      // quarter circles. The outside row of each arc is exactly on the
      // adjoining edge. No overlapping arcs or extra coplanar patches.
      const row = (b: number, extra: number) => {
        const half = (to - from) / 2 + extra;
        for (const d of [-half, 0, half]) {
          const a = (to + from) / 2 + d, [x, z] = f.at(a, b);
          out.pos.push(x, edwardsHeight(a) + LIFT_SLAB, z);
          out.pv.push(d, b, DRIVE, half);
        }
      };
      const arc = 8;
      for (const end of [near, far]) for (let i = 0; i <= arc; i++) {
        const t = (end === near ? i : arc - i) * Math.PI / (arc * 2);
        row(end + (end === near ? radius : -radius) * (1 - Math.cos(t)), radius * (1 - Math.sin(t)));
      }
      grid(out, 2 * (arc + 1), 3, base);
      continue;
    }
    const rows = Math.ceil((to - from) / 32) + 1, cols = Math.ceil((far - near) / 32) + 1;
    for (let r = 0; r < rows; r++) {
      const a = from + (to - from) * r / (rows - 1);
      for (let c = 0; c < cols; c++) {
        const b = far - (far - near) * c / (cols - 1);
        const [x, z] = f.at(a, b);
        out.pos.push(x, edwardsHeight(a) + LIFT_SLAB, z);
        // The concrete shares the apron's joint lattice. Asphalt has its
        // own crown and width, so dust stays on the two verges.
        if (!asphalt) out.pv.push((b0 + b1) / 2 - b, a - a0, covered ? HALL : HARDSTAND, (far - near) / 2);
        else if (to - from > far - near) out.pv.push((near + far) / 2 - b, a, DRIVE, (far - near) / 2);
        else out.pv.push(a - (from + to) / 2, b, DRIVE, (to - from) / 2);
      }
    }
    grid(out, rows, cols, base);
  }
}

/** At the oblique turn onto 04R the outside edge enters much later than
 * the centre. Keep drawing until the full width is on concrete. */
export function taxiwayStrips(track: Track) {
  const slabs = track.design.slabs ?? [];
  const inSlab = (i: number, shrink: number) => {
    const x = track.pos[i * 3], z = track.pos[i * 3 + 2];
    const half = track.pave[i] / 2;
    const rx = track.right[i * 3] * half, rz = track.right[i * 3 + 2] * half;
    return slabs.some((sl) => {
      const fx = Math.sin(sl.heading), fz = Math.cos(sl.heading);
      const along = (x - sl.x) * fx + (z - sl.z) * fz, across = Math.abs((x - sl.x) * fz - (z - sl.z) * fx);
      const end = shrink + Math.abs(rx * fx + rz * fz);
      return along > end && along < sl.length - end && across + Math.abs(rx * fz - rz * fx) < sl.width / 2 - shrink;
    });
  };
  const strips: [number, number][] = [];
  let from = -1;
  for (let i = 0; i <= track.count; i++) {
    const on = track.zone[i] === 'taxiway' && !inSlab(i, 2.5);
    if (on && from < 0) from = i;
    if (!on && from >= 0) {
      if (i - from > 1) strips.push([from, i - 1]);
      from = -1;
    }
  }
  return strips;
}

/** The course's own paved strip from sample `a` to `b` (a taxiway): as wide as `track.pave`. */
export function addStrip(out: Out, track: Track, a: number, b: number, kind: number, lift: number) {
  const cols = 5, v = new THREE.Vector3();
  const f = edwardsFrame(), { apron, runway } = EDWARDS_FIELD;
  const base = out.pos.length / 3;
  let rows = 0;
  for (let i = a; ; i = Math.min(b, i + 2)) {
    const half = track.pave[i] / 2;
    for (let c = 0; c < cols; c++) {
      const lat = (c / (cols - 1) - 0.5) * 2 * half;
      track.pointAt(i, lat, v);
      // Ease the crossfall into the slab plane at either end. The concrete
      // then covers the overlap, including the taxiway paint, by LIFT_SLAB.
      const [u, w] = f.of(v.x, v.z);
      const outside = Math.min(apron.b0 - w, Math.max(-u, Math.abs(w) - runway.width / 2));
      const y = THREE.MathUtils.lerp(edwardsHeight(u), v.y + lift, THREE.MathUtils.smoothstep(outside, 4, 16));
      out.pos.push(v.x, y, v.z);
      out.pv.push(lat, i, kind, half);
    }
    rows++;
    if (i >= b) break;
  }
  grid(out, rows, cols, base);
}

export function pavementGeometry(out: Out) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('pv', new THREE.Float32BufferAttribute(out.pv, 4));
  g.setIndex(out.idx);
  // Area weighting preserves the level slabs, turns the corners and keeps
  // the exposed lower edge from mirroring the sky as a horizontal puddle.
  g.computeVertexNormals();
  return g;
}
