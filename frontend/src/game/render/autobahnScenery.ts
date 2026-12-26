import { layersLoaded } from './surfaceTextures';
import * as THREE from 'three';
import { cullRoad, cullTerrain } from './groundCull';
import { mergedBounds, placementBounds } from './sceneryBounds';
import { shadeScene, type ShadeCaster } from './farShade';
import { vegetationFrame } from './vegetation';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import type { TerrainData } from '../track/terrain';
import { buildAutobahnRoadGeometry, SHOULDER } from '../track/roadGeometry';
import { clamp, lerp, rng, smoothstep } from '../util/math';
import { makeAsphaltNormal, makeConcreteTexture, makeGroundDetail, makeGroundNormal } from './textures';
import { ATLAS_L, ATLAS_W, LAYOUT, MOTORWAY_LANES, makeAntiGlareTexture, makeAutobahnRoadTexture, makeFenceTexture, makeNoiseWallTexture } from './autobahnTextures';
import { autobahnSignAtlas, placeProp, prop, type PropModel } from './props';
import SIGN_ATLAS from './autobahnSigns.json';
import {
  LED,
  SODIUM,
  buildClutter,
  buildLampMeshes,
  buildTrees,
  buildTurbines,
  gridGeometry,
  surfaceDetailOf,
  updateTreeLods,
  type Lamp,
  type SceneryQuality,
  type SceneryResult,
} from './TrackScenery';
import { AutobahnTraffic } from './autobahnTraffic';
import { buildAutobahnStructures, buildGuardrails } from './autobahnStructures';
import { autobahnFields, meadow } from './autobahnFields';
import { sowBanks } from './nearGrass';
import { rootingPoint, turbineClearings } from './vegetationPlanting';
import { cutout } from './instancing';
import { lowGround } from './lowGround';
import { groundMaterial, type GroundLook } from './terrainMaterial';
import { rootShade } from './rootShade';
import { roadMaterial as roadSurface } from './roadMaterial';
import { concreteMaterial, LensShapes, lensMaterial, metalMaterial } from './structureMaterials';
import { GROUND_BACK } from './beamPattern';
import { plainPavement, receiveVehicleShade } from './vehicleShade';
import { retroreflective } from './retroreflect';
import { step, uv } from 'three/tsl';

/*
 * AUTOBAHN scenery (CourseInfo.style 'autobahn'): a German motorway at night, all procedural or our own models.
 *
 * Cross-section, lateral offsets from our centreline (+ = right), E = the asphalt edge (drivable half width + SHOULDER):
 *   +E          right guardrail (the physics wall stands here), verge, delineators on the rail, emergency phones
 *   −E          our median guardrail; median grass (anti-glare slats near the junction and the village)
 *   −(E+2.6)    the opposite carriageway's median edge and its guardrail; its asphalt to −(3E+2.6), oncoming traffic
 * The terrain is graded flat over that width (CourseDesign.formation).
 */

const MEDIAN = 2.6;
const DECK_LIP = 0.7;
/** the road's second uv set (no longer read: the lamps' pools were a light map on it): rows every LM_STEP samples */
const LM_STEP = 4;
const UP = new THREE.Vector3(0, 1, 0);
/** the Leitpfosten's reflectors: white */
const LEIT_WHITE = [0.92, 0.92, 0.88] as const;

type Signs = Record<string, { x: number; y: number; w: number; h: number; w_m: number; h_m: number }>;
const SIGNS = (SIGN_ATLAS as { size: number; signs: Signs }).signs;
const SIGN_SIZE = (SIGN_ATLAS as { size: number }).size;

// ------------------------------------------------------------------ geometry helpers

/**
 * Strips between profile rows: rows[r][k] is profile point k of row r (all rows the same length), `along[r]` the
 * row's distance (u = along × uScale, v = length along the profile × vScale). Each profile segment is its own strip,
 * so profile corners stay sharp. Double-sided materials make the winding irrelevant.
 */
function loft(rows: THREE.Vector3[][], along: number[], uScale = 0.25, vScale = 0.25) {
  const n = rows[0].length;
  const R = rows.length;
  const pos = new Float32Array((n - 1) * R * 2 * 3);
  const uv = new Float32Array((n - 1) * R * 2 * 2);
  const idx: number[] = [];
  for (let r = 0; r < R; r++) {
    let acc = 0;
    for (let k = 0; k < n - 1; k++) {
      const a = rows[r][k], b = rows[r][k + 1];
      const o = (k * R + r) * 2;
      pos.set([a.x, a.y, a.z, b.x, b.y, b.z], o * 3);
      const len = a.distanceTo(b);
      uv.set([along[r] * uScale, acc * vScale, along[r] * uScale, (acc + len) * vScale], o * 2);
      acc += len;
      if (r > 0) {
        const p0 = (k * R + r - 1) * 2;
        idx.push(p0, p0 + 1, o, p0 + 1, o + 1, o);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A profile of (lateral, height above the road) pairs swept along the track from a to b. */
function ribbon(track: Track, a: number, b: number, profile: (i: number) => [number, number][], step = 4, uScale = 0.25, vScale = 0.25) {
  a = clamp(Math.round(a), 0, track.count - 1);
  b = clamp(Math.round(b), 0, track.count - 1);
  const rows: THREE.Vector3[][] = [], along: number[] = [];
  for (let i = a; ; i = Math.min(b, i + step)) {
    rows.push(profile(i).map(([lat, h]) => track.pointAt(i, lat).addScaledVector(UP, h)));
    along.push(i);
    if (i >= b) break;
  }
  return rows.length > 1 ? loft(rows, along, uScale, vScale) : null;
}

/** Meet the asphalt skirts just below their lips. A gravel strip gives way to short grass in
 * the shallow median swale and on the sloped verges. Nothing crosses the viaduct's open gap. */
export function autobahnVerges(track: Track, edge: number, outer: number, bridges: [number, number][], gore: number,
  ground: { grid: TerrainData['near']; normals: THREE.BufferAttribute | THREE.InterleavedBufferAttribute }) {
  // Lateral offset, drop and distance into the grass (the same blend as the ground's surf.x).
  const strips = [
    [[outer - 3.6, 0.56, 4], [outer - 1.45, 0.1, 3.9], [outer, 0.024, 0]],
    [[-edge - MEDIAN, 0.024, 0], [-edge - MEDIAN / 2, 0.115, 4.4], [-edge, 0.024, 0]],
    [[edge, 0.024, 0], [edge + 1.45, 0.1, 3.9], [edge + 3.6, 0.56, 4]],
  ];
  const pos: number[] = [], idx: number[] = [], beyond: number[] = [];
  const ends: number[] = [];
  const p = new THREE.Vector3();
  const spans: [number, number][] = [];
  let start = 0;
  for (const [a, b] of bridges) {
    spans.push([start, a - 2]);
    start = b + 2;
  }
  spans.push([start, track.count - 1]);
  for (const strip of strips) for (const [lo, hi] of spans) {
    if (hi <= lo) continue;
    let prev = -1;
    // Meet the two deck ends exactly, and share the asphalt's 4 m rows in between.
    for (let s = lo; ; s = Math.min(Math.floor(s / 4) * 4 + 4, hi)) {
      // At the gore the two carriageways still share a shoulder.
      // Tuck the fill under the overlapping asphalt skirts.
      const under = strip[0][0] === edge ? smoothstep(gore - 40, gore - 8, s) * smoothstep(gore + 42, gore + 16, s) : 0;
      const row = pos.length / 3;
      const outside = strip === strips[0] ? row : strip === strips[2] ? row + 2 : -1;
      for (const [lat, drop, d] of strip) {
        track.pointAt(s, lat, p);
        p.y -= lerp(drop, 0.56, under);
        if (pos.length / 3 === outside) {
          // Bury the outside edge on the crossfall of a bend. A wall
          // carries the much larger drops at the two ends of the viaduct.
          const height = rootingPoint(ground.grid, p.x, p.z).y;
          p.y -= clamp(p.y - height + 0.06, 0, 0.2);
          ends.push(row + 1, outside);
        }
        pos.push(p.x, p.y, p.z);
        beyond.push(d);
      }
      if (prev >= 0) for (let k = 0; k < strip.length - 1; k++) {
        const a = prev + k, b = row + k;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
      prev = row;
      if (s === hi) break;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // At a grazing angle the 11 degree kink at the foot of the fill casts a
  // ruler-straight stripe. Match the *interpolated* normal of the land at
  // the crossing, which is usually inboard of the last vertex.
  const { grid, normals } = ground, { x0, z0, cell, nx } = grid;
  const n = geo.getAttribute('normal');
  const crown = new THREE.Vector3(), toe = new THREE.Vector3(), sample = new THREE.Vector3();
  for (let row = 0; row < ends.length; row += 2) {
    const i = ends[row], j = ends[row + 1];
    crown.fromArray(pos, i * 3);
    toe.fromArray(pos, j * 3);
    const a = crown.y - rootingPoint(grid, crown.x, crown.z).y;
    const b = toe.y - rootingPoint(grid, toe.x, toe.z).y;
    if (a <= 0 || b > 0) continue;
    const t = a / (a - b);
    p.lerpVectors(crown, toe, t);
    const u = (p.x - x0) / cell, v = (p.z - z0) / cell;
    const x = Math.floor(u), z = Math.floor(v), fx = u - x, fz = v - z;
    const k = z * nx + x, lower = fx + fz <= 1;
    toe.fromBufferAttribute(normals, lower ? k : k + nx + 1).multiplyScalar(Math.abs(1 - fx - fz))
      .addScaledVector(sample.fromBufferAttribute(normals, k + 1), lower ? fx : 1 - fz)
      .addScaledVector(sample.fromBufferAttribute(normals, k + nx), lower ? fz : 1 - fx).normalize();
    crown.fromBufferAttribute(n, i);
    // A short visible slope cannot accommodate a steep change of direction.
    crown.lerp(toe, 1 - smoothstep(0.1, 0.55, t)).normalize();
    toe.lerp(crown, -(1 - t) / Math.max(0.4, t)).normalize();
    n.setXYZ(i, crown.x, crown.y, crown.z);
    n.setXYZ(j, toe.x, toe.y, toe.z);
  }
  return { geo, beyond };
}

interface SlipRow { left: THREE.Vector3; r: THREE.Vector3; w: number; v: number; d: number }

/** Fair the cutting behind the exit and clear the undersides of the viaduct.
 * Only the local drawing, shading and planting grid changes. Keep the survey
 * and the main carriageways untouched. */
function roadCuts(track: Track, terrain: TerrainData, edge: number, outer: number, gore: number, slip: SlipRow[], bridges: [number, number][]) {
  const { x0, z0, nx, nz, cell, heights, roadDist } = terrain.near;
  const graded = heights.slice();
  const start = gore - 86, end = gore + 476;
  const toe = 9, top = 40;
  const bounds = new THREE.Box3();
  for (let s = start; s <= end; s += cell) bounds.expandByPoint(track.pointAt(s, edge + (toe + top) / 2));
  bounds.expandByPoint(track.pointAt(end, edge + (toe + top) / 2));
  bounds.expandByScalar((top - toe) / 2 + 2 * cell);
  const firstX = Math.max(0, Math.ceil((bounds.min.x - x0) / cell));
  const firstZ = Math.max(0, Math.ceil((bounds.min.z - z0) / cell));
  // Round the toe and crest over one cell.
  const ramp = (u: number) => u <= 0 ? 0 : u < cell ? u * u / (2 * cell) : u - cell / 2;
  for (let j = firstZ; j < nz && z0 + j * cell <= bounds.max.z; j++) {
    for (let i = firstX; i < nx && x0 + i * cell <= bounds.max.x; i++) {
      const k = j * nx + i;
      // Reject most of the diagonal strip's bounding box using the
      // survey distance before doing a full projection onto the road.
      if (roadDist && (roadDist[k] < edge + toe - cell || roadDist[k] > edge + top + cell)) continue;
      const { s, lateral } = track.project(x0 + i * cell, heights[k], z0 + j * cell);
      const u = lateral - edge;
      if (u < toe || u > top || s <= start || s >= end) continue;
      // The widening exit needs most of another cell of level verge.
      const d = s - gore;
      const foot = toe + 7 * smoothstep(200, 105, d);
      const run = top - foot - cell;
      const bed = track.pointAt(s, edge + toe), crest = track.pointAt(s, edge + top);
      // Round the return into the existing bank as the inside verge opens.
      const back = smoothstep(202, 290, d) * smoothstep(410, 290, d);
      const across = u - foot + 0.56 * back * (u - foot) * (top - u) / (top - foot);
      const part = (ramp(across) - ramp(across - run)) / run;
      const h = lerp(terrain.heightAt(bed.x, bed.z), terrain.heightAt(crest.x, crest.z), part);
      const weight = smoothstep(start, start + 24, s) * smoothstep(end, end - 32, s);
      graded[k] = lerp(heights[k], h, weight);
    }
  }
  // Make room for the slip where it cuts through the ridge. The bench
  // includes the shoulders and part of a grid cell on each side. Let the
  // banks rise a metre in two until they meet undisturbed ground.
  const radius = 26;
  for (const { left, r, w, d } of slip) {
    if (d < 156) continue;
    const c = left.clone().addScaledVector(r, w / 2);
    bounds.expandByPoint(c);
    const ix = Math.max(0, Math.ceil((c.x - radius - x0) / cell));
    const iz = Math.max(0, Math.ceil((c.z - radius - z0) / cell));
    for (let j = iz; j < nz && z0 + j * cell <= c.z + radius; j++) {
      for (let i = ix; i < nx && x0 + i * cell <= c.x + radius; i++) {
        const k = j * nx + i;
        const distance = Math.hypot(x0 + i * cell - c.x, z0 + j * cell - c.z);
        graded[k] = Math.min(graded[k], c.y - 0.62 + ramp(distance - 6.5) / 2);
      }
    }
  }
  bounds.expandByScalar(radius + cell);
  // Keep the cut within the abutment wings. A wider cut into the
  // coarse 8 m grid can take the ground out from under the fence.
  const valley = new THREE.Box3();
  for (const [lo, hi] of bridges) {
    for (const [s, sign] of [[lo - 2, 1], [hi + 2, -1]]) {
      const origin = track.pointAt(s);
      const f = track.pointAt(s + sign).sub(origin).setY(0).normalize();
      const r = new THREE.Vector3(-f.z * sign, 0, f.x * sign);
      const ix = Math.max(0, Math.ceil((origin.x - 50 - x0) / cell));
      const iz = Math.max(0, Math.ceil((origin.z - 50 - z0) / cell));
      for (let j = iz; j < nz && z0 + j * cell < origin.z + 50; j++) {
        for (let i = ix; i < nx && x0 + i * cell < origin.x + 50; i++) {
          const x = x0 + i * cell - origin.x, z = z0 + j * cell - origin.z;
          const lat = x * r.x + z * r.z, d = x * f.x + z * f.z;
          if (d < -4 || d > 25 || lat < outer - 2.5 || lat > edge + 2.5) continue;
          const k = j * nx + i, h = origin.y - 4.7 - d * 0.19;
          if (h >= graded[k]) continue;
          graded[k] = h;
          valley.expandByPoint(new THREE.Vector3(x0 + i * cell, h, z0 + j * cell));
        }
      }
    }
  }
  valley.expandByScalar(cell);
  const near = { ...terrain.near, heights: graded };
  // Tree height limits are measured from the root. A change to that allowance
  // can change a random branch and move trees elsewhere on the course.
  const rise = (x: number, z: number) => {
    if ((x < bounds.min.x || x > bounds.max.x || z < bounds.min.z || z > bounds.max.z)
      && (x < valley.min.x || x > valley.max.x || z < valley.min.z || z > valley.max.z)) return 0;
    return rootingPoint(near, x, z).y - rootingPoint(terrain.near, x, z).y;
  };
  // Bake light on the same triangles as the grass. Keep the unmodified
  // sampler everywhere else, including species selection on the plateau.
  const heightAt = (x: number, z: number) => rise(x, z) ? rootingPoint(near, x, z).y : terrain.heightAt(x, z);
  return { surface: { ...terrain, near }, rise, land: { near, heightAt } };
}

/** Share the ground material and its wet response with the bridge approaches and the median. */
function bankSurface(g: THREE.BufferGeometry, grid: TerrainData['near'], detail: boolean | 'low', beyond?: number[]) {
  const p = g.attributes.position;
  if (detail === 'low') {
    const color = new THREE.BufferAttribute(new Uint8Array(p.count * 4), 4, true);
    for (let i = 0; i < p.count; i++) {
      const t = clamp((beyond?.[i] ?? 5) / 4, 0, 1);
      color.setXYZW(i, 0.104 - t * 0.057, 0.11 + t * 0.01, 0.085 - t * 0.066, 1 - t);
    }
    return g.deleteAttribute('uv').deleteAttribute('uv1').setAttribute('color', color);
  }
  const uv1 = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  const surf = new THREE.Uint8BufferAttribute(new Uint8Array(p.count * 4), 4, true);
  const uv = detail ? null : new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  const color = detail ? null : new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = beyond?.[i] ?? 5;
    uv1.setXY(i, ((x - grid.x0) / grid.cell + 0.5) / grid.nx, ((z - grid.z0) / grid.cell + 0.5) / grid.nz);
    if (uv && color) {
      uv.setXY(i, x / 7, z / 7);
      const t = clamp(d / 4, 0, 1);
      color.setXYZ(i, 0.095 - t * 0.06, 0.09 - t * 0.03, 0.075 - t * 0.058);
    } else surf.setXYZW(i, (d + 2) / 34, 0.5, 0, 0);
  }
  if (uv && color) g.setAttribute('uv', uv).setAttribute('color', color);
  else g.deleteAttribute('uv').setAttribute('surf', surf);
  return g.setAttribute('uv1', uv1);
}

/** An oriented box (axes x, y, z unit and orthogonal) with its uvs in metres / 4. */
function box(center: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, sx: number, sy: number, sz: number) {
  // a left-handed basis would mirror the box and turn its faces inside out (the box is symmetric: flip z instead)
  if (new THREE.Vector3().crossVectors(x, y).dot(z) < 0) z = z.clone().negate();
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // faces in order +x −x +y −y +z −z, four vertices each: scale each face's uv to its size
  const dims: [number, number][] = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++)
    for (let k = 0; k < 4; k++) uv.setXY(f * 4 + k, (uv.getX(f * 4 + k) * dims[f][0]) / 4, (uv.getY(f * 4 + k) * dims[f][1]) / 4);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(center));
  return g;
}

/** Triangles from explicit vertex lists (each face its own vertices: flat shading), uv planar in metres / 4. */
function faces(polys: THREE.Vector3[][]) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const poly of polys) {
    const base = pos.length / 3;
    const n = new THREE.Vector3().subVectors(poly[1], poly[0]).cross(new THREE.Vector3().subVectors(poly[2], poly[0])).normalize();
    const u = new THREE.Vector3().crossVectors(UP, n);
    if (u.lengthSq() < 1e-8) u.set(1, 0, 0);
    else u.normalize();
    const up = new THREE.Vector3().crossVectors(n, u);
    for (const v of poly) {
      pos.push(v.x, v.y, v.z);
      const delta = v.clone().sub(poly[0]);
      uv.push(delta.dot(u) / 4, delta.dot(up) / 4);
    }
    for (let k = 1; k < poly.length - 1; k++) idx.push(base, base + k, base + k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The survey grid falls away diagonally at both ends of the valley.
 * Carry the two box girders on a common seat. The returns hold back
 * the first metres of fill, right up to the toe of each sloping verge. */
function viaductSeat(track: Track, s: number, inland: 1 | -1, edge: number, outer: number) {
  const p = (lat: number, back: number, h: number) => track.pointAt(s + inland * back, lat).addScaledVector(UP, h);
  const parts: THREE.BufferGeometry[] = [];
  const across = [outer - 3.6, outer - 1.45, outer, edge, edge + 1.45, edge + 3.6];
  const heights = [-0.64, -0.09, -0.04, -0.04, -0.09, -0.64];
  const bottom = -12;
  // Back wall. Its top follows the verge, then turns under the asphalt.
  parts.push(loft(across.map((x, i) => [
    p(x, 0.25, heights[i]), p(x, -0.02, heights[i]),
    p(x, -0.055, heights[i] - 0.035), p(x, -0.055, bottom),
  ]), across));
  for (const side of [-1, 1]) {
    const edgeX = side < 0 ? outer : edge;
    const wing = (back: number) => {
      const point = (out: number, h: number) => p(edgeX + side * out, back, h);
      return [point(3.23, -0.57), point(3.68, -0.58), point(3.72, -0.62), point(3.72, bottom), point(3.23, bottom)];
    };
    const span = [-0.065, 4, 8, 12], rows = span.map(wing);
    parts.push(loft(rows, span), faces([rows[0]]));
  }
  // The two bearing plinths per span sit under the webs of the girder.
  const left = outer + 2.2, right = edge - 2.2;
  const seat = [left, right].map(x => [
    p(x, 0, -3.6), p(x, -1.45, -3.6), p(x, -1.5, -3.65), p(x, -1.5, bottom), p(x, 0, bottom),
  ]);
  parts.push(loft(seat, [left, right]), faces(seat));
  const dir = new THREE.Vector3().subVectors(p(0, 1, 0), p(0, 0, 0)).setY(0).normalize();
  const axis = new THREE.Vector3().crossVectors(dir, UP);
  for (const centre of [0, outer + edge]) for (const side of [-1, 1]) {
    const at = p(centre + side * (edge - 3.8), -0.75, -3.45);
    parts.push(box(at, axis, UP, dir, 1.36, 0.38, 0.88));
  }
  return mergeGeometries(parts);
}

/**
 * Asphalt strips (the slip road, the overpasses' roads) for the merged road mesh: rows of points across, with the
 * marking atlas' u per point, the distance along per row and the lightmap's uv per point. Faces turned up.
 */
function asphalt(rows: { pts: THREE.Vector3[]; u: number[]; v: number; lm: [number, number][]; up?: THREE.Vector3 }[]) {
  const n = rows[0].pts.length, R = rows.length;
  const pos = new Float32Array(n * R * 3), nor = new Float32Array(n * R * 3), uv = new Float32Array(n * R * 2), uv1 = new Float32Array(n * R * 2);
  const road = new Float32Array(n * R * 2);
  rows.forEach((row, r) =>
    row.pts.forEach((p, k) => {
      const o = r * n + k;
      pos.set([p.x, p.y, p.z], o * 3);
      (row.up ?? UP).toArray(nor, o * 3);
      uv.set([row.u[k] / ATLAS_W, row.v], o * 2);
      uv1.set(row.lm[k], o * 2);
      // (metres from the strip's middle, half its width between the skirts: what render/roadMaterial.ts paints by)
      const half = row.pts[1].distanceTo(row.pts[n - 2]) / 2;
      road.set([row.pts[1].distanceTo(p) * (k === 0 ? -1 : 1) - half, half], o * 2);
    }),
  );
  // which winding faces up
  const a = rows[0].pts[0], b = rows[0].pts[1], c = rows[1].pts[0];
  const upward = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).y > 0;
  const idx: number[] = [];
  for (let r = 0; r < R - 1; r++)
    for (let k = 0; k < n - 1; k++) {
      const i0 = r * n + k, i1 = i0 + 1, i2 = i0 + n, i3 = i2 + 1;
      if (upward) idx.push(i0, i1, i2, i1, i3, i2);
      else idx.push(i0, i2, i1, i1, i2, i3);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  g.setAttribute('road', new THREE.BufferAttribute(road, 2));
  g.setIndex(idx);
  return g;
}

/** Instances grouped in chunks along the road (each chunk its own mesh, so the renderer culls the far ones). */
function chunked(geo: THREE.BufferGeometry, mat: THREE.Material, items: { m: THREE.Matrix4; s: number }[], name: string, shadow = false, chunk = 600) {
  const group = new THREE.Group();
  group.name = name;
  const bins = new Map<number, THREE.Matrix4[]>();
  for (const it of items) {
    const k = Math.floor(it.s / chunk);
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k)!.push(it.m);
  }
  for (const list of bins.values()) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, k) => mesh.setMatrixAt(k, m));
    mesh.computeBoundingSphere();
    if (shadow) placementBounds(mesh);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/* Keep each named group and its shared terrain material, with one draw for all visible tiles. */
export function tiles(geo: THREE.BufferGeometry, nx: number, nz: number, _tx: number, _tz: number, mat: THREE.Material, name: string) {
  const group = new THREE.Group();
  group.name = name;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  cullTerrain(mesh, nx, nz);
  group.add(mesh);
  return group;
}

/** A merged geometry with one vertex colour per part. */
function coloured(parts: [THREE.BufferGeometry, string][]) {
  return mergeGeometries(
    parts.map(([g, c]) => {
      const col = new THREE.Color(c);
      const n = g.getAttribute('position').count;
      g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n).fill(0).flatMap(() => [col.r, col.g, col.b]), 3));
      return g;
    }),
  );
}

/** A sign face (and its grey back) as a quad of the sign atlas. */
function signQuad(name: string, center: THREE.Vector3, right: THREE.Vector3, facing: THREE.Vector3, w?: number, h?: number) {
  const s = SIGNS[name], back = SIGNS.back;
  const W = w ?? s.w_m, H = h ?? s.h_m;
  const quad = (rect: typeof s, c: THREE.Vector3, rt: THREE.Vector3) => {
    const u0 = rect.x / SIGN_SIZE, u1 = (rect.x + rect.w) / SIGN_SIZE, v0 = 1 - (rect.y + rect.h) / SIGN_SIZE, v1 = 1 - rect.y / SIGN_SIZE;
    const corners = [
      [-0.5, -0.5, u0, v0], [0.5, -0.5, u1, v0], [0.5, 0.5, u1, v1], [-0.5, 0.5, u0, v1],
    ];
    const pos: number[] = [], uv: number[] = [], nor: number[] = [];
    const n = new THREE.Vector3().crossVectors(rt, UP);
    for (const [x, y, u, v] of corners) {
      pos.push(c.x + rt.x * x * W, c.y + y * H, c.z + rt.z * x * W);
      uv.push(u, v);
      nor.push(n.x, n.y, n.z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  };
  // the front looks along −facing (towards whoever it faces): seen from there, `right` runs left to right
  const front = quad(s, center, right);
  const behind = center.clone().addScaledVector(facing, -0.04);
  const backQuad = quad(back, behind, right.clone().negate());
  return [front, backQuad];
}

// ------------------------------------------------------------------ the scenery

function placeAutobahn(track: Track, terrain: TerrainData, quality: SceneryQuality) {
  const group = new THREE.Group();
  group.name = 'scenery';
  const nightEmissive: THREE.MeshStandardMaterial[] = [];
  const shadows = quality.shadows;
  // the low setting (phones): half-size textures, no fence
  const low = !quality.photoTextures;
  const end = track.count - 1;
  const E = track.width[0] / 2 + SHOULDER;
  /** the opposite carriageway: centre, outer asphalt edge */
  const OPP = -(2 * E + MEDIAN), OUT = -(3 * E + MEDIAN);
  const LM_LAT: [number, number] = [OUT - 0.6, E + 0.6];
  const keepOut: { x: number; z: number; r: number }[] = [];
  /** the slip road: what keeps the trees off it, and the asphalt itself, for what grows right beside it */
  const treesOff = new Set<(typeof keepOut)[number]>(), lane: typeof keepOut = [];
  const lamps: Lamp[] = [];
  const covers: number[] = [];
  const zones = (tag: Parameters<Track['zoneRanges']>[0]) => track.zoneRanges(tag);
  const inRanges = (s: number, ranges: [number, number][], pad = 0) => ranges.some(([a, b]) => s >= a - pad && s <= b + pad);
  /** horizontal frame at s: forward, right, heading */
  const frame = (s: number) => {
    const i = clamp(Math.round(s), 0, end);
    const f = new THREE.Vector3(track.fwd[i * 3], 0, track.fwd[i * 3 + 2]).normalize();
    return { i, f, r: new THREE.Vector3(-f.z, 0, f.x), h: track.heading[i] };
  };
  const at = (s: number, lat: number, h = 0) => {
    const v = track.pointAt(clamp(s, 0, end), lat);
    v.y += h;
    return v;
  };
  const yawQ = (yaw: number) => new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  const one = new THREE.Vector3(1, 1, 1);

  const bridges = zones('bridge'), overpasses = zones('overpass'), villages = zones('village'), forests = zones('forest');
  const junction = zones('interchange')[0] ?? null;
  // the exit: its lane (the hard shoulder, marked off with broad dashes) from e0, the slip road leaves at the gore
  const e0 = junction ? junction[0] + 60 : -1e9;
  const gore = e0 + 240;
  /** no guardrail on the right where the exit lane leads off */
  const railGap: [number, number] = [e0 - 30, gore + 150];
  const inGap = (s: number) => s > railGap[0] && s < railGap[1];

  // ---------------------------------------------------------------- materials
  // the layered look (quality medium and up): the ground, the road's wear and the concrete of render/structureMaterials.ts
  const detail = surfaceDetailOf(quality);
  const mobile = !quality.photoTextures && !quality.surfaceDetail ? lowGround(true) : null;
  const gridMode = mobile ? 'low' : !!detail;
  const steel = detail ? metalMaterial() : new THREE.MeshStandardMaterial({ color: '#a9b0b2', metalness: 0.56, roughness: 0.48, side: THREE.DoubleSide });
  steel.userData.lampBeam = 1;
  const concrete = detail
    ? concreteMaterial('formed', { doubleSide: true, uvScale: 4 })
    : new THREE.MeshStandardMaterial({ map: makeConcreteTexture(false, null), roughness: 0.9, side: THREE.DoubleSide });

  // ---------------------------------------------------------------- the interchange's slip road
  const slip: SlipRow[] = [];
  if (junction) {
    // taper: the asphalt widens to the right over 110 m before the gore
    for (let s = gore - 110; s < gore; s += 2) {
      const { r } = frame(s);
      slip.push({ left: at(s, E), r, w: 8 * smoothstep(0, 1, (s - gore + 110) / 110), v: s - gore + 110, d: s - gore });
    }
    // then it leaves at a shallow angle and bends right (heading falls), climbing with the land
    const c = at(gore, E + 4);
    let hd = track.heading[clamp(gore, 0, end)];
    let turned = 0;
    const path: { c: THREE.Vector3; h: number; d: number }[] = [];
    for (let d = 0; d <= 520; d += 2) {
      path.push({ c: c.clone(), h: hd, d });
      const k = d < 70 ? 1 / 2500 : d < 190 ? lerp(1 / 2500, 1 / 240, (d - 70) / 120) : turned < 1.2 ? 1 / 240 : 0;
      hd -= k * 2;
      turned += k * 2;
      c.x += Math.sin(hd) * 2;
      c.z += Math.cos(hd) * 2;
    }
    // Match the main grade exactly at the gore. Join the climb and the
    // descent with parabolic vertical curves, independent of the survey's
    // coarse triangles. The far end returns to a low fill in the field.
    const y = at(gore, E).y, entry = (y - at(gore - 20, E).y) / 20;
    // Intersections of the three tangents, measured from the gore.
    const sag = 133, crest = 303, climb = 0.049;
    const last = path[path.length - 1];
    const finish = terrain.heightAt(last.c.x, last.c.z) + 1.65;
    const descent = (finish - (y + sag * entry + (crest - sag) * climb)) / (last.d - crest);
    const curve = (x: number, length: number) =>
      x <= -length / 2 ? 0 : x >= length / 2 ? x : (x + length / 2) ** 2 / (2 * length);
    path.forEach(({ c: cc, h, d }) => {
      const r = new THREE.Vector3(-Math.cos(h), 0, Math.sin(h));
      const left = cc.clone().addScaledVector(r, -4);
      left.y = y + entry * d + (climb - entry) * curve(d - sag, 90) + (descent - climb) * curve(d - crest, 160);
      slip.push({ left, r, w: 8, v: 110 + d, d });
    });
    // lamps along its outer edge, delineators on both sides, keep the trees off it
    const others = keepOut.length;
    for (const row of slip) {
      const centre = row.left.clone().addScaledVector(row.r, row.w / 2);
      if (row.d % 10 === 0) keepOut.push({ x: centre.x, z: centre.z, r: 13 });
      lane.push({ x: centre.x, z: centre.z, r: row.w / 2 + 0.1 });
      if (row.d >= 30 && row.d <= 340 && row.d % 40 === 30) {
        // Seat the 62 cm footing on the sloping shoulder, before its break.
        const position = row.left.clone().addScaledVector(row.r, row.w + 0.9).addScaledVector(UP, -0.115);
        lamps.push({ position, color: SODIUM.clone(), s: gore + row.d, aim: centre });
      }
    }
    for (const k of keepOut.slice(others)) treesOff.add(k);
  }
  const slipLeft = (row: SlipRow, u: number) => row.left.clone().addScaledVector(row.r, u);
  const splitWidth = (row: SlipRow) => {
    const s = Math.min(gore + row.d, end);
    return row.left.clone().sub(at(s, E)).dot(track.getRight(s));
  };

  // ---------------------------------------------------------------- lamps
  // the junction is lit from masts in the median, the start and the finish with white LED lamps
  const medianLamp = (s: number, color: THREE.Color) => {
    const i = clamp(Math.round(s), 0, end);
    lamps.push({ position: at(i, -(E + MEDIAN / 2), -0.45), color: color.clone(), s: i });
  };
  if (junction) for (let s = junction[0] - 100; s <= junction[1] + 100; s += 48) medianLamp(s, SODIUM);
  for (let s = track.startS - 80; s <= track.startS + 230; s += 50) medianLamp(s, LED);
  for (let s = track.finishS - 150; s <= Math.min(end - 20, track.finishS + 400); s += 50) medianLamp(s, LED);
  buildLampMeshes(track, lamps, group, nightEmissive);

  // ---------------------------------------------------------------- road
  const mainRows = Math.ceil(end / LM_STEP) + 1;
  const slipRow0 = mainRows;
  const blackRow = slipRow0 + slip.length;
  const lmRows = blackRow + 1;
  const lmY = (row: number) => (row + 0.5) / lmRows;
  const lm = { lat: LM_LAT, step: LM_STEP, rows: lmRows };
  const roadGeos: THREE.BufferGeometry[] = [
    buildAutobahnRoadGeometry(track, ATLAS_W, (i) => (i >= e0 && i < gore ? LAYOUT.exit : LAYOUT.main), lm),
    buildAutobahnRoadGeometry(track, ATLAS_W, () => LAYOUT.main, lm, { center: OPP, mirror: true }),
  ];
  if (slip.length > 1) {
    roadGeos.push(
      asphalt(
        slip.map((row, j) => {
          const us = [-0.6, 0, row.w * 0.25, row.w * 0.5, row.w * 0.75, row.w, row.w + 0.6];
          const pts = us.map((u) => slipLeft(row, u));
          pts[0].y -= 1.4;
          pts[pts.length - 1].y -= 1.4;
          // the right edge line keeps its place while the taper widens (the left one appears once it is 7.4 m)
          const tex = us.map((u) => LAYOUT.slip + clamp(8 - row.w + u, -0.3, 8.3));
          const a = slip[Math.max(j - 1, 0)], b = slip[Math.min(j + 1, slip.length - 1)];
          const up = row.r.clone().cross(b.left.clone().sub(a.left)).normalize();
          return { pts, up, u: tex, v: row.v, lm: us.map((u) => [(u + 0.6) / 9.2, lmY(slipRow0 + j)] as [number, number]) };
        }),
      ),
    );
  }
  const overpassRoads: THREE.BufferGeometry[] = [];

  // ---------------------------------------------------------------- guardrails, posts, delineators
  const railGeos: THREE.BufferGeometry[] = [];
  const uprights: { m: THREE.Matrix4; s: number }[] = [];
  const upright = (s: number, center: THREE.Vector3, yaw: number, width: number, height: number, depth: number) =>
    uprights.push({ s, m: new THREE.Matrix4().compose(center, yawQ(yaw), new THREE.Vector3(width, height, depth)) });
  const barrier = buildGuardrails(track, E, MEDIAN, railGap, !!detail, shadows);
  group.add(barrier.near, barrier.far);

  // Delineators (Leitpfosten, StVO Zeichen 620): short ones on the guardrails, full posts where there is none, every
  // 50 m. Their reflectors face the traffic and return its headlights (`lensMaterial`): on the right of a
  // carriageway one upright rectangle (40 × 180 mm), on the left two round ones (Ø 60 mm) one over the other, white.
  const shortPost = coloured([
    [new THREE.BoxGeometry(0.1, 0.5, 0.12).translate(0, 0.25, 0), '#f2f2ee'],
    [new THREE.BoxGeometry(0.106, 0.22, 0.126).translate(0, 0.36, 0), '#111111'],
    [new THREE.BoxGeometry(0.134, 0.18, 0.09).translate(0, -0.076, 0), '#84898a'],
  ]);
  const tallPost = coloured([[new THREE.BoxGeometry(0.12, 1.25, 0.14).translate(0, 0.62, 0), '#f2f2ee'], [new THREE.BoxGeometry(0.126, 0.25, 0.146).translate(0, 1.08, 0), '#111111']]);
  const delMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  delMat.userData.lampBeam = 1;
  const shortList: { m: THREE.Matrix4; s: number }[] = [], tallList: { m: THREE.Matrix4; s: number }[] = [];
  const lenses = new LensShapes();
  /**
   * a delineator at (s, lat); its reflector faces back down the road (ours) or up it (the opposite traffic's), or
   * along `towards` (the slip road's); `left`: it stands on the left of the traffic it faces
   */
  const delineator = (s: number, lat: number, tall: boolean, left: boolean, theirs = false, base?: THREE.Vector3, towards?: THREE.Vector3) => {
    const { f } = frame(s);
    const pos = base ?? at(s, lat, tall ? -0.45 : 0.78);
    const facing = towards ?? (theirs ? f : f.clone().negate());
    const q = yawQ(Math.atan2(facing.x, facing.z));
    (tall ? tallList : shortList).push({ m: new THREE.Matrix4().compose(pos, q, one), s });
    const rp = pos.clone().addScaledVector(facing, tall ? 0.075 : 0.065);
    rp.y += tall ? 1.08 : 0.36;
    if (left) for (const dy of [-0.045, 0.045]) lenses.disc(rp.clone().setY(rp.y + dy), facing, 0.03, LEIT_WHITE);
    else lenses.rect(rp, facing, 0.04, 0.18, LEIT_WHITE);
  };
  for (let s = 25; s < end; s += 50) {
    if (inGap(s)) delineator(s, E + 1.0, true, false);
    else delineator(s, E - 0.05, false, false);
    delineator(s, -(E - 0.05), false, true);
    delineator(s, -(E + MEDIAN) - 0.05, false, true, true);
    // On the viaduct the earth shoulder gives way to the raised 65 cm
    // kerb. Set the post into it, inboard of both horizontal parapet rails.
    if (inRanges(s, bridges, 2)) delineator(s, 0, true, false, true, at(s, OUT - DECK_LIP + 0.5, 0.06));
    else delineator(s, OUT - 0.9, true, false, true);
  }
  for (const row of slip)
    if (row.d > 40 && row.d % 50 === 0) {
      // facing back along the slip road (its forward is (r.z, 0, −r.x)); u −0.9 is its left
      const back = new THREE.Vector3(-row.r.z, 0, row.r.x);
      for (const u of [-0.9, row.w + 0.9]) {
        // The two carriageways still share a shoulder at the first pair.
        if (u < 0 && splitWidth(row) < 1.45) continue;
        const b = slipLeft(row, u);
        b.y -= 0.45;
        delineator(gore + row.d, 0, true, u < 0, false, b, back);
      }
    }
  group.add(chunked(shortPost, delMat, shortList, 'delineators', false, 2400));
  group.add(chunked(tallPost, delMat, tallList, 'delineators-tall', false, 2400));
  const reflectors = lenses.mesh(lensMaterial(), 'reflectors');
  if (reflectors) group.add(reflectors);

  // anti-glare slats on the median by the junction and the village
  // The lower screen at the exit still rises from the same median rail.
  const glareRanges: [number, number, number][] = villages.map(([a, b]) => [a, b, 1]);
  if (junction) glareRanges.unshift([junction[0] - 300, junction[1] + 150, 0.7]);
  const slatMat = cutout(new THREE.MeshStandardMaterial({ map: makeAntiGlareTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 }));
  const mid = -(E + MEDIAN / 2);
  const slatGeos = glareRanges.map(([a, b, h]) =>
    ribbon(track, a, b, () => [[mid, 0.75], [mid, 0.75 + h]], 4, 1, 1 / h),
  ).filter((g): g is THREE.BufferGeometry => !!g);
  if (slatGeos.length) {
    const slats = new THREE.Mesh(mergeGeometries(slatGeos), slatMat);
    slats.name = 'anti-glare';
    slats.receiveShadow = true;
    group.add(slats);
    for (const [a, b, h] of glareRanges) for (let s = a; s <= b; s += 4) {
      const foot = at(s, mid);
      // From the same buried foot to the top rail in the scaled texture.
      const height = 0.24 + 0.75 + 0.91 * h;
      if (!lamps.some((l) => l.position.distanceToSquared(foot) < 1)) upright(s, foot.addScaledVector(UP, height * 0.5 - 0.24), frame(s).h, 0.068, height, 0.058);
    }
  }

  // ---------------------------------------------------------------- structures
  const concreteGeos: THREE.BufferGeometry[] = [];
  const { surface, rise, land } = junction
    ? roadCuts(track, terrain, E, OUT, gore, slip, bridges)
    : { surface: terrain, rise: () => 0, land: terrain };
  const grassGeos: THREE.BufferGeometry[] = [];
  let slipFill: THREE.Vector3[][] = [];
  if (slip.length > 1) {
    // Keep a thin gravel lip under both asphalt edges. The taper starts
    // on the main shoulder, so let its inside verge grow with the gap.
    // The smooth grade allows a 4 m spacing. Include the join and both ends.
    const samples = slip.filter(({ d }, i) => i % 2 === 0 || d === 0 || i === slip.length - 1);
    const section: THREE.Vector3[] = [];
    for (const inside of [false, true]) {
      const side = inside ? samples.filter(row => row.d >= 0) : samples;
      const rows = side.map(row => {
        const gap = inside ? splitWidth(row) : 0;
        const width = inside ? Math.min(gap + 0.07, 19) : 5;
        const shoulder = Math.min(1.3, width * 0.55);
        const point = (u: number, drop: number) =>
          slipLeft(row, inside ? -u : row.w + u).addScaledVector(UP, -drop);
        const lip = point(-0.05, 0.021), crown = point(shoulder, 0.021 + shoulder * 0.055);
        // Before there is room for two verges, tuck the end under
        // the main lip instead of exposing the steep asphalt sides.
        const drop = lerp(0.022 + width * 0.015, 0.1 + (width - shoulder) / 1.95, smoothstep(0.6, 1.6, width));
        const toe = point(width, drop);
        return inside ? [toe, crown, lip] : [lip, crown, toe];
      });
      if (inside) slipFill = rows;
      section.unshift(...rows[rows.length - 1]);
      const apron = loft(rows, side.map(row => row.v));
      // Share the normal across the two faces of the rounded shoulder.
      const n = apron.getAttribute('normal'), v = new THREE.Vector3(), sum = new THREE.Vector3();
      for (let i = 0; i < rows.length; i++) {
        const a = 2 * i + 1, b = 2 * (i + rows.length);
        sum.fromBufferAttribute(n, a).add(v.fromBufferAttribute(n, b)).normalize();
        const d = side[i].d;
        const blend = inside ? smoothstep(170, 213, d) * smoothstep(280, 242, d) : 0;
        if (blend) {
          // Round the foot into the hillside where it crosses the cut.
          // The buried end of a long section may be well below the join.
          const [foot, top] = rows[i];
          const height = (p: THREE.Vector3) => p.y - rootingPoint(surface.near, p.x, p.z).y;
          const depth = height(top);
          const crossing = clamp(depth / Math.max(0.01, depth - height(foot)), 0, 1);
          v.lerpVectors(top, foot, crossing);
          // Take a full cell either side. A single triangle's slope
          // would put the grid diagonals back into the light.
          const h = (dx: number, dz: number) => rootingPoint(surface.near, v.x + dx, v.z + dz).y;
          const cell = surface.near.cell;
          v.set(h(-cell, 0) - h(cell, 0), 2 * cell, h(0, -cell) - h(0, cell)).normalize();
          const toe = new THREE.Vector3().fromBufferAttribute(n, a - 1).lerp(v, blend).normalize();
          n.setXYZ(a - 1, toe.x, toe.y, toe.z);
          sum.lerp(v, (1 - crossing) * blend).normalize();
        }
        n.setXYZ(a, sum.x, sum.y, sum.z);
        n.setXYZ(b, sum.x, sum.y, sum.z);
      }
      const beyond = Array.from({ length: rows.length * 4 }, (_, i) =>
        (inside ? i >= rows.length * 2 && i % 2 === 1 : i < rows.length * 2 && i % 2 === 0) ? 0 : 4);
      grassGeos.push(bankSurface(apron, terrain.near, gridMode, beyond));
    }
    // Return the same fill into the field at the far end of the modelled slip.
    const last = slip[slip.length - 1], forward = new THREE.Vector3(last.r.z, 0, -last.r.x);
    const endRows = [0, 1, 8].map(d => section.map(p =>
      p.clone().addScaledVector(forward, d - 0.08).addScaledVector(UP, -0.06 * d - Math.max(0, d - 1) / 2)));
    grassGeos.push(bankSurface(loft(endRows, [0, 1, 8]), terrain.near, gridMode));
  }
  const roofs: [number, number][] = [];
  // Chamfer the arrises and carry metre-scaled formwork up each shaft. Scaling a unit box
  // stretched four metres of formwork over a whole valley pier.
  const pier = (c: THREE.Vector3, yaw: number, w: number, d: number, bottom: number, top: number) => {
    const x = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const z = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const ring = (y: number, flare: number) => {
      const a = w / 2 + flare, b = d / 2 + flare, t = Math.min(a, b) * 0.23;
      return [[a, b - t], [a - t, b], [-a + t, b], [-a, b - t], [-a, -b + t], [-a + t, -b], [a - t, -b], [a, -b + t], [a, b - t]]
        .map(([u, v]) => c.clone().setY(y).addScaledVector(x, u).addScaledVector(z, v));
    };
    const g = loft([ring(bottom, 0), ring(top - 0.54, 0), ring(top, 0.15)], [0, top - bottom - 0.54, top - bottom]);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
    concreteGeos.push(g);
  };

  // overpasses: a two-span road bridge across both carriageways at the zone's midpoint (pier in the median),
  // paved slopes in front of the abutments, its road on embankments either side
  for (const [a, b] of overpasses) {
    const m = Math.round((a + b) / 2);
    const { f: A, r: D, h } = frame(m);
    const C = at(m, 0);
    const L0 = E + 9, L1 = OUT - 9, DW = 6;
    const yb = C.y + 5.3, yt = yb + 1.25;
    const P = (l: number, s: number, y: number) => new THREE.Vector3(C.x + D.x * l + A.x * s, y, C.z + D.z * l + A.z * s);
    const gAt = (l: number) => terrain.heightAt(C.x + D.x * l, C.z + D.z * l);
    // Two haunched girders carry the continuous slab. The underside stays at the original
    // clearance. The kerb overhang, drip and tapered webs catch light from below the bridge.
    const deck = [
      [-DW, 0], [-DW, -0.29], [-DW + 0.08, -0.35], [-DW + 0.18, -0.35],
      [-DW + 0.21, -0.32], [-DW + 0.25, -0.35], [-4.38, -0.45],
      [-4.08, -1.17], [-4, -1.25], [-1.45, -1.25], [-1.37, -1.17], [-1.15, -0.5],
      [1.15, -0.5], [1.37, -1.17], [1.45, -1.25], [4, -1.25], [4.08, -1.17],
      [4.38, -0.45], [DW - 0.25, -0.35], [DW - 0.21, -0.32], [DW - 0.18, -0.35],
      [DW - 0.08, -0.35], [DW, -0.29], [DW, 0], [-DW, 0],
    ];
    concreteGeos.push(loft([L1, L0].map((l) => deck.map(([s, dy]) => P(l, s, yt + dy))), [0, L0 - L1]));
    for (const side of [-1, 1]) {
      const coping = [[4.4, 0], [4.4, 0.22], [4.46, 0.3], [6.06, 0.3], [6.14, 0.24], [6.14, -0.11], [6, -0.11]];
      concreteGeos.push(loft([L1 - 0.2, L0 + 0.2].map((l) => coping.map(([s, dy]) => P(l, side * s, yt + dy))), [0, L0 - L1 + 0.4]));
    }
    // Two bearings on the hammerhead. Each column flares into the cross beam.
    const lm0 = -(E + MEDIAN / 2), g0 = C.y - 0.45;
    const cap = [[-5.45, -0.14], [-5.45, -0.5], [-4, -0.94], [4, -0.94], [5.45, -0.5], [5.45, -0.14], [-5.45, -0.14]];
    const ends = [lm0 - 0.66, lm0 + 0.66].map((l) => cap.map(([s, dy]) => P(l, s, yb + dy)));
    concreteGeos.push(loft(ends, [0, 1.32]), faces([ends[0].slice(0, -1), ends[1].slice(0, -1).reverse()]));
    for (const s of [-2.72, 2.72]) {
      railGeos.push(box(P(lm0, s, yb - 0.07), D, UP, A, 0.86, 0.14, 1.16));
    }
    for (const s of [-3.6, 0, 3.6]) pier(P(lm0, s, 0), h, 0.8, 0.8, g0 - 1, yb - 0.86);
    for (const [lEnd, out] of [[L0, 1], [L1, -1]] as const) {
      // abutment wall and the paved slope down to the verge
      const gEnd = Math.min(gAt(lEnd + out * 0.5), g0);
      concreteGeos.push(box(P(lEnd + out * 0.5, 0, (yb + gEnd - 1.5) / 2), D, UP, A, 1.0, yb - gEnd + 1.5, 2 * DW + 1));
      // A seat under the end bearings, and a backwall up to the approach pavement.
      const seat = lEnd - out * 0.48;
      concreteGeos.push(box(P(seat, 0, yb - 0.48), D, UP, A, 1, 0.68, 2 * DW - 0.6));
      concreteGeos.push(box(P(lEnd + out * 0.5, 0, (yb + yt) / 2), D, UP, A, 1, yt - yb, 2 * DW));
      for (const s of [-2.72, 2.72]) railGeos.push(box(P(seat, s, yb - 0.07), D, UP, A, 0.78, 0.14, 1.16));
      const run = 1.5 * (yb - 0.2 - g0);
      const top = yb - 0.2, foot = lEnd - out * run;
      const w = DW + 1;
      const t0 = P(lEnd, -w, top), t1 = P(lEnd, w, top), f0 = P(foot, -w, g0 - 0.2), f1 = P(foot, w, g0 - 0.2), b0 = P(lEnd, -w, g0 - 0.2), b1 = P(lEnd, w, g0 - 0.2);
      concreteGeos.push(faces([[t0, t1, f1, f0], [t0, f0, b0], [t1, b1, f1]]));
      // the road beyond: on an embankment that comes down to the ground over 90 m
      const rows: THREE.Vector3[][] = [], along: number[] = [];
      for (let d = 1; d <= 91; d += 3) {
        const l = lEnd + out * d;
        const g = gAt(l);
        const ytop = lerp(yt, g + 0.3, smoothstep(0, 1, d / 90));
        const sl = 1.5 * Math.max(0, ytop - g) + 0.5;
        rows.push([P(l, -(DW + sl), g - 0.4), P(l, -DW, ytop - 0.03), P(l, DW, ytop - 0.03), P(l, DW + sl, g - 0.4)]);
        along.push(d);
      }
      // In the ground material only the upper face is drawn.
      if (out > 0) rows.forEach((row) => row.reverse());
      grassGeos.push(bankSurface(loft(rows, along), terrain.near, gridMode));
    }
    // the road across: asphalt from embankment to embankment (unlit: the lightmap's black row)
    const roadRows: { pts: THREE.Vector3[]; u: number[]; v: number; lm: [number, number][] }[] = [];
    for (let l = L1 - 91; l <= L0 + 91; l += 3) {
      const d = l > L0 ? l - L0 : l < L1 ? L1 - l : 0;
      const g = gAt(l);
      const ytop = d > 0 ? lerp(yt, g + 0.3, smoothstep(0, 1, d / 90)) : yt;
      const as = [-4.5, -4, -2, 0, 2, 4, 4.5];
      roadRows.push({
        pts: as.map((s) => P(l, s, ytop + (Math.abs(s) > 4.2 ? -0.2 : 0.03))),
        u: as.map((s) => LAYOUT.plain + clamp(s + 4, -0.3, 8.3)),
        v: l,
        lm: as.map(() => [0.5, lmY(blackRow)] as [number, number]),
      });
    }
    overpassRoads.push(asphalt(roadRows));
    // railings on the caps
    for (const side of [-1, 1]) {
      const sa = side * (DW - 0.25);
      for (const hh of [0.55, 1.05]) railGeos.push(box(P((L0 + L1) / 2, sa, yt + 0.3 + hh), D, UP, A, L0 - L1, 0.07, 0.07));
      for (let l = L1 + 1; l < L0; l += 2) upright(m, P(l, sa, yt + 0.82), h, 0.055, 1.05, 0.065);
    }
    // no rain under the deck
    roofs.push([m - DW, m + DW]);
    const parts = 3;
    for (let k = 0; k < parts; k++) {
      const la = lerp(L1, L0, k / parts), lb = lerp(L1, L0, (k + 1) / parts);
      const c0 = P(la, -DW, 0), c1 = P(lb, -DW, 0), c2 = P(lb, DW, 0), c3 = P(la, DW, 0);
      covers.push(c0.x, c0.z, c1.x, c1.z, c2.x, c2.z, c3.x, c3.z, yt + 0.3);
      barrier.barriers?.deck(c0.setY(yt - 0.5), c1.setY(yt - 0.5), c2.setY(yt - 0.5), c3.setY(yt - 0.5));
    }
    for (let l = L1 - 90; l <= L0 + 90; l += 10) keepOut.push({ x: C.x + D.x * l, z: C.z + D.z * l, r: 16 });
  }

  // the viaduct: two box-girder decks with a gap over the median, railings on every edge, wall piers to the valley
  for (const [a, b] of bridges) {
    concreteGeos.push(viaductSeat(track, a - 2, -1, E, OUT), viaductSeat(track, b + 2, 1, E, OUT));
    const decks: [number, number][] = [[-E - DECK_LIP, E + DECK_LIP], [-E - MEDIAN + DECK_LIP, OUT - DECK_LIP]];
    for (const [d0, d1] of decks) {
      const l0 = Math.min(d0, d1), l1 = Math.max(d0, d1);
      const g = ribbon(track, a - 2, b + 2, () => [
        [l0 + 0.65, -0.05], [l0 + 0.65, 0.25], [l0, 0.25], [l0, -0.5], [l0 + 2.4, -0.75], [l0 + 3.4, -3.3],
        [l1 - 3.4, -3.3], [l1 - 2.4, -0.75], [l1, -0.5], [l1, 0.25], [l1 - 0.65, 0.25], [l1 - 0.65, -0.05],
      ]);
      if (g) concreteGeos.push(g);
      for (const lat of [l0 + 0.3, l1 - 0.3]) {
        for (const hh of [0.8, 1.25]) {
          const r = ribbon(track, a, b, () => [[lat - 0.04, hh], [lat - 0.04, hh + 0.074], [lat + 0.04, hh + 0.08], [lat + 0.04, hh]], 8);
          if (r) railGeos.push(r);
        }
        for (let s = a; s <= b; s += 2.5) {
          upright(s, at(s, lat, 0.77), frame(s).h, 0.065, 1.05, 0.055);
        }
      }
      for (let s = a + 35; s < b - 30; s += 45) {
        const c = at(s, (l0 + l1) / 2);
        const ground = terrain.heightAt(c.x, c.z);
        const top = c.y - 3.3;
        if (top - ground < 2.5) continue;
        const yaw = track.heading[Math.round(s)];
        // local x across the road: the pier wall is wide across, thin along
        pier(c, yaw, 4.2, 2, ground - 2, top - 0.9);
        const { f, r } = frame(s);
        concreteGeos.push(box(c.clone().setY(top - 0.45), r, UP, f, l1 - l0 - 6.4, 0.9, 2.6));
      }
    }
  }

  // noise walls along the village (right, behind the verge): aluminium cassettes on steel posts
  const wallGeos: THREE.BufferGeometry[] = [];
  const WALL = E + 2.2;
  for (const [a0, b0] of villages) {
    const a = a0 + 50, b = b0 - 30;
    const hAt = (i: number) => 4.5 * Math.min(1, 0.25 + 0.75 * smoothstep(a, a + 30, i), 0.25 + 0.75 * smoothstep(b, b - 30, i));
    const g = ribbon(track, a, b, (i) => [[WALL, -0.6], [WALL, hAt(i) - 0.45]], 2, 0.25, 1 / 4.5);
    if (g) wallGeos.push(g);
    // Seat the cassettes between the two flanges, with one visible to the traffic.
    for (let i = a; i <= b; i += 4) {
      const h = hAt(i) + 0.18;
      upright(i, at(i, WALL, h / 2 - 0.6), track.heading[i], 0.16, h, 0.14);
    }
  }
  if (wallGeos.length) {
    const wallMat = new THREE.MeshStandardMaterial({ map: makeNoiseWallTexture(), roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide });
    const walls = new THREE.Mesh(mergeGeometries(wallGeos), wallMat);
    walls.name = 'noise-walls';
    walls.castShadow = shadows;
    walls.receiveShadow = true;
    group.add(walls);
  }

  // wildlife fence along the forest (not on phones)
  if (!low && forests.length) {
    const fenceMat = cutout(new THREE.MeshStandardMaterial({ map: makeFenceTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }));
    const fenceGeos: THREE.BufferGeometry[] = [];
    const fencePosts: { m: THREE.Matrix4; s: number }[] = [];
    for (const [a, b] of forests) {
      // Return the last panels towards the guardrail on the approach.
      // Stop on a post before the shoulder falls away under the viaduct.
      const entry = bridges.some(([lo]) => lo === b + 1);
      const exit = bridges.some(([, hi]) => hi === a - 1);
      const lo = exit ? a + 4 : a, hi = entry ? a + Math.floor((b - a) / 4) * 4 : b;
      // Bury the bottom wire and post heel below the graded verge, keeping
      // the top wire at the same height along the straight runs.
      const height = entry || exit ? 1.98 : 1.8;
      const size = new THREE.Vector3(1, (height + 0.15) / 1.95, 1);
      const panel = ribbon(track, lo, hi, (s) => {
        const end = Math.min(entry ? hi - s : Infinity, exit ? s - lo : Infinity);
        const out = lerp(0.95, 6, smoothstep(0, 12, end));
        const drop = clamp(0.29 + (out - 1.45) * 0.24, 0.19, height - 1.35);
        if ((s - lo) % 4 === 0) {
          const p = at(s, E + out, height / 2 + 0.05 - drop);
          fencePosts.push({ m: new THREE.Matrix4().compose(p, yawQ(track.heading[s]), size), s });
        }
        return [[E + out, -drop], [E + out, height - drop]];
      }, 4, 0.5, 1 / height);
      if (panel) fenceGeos.push(panel);
    }
    const fence = new THREE.Mesh(mergeGeometries(fenceGeos), fenceMat);
    fence.name = 'fence';
    group.add(fence);
    group.add(chunked(new THREE.CylinderGeometry(0.06, 0.07, 1.95, 6), new THREE.MeshStandardMaterial({ color: '#4d4136', roughness: 0.9 }), fencePosts, 'fence-posts'));
  }

  // ---------------------------------------------------------------- signs
  const atlas = autobahnSignAtlas();
  const signGeos: THREE.BufferGeometry[] = [];
  const postGeos: THREE.BufferGeometry[] = [];
  /** a sign on posts beside the road; `theirs`: it faces the opposite traffic (we see its back) */
  const groundSign = (name: string, s: number, lat: number, bottom: number, theirs = false) => {
    if (!SIGNS[name]) return;
    const { f, r } = frame(s);
    const facing = theirs ? f.clone() : f.clone().negate();
    const right = theirs ? r.clone().negate() : r.clone();
    const ground = at(s, lat).y - 0.45;
    const { w_m: w, h_m: h } = SIGNS[name];
    const c = at(s, lat);
    c.y = ground + bottom + h / 2;
    signGeos.push(...signQuad(name, c, right, facing));
    const offsets = w < 1.5 ? [0] : [-w * 0.3, w * 0.3];
    for (const o of offsets) {
      const pc = c.clone().addScaledVector(right, o).addScaledVector(facing, -0.08);
      const top = c.y + h / 2 - 0.1;
      pc.y = (ground - 0.3 + top) / 2;
      const height = top - ground + 0.3;
      const pole = new THREE.CylinderGeometry(0.045, 0.05, height, 8, 1, true).translate(pc.x, pc.y, pc.z);
      const uv = pole.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 0.095 / 4, uv.getY(i) * height / 4);
      postGeos.push(pole);
    }
  };
  // gantries: our own model, stretched to span the carriageway between the median and the verge
  const gantries: THREE.Matrix4[] = [];
  const GANTRY_L = -(E + MEDIAN / 2), GANTRY_R = E + 1.6;
  const gantry = (s: number, boards: [string, number][], bottom = 4.7) => {
    const { f, r, h } = frame(s);
    const c = at(s, (GANTRY_L + GANTRY_R) / 2, -0.45);
    gantries.push(new THREE.Matrix4().compose(c, yawQ(h + Math.PI), new THREE.Vector3((GANTRY_R - GANTRY_L) / 19, 1, 1)));
    for (const [name, lat] of boards) {
      if (!SIGNS[name]) continue;
      const bc = at(s, lat).addScaledVector(f, -0.75);
      bc.y += bottom + SIGNS[name].h_m / 2;
      signGeos.push(...signQuad(name, bc, r, f.clone().negate()));
    }
  };
  gantry(track.startS, [['start', 0]], 5.0);
  gantry(track.finishS, [['goal', 0]], 5.0);
  groundSign('limit120', 30, E + 1.4, 1.7);
  groundSign('limit120', 30, -(E + MEDIAN / 2), 1.7);
  groundSign('autobahn', track.startS + 130, E + 1.6, 1.6);
  groundSign('derestrict', track.startS + 260, E + 1.4, 1.7);
  groundSign('derestrict', track.startS + 260, -(E + MEDIAN / 2), 1.7);
  groundSign('dist_a', track.startS + 700, E + 3.0, 1.4);
  groundSign('exit_1000', 900, OUT - 3.0, 1.4, true);
  if (junction) {
    groundSign('exit_2000', e0 - 2000, E + 2.8, 1.5);
    groundSign('exit_1000', e0 - 1000, E + 2.8, 1.5);
    gantry(e0 - 500, [['g1_main', -2.75], ['g1_exit', 3.2]]);
    gantry(e0, [['g2_main', -1.6], ['g2_exit', 6.5]]);
    groundSign('ausfahrt', gore + 30, E + 2.2, 1.0);
    groundSign('dist_b', junction[1] + 400, E + 3.0, 1.4);
    groundSign('exit_2000', junction[1] - 200, OUT - 3.0, 1.4, true);
  }
  for (const [a] of bridges) groundSign('bridge', a - 70, E + 1.8, 1.3);
  if (atlas && signGeos.length) {
    // Retroreflective sheeting (`retroreflect.ts`), the grey backs not: until 12-16 a glow of their own by night
    // (the atlas as emissive map) stood in for the headlights' return.
    const signMat = cutout(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.45, alphaTest: 0.5 }));
    const b = SIGNS.back, at = uv();
    const back = step(b.x / SIGN_SIZE, at.x).mul(step(at.x, (b.x + b.w) / SIGN_SIZE)).mul(step(1 - (b.y + b.h) / SIGN_SIZE, at.y)).mul(step(at.y, 1 - b.y / SIGN_SIZE));
    retroreflective(signMat, 'sheet', back.oneMinus());
    const signs = new THREE.Mesh(mergeGeometries(signGeos), signMat);
    signs.name = 'signs';
    group.add(signs);
  }
  if (postGeos.length) railGeos.push(...postGeos);
  const gantryModel = prop('signGantry');
  if (gantryModel && gantries.length) group.add(placeProp(gantryModel, gantries, { castShadow: shadows, name: 'gantries' }).group);
  else
    for (const m of gantries) {
      // fallback: two legs and a box beam
      const x = new THREE.Vector3(1, 0, 0), z = new THREE.Vector3(0, 0, 1);
      const legs = [-9.5, 9.5].map((u) => box(new THREE.Vector3(u, 3.85, 0), x, UP, z, 0.4, 7.7, 0.4).applyMatrix4(m));
      railGeos.push(...legs, box(new THREE.Vector3(0, 6.6, 0), x, UP, z, 20.3, 1.4, 1.2).applyMatrix4(m));
    }
  // start and finish lines
  {
    const lineGeos = [track.startS, track.finishS].map((s) => {
      const { f, r } = frame(s);
      return box(at(s, 0, 0.025), r, UP, f, 2 * E - 1.2, 0.01, 0.5);
    });
    const lines = new THREE.Mesh(mergeGeometries(lineGeos), new THREE.MeshStandardMaterial({ color: '#efefea', roughness: 0.6 }));
    lines.name = 'start-finish-lines';
    mergedBounds(lines, lineGeos);
    group.add(lines);
  }

  // emergency phones every 2 km on both sides (behind the guardrail, facing the road)
  const phones: THREE.Matrix4[] = [];
  const phoneAt = (s: number, theirs: boolean) => {
    while (inRanges(s, bridges, 40) || inGap(s) || inRanges(s, overpasses, -100)) s += 60;
    if (s < 30 || s > end - 30) return;
    const { h } = frame(s);
    phones.push(new THREE.Matrix4().compose(at(s, theirs ? OUT - 1.4 : E + 1.3, -0.45), yawQ(theirs ? h - Math.PI / 2 : h + Math.PI / 2), one));
  };
  for (let s = track.startS + 500; s < track.finishS; s += 2000) phoneAt(s, false);
  for (let s = track.startS + 1500; s < track.finishS; s += 2000) phoneAt(s, true);
  const phoneModel = prop('emergencyPhone');
  if (phoneModel) group.add(placeProp(phoneModel, phones, { castShadow: shadows, name: 'emergency-phones' }).group);
  else {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.36, 1.5, 0.28).translate(0, 0.75, 0), new THREE.MeshStandardMaterial({ color: '#e8641c', roughness: 0.5 }), phones.length);
    phones.forEach((m, k) => mesh.setMatrixAt(k, m));
    group.add(mesh);
  }

  // ---------------------------------------------------------------- villages
  const glow = (m: THREE.MeshStandardMaterial) => {
    if (!m.emissiveMap) return m;
    const c = m.clone();
    c.emissive.set('#ffd29a');
    c.emissiveIntensity = 1.1;
    nightEmissive.push(c);
    return c;
  };
  const houses: THREE.Matrix4[] = [], farms: THREE.Matrix4[] = [], churches: THREE.Matrix4[] = [];
  const village = (city: { x: number; z: number; rx: number; rz: number; angle: number }, n: number, church: boolean, seed: number) => {
    const r = rng(seed);
    const placed: { x: number; z: number; rad: number }[] = [];
    const ca = Math.cos(city.angle), sa = Math.sin(city.angle);
    const tryPlace = (list: THREE.Matrix4[], rad: number, near: number) => {
      for (let attempt = 0; attempt < 60; attempt++) {
        const t = r() * Math.PI * 2, d = Math.sqrt(r()) * near;
        const lx = Math.cos(t) * d * city.rx, lz = Math.sin(t) * d * city.rz;
        const x = city.x + lx * ca - lz * sa, z = city.z + lx * sa + lz * ca;
        if (terrain.roadDistAt(x, z) < 45 + rad) continue;
        if (placed.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < (o.rad + rad + 6) ** 2)) continue;
        const yaw = city.angle + Math.floor(r() * 4) * (Math.PI / 2) + (r() - 0.5) * 0.25;
        let lo = Infinity, hi = -Infinity;
        for (const [dx, dz] of [[-rad, -rad], [rad, -rad], [rad, rad], [-rad, rad], [0, 0]]) {
          const y = terrain.heightAt(x + dx * 0.7, z + dz * 0.7);
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
        if (hi - lo > 3.5 || (terrain.landform.waterLevel !== null && lo < terrain.landform.waterLevel + 1)) continue;
        list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, lo + 0.05, z), yawQ(yaw), one));
        placed.push({ x, z, rad });
        keepOut.push({ x, z, r: rad + 4 });
        return;
      }
    };
    if (church) tryPlace(churches, 17, 0.35);
    for (let k = 0; k < n; k++) {
      if (r() < 0.3) tryPlace(farms, 9, 0.95);
      else tryPlace(houses, 6.5, 0.9);
    }
  };
  const cities = terrain.landform.cities;
  for (const [a, b] of villages) {
    const mid = at((a + b) / 2, 0);
    const city = [...cities].sort((c1, c2) => Math.hypot(c1.x - mid.x, c1.z - mid.z) - Math.hypot(c2.x - mid.x, c2.z - mid.z))[0];
    if (city && Math.hypot(city.x - mid.x, city.z - mid.z) < 1200) village(city, 30, true, 5);
  }
  if (junction) {
    const mid = at(gore + 200, 0);
    const city = [...cities].sort((c1, c2) => Math.hypot(c1.x - mid.x, c1.z - mid.z) - Math.hypot(c2.x - mid.x, c2.z - mid.z))[0];
    if (city && Math.hypot(city.x - mid.x, city.z - mid.z) < 1200) village(city, 14, false, 6);
  }
  for (const [id, list, name] of [['villageHouse', houses, 'houses'], ['villageFarmhouse', farms, 'farmhouses'], ['villageChurch', churches, 'church']] as const) {
    const model: PropModel | null = prop(id);
    if (model && list.length) group.add(placeProp(model, list, { castShadow: shadows, material: glow, name }).group);
  }

  // ---------------------------------------------------------------- merged meshes
  roadGeos.push(...overpassRoads);
  const layered = layersLoaded();
  const roadTex = makeAutobahnRoadTexture(low ? 0.5 : 1, !layered);
  roadTex.repeat.set(1, 1 / ATLAS_L);
  const asphaltN = layered ? null : makeAsphaltNormal();
  asphaltN?.repeat.set(18, 1 / 2.4);
  const laneCentres = MOTORWAY_LANES.map((u) => -E + u);
  const roadMaterial = layered
    ? (roadSurface({ markings: { atlas: roadTex, scale: [1, 1 / ATLAS_L] }, lanes: laneCentres, roofs }, detail) as unknown as THREE.MeshStandardMaterial)
    : plainPavement({
        map: roadTex,
        normalMap: asphaltN,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.8,
        metalness: 0,
      });
  const road = new THREE.Mesh(mergeGeometries(roadGeos), roadMaterial);
  road.receiveShadow = true;
  road.name = 'road';
  cullRoad(road);
  group.add(road);
  // Same zinc and wetness as the barrier. Loft and box UVs are in 4 m tiles.
  const zinc = (g: THREE.BufferGeometry, scale: number, foot = false) => {
    if (!detail) return g;
    const { position, uv } = g.attributes;
    const tint = new THREE.Uint8BufferAttribute(new Uint8Array(position.count * 4), 4, true);
    const pbr = new THREE.Uint16BufferAttribute(new Uint16Array(position.count * 2), 2, true);
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, uv.getX(i) * scale, uv.getY(i) * scale);
      tint.setXYZW(i, 0.36, 0.39, 0.4, foot ? position.getY(i) + 0.5 : 1);
      pbr.setXY(i, 0.68, 0.46);
    }
    return g.setAttribute('tint', tint).setAttribute('pbr', pbr);
  };
  // Open steel sections carry the parapets, glare screens and acoustic panels.
  const flange = () => new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2);
  const profile = mergeGeometries([
    flange().translate(-0.5, 0, 0), flange().translate(0.5, 0, 0), new THREE.PlaneGeometry(1, 1),
  ]);
  const st = profile.attributes.uv;
  for (let i = 0; i < st.count; i++) st.setX(i, st.getX(i) * 0.09);
  group.add(chunked(zinc(profile, 1, true), steel, uprights, 'bridge-uprights', shadows, 2400));
  const rails = new THREE.Mesh(zinc(mergeGeometries(railGeos), 4), steel);
  rails.name = 'bridge-steel';
  rails.castShadow = shadows;
  rails.receiveShadow = true;
  mergedBounds(rails, railGeos);
  group.add(rails);
  if (concreteGeos.length) {
    const structures = new THREE.Mesh(mergeGeometries(concreteGeos), concrete);
    structures.name = 'structures';
    structures.castShadow = shadows;
    structures.receiveShadow = true;
    mergedBounds(structures, concreteGeos);
    group.add(structures);
  }
  // ---------------------------------------------------------------- terrain
  // (moonlit mown grass read as snow at the mountain roads' brightness: the plain material's 0.72, the layered one's look)
  const abStruct = buildAutobahnStructures(track, nightEmissive, { E, e0, shadows });
  keepOut.push(...abStruct.keepOut, ...turbineClearings(terrain));
  const fields = autobahnFields(track, terrain, E, OUT, keepOut);
  const look: GroundLook = { grass: 'grass', waterLevel: terrain.landform.waterLevel, brightness: 0.8, fields: true };
  const terrainMat = mobile?.near ?? (detail
    ? (groundMaterial(look, detail) as unknown as THREE.MeshStandardMaterial)
    : new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: makeGroundDetail(),
        normalMap: makeGroundNormal(),
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughness: 0.95,
        metalness: 0,
      }));
  if (!detail && !mobile) terrainMat.color.setScalar(0.72);
  const near = fields.dress(gridGeometry(surface.near, surface, true, gridMode), surface.near);
  const verge = autobahnVerges(track, E, OUT, bridges, gore, { grid: surface.near, normals: near.getAttribute('normal') });
  grassGeos.push(bankSurface(verge.geo, terrain.near, gridMode, verge.beyond));
  const banks = new THREE.Mesh(mergeGeometries(grassGeos), terrainMat);
  if (detail) meadow(banks.geometry);
  banks.name = 'embankments';
  banks.receiveShadow = true;
  group.add(banks);
  const limit = (x: number, z: number) => fields.views(x, z) + rise(x, z);
  const nearTiles = tiles(near, terrain.near.nx, terrain.near.nz, 16, 2, terrainMat, 'terrain-near');
  nearTiles.traverse((o) => (o.receiveShadow = true));
  group.add(nearTiles);
  const farMat = mobile?.far ?? (detail
    ? (groundMaterial(look, detail, true) as unknown as THREE.MeshStandardMaterial)
    : terrainMat.clone());
  if (!detail) farMat.normalMap = null;
  farMat.polygonOffset = true;
  farMat.polygonOffsetFactor = 2;
  farMat.polygonOffsetUnits = 4;
  const far = fields.dress(gridGeometry(terrain.far, terrain, false, gridMode), terrain.far);
  group.add(tiles(far, terrain.far.nx, terrain.far.nz, 8, 4, farMat, 'terrain-far'));

  // ---------------------------------------------------------------- the pools under the lamps
  // (`render/lampField.ts`; the verges stay dimmer than the road: a row of LED lamps lit the ground like snow)
  roadMaterial.userData.lampBeam = 1;
  terrainMat.userData.lampBeam = 7 / 17;
  // what their grain returns of a headlamp's skimming light (`render/beamPattern.ts` `beamBackNode`)
  roadMaterial.userData.beamBack = GROUND_BACK.asphalt;
  terrainMat.userData.beamBack = GROUND_BACK.verge;
  // the vehicles' shade (`render/vehicleShade.ts`; not the plain materials of `low`)
  if (detail) for (const m of [roadMaterial, terrainMat]) receiveVehicleShade(m);

  group.add(abStruct.group);

  // ---------------------------------------------------------------- trees, bushes, turbines
  const inForest = (s: number) => inRanges(s, forests);
  // Legacy plants take their roots directly from the height sampler.
  const planting = !quality.vegetation || quality.vegetation.tier === 'legacy'
    ? { ...surface, heightAt: land.heightAt }
    : surface;
  const casters: ShadeCaster[] = [];
  const trees = buildTrees(planting, quality.treeDensity, quality.treeLod, {
    casters,
    vegetation: quality.vegetation,
    style: 'autobahn',
    shadowHalf: quality.shadowHalf,
    clearance: -OUT + 7,
    keep: fields.keep,
    views: limit,
    // the land around is wide and mostly far forest: big chunks (draw calls) where only the far mesh ever shows
    chunk: 480,
    farChunk: 1280,
    extra: (add) => {
      // the forest comes close to the verges (behind the fence on the right, beyond the opposite carriageway)
      const r = rng(99);
      const q = new THREE.Vector3();
      for (let s = 0; s < end; s += 3) {
        const forest = inForest(s);
        const n = (forest ? 1.25 : 0.65) * quality.treeDensity;
        for (const side of [1, -1]) {
          if (side > 0 && (inRanges(s, villages, 30) || (junction && s > junction[0] - 40 && s < junction[1] + 60))) continue;
          if (inRanges(s, bridges, 10)) continue;
          for (let k = 0; k < n + r() - 1; k++) {
            const off = 9 + r() ** 1.35 * 32;
            const lat = side > 0 ? E + off : OUT - off;
            track.pointAt(s + r() * 3, lat, q);
            add(q.x, q.z, (0.36 + 0.69 * r()) * lerp(0.65, 1, smoothstep(9, 28, off)));
          }
        }
      }
    },
  });
  group.add(trees);
  const vergeStart = quality.vegetation?.undergrowth ? 4 : 7;
  const clutter = buildClutter(track, planting, quality.treeDensity * 0.6, () => null, keepOut, {
    accept: (s, lat) => {
      if (inRanges(s, bridges, 10)) return false;
      if (lat < 0) return lat < OUT - 5;
      if (inGap(s) || lat < E + vergeStart) return false;
      return !inRanges(s, forests, 2) || Math.abs(lat - E - 6) > 0.5;
    },
    banks: { edge: E, fill: slipFill, slip, posts: tallList },
    // (quality ultra: blades on the verges and between the carriageways, `nearGrass.ts`)
    turf: quality.vegetation?.blades && detail
      ? sowBanks(banks.geometry, surface.near, terrain.roadDistAt, E + 15.5, [...keepOut.filter((k) => !treesOff.has(k)), ...lane], {
          track, from: E + 3.3, to: E + 8.4, free: (s) => !inRanges(s, bridges, 8) && !inRanges(s, forests, 2) && (s < e0 - 6 || s > gore + 480) })
      : undefined,
    rocks: false,
    wood: inForest,
    vegetation: quality.vegetation,
    style: 'autobahn',
  });
  group.add(clutter);
  const turbines = buildTurbines(terrain, nightEmissive);
  group.add(turbines.group);

  // ---------------------------------------------------------------- traffic
  const lanes = [3.225, 6.975, 10.725];
  const traffic = new AutobahnTraffic(
    track,
    lanes.map((u) => -(E + MEDIAN) - u),
    lanes.map((u) => -E + u),
    // (a German motorway in the evening: a vehicle on every forty metres of the other carriageway)
    { oncoming: detail >= 2 ? 92 : 64, ahead: 24 },
    low ? 500 : 1000,
    { detail, shadows: quality.shadows },
  );
  group.add(traffic.group);

  const contacts = detail >= 2 ? rootShade(group, terrainMat) : undefined;
  const scenery = {
    group,
    lamps,
    roadMaterial,
    nightEmissive,
    terrainMaterial: terrainMat,
    covers: new Float32Array(covers),
    roofs,
    barriers: barrier.barriers,
    shadeScene: shadeScene(land, casters, covers),
    shadeBodies: traffic.near,
  };
  return { scenery, trees, clutter, turbines, abStruct, barrier, traffic, contacts };
}

// Keep both callbacks outside the placement scope. Its helpers share the temporary
// reflector arrays, post matrices, unmerged geometry and graded height grid.
export function buildAutobahnScenery(track: Track, terrain: TerrainData, quality: SceneryQuality): SceneryResult {
  const { scenery, trees, clutter, turbines, abStruct, barrier, traffic, contacts } = placeAutobahn(track, terrain, quality);
  return {
    ...scenery,
    movingLamps: traffic.movingLamps,
    dress: (p) => traffic.dress(p),
    update(time, cameraPos, view) {
      contacts?.(cameraPos);
      vegetationFrame(time, cameraPos);
      updateTreeLods(trees, cameraPos, view);
      updateTreeLods(clutter, cameraPos, view);
      turbines.update(time);
      abStruct.update(time);
      barrier.update(cameraPos);
      traffic.update(time, cameraPos, view);
    },
  };
}
