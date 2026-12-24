import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Loop, abs, atan, cameraPosition, ceil, dot, float, fract, int, min, mix,
  modelWorldMatrixInverse, positionGeometry, positionLocal, positionWorld, sin, smoothstep, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { lightTransmission } from './atmosphere';
import { plainValue } from './ownRefresh';

export interface FlameState {
  ab: number;
  mil: number;
  time: number;
}

// All lengths in nozzle radii. The front cap sits on the lip. +Z points
// towards the nose of the aircraft, the exhaust runs along -Z.
const TAIL = 9;
const LIP = 0.8;
const WIDTH = 1.18;
const RESIDUAL = 1.08;

const state = (o: THREE.Object3D | null) => o?.userData.flame as FlameState | undefined;
// The same nodes serve both engines, all aircraft and every showing of them.
const power = plainValue(uniform(0)).onObjectUpdate(({ object }) => state(object)?.ab ?? 0);
const dry = plainValue(uniform(0)).onObjectUpdate(({ object }) => state(object)?.mil ?? 0);
const time = plainValue(uniform(0)).onObjectUpdate(({ object }) => state(object)?.time ?? 0);

// At military power only the pipe and its immediate vicinity glow.
// Collapse the proxy entirely for parked or stopped engines.
const hot = power.greaterThan(0.001);
const reach = hot.select(float(TAIL), float(RESIDUAL));
const extent = Fn(() => {
  const p = positionGeometry;
  const running = vec3(p.xy, p.z.mul(reach).div(TAIL));
  return power.add(dry).greaterThan(0.001).select(running, vec3(0));
})();

/**
 * Integrate emission over the part of the view ray inside the jet. Drawing
 * light on the two walls left a dark hole directly behind each engine.
 * The closed frustum only supplies the entry point, drawn exactly once.
 */
const emission = Fn(() => {
  const colour = vec3(0).toVar();
  const eye = varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz).setInterpolation('flat', 'either');
  If(power.add(dry).greaterThan(0.001), () => {
    const p = positionLocal.toVar();
    const d = p.sub(eye).normalize().toVar();
    const a = dot(d.xy, d.xy).max(1e-7).toVar();
    const b = dot(p.xy, d.xy).toVar();
    // At the entry radius for upstream rays, at full width for
    // downstream rays. Both are conservative over the rest of the ray.
    const width = d.z.greaterThan(0).select(p.z.div(reach).mul(LIP - WIDTH).add(LIP), float(WIDTH));
    const c = width.mul(width).sub(dot(p.xy, p.xy)).max(0);
    const wall = b.mul(b).add(a.mul(c)).sqrt().sub(b).div(a);
    const cap = d.z.greaterThan(0).select(p.z.negate(), p.z.add(reach)).div(abs(d.z).max(1e-6));
    // Long axial views need more samples to resolve successive shocks.
    const path = min(wall, cap).clamp(0, TAIL + 1).toVar();
    // Anchor the samples at the end nearest the lip. A changing sample
    // count must not redistribute the samples over the whole ray.
    const ahead = d.z.greaterThan(0);
    const step = abs(d.z).mul(0.102).add(0.235).toVar();
    const taps = int(ceil(path.div(step))).toVar();
    const dt = ahead.select(d.negate(), d).mul(step).toVar();
    const q = ahead.select(p.add(d.mul(path)), p).add(dt.mul(0.5)).toVar();
    // Direct view into the pipe. It is hottest under power even when
    // the exhaust outside is almost transparent.
    const slope = d.xy.div(d.z.max(0.001)).toVar();
    const at = p.xy.sub(slope.mul(p.z)).toVar();
    const lip = at.length().toVar();
    const mouth = smoothstep(0.69, 0.765, lip).oneMinus().mul(smoothstep(0, 0.3, d.z));
    // See the flame holder behind the throat, then only the hot liner as
    // the camera moves to the side. Both are clipped by the exit plane.
    const plane = at.add(slope.mul(1.34)).toVar();
    const rf = plane.length().toVar();
    const bars = sin(atan(plane.y, plane.x.add(0.00001)).mul(16)).mul(0.14).add(0.86);
    const ribs = sin(rf.mul(39)).mul(0.12).add(0.51).mul(bars);
    const centre = smoothstep(0.06, 0.23, rf);
    const plate = smoothstep(0.54, 0.7, rf).oneMinus().mul(centre).toVar();
    const pilot = vec3(1, 0.215, 0.022).mul(ribs.mul(plate).add(0.038).mul(dry.mul(dry)));
    const lit = vec3(1, 0.46, 0.15).mul(bars.mul(plate).mul(3.45).add(0.41).mul(power));
    colour.assign(pilot.add(lit).mul(mouth));

    const fuel = vec3(0).toVar();
    Loop({ start: int(0), end: taps, type: 'int', condition: '<' }, ({ i }) => {
      const z = q.z.negate().toVar();
      const s = z.div(TAIL).clamp().toVar();
      // Small eddies convect downstream. The compression pattern stays
      // anchored to the lip, tightening and losing contrast as the gas cools.
      const turn = sin(vec2(3.7, 5.1).mul(z).sub(time.mul(vec2(22, 31)))).toVar();
      const shear = sin(q.yx.mul(8.4).add(z.mul(vec2(9.6, 7))).sub(time.mul(vec2(36, 41))));
      const drift = turn.mul(0.083).add(shear.mul(0.054)).mul(s.add(0.1));
      const r = q.xy.add(drift).length().toVar();
      const cell = fract(z.mul(float(0.434).add(z.mul(0.017))).add(turn.x.mul(0.018)));
      const cone = abs(cell.sub(0.5)).mul(2).toVar();
      const radius = mix(0.37, 0.6, cone).add(s.mul(0.06)).toVar();
      const spread = s.mul(0.23).add(0.09).toVar();
      const core = smoothstep(radius.sub(spread), radius.add(spread), r).oneMinus().toVar();
      const shock = smoothstep(0.015, spread.add(0.125), abs(r.sub(cone.mul(0.47)))).oneMinus();
      const heat = s.oneMinus().mul(s.oneMinus()).toVar();
      const heart = core.mul(heat).mul(shock.mul(1.64).add(0.39)).mul(s.mul(-0.44).add(1));
      const fringe = smoothstep(0.25, 0.56, r).mul(smoothstep(0.55, s.mul(0.22).add(0.69), r).oneMinus()).mul(heat);
      const near = smoothstep(0.31, 0.67, r).oneMinus().mul(smoothstep(0, RESIDUAL, z).oneMinus());
      fuel.addAssign(vec3(heart, fringe, near).mul(path.sub(float(i).mul(step)).min(step)));
      q.addAssign(dt);
    });
    const flame = vec3(1.77, 0.98, 0.48).mul(fuel.x).add(vec3(0.205, 0.20, 0.57).mul(fuel.y));
    colour.addAssign(flame.mul(power).add(vec3(1, 0.31, 0.074).mul(fuel.z).mul(dry.mul(dry)).mul(0.085)));
  });
  return vec4(colour.mul(lightTransmission(positionWorld)), 1);
})();

export function jetPlume(pos: THREE.Vector3, radius: number, flame: FlameState) {
  const material = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  material.colorNode = emission;
  material.positionNode = extent;
  const body = new THREE.CylinderGeometry(LIP, WIDTH, TAIL, 20, 1, false)
    .rotateX(Math.PI / 2).translate(0, 0, -TAIL / 2);
  const mesh = new THREE.Mesh(body, material);
  mesh.position.copy(pos);
  mesh.scale.setScalar(radius);
  mesh.renderOrder = 5;
  mesh.userData.flame = flame;
  return mesh;
}
