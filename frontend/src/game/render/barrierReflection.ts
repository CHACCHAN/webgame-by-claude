import * as THREE from 'three';
import { If, Loop, cross, dot, float, int, max, mix, renderGroup, smoothstep, uniform, uniformArray, vec3 } from 'three/tsl';
import { LAMP_DECAY, LAMP_LIGHT_DROP, LAMP_REACH, lampCut, type LampField } from './lampField';
import { smoothstep as smooth } from '../util/math';
import type { Float, Vec3, Vec4 } from './tslNoise';

/**
 * A thin guardrail falls between the cells of a landscape height field. Keep
 * short chords of the actual run at build time, including its breaks, crossfall
 * and both ends' heights. The ground below the beam remains visible in glass.
 * The endpoints are fixed in world space even while the car turns or slides.
 */
export const BARRIER_COUNT = 10;
const REACH = 29;
const STRIDE = 4;
const VERTICAL = new THREE.Vector4(0, 1, 0, 0);
const entries = Array.from({ length: BARRIER_COUNT * STRIDE }, () => new THREE.Vector4());
const data = uniformArray(entries).setGroup(renderGroup);
const count = uniform(0, 'int');

interface Panel {
  a: THREE.Vector4;
  b: THREE.Vector4;
  axis: THREE.Vector4;
  centre: THREE.Vector3;
  albedo: number;
  d2: number;
}

export class BarrierSurvey {
  readonly panels: Panel[] = [];
  private readonly near: Panel[] = [];

  /** The profile is sampled only while the road is laid. Its first three
   * coordinates locate the bottom, the fourth measures the height above it. */
  run(from: number, to: number, albedo: number, at: (s: number) => THREE.Vector4) {
    if (to <= from) return;
    let a = at(from);
    const n = Math.ceil((to - from) / 7);
    for (let i = 1; i <= n; i++) {
      const b = at(from + (to - from) * i / n);
      const centre = new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      this.panels.push({ a, b, axis: VERTICAL, centre, albedo: albedo / Math.PI, d2: 0 });
      a = b;
    }
  }

  /** The sloping underside of one shelter bay or one piece of an overpass.
   * Follow the mean of the two edge directions with their own lengths. */
  deck(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
    const axis = c.clone().sub(b).add(d).sub(a).normalize();
    const centre = a.clone().add(b).add(c).add(d).multiplyScalar(0.25);
    // Slight overlap under adjacent chords keeps the curved soffit closed.
    const edge = (p: THREE.Vector3, q: THREE.Vector3) => new THREE.Vector4(
      p.x - axis.x * 0.1, p.y - axis.y * 0.1, p.z - axis.z * 0.1, p.distanceTo(q) + 0.2,
    );
    this.panels.push({
      a: edge(a, d), b: edge(b, c), axis: new THREE.Vector4(axis.x, axis.y, axis.z, 1),
      centre, albedo: 0.055 / Math.PI, d2: 0,
    });
  }

  /** All vehicles share the panels around the followed car. Fade at the first
   * omitted chord, so a swap has zero contribution from either new endpoint. */
  closest(eye: THREE.Vector3) {
    const out = this.near;
    out.length = 0;
    for (const panel of this.panels) {
      const d2 = panel.centre.distanceToSquared(eye);
      if (d2 >= REACH * REACH) continue;
      panel.d2 = d2;
      out.push(panel);
    }
    out.sort(byDistance);
    return out;
  }
}

function byDistance(a: Panel, b: Panel) { return a.d2 - b.d2; }

/** Sky on a vertical face and diffuse illumination by the course's actual
 * lamps. Evaluate at each visible chord centre once, outside the shaders.
 * The strip has no emission of its own. */
export function showBarriers(survey: BarrierSurvey | undefined, focus: THREE.Vector3, irradiance: THREE.Color, lamps: LampField) {
  count.value = 0;
  if (!survey) return;
  const near = survey.closest(focus);
  const limit = near.length > BARRIER_COUNT ? Math.sqrt(near[BARRIER_COUNT].d2) : REACH;
  const n = Math.min(BARRIER_COUNT, near.length);
  for (let i = 0; i < n; i++) {
    const { a, b, axis, centre: p, albedo, d2 } = near[i];
    const k = i * STRIDE;
    entries[k].copy(a);
    entries[k + 1].copy(b);
    entries[k + 2].copy(axis);
    const tint = entries[k + 3];
    const scale = 0.63 * albedo;
    tint.set(irradiance.r * scale, irradiance.g * scale, irradiance.b * scale,
      1 - smooth(limit * 0.66, limit, Math.sqrt(d2)));
    if (!lamps.intensity || axis.w) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    const norm = Math.max(1e-4, Math.sqrt(dx * dx + dz * dz));
    for (const { position, color } of lamps.shown) {
      const x = position.x - p.x, z = position.z - p.z;
      const y = position.y - p.y - (a.w + b.w) * 0.25 - LAMP_LIGHT_DROP;
      const r2 = x * x + y * y + z * z;
      if (r2 >= LAMP_REACH ** 2) continue;
      const r = Math.sqrt(Math.max(r2, 1));
      const incidence = Math.abs(x * dz - z * dx) / (norm * r);
      const falloff = (1 - (r / LAMP_REACH) ** 4) ** 2 / r ** LAMP_DECAY;
      const light = albedo * lamps.intensity * incidence * lampCut(y / r, lamps.spill) * falloff;
      tint.x += color.r * light;
      tint.y += color.g * light;
      tint.z += color.b * light;
    }
  }
  count.value = n;
}

/** Ray against an upright face or a sloping soffit, nearest wins. Filtering both edges
 * together conserves the brightness of a beam narrower than the rough lobe.
 * No new light, scene traversal, sampled image or screen-space pass. */
export function reflectBarriers(origin: Vec3, dir: Vec3, rough: Float, behind: Vec3) {
  const nearest = float(REACH).toVar();
  const image = vec3(behind).toVar();
  Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }) => {
    const k = i.mul(STRIDE);
    const a = (data.element(k) as unknown as Vec4).toVar();
    const b = (data.element(k.add(1)) as unknown as Vec4).toVar();
    const axis = (data.element(k.add(2)) as unknown as Vec4).toVar();
    // Ray / trapezoid intersection. u runs along the edge, v measures metres
    // from that edge in the extrusion direction. No divide by a parallel ray.
    const edge = b.xyz.sub(a.xyz);
    const from = origin.sub(a.xyz);
    const p = cross(dir, axis.xyz);
    const det = dot(edge, p).toVar();
    const inv = det.div(max(det.mul(det), 1e-10));
    const q = cross(from, edge);
    const t = dot(axis.xyz, q).mul(inv).toVar();
    const u = dot(from, p).mul(inv).toVar();
    If(t.greaterThan(0.05).and(t.lessThan(nearest)).and(u.greaterThanEqual(0)).and(u.lessThan(1)), () => {
      const y = dot(dir, q).mul(inv).toVar();
      const h = mix(a.w, b.w, u);
      const width = mix(rough.mul(rough).mul(1.15).add(0.003).mul(t).add(0.012), 0.035, axis.w).toVar();
      const opacity = smoothstep(width.negate(), width, y).sub(smoothstep(width.negate(), width, y.sub(h))).toVar();
      If(opacity.greaterThan(0.001), () => {
        const light = data.element(k.add(3)) as unknown as Vec4;
        const fade = smoothstep(REACH * 0.63, REACH, t).oneMinus();
        image.assign(mix(behind, light.rgb, opacity.mul(fade).mul(light.w)));
        nearest.assign(t);
      });
    });
  });
  return image;
}
