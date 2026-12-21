import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The pole and swivel are fixed. In their local wind frame +X is downwind.
// The apron and two thresholds see the same breeze with small local gusts.
export function windBearing(heading: number, time: number, phase = 0) {
  return heading + 0.55 + Math.sin(time * 1.3 + phase) * 0.14;
}

/** Paint the hoist at the left of a spare, unlit cell of the airfield atlas. */
export function flagFace(g: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
  const white = '#eadfcd';
  g.fillStyle = white;
  g.fillRect(x, y, width, height);
  g.fillStyle = '#a72e39';
  for (let i = 0; i < 13; i += 2) {
    const a = Math.round(i * height / 13);
    g.fillRect(x, y + a, width, Math.round((i + 1) * height / 13) - a);
  }
  const w = width * 0.4, h = height * (7 / 13);
  g.fillStyle = '#26385b';
  g.fillRect(x, y, w, h);
  g.fillStyle = white;
  for (let row = 0; row < 9; row++) for (let col = 1 + row % 2; col < 12; col += 2) {
    const cx = x + w * col / 12, cy = y + h * (row + 1) / 10;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = height * (i % 2 ? 0.0118 : 0.0308);
      const a = Math.PI * i / 5;
      if (i) g.lineTo(cx + Math.sin(a) * r, cy - Math.cos(a) * r);
      else g.moveTo(cx, cy - r);
    }
    g.fill();
  }
}

// Fold the cloth along strips of constant length. Integrating the tangent
// keeps the free end from stretching as a fold travels down the flag.
const NX = 24, NY = 6, ROW = NX + 1, SIDE = ROW * (NY + 1);
const H = 2.38, STEP = 1.9 * H / NX;
export function flagCloth(u0: number, v0: number, du: number, dv: number) {
  const geometry = new THREE.BufferGeometry();
  const faces: number[] = [], uv = new Float32Array(SIDE * 4);
  for (let i = 0; i <= NY; i++) for (let j = 0; j <= NX; j++) {
    const a = i * ROW + j, b = a + SIDE;
    // Same cloth seen from behind: the canton stays against the pole.
    for (const k of [a, b]) {
      uv[2 * k] = u0 + du * j / NX;
      uv[2 * k + 1] = v0 + dv * (1 - i / NY);
    }
    if (i === NY || j === NX) continue;
    faces.push(a, a + ROW, a + 1, a + 1, a + ROW, a + ROW + 1,
      b, b + 1, b + ROW, b + 1, b + ROW + 1, b + ROW);
  }
  geometry.setIndex(faces);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SIDE * 6), 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(2.23, 0, 0), 3.63);
  foldFlag(geometry, 0);
  return geometry;
}

export function foldFlag(geometry: THREE.BufferGeometry, time: number) {
  const p = geometry.getAttribute('position');
  for (let i = 0; i <= NY; i++) {
    const f = i / NY;
    let x = 0.126, y = H * (0.5 - f), z = 0;
    for (let j = 0; j <= NX; j++) {
      const k = i * ROW + j;
      p.setXYZ(k, x, y, z);
      p.setXYZ(k + SIDE, x, y, z);
      const t = j / NX;
      const wave = t * 10 - time * 5 - f * 1.25;
      const yaw = (0.29 + 0.28 * t) * Math.sin(wave) + 0.19 * t * Math.cos(wave * 2.2 + 3 * f);
      const pitch = -0.084 + 0.11 * Math.sin(wave * 0.76) + 0.088 * t * Math.cos(2.13 * wave);
      const length = STEP * Math.cos(pitch);
      x += length * Math.cos(yaw);
      y += STEP * Math.sin(pitch);
      z += length * Math.sin(yaw);
    }
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
}

/** One open sleeve on three lines. Adjacent bands share a ring, including
 * the droop of the centreline. Use one geometry for both swivels. */
export function windSleeve() {
  const parts: THREE.BufferGeometry[] = [];
  function piece(g: THREE.BufferGeometry, tint: string) {
    g.deleteAttribute('uv');
    const color = new THREE.Color(tint), n = g.attributes.position.count;
    const data = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) color.toArray(data, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(data, 3));
    parts.push(g);
  }
  const sections = 20, hoop = 0.56, lead = 0.65, band = 0.81;
  for (let i = 0; i < 5; i++) {
    const g = new THREE.CylinderGeometry(1, 1, band, sections, 3, true);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const t = (i + 1 - Math.floor(j / (sections + 1)) / 3) / 5;
      const y = p.getX(j), z = p.getZ(j);
      const r = hoop - t * 0.365;
      p.setXYZ(j, lead + t * 5 * band, -0.46 * t * t - y * r, z * r);
    }
    g.computeVertexNormals();
    // The same vertex colour is visible inside the open mouth.
    const inner = g.clone(), indices = inner.index!;
    for (let j = 0; j < indices.count; j += 3) {
      const a = indices.getX(j);
      indices.setX(j, indices.getX(j + 1));
      indices.setX(j + 1, a);
    }
    inner.computeVertexNormals();
    const fabric = i % 2 ? '#e1daca' : '#dc4815';
    piece(g, fabric);
    piece(inner, fabric);
  }
  piece(new THREE.TorusGeometry(hoop, 0.025, 6, sections).rotateY(Math.PI / 2).translate(lead, 0, 0), '#b3b6b2');
  for (let i = 0; i < 3; i++) {
    const a = 2 * Math.PI * i / 3;
    const end = new THREE.Vector3(lead, hoop * Math.cos(a), hoop * Math.sin(a));
    const cable = new THREE.CylinderGeometry(0.014, 0.014, end.length(), 5);
    cable.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, end.clone().normalize()));
    piece(cable.translate(end.x / 2, end.y / 2, end.z / 2), '#858987');
  }
  return mergeGeometries(parts)!;
}
