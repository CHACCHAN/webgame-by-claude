// A walker's envelope against a standing thing as drawn in the street.
// Use the highest-detail triangles with their real variant, lean and scale.
// Clip each to the height of the standing person before projecting it.
import { strict as assert } from 'node:assert';
import * as THREE from 'three';
import { standing, type Things } from '../../src/game/city/things/Things';
import { AT, KINDS } from '../../src/game/city/things/kinds';
import { LOOKS_OF } from '../../src/game/city/things/looks';
import { CORNER, type PartMesh } from '../../src/game/city/things/shapes';

const radius = .24;
type Point = THREE.Vector3;

function clip(points: Point[], y: number, sign: number) {
  const row: Point[] = [];
  let a = points[points.length - 1];
  for (const b of points) {
    if ((a.y - y) * (b.y - y) < 0) row.push(a.clone().lerp(b, (y - a.y) / (b.y - a.y)));
    if ((b.y - y) * sign >= 0) row.push(b);
    a = b;
  }
  return row;
}

function touches(points: Point[], x: number, z: number) {
  let left = true, right = true, a = points[points.length - 1];
  for (const b of points) {
    const ax = x - a.x, az = z - a.z, dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz;
    const t = l === 0 ? 0 : Math.max(0, Math.min(1, (ax * dx + az * dz) / l));
    if ((ax - t * dx) ** 2 + (az - t * dz) ** 2 < radius ** 2) return true;
    const cross = dx * az - dz * ax;
    if (cross >= 0) left = false;
    if (cross <= 0) right = false;
    a = b;
  }
  return left || right;
}

// Group the corners once per object, then reuse them for all hours.
export function outlines(parts: PartMesh[], objects: Things) {
  const cache = new Map<number, ReturnType<typeof build>>();
  const by = new Map(parts.map(p => [p.name, p.corners]));
  function build(i: number) {
    const kind = objects.kind[i], looks = LOOKS_OF[kind], scale = objects.at(i, AT.scale);
    const q = standing(objects.at(i, AT.turn), objects.at(i, AT.pitch), KINDS[kind].rolls ? 0 : objects.at(i, AT.roll),
      new THREE.Quaternion());
    const at = new THREE.Vector3(objects.x[i], objects.y[i], objects.z[i]);
    const look = looks[objects.at(i, AT.look) % looks.length];
    const meshes = look.parts.flatMap(name => [by.get(name + '-0'), by.get(name + '-0-thin')])
      .filter((m): m is Float32Array => !!m);
    // Positions (3 x 3) followed by the bounds (2 x 3). This retains
    // the precision of the world transforms without keeping an object
    // per vertex for every parked bicycle along the entire street.
    const stride = 15, size = meshes.reduce((n, v) => n + v.length / CORNER / 3, 0);
    assert(size > 0 && Number.isInteger(size));
    const faces = new Float64Array(size * stride);
    const box = new THREE.Box3(), bounds = new THREE.Box3(), v = new THREE.Vector3();
    const points = [v, new THREE.Vector3(), new THREE.Vector3()];
    let offset = 0;
    for (const p of meshes) for (let n = 0; n < p.length; n += 3 * CORNER) {
      bounds.makeEmpty();
      for (let j = 0; j < 3; j++) {
        v.fromArray(p, n + j * CORNER).multiplyScalar(scale).applyQuaternion(q).add(at);
        bounds.expandByPoint(v);
        v.toArray(faces, offset + j * 3);
      }
      box.union(bounds);
      bounds.min.toArray(faces, offset + 9);
      bounds.max.toArray(faces, offset + 12);
      offset += stride;
    }
    const outside = (b: THREE.Box3, x: number, z: number, lo: number, hi: number) =>
      b.min.x > x + radius || b.max.x < x - radius || b.min.z > z + radius || b.max.z < z - radius ||
      b.min.y > hi || b.max.y < lo;
    return {
      at, faces,
      visit(each: (point: Point) => void) {
        for (let n = 0; n < faces.length; n += stride) for (let j = 0; j < 9; j += 3)
          each(v.fromArray(faces, n + j));
      },
      touches(x: number, foot: number, z: number) {
        const lo = foot + .04, hi = foot + 1.65;
        if (outside(box, x, z, lo, hi)) return false;
        for (let n = 0; n < faces.length; n += stride) {
          bounds.min.fromArray(faces, n + 9);
          bounds.max.fromArray(faces, n + 12);
          if (outside(bounds, x, z, lo, hi)) continue;
          for (let j = 0; j < 3; j++) points[j].fromArray(faces, n + 3 * j);
          let p = points;
          if (bounds.min.y < lo) p = clip(p, lo, 1);
          if (bounds.max.y > hi) p = clip(p, hi, -1);
          if (p.length && touches(p, x, z)) return true;
        }
        return false;
      },
    };
  }
  return (i: number) => {
    let body = cache.get(i);
    if (!body) cache.set(i, body = build(i));
    return body;
  };
}

// Look for a non-coplanar crossing of the surfaces of two bicycles.
// Sweep in world x, then intersect the overlapping triangle edges.
export function crosses(a: Float64Array, b: Float64Array) {
  const stride = 15, line = new THREE.Ray(), hit = new THREE.Vector3();
  const ta = new THREE.Triangle(), tb = new THREE.Triangle();
  const read = (m: Float64Array, i: number, t: THREE.Triangle) =>
    t.set(t.a.fromArray(m, i), t.b.fromArray(m, i + 3), t.c.fromArray(m, i + 6));
  function edge(u: THREE.Vector3, v: THREE.Vector3, t: THREE.Triangle) {
    line.origin.copy(u);
    const l = line.direction.subVectors(v, u).length();
    if (l < 1e-9) return false;
    line.direction.divideScalar(l);
    return Boolean(line.intersectTriangle(t.a, t.b, t.c, false, hit) && hit.distanceTo(u) <= l);
  }
  function through(t: THREE.Triangle, s: THREE.Triangle) {
    return edge(t.a, t.b, s) || edge(t.b, t.c, s) || edge(t.c, t.a, s);
  }
  const order = (m: Float64Array) => Array.from({ length: m.length / stride }, (_, i) => i * stride)
    .sort((i, j) => m[i + 9] - m[j + 9]);
  const sorted = order(b);
  let start = 0;
  for (const i of order(a)) {
    while (start < sorted.length && b[sorted[start] + 12] < a[i + 9]) start++;
    for (let k = start; k < sorted.length; k++) {
      const j = sorted[k];
      if (b[j + 9] > a[i + 12]) break;
      if (b[j + 12] < a[i + 9] || b[j + 10] > a[i + 13] || b[j + 13] < a[i + 10] ||
          b[j + 11] > a[i + 14] || b[j + 14] < a[i + 11]) continue;
      read(a, i, ta);
      read(b, j, tb);
      if (through(ta, tb) || through(tb, ta)) return hit;
    }
  }
}
