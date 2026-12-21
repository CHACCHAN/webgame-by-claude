import { BarrierSurvey } from './barrierReflection';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import { clamp, smoothstep } from '../util/math';
import { Shape } from './roadside';
import { metalMaterial } from './structureMaterials';
import { retroreflective } from './retroreflect';

export interface AutobahnStructuresResult {
  group: THREE.Group;
  keepOut: { x: number; z: number; r: number }[];
  update(time: number): void;
}

// One bay, local +x towards the traffic and y vertical. The lips turn back towards the open steel
// section. Keep the same two bright folds at a distance, where a bolt is a small fraction of a pixel.
function barrierBay(close: boolean) {
  const shape = new Shape('metal').use('bare');
  const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const fold: [number, number][] = close ? [
    [0.093, 0.536], [0.106, 0.502], [0.121, 0.5], [0.168, 0.544], [0.175, 0.558],
    [0.172, 0.575], [0.108, 0.636], [0.108, 0.664], [0.172, 0.725], [0.175, 0.742],
    [0.168, 0.756], [0.121, 0.8], [0.106, 0.798], [0.093, 0.764],
  ] : [[0.12, 0.5], [0.17, 0.56], [0.11, 0.65], [0.17, 0.74], [0.12, 0.8]];
  let along = 0.5;
  for (let k = 1; k < fold.length; k++) {
    const [x, y] = fold[k - 1], [u, v] = fold[k];
    shape.quad(p(x, y, 4), p(x, y, 0), p(u, v, 0), p(u, v, 4), 0, along);
    along += Math.hypot(u - x, v - y);
  }
  const beam = shape.count;
  // The post and its bracket. An open channel reads from both carriageways, even at grazing angles.
  const web = (x: number, z: number, u: number, v: number, lo: number, hi: number) =>
    shape.quad(p(x, lo, z), p(u, lo, v), p(u, hi, v), p(x, hi, z), 0, lo);
  web(0.052, 0.053, 0.052, -0.053, -0.18, 0.772);
  if (close) {
    for (const side of [-1, 1]) {
      const z = side * 0.053;
      web(0.052, z, -0.065, z, -0.18, 0.772);
      web(-0.065, z, -0.065, z * 0.67, -0.18, 0.772);
      web(0.052, z, 0.108, z, 0.56, 0.74);
    }
    shape.quad(p(0.052, 0.74, -0.053), p(0.052, 0.74, 0.053), p(0.108, 0.74, 0.053), p(0.108, 0.74, -0.053));
    // The stepped end of the overlapping sheet and three shallow pressed fastener heads.
    shape.use('grating');
    for (let k = 2; k < fold.length - 1; k++) {
      const [x, y] = fold[k - 1], [u, v] = fold[k];
      shape.quad(p(x + 0.004, y, 0.096), p(x, y, 0.084), p(u, v, 0.084), p(u + 0.004, v, 0.096), 0, y);
    }
    for (const [x, y, z] of [[0.108, 0.65, 0], [0.174, 0.558, 0.049], [0.174, 0.742, 0.049]]) {
      const c = shape.vertex(p(x + 0.012, y, z), p(1, 0, 0), z, y);
      for (let k = 0; k < 6; k++) {
        const dy = Math.cos(k * Math.PI / 3), dz = Math.sin(k * Math.PI / 3);
        shape.vertex(p(x - 0.002, y + 0.019 * dy, z + 0.019 * dz), p(1, dy, dz).normalize(), z + 0.019 * dz, y + 0.019 * dy);
        shape.idx.push(c, c + k + 1, c + (k + 1) % 6 + 1);
      }
    }
  } else web(-0.065, 0, 0.052, 0, -0.18, 0.772);

  const g = shape.geometry()!;
  const { position, tint, pbr } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    tint.setW(i, clamp(position.getY(i), 0, 1));
    if (i < beam) {
      // Dull zinc on the exposed faces, a darker trough where spray hangs in the fold.
      const t = smoothstep(0.105, 0.17, position.getX(i));
      tint.setXYZ(i, 0.37 + t * 0.2, 0.4 + t * 0.19, 0.41 + t * 0.18);
      pbr.setXY(i, 0.59, 0.5 - t * 0.1);
    }
  }
  return g;
}

/**
 * Three lines of 4 m bays, clipped exactly at the exit. Only refresh the two instance buffers every
 * 32 m. Each bay keeps its slot while in view (the renderer remembers the last frame's matrices
 * for motion vectors). No per-chunk shaders or full-course shadow pass for the posts.
 */
export function buildGuardrails(track: Track, edge: number, median: number, gap: [number, number], detail: boolean, shadows: boolean) {
  const end = track.count - 1, rows = Math.ceil(end / 4);
  const stride = 3 * 16; // three matrices per station
  const matrices = new Float32Array(rows * stride);
  const x = new THREE.Vector3(), z = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), matrix = new THREE.Matrix4();
  const span = (slot: number, a: number, b: number, lat: number) => {
    track.pointAt(a, lat, p);
    track.pointAt(b, lat, z).sub(p).multiplyScalar(0.25);
    x.crossVectors(up, z).normalize();
    // The chord includes the grade. Keep the driven posts plumb.
    matrix.makeBasis(x, up, z).setPosition(p).toArray(matrices, slot * 16);
  };
  for (let i = 0; i < rows; i++) {
    const a = i * 4, b = Math.min(a + 4, end);
    span(i * 3, b, a, -edge);
    span(i * 3 + 1, a, b, -edge - median);
    if (a < gap[0]) span(i * 3 + 2, a, Math.min(b, gap[0]), edge);
    else if (b > gap[1]) span(i * 3 + 2, Math.max(a, gap[1]), b, edge);
  }
  const steel = detail ? metalMaterial('motorway') : new THREE.MeshStandardMaterial({ color: '#bec4c6', metalness: 0.55, roughness: 0.46, side: THREE.DoubleSide });
  steel.userData.lampBeam = 1;
  const level = (radius: number, close: boolean) => {
    const mesh = new THREE.InstancedMesh(barrierBay(close && detail), steel, radius * 2 * 3);
    mesh.name = close ? 'guardrails' : 'guardrails-far';
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = close && shadows;
    return mesh;
  };
  const inner = 40, outer = 352; // rows either side, 160 m and 1408 m
  const near = level(inner, true), far = level(outer, false);
  let last = -1, hint = -1;
  function update(eye: THREE.Vector3) {
    const at = track.project(eye.x, eye.y, eye.z, hint);
    hint = at.index;
    const centre = Math.round(at.s / 32) * 8;
    if (centre === last) return;
    last = centre;
    const copy = (mesh: THREE.InstancedMesh, a: number, b: number) => {
      const dst = mesh.instanceMatrix.array;
      const stop = Math.min(rows, b);
      for (let s = Math.max(0, a); s < stop;) {
        const offset = (s * stride) % dst.length;
        const n = Math.min(stop - s, (dst.length - offset) / stride);
        dst.set(matrices.subarray(stride * s, stride * (s + n)), offset);
        s += n;
      }
    };
    near.instanceMatrix.array.fill(0);
    far.instanceMatrix.array.fill(0);
    copy(near, centre - inner, centre + inner);
    copy(far, centre - outer, centre - inner);
    copy(far, centre + inner, centre + outer);
    near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
  }
  update(track.pointAt(track.startS));
  const barriers = detail ? new BarrierSurvey() : undefined;
  const face = (side: number) => (s: number) => {
    track.pointAt(s, (edge + 0.14) * side, p);
    return new THREE.Vector4(p.x, p.y + 0.5, p.z, 0.3);
  };
  barriers?.run(0, end, 0.38, face(-1));
  barriers?.run(0, Math.min(end, gap[0]), 0.38, face(1));
  barriers?.run(Math.max(0, gap[1]), end, 0.38, face(1));
  return { near, far, update, barriers };
}

type Rect = [number, number, number, number];
const RECTS = {
  barke3: [0, 0, 128, 512] as Rect,
  barke2: [128, 0, 128, 512] as Rect,
  barke1: [256, 0, 128, 512] as Rect,
};

/**
 * Ankündigungsbaken (StVO Zeichen 450-52 / -51 / -50): white with three, two, one blue slanted bars, no figures;
 * retroreflective sheeting (`retroreflect.ts`: until 12-16 a grey glow by night stood in for the headlights' return)
 */
function buildBakenAtlas() {
  const S = 1024;
  const col = document.createElement('canvas');
  col.width = col.height = S;
  const g = col.getContext('2d')!;
  g.fillStyle = '#14171c';
  g.fillRect(0, 0, S, S);
  const drawBake = (rect: Rect, stripes: number) => {
    const [x, y, w, h] = rect;
    g.fillStyle = '#f2f4f7';
    g.fillRect(x, y, w, h);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = '#0e4898';
    const band = h / 7;
    for (let k = 0; k < stripes; k++) {
      const y0 = y + h - band * (1.2 + k * 2);
      g.beginPath();
      g.moveTo(x, y0 + band * 0.9);
      g.lineTo(x + w, y0 - band * 0.9);
      g.lineTo(x + w, y0 + band * 0.1);
      g.lineTo(x, y0 + band * 1.9);
      g.closePath();
      g.fill();
    }
    g.restore();
  };
  drawBake(RECTS.barke3, 3);
  drawBake(RECTS.barke2, 2);
  drawBake(RECTS.barke1, 1);
  const t = new THREE.CanvasTexture(col);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return { map: t };
}

function toNonIndexedColored(raw: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
  }
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function makeSignQuad(w: number, h: number, rect: Rect): THREE.BufferGeometry {
  const S = 1024;
  const [rx, ry, rw, rh] = rect;
  const u0 = rx / S, u1 = (rx + rw) / S;
  const v1 = 1 - ry / S, v0 = 1 - (ry + rh) / S;
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  const ni = g.toNonIndexed();
  if (!ni.getAttribute('normal')) ni.computeVertexNormals();
  return ni;
}

/**
 * What the motorway has beyond `autobahnScenery.ts`: the floodlights on the start and finish gantries and the exit's
 * countdown posts (Ankündigungsbaken). Realism first (owner 12-03): taken out after the strict check of that day were
 * the service area with no slip roads, three traffic-control gantries standing in the forest with invented messages,
 * the cable-stayed pylons on the girder viaduct, its lit parapet markers and second name board, the overpasses'
 * "4.5 m" boards, glowing bars and lamp posts on the crossing road's centre line, a lit TV tower in the valley
 * village and four power pylons with no wires.
 */
export function buildAutobahnStructures(
  track: Track,
  nightEmissive: THREE.MeshStandardMaterial[],
  opts: { E: number; e0: number; shadows: boolean },
): AutobahnStructuresResult {
  const group = new THREE.Group();
  group.name = 'autobahn-structures';
  const keepOut: { x: number; z: number; r: number }[] = [];
  const { E, e0, shadows } = opts;
  const end = track.count - 1;
  const atlas = buildBakenAtlas();

  const metal: THREE.BufferGeometry[] = [];
  const litCool: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];

  const putW = (bucket: THREE.BufferGeometry[], raw: THREE.BufferGeometry, col: THREE.ColorRepresentation, x: number, y: number, z: number, yaw = 0) => {
    const g = toNonIndexedColored(raw, col);
    if (yaw !== 0) g.rotateY(yaw);
    g.translate(x, y, z);
    bucket.push(g);
  };
  const putT = (bucket: THREE.BufferGeometry[], raw: THREE.BufferGeometry, col: THREE.ColorRepresentation, s: number, lat: number, h: number, extraYaw = 0) => {
    const sc = clamp(s, 0, end);
    const p = track.pointAt(sc, lat, new THREE.Vector3());
    putW(bucket, raw, col, p.x, p.y + h, p.z, track.headingAt(sc) + extraYaw);
  };
  const putSignT = (w: number, h: number, rect: Rect, s: number, lat: number, yOff: number) => {
    const sc = clamp(s, 0, end);
    const p = track.pointAt(sc, lat, new THREE.Vector3());
    const g = makeSignQuad(w, h, rect);
    g.rotateY(track.headingAt(sc) + Math.PI);
    g.translate(p.x, p.y + yOff, p.z);
    signs.push(g);
  };

  // the floodlights on the start and finish gantries (the start lights and the tricolour sub-banners went on 12-03)
  for (const s of [track.startS, track.finishS]) {
    for (const lx of [-4.2, 4.2]) putT(litCool, new THREE.BoxGeometry(0.9, 0.12, 0.32), '#eef6ff', s - 0.88, lx, 5.15);
  }

  // the exit's countdown posts 300, 200 and 100 m before it, on the right
  if (e0 > 400 && e0 < end - 200) {
    for (const [dist, rect] of [[300, RECTS.barke3], [200, RECTS.barke2], [100, RECTS.barke1]] as const) {
      const s = e0 - dist;
      const lat = E + 1.95;
      // Drive through the sloping verge. The rear clamps carry the plate at its existing height.
      putT(metal, new THREE.CylinderGeometry(0.031, 0.036, 3, 8), '#9da4ad', s + 0.08, lat, 0.92);
      for (const h of [0.85, 2.34]) putT(metal, new THREE.BoxGeometry(0.38, 0.055, 0.046), '#818c95', s + 0.05, lat, h);
      putT(metal, new THREE.BoxGeometry(0.52, 2.0, 0.06), '#c8ccd2', s, lat, 1.6);
      putSignT(0.49, 1.96, rect, s - 0.04, lat, 1.6);
    }
  }

  const addMerged = (list: THREE.BufferGeometry[], mat: THREE.MeshStandardMaterial, name: string, castShadow = false) => {
    if (!list.length) return;
    const geo = mergeGeometries(list, false);
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = castShadow && shadows;
    m.receiveShadow = true;
    group.add(m);
  };
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.7 });
  const coolMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#d0ecff', emissiveIntensity: 2.4, roughness: 0.3 });
  const signMat = retroreflective(new THREE.MeshStandardMaterial({ map: atlas.map, roughness: 0.4, metalness: 0.05 }), 'sheet');
  metalMat.userData.lampBeam = 1;
  nightEmissive.push(coolMat);
  addMerged(metal, metalMat, 'autobahn-structures-metal', true);
  addMerged(litCool, coolMat, 'autobahn-structures-cool', false);
  addMerged(signs, signMat, 'autobahn-structures-signs', false);

  return {
    group,
    keepOut,
    update() {
      /* static */
    },
  };
}
