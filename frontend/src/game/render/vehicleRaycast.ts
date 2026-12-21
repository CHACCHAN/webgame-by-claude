import * as THREE from 'three';

/** The trains' static bodywork is queried lengthways several times when fitting a new rig and the cab camera.
 * A single shell can have 40k triangles. Reject triangles wholly to one side of the ray in the original
 * quantized coordinates, then let Mesh.raycast do the exact tests, sidedness and interpolation as usual. */
export function accelerateVehicleRaycast(object: THREE.Object3D) {
  if (!(object instanceof THREE.Mesh) || object.constructor !== THREE.Mesh || object.raycast !== THREE.Mesh.prototype.raycast) return;
  if (object.geometry.index?.count >= 300) object.raycast = raycast;
}

function raycast(this: THREE.Mesh, caster: THREE.Raycaster, hits: THREE.Intersection[]) {
  const g = this.geometry, { index, drawRange } = g, p = g.attributes.position;
  if (!index || index.normalized || drawRange.start || drawRange.count < index.count || Array.isArray(this.material) ||
      g.morphAttributes.position || !p?.normalized || !(p.array instanceof Int16Array) || p.itemSize !== 3) {
    return THREE.Mesh.prototype.raycast.call(this, caster, hits);
  }
  const local = caster.ray.clone().applyMatrix4(new THREE.Matrix4().copy(this.matrixWorld).invert());
  if (g.boundingBox && !local.intersectsBox(g.boundingBox)) return;
  const { origin: o, direction: d } = local;
  if (Math.abs(d.z) < 0.99) return THREE.Mesh.prototype.raycast.call(this, caster, hits);

  // All local z are in [-1, 1]. Enclose the entire line over that interval, with two extra units for
  // roundoff and the two encodings of -1 (-32768 and -32767).
  const dx = d.x / d.z, dy = d.y / d.z;
  const x = (o.x - o.z * dx) * 32767, y = (o.y - o.z * dy) * 32767;
  const w = Math.abs(dx) * 32767 + 2, h = Math.abs(dy) * 32767 + 2;
  const stride = 'data' in p ? p.data.stride : p.itemSize, offset = 'offset' in p ? p.offset : 0;
  const pos = p.array;
  const x0 = x - w, x1 = x + w, y0 = y - h, y1 = y + h;
  const candidates: number[] = [], faces: number[] = [], ix = index.array;
  for (let i = 0; i < index.count; i += 3) {
    const a = ix[i], b = ix[i + 1], c = ix[i + 2];
    const ia = a * stride + offset, ib = b * stride + offset, ic = c * stride + offset;
    if (pos[ia] < x0 && pos[ib] < x0 && pos[ic] < x0 ||
        pos[ia] > x1 && pos[ib] > x1 && pos[ic] > x1 ||
        pos[ia + 1] < y0 && pos[ib + 1] < y0 && pos[ic + 1] < y0 ||
        pos[ia + 1] > y1 && pos[ib + 1] > y1 && pos[ic + 1] > y1) continue;
    candidates.push(a, b, c);
    faces.push(i / 3);
  }
  if (faces.length === 0) return;
  // A private index view: never change the shared geometry, even briefly.
  const view = new THREE.BufferGeometry();
  view.attributes = g.attributes;
  view.boundingBox = g.boundingBox;
  view.boundingSphere = g.boundingSphere;
  view.setIndex(candidates);
  const probe = new THREE.Mesh(view, this.material);
  probe.matrixWorld.copy(this.matrixWorld);
  const start = hits.length;
  probe.raycast(caster, hits);
  for (let i = start; i < hits.length; i++) {
    hits[i].object = this;
    hits[i].faceIndex = faces[hits[i].faceIndex!];
  }
}
