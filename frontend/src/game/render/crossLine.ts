// The white lines across a pass road at its start and its finish, where the road has its plain material (the full one paints them itself, `RoadLook.across`): paint on the road, laid over its bank, lit as the road's other lines are and worn off where the
// wheels run. Until 12-26 it was a glowing plate, and turned by the road's bearing to the wrong side: at a finish that does not run due south it lay slanting over
// the middle of the road.
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { mix, mx_noise_float, positionWorld, smoothstep, uv, vec3 } from 'three/tsl';
import type { Track } from '../track/Track';
import { SHOULDER } from '../track/roadGeometry';
import { beamBackPerPixel, lineBack } from './beamPattern';

const STEPS = 14, HALF = 0.2, LIFT = 0.022;

export function crossLines(track: Track, places: readonly number[]): THREE.Mesh {
  const pos: number[] = [], nor: number[] = [], at: number[] = [], index: number[] = [], p = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3(), along = new THREE.Vector3(), right = new THREE.Vector3();
  for (const s of places) {
    const w = track.width[Math.round(s)] / 2 + SHOULDER, o = pos.length / 3;
    track.pointAt(s + 1, 0, q), track.pointAt(s, 0, p), along.subVectors(q, p), track.pointAt(s, 1, q), right.subVectors(q, p);
    n.crossVectors(along, right).normalize();
    if (n.y < 0) n.negate();
    for (let i = 0; i <= STEPS; i++) for (const d of [-HALF, HALF]) {
      const u = -w + (2 * w * i) / STEPS;
      track.pointAt(s + d, u, p);
      pos.push(p.x, p.y + LIFT, p.z), nor.push(n.x, n.y, n.z), at.push(u, d);
    }
    // (the road's right turns its winding round: whichever way it is, the face looks up)
    const up = new THREE.Vector3().crossVectors(new THREE.Vector3().fromArray(pos, 3 * (o + 1)).sub(p.fromArray(pos, 3 * o)), new THREE.Vector3().fromArray(pos, 3 * (o + 2)).sub(p)).y > 0;
    for (let i = 0; i < STEPS; i++) {
      const a = o + 2 * i;
      if (up) index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      else index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)), g.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2)), g.setIndex(index);
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.62 });
  // (two wheels to a lane, 1.5 m apart; the paint breaks off in flakes there)
  const u = uv().x.abs(), run = smoothstep(0.1, 0.55, u.sub(1.05).abs().min(u.sub(2.55).abs())).oneMinus(), flakes = mx_noise_float(positionWorld.mul(7)).mul(0.6).add(mx_noise_float(positionWorld.mul(31)).mul(0.4));
  const worn = smoothstep(0.24, 0.5, flakes.add(run.mul(0.34)));
  m.colorNode = mix(vec3(0.6, 0.6, 0.57).mul(flakes.mul(0.12).add(1)), vec3(0.075, 0.074, 0.073), worn.mul(0.85));
  beamBackPerPixel(m, lineBack.mul(worn.mul(0.7).oneMinus()));
  m.userData.lampBeam = 1;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'start-finish-lines', mesh.receiveShadow = true;
  return mesh;
}
