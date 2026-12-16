import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import { clamp } from '../util/math';
import { retroreflective } from './retroreflect';

export interface AutobahnStructuresResult {
  group: THREE.Group;
  keepOut: { x: number; z: number; r: number }[];
  update(time: number): void;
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
      putT(metal, new THREE.BoxGeometry(0.06, 0.6, 0.06), '#9da4ad', s, lat, 0.3);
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
